from typing import Optional
from urllib.parse import urlencode

from fastapi import APIRouter, Depends, Query, Request, status
from fastapi.responses import RedirectResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..auth_deps import get_current_freelancer, get_owned_brief_or_404
from ..config import get_settings
from ..database import get_db
from ..exceptions import AuthorizationError, BriefReadyError, EntityNotFoundError
from ..models import FreelancerRecord, MeetingRecord, MeetingSuggestionRecord, SecurityAuditLogRecord
from ..rate_limit import get_client_ip, google_oauth_limiter, meeting_mutation_limiter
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
from ..services.audit_service import log_security_event
from ..services.google_calendar_service import GoogleCalendarService
from ..services.mapper import meeting_record_to_schema
from ..services.meeting_copilot_service import MeetingCopilotService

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
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> GoogleAuthUrlResponse:
    google_oauth_limiter.check(f"gauth:{current_freelancer.id}:{get_client_ip(request)}")
    # Prevent open-redirect paths outside /app
    safe_redirect = redirect_after if (redirect_after or "").startswith("/app") else "/app/meetings"
    auth_url, state = GoogleCalendarService().create_auth_url(
        db,
        freelancer_id=current_freelancer.id,
        redirect_after=safe_redirect,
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
        return RedirectResponse(url=f"{base_app}{safe_path}?google=connected", status_code=302)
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
    return [meeting_record_to_schema(m) for m in records]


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


# --- Feature 7: Live Meeting Copilot Endpoints ---


@router.get("/briefs/{brief_id}/meetings/{meeting_id}/copilot", response_model=Optional[MeetingTranscriptSchema])
def get_meeting_copilot(
    brief_id: str,
    meeting_id: str,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> Optional[MeetingTranscriptSchema]:
    get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    meeting = _get_owned_meeting_or_404(db, brief_id, meeting_id, current_freelancer.id, request)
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
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    meeting = _get_owned_meeting_or_404(db, brief_id, meeting_id, current_freelancer.id, request)
    res = MeetingCopilotService.ingest_and_analyze(
        db,
        brief=brief,
        meeting=meeting,
        freelancer_id=current_freelancer.id,
        payload=payload,
    )
    log_security_event(
        db,
        event_type="meeting_copilot_analyzed",
        actor_type="freelancer",
        freelancer_id=current_freelancer.id,
        resource_type="meeting",
        resource_id=meeting.id,
        detail=f"Analyzed meeting transcript ({payload.source_type}, consent={payload.consent_obtained}) -> {len(res.suggestions)} suggestion(s).",
        ip_address=get_client_ip(request),
        commit=True,
    )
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
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    _get_owned_meeting_or_404(db, brief_id, meeting_id, current_freelancer.id, request)
    sug = db.get(MeetingSuggestionRecord, suggestion_id)
    if sug is None or sug.meeting_id != meeting_id or sug.brief_id != brief_id:
        raise EntityNotFoundError("MeetingSuggestion", suggestion_id)

    updated = MeetingCopilotService.review_suggestion(
        db,
        brief=brief,
        suggestion=sug,
        payload=payload,
    )
    log_security_event(
        db,
        event_type="meeting_suggestion_reviewed",
        actor_type="freelancer",
        freelancer_id=current_freelancer.id,
        resource_type="meeting_suggestion",
        resource_id=suggestion_id,
        detail=f"Reviewed meeting suggestion '{sug.title}' -> {updated.review_status}.",
        ip_address=get_client_ip(request),
        commit=True,
    )
    return updated
