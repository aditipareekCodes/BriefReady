"""
Schemas for Google Meet transcript import (Meet REST API v2, read-only).

Conference records, participants and transcript entries come from Google. Display names and transcript text are
third-party content: clients must render them as text and never interpret them.
"""

from typing import Literal, Optional

from pydantic import Field

from .schemas import CamelModel, MeetingSchema
from .schemas_meetings import TranscriptStatusSchema


class GoogleMeetStatusSchema(CamelModel):
    configured: bool
    connected: bool
    google_email: Optional[str] = None
    # True when the stored grant includes https://www.googleapis.com/auth/meetings.space.readonly
    meet_scope_granted: bool
    status: Literal["unconfigured", "disconnected", "connected", "error"]


class GoogleMeetTranscriptSchema(CamelModel):
    name: str  # conferenceRecords/{c}/transcripts/{t}
    state: str  # STARTED | ENDED | FILE_GENERATED | STATE_UNSPECIFIED
    start_time: Optional[str] = None
    end_time: Optional[str] = None
    importable: bool
    imported: bool = False
    imported_meeting_id: Optional[str] = None
    imported_transcript_id: Optional[str] = None


class GoogleMeetConferenceSchema(CamelModel):
    name: str  # conferenceRecords/{c}
    start_time: Optional[str] = None
    end_time: Optional[str] = None
    meeting_code: Optional[str] = None
    # Calendar meeting of this project whose Meet link has the same meeting code (suggested import target).
    matched_meeting_id: Optional[str] = None
    transcripts: list[GoogleMeetTranscriptSchema] = Field(default_factory=list)


class GoogleMeetConferenceListSchema(CamelModel):
    conferences: list[GoogleMeetConferenceSchema]
    next_page_token: Optional[str] = None
    filtered_by_meeting_code: Optional[str] = None


class ImportGoogleMeetTranscriptRequest(CamelModel):
    transcript_name: str = Field(min_length=10, max_length=300)
    # Existing meeting of this project to attach the transcript to; a new imported meeting is created when omitted.
    meeting_id: Optional[str] = Field(default=None, max_length=80)
    title: Optional[str] = Field(default=None, max_length=200)
    consent_obtained: bool = False
    confidentiality_acknowledged: bool = False
    consent_note: str = Field(
        default="All meeting participants consented to transcript analysis.", max_length=300
    )
    mode: Literal["auto", "demo", "gemini"] = "auto"


class ImportGoogleMeetTranscriptResponse(CamelModel):
    meeting: MeetingSchema
    transcript: TranscriptStatusSchema
    entry_count: int
    speaker_count: int
    timestamped_count: int
