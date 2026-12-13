"""
Google Meet transcript import (Google Meet REST API v2, read-only).

Flow: conference records -> transcripts -> transcript entries (+ participant display names) -> stored as a
MeetingTranscriptRecord with one TranscriptSegmentRecord per entry -> the SAME extraction pipeline as uploaded
transcripts (``MeetingCopilotService.run_pipeline``).

Guarantees:
- Requires the opt-in ``meetings.space.readonly`` scope (incremental consent); tokens are read through the existing
  encrypted Google OAuth connection and are never returned or logged.
- Speakers are the participant display names Google returns; an entry whose participant cannot be resolved keeps
  ``speaker=None``. Timestamps are the entry ``startTime`` relative to the conference record start; an entry without
  a start time is stored with ``has_timestamp=False``. Nothing is synthesised.
- Transcript text is untrusted third-party content: it is passed through ``sanitize_untrusted_text`` and, like every
  other transcript, only ever reaches an AI provider inside the fenced untrusted block of the extraction prompt.
- Importing the same Meet transcript twice into the same project is rejected (409), so nothing is duplicated.
"""

from __future__ import annotations

import re
from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Optional

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import Settings
from ..exceptions import BriefReadyError, ConflictError
from ..models import BriefRecord, GoogleOAuthConnectionRecord, MeetingRecord, MeetingTranscriptRecord
from ..schemas_google_meet import (
    GoogleMeetConferenceListSchema,
    GoogleMeetConferenceSchema,
    GoogleMeetStatusSchema,
    GoogleMeetTranscriptSchema,
    ImportGoogleMeetTranscriptRequest,
)
from ..security import sanitize_untrusted_text
from .google_calendar_service import (
    GOOGLE_MEET_READ_SCOPE,
    GoogleCalendarService,
    has_meet_transcript_scope,
)
from .meeting_copilot_service import MeetingCopilotService, _now_iso, _uid
from .transcript_parsing import MAX_TRANSCRIPT_CHARS, ParsedSegment, ParseResult

MEET_API_BASE = "https://meet.googleapis.com/v2"
PROVIDER = "google_meet"
SOURCE_TYPE = "google_meet_import"
# Tests inject an ``httpx.MockTransport`` here; production uses the default network transport.
_TRANSPORT: Optional[httpx.BaseTransport] = None

CONFERENCE_PAGE_SIZE = 10
TRANSCRIPT_PAGE_SIZE = 25
ENTRY_PAGE_SIZE = 100
MAX_ENTRY_PAGES = 80  # 8,000 entries; longer transcripts exceed MAX_TRANSCRIPT_CHARS anyway
MAX_PARTICIPANT_LOOKUPS = 300
MAX_ENTRY_TEXT = 5000
IMPORTABLE_STATES = {"ENDED", "FILE_GENERATED"}

_ID = r"[A-Za-z0-9_\-]{1,160}"
_CONFERENCE_RE = re.compile(rf"^conferenceRecords/{_ID}$")
_TRANSCRIPT_RE = re.compile(rf"^(?P<conf>conferenceRecords/{_ID})/transcripts/{_ID}$")
_PARTICIPANT_RE = re.compile(rf"^conferenceRecords/{_ID}/participants/{_ID}$")
_SPACE_RE = re.compile(rf"^spaces/{_ID}$")
_PAGE_TOKEN_RE = re.compile(r"^[A-Za-z0-9_\-=.~+/]{1,1024}$")
_MEET_CODE_RE = re.compile(r"^[a-z]{3}-[a-z]{4}-[a-z]{3}$")
_MEET_URL_CODE_RE = re.compile(r"meet\.google\.com/([a-z]{3}-[a-z]{4}-[a-z]{3})(?=$|[/?#])", re.IGNORECASE)
_RFC3339_RE = re.compile(
    r"^(?P<base>\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(?P<frac>\d+))?(?P<tz>Z|[+-]\d{2}:\d{2})$"
)
_LANG_MAP = {"en": "en", "hi": "hi", "mr": "mr"}


# ─────────────────────────────── helpers ───────────────────────────────


def meeting_code_from_url(url: Optional[str]) -> Optional[str]:
    """The ``abc-mnop-xyz`` code of a real Google Meet link (as stored from Google Calendar), else None."""
    if not url:
        return None
    m = _MEET_URL_CODE_RE.search(url)
    return m.group(1).lower() if m else None


