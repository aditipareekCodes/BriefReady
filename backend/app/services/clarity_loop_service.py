import re
import uuid
from datetime import datetime, timezone
from typing import Literal, Optional

from ..exceptions import BriefReadyError, GeminiAPIError, GeminiUnavailableError
from ..models import (
    BriefRecord,
    ClarityRevisionRecord,
    ClientInvitationRecord,
    QuestionRecord,
    RequirementClarificationRecord,
    RequirementRecord,
)
from ..schemas import (
    ClarityEvidenceItemSchema,
    ClarityLoopDashboardSchema,
    ClarityLoopSummarySchema,
    ClarityReviewRequest,
    ClarityRevisionSchema,
    ClarityStatus,
    RequirementClarificationSchema,
)
from .evidence_service import detect_fabricated_specifics, find_quote_span
from .extraction_service import build_final_brief
from .gemini_service import GeminiService
from .mapper import brief_record_to_schema

VAGUE_PHRASES = {
    "tbd",
    "to be decided",
    "maybe",
    "maybe later",
    "later",
    "not sure",
    "not sure yet",
    "unsure",
    "depends",
    "it depends",
    "we will see",
    "we'll see",
    "standard",
    "normal",
    "usual",
    "simple",
    "clean",
    "modern",
    "fast",
    "asap",
    "anything",
    "whatever works",
    "good",
    "good ui",
    "something nice",
    "idk",
    "n/a",
    "na",
}

PARTIAL_QUALIFIERS = (
    "probably",
    "still deciding",
    "for now",
    "phase 2",
    "maybe ",
    "possibly",
    "partially",
    "at least",
    "need more info",
    "not yet finalized",
    "open to",
)


