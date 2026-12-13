"""Pydantic schemas for the Meeting Intelligence workspace (Live Meeting Copilot, round 3)."""

from typing import Literal, Optional

from pydantic import Field

from .schemas import CamelModel, MeetingAttendeeSchema

ProcessingStatus = Literal[
    "live", "uploaded", "queued", "transcribing", "transcribed", "analyzing", "ready_for_review", "failed"
]
TranscriptLanguage = Literal["en", "hi", "mr", "other"]
ItemCategory = Literal[
    "new_requirement", "decision", "open_question", "scope_change", "action_item", "risk", "dependency"
]
ItemReviewStatus = Literal[
    "pending", "accepted", "rejected", "needs_clarification", "reviewed", "sent_to_scope", "approved"
]
ItemAction = Literal[
    "edit",
    "accept",
    "reject",
    "request_clarification",
    "link_requirement",
    "unlink_requirement",
    "create_proposed_requirement",
    "send_to_scope",
    "mark_reviewed",
    "reopen",
]


class CopilotCapabilitiesSchema(CamelModel):
    transcription_available: bool
    transcription_provider: Literal["whisper", "gemini", "none"]
    whisper_configured: bool
    gemini_configured: bool
    ai_analysis_available: bool
    provider_timestamps: bool
    accepted_transcript_extensions: list[str]
    accepted_audio_extensions: list[str]
    max_transcript_bytes: int
    max_docx_bytes: int
    max_audio_bytes: int
    max_audio_seconds: int
    languages: list[str]
    audio_retention: str = "Audio is processed in memory and discarded after transcription; it is never stored."
    message: str


class CreateUploadMeetingRequest(CamelModel):
    title: str = Field(min_length=2, max_length=240)
    meeting_date: Optional[str] = Field(default=None, max_length=64, description="ISO date/time if known")
    duration_minutes: Optional[int] = Field(default=None, ge=1, le=600)
    timezone: str = Field(default="UTC", min_length=2, max_length=80)
    attendees: list[MeetingAttendeeSchema] = Field(default_factory=list)
    notes: str = Field(default="", max_length=3000)


class PasteTranscriptRequest(CamelModel):
    consent_obtained: bool
    confidentiality_acknowledged: bool = False
    consent_note: str = Field(
        default="All meeting participants consented to transcript analysis.", max_length=300
    )
    transcript_text: str = Field(min_length=1, max_length=300_000)
    language: TranscriptLanguage = "en"
    mode: Literal["auto", "demo", "gemini"] = "auto"


class AnalyzeTranscriptRequest(CamelModel):
    mode: Literal["auto", "demo", "gemini"] = "auto"


# ── Live capture (genuinely live: segments stream in while the meeting is in progress) ──

MAX_LIVE_SEGMENT_CHARS = 2000
MAX_LIVE_SEGMENTS_PER_REQUEST = 50
MAX_LIVE_SESSION_SECONDS = 6 * 60 * 60


class StartLiveSessionRequest(CamelModel):
    consent_obtained: bool
    confidentiality_acknowledged: bool = False
    consent_note: str = Field(
        default="All meeting participants consented to live transcription and analysis.", max_length=300
    )
    language: TranscriptLanguage = "en"
    # Where the live words are being transcribed (the browser's speech engine today); recorded for provenance.
    transcription_source: Literal["browser_speech"] = "browser_speech"


class LiveSegmentIn(CamelModel):
    # Client-side sequence number: makes appends idempotent when a request is retried after a network error.
    seq: int = Field(ge=0, le=100_000)
    text: str = Field(min_length=1, max_length=MAX_LIVE_SEGMENT_CHARS)
    # Seconds since the live session started, measured by the capturing client when the phrase began.
    start_seconds: float = Field(ge=0, le=MAX_LIVE_SESSION_SECONDS)
    speaker: Optional[str] = Field(default=None, max_length=120)


class AppendLiveSegmentsRequest(CamelModel):
    segments: list[LiveSegmentIn] = Field(min_length=1, max_length=MAX_LIVE_SEGMENTS_PER_REQUEST)


class FinishLiveSessionRequest(CamelModel):
    mode: Literal["auto", "demo", "gemini"] = "auto"


class TranscriptSegmentOutSchema(CamelModel):
    id: str
    position: int
    timestamp_label: str = ""
    has_timestamp: bool = False
    start_seconds: Optional[float] = None
    speaker: Optional[str] = None
    text: str


