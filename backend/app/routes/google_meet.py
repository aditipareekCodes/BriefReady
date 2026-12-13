"""
Google Meet transcript import routes (read-only Meet REST API, opt-in scope).

Ownership: briefs and meetings of another freelancer answer 404. Audit details carry ids/counts only, never
transcript text, participant names or tokens.
"""

from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Depends, Query, Request, status
from sqlalchemy.orm import Session

from ..auth_deps import get_current_freelancer
from ..database import get_db
from ..models import FreelancerRecord
from ..rate_limit import get_client_ip, google_oauth_limiter, meeting_mutation_limiter
from ..schemas_google_meet import (
    GoogleMeetConferenceListSchema,
    GoogleMeetStatusSchema,
    ImportGoogleMeetTranscriptRequest,
    ImportGoogleMeetTranscriptResponse,
)
from ..services.google_meet_service import GoogleMeetService
from ..services.meeting_copilot_service import MeetingCopilotService
from .meetings import _audit, _copilot_brief, _copilot_meeting, _meeting_schema, _require_consent, _session_factory

router = APIRouter(prefix="/api", tags=["google-meet-transcripts"])


@router.get("/integrations/google/meet/status", response_model=GoogleMeetStatusSchema)
def get_google_meet_status(
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> GoogleMeetStatusSchema:
    return GoogleMeetService().status(db, current_freelancer.id)


@router.get("/briefs/{brief_id}/google-meet/conferences", response_model=GoogleMeetConferenceListSchema)
def list_google_meet_conferences(
    brief_id: str,
    request: Request,
    meeting_id: Optional[str] = Query(default=None, max_length=80),
    page_token: Optional[str] = Query(default=None, max_length=1024),
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> GoogleMeetConferenceListSchema:
    """Recent Google Meet conference records of the connected account, with their transcripts."""
    google_oauth_limiter.check(f"gmeet-list:{current_freelancer.id}:{get_client_ip(request)}")
    brief = _copilot_brief(db, brief_id, current_freelancer.id)
    meeting = _copilot_meeting(db, brief_id, meeting_id, current_freelancer.id, request) if meeting_id else None
    return GoogleMeetService().list_conferences(
        db, brief=brief, freelancer_id=current_freelancer.id, meeting=meeting, page_token=page_token
    )


@router.post(
    "/briefs/{brief_id}/google-meet/import",
    response_model=ImportGoogleMeetTranscriptResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
def import_google_meet_transcript(
    brief_id: str,
    payload: ImportGoogleMeetTranscriptRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ImportGoogleMeetTranscriptResponse:
    """Import one Meet transcript (real speakers + timestamps) and queue the standard extraction pipeline."""
    meeting_mutation_limiter.check(f"gmeet-imp:{current_freelancer.id}:{get_client_ip(request)}")
    brief = _copilot_brief(db, brief_id, current_freelancer.id)
    meeting = (
        _copilot_meeting(db, brief_id, payload.meeting_id, current_freelancer.id, request) if payload.meeting_id else None
    )
    _require_consent(payload.consent_obtained, payload.confidentiality_acknowledged)
    meeting, tr, stats = GoogleMeetService().import_transcript(
        db, brief=brief, freelancer_id=current_freelancer.id, payload=payload, meeting=meeting
    )
    background_tasks.add_task(MeetingCopilotService.run_pipeline, _session_factory(db), tr.id, mode=payload.mode)
    _audit(db, request, current_freelancer.id, "meeting_transcript_imported", "meeting", meeting.id,
           f"Imported a Google Meet transcript ({stats.entry_count} entries, {stats.speaker_count} speaker(s), "
           f"{stats.timestamped_count} timestamped); consent confirmed.")
    return ImportGoogleMeetTranscriptResponse(
        meeting=_meeting_schema(meeting),
        transcript=MeetingCopilotService.status_schema(tr),
        entry_count=stats.entry_count,
        speaker_count=stats.speaker_count,
        timestamped_count=stats.timestamped_count,
    )