def _uid(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _norm_tokens(text: str) -> set[str]:
    cleaned = re.sub(r"[^a-z0-9\s]", " ", text.lower())
    stop = {
        "the",
        "and",
        "for",
        "with",
        "that",
        "this",
        "what",
        "which",
        "should",
        "would",
        "could",
        "your",
        "about",
        "from",
        "into",
        "have",
        "will",
        "how",
        "clarify",
        "confirm",
        "please",
    }
    return {tok for tok in cleaned.split() if len(tok) > 2 and tok not in stop}


def _is_duplicate_question(candidate: str, history: list[str]) -> bool:
    cand_norm = candidate.strip().lower()
    if not cand_norm:
        return True
    cand_tokens = _norm_tokens(cand_norm)
    for prev in history:
        prev_norm = prev.strip().lower()
        if cand_norm == prev_norm or cand_norm in prev_norm or prev_norm in cand_norm:
            return True
        prev_tokens = _norm_tokens(prev_norm)
        if cand_tokens and prev_tokens:
            overlap = len(cand_tokens & prev_tokens) / max(len(cand_tokens | prev_tokens), 1)
            if overlap >= 0.72:
                return True
    return False


def _ensure_unique_follow_up(
    *,
    req_title: str,
    candidate_prompt: Optional[str],
    candidate_why: Optional[str],
    candidate_choices: list[str],
    history: list[str],
    status: ClarityStatus,
) -> tuple[str, str, list[str]]:
    default_choices = candidate_choices or [
        "Confirm concrete specification for v1",
        "Defer this capability to Phase 2",
        "Schedule a 10-minute alignment call",
    ]
    why = (
        candidate_why
        or f"Resolving exact behavior for '{req_title}' prevents scope assumptions during implementation."
    )

    if candidate_prompt and not _is_duplicate_question(candidate_prompt, history):
        return candidate_prompt.strip(), why, default_choices

    round_num = len(history) + 1
    if status == "conflicting":
        prompt = (
            f"Follow-up round {round_num} for '{req_title}': which conflicting direction should apply for v1 delivery?"
        )
        choices = candidate_choices or [
            "Keep the original request behavior for v1",
            "Follow the newly submitted questionnaire preference",
            "Defer to Phase 2 until reconciled on a brief call",
        ]
    elif status == "partially_clarified":
        prompt = (
            f"Follow-up round {round_num} for '{req_title}': we have partial scope details—what exact edge-case rule should apply at launch?"
        )
        choices = candidate_choices or [
            "Launch with the essential core path only",
            "Include full rules specified below (enter note)",
            "Defer secondary rules to Phase 2",
        ]
    else:
        prompt = (
            f"Follow-up round {round_num} for '{req_title}': please select a concrete decision or studio default so engineering can proceed."
        )
        choices = default_choices

    if _is_duplicate_question(prompt, history):
        prompt = f"Round {round_num} clarification — '{req_title}': choose final launch scope or defer to Phase 2."

    return prompt, why, choices


def _format_answer_text(
    selected_options: list[str],
    other_text: Optional[str],
    text_answer: Optional[str],
) -> str:
    parts: list[str] = []
    clean_opts = [o.strip() for o in selected_options if o and o.strip()]
    if clean_opts:
        parts.append(", ".join(clean_opts))
    if other_text and other_text.strip():
        parts.append(f"Other: {other_text.strip()}")
    if text_answer and text_answer.strip():
        parts.append(text_answer.strip())
    return " | ".join(parts).strip()


def _detect_vague_or_irrelevant(
    *,
    req_title: str,
    req_explanation: str,
    question_prompt: Optional[str],
    selected_options: list[str],
    other_text: Optional[str],
    text_answer: Optional[str],
) -> tuple[bool, bool, str]:
    """
    Returns (is_vague_or_uncertain, is_irrelevant, reason).
    """
    opts_lower = [o.strip().lower() for o in selected_options if o and o.strip()]
    concrete_opts = [
        o
        for o in opts_lower
        if o not in {"not sure yet", "not sure", "other", "not applicable"}
    ]
    free_text = " ".join(
        t.strip() for t in [other_text or "", text_answer or ""] if t and t.strip()
    ).strip()
    free_lower = free_text.lower()

    # Selected ONLY Not sure yet
    if opts_lower and not concrete_opts and any("not sure" in o for o in opts_lower) and not free_text:
        return True, False, "Client selected 'Not sure yet' without specifying a decision."

    # Selected ONLY Other without writing anything meaningful
    if opts_lower == ["other"] and len(free_text) < 8:
        return True, False, "Client selected 'Other' without providing concrete details."

    # Check vague single phrases in free text when no concrete option was chosen
    if not concrete_opts and free_text:
        normalized_free = re.sub(r"[.!?\s]+", " ", free_lower).strip()
        if normalized_free in VAGUE_PHRASES or len(normalized_free) < 8:
            return (
                True,
                False,
                f"Client response ('{free_text}') is too vague or short to resolve acceptance criteria.",
            )
        if any(phrase in normalized_free for phrase in ["don't know", "dont know", "not sure", "figure out later", "decide later", "tbd"]):
            return (
                True,
                False,
                f"Client response ('{free_text}') leaves key decisions unresolved.",
            )

        # Check topic relevance for pure free-text responses without option selections
        topic_tokens = _norm_tokens(f"{req_title} {req_explanation} {question_prompt or ''}")
        ans_tokens = _norm_tokens(free_text)
        # Heuristic check: off-topic filler sentences with zero shared domain terms & short generic words
        generic_filler = {"ok", "okay", "sure", "yes", "no", "fine", "great", "thanks", "hello", "looks", "good"}
        meaningful_ans = ans_tokens - generic_filler
        if topic_tokens and meaningful_ans and not (topic_tokens & meaningful_ans):
            # Allow concrete domain choices even if words differ slightly if >= 5 words, else check filler
            if len(free_text.split()) <= 6 or any(
                w in free_lower for w in ["color", "pizza", "weather", "logo", "coffee", "later", "nice"]
            ):
                return (
                    True,
                    True,
                    f"Client response ('{free_text}') does not directly address the specific requirement '{req_title}'.",
                )

    return False, False, ""


class ClarityLoopService:
    """
    Requirement-level Clarity Loop Resolution Engine.
    Maintains immutable original requirement statements, evaluates client questionnaire
    responses against requirements (without blindly resolving vague/irrelevant/conflicting
    answers), generates non-repetitive follow-ups, validates quotes, and tracks audit logs.
    """

    def __init__(self, gemini_service: GeminiService | None = None):
        self.gemini = gemini_service or GeminiService()

    def ensure_clarifications_for_brief(
        self,
        brief_record: BriefRecord,
        *,
        latest_invitation: Optional[ClientInvitationRecord] = None,
    ) -> list[RequirementClarificationRecord]:
        existing_by_req = {c.requirement_id: c for c in brief_record.clarifications}
        pending_inv = latest_invitation or next(
            (inv for inv in brief_record.invitations if inv.status in {"pending", "active"}),
            None,
        )
        pending_q_by_req = (
            {
                q.linked_requirement_id: q
                for q in pending_inv.questions
                if q.linked_requirement_id
            }
            if pending_inv is not None
            else {}
        )
        brief_q_by_title = {
            q.affected_requirement.lower(): q for q in brief_record.questions
        }

        now_iso = _now_iso()
        for idx, req in enumerate(brief_record.requirements):
            if req.id in existing_by_req:
                existing_by_req[req.id].position = idx
                continue

            _, _, found_orig = find_quote_span(
                brief_record.raw_client_request, req.source_evidence
            )
            orig_source = (
                req.source_evidence
                if req.source_evidence
                else "No verbatim quote in original request (flagged as missing decision)"
            )
            evidence_items: list[dict] = []
            if req.source_evidence:
                evidence_items.append(
                    ClarityEvidenceItemSchema(
                        source_type=(
                            "client_response"
                            if getattr(req, "evidence_source", "original_request")
                            == "client_questionnaire"
                            else "original_request"
                        ),
                        quote=req.source_evidence,
                        verified=found_orig
                        or getattr(req, "evidence_source", "original_request")
                        == "client_questionnaire",
                        recorded_at=now_iso,
                        note="Immutable baseline evidence from initial analysis.",
                    ).model_dump(by_alias=True)
                )

            linked_pending_q = pending_q_by_req.get(req.id)
            linked_brief_q = brief_q_by_title.get(req.title.lower())
            initial_q = (
                linked_pending_q.prompt
                if linked_pending_q
                else (linked_brief_q.question if linked_brief_q else None)
            )
            asked_hist = [initial_q] if initial_q else []

            if req.category == "confirmed" and (
                found_orig
                or getattr(req, "evidence_source", "original_request")
                == "client_questionnaire"
            ):
                status: ClarityStatus = "confirmed"
                explanation = "Confirmed verbatim in the original client request."
                remaining = None
                follow_q = None
                follow_why = None
                follow_choices: list[str] = []
            elif linked_pending_q is not None:
                status = "awaiting_response"
                explanation = (
                    "Sent to client in active clarification invitation; awaiting submitted response."
                )
                remaining = req.explanation
                follow_q = linked_pending_q.prompt
                follow_why = linked_pending_q.helper_text or "Pending client response."
                follow_choices = [
                    o.label for o in linked_pending_q.options if not o.is_special
                ]
            else:
                status = "still_unclear"
                explanation = (
                    f"Initial analysis classified this requirement as '{req.category}': {req.explanation}"
                )
                remaining = req.explanation
                follow_q = initial_q
                follow_why = (
                    linked_brief_q.why_it_matters
                    if linked_brief_q
                    else f"Additional concrete detail needed for '{req.title}'."
                )
                follow_choices = (
                    list(linked_brief_q.suggested_choices_json or [])
                    if linked_brief_q
                    else []
                )

            rec = RequirementClarificationRecord(
                id=_uid("clr"),
                brief_id=brief_record.id,
                requirement_id=req.id,
                position=idx,
                requirement_title=req.title,
                original_requirement_text=f"{req.title}: {req.explanation}",
                original_source=orig_source,
                current_status=status,
                previous_status=None,
                client_question=initial_q,
                client_answer=None,
                remaining_information_needed=remaining,
                resolution_explanation=explanation,
                supporting_evidence_json=evidence_items,
                follow_up_question=follow_q,
                follow_up_why=follow_why,
                follow_up_choices_json=follow_choices,
                asked_questions_history_json=asked_hist,
                manual_review_flagged=False,
                freelancer_review_status="approved" if status == "confirmed" else "pending",
                updated_at=now_iso,
            )
            rec.revisions.append(
                ClarityRevisionRecord(
                    id=_uid("crev"),
                    clarification_id=rec.id,
                    brief_id=brief_record.id,
                    requirement_id=req.id,
                    actor="system_initial",
                    action="initialized",
                    from_status=None,
                    to_status=status,
                    client_question=initial_q,
                    client_answer=None,
                    explanation=explanation,
                    follow_up_question=follow_q,
                    evidence_snapshot_json=evidence_items,
                    created_at=now_iso,
                )
            )
            brief_record.clarifications.append(rec)

        return list(brief_record.clarifications)

    def mark_awaiting_for_invitation(
        self,
        *,
        brief_record: BriefRecord,
        invitation: ClientInvitationRecord,
    ) -> None:
        self.ensure_clarifications_for_brief(brief_record, latest_invitation=invitation)
        clr_by_req = {c.requirement_id: c for c in brief_record.clarifications}
        now_iso = _now_iso()

        for q in invitation.questions:
            if not q.linked_requirement_id:
                continue
            rec = clr_by_req.get(q.linked_requirement_id)
            if rec is None:
                continue
            if rec.current_status == "confirmed" or rec.freelancer_review_status == "manually_resolved":
                continue

            prev = rec.current_status
            history = list(rec.asked_questions_history_json or [])
            if not any(h.strip().lower() == q.prompt.strip().lower() for h in history):
                history.append(q.prompt)

            rec.previous_status = prev
            rec.current_status = "awaiting_response"
            rec.client_question = q.prompt
            rec.asked_questions_history_json = history
            rec.follow_up_question = q.prompt
            rec.follow_up_why = q.helper_text or "Sent to client in active clarification link."
            rec.follow_up_choices_json = [o.label for o in q.options if not o.is_special]
            rec.resolution_explanation = (
                "Clarification question included in active client invitation; awaiting client response."
            )
            rec.updated_at = now_iso
            rec.revisions.insert(
                0,
                ClarityRevisionRecord(
                    id=_uid("crev"),
                    clarification_id=rec.id,
                    brief_id=brief_record.id,
                    requirement_id=rec.requirement_id,
                    actor="system_initial",
                    action="invitation_sent",
                    from_status=prev,
                    to_status="awaiting_response",
                    client_question=q.prompt,
                    client_answer=None,
                    explanation="Question included in client clarification portal link.",
                    follow_up_question=q.prompt,
                    evidence_snapshot_json=list(rec.supporting_evidence_json or []),
                    created_at=now_iso,
                ),
            )

    def evaluate_submission(
        self,
        *,
        brief_record: BriefRecord,
        invitation: ClientInvitationRecord,
        responses_override: Optional[list] = None,
        feature_priorities_override: Optional[list] = None,
        budget_preference=None,
        mode: Literal["auto", "demo", "gemini"] = "auto",
    ) -> list[RequirementClarificationRecord]:
        """
        Evaluate every requirement against a submitted client questionnaire.
        """
        clarifications = self.ensure_clarifications_for_brief(brief_record)
        req_by_id = {r.id: r for r in brief_record.requirements}
        now_iso = _now_iso()

        # Build question & answer lookups
        q_by_id = {q.id: q for q in invitation.questions}
        raw_responses = responses_override if responses_override is not None else invitation.responses
        resp_by_qid: dict[str, tuple[list[str], Optional[str], Optional[str], str]] = {}
        voice_meta_by_qid: dict[str, dict[str, Optional[str]]] = {}
        all_answer_strings: list[str] = []

        for r in raw_responses:
            qid = r.question_id
            sel = list(
                getattr(r, "selected_options", None)
                or getattr(r, "selected_options_json", None)
                or []
            )
            other_txt = getattr(r, "other_text", None)
            eng_trans = getattr(r, "english_translation", None)
            orig_trans = getattr(r, "original_transcript", None)
            t_conf = getattr(r, "transcript_confidence", None)
            det_lang = getattr(r, "detected_language", None)
            txt_ans = (
                eng_trans.strip()
                if eng_trans and eng_trans.strip()
                else getattr(r, "text_answer", None)
            )
            formatted = _format_answer_text(sel, other_txt, txt_ans)
            if orig_trans and orig_trans.strip() and orig_trans.strip() != (txt_ans or "").strip():
                formatted = f"{formatted} [Original {det_lang or 'voice'}: {orig_trans.strip()}]".strip()
            resp_by_qid[qid] = (sel, other_txt, txt_ans, formatted)
            if t_conf or orig_trans or eng_trans:
                voice_meta_by_qid[qid] = {
                    "transcript_confidence": t_conf,
                    "detected_language": det_lang,
                    "original_transcript": orig_trans,
                    "english_translation": eng_trans,
                }
            if formatted:
                all_answer_strings.append(formatted)

        # Map questions -> requirement_id (explicit link, keyword overlap, or domain category synonyms)
        domain_synonyms: dict[str, tuple[str, ...]] = {
            "authentication": ("login", "log in", "auth", "account", "role", "access", "sso", "password"),
            "payments": ("stripe", "payment", "invoice", "net-30", "billing", "checkout", "subscription"),
            "integrations": ("csv", "export", "erp", "quickbooks", "api", "sync", "webhook", "slack"),
            "delivery": ("deadline", "timeline", "launch", "schedule", "milestone"),
            "functionality": ("dashboard", "map", "tracking", "notification", "report", "portal"),
        }
        q_for_req: dict[str, list] = {}
        for q in invitation.questions:
            if q.linked_requirement_id:
                q_for_req.setdefault(q.linked_requirement_id, []).append(q)
                continue
            q_tokens = _norm_tokens(q.prompt)
            best_req_id: Optional[str] = None
            best_score = 0
            q_cat_terms = domain_synonyms.get(getattr(q, "category", ""), ())
            for req in brief_record.requirements:
                req_text_low = f"{req.title} {req.explanation}".lower()
                r_tokens = _norm_tokens(req_text_low)
                score = len(q_tokens & r_tokens)
                if q_cat_terms and any(term in req_text_low for term in q_cat_terms):
                    score += 2
                if score > best_score:
                    best_score = score
                    best_req_id = req.id
            if best_req_id and best_score >= 2:
                q_for_req.setdefault(best_req_id, []).append(q)

        # Map feature priorities -> requirement_id
        fp_by_id = {fp.id: fp for fp in invitation.feature_priorities}
        prio_by_req_id: dict[str, tuple[str, Optional[str]]] = {}
        raw_fps = (
            feature_priorities_override
            if feature_priorities_override is not None
            else invitation.feature_priorities
        )
        for fp_item in raw_fps:
            fp_rec = fp_by_id.get(fp_item.id) if hasattr(fp_item, "id") else None
            c_prio = getattr(fp_item, "client_priority", None)
            c_note = getattr(fp_item, "client_note", None)
            req_id = getattr(fp_rec, "requirement_id", None) if fp_rec else getattr(fp_item, "requirement_id", None)
            if req_id and c_prio:
                prio_by_req_id[req_id] = (c_prio, c_note)

        joined_answers_blob = "\n".join(all_answer_strings)

        use_gemini = mode == "gemini" or (
            mode == "auto" and self.gemini.settings.is_gemini_configured
        )

        if use_gemini:
            try:
                self._evaluate_with_gemini(
                    brief_record=brief_record,
                    clarifications=clarifications,
                    req_by_id=req_by_id,
                    q_for_req=q_for_req,
                    resp_by_qid=resp_by_qid,
                    prio_by_req_id=prio_by_req_id,
                    joined_answers_blob=joined_answers_blob,
                    budget_preference=budget_preference or invitation.budget_preference,
                    now_iso=now_iso,
                )
                self._enforce_unclear_voice_guard(
                    clarifications=clarifications,
                    q_for_req=q_for_req,
                    voice_meta_by_qid=voice_meta_by_qid,
                    now_iso=now_iso,
                )
                return list(brief_record.clarifications)
            except (GeminiUnavailableError, GeminiAPIError) as exc:
                # Technical constraint: if AI evaluation fails, retain previous status and flag for manual review!
                for rec in clarifications:
                    prev = rec.current_status
                    rec.previous_status = prev
                    rec.manual_review_flagged = True
                    rec.resolution_explanation = (
                        f"Retained '{prev.replace('_', ' ').title()}' status because live AI evaluation failed ({exc}). Flagged for manual freelancer review."
                    )
                    rec.updated_at = now_iso
                    rec.revisions.insert(
                        0,
                        ClarityRevisionRecord(
                            id=_uid("crev"),
                            clarification_id=rec.id,
                            brief_id=brief_record.id,
                            requirement_id=rec.requirement_id,
                            actor="ai_fallback",
                            action="ai_failed_retained",
                            from_status=prev,
                            to_status=prev,
                            client_question=rec.client_question,
                            client_answer=rec.client_answer,
                            explanation=rec.resolution_explanation,
                            follow_up_question=rec.follow_up_question,
                            evidence_snapshot_json=list(rec.supporting_evidence_json or []),
                            created_at=now_iso,
                        ),
                    )
                return list(brief_record.clarifications)

        self._evaluate_deterministic(
            brief_record=brief_record,
            clarifications=clarifications,
            req_by_id=req_by_id,
            q_for_req=q_for_req,
            resp_by_qid=resp_by_qid,
            prio_by_req_id=prio_by_req_id,
            joined_answers_blob=joined_answers_blob,
            budget_preference=budget_preference or invitation.budget_preference,
            now_iso=now_iso,
        )
        self._enforce_unclear_voice_guard(
            clarifications=clarifications,
            q_for_req=q_for_req,
            voice_meta_by_qid=voice_meta_by_qid,
            now_iso=now_iso,
        )
        return list(brief_record.clarifications)

    def _enforce_unclear_voice_guard(
        self,
        *,
        clarifications: list[RequirementClarificationRecord],
        q_for_req: dict[str, list],
        voice_meta_by_qid: dict[str, dict[str, Optional[str]]],
        now_iso: str,
    ) -> None:
        """Unclear voice transcriptions must never automatically confirm or clarify a requirement."""
        if not voice_meta_by_qid:
            return
        for rec in clarifications:
            if rec.freelancer_review_status == "manually_resolved":
                continue
            linked_qs = q_for_req.get(rec.requirement_id, [])
            if not linked_qs:
                continue
            primary_q = linked_qs[0]
            meta = voice_meta_by_qid.get(primary_q.id)
            if meta and meta.get("transcript_confidence") == "unclear":
                prev = rec.current_status
                rec.previous_status = prev
                rec.current_status = "still_unclear"
                rec.manual_review_flagged = True
                rec.resolution_explanation = (
                    "Client answered via voice, but speech transcription confidence was 'unclear'. "
                    "Requirement cannot be marked confirmed or clarified until reviewed or repeated."
                )
                rec.remaining_information_needed = (
                    f"Verify or repeat spoken response for: {rec.requirement_title}"
                )
                rec.follow_up_question = (
                    f"Parts of your spoken answer for '{rec.requirement_title}' were unclear. Could you clarify or type the exact decision?"
                )
                rec.follow_up_why = "Low-confidence speech transcripts must not become confirmed scope."
                rec.updated_at = now_iso

    def _evaluate_deterministic(
        self,
        *,
        brief_record: BriefRecord,
        clarifications: list[RequirementClarificationRecord],
        req_by_id: dict[str, RequirementRecord],
        q_for_req: dict[str, list],
        resp_by_qid: dict[str, tuple[list[str], Optional[str], Optional[str], str]],
        prio_by_req_id: dict[str, tuple[str, Optional[str]]],
        joined_answers_blob: str,
        budget_preference,
        now_iso: str,
    ) -> None:
        raw_lower = brief_record.raw_client_request.lower()
        answers_lower = joined_answers_blob.lower()
        existing_q_prompts = {q.question.lower() for q in brief_record.questions}

        # Check cross-answer contradictions globally
        client_denies_login = (
            "no accounts" in answers_lower
            or "no login" in answers_lower
            or "not applicable" in answers_lower and "auth" in answers_lower
        )
        client_specifies_roles = any(
            role_kw in answers_lower
            for role_kw in ["admin", "staff", "role permissions", "buyer account", "two-factor"]
        )

        budget_is_tight = False
        timeline_is_urgent = False
        if budget_preference is not None:
            b_str = (getattr(budget_preference, "approximate_budget", "") or "").lower()
            t_str = (getattr(budget_preference, "preferred_timeline", "") or "").lower()
            flex = (getattr(budget_preference, "budget_flexibility", "") or "").lower()
            phasing = (getattr(budget_preference, "willing_to_phase", "") or "").lower()
            budget_is_tight = ("under" in b_str or flex == "strict") and phasing == "no"
            timeline_is_urgent = ("2-4 week" in t_str or "asap" in t_str) and phasing == "no"

        for rec in clarifications:
            req = req_by_id.get(rec.requirement_id)
            if req is None:
                continue

            # Preserve manually resolved freelancer overrides unless explicitly re-opened
            if rec.freelancer_review_status == "manually_resolved":
                continue

            prev_status = rec.current_status
            rec.previous_status = prev_status
            rec.manual_review_flagged = False

            linked_qs = q_for_req.get(rec.requirement_id, [])
            primary_q = linked_qs[0] if linked_qs else None
            matched_ans = resp_by_qid.get(primary_q.id) if primary_q else None
            prio_tuple = prio_by_req_id.get(rec.requirement_id)
            chosen_prio = prio_tuple[0] if prio_tuple else None
            prio_note = prio_tuple[1] if prio_tuple else None

            sel_opts, other_txt, txt_ans, formatted_ans = matched_ans or ([], None, None, "")
            question_prompt = primary_q.prompt if primary_q else rec.client_question
            if prio_note and not formatted_ans:
                formatted_ans = f"Feature Priority Note ({chosen_prio}): {prio_note}"

            title_lower = req.title.lower()
            orig_verified = bool(
                req.source_evidence
                and find_quote_span(brief_record.raw_client_request, req.source_evidence)[2]
            )

            # Build immutable evidence snapshot keeping original_request separate from client_response
            evidence_list = [
                ev
                for ev in list(rec.supporting_evidence_json or [])
                if ev.get("sourceType") != "client_response"
            ]
            if not evidence_list and req.source_evidence and orig_verified:
                evidence_list.append(
                    ClarityEvidenceItemSchema(
                        source_type="original_request",
                        quote=req.source_evidence,
                        verified=True,
                        recorded_at=now_iso,
                        note="Immutable original client request excerpt.",
                    ).model_dump(by_alias=True)
                )

            new_status: ClarityStatus
            explanation: str
            remaining_info: Optional[str] = None
            cand_follow_q: Optional[str] = None
            cand_follow_why: Optional[str] = None
            cand_follow_choices: list[str] = []

            # Case A: Originally confirmed requirement — check for contradiction from client submission
            if prev_status == "confirmed" and orig_verified:
                is_auth_req = any(k in title_lower for k in ("login", "log in", "account", "auth", "role"))
                is_auth_conflict = is_auth_req and (
                    chosen_prio == "not_needed"
                    or "not applicable" in formatted_ans.lower()
                    or "no login" in formatted_ans.lower()
                    or "no account" in formatted_ans.lower()
                    or client_denies_login
                )
                is_scope_drop_conflict = chosen_prio == "not_needed" and (
                    "must" in req.explanation.lower() or "critical" in req.explanation.lower() or req.impact_level == "high"
                )
                if is_auth_conflict or is_scope_drop_conflict:
                    new_status = "conflicting"
                    explanation = (
                        "Contradiction detected: the original client request required this capability, "
                        "but the submitted questionnaire response excluded or conflicted with it."
                    )
                    remaining_info = (
                        "Confirm whether the original requirement is excluded from scope or remains mandatory for launch."
                    )
                    if formatted_ans or chosen_prio:
                        evidence_list.append(
                            ClarityEvidenceItemSchema(
                                source_type="client_response",
                                quote=formatted_ans or f"Marked feature priority as '{chosen_prio}'",
                                verified=True,
                                recorded_at=now_iso,
                                note="Contradicts original client request.",
                            ).model_dump(by_alias=True)
                        )
                    cand_follow_q = f"Your initial request mentioned '{req.title}', but the questionnaire excluded it. Which behavior should apply for v1?"
                    cand_follow_why = "Conflicting requirement instructions cannot be safely built without confirmation."
                    cand_follow_choices = [
                        f"Keep '{req.title}' in v1 as originally described",
                        f"Exclude '{req.title}' from v1 completely",
                        "Move to Phase 2 backlog",
                    ]
                else:
                    new_status = "confirmed"
                    explanation = "Confirmed verbatim in the original client request with no conflicting client updates."
                    if formatted_ans:
                        evidence_list.append(
                            ClarityEvidenceItemSchema(
                                source_type="client_response",
                                quote=formatted_ans,
                                verified=True,
                                recorded_at=now_iso,
                                note="Corroborated by Client Clarification Portal answer.",
                            ).model_dump(by_alias=True)
                        )
            else:
                # Case B: Unclear / Missing / Awaiting / Previously unresolved requirement
                # Check unanswered when linked question exists in invitation
                if primary_q is not None and not formatted_ans:
                    new_status = "still_unclear"
                    explanation = (
                        "Client submitted the questionnaire without providing an answer for this linked question."
                    )
                    remaining_info = (
                        f"Client response needed for: {primary_q.prompt}"
                    )
                    cand_follow_q = f"You skipped '{req.title}' in the last step — can you clarify the expected behavior for launch?"
                    cand_follow_why = "Unanswered clarification questions remain open assumptions."
                    cand_follow_choices = [
                        o.label for o in primary_q.options if not o.is_special
                    ]
                elif primary_q is None and not formatted_ans and not chosen_prio:
                    new_status = "still_unclear"
                    explanation = (
                        "No questionnaire response or priority confirmation mapped to this requirement yet."
                    )
                    remaining_info = req.explanation
                    cand_follow_q = f"What specific acceptance criteria should apply to '{req.title}'?"
                    cand_follow_why = "Missing explicit confirmation from client."
                    cand_follow_choices = []
                else:
                    ans_lower = formatted_ans.lower()

                    # 1. Check contradictions first
                    auth_contradiction = (
                        ("login" in title_lower or "auth" in title_lower or "account" in title_lower or "role" in title_lower)
                        and (
                            ("login" in raw_lower and ("not applicable" in ans_lower or "no login" in ans_lower or "no account" in ans_lower))
                            or (client_denies_login and client_specifies_roles)
                        )
                    )
                    budget_complexity_conflict = (
                        chosen_prio == "must_have"
                        and (budget_is_tight or timeline_is_urgent)
                        and any(k in title_lower for k in ["live", "map", "erp", "real-time", "ai", "custom sync"])
                    )
                    explicit_contradiction = (
                        ("phase 2" in ans_lower and "must" in ans_lower)
                        or ("not needed" in ans_lower and chosen_prio == "must_have")
                        or ("unlimited" in ans_lower and "lean" in ans_lower)
                    )

                    if auth_contradiction or budget_complexity_conflict or explicit_contradiction:
                        new_status = "conflicting"
                        if auth_contradiction:
                            explanation = (
                                "Conflicting evidence: login/role access was referenced in the original request or another answer, "
                                "while the response rejected authentication/accounts."
                            )
                            remaining_info = "Reconcile whether users authenticate or access remains anonymous."
                        elif budget_complexity_conflict:
                            explanation = (
                                f"Conflict detected between marking '{req.title}' as Must Have and selecting a strict budget/urgent timeline with no phasing."
                            )
                            remaining_info = "Confirm whether to keep in v1 (adjusting timeline/budget) or move to Phase 2."
                        else:
                            explanation = (
                                "Client answer contains conflicting statements regarding v1 scope vs. deferral."
                            )
                            remaining_info = "Clarify whether this capability belongs in Phase 1 or Phase 2."

                        if formatted_ans:
                            evidence_list.append(
                                ClarityEvidenceItemSchema(
                                    source_type="client_response",
                                    quote=formatted_ans,
                                    verified=True,
                                    recorded_at=now_iso,
                                    note="Conflicting statement recorded from client questionnaire.",
                                ).model_dump(by_alias=True)
                            )
                        cand_follow_q = f"Please resolve the scope conflict for '{req.title}': keep mandatory in Phase 1 or defer to Phase 2?"
                        cand_follow_why = "Engineering cannot satisfy contradictory scope and constraint directives simultaneously."
                        cand_follow_choices = [
                            "Keep in Phase 1 (adjust timeline/budget if needed)",
                            "Defer to Phase 2 to protect budget & deadline",
                            "Discuss trade-offs on a 10-minute call",
                        ]
                    else:
                        # 2. Check vague / uncertain / irrelevant response
                        is_vague, is_irrelevant, vague_reason = _detect_vague_or_irrelevant(
                            req_title=req.title,
                            req_explanation=req.explanation,
                            question_prompt=question_prompt,
                            selected_options=sel_opts,
                            other_text=other_txt,
                            text_answer=txt_ans,
                        )
                        if is_vague or is_irrelevant:
                            new_status = "still_unclear"
                            explanation = vague_reason
                            remaining_info = f"Concrete decision required for '{req.title}'."
                            if formatted_ans:
                                evidence_list.append(
                                    ClarityEvidenceItemSchema(
                                        source_type="client_response",
                                        quote=formatted_ans,
                                        verified=False,
                                        recorded_at=now_iso,
                                        note="Submitted response lacked specificity or relevance; requirement NOT marked resolved.",
                                    ).model_dump(by_alias=True)
                                )
                            cand_follow_q = (
                                f"We still need a concrete choice for '{req.title}' — which specific option should v1 implement?"
                            )
                            cand_follow_why = "Previous reply was too vague/incomplete to safely finalize technical scope."
                            cand_follow_choices = (
                                [o.label for o in primary_q.options if not o.is_special]
                                if primary_q
                                else [
                                    "Use simple studio default for v1",
                                    "Specify custom rule in short note",
                                    "Defer to Phase 2",
                                ]
                            )
                        else:
                            # 3. Check partial resolution vs full clarification
                            has_partial_qualifier = any(
                                pq in ans_lower for pq in PARTIAL_QUALIFIERS
                            )
                            needs_more_info_prio = chosen_prio == "need_more_info"
                            mixed_not_sure = (
                                "not sure" in ans_lower
                                and any(
                                    o.strip().lower() not in {"not sure yet", "not sure", "other"}
                                    for o in sel_opts
                                )
                            )
                            ambiguous_other_only = (
                                any(o.strip().lower() == "other" for o in sel_opts)
                                and len((other_txt or "").strip()) < 22
                                and not txt_ans
                            )

                            if (
                                has_partial_qualifier
                                or needs_more_info_prio
                                or mixed_not_sure
                                or ambiguous_other_only
                            ):
                                new_status = "partially_clarified"
                                explanation = (
                                    f"Client provided directional input ('{formatted_ans}'), "
                                    "but secondary rules or final confirmation are still incomplete."
                                )
                                remaining_info = (
                                    f"Confirm the remaining edge cases or exact workflow details for '{req.title}'."
                                )
                                if formatted_ans:
                                    evidence_list.append(
                                        ClarityEvidenceItemSchema(
                                            source_type="client_response",
                                            quote=formatted_ans,
                                            verified=True,
                                            recorded_at=now_iso,
                                            note="Partially clarified via client response (follow-up needed).",
                                        ).model_dump(by_alias=True)
                                    )
                                cand_follow_q = f"Thanks for clarifying part of '{req.title}' — can you lock down the remaining detail for v1?"
                                cand_follow_why = "Avoids partial scope ambiguity before sprint estimation."
                                cand_follow_choices = [
                                    "Use minimal v1 workflow only",
                                    "Include edge-case handling in v1",
                                    "Defer edge-case workflow to Phase 2",
                                ]
                            elif not formatted_ans and chosen_prio in {
                                "must_have",
                                "should_have",
                                "could_have",
                                "not_needed",
                            }:
                                # Priority alone does NOT clarify missing acceptance rules!
                                new_status = "partially_clarified"
                                explanation = (
                                    f"Client set priority to '{chosen_prio.replace('_', ' ').title()}', "
                                    "but functional acceptance rules were not yet answered."
                                )
                                remaining_info = f"Clarify exact functional behavior for '{req.title}'."
                                evidence_list.append(
                                    ClarityEvidenceItemSchema(
                                        source_type="client_response",
                                        quote=f"Feature Priority selected: {chosen_prio.replace('_', ' ').title()}",
                                        verified=True,
                                        recorded_at=now_iso,
                                        note="Priority selected, functional details still open.",
                                    ).model_dump(by_alias=True)
                                )
                                cand_follow_q = f"Since '{req.title}' is marked {chosen_prio.replace('_', ' ').title()}, which concrete workflow should be built?"
                                cand_follow_why = "Priority alone is not enough to implement the feature."
                                cand_follow_choices = []
                            else:
                                # Genuine specific & non-contradictory answer -> Clarified!
                                new_status = "clarified"
                                explanation = (
                                    f"Clarified by specific, relevant client response: \"{formatted_ans}\"."
                                )
                                remaining_info = None
                                evidence_list.append(
                                    ClarityEvidenceItemSchema(
                                        source_type="client_response",
                                        quote=formatted_ans,
                                        verified=True,
                                        recorded_at=now_iso,
                                        note="Verified specific client clarification response.",
                                    ).model_dump(by_alias=True)
                                )

            # Persist non-repetitive follow-up when unresolved
            history = list(rec.asked_questions_history_json or [])
            final_fu_q: Optional[str] = None
            final_fu_why: Optional[str] = None
            final_fu_choices: list[str] = []

            if new_status in {"partially_clarified", "still_unclear", "conflicting"}:
                final_fu_q, final_fu_why, final_fu_choices = _ensure_unique_follow_up(
                    req_title=req.title,
                    candidate_prompt=cand_follow_q,
                    candidate_why=cand_follow_why,
                    candidate_choices=cand_follow_choices,
                    history=history,
                    status=new_status,
                )
                history.append(final_fu_q)

                if final_fu_q.lower() not in existing_q_prompts:
                    brief_record.questions.append(
                        QuestionRecord(
                            id=_uid("q"),
                            brief_id=brief_record.id,
                            question=final_fu_q,
                            why_it_matters=final_fu_why,
                            affected_requirement=req.title,
                            priority="high" if req.impact_level == "high" or new_status == "conflicting" else "medium",
                            suggested_choices_json=final_fu_choices,
                            status="pending",
                        )
                    )
                    existing_q_prompts.add(final_fu_q.lower())

            # Keep BriefRecord Requirement category truthful
            if new_status in {"confirmed", "clarified"}:
                req.category = "confirmed"
                req.verification_status = "confirmed"
            else:
                req.category = "unclear"
                req.verification_status = "needs_review"

            rec.current_status = new_status
            rec.client_question = question_prompt
            rec.client_answer = formatted_ans or (f"Priority: {chosen_prio}" if chosen_prio else None)
            rec.remaining_information_needed = remaining_info
            rec.resolution_explanation = explanation
            rec.supporting_evidence_json = evidence_list
            rec.follow_up_question = final_fu_q
            rec.follow_up_why = final_fu_why
            rec.follow_up_choices_json = final_fu_choices
            rec.asked_questions_history_json = history
            rec.updated_at = now_iso

            rec.revisions.insert(
                0,
                ClarityRevisionRecord(
                    id=_uid("crev"),
                    clarification_id=rec.id,
                    brief_id=brief_record.id,
                    requirement_id=rec.requirement_id,
                    actor="ai_evaluation",
                    action="evaluated",
                    from_status=prev_status,
                    to_status=new_status,
                    client_question=question_prompt,
                    client_answer=rec.client_answer,
                    explanation=explanation,
                    follow_up_question=final_fu_q,
                    evidence_snapshot_json=evidence_list,
                    created_at=now_iso,
                ),
            )

    def _evaluate_with_gemini(
        self,
        *,
        brief_record: BriefRecord,
        clarifications: list[RequirementClarificationRecord],
        req_by_id: dict[str, RequirementRecord],
        q_for_req: dict[str, list],
        resp_by_qid: dict[str, tuple[list[str], Optional[str], Optional[str], str]],
        prio_by_req_id: dict[str, tuple[str, Optional[str]]],
        joined_answers_blob: str,
        budget_preference,
        now_iso: str,
    ) -> None:
        req_lines = []
        for rec in clarifications:
            hist = "; ".join(rec.asked_questions_history_json or [])
            req_lines.append(
                f"- ID={rec.requirement_id} | Title={rec.requirement_title} | Current={rec.current_status} "
                f"| OriginalText={rec.original_requirement_text} | PriorQuestions={hist or 'None'}"
            )

        ans_lines = []
        for rec in clarifications:
            for q in q_for_req.get(rec.requirement_id, []):
                ans = resp_by_qid.get(q.id, ([], None, None, "UNANSWERED"))[3] or "UNANSWERED"
                ans_lines.append(f"- ReqID={rec.requirement_id} | Q='{q.prompt}' | A='{ans}'")
            if rec.requirement_id in prio_by_req_id:
                p, n = prio_by_req_id[rec.requirement_id]
                ans_lines.append(f"- ReqID={rec.requirement_id} | FeaturePriority={p} | Note={n or 'None'}")

        if budget_preference is not None:
            ans_lines.append(
                f"- Budget={budget_preference.approximate_budget} ({budget_preference.budget_flexibility}), "
                f"Timeline={budget_preference.preferred_timeline}, Phasing={budget_preference.willing_to_phase}"
            )

        ai_out = self.gemini.evaluate_clarity_loop(
            project_name=brief_record.name,
            client_name=brief_record.client_name,
            raw_client_request=brief_record.raw_client_request,
            requirements_context="\n".join(req_lines),
            client_answers_context="\n".join(ans_lines) or "No client answers submitted.",
        )

        # Evaluate deterministic first as safety net, then apply verified Gemini judgments
        self._evaluate_deterministic(
            brief_record=brief_record,
            clarifications=clarifications,
            req_by_id=req_by_id,
            q_for_req=q_for_req,
            resp_by_qid=resp_by_qid,
            prio_by_req_id=prio_by_req_id,
            joined_answers_blob=joined_answers_blob,
            budget_preference=budget_preference,
            now_iso=now_iso,
        )

        eval_by_req = {item.requirement_id: item for item in ai_out.evaluations}
        for rec in clarifications:
            item = eval_by_req.get(rec.requirement_id)
            req = req_by_id.get(rec.requirement_id)
            if not item or not req or rec.freelancer_review_status == "manually_resolved":
                continue

            # Validate AI-cited quotes against actual source texts!
            orig_ok = bool(
                item.cited_original_quote
                and find_quote_span(brief_record.raw_client_request, item.cited_original_quote)[2]
            )
            client_ok = bool(
                item.cited_client_quote
                and joined_answers_blob
                and find_quote_span(joined_answers_blob, item.cited_client_quote)[2]
            )

            target_status = item.evaluated_status
            fabricated_in_eval = detect_fabricated_specifics(
                f"{item.resolution_explanation} {item.remaining_information_needed or ''}",
                f"{brief_record.raw_client_request}\n{joined_answers_blob}",
            )
            # Never let deterministic vague/conflicting guards or fabricated specifics mark resolved
            if fabricated_in_eval and target_status in {"confirmed", "clarified"}:
                target_status = "still_unclear"
            elif rec.current_status in {"conflicting", "still_unclear"} and not client_ok:
                target_status = rec.current_status
            elif target_status == "confirmed" and not orig_ok:
                target_status = "clarified" if client_ok else "still_unclear"
            elif target_status == "clarified" and not client_ok:
                target_status = "still_unclear"

            evidence_list = list(rec.supporting_evidence_json or [])
            if item.cited_client_quote and client_ok:
                if not any(
                    ev.get("sourceType") == "client_response"
                    and item.cited_client_quote.lower() in (ev.get("quote") or "").lower()
                    for ev in evidence_list
                ):
                    evidence_list.append(
                        ClarityEvidenceItemSchema(
                            source_type="client_response",
                            quote=item.cited_client_quote,
                            verified=True,
                            recorded_at=now_iso,
                            note="Verified AI-extracted quote from submitted client response.",
                        ).model_dump(by_alias=True)
                    )

            history = list(rec.asked_questions_history_json or [])
            fu_q = rec.follow_up_question
            fu_why = rec.follow_up_why
            fu_choices = list(rec.follow_up_choices_json or [])

            if target_status in {"partially_clarified", "still_unclear", "conflicting"}:
                fu_q, fu_why, fu_choices = _ensure_unique_follow_up(
                    req_title=rec.requirement_title,
                    candidate_prompt=item.follow_up_question or fu_q,
                    candidate_why=item.follow_up_why or fu_why,
                    candidate_choices=item.follow_up_choices or fu_choices,
                    history=history,
                    status=target_status,
                )
                if not any(h.strip().lower() == fu_q.strip().lower() for h in history):
                    history.append(fu_q)
            else:
                fu_q = None
                fu_why = None
                fu_choices = []

            prev = rec.current_status
            rec.current_status = target_status
            rec.resolution_explanation = item.resolution_explanation
            rec.remaining_information_needed = item.remaining_information_needed
            rec.supporting_evidence_json = evidence_list
            rec.follow_up_question = fu_q
            rec.follow_up_why = fu_why
            rec.follow_up_choices_json = fu_choices
            rec.asked_questions_history_json = history
            rec.updated_at = now_iso

            if target_status in {"confirmed", "clarified"}:
                req.category = "confirmed"
                req.verification_status = "confirmed"
            else:
                req.category = "unclear"
                req.verification_status = "needs_review"

            if prev != target_status and rec.revisions:
                rec.revisions[0].to_status = target_status
                rec.revisions[0].explanation = item.resolution_explanation
                rec.revisions[0].follow_up_question = fu_q
                rec.revisions[0].evidence_snapshot_json = evidence_list

    def review_requirement(
        self,
        *,
        brief_record: BriefRecord,
        clarification: RequirementClarificationRecord,
        payload: ClarityReviewRequest,
    ) -> RequirementClarificationRecord:
        now_iso = _now_iso()
        prev_status = clarification.current_status
        req = next(
            (r for r in brief_record.requirements if r.id == clarification.requirement_id),
            None,
        )
        evidence_list = list(clarification.supporting_evidence_json or [])
        reason = (payload.reason or "").strip()

        if payload.action == "mark_resolved":
            if len(reason) < 3:
                raise BriefReadyError(
                    "Please enter a short reason explaining how this requirement was manually resolved.",
                    status_code=422,
                    code="resolution_reason_required",
                )
            new_status: ClarityStatus = (
                "confirmed" if prev_status == "confirmed" else "clarified"
            )
            clarification.previous_status = prev_status
            clarification.current_status = new_status
            clarification.freelancer_review_status = "manually_resolved"
            clarification.freelancer_review_note = reason
            clarification.remaining_information_needed = None
            clarification.follow_up_question = None
            clarification.follow_up_why = None
            clarification.follow_up_choices_json = []
            clarification.manual_review_flagged = False
            clarification.resolution_explanation = f"Manually marked resolved by freelancer: {reason}"
            evidence_list.append(
                ClarityEvidenceItemSchema(
                    source_type="freelancer_resolution",
                    quote=reason,
                    verified=True,
                    recorded_at=now_iso,
                    note="Freelancer manual resolution decision.",
                ).model_dump(by_alias=True)
            )
            clarification.supporting_evidence_json = evidence_list
            if req is not None:
                req.category = "confirmed"
                req.verification_status = "confirmed"
                if not req.source_evidence:
                    req.source_evidence = f"Freelancer Resolution: {reason}"
                    req.evidence_source = "manual"

        elif payload.action == "request_clarification":
            history = list(clarification.asked_questions_history_json or [])
            fu_q, fu_why, fu_choices = _ensure_unique_follow_up(
                req_title=clarification.requirement_title,
                candidate_prompt=payload.follow_up_question or clarification.follow_up_question,
                candidate_why=reason or clarification.follow_up_why,
                candidate_choices=payload.follow_up_choices or list(clarification.follow_up_choices_json or []),
                history=history,
                status=prev_status if prev_status in {"partially_clarified", "still_unclear", "conflicting"} else "still_unclear",  # type: ignore[arg-type]
            )
            if not any(h.strip().lower() == fu_q.strip().lower() for h in history):
                history.append(fu_q)

            new_status = "awaiting_response"
            clarification.previous_status = prev_status
            clarification.current_status = new_status
            clarification.freelancer_review_status = "clarification_requested"
            clarification.freelancer_review_note = reason or "Follow-up clarification requested."
            clarification.client_question = fu_q
            clarification.follow_up_question = fu_q
            clarification.follow_up_why = fu_why
            clarification.follow_up_choices_json = fu_choices
            clarification.asked_questions_history_json = history
            clarification.manual_review_flagged = False
            clarification.resolution_explanation = (
                reason or "Freelancer requested further clarification from client."
            )
            if req is not None:
                req.category = "unclear"
                req.verification_status = "needs_review"

            existing_prompts = {q.question.lower() for q in brief_record.questions}
            if fu_q.lower() not in existing_prompts:
                brief_record.questions.append(
                    QuestionRecord(
                        id=_uid("q"),
                        brief_id=brief_record.id,
                        question=fu_q,
                        why_it_matters=fu_why,
                        affected_requirement=clarification.requirement_title,
                        priority="high",
                        suggested_choices_json=fu_choices,
                        status="pending",
                    )
                )

        else:  # approve
            new_status = (
                prev_status
                if prev_status in {"confirmed", "clarified"}
                else "clarified"
            )
            clarification.previous_status = prev_status
            clarification.current_status = new_status
            clarification.freelancer_review_status = "approved"
            clarification.freelancer_review_note = reason or "Approved by freelancer."
            clarification.remaining_information_needed = None
            clarification.follow_up_question = None
            clarification.follow_up_why = None
            clarification.follow_up_choices_json = []
            clarification.manual_review_flagged = False
            clarification.resolution_explanation = (
                f"Freelancer approved resolution{f': {reason}' if reason else '.'}"
            )
            if req is not None:
                req.category = "confirmed"
                req.verification_status = "confirmed"

        clarification.updated_at = now_iso
        clarification.revisions.insert(
            0,
            ClarityRevisionRecord(
                id=_uid("crev"),
                clarification_id=clarification.id,
                brief_id=brief_record.id,
                requirement_id=clarification.requirement_id,
                actor="freelancer",
                action=payload.action,
                from_status=prev_status,
                to_status=clarification.current_status,
                client_question=clarification.client_question,
                client_answer=clarification.client_answer,
                explanation=clarification.resolution_explanation,
                follow_up_question=clarification.follow_up_question,
                evidence_snapshot_json=list(clarification.supporting_evidence_json or []),
                created_at=now_iso,
            ),
        )

        # Refresh final brief safely without touching raw_client_request
        schema_now = brief_record_to_schema(brief_record)
        brief_record.final_brief_json = build_final_brief(
            name=schema_now.name,
            client_name=schema_now.client_name,
            project_context=schema_now.project_context,
            requirements=schema_now.requirements,
            decisions=schema_now.decisions,
        ).model_dump(by_alias=True)
        brief_record.updated_at = now_iso
        return clarification

    def to_dashboard_schema(
        self,
        brief_record: BriefRecord,
    ) -> ClarityLoopDashboardSchema:
        items = sorted(brief_record.clarifications, key=lambda c: c.position)
        req_schemas: list[RequirementClarificationSchema] = []

        confirmed = 0
        clarified = 0
        partially = 0
        unclear = 0
        conflicting = 0
        awaiting = 0
        manual = 0

        for c in items:
            st = c.current_status
            if st == "confirmed":
                confirmed += 1
            elif st == "clarified":
                clarified += 1
            elif st == "partially_clarified":
                partially += 1
            elif st == "conflicting":
                conflicting += 1
            elif st == "awaiting_response":
                awaiting += 1
            else:
                unclear += 1
            if c.manual_review_flagged:
                manual += 1

            evidence = [
                ClarityEvidenceItemSchema.model_validate(e)
                for e in (c.supporting_evidence_json or [])
            ]
            revisions = [
                ClarityRevisionSchema(
                    id=rev.id,
                    actor=rev.actor,
                    action=rev.action,
                    from_status=rev.from_status,  # type: ignore[arg-type]
                    to_status=rev.to_status,  # type: ignore[arg-type]
                    client_question=rev.client_question,
                    client_answer=rev.client_answer,
                    explanation=rev.explanation,
                    follow_up_question=rev.follow_up_question,
                    evidence_snapshot=[
                        ClarityEvidenceItemSchema.model_validate(s)
                        for s in (rev.evidence_snapshot_json or [])
                    ],
                    created_at=rev.created_at,
                )
                for rev in c.revisions
            ]
            req_schemas.append(
                RequirementClarificationSchema(
                    id=c.id,
                    brief_id=c.brief_id,
                    requirement_id=c.requirement_id,
                    requirement_title=c.requirement_title,
                    original_requirement_text=c.original_requirement_text,
                    original_source=c.original_source,
                    current_status=c.current_status,  # type: ignore[arg-type]
                    previous_status=c.previous_status,  # type: ignore[arg-type]
                    client_question=c.client_question,
                    client_answer=c.client_answer,
                    remaining_information_needed=c.remaining_information_needed,
                    resolution_explanation=c.resolution_explanation,
                    supporting_evidence=evidence,
                    follow_up_question=c.follow_up_question,
                    follow_up_why=c.follow_up_why,
                    follow_up_choices=list(c.follow_up_choices_json or []),
                    asked_questions_history=list(c.asked_questions_history_json or []),
                    manual_review_flagged=c.manual_review_flagged,
                    freelancer_review_status=c.freelancer_review_status,  # type: ignore[arg-type]
                    freelancer_review_note=c.freelancer_review_note,
                    updated_at=c.updated_at,
                    revisions=revisions,
                )
            )

        summary = ClarityLoopSummarySchema(
            total_requirements=len(items),
            resolved_requirements=confirmed + clarified,
            confirmed_count=confirmed,
            clarified_count=clarified,
            partially_clarified_count=partially,
            still_unclear_count=unclear,
            conflicting_count=conflicting,
            awaiting_response_count=awaiting,
            manual_review_count=manual,
        )
        return ClarityLoopDashboardSchema(
            brief_id=brief_record.id,
            brief_name=brief_record.name,
            client_name=brief_record.client_name,
            summary=summary,
            requirements=req_schemas,
        )
