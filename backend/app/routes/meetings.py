from typing import Literal, Optional
from urllib.parse import urlencode

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, Query, Request, UploadFile, status
from fastapi.responses import RedirectResponse
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from ..auth_deps import get_current_freelancer, get_owned_brief_or_404
from ..config import get_settings
from ..database import get_db
from ..exceptions import AuthorizationError, BriefNotFoundError, BriefReadyError, ConflictError, EntityNotFoundError
from ..models import (
    BriefRecord,
    FreelancerRecord,
    MeetingRecord,
    MeetingSuggestionRecord,
    MeetingTranscriptRecord,
    SecurityAuditLogRecord,
)
from ..rate_limit import get_client_ip, google_oauth_limiter, meeting_live_limiter, meeting_mutation_limiter
from ..schemas import (
    CreateMeetingRequest,
    GoogleAuthUrlResponse,
    GoogleIntegrationStatusSchema,
    MeetingSchema,
    MeetingSuggestionSchema,
    MeetingTranscriptSchema,
    RescheduleMeetingRequest,
    ReviewMeetingSuggestionRequest,
    SecurityAuditLogSchema,
    UploadMeetingTranscriptRequest,
)
from ..schemas_meetings import (
    AnalyzeTranscriptRequest,
    AppendLiveSegmentsRequest,
    CopilotCapabilitiesSchema,
    CreateUploadMeetingRequest,
    FinishLiveSessionRequest,
    LiveSessionStateSchema,
    MeetingCopilotOverviewSchema,
    MeetingItemActionRequest,
    MeetingItemActionResponse,
    MeetingItemEventSchema,
    PasteTranscriptRequest,
    StartLiveSessionRequest,
    TranscriptDetailSchema,
    TranscriptStatusSchema,
)
from ..services.audio_transcription_service import compute_audio_digest
from ..services.audit_service import log_security_event
from ..services.google_calendar_service import GoogleCalendarService, has_meet_transcript_scope
from ..services.mapper import meeting_record_to_schema
from ..services.meeting_copilot_service import MAX_MEETING_AUDIO_BYTES, MeetingCopilotService, validate_meeting_audio
from ..services.transcript_parsing import MAX_DOCX_FILE_BYTES, decode_transcript_file

router = APIRouter(prefix="/api", tags=["meetings-and-google-calendar"])


def _get_owned_meeting_or_404(
    db: Session,
    brief_id: str,
    meeting_id: str,
    freelancer_id: str,
    request: Optional[Request] = None,
) -> MeetingRecord:
    rec = db.get(MeetingRecord, meeting_id)
    if rec is None or rec.brief_id != brief_id:
        raise EntityNotFoundError("Meeting", meeting_id)
    if rec.freelancer_id != freelancer_id:
        log_security_event(
            db,
            event_type="cross_account_meeting_denied",
            actor_type="freelancer",
            freelancer_id=freelancer_id,
            resource_type="meeting",
            resource_id=meeting_id,
            detail=f"Denied cross-account access attempt to meeting {meeting_id}.",
            ip_address=get_client_ip(request) if request else None,
            commit=True,
        )
        raise AuthorizationError("You do not have access to this meeting.")
    return rec


def _meeting_schema(rec: MeetingRecord) -> MeetingSchema:
    schema = meeting_record_to_schema(rec)
    schema.source_kind = "upload" if rec.source_kind == "upload" else "calendar"
    return schema


def _reject_upload_meeting(meeting: MeetingRecord) -> None:
    """Meetings created to hold an uploaded recording/transcript have no Google Calendar event."""
    if meeting.source_kind == "upload":
        raise ConflictError(
            "This meeting was created for an uploaded recording or transcript and is not on Google Calendar.",
            code="meeting_not_calendar",
        )


