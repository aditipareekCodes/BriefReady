import base64
import re
import uuid
from datetime import datetime, timezone
from typing import Optional

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..exceptions import BriefReadyError, GeminiAPIError, GeminiUnavailableError
from ..models import (
    BriefRecord,
    EvidenceRecord,
    MeetingRecord,
    MeetingSuggestionRecord,
    MeetingTranscriptRecord,
    RequirementRecord,
    ScenarioRecord,
    TranscriptSegmentRecord,
)
from ..schemas import (
    MeetingSuggestionSchema,
    MeetingTranscriptSchema,
    ReviewMeetingSuggestionRequest,
    TranscriptSegmentSchema,
    UploadMeetingTranscriptRequest,
)
from .evidence_service import find_quote_span
from .gemini_service import GeminiService


def _uid(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


_LINE_TS_RE = re.compile(
    r"^\s*(?:\[(\d{1,2}:\d{2}(?::\d{2})?)\]|(\d{1,2}:\d{2}(?::\d{2})?))\s*(?:[-–]\s*)?(?:([A-Za-z][A-Za-z0-9 ._-]{1,40})\s*:\s*)?(.+)$"
)


def _parse_transcript_segments(raw_text: str) -> list[tuple[str, Optional[str], str]]:
    """
    Parse transcript lines like '[12:40] Client: We only need Android for now.'
    into (timestamp_label, speaker, text) preserving graceful handling of missing speaker info.
    """
    segments: list[tuple[str, Optional[str], str]] = []
    lines = [ln.strip() for ln in (raw_text or "").splitlines() if ln.strip()]
    for idx, line in enumerate(lines):
        m = _LINE_TS_RE.match(line)
        if m:
            ts = m.group(1) or m.group(2) or f"{idx:02d}:00"
            speaker = m.group(3).strip() if m.group(3) else None
            txt = m.group(4).strip()
            segments.append((ts, speaker, txt))
        else:
            # Handle 'Speaker: text' without explicit timestamp
            sp_match = re.match(r"^([A-Za-z][A-Za-z0-9 ._-]{1,35})\s*:\s*(.+)$", line)
            ts_fallback = f"{idx // 2:02d}:{(idx % 2) * 30:02d}"
            if sp_match:
                segments.append((ts_fallback, sp_match.group(1).strip(), sp_match.group(2).strip()))
            else:
                segments.append((ts_fallback, None, line))
    return segments


class MeetingCopilotService:
    """
    Feature 7: Live Meeting Copilot for authorized meeting transcripts.
    - Requires explicit consent before analyzing/transcribing.
    - Discards audio bytes after transcription; never claims unconfigured live Meet audio interception.
    - Preserves verbatim quotes, timestamps, speakers, and requires explicit freelancer review.
    """

    @staticmethod
    def to_schema(rec: MeetingTranscriptRecord) -> MeetingTranscriptSchema:
        return MeetingTranscriptSchema(
            id=rec.id,
            meeting_id=rec.meeting_id,
            brief_id=rec.brief_id,
            source_type=rec.source_type,
            consent_obtained=bool(rec.consent_obtained),
            consent_note=rec.consent_note,
            raw_transcript=rec.raw_transcript,
            summary=rec.summary,
            clarified_question_ids=list(rec.clarified_question_ids_json or []),
            unresolved_question_ids=list(rec.unresolved_question_ids_json or []),
            new_questions=list(rec.new_questions_json or []),
            action_items=list(rec.action_items_json or []),
            segments=[
                TranscriptSegmentSchema(
                    id=s.id,
                    position=s.position,
                    timestamp_label=s.timestamp_label,
                    speaker=s.speaker,
                    text=s.text,
                )
                for s in rec.segments
            ],
            suggestions=[
                MeetingSuggestionSchema(
                    id=sg.id,
                    transcript_id=sg.transcript_id,
                    meeting_id=sg.meeting_id,
                    brief_id=sg.brief_id,
                    suggestion_type=sg.suggestion_type,
                    classification=(
                        sg.classification
                        if sg.classification in {"mentioned", "suggested", "discussed", "agreed", "unclear"}
                        else "discussed"  # type: ignore[arg-type]
                    ),
                    title=sg.title,
                    detail=sg.detail,
                    timestamp_label=sg.timestamp_label,
                    speaker=sg.speaker,
                    transcript_quote=sg.transcript_quote,
                    linked_requirement_id=sg.linked_requirement_id,
                    linked_requirement_code=sg.linked_requirement_code,
                    review_status=(
                        sg.review_status if sg.review_status in {"pending", "approved", "rejected"} else "pending"  # type: ignore[arg-type]
                    ),
                    edited_detail=sg.edited_detail,
                    reviewed_at=sg.reviewed_at,
                )
                for sg in rec.suggestions
            ],
            created_at=rec.created_at,
        )

    @staticmethod
    def get_latest_for_meeting(db: Session, meeting_id: str) -> Optional[MeetingTranscriptSchema]:
        rec = db.scalars(
            select(MeetingTranscriptRecord)
            .where(MeetingTranscriptRecord.meeting_id == meeting_id)
            .order_by(MeetingTranscriptRecord.created_at.desc())
        ).first()
        return MeetingCopilotService.to_schema(rec) if rec else None

    @staticmethod
    def ingest_and_analyze(
        db: Session,
        *,
        brief: BriefRecord,
        meeting: MeetingRecord,
        freelancer_id: str,
        payload: UploadMeetingTranscriptRequest,
    ) -> MeetingTranscriptSchema:
        if not payload.consent_obtained:
            raise BriefReadyError(
                "Explicit participant consent must be confirmed before uploading or analyzing meeting transcripts or audio.",
                status_code=422,
                code="meeting_consent_required",
            )

        raw_transcript = (payload.transcript_text or "").strip()

        # Optional audio speech-to-text (Whisper if OPENAI_API_KEY configured, else Gemini audio; raw bytes discarded immediately)
        if not raw_transcript and payload.audio_base64:
            settings = get_settings()
            try:
                audio_bytes = base64.b64decode(payload.audio_base64)
            except Exception as exc:
                raise BriefReadyError("Invalid audio base64 encoding.", status_code=422, code="invalid_audio") from exc

            if settings.openai_api_key.strip():
                with httpx.Client(timeout=45.0) as client:
                    resp = client.post(
                        "https://api.openai.com/v1/audio/transcriptions",
                        headers={"Authorization": f"Bearer {settings.openai_api_key.strip()}"},
                        files={"file": ("meeting.webm", audio_bytes, payload.mime_type or "audio/webm")},
                        data={"model": "whisper-1"},
                    )
                if resp.status_code >= 400:
                    raise BriefReadyError(f"Whisper transcription failed (HTTP {resp.status_code}).", status_code=502, code="whisper_failed")
                raw_transcript = str(resp.json().get("text") or "").strip()
            else:
                gemini = GeminiService()
                if gemini.configured:
                    voice_out = gemini.analyze_freelancer_voice(
                        project_name=brief.name,
                        project_summary="Meeting audio transcription",
                        audio_bytes=audio_bytes,
                        mime_type=payload.mime_type or "audio/webm",
                    )
                    raw_transcript = voice_out.english_translation or voice_out.original_transcript
                else:
                    raise BriefReadyError(
                        "Audio transcription requires OPENAI_API_KEY (Whisper) or GEMINI_API_KEY in backend/.env. "
                        "Alternatively, paste or upload an authorized text transcript.",
                        status_code=503,
                        code="speech_to_text_not_configured",
                    )
            del audio_bytes

        if len(raw_transcript) < 8:
            raise BriefReadyError(
                "Authorized transcript text is too short or empty.",
                status_code=422,
                code="empty_transcript",
            )

        parsed_segments = _parse_transcript_segments(raw_transcript)
        now = _now_iso()
        reqs = list(brief.requirements)
        questions = list(brief.questions)
        req_by_code = {(r.requirement_code or f"BR-{r.position+1:03d}").upper(): r for r in reqs}

        suggestions_data: list[dict] = []
        clarified_q_ids: list[str] = []
        new_questions: list[str] = []
        action_items: list[str] = []
        summary = f"Analyzed {len(parsed_segments)} transcript segment(s) from '{meeting.title}'."

        # Rule-based grounded suggestion extraction
        for ts, speaker, seg_text in parsed_segments:
            low = seg_text.lower()
            matched_req = next(
                (r for r in reqs if (r.requirement_code and r.requirement_code.lower() in low) or any(w in low for w in r.title.lower().split() if len(w) >= 5)),
                None,
            )
            if any(k in low for k in ["only need", "only android", "only ios", "just web", "instead of", "change"]):
                suggestions_data.append(
                    {
                        "suggestion_type": "updated_requirement",
                        "classification": "agreed" if any(w in low for w in ["agreed", "confirmed", "only need", "let's do"]) else "discussed",
                        "title": f"Requirement Scope Update ({ts})",
                        "detail": seg_text,
                        "timestamp_label": ts,
                        "speaker": speaker,
                        "transcript_quote": seg_text,
                        "linked_req": matched_req,
                    }
                )
            elif any(k in low for k in ["also add", "new feature", "can we add", "live chat", "extra"]):
                suggestions_data.append(
                    {
                        "suggestion_type": "scope_change",
                        "classification": "suggested",
                        "title": f"Potential New Scope Request ({ts})",
                        "detail": seg_text,
                        "timestamp_label": ts,
                        "speaker": speaker,
                        "transcript_quote": seg_text,
                        "linked_req": matched_req,
                    }
                )
            elif any(k in low for k in ["budget", "₹", "$", "cost", "price"]):
                suggestions_data.append(
                    {
                        "suggestion_type": "budget_change",
                        "classification": "discussed",
                        "title": f"Budget Discussion ({ts})",
                        "detail": seg_text,
                        "timestamp_label": ts,
                        "speaker": speaker,
                        "transcript_quote": seg_text,
                        "linked_req": None,
                    }
                )
            elif any(k in low for k in ["deadline", "launch", "weeks", "days", "date"]):
                suggestions_data.append(
                    {
                        "suggestion_type": "deadline_change",
                        "classification": "discussed",
                        "title": f"Timeline / Deadline Discussion ({ts})",
                        "detail": seg_text,
                        "timestamp_label": ts,
                        "speaker": speaker,
                        "transcript_quote": seg_text,
                        "linked_req": None,
                    }
                )
            elif any(k in low for k in ["prefer", "we like", "always use"]):
                suggestions_data.append(
                    {
                        "suggestion_type": "client_preference",
                        "classification": "mentioned",
                        "title": f"Client Preference Mentioned ({ts})",
                        "detail": seg_text,
                        "timestamp_label": ts,
                        "speaker": speaker,
                        "transcript_quote": seg_text,
                        "linked_req": matched_req,
                    }
                )

            if "?" in seg_text:
                new_questions.append(seg_text)
            if any(k in low for k in ["will send", "follow up", "prepare", "share", "action"]):
                action_items.append(f"[{ts}] {speaker or 'Participant'}: {seg_text}")

        # Optional Gemini enrichment with strict quote grounding
        if payload.mode in {"auto", "gemini"}:
            gemini = GeminiService()
            if gemini.configured or payload.mode == "gemini":
                try:
                    req_ctx = "\n".join(f"- {r.requirement_code or f'BR-{i+1:03d}'}: {r.title}" for i, r in enumerate(reqs))
                    q_ctx = "\n".join(f"- {q.id}: {q.question} (status={q.status})" for q in questions)
                    g_out = gemini.analyze_meeting_transcript(
                        project_name=brief.name,
                        transcript_text=raw_transcript,
                        requirements_context=req_ctx,
                        open_questions_context=q_ctx,
                    )
                    if g_out.summary:
                        summary = g_out.summary
                    clarified_q_ids = [qid for qid in g_out.clarified_question_ids if any(q.id == qid for q in questions)]
                    if g_out.new_questions:
                        new_questions = list(dict.fromkeys(new_questions + g_out.new_questions))[:8]
                    if g_out.action_items:
                        action_items = list(dict.fromkeys(action_items + g_out.action_items))[:8]

                    seen_quotes = {s["transcript_quote"].lower() for s in suggestions_data}
                    for gs in g_out.suggestions[:10]:
                        s, e, ok = find_quote_span(raw_transcript, gs.transcript_quote)
                        if not ok or s is None or e is None:
                            continue
                        verified_quote = raw_transcript[s:e]
                        if verified_quote.lower() in seen_quotes:
                            continue
                        seen_quotes.add(verified_quote.lower())
                        linked = (
                            req_by_code.get(gs.linked_requirement_code.upper())
                            if gs.linked_requirement_code
                            else None
                        )
                        suggestions_data.append(
                            {
                                "suggestion_type": gs.suggestion_type,
                                "classification": gs.classification,
                                "title": gs.title[:220],
                                "detail": gs.detail,
                                "timestamp_label": gs.timestamp_label[:30],
                                "speaker": gs.speaker,
                                "transcript_quote": verified_quote,
                                "linked_req": linked,
                            }
                        )
                except (GeminiUnavailableError, GeminiAPIError):
                    if payload.mode == "gemini":
                        raise

        # Check Clarity Loop / open questions coverage
        unresolved_q_ids = [
            q.id for q in questions if q.status != "answered" and q.id not in clarified_q_ids
        ]

        tr = MeetingTranscriptRecord(
            id=_uid("mtr"),
            meeting_id=meeting.id,
            brief_id=brief.id,
            freelancer_id=freelancer_id,
            source_type=payload.source_type,
            consent_obtained=True,
            consent_note=payload.consent_note,
            raw_transcript=raw_transcript,
            summary=summary,
            clarified_question_ids_json=clarified_q_ids,
            unresolved_question_ids_json=unresolved_q_ids,
            new_questions_json=new_questions[:10],
            action_items_json=action_items[:10],
            created_at=now,
        )
        tr.segments = [
            TranscriptSegmentRecord(
                id=_uid("tseg"),
                transcript_id=tr.id,
                meeting_id=meeting.id,
                position=idx,
                timestamp_label=ts[:30],
                speaker=sp,
                text=txt,
            )
            for idx, (ts, sp, txt) in enumerate(parsed_segments)
        ]
        tr.suggestions = [
            MeetingSuggestionRecord(
                id=_uid("msug"),
                transcript_id=tr.id,
                meeting_id=meeting.id,
                brief_id=brief.id,
                suggestion_type=item["suggestion_type"],
                classification=item["classification"],
                title=item["title"],
                detail=item["detail"],
                timestamp_label=item["timestamp_label"],
                speaker=item["speaker"],
                transcript_quote=item["transcript_quote"],
                linked_requirement_id=item["linked_req"].id if item["linked_req"] else None,
                linked_requirement_code=(
                    item["linked_req"].requirement_code or f"BR-{item['linked_req'].position + 1:03d}"
                    if item["linked_req"]
                    else None
                ),
                review_status="pending",
            )
            for item in suggestions_data
        ]
        db.add(tr)
        db.commit()
        db.refresh(tr)
        return MeetingCopilotService.to_schema(tr)

    @staticmethod
    def review_suggestion(
        db: Session,
        *,
        brief: BriefRecord,
        suggestion: MeetingSuggestionRecord,
        payload: ReviewMeetingSuggestionRequest,
    ) -> MeetingSuggestionSchema:
        now = _now_iso()
        if payload.action == "reject":
            suggestion.review_status = "rejected"
            suggestion.reviewed_at = now
            db.commit()
            db.refresh(suggestion)
            return MeetingCopilotService._suggestion_schema(suggestion)

        final_detail = (
            payload.edited_detail.strip()
            if payload.action == "edit_and_approve" and payload.edited_detail and payload.edited_detail.strip()
            else suggestion.detail
        )
        if payload.action == "edit_and_approve":
            suggestion.edited_detail = final_detail

        suggestion.review_status = "approved"
        suggestion.reviewed_at = now

        # Traceably update linked requirement OR create proposed scope revision + Evidence Ledger entry
        if suggestion.linked_requirement_id:
            req = db.get(RequirementRecord, suggestion.linked_requirement_id)
            if req and req.brief_id == brief.id:
                hist = list(req.confirmation_history_json or [])
                hist.append(
                    {
                        "action": "meeting_copilot_approved",
                        "meetingId": suggestion.meeting_id,
                        "timestampLabel": suggestion.timestamp_label,
                        "detail": final_detail,
                        "approvedAt": now,
                    }
                )
                req.confirmation_history_json = hist
                req.explanation = f"{req.explanation} [Meeting {suggestion.timestamp_label}]: {final_detail}"
                req.updated_at = now
                db.add(
                    EvidenceRecord(
                        id=_uid("ev"),
                        brief_id=brief.id,
                        requirement_id=req.id,
                        requirement_title=req.title,
                        quote=suggestion.transcript_quote or final_detail,
                        start_index=None,
                        end_index=None,
                        verification_status="verified",
                        evidence_source="client_questionnaire",
                        note=(
                            f"Meeting {suggestion.meeting_id} @ {suggestion.timestamp_label}"
                            f"{' (' + suggestion.speaker + ')' if suggestion.speaker else ''}"
                        ),
                    )
                )
        elif suggestion.suggestion_type in {"new_requirement", "scope_change"}:
            # Never silently change approved brief; add proposed revision to Scope Time Machine + Evidence
            db.add(
                ScenarioRecord(
                    id=_uid("scn"),
                    brief_id=brief.id,
                    title=f"Meeting Proposal: {suggestion.title}",
                    original_summary=brief.final_brief_json.get("projectOverview", ""),
                    proposed_change=f"[{suggestion.timestamp_label}] {final_detail}",
                    created_at=now,
                    status="proposed",
                    added_requirements_json=[final_detail],
                    removed_requirements_json=[],
                    modified_requirements_json=[],
                    affected_components_json=["Requires review against agreed scope"],
                    dependencies_json=[],
                    new_decisions_required_json=[f"Approve meeting proposal from {suggestion.timestamp_label}"],
                    possible_risks_json=["Added from verbal discussion; verify timeline & budget impact."],
                    questions_for_client_json=[],
                    consequence_summary=f"Extracted from meeting {suggestion.meeting_id} at {suggestion.timestamp_label}; awaiting final scope revision sign-off.",
                    estimated_debt_delta=6,
                )
            )

        db.commit()
        db.refresh(suggestion)
        return MeetingCopilotService._suggestion_schema(suggestion)

    @staticmethod
    def _suggestion_schema(sg: MeetingSuggestionRecord) -> MeetingSuggestionSchema:
        return MeetingSuggestionSchema(
            id=sg.id,
            transcript_id=sg.transcript_id,
            meeting_id=sg.meeting_id,
            brief_id=sg.brief_id,
            suggestion_type=sg.suggestion_type,
            classification=(
                sg.classification
                if sg.classification in {"mentioned", "suggested", "discussed", "agreed", "unclear"}
                else "discussed"  # type: ignore[arg-type]
            ),
            title=sg.title,
            detail=sg.detail,
            timestamp_label=sg.timestamp_label,
            speaker=sg.speaker,
            transcript_quote=sg.transcript_quote,
            linked_requirement_id=sg.linked_requirement_id,
            linked_requirement_code=sg.linked_requirement_code,
            review_status=(
                sg.review_status if sg.review_status in {"pending", "approved", "rejected"} else "pending"  # type: ignore[arg-type]
            ),
            edited_detail=sg.edited_detail,
            reviewed_at=sg.reviewed_at,
        )