def parse_rfc3339(value: Any) -> Optional[datetime]:
    """Parse Google's RFC 3339 timestamps (nanosecond precision allowed). None when absent or malformed."""
    if not isinstance(value, str):
        return None
    m = _RFC3339_RE.match(value.strip())
    if not m:
        return None
    frac = (m.group("frac") or "")[:6].ljust(6, "0")
    tz = m.group("tz")
    tz = "+00:00" if tz == "Z" else tz
    try:
        return datetime.fromisoformat(f"{m.group('base')}.{frac}{tz}").astimezone(timezone.utc)
    except ValueError:
        return None


def _iso(dt: Optional[datetime]) -> Optional[str]:
    return dt.astimezone(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z") if dt else None


def hms_label(seconds: float) -> str:
    total = int(max(0.0, seconds))
    hh, rem = divmod(total, 3600)
    mm, ss = divmod(rem, 60)
    return f"{hh:02d}:{mm:02d}:{ss:02d}"


def map_language(code: Optional[str]) -> str:
    base = (code or "").split("-", 1)[0].strip().lower()
    return _LANG_MAP.get(base, "other") if base else "en"


def _clean_name(value: Any) -> Optional[str]:
    if not isinstance(value, str):
        return None
    cleaned = re.sub(r"\s+", " ", sanitize_untrusted_text(value, max_len=200)).strip()
    return cleaned[:120] or None


def participant_display_name(participant: dict) -> Optional[str]:
    """Display name exactly as Google reports it for a signed-in, anonymous or phone participant."""
    for key in ("signedinUser", "anonymousUser", "phoneUser"):
        block = participant.get(key)
        if isinstance(block, dict):
            name = _clean_name(block.get("displayName"))
            if name:
                return name
    return None


def _google_error_parts(resp: httpx.Response) -> tuple[set[str], str]:
    reasons: set[str] = set()
    message = ""
    try:
        payload = resp.json()
    except Exception:  # noqa: BLE001 - non-JSON error bodies are treated as having no reason
        return reasons, ""
    err = payload.get("error") if isinstance(payload, dict) else None
    if isinstance(err, dict):
        message = str(err.get("message") or "")
        if err.get("status"):
            reasons.add(str(err["status"]))
        for item in err.get("details") or []:
            if isinstance(item, dict) and item.get("reason"):
                reasons.add(str(item["reason"]))
        for item in err.get("errors") or []:
            if isinstance(item, dict) and item.get("reason"):
                reasons.add(str(item["reason"]))
    return reasons, message


def _meet_error(resp: httpx.Response) -> BriefReadyError:
    """Map a Google Meet API error to a coded BriefReady error. Google's raw message is never echoed."""
    reasons, message = _google_error_parts(resp)
    low = message.lower()
    code = resp.status_code
    if code == 401:
        return BriefReadyError(
            "Google rejected the stored authorization. Reconnect your Google account and allow transcript access.",
            status_code=409,
            code="google_reauth_required",
        )
    if code == 403:
        if (
            "ACCESS_TOKEN_SCOPE_INSUFFICIENT" in reasons
            or "insufficientPermissions" in reasons
            or "insufficient authentication scopes" in low
        ):
            return BriefReadyError(
                "Google Meet transcript access has not been granted. Choose 'Allow transcript access' and approve "
                "the Google Meet permission on Google's consent screen.",
                status_code=403,
                code="google_meet_scope_missing",
            )
        if (
            "SERVICE_DISABLED" in reasons
            or "accessNotConfigured" in reasons
            or "has not been used in project" in low
            or "is disabled" in low
        ):
            return BriefReadyError(
                "The Google Meet REST API is not enabled in this server's Google Cloud project. Enable 'Google Meet "
                "REST API' in Google Cloud Console, wait a few minutes and try again.",
                status_code=503,
                code="google_meet_api_disabled",
            )
        return BriefReadyError(
            "Google denied access to these Meet records. Meet transcripts are only available on eligible Google "
            "Workspace editions, and a Workspace administrator may have restricted API access.",
            status_code=403,
            code="google_meet_access_denied",
        )
    if code == 404:
        return BriefReadyError(
            "Google could not find this Meet record or transcript. Conference records expire after 30 days.",
            status_code=404,
            code="google_meet_not_found",
        )
    if code == 429:
        return BriefReadyError(
            "Google Meet API rate limit reached. Wait a minute and try again.",
            status_code=429,
            code="google_meet_rate_limited",
        )
    if code >= 500:
        return BriefReadyError(
            "Google Meet is temporarily unavailable. Please try again shortly.",
            status_code=503,
            code="google_meet_unavailable",
        )
    return BriefReadyError(
        f"Google Meet API rejected the request (HTTP {code}).", status_code=502, code="google_meet_api_error"
    )


class MeetApiClient:
    """Thin authenticated GET client for the Meet REST API with one forced token refresh on 401."""

    def __init__(self, db: Session, freelancer_id: str, settings: Optional[Settings] = None):
        self.db = db
        self.freelancer_id = freelancer_id
        self.gcal = GoogleCalendarService(settings)
        self._token: Optional[str] = None
        self._client = httpx.Client(timeout=20.0, transport=_TRANSPORT)

    def close(self) -> None:
        self._client.close()

    def __enter__(self) -> "MeetApiClient":
        return self

    def __exit__(self, *_exc: Any) -> None:
        self.close()

    def _send(self, path: str, params: Optional[dict], token: str) -> httpx.Response:
        try:
            return self._client.get(
                f"{MEET_API_BASE}/{path}", params=params, headers={"Authorization": f"Bearer {token}"}
            )
        except httpx.HTTPError as exc:
            raise BriefReadyError(
                "Could not reach Google Meet. Check the server's network connection and try again.",
                status_code=503,
                code="google_meet_unavailable",
            ) from exc

    def get(self, path: str, params: Optional[dict] = None) -> dict:
        if self._token is None:
            self._token = self.gcal.get_meet_access_token(self.db, self.freelancer_id)
        resp = self._send(path, params, self._token)
        if resp.status_code == 401:
            self._token = self.gcal.get_meet_access_token(self.db, self.freelancer_id, force_refresh=True)
            resp = self._send(path, params, self._token)
        if resp.status_code >= 400:
            err = _meet_error(resp)
            if err.code == "google_meet_scope_missing":
                self._forget_meet_scope()
            raise err
        try:
            data = resp.json()
        except ValueError as exc:
            raise BriefReadyError(
                "Google Meet returned an unreadable response.", status_code=502, code="google_meet_api_error"
            ) from exc
        return data if isinstance(data, dict) else {}

    def _forget_meet_scope(self) -> None:
        """Google says the grant lacks the Meet scope (e.g. revoked in the Google account): stop reporting it."""
        conn = self.db.scalars(
            select(GoogleOAuthConnectionRecord).where(GoogleOAuthConnectionRecord.freelancer_id == self.freelancer_id)
        ).first()
        if conn is not None and has_meet_transcript_scope(conn.scopes):
            conn.scopes = " ".join(
                s for s in (conn.scopes or "").split()
                if s not in {GOOGLE_MEET_READ_SCOPE, "https://www.googleapis.com/auth/meetings.space.created"}
            )
            conn.updated_at = _now_iso()
            self.db.commit()


@dataclass
class ImportStats:
    entry_count: int
    speaker_count: int
    timestamped_count: int


# ─────────────────────────────── service ───────────────────────────────


class GoogleMeetService:
    def __init__(self, settings: Optional[Settings] = None):
        self.settings = settings
        self.gcal = GoogleCalendarService(settings)

    # ───────────── status ─────────────

    def status(self, db: Session, freelancer_id: str) -> GoogleMeetStatusSchema:
        base = self.gcal.get_status(db, freelancer_id)
        return GoogleMeetStatusSchema(
            configured=base.configured,
            connected=base.connected,
            google_email=base.google_email,
            meet_scope_granted=bool(base.connected and base.meet_transcripts_granted),
            status=base.status,
        )

    # ───────────── imported transcripts ─────────────

    @staticmethod
    def _imported_map(db: Session, brief_id: str) -> dict[str, MeetingTranscriptRecord]:
        rows = db.scalars(
            select(MeetingTranscriptRecord).where(
                MeetingTranscriptRecord.brief_id == brief_id,
                MeetingTranscriptRecord.external_provider == PROVIDER,
            )
        ).all()
        return {r.external_ref: r for r in rows if r.external_ref}

    @staticmethod
    def find_imported(db: Session, brief_id: str, transcript_name: str) -> Optional[MeetingTranscriptRecord]:
        return db.scalars(
            select(MeetingTranscriptRecord).where(
                MeetingTranscriptRecord.brief_id == brief_id,
                MeetingTranscriptRecord.external_provider == PROVIDER,
                MeetingTranscriptRecord.external_ref == transcript_name,
            )
        ).first()

    # ───────────── discovery ─────────────

    def list_conferences(
        self,
        db: Session,
        *,
        brief: BriefRecord,
        freelancer_id: str,
        meeting: Optional[MeetingRecord] = None,
        page_token: Optional[str] = None,
    ) -> GoogleMeetConferenceListSchema:
        params: dict[str, Any] = {"pageSize": CONFERENCE_PAGE_SIZE}
        if page_token:
            if not _PAGE_TOKEN_RE.match(page_token):
                raise BriefReadyError("Invalid page token.", status_code=422, code="google_meet_invalid_reference")
            params["pageToken"] = page_token
        filter_code: Optional[str] = None
        if meeting is not None:
            filter_code = meeting_code_from_url(meeting.meet_url)
            if not filter_code:
                raise BriefReadyError(
                    "This meeting has no Google Meet link to look up.", status_code=422,
                    code="google_meet_code_unavailable",
                )
            params["filter"] = f'space.meeting_code = "{filter_code}"'

        project_codes: dict[str, str] = {}
        for m in db.scalars(
            select(MeetingRecord).where(MeetingRecord.brief_id == brief.id, MeetingRecord.freelancer_id == freelancer_id)
        ).all():
            code = meeting_code_from_url(m.meet_url)
            if code and m.status != "cancelled":
                project_codes.setdefault(code, m.id)
        imported = self._imported_map(db, brief.id)

        out: list[GoogleMeetConferenceSchema] = []
        space_codes: dict[str, Optional[str]] = {}
        with MeetApiClient(db, freelancer_id, self.settings) as api:
            data = api.get("conferenceRecords", params)
            for rec in data.get("conferenceRecords") or []:
                if not isinstance(rec, dict) or not _CONFERENCE_RE.match(str(rec.get("name") or "")):
                    continue
                name = str(rec["name"])
                code = filter_code or self._space_code(api, rec.get("space"), space_codes)
                tdata = api.get(f"{name}/transcripts", {"pageSize": TRANSCRIPT_PAGE_SIZE})
                transcripts: list[GoogleMeetTranscriptSchema] = []
                for t in tdata.get("transcripts") or []:
                    tname = str((t or {}).get("name") or "")
                    if not _TRANSCRIPT_RE.match(tname):
                        continue
                    state = str(t.get("state") or "STATE_UNSPECIFIED")
                    done = imported.get(tname)
                    transcripts.append(
                        GoogleMeetTranscriptSchema(
                            name=tname,
                            state=state,
                            start_time=_iso(parse_rfc3339(t.get("startTime"))),
                            end_time=_iso(parse_rfc3339(t.get("endTime"))),
                            importable=state in IMPORTABLE_STATES,
                            imported=done is not None,
                            imported_meeting_id=done.meeting_id if done else None,
                            imported_transcript_id=done.id if done else None,
                        )
                    )
                out.append(
                    GoogleMeetConferenceSchema(
                        name=name,
                        start_time=_iso(parse_rfc3339(rec.get("startTime"))),
                        end_time=_iso(parse_rfc3339(rec.get("endTime"))),
                        meeting_code=code,
                        matched_meeting_id=project_codes.get(code) if code else None,
                        transcripts=transcripts,
                    )
                )
            next_token = data.get("nextPageToken")
        return GoogleMeetConferenceListSchema(
            conferences=out,
            next_page_token=str(next_token) if isinstance(next_token, str) and next_token else None,
            filtered_by_meeting_code=filter_code,
        )

    @staticmethod
    def _space_code(api: MeetApiClient, space: Any, cache: dict[str, Optional[str]]) -> Optional[str]:
        """Meeting code of a space (best effort: a lookup failure only means no code is shown)."""
        if not isinstance(space, str) or not _SPACE_RE.match(space):
            return None
        if space not in cache:
            try:
                code = str(api.get(space).get("meetingCode") or "").lower()
                cache[space] = code if _MEET_CODE_RE.match(code) else None
            except BriefReadyError:
                cache[space] = None
        return cache[space]

    # ───────────── import ─────────────

    def fetch_segments(
        self, db: Session, *, freelancer_id: str, transcript_name: str
    ) -> tuple[dict, Optional[str], list[ParsedSegment], Counter]:
        """Read transcript metadata, conference record and every entry. Returns (conference, code, segments, langs)."""
        m = _TRANSCRIPT_RE.match(transcript_name)
        if not m:
            raise BriefReadyError(
                "That is not a Google Meet transcript reference.", status_code=422, code="google_meet_invalid_reference"
            )
        conf_name = m.group("conf")
        with MeetApiClient(db, freelancer_id, self.settings) as api:
            meta = api.get(transcript_name)
            state = str(meta.get("state") or "STATE_UNSPECIFIED")
            if state not in IMPORTABLE_STATES:
                raise ConflictError(
                    "This Google Meet transcript is not finished yet. Try again after the meeting has ended.",
                    code="google_meet_transcript_not_ready",
                )
            conference = api.get(conf_name)
            conf_start = parse_rfc3339(conference.get("startTime"))
            code = self._space_code(api, conference.get("space"), {})

            names: dict[str, Optional[str]] = {}
            segments: list[ParsedSegment] = []
            langs: Counter = Counter()
            total_chars = 0
            page_token: Optional[str] = None
            for _page in range(MAX_ENTRY_PAGES):
                params: dict[str, Any] = {"pageSize": ENTRY_PAGE_SIZE}
                if page_token:
                    params["pageToken"] = page_token
                data = api.get(f"{transcript_name}/entries", params)
                for entry in data.get("transcriptEntries") or []:
                    if not isinstance(entry, dict):
                        continue
                    text = re.sub(r"\s+", " ", sanitize_untrusted_text(str(entry.get("text") or ""), MAX_ENTRY_TEXT))
                    text = text.strip()
                    if not text:
                        continue
                    speaker = self._speaker(api, entry.get("participant"), names)
                    started = parse_rfc3339(entry.get("startTime"))
                    if started is not None and conf_start is not None:
                        secs: Optional[float] = max(0.0, (started - conf_start).total_seconds())
                    else:
                        secs = None  # never invent a time for an entry Google did not time
                    lang = str(entry.get("languageCode") or "").strip()
                    if lang:
                        langs[lang] += 1
                    total_chars += len(text) + (len(speaker) if speaker else 0) + 14
                    if total_chars > MAX_TRANSCRIPT_CHARS:
                        raise BriefReadyError(
                            "The transcript is too long to analyze in one import.", status_code=413,
                            code="transcript_too_large",
                        )
                    segments.append(
                        ParsedSegment(
                            text=text,
                            speaker=speaker,
                            timestamp_label=hms_label(secs) if secs is not None else "",
                            has_timestamp=secs is not None,
                            start_seconds=round(secs, 3) if secs is not None else None,
                        )
                    )
                nxt = data.get("nextPageToken")
                if not (isinstance(nxt, str) and nxt):
                    break
                page_token = nxt
            else:
                raise BriefReadyError(
                    "The transcript is too long to import in one go.", status_code=413, code="transcript_too_large"
                )
        if not segments:
            raise BriefReadyError(
                "Google returned no transcript text for this meeting.", status_code=422,
                code="google_meet_transcript_empty",
            )
        return conference, code, segments, langs

    @staticmethod
    def _speaker(api: MeetApiClient, participant: Any, cache: dict[str, Optional[str]]) -> Optional[str]:
        if not isinstance(participant, str) or not _PARTICIPANT_RE.match(participant):
            return None
        if participant not in cache:
            if len(cache) >= MAX_PARTICIPANT_LOOKUPS:
                return None
            try:
                cache[participant] = participant_display_name(api.get(participant))
            except BriefReadyError as exc:
                if exc.code != "google_meet_not_found":
                    raise
                cache[participant] = None  # participant record gone: keep the line without a speaker
        return cache[participant]

    def import_transcript(
        self,
        db: Session,
        *,
        brief: BriefRecord,
        freelancer_id: str,
        payload: ImportGoogleMeetTranscriptRequest,
        meeting: Optional[MeetingRecord],
    ) -> tuple[MeetingRecord, MeetingTranscriptRecord, ImportStats]:
        name = payload.transcript_name.strip()
        if not _TRANSCRIPT_RE.match(name):
            raise BriefReadyError(
                "That is not a Google Meet transcript reference.", status_code=422, code="google_meet_invalid_reference"
            )
        if self.find_imported(db, brief.id, name) is not None:
            raise ConflictError(
                "This Google Meet transcript has already been imported into this project.",
                code="google_meet_transcript_already_imported",
            )
        # Every Google call happens before anything is written, so a failed import leaves no partial records.
        conference, code, segments, langs = self.fetch_segments(db, freelancer_id=freelancer_id, transcript_name=name)
        conf_name = _TRANSCRIPT_RE.match(name).group("conf")  # type: ignore[union-attr]

        raw_lines = [
            (f"[{s.timestamp_label}] " if s.has_timestamp else "") + (f"{s.speaker}: " if s.speaker else "") + s.text
            for s in segments
        ]
        raw = "\n".join(raw_lines)
        primary_lang = langs.most_common(1)[0][0] if langs else None

        if meeting is None:
            meeting = self._create_import_meeting(
                db, brief=brief, freelancer_id=freelancer_id, conference=conference, code=code, title=payload.title
            )
        tr = MeetingCopilotService._new_transcript(
            brief=brief, meeting=meeting, freelancer_id=freelancer_id, source_type=SOURCE_TYPE,
            consent_note=payload.consent_note, raw_transcript=raw, language=map_language(primary_lang),
            filename=f"Google Meet {code}" if code else "Google Meet transcript",
            mime="transcript/google-meet", size=len(raw.encode("utf-8")), status="queued",
            transcription_provider_name=PROVIDER,
        )
        tr.external_provider = PROVIDER
        tr.external_ref = name
        tr.external_parent_ref = conf_name
        parsed = ParseResult(
            segments=segments,
            source_format="provider",
            has_timestamps=any(s.has_timestamp for s in segments),
            has_speakers=any(s.speaker for s in segments),
        )
        MeetingCopilotService._store_segments(tr, parsed)
        if self.find_imported(db, brief.id, name) is not None:  # concurrent import finished first
            db.rollback()
            raise ConflictError(
                "This Google Meet transcript has already been imported into this project.",
                code="google_meet_transcript_already_imported",
            )
        db.add(tr)
        db.commit()
        db.refresh(tr)
        db.refresh(meeting)
        stats = ImportStats(
            entry_count=len(segments),
            speaker_count=len({s.speaker for s in segments if s.speaker}),
            timestamped_count=sum(1 for s in segments if s.has_timestamp),
        )
        return meeting, tr, stats

    @staticmethod
    def _create_import_meeting(
        db: Session, *, brief: BriefRecord, freelancer_id: str, conference: dict, code: Optional[str],
        title: Optional[str],
    ) -> MeetingRecord:
        """
        A meeting record that holds the imported transcript. ``source_kind='upload'`` keeps it internal: the client
        portal only lists Google Calendar meetings, and no calendar action is offered for it.
        """
        start = parse_rfc3339(conference.get("startTime"))
        end = parse_rfc3339(conference.get("endTime"))
        duration = int((end - start).total_seconds() // 60) if start and end and end > start else 0
        clean_title = re.sub(r"\s+", " ", sanitize_untrusted_text(title, max_len=200)).strip() if title else None
        now = _now_iso()
        rec = MeetingRecord(
            id=_uid("mtg"),
            brief_id=brief.id,
            freelancer_id=freelancer_id,
            client_id=brief.client_id,
            title=(clean_title or (f"Google Meet {code}" if code else "Google Meet transcript"))[:240],
            agenda="",
            start_time=_iso(start) or "",  # empty when Google gave no start time (never invented)
            end_time=_iso(end) or _iso(start) or "",
            duration_minutes=max(0, duration),
            timezone="UTC",
            attendees_json=[],
            linked_question_ids_json=[],
            linked_scenario_ids_json=[],
            linked_requirement_ids_json=[],
            conference_status="unknown",
            status="scheduled",
            source_kind="upload",
            created_at=now,
            updated_at=now,
        )
        db.add(rec)
        db.flush()
        return rec