@router.get("/integrations/google/status", response_model=GoogleIntegrationStatusSchema)
def get_google_integration_status(
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> GoogleIntegrationStatusSchema:
    return GoogleCalendarService().get_status(db, current_freelancer.id)


@router.get("/integrations/google/auth-url", response_model=GoogleAuthUrlResponse)
def get_google_auth_url(
    request: Request,
    redirect_after: Optional[str] = Query(default="/app/meetings"),
    feature: Literal["calendar", "meet_transcripts"] = Query(default="calendar"),
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> GoogleAuthUrlResponse:
    google_oauth_limiter.check(f"gauth:{current_freelancer.id}:{get_client_ip(request)}")
    # Prevent open-redirect paths outside /app
    safe_redirect = redirect_after if (redirect_after or "").startswith("/app") else "/app/meetings"
    # feature=meet_transcripts adds the read-only Google Meet scope on top of the calendar scopes (incremental consent).
    auth_url, state = GoogleCalendarService().create_auth_url(
        db,
        freelancer_id=current_freelancer.id,
        redirect_after=safe_redirect,
        feature=feature,
    )
    return GoogleAuthUrlResponse(auth_url=auth_url, state=state)


@router.get("/integrations/google/callback")
def google_oauth_callback(
    request: Request,
    code: Optional[str] = Query(default=None),
    state: Optional[str] = Query(default=None),
    error: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
) -> RedirectResponse:
    google_oauth_limiter.check(f"gcb:{get_client_ip(request)}")
    settings = get_settings()
    base_app = settings.frontend_app_url.rstrip("/")

    if error:
        qs = urlencode({"google": "error", "reason": error[:120]})
        return RedirectResponse(url=f"{base_app}/app/meetings?{qs}", status_code=302)

    if not code or not state:
        qs = urlencode({"google": "error", "reason": "missing_code_or_state"})
        return RedirectResponse(url=f"{base_app}/app/meetings?{qs}", status_code=302)

    try:
        _conn, redirect_after = GoogleCalendarService().complete_oauth_callback(
            db,
            code=code,
            state=state,
            ip_address=get_client_ip(request),
        )
        safe_path = redirect_after if redirect_after.startswith("/app") else "/app/meetings"
        meet_flag = "&google_meet=granted" if has_meet_transcript_scope(_conn.scopes) else ""
        return RedirectResponse(url=f"{base_app}{safe_path}?google=connected{meet_flag}", status_code=302)
    except (AuthorizationError, BriefReadyError) as exc:
        qs = urlencode({"google": "error", "reason": exc.message[:140]})
        return RedirectResponse(url=f"{base_app}/app/meetings?{qs}", status_code=302)


@router.post("/integrations/google/disconnect")
def disconnect_google_account(
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    google_oauth_limiter.check(f"gdisc:{current_freelancer.id}:{get_client_ip(request)}")
    GoogleCalendarService().disconnect(
        db,
        freelancer_id=current_freelancer.id,
        ip_address=get_client_ip(request),
    )
    return {"disconnected": True}


@router.get("/briefs/{brief_id}/meetings", response_model=list[MeetingSchema])
def list_brief_meetings(
    brief_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> list[MeetingSchema]:
    get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    records = list(
        db.scalars(
            select(MeetingRecord)
            .where(
                MeetingRecord.brief_id == brief_id,
                MeetingRecord.freelancer_id == current_freelancer.id,
            )
            .order_by(MeetingRecord.start_time.asc())
        ).all()
    )
    return [_meeting_schema(m) for m in records]


@router.post(
    "/briefs/{brief_id}/meetings",
    response_model=MeetingSchema,
    status_code=status.HTTP_201_CREATED,
)
def create_brief_meeting(
    brief_id: str,
    payload: CreateMeetingRequest,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> MeetingSchema:
    meeting_mutation_limiter.check(f"mtg:{current_freelancer.id}:{get_client_ip(request)}")
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    rec = GoogleCalendarService().create_meeting(
        db,
        brief=brief,
        freelancer_id=current_freelancer.id,
        payload=payload,
        ip_address=get_client_ip(request),
    )
    return meeting_record_to_schema(rec)


@router.post("/briefs/{brief_id}/meetings/{meeting_id}/sync", response_model=MeetingSchema)
def sync_brief_meeting(
    brief_id: str,
    meeting_id: str,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> MeetingSchema:
    meeting_mutation_limiter.check(f"mtg:{current_freelancer.id}:{get_client_ip(request)}")
    get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    meeting = _get_owned_meeting_or_404(db, brief_id, meeting_id, current_freelancer.id, request)
    _reject_upload_meeting(meeting)
    updated = GoogleCalendarService().sync_meeting(
        db,
        meeting=meeting,
        freelancer_id=current_freelancer.id,
    )
    return meeting_record_to_schema(updated)


@router.patch("/briefs/{brief_id}/meetings/{meeting_id}", response_model=MeetingSchema)
def reschedule_brief_meeting(
    brief_id: str,
    meeting_id: str,
    payload: RescheduleMeetingRequest,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> MeetingSchema:
    meeting_mutation_limiter.check(f"mtg:{current_freelancer.id}:{get_client_ip(request)}")
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    meeting = _get_owned_meeting_or_404(db, brief_id, meeting_id, current_freelancer.id, request)
    _reject_upload_meeting(meeting)
    updated = GoogleCalendarService().reschedule_meeting(
        db,
        brief=brief,
        meeting=meeting,
        freelancer_id=current_freelancer.id,
        payload=payload,
        ip_address=get_client_ip(request),
    )
    return meeting_record_to_schema(updated)


@router.post("/briefs/{brief_id}/meetings/{meeting_id}/cancel", response_model=MeetingSchema)
def cancel_brief_meeting(
    brief_id: str,
    meeting_id: str,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> MeetingSchema:
    meeting_mutation_limiter.check(f"mtg:{current_freelancer.id}:{get_client_ip(request)}")
    get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    meeting = _get_owned_meeting_or_404(db, brief_id, meeting_id, current_freelancer.id, request)
    if meeting.source_kind == "upload":
        # Archive locally; there is no calendar event to cancel.
        from ..services.meeting_copilot_service import _now_iso

        meeting.status = "cancelled"
        meeting.cancelled_at = meeting.updated_at = _now_iso()
        db.commit()
        db.refresh(meeting)
        return _meeting_schema(meeting)
    updated = GoogleCalendarService().cancel_meeting(
        db,
        meeting=meeting,
        freelancer_id=current_freelancer.id,
        ip_address=get_client_ip(request),
    )
    return meeting_record_to_schema(updated)


@router.get("/security/audit-logs", response_model=list[SecurityAuditLogSchema])
def list_security_audit_logs(
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> list[SecurityAuditLogSchema]:
    rows = list(
        db.scalars(
            select(SecurityAuditLogRecord)
            .where(SecurityAuditLogRecord.freelancer_id == current_freelancer.id)
            .order_by(SecurityAuditLogRecord.created_at.desc())
            .limit(40)
        ).all()
    )
    return [
        SecurityAuditLogSchema(
            id=r.id,
            actor_type=r.actor_type,
            event_type=r.event_type,
            resource_type=r.resource_type,
            resource_id=r.resource_id,
            detail=r.detail,
            created_at=r.created_at,
        )
        for r in rows
    ]


# --- Live Meeting Copilot / Meeting Intelligence workspace ---
# Ownership: every copilot route answers 404 for briefs, meetings, transcripts or items of another freelancer.
# Logging: audit details carry ids/counts only, never transcript content.


def _copilot_brief(db: Session, brief_id: str, freelancer_id: str) -> BriefRecord:
    try:
        return get_owned_brief_or_404(db, brief_id, freelancer_id)
    except AuthorizationError as exc:
        raise BriefNotFoundError(brief_id) from exc


def _copilot_meeting(
    db: Session, brief_id: str, meeting_id: str, freelancer_id: str, request: Optional[Request] = None
) -> MeetingRecord:
    rec = db.get(MeetingRecord, meeting_id)
    if rec is not None and rec.freelancer_id != freelancer_id:
        log_security_event(
            db,
            event_type="cross_account_meeting_denied",
            actor_type="freelancer",
            freelancer_id=freelancer_id,
            resource_type="meeting",
            resource_id=meeting_id,
            detail=f"Denied cross-account access attempt to meeting {meeting_id}.",
            ip_address=get_client_ip(request) if request else None,
            commit=True,
        )
    if rec is None or rec.brief_id != brief_id or rec.freelancer_id != freelancer_id:
        raise EntityNotFoundError("Meeting", meeting_id)
    return rec


def _copilot_transcript(db: Session, meeting: MeetingRecord, transcript_id: str) -> MeetingTranscriptRecord:
    tr = db.get(MeetingTranscriptRecord, transcript_id)
    if tr is None or tr.meeting_id != meeting.id or tr.brief_id != meeting.brief_id:
        raise EntityNotFoundError("MeetingTranscript", transcript_id)
    return tr


def _copilot_item(db: Session, meeting: MeetingRecord, item_id: str) -> MeetingSuggestionRecord:
    sug = db.get(MeetingSuggestionRecord, item_id)
    if sug is None or sug.meeting_id != meeting.id or sug.brief_id != meeting.brief_id:
        raise EntityNotFoundError("MeetingItem", item_id)
    return sug


def _session_factory(db: Session):
    """Background jobs get their own session bound to the same engine as the request."""
    return sessionmaker(bind=db.get_bind(), autoflush=False, autocommit=False, future=True)


def _require_consent(consent_obtained: bool, confidentiality_acknowledged: bool) -> None:
    if not consent_obtained:
        raise BriefReadyError(
            "Explicit participant consent must be confirmed before uploading or analyzing meeting transcripts or audio.",
            status_code=422,
            code="meeting_consent_required",
        )
    if not confidentiality_acknowledged:
        raise BriefReadyError(
            "Please acknowledge the confidentiality notice before uploading meeting content.",
            status_code=422,
            code="meeting_confidentiality_ack_required",
        )


def _read_upload(file: UploadFile, limit: int, code: str, label: str) -> bytes:
    data = file.file.read(limit + 1)
    if len(data) > limit:
        raise BriefReadyError(
            f"The {label} exceeds the {limit // (1024 * 1024)} MB upload limit.", status_code=413, code=code
        )
    return data


def _audit(db: Session, request: Request, freelancer_id: str, event: str, resource_type: str, resource_id: str,
           detail: str) -> None:
    log_security_event(
        db,
        event_type=event,
        actor_type="freelancer",
        freelancer_id=freelancer_id,
        resource_type=resource_type,
        resource_id=resource_id,
        detail=detail,
        ip_address=get_client_ip(request),
        commit=True,
    )


@router.get("/briefs/{brief_id}/meetings/copilot/capabilities", response_model=CopilotCapabilitiesSchema)
def get_copilot_capabilities(
    brief_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> CopilotCapabilitiesSchema:
    _copilot_brief(db, brief_id, current_freelancer.id)
    return MeetingCopilotService.capabilities()


@router.get("/briefs/{brief_id}/meetings/copilot/overview", response_model=list[MeetingCopilotOverviewSchema])
def get_copilot_overview(
    brief_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> list[MeetingCopilotOverviewSchema]:
    _copilot_brief(db, brief_id, current_freelancer.id)
    meetings = list(
        db.scalars(
            select(MeetingRecord).where(
                MeetingRecord.brief_id == brief_id, MeetingRecord.freelancer_id == current_freelancer.id
            )
        ).all()
    )
    out: list[MeetingCopilotOverviewSchema] = []
    for m in meetings:
        transcripts = MeetingCopilotService.list_for_meeting(db, m.id)
        latest = transcripts[0] if transcripts else None
        out.append(
            MeetingCopilotOverviewSchema(
                meeting_id=m.id,
                source_kind="upload" if m.source_kind == "upload" else "calendar",
                transcript_count=len(transcripts),
                latest=MeetingCopilotService.status_schema(latest) if latest else None,
                pending_review_count=sum(1 for s in latest.suggestions if s.review_status == "pending") if latest else 0,
                item_count=len(latest.suggestions) if latest else 0,
            )
        )
    return out


@router.post("/briefs/{brief_id}/meetings/uploads", response_model=MeetingSchema, status_code=status.HTTP_201_CREATED)
def create_upload_meeting(
    brief_id: str,
    payload: CreateUploadMeetingRequest,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> MeetingSchema:
    """Create a meeting that only holds an uploaded recording/transcript (no Google Calendar call)."""
    meeting_mutation_limiter.check(f"mupl:{current_freelancer.id}:{get_client_ip(request)}")
    brief = _copilot_brief(db, brief_id, current_freelancer.id)
    rec = MeetingCopilotService.create_upload_meeting(
        db, brief=brief, freelancer_id=current_freelancer.id, payload=payload
    )
    _audit(db, request, current_freelancer.id, "meeting_upload_created", "meeting", rec.id,
           "Created a meeting record for an uploaded recording/transcript.")
    return _meeting_schema(rec)


@router.post(
    "/briefs/{brief_id}/meetings/{meeting_id}/copilot/transcripts/upload",
    response_model=TranscriptStatusSchema,
    status_code=status.HTTP_202_ACCEPTED,
)
def upload_meeting_transcript_file(
    brief_id: str,
    meeting_id: str,
    request: Request,
    background_tasks: BackgroundTasks,
    file: UploadFile = File(..., description="Transcript (.txt, .md, .vtt, .srt, .docx)"),
    consent_obtained: bool = Form(False),
    confidentiality_acknowledged: bool = Form(False),
    consent_note: str = Form(default="All meeting participants consented to transcript analysis.", max_length=300),
    language: Literal["en", "hi", "mr", "other"] = Form(default="en"),
    mode: Literal["auto", "demo", "gemini"] = Form(default="auto"),
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> TranscriptStatusSchema:
    try:
        meeting_mutation_limiter.check(f"mcop-up:{current_freelancer.id}:{get_client_ip(request)}")
        brief = _copilot_brief(db, brief_id, current_freelancer.id)
        meeting = _copilot_meeting(db, brief_id, meeting_id, current_freelancer.id, request)
        _require_consent(consent_obtained, confidentiality_acknowledged)
        data = _read_upload(file, MAX_DOCX_FILE_BYTES, "transcript_too_large", "transcript file")
        text, kind = decode_transcript_file(data, file.filename)
        size = len(data)
        del data
        tr = MeetingCopilotService.create_text_transcript(
            db, brief=brief, meeting=meeting, freelancer_id=current_freelancer.id, text=text, consent=True,
            consent_note=consent_note, language=language, source_type="uploaded_transcript",
            filename=file.filename, mime=f"transcript/{kind}", size=size,
        )
    finally:
        file.file.close()
    background_tasks.add_task(MeetingCopilotService.run_pipeline, _session_factory(db), tr.id, mode=mode)
    _audit(db, request, current_freelancer.id, "meeting_transcript_uploaded", "meeting", meeting.id,
           f"Uploaded a {kind} transcript ({size} bytes, {len(tr.segments)} segment(s)); consent confirmed.")
    return MeetingCopilotService.status_schema(tr)


@router.post(
    "/briefs/{brief_id}/meetings/{meeting_id}/copilot/transcripts/audio",
    response_model=TranscriptStatusSchema,
    status_code=status.HTTP_202_ACCEPTED,
)
def upload_meeting_audio(
    brief_id: str,
    meeting_id: str,
    request: Request,
    background_tasks: BackgroundTasks,
    file: UploadFile = File(..., description="Meeting recording (MP3, WAV, M4A, WebM, OGG)"),
    consent_obtained: bool = Form(False),
    confidentiality_acknowledged: bool = Form(False),
    consent_note: str = Form(default="All meeting participants consented to recording and transcription.", max_length=300),
    language: Literal["en", "hi", "mr", "other"] = Form(default="en"),
    duration_seconds: Optional[float] = Form(default=None, ge=0),
    mode: Literal["auto", "demo", "gemini"] = Form(default="auto"),
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> TranscriptStatusSchema:
    data: Optional[bytes] = None
    audio: Optional[bytes] = None
    try:
        meeting_mutation_limiter.check(f"mcop-up:{current_freelancer.id}:{get_client_ip(request)}")
        brief = _copilot_brief(db, brief_id, current_freelancer.id)
        meeting = _copilot_meeting(db, brief_id, meeting_id, current_freelancer.id, request)
        _require_consent(consent_obtained, confidentiality_acknowledged)
        data = _read_upload(file, MAX_MEETING_AUDIO_BYTES, "audio_too_large", "recording")
        audio, provider_mime, _duration = validate_meeting_audio(
            data, mime_type=file.content_type, filename=file.filename, client_duration=duration_seconds
        )
        size = len(audio)
        audio_digest = compute_audio_digest(audio)
        tr = MeetingCopilotService.create_audio_transcript(
            db, brief=brief, meeting=meeting, freelancer_id=current_freelancer.id, consent=True,
            consent_note=consent_note, language=language, filename=file.filename, mime=provider_mime, size=size,
            content_sha256=audio_digest,
        )
    finally:
        file.file.close()
        del data
    if tr.processing_status == "queued":
        # The bytes live only in memory until the background transcription finishes, then are discarded.
        background_tasks.add_task(
            MeetingCopilotService.run_pipeline, _session_factory(db), tr.id,
            audio_bytes=audio, audio_mime=provider_mime, mode=mode,
        )
    audio = None
    _audit(db, request, current_freelancer.id, "meeting_audio_uploaded", "meeting", meeting.id,
           f"Uploaded meeting audio ({size} bytes) for transcription via {tr.transcription_provider}; consent confirmed.")
    return MeetingCopilotService.status_schema(tr)


@router.post(
    "/briefs/{brief_id}/meetings/{meeting_id}/copilot/transcripts/paste",
    response_model=TranscriptStatusSchema,
    status_code=status.HTTP_202_ACCEPTED,
)
def paste_meeting_transcript(
    brief_id: str,
    meeting_id: str,
    payload: PasteTranscriptRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> TranscriptStatusSchema:
    meeting_mutation_limiter.check(f"mcop-up:{current_freelancer.id}:{get_client_ip(request)}")
    brief = _copilot_brief(db, brief_id, current_freelancer.id)
    meeting = _copilot_meeting(db, brief_id, meeting_id, current_freelancer.id, request)
    _require_consent(payload.consent_obtained, payload.confidentiality_acknowledged)
    tr = MeetingCopilotService.create_text_transcript(
        db, brief=brief, meeting=meeting, freelancer_id=current_freelancer.id, text=payload.transcript_text,
        consent=True, consent_note=payload.consent_note, language=payload.language, source_type="pasted_transcript",
    )
    background_tasks.add_task(MeetingCopilotService.run_pipeline, _session_factory(db), tr.id, mode=payload.mode)
    _audit(db, request, current_freelancer.id, "meeting_transcript_uploaded", "meeting", meeting.id,
           f"Pasted a transcript ({len(tr.segments)} segment(s)); consent confirmed.")
    return MeetingCopilotService.status_schema(tr)


@router.post(
    "/briefs/{brief_id}/meetings/{meeting_id}/copilot/live",
    response_model=TranscriptDetailSchema,
    status_code=status.HTTP_201_CREATED,
)
def start_live_meeting_session(
    brief_id: str,
    meeting_id: str,
    payload: StartLiveSessionRequest,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> TranscriptDetailSchema:
    """Start a live capture session. Consent and the confidentiality notice are required before any speech is sent."""
    meeting_mutation_limiter.check(f"mcop-live:{current_freelancer.id}:{get_client_ip(request)}")
    brief = _copilot_brief(db, brief_id, current_freelancer.id)
    meeting = _copilot_meeting(db, brief_id, meeting_id, current_freelancer.id, request)
    _require_consent(payload.consent_obtained, payload.confidentiality_acknowledged)
    tr = MeetingCopilotService.start_live_session(
        db, brief=brief, meeting=meeting, freelancer_id=current_freelancer.id, consent=True,
        consent_note=payload.consent_note, language=payload.language,
        transcription_source=payload.transcription_source,
    )
    _audit(db, request, current_freelancer.id, "meeting_live_session_started", "meeting", meeting.id,
           f"Started a live capture session ({payload.language}); consent confirmed.")
    return MeetingCopilotService.detail_schema(db, tr)


@router.get("/briefs/{brief_id}/meetings/{meeting_id}/copilot/live", response_model=LiveSessionStateSchema)
def get_live_meeting_session(
    brief_id: str,
    meeting_id: str,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> LiveSessionStateSchema:
    """The open live session for this meeting (if any) with the server clock, so a reloaded page can resume it."""
    _copilot_brief(db, brief_id, current_freelancer.id)
    meeting = _copilot_meeting(db, brief_id, meeting_id, current_freelancer.id, request)
    return MeetingCopilotService.live_state(db, meeting)


@router.post(
    "/briefs/{brief_id}/meetings/{meeting_id}/copilot/live/{transcript_id}/segments",
    response_model=TranscriptDetailSchema,
)
def append_live_meeting_segments(
    brief_id: str,
    meeting_id: str,
    transcript_id: str,
    payload: AppendLiveSegmentsRequest,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> TranscriptDetailSchema:
    """Append phrases captured so far; new review items are extracted immediately (rules only while live)."""
    meeting_live_limiter.check(f"mcop-live-seg:{current_freelancer.id}:{get_client_ip(request)}")
    brief = _copilot_brief(db, brief_id, current_freelancer.id)
    meeting = _copilot_meeting(db, brief_id, meeting_id, current_freelancer.id, request)
    tr = _copilot_transcript(db, meeting, transcript_id)
    MeetingCopilotService.append_live_segments(db, tr=tr, brief=brief, meeting=meeting, segments=payload.segments)
    return MeetingCopilotService.detail_schema(db, tr)


@router.post(
    "/briefs/{brief_id}/meetings/{meeting_id}/copilot/live/{transcript_id}/finish",
    response_model=TranscriptStatusSchema,
    status_code=status.HTTP_202_ACCEPTED,
)
def finish_live_meeting_session(
    brief_id: str,
    meeting_id: str,
    transcript_id: str,
    payload: FinishLiveSessionRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> TranscriptStatusSchema:
    """Stop the live session and queue the full analysis (AI included when configured)."""
    meeting_mutation_limiter.check(f"mcop-live:{current_freelancer.id}:{get_client_ip(request)}")
    _copilot_brief(db, brief_id, current_freelancer.id)
    meeting = _copilot_meeting(db, brief_id, meeting_id, current_freelancer.id, request)
    tr = _copilot_transcript(db, meeting, transcript_id)
    if MeetingCopilotService.finish_live_session(db, tr):
        background_tasks.add_task(MeetingCopilotService.run_pipeline, _session_factory(db), tr.id, mode=payload.mode)
    _audit(db, request, current_freelancer.id, "meeting_live_session_finished", "meeting", meeting.id,
           f"Finished a live capture session ({len(tr.segments)} segment(s)).")
    return MeetingCopilotService.status_schema(tr)


@router.get(
    "/briefs/{brief_id}/meetings/{meeting_id}/copilot/transcripts", response_model=list[TranscriptStatusSchema]
)
def list_meeting_transcripts(
    brief_id: str,
    meeting_id: str,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> list[TranscriptStatusSchema]:
    _copilot_brief(db, brief_id, current_freelancer.id)
    meeting = _copilot_meeting(db, brief_id, meeting_id, current_freelancer.id, request)
    return [MeetingCopilotService.status_schema(t) for t in MeetingCopilotService.list_for_meeting(db, meeting.id)]


@router.get(
    "/briefs/{brief_id}/meetings/{meeting_id}/copilot/transcripts/{transcript_id}",
    response_model=TranscriptDetailSchema,
)
def get_meeting_transcript_detail(
    brief_id: str,
    meeting_id: str,
    transcript_id: str,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> TranscriptDetailSchema:
    _copilot_brief(db, brief_id, current_freelancer.id)
    meeting = _copilot_meeting(db, brief_id, meeting_id, current_freelancer.id, request)
    tr = _copilot_transcript(db, meeting, transcript_id)
    MeetingCopilotService.mark_stale(db, tr)
    return MeetingCopilotService.detail_schema(db, tr)


@router.get(
    "/briefs/{brief_id}/meetings/{meeting_id}/copilot/transcripts/{transcript_id}/status",
    response_model=TranscriptStatusSchema,
)
def get_meeting_transcript_status(
    brief_id: str,
    meeting_id: str,
    transcript_id: str,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> TranscriptStatusSchema:
    _copilot_brief(db, brief_id, current_freelancer.id)
    meeting = _copilot_meeting(db, brief_id, meeting_id, current_freelancer.id, request)
    tr = _copilot_transcript(db, meeting, transcript_id)
    MeetingCopilotService.mark_stale(db, tr)
    return MeetingCopilotService.status_schema(tr)


@router.post(
    "/briefs/{brief_id}/meetings/{meeting_id}/copilot/transcripts/{transcript_id}/retry",
    response_model=TranscriptStatusSchema,
    status_code=status.HTTP_202_ACCEPTED,
)
def retry_meeting_transcript(
    brief_id: str,
    meeting_id: str,
    transcript_id: str,
    request: Request,
    background_tasks: BackgroundTasks,
    file: Optional[UploadFile] = File(default=None, description="Re-attach the recording (audio is never stored)"),
    consent_obtained: bool = Form(False),
    duration_seconds: Optional[float] = Form(default=None, ge=0),
    mode: Literal["auto", "demo", "gemini"] = Form(default="auto"),
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> TranscriptStatusSchema:
    audio: Optional[bytes] = None
    provider_mime: Optional[str] = None
    try:
        meeting_mutation_limiter.check(f"mcop-an:{current_freelancer.id}:{get_client_ip(request)}")
        _copilot_brief(db, brief_id, current_freelancer.id)
        meeting = _copilot_meeting(db, brief_id, meeting_id, current_freelancer.id, request)
        tr = _copilot_transcript(db, meeting, transcript_id)
        if file is not None:
            if not consent_obtained:
                raise BriefReadyError(
                    "Confirm participant consent again before re-submitting the recording.",
                    status_code=422,
                    code="meeting_consent_required",
                )
            data = _read_upload(file, MAX_MEETING_AUDIO_BYTES, "audio_too_large", "recording")
            audio, provider_mime, _ = validate_meeting_audio(
                data, mime_type=file.content_type, filename=file.filename, client_duration=duration_seconds
            )
            del data
        kind = MeetingCopilotService.prepare_retry(db, tr, has_file=audio is not None)
    finally:
        if file is not None:
            file.file.close()
    if kind == "audio":
        background_tasks.add_task(
            MeetingCopilotService.run_pipeline, _session_factory(db), tr.id,
            audio_bytes=audio, audio_mime=provider_mime, mode=mode,
        )
    elif kind == "analysis":
        background_tasks.add_task(MeetingCopilotService.run_pipeline, _session_factory(db), tr.id, mode=mode)
    audio = None
    _audit(db, request, current_freelancer.id, "meeting_transcript_retried", "meeting_transcript", tr.id,
           f"Retried processing ({kind}); attempt {tr.attempt_count}.")
    return MeetingCopilotService.status_schema(tr)


@router.post(
    "/briefs/{brief_id}/meetings/{meeting_id}/copilot/transcripts/{transcript_id}/analyze",
    response_model=TranscriptStatusSchema,
    status_code=status.HTTP_202_ACCEPTED,
)
def reanalyze_meeting_transcript(
    brief_id: str,
    meeting_id: str,
    transcript_id: str,
    payload: AnalyzeTranscriptRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> TranscriptStatusSchema:
    meeting_mutation_limiter.check(f"mcop-an:{current_freelancer.id}:{get_client_ip(request)}")
    _copilot_brief(db, brief_id, current_freelancer.id)
    meeting = _copilot_meeting(db, brief_id, meeting_id, current_freelancer.id, request)
    tr = _copilot_transcript(db, meeting, transcript_id)
    MeetingCopilotService.prepare_reanalysis(db, tr)
    background_tasks.add_task(MeetingCopilotService.run_pipeline, _session_factory(db), tr.id, mode=payload.mode)
    return MeetingCopilotService.status_schema(tr)


@router.post(
    "/briefs/{brief_id}/meetings/{meeting_id}/copilot/items/{item_id}/actions",
    response_model=MeetingItemActionResponse,
)
def act_on_meeting_item(
    brief_id: str,
    meeting_id: str,
    item_id: str,
    payload: MeetingItemActionRequest,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> MeetingItemActionResponse:
    meeting_mutation_limiter.check(f"mcop-act:{current_freelancer.id}:{get_client_ip(request)}")
    brief = _copilot_brief(db, brief_id, current_freelancer.id)
    meeting = _copilot_meeting(db, brief_id, meeting_id, current_freelancer.id, request)
    sug = _copilot_item(db, meeting, item_id)
    item = MeetingCopilotService.apply_action(
        db, brief=brief, suggestion=sug, payload=payload, actor_name=current_freelancer.full_name
    )
    _audit(db, request, current_freelancer.id, "meeting_item_reviewed", "meeting_suggestion", item_id,
           f"Meeting item action '{payload.action}' -> {item.review_status} (v{item.version}).")
    return MeetingItemActionResponse(item=item, events=MeetingCopilotService.item_events(db, item_id))


@router.get(
    "/briefs/{brief_id}/meetings/{meeting_id}/copilot/items/{item_id}/history",
    response_model=list[MeetingItemEventSchema],
)
def get_meeting_item_history(
    brief_id: str,
    meeting_id: str,
    item_id: str,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> list[MeetingItemEventSchema]:
    _copilot_brief(db, brief_id, current_freelancer.id)
    meeting = _copilot_meeting(db, brief_id, meeting_id, current_freelancer.id, request)
    _copilot_item(db, meeting, item_id)
    return MeetingCopilotService.item_events(db, item_id)


# --- Legacy copilot endpoints (round 1/2 contract; same rules as the workspace pipeline) ---


@router.get("/briefs/{brief_id}/meetings/{meeting_id}/copilot", response_model=Optional[MeetingTranscriptSchema])
def get_meeting_copilot(
    brief_id: str,
    meeting_id: str,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> Optional[MeetingTranscriptSchema]:
    _copilot_brief(db, brief_id, current_freelancer.id)
    meeting = _copilot_meeting(db, brief_id, meeting_id, current_freelancer.id, request)
    return MeetingCopilotService.get_latest_for_meeting(db, meeting.id)


@router.post("/briefs/{brief_id}/meetings/{meeting_id}/copilot/analyze", response_model=MeetingTranscriptSchema)
def analyze_meeting_copilot(
    brief_id: str,
    meeting_id: str,
    payload: UploadMeetingTranscriptRequest,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> MeetingTranscriptSchema:
    meeting_mutation_limiter.check(f"mcop:{current_freelancer.id}:{get_client_ip(request)}")
    brief = _copilot_brief(db, brief_id, current_freelancer.id)
    meeting = _copilot_meeting(db, brief_id, meeting_id, current_freelancer.id, request)
    res = MeetingCopilotService.ingest_and_analyze(
        db,
        brief=brief,
        meeting=meeting,
        freelancer_id=current_freelancer.id,
        payload=payload,
    )
    _audit(db, request, current_freelancer.id, "meeting_copilot_analyzed", "meeting", meeting.id,
           f"Analyzed meeting transcript ({payload.source_type}, consent={payload.consent_obtained}) -> "
           f"{len(res.suggestions)} suggestion(s).")
    return res


@router.post(
    "/briefs/{brief_id}/meetings/{meeting_id}/copilot/suggestions/{suggestion_id}/review",
    response_model=MeetingSuggestionSchema,
)
def review_meeting_copilot_suggestion(
    brief_id: str,
    meeting_id: str,
    suggestion_id: str,
    payload: ReviewMeetingSuggestionRequest,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> MeetingSuggestionSchema:
    brief = _copilot_brief(db, brief_id, current_freelancer.id)
    meeting = _copilot_meeting(db, brief_id, meeting_id, current_freelancer.id, request)
    sug = _copilot_item(db, meeting, suggestion_id)
    updated = MeetingCopilotService.review_suggestion(
        db, brief=brief, suggestion=sug, payload=payload, actor_name=current_freelancer.full_name
    )
    _audit(db, request, current_freelancer.id, "meeting_suggestion_reviewed", "meeting_suggestion", suggestion_id,
           f"Reviewed meeting suggestion {suggestion_id} -> {updated.review_status}.")
    return updated