class MeetingItemSchema(CamelModel):
    id: str
    transcript_id: str
    meeting_id: str
    brief_id: str
    category: ItemCategory
    suggestion_type: str
    legacy_type: bool = False
    classification: str = "discussed"
    title: str
    detail: str
    edited_detail: Optional[str] = None
    current_text: str
    timestamp_label: str = ""
    has_timestamp: bool = False
    speaker: Optional[str] = None
    transcript_quote: str
    segment_id: Optional[str] = None
    segment_position: Optional[int] = None
    confidence: Optional[str] = None
    extraction_reason: Optional[str] = None
    extraction_source: Optional[str] = None
    item_owner: Optional[str] = None
    due_date_text: Optional[str] = None
    priority: Optional[str] = None
    requirement_category: Optional[str] = None
    confirmation_status: Optional[str] = None
    action_status: Optional[str] = None
    linked_requirement_id: Optional[str] = None
    linked_requirement_code: Optional[str] = None
    review_status: str
    review_note: Optional[str] = None
    reviewed_by: Optional[str] = None
    reviewed_at: Optional[str] = None
    evidence_id: Optional[str] = None
    change_request_id: Optional[str] = None
    change_request_classification: Optional[str] = None
    change_request_status: Optional[str] = None
    proposed_scenario_id: Optional[str] = None
    clarification_question_id: Optional[str] = None
    # The question text drafted when clarification was requested (from the item's history).
    clarification_question: Optional[str] = None
    # Open question raised because the meeting contained contradictory statements (budget / timeline figures).
    is_conflict: bool = False
    version: int = 1


class MeetingItemEventSchema(CamelModel):
    id: str
    suggestion_id: str
    action: str
    actor: Optional[str] = None
    from_status: Optional[str] = None
    to_status: Optional[str] = None
    before: dict = Field(default_factory=dict)
    after: dict = Field(default_factory=dict)
    note: Optional[str] = None
    version: int
    created_at: str


class TranscriptStatusSchema(CamelModel):
    id: str
    meeting_id: str
    brief_id: str
    processing_status: ProcessingStatus
    source_type: str
    language: Optional[str] = None
    original_filename: Optional[str] = None
    file_mime: Optional[str] = None
    file_size_bytes: Optional[int] = None
    transcription_provider: Optional[str] = None
    analysis_provider: Optional[str] = None
    has_timestamps: bool = False
    has_speakers: bool = False
    error_code: Optional[str] = None
    error_message: Optional[str] = None
    attempt_count: int = 0
    can_retry: bool = False
    retry_requires_file: bool = False
    segment_count: int = 0
    item_count: int = 0
    created_at: str
    updated_at: Optional[str] = None


class CategoryCountsSchema(CamelModel):
    new_requirement: int = 0
    decision: int = 0
    open_question: int = 0
    scope_change: int = 0
    action_item: int = 0
    risk: int = 0
    dependency: int = 0


class TranscriptDetailSchema(TranscriptStatusSchema):
    consent_obtained: bool
    consent_note: str
    raw_transcript: str
    summary: str
    segments: list[TranscriptSegmentOutSchema] = Field(default_factory=list)
    items: list[MeetingItemSchema] = Field(default_factory=list)
    counts: CategoryCountsSchema = Field(default_factory=CategoryCountsSchema)
    pending_review_count: int = 0
    unresolved_question_ids: list[str] = Field(default_factory=list)
    clarified_question_ids: list[str] = Field(default_factory=list)


class LiveSessionStateSchema(CamelModel):
    """The meeting's open live session (or none) and the server clock, used to resume capture after a reload."""

    session: Optional[TranscriptDetailSchema] = None
    server_time: str
    # Seconds since the live session started, measured on the server (wall clock; pauses are included).
    elapsed_seconds: Optional[float] = None
    # Next unused client sequence number (segment ids are tseg_<transcript>_<seq>).
    next_seq: int = 0
    last_start_seconds: Optional[float] = None


class MeetingItemActionRequest(CamelModel):
    action: ItemAction
    edited_text: Optional[str] = Field(default=None, max_length=4000)
    note: Optional[str] = Field(default=None, max_length=2000)
    requirement_id: Optional[str] = Field(default=None, max_length=80)
    expected_version: Optional[int] = Field(default=None, ge=1)


class MeetingItemActionResponse(CamelModel):
    item: MeetingItemSchema
    events: list[MeetingItemEventSchema] = Field(default_factory=list)


class MeetingCopilotOverviewSchema(CamelModel):
    meeting_id: str
    source_kind: Literal["calendar", "upload"] = "calendar"
    transcript_count: int = 0
    latest: Optional[TranscriptStatusSchema] = None
    pending_review_count: int = 0
    item_count: int = 0
