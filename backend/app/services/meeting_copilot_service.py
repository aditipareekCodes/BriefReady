"""
Meeting Intelligence workspace (Live Meeting Copilot).

Pipeline: meeting input -> (transcription) -> parsing -> extraction -> human review -> Evidence Ledger /
clarification question / proposed scenario / Scope Creep Radar.

Guarantees enforced here:
- Explicit participant consent is required before any transcript or recording is processed.
- Audio bytes only live in memory for the duration of transcription and are never persisted.
- ``raw_transcript`` is stored exactly as uploaded (or exactly as the provider returned it).
- Timestamps / speakers come only from the source (or real provider timings); nothing is synthesised.
- Every extracted item quotes a verbatim excerpt of a stored transcript segment and links to that segment.
- ``detail`` keeps the original extraction; edits go to ``edited_detail``; every action is versioned in
  ``meeting_item_events``.
- Nothing here writes to approved requirements, agreement versions or the final brief. Accepting an item creates a
  *proposed* Evidence Ledger entry; "create proposed requirement" creates a ``proposed`` scenario; "send to scope"
  creates a Scope Creep Radar change request that still needs freelancer/client decisions.
"""

from __future__ import annotations

import inspect
import io
import re
import uuid
import wave
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any, Callable, Iterable, Optional

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..exceptions import BriefReadyError, ConflictError, EntityNotFoundError, GeminiAPIError, GeminiUnavailableError
from ..models import (
    BriefRecord,
    ChangeRequestRecord,
    EvidenceRecord,
    MeetingItemEventRecord,
    MeetingRecord,
    MeetingSuggestionRecord,
    MeetingTranscriptRecord,
    QuestionRecord,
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
from ..schemas_meetings import (
    CategoryCountsSchema,
    CopilotCapabilitiesSchema,
    CreateUploadMeetingRequest,
    LiveSegmentIn,
    LiveSessionStateSchema,
    MeetingItemActionRequest,
    MeetingItemEventSchema,
    MeetingItemSchema,
    TranscriptDetailSchema,
    TranscriptSegmentOutSchema,
    TranscriptStatusSchema,
)
from .evidence_service import find_quote_span
from .gemini_service import GeminiService
from .indic_terms import DV_END, DV_START, devanagari_tokens, dv, has_devanagari, normalize as dv_normalize
from .transcript_parsing import (
    ACCEPTED_TRANSCRIPT_EXTENSIONS,
    MAX_DOCX_FILE_BYTES,
    MAX_TRANSCRIPT_CHARS,
    MAX_TRANSCRIPT_FILE_BYTES,
    MIN_TRANSCRIPT_CHARS,
    ParseResult,
    parse_transcript,
    seconds_to_label,
    segments_from_provider,
)
from .voice_service import sniff_audio_container, validate_audio_bytes

# ─────────────────────────────── constants ───────────────────────────────

MAX_MEETING_AUDIO_BYTES = 20 * 1024 * 1024  # under Whisper's 25 MB limit and Gemini's inline-data limit
MAX_MEETING_AUDIO_SECONDS = 2 * 60 * 60
MEETING_AUDIO_CONTAINERS = {"mp3", "wav", "mp4", "webm", "ogg"}  # mp4 container == .m4a
ACCEPTED_MEETING_AUDIO_EXTENSIONS = [".mp3", ".wav", ".m4a", ".webm", ".ogg"]
STALE_PROCESSING_AFTER = timedelta(minutes=15)
ACTIVE_STATES = {"uploaded", "queued", "transcribing", "transcribed", "analyzing"}
AUDIO_SOURCE_TYPES = {"audio_upload", "whisper_audio", "gemini_audio"}
# Live capture: phrases are transcribed while the meeting is happening and streamed in as timestamped segments.
LIVE_SOURCE_TYPE = "live_capture"
LANGUAGES = ["en", "hi", "mr", "other"]

CATEGORIES = ("new_requirement", "decision", "open_question", "scope_change", "action_item", "risk", "dependency")
_CATEGORY_ORDER = {c: i for i, c in enumerate(CATEGORIES)}
# A live client measures phrase start times with a monotonic clock; small regressions (clock re-sync after a page
# reload) are tolerated, anything larger is rejected instead of being stored out of order.
LIVE_TIMESTAMP_TOLERANCE_SECONDS = 2.0
# Open questions created from contradictory figures carry this reason prefix (the UI labels them as conflicts).
CONFLICT_REASON_PREFIX = "conflicting statements"
# Round 1/2 suggestion types remain readable: each maps onto one of the five workspace categories.
LEGACY_TYPE_TO_CATEGORY = {
    "updated_requirement": "scope_change",
    "budget_change": "scope_change",
    "deadline_change": "scope_change",
    "client_preference": "new_requirement",
    "contradiction": "open_question",
}
SCOPE_ELIGIBLE = {"scope_change", "new_requirement", "decision"}
PROPOSAL_ELIGIBLE = {"scope_change", "new_requirement", "decision"}


def _uid(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _parse_iso(value: Optional[str]) -> Optional[datetime]:
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def category_for(suggestion_type: str) -> str:
    if suggestion_type in _CATEGORY_ORDER:
        return suggestion_type
    return LEGACY_TYPE_TO_CATEGORY.get(suggestion_type, "scope_change")


def _settings():
    return get_settings()


# ─────────────────────────────── transcription ───────────────────────────────


class TranscriptionError(Exception):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


@dataclass
class TranscriptionResult:
    raw_text: str
    parsed: ParseResult


def transcription_provider() -> str:
    settings = _settings()
    if (settings.openai_api_key or "").strip():
        return "whisper"
    if settings.is_gemini_configured:
        return "gemini"
    return "none"


_WHISPER_FILENAMES = {
    "audio/mp3": "meeting.mp3",
    "audio/wav": "meeting.wav",
    "audio/webm": "meeting.webm",
    "audio/ogg": "meeting.ogg",
    "audio/mp4": "meeting.m4a",
}


def _transcribe_whisper(audio: bytes, mime: str, language: Optional[str]) -> TranscriptionResult:
    settings = _settings()
    data: dict[str, str] = {"model": "whisper-1", "response_format": "verbose_json"}
    if language in {"en", "hi", "mr"}:
        data["language"] = language
    try:
        with httpx.Client(timeout=httpx.Timeout(180.0, connect=15.0)) as client:
            resp = client.post(
                "https://api.openai.com/v1/audio/transcriptions",
                headers={"Authorization": f"Bearer {settings.openai_api_key.strip()}"},
                files={"file": (_WHISPER_FILENAMES.get(mime, "meeting.webm"), audio, mime)},
                data=data,
            )
    except httpx.TimeoutException as exc:
        raise TranscriptionError(
            "transcription_timeout", "The transcription service timed out. Retry with the same recording."
        ) from exc
    except httpx.HTTPError as exc:
        raise TranscriptionError(
            "transcription_provider_unreachable", "The transcription service could not be reached. Please retry."
        ) from exc
    if resp.status_code in (401, 403):
        raise TranscriptionError(
            "transcription_auth_failed", "The transcription service rejected the configured API key (OPENAI_API_KEY)."
        )
    if resp.status_code == 429:
        raise TranscriptionError(
            "transcription_rate_limited", "The transcription service is rate limiting requests. Please retry shortly."
        )
    if resp.status_code >= 500:
        raise TranscriptionError(
            "transcription_provider_error",
            f"The transcription service failed (HTTP {resp.status_code}). Please retry.",
        )
    if resp.status_code >= 400:
        raise TranscriptionError(
            "transcription_rejected",
            f"The transcription service could not process this recording (HTTP {resp.status_code}).",
        )
    try:
        body = resp.json()
    except ValueError as exc:
        raise TranscriptionError("transcription_provider_error", "The transcription service returned an invalid response.") from exc
    raw_text = str(body.get("text") or "").strip()
    if len(raw_text) < 2:
        raise TranscriptionError("transcription_empty", "No speech was detected in the recording.")
    timed: list[tuple[Optional[float], str]] = []
    for seg in body.get("segments") or []:
        if not isinstance(seg, dict):
            continue
        start = seg.get("start")
        timed.append((float(start) if isinstance(start, (int, float)) else None, str(seg.get("text") or "")))
    parsed = segments_from_provider(timed) if timed else parse_transcript(raw_text)
    if not parsed.segments:
        parsed = parse_transcript(raw_text)
    return TranscriptionResult(raw_text=raw_text, parsed=parsed)


def _transcribe_gemini(audio: bytes, mime: str, language: Optional[str]) -> TranscriptionResult:
    try:
        out = GeminiService(settings=_settings()).analyze_freelancer_voice(
            project_name="Meeting recording",
            project_summary="Authorized meeting recording. Transcribe faithfully; do not add words that were not spoken.",
            audio_bytes=audio,
            mime_type=mime,
            preferred_language=language if language in {"en", "hi", "mr"} else "auto",
        )
    except GeminiUnavailableError as exc:
        raise TranscriptionError("transcription_not_configured", "GEMINI_API_KEY is not configured.") from exc
    except GeminiAPIError as exc:
        low = str(exc).lower()
        if "timeout" in low or "deadline" in low:
            raise TranscriptionError("transcription_timeout", "The transcription service timed out. Please retry.") from exc
        raise TranscriptionError("transcription_provider_error", "The transcription service failed. Please retry.") from exc
    raw_text = (out.original_transcript or "").strip()
    if len(raw_text) < 2:
        raise TranscriptionError("transcription_empty", "No intelligible speech was detected in the recording.")
    # Gemini returns plain text: timestamps exist only if the provider itself wrote them into the transcript.
    return TranscriptionResult(raw_text=raw_text, parsed=parse_transcript(raw_text))


def transcribe_audio(audio: bytes, mime: str, language: Optional[str], provider: str) -> TranscriptionResult:
    if provider == "whisper":
        return _transcribe_whisper(audio, mime, language)
    if provider == "gemini":
        return _transcribe_gemini(audio, mime, language)
    raise TranscriptionError(
        "transcription_not_configured",
        "Audio transcription is not configured on this server (set OPENAI_API_KEY for Whisper or GEMINI_API_KEY). "
        "Upload or paste a text transcript instead.",
    )


def wav_duration_seconds(data: bytes) -> Optional[float]:
    try:
        with wave.open(io.BytesIO(data)) as wf:
            rate = wf.getframerate()
            return wf.getnframes() / float(rate) if rate else None
    except Exception:  # noqa: BLE001 - not a parseable PCM WAV; duration simply unknown
        return None


def validate_meeting_audio(
    data: Optional[bytes], *, mime_type: Optional[str], filename: Optional[str], client_duration: Optional[float]
) -> tuple[bytes, str, Optional[float]]:
    """Magic-byte + size + duration validation (reuses voice_service), restricted to meeting audio containers."""
    duration = None
    if data and sniff_audio_container(data) == "wav":
        duration = wav_duration_seconds(data)
    effective = max([d for d in (duration, client_duration) if d is not None], default=None)
    audio, provider_mime = validate_audio_bytes(
        data,
        mime_type=mime_type,
        filename=filename,
        duration_seconds=effective,
        max_duration=MAX_MEETING_AUDIO_SECONDS,
        max_bytes=MAX_MEETING_AUDIO_BYTES,
    )
    if sniff_audio_container(audio) not in MEETING_AUDIO_CONTAINERS:
        raise BriefReadyError(
            "Unsupported meeting recording format. Use MP3, WAV, M4A, WebM or OGG audio.",
            status_code=415,
            code="audio_unsupported_type",
        )
    return audio, provider_mime, effective


# ─────────────────────────────── extraction rules ───────────────────────────────

_I = re.IGNORECASE

# ── Hindi / Marathi (Devanagari) rule fragments ──
# Written without nukta; dv() makes them tolerant of nukta / chandrabindu spelling variants. Coverage is the
# common phrasing only: anything else is left to the optional Gemini pass (reported as partial in the UI).
_DVW = "[\u0900-\u0963\u0966-\u097F]"
_DV_NEG = r"(?!\s*(?:" + dv("नहीं|नही|नाही|ना") + r")" + DV_END + ")"
_DV_CONFIRMED = (
    DV_START + "(?:" + dv(
        "तय हो गया|तय हो गई|तय हुआ|तय कर लिया|तय किया|फाइनल है|फाइनल कर दिया|फायनल|पक्का है|पक्का हो गया|मंजूर|मंजूरी|"
        "सहमति बन गई|हम सहमत हैं|ठरले|ठरलं|ठरलेले|ठरवले|ठरवलं|नक्की झाले|नक्की झालं|नक्की केले|नक्की केलं|"
        "मान्य आहे|मान्य केले|मान्य केलं|अंतिम निर्णय|सहमत आहोत"
    ) + ")" + DV_END + _DV_NEG
)
_DV_HYPOTHETICAL = DV_START + "(?:" + dv(
    "शायद|हो सकता है|हो सकती है|अगर|यदि|क्या हम|मुमकिन|संभवतः|कदाचित|जर|शक्य असल्यास|होऊ शकते|होऊ शकतं"
) + ")" + DV_END
_DV_PROPOSED = DV_START + "(?:" + dv(
    "मेरा सुझाव|मैं सुझाव|सुझाव है|मेरी राय|हमें करना चाहिए|माझा सल्ला|माझी सूचना|सुचवतो|सुचवते|सुचवेन|माझे मत"
) + ")"
_DV_CHOICE = DV_START + "(?:" + dv(
    "इस्तेमाल|उपयोग|चुन|लेंगे|रखेंगे|बदल|की जगह|के बजाय|वापर|निवड|ऐवजी|ठेवू|घेऊ|तय|ठरव|नक्की"
) + ")"
_DV_REQUIREMENT = DV_START + "(?:" + dv(
    "चाहिए|चाहिये|जरूरी है|आवश्यक है|आवश्यक आहे|होना चाहिए|होनी चाहिए|हम चाहते|मैं चाहता|मैं चाहती|"
    "पाहिजे|हवे आहे|हवं आहे|हवी आहे|हवे|हवी|हवं|असायला हवे|असले पाहिजे|गरजेचे|गरज आहे"
) + ")" + DV_END
_DV_MISSING = DV_START + "(?:" + dv(
    "अभी तय नहीं|तय नहीं हुआ|पता नहीं|बाद में तय|बाद में बताएंगे|पक्का नहीं|अजून ठरले नाही|अजून ठरलं नाही|"
    "ठरले नाही|ठरलं नाही|माहीत नाही|माहित नाही|नंतर ठरवू|नंतर सांगू|नक्की नाही"
) + ")"
_DV_FIRST_PERSON = (
    DV_START + dv("मैं") + DV_END + r"[^.?!।]{0,60}?" + DV_START + r"(?!" + dv("चाह|सक|हो") + ")" + _DVW + "*"
    + "(?:" + dv("ूंगा|ूंगी|ऊंगा|ऊंगी") + ")" + DV_END
    + "|" + DV_START + "मी" + DV_END + r"[^.?!।]{0,60}?" + _DVW + "+"
    + "(?:" + dv("ेन|ून देतो|ून देते|ून घेतो|ून घेते") + ")" + DV_END
)
# Like the English GROUP_FUTURE rule: a group commitment only counts when it names an action verb.
_DV_ACTION_STEMS_HI = dv(
    "भेज|शेयर|तैयार|बना|देख|चेक|कन्फर्म|पुष्टि|अपडेट|सेट|शेड्यूल|कॉल|ईमेल|मेल|ठीक|टेस्ट|बात|संपर्क|अपलोड|लिख|"
    "जांच|समीक्षा|व्यवस्था|बुक|पता कर"
)
_DV_ACTION_STEMS_MR = dv(
    "पाठव|शेअर|तयार|बनव|बघ|तपास|कन्फर्म|अपडेट|सेट|शेड्यूल|कॉल|ईमेल|मेल|दुरुस्त|टेस्ट|बोल|संपर्क|अपलोड|लिह|"
    "व्यवस्था|बुक|कळव"
)
_DV_GROUP_FUTURE = (
    DV_START + "(?:" + dv("हम|आप|वे|वो|टीम") + ")" + DV_END + r"[^.?!।]{0,60}?" + DV_START
    + "(?:" + _DV_ACTION_STEMS_HI + ")" + r"[^.?!।]{0,20}?" + "(?:" + dv("ेंगे|ेंगी|एंगे|एंगी") + ")" + DV_END
    + "|" + DV_START + "(?:" + dv("आम्ही|आपण|तुम्ही|टीम") + ")" + DV_END + r"[^.?!।]{0,80}?" + DV_START
    + "(?:" + _DV_ACTION_STEMS_MR + ")" + _DVW + "*(?:ू|ाल|तील)" + r"(?=\s*(?:[.!।,]|$))"
)
_DV_DUE = (
    DV_START + "(?:" + dv(
        "आज|कल|परसों|सोमवार|मंगलवार|बुधवार|गुरुवार|शुक्रवार|शनिवार|रविवार|अगले हफ्ते|अगले सप्ताह|इस हफ्ते|"
        "महीने के अंत|हफ्ते के अंत"
    ) + r")\s*" + "(?:" + dv("तक|से पहले") + ")" + DV_END
    + "|" + DV_START + "(?:" + dv(
        "आज|उद्या|परवा|सोमवार|मंगळवार|बुधवार|गुरुवार|शुक्रवार|शनिवार|रविवार|पुढच्या आठवड्या|आठवड्याच्या शेवटी|"
        "महिन्याच्या शेवटी"
    ) + r")\s*" + "(?:" + dv("पर्यंत|आधी|च्या आधी") + ")" + DV_END
)
_DV_CHANGE_WORD = DV_START + "(?:" + dv(
    "जोड|बदल|हटा|बढा|घटा|कम|ज्यादा|नया|नई|नए|भी|चाहिए|पहले|बाद|जल्दी|देरी|काढ|वाढव|कमी|नवीन|नवी|पण|हवे|"
    "पाहिजे|लवकर|उशीर|ऐवजी|जगह|बजाय|अतिरिक्त|आणखी|अजून"
) + ")"
_DV_UNITS = "हफ्ते|हफ्ता|सप्ताह|दिन|महीने|महीना|आठवडे|आठवडा|आठवड्यां|आठवड्या|दिवस|महिने|महिना"
_DV_UNIT_EN = {
    **{dv_normalize(u): "week" for u in ("हफ्ते", "हफ्ता", "सप्ताह", "आठवडे", "आठवडा", "आठवड्यां", "आठवड्या")},
    **{dv_normalize(u): "day" for u in ("दिन", "दिवस")},
    **{dv_normalize(u): "month" for u in ("महीने", "महीना", "महिने", "महिना")},
}
_DV_MONEY_UNITS = "लाख|करोड|हजार|रुपये|रुपए|रुपया"
_DV_MONEY_EN = {
    dv_normalize("लाख"): "lakh", dv_normalize("करोड"): "crore", dv_normalize("हजार"): "thousand",
    dv_normalize("रुपये"): "rupees", dv_normalize("रुपए"): "rupees", dv_normalize("रुपया"): "rupees",
}

CONFIRMED_RE = re.compile(
    r"\b(we(?:'ve| have)? agreed|agreed|let'?s go with|let us go with|we'?ll go with|we will go with|go ahead with|"
    r"confirmed?|that'?s final|final decision|is final|(?:we )?decided|settled on|signed off)\b|" + _DV_CONFIRMED,
    _I,
)
HYPOTHETICAL_RE = re.compile(
    r"\b(maybe|what if|could we|might|perhaps|possibly|we could|how about|not sure|in case)\b|" + _DV_HYPOTHETICAL, _I
)
PROPOSED_RE = re.compile(
    r"\b(i suggest|i'?d suggest|i propose|i recommend|we should|i think we should|let'?s consider|my suggestion)\b|"
    + _DV_PROPOSED, _I
)
CHOICE_RE = re.compile(
    r"\b(go with|use|using|choose|chose|pick|picked|opt for|switch to|stick with|keep|decide|decided|agreed|settle|"
    r"settled|prefer|instead)\b|" + _DV_CHOICE,
    _I,
)
REQUIREMENT_RE = re.compile(
    r"\b(we need|we'?ll need|we will need|i need|they need|users? need|customers? need|needs? to|must|"
    r"should be able to|has to|have to|required|requirement|it should|should support|must support|we want|i want|"
    r"they want|we would like|we'?d like|i'?d like|should have|should allow|must allow|should let)\b|" + _DV_REQUIREMENT,
    _I,
)
MISSING_RE = re.compile(
    r"\b(tbd|tbc|to be decided|to be confirmed|to be determined|not sure yet|not decided|haven'?t decided|"
    r"we'?ll figure (?:it|that) out|need to check|don'?t know yet|undecided|pending confirmation)\b|" + _DV_MISSING,
    _I,
)
ACTION_MARKER_RE = re.compile(
    r"^\s*(?:action item|todo|to-do|next step|follow[- ]up|" + dv("कार्य|अगला कदम|पुढील पाऊल|पुढची पायरी") + r")\s*[:\-]", _I
)
FIRST_PERSON_RE = re.compile(
    r"\b(?:i'?ll|i will|i'?m going to|i am going to|let me)\s+(?!need\b|want\b|like\b|have to\b|be\b|say\b|think\b|"
    r"guess\b|admit\b|tell you\b)([a-z]+)|" + _DV_FIRST_PERSON,
    _I,
)
NAMED_FUTURE_RE = re.compile(
    r"(?:^|[,;:]\s*|\band\s+)([A-Z][a-zA-Z]+(?:\s[A-Z][a-zA-Z]+)?)\s+(?:will|'ll|is going to)\s+"
    r"(?!be\b|need\b|want\b|like\b|have\b|probably\b|also need\b)([a-z]+)"
)
GROUP_FUTURE_RE = re.compile(
    r"\b(?:we'?ll|we will|you'?ll|you will|they'?ll|they will|he'?ll|he will|she'?ll|she will)\s+"
    r"(send|share|prepare|draft|create|review|check|confirm|update|set up|schedule|provide|deliver|follow up|"
    r"look into|get back|write|fix|test|call|email|finalize|organi[sz]e|arrange|book|upload|research|investigate|"
    r"ask|sync|handle)\b|" + _DV_GROUP_FUTURE,
    _I,
)
_NOT_OWNERS = {
    "it", "this", "that", "there", "they", "we", "you", "he", "she", "which", "who", "what", "everything",
    "nothing", "someone", "somebody", "everyone", "anyone", "the", "our", "your", "their", "my", "his", "her",
    "app", "system", "platform", "website", "site", "page", "user", "users", "client", "customer", "admin",
    "phase", "version", "release", "team", "budget", "timeline", "deadline", "launch", "price", "cost",
}
DUE_RE = re.compile(
    r"\b(?:by|before|on|due|until|no later than)\s+((?:next\s+|this\s+)?(?:monday|tuesday|wednesday|thursday|friday|"
    r"saturday|sunday|tomorrow|today|tonight|week|month)|end of (?:the )?(?:day|week|month|sprint)|eod|eow|"
    r"(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?|"
    r"\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*|"
    r"\d{4}-\d{2}-\d{2}|\d{1,2}/\d{1,2}(?:/\d{2,4})?)\b|" + _DV_DUE,
    _I,
)
PRIORITY_RE = [
    (re.compile(r"\b(must[- ]have|top priority|high priority|highest priority|critical|p0|p1|non[- ]negotiable)\b|"
                + DV_START + "(?:" + dv("सबसे जरूरी|सबसे महत्वपूर्ण|सबसे अहम|अत्यावश्यक|बहुत जरूरी|पहली प्राथमिकता|"
                                        "सर्वात महत्त्वाचे|सर्वात महत्वाचे|अत्यंत आवश्यक|तातडीचे") + ")", _I), "high"),
    (re.compile(r"\b(medium priority|should[- ]have)\b", _I), "medium"),
    (re.compile(r"\b(nice[- ]to[- ]have|low priority|lowest priority|optional|could[- ]have)\b|"
                + DV_START + "(?:" + dv("वैकल्पिक|हो तो अच्छा|हो तो बेहतर|ऐच्छिक|असल्यास चांगले|असेल तर चांगले") + ")", _I), "low"),
]
NFR_RE = re.compile(
    r"\b(performance|fast|faster|speed|load(?:s|ing)? (?:in|under|within)|latency|seconds?|secure|security|"
    r"encrypt\w*|gdpr|hipaa|compliance|compliant|accessib\w*|wcag|uptime|availability|scalab\w*|scale|concurrent|"
    r"responsive|backup|reliab\w*|privacy|audit|sla)\b|"
    + DV_START + "(?:" + dv("सुरक्षा|सुरक्षित|तेज|गति|स्पीड|प्रदर्शन|परफॉर्मेंस|गोपनीयता|प्राइवेसी|बैकअप|कार्यक्षमता|वेग|जलद|"
                            "सेकंड") + ")",
    _I,
)
REQ_CODE_RE = re.compile(r"\b([A-Z]{2,4}-\d{2,4})\b")
NUMBER_MONEY_RE = re.compile(
    r"(?:(?:[$₹€£]|rs\.?|inr|usd)\s?\d[\d,]*(?:\.\d+)?\s*(?:k|lakh|lakhs|crore|m)?|"
    r"\d[\d,]*(?:\.\d+)?\s*(?:k|lakh|lakhs|crore|thousand|million)\b(?:\s*(?:rupees|inr|usd|dollars))?|"
    r"\d[\d,]*(?:\.\d+)?\s*(?:rupees|dollars|usd|inr)\b|"
    r"\d[\d,]*(?:\.\d+)?\s*(?:" + dv(_DV_MONEY_UNITS) + "))",
    _I,
)
DURATION_RE = re.compile(r"\b(\d{1,3})\s*(weeks?|days?|months?|" + dv(_DV_UNITS) + r")(?![a-z])", _I)
CHANGE_WORD_RE = re.compile(
    r"\b(add|adding|also|change|changing|switch|instead|replace|move|extend|increase|reduce|cut|drop|remove|need|"
    r"want|new|more|less|push|delay|earlier|sooner|expand|upgrade|only)\b|" + _DV_CHANGE_WORD,
    _I,
)
SCOPE_SIGNALS: dict[str, re.Pattern[str]] = {
    "features": re.compile(
        r"\b(also add|add (?:a|an|the|some)|can we (?:also )?add|could we (?:also )?add|new feature|another feature|"
        r"additionally|on top of|extra|as well as|one more (?:thing|feature))\b|" + DV_START + "(?:" + dv(
            "और जोड|भी जोड|जोड सकते|जोड दें|जोडना|जोडें|जोडिए|नया फीचर|नई सुविधा|एक और|अतिरिक्त|जोडा|जोडू|जोडायचे|"
            "नवीन फीचर|नवी सुविधा|नवीन सुविधा|अजून एक|आणखी एक|ऐड कर") + ")",
        _I,
    ),
    "reduction": re.compile(
        r"\b(only need|just need|no longer need|don'?t need|do not need|drop|remove|skip|descope|de-scope|leave out|"
        r"instead of|rather than|replace|switch(?:ing)? to|change (?:it|that|this|the \w+) to)\b|" + DV_START + "(?:" + dv(
            "हटा|नहीं चाहिए|जरूरत नहीं|की जगह|के बजाय|बदलकर|काढून टाका|काढा|काढून|नको|गरज नाही|ऐवजी|वगळा|बदला") + ")",
        _I,
    ),
    "integration": re.compile(
        r"\b(integrat\w*|sync with|connect(?:ed)? (?:to|with)|third[- ]party|api)\b|" + DV_START + "(?:"
        + dv("इंटीग्रेशन|इंटिग्रेशन|इंटीग्रेट|इंटिग्रेट|एपीआई|सिंक|से जोड|शी जोड|कनेक्ट") + ")",
        _I,
    ),
    "timeline": re.compile(
        r"\b(deadline|go[- ]live|launch|release date|delivery date|push (?:it |this |that )?back|delay\w*|"
        r"move (?:it |this )?(?:up|forward)|postpone\w*|timeline)\b|" + DV_START + "(?:" + dv(
            "डेडलाइन|समय सीमा|समयसीमा|लॉन्च|लाँच|देरी|आगे बढा|पीछे कर|जल्दी चाहिए|पहले चाहिए|डिलीवरी|डिलिव्हरी|मुदत|उशीर|"
            "पुढे ढकल|लवकर हवे|लवकर पाहिजे") + ")",
        _I,
    ),
    "budget": re.compile(
        r"(\b(budget|cost|price|pricing|quote|quotation|invoice|lakh|lakhs|crore)\b|[$₹€£]\s?\d)|" + DV_START + "(?:"
        + dv("बजट|बजेट|कीमत|किंमत|लागत|खर्च|दाम|लाख|करोड|कोटेशन|इनवॉइस") + ")",
        _I,
    ),
    "architecture": re.compile(
        r"\b(architecture|database|hosting|server(?:less)?|cloud|aws|azure|gcp|microservices?|native app|"
        r"react native|flutter|android|ios|web app|desktop app|tech stack|framework)\b|" + DV_START + "(?:" + dv(
            "डेटाबेस|सर्वर|क्लाउड|होस्टिंग|ऐप|एंड्रॉइड|एंड्रॉयड|आईओएस|वेबसाइट|फ्रेमवर्क|आर्किटेक्चर") + ")",
        _I,
    ),
    "acceptance": re.compile(
        r"\b(acceptance criteria|acceptance test|done when|definition of done|sign[- ]off criteria)\b|" + DV_START + "(?:"
        + dv("स्वीकृति मानदंड|स्वीकृति परीक्षण|स्वीकृती निकष|पूरा माना जाएगा|पूर्ण मानले") + ")",
        _I,
    ),
}
# ── Risks and dependencies (conservative: explicit wording only; negated mentions are ignored) ──
_DV_RISK_WORDS = (
    "जोखिम|खतरा|रिस्क|चिंता है|चिंता की बात|दिक्कत हो सकती|समस्या हो सकती|देरी हो सकती|मुश्किल हो सकती|"
    "अटक सकता|अटक सकती|रुकावट|धोका|जोखीम|चिंता आहे|काळजी आहे|अडचण येऊ शकते|अडचण होऊ शकते|उशीर होऊ शकतो|"
    "अडकू शकते|अडथळा"
)
RISK_RE = re.compile(
    r"\b(risks?|risky|at risk|concerns?|(?:concerned|worried) (?:about|that)|my worry|our worry|the worry|"
    r"blockers?|bottlenecks?|"
    r"single point of failure|not feasible|(?:this|that|it|which) (?:might|may|could|will) "
    r"(?:delay|slip|break|fail|block)|(?:might|may) not (?:be able to|make it|scale|work)|"
    r"won'?t (?:make it|be ready in time|scale)|tight (?:deadline|timeline|schedule|budget))\b|"
    + DV_START + "(?:" + dv(_DV_RISK_WORDS) + ")",
    _I,
)
RISK_NEGATED_RE = re.compile(
    r"\b(?:no|not a|not any|without|zero|isn'?t (?:a|any)|aren'?t any|nothing to)\s+(?:\w+\s+)?"
    r"(?:risks?|concerns?|blockers?|bottlenecks?)\b|\b(?:don'?t|do not|no need to|nothing to)\s+worry\b|"
    r"\bnot (?:concerned|worried)\b|"
    + DV_START + "(?:" + dv("कोई|किसी|काही|कोणताही|कुठलाही|बिना") + r")\s+(?:" + dv("भी") + r"\s+)?(?:"
    + dv(_DV_RISK_WORDS) + ")|" + DV_START + "(?:" + dv(_DV_RISK_WORDS) + ")" + _DVW + r"*\s*(?:"
    + dv("नहीं|नही|नाही|नको") + ")" + DV_END,
    _I,
)
DEPENDENCY_RE = re.compile(
    r"\b(depends on|depending on|dependent on|dependency on|dependencies on|blocked (?:by|until|on)|"
    r"waiting (?:on|for)|can(?:'t|not| not) (?:start|begin|proceed|continue|go live|launch|deploy)\s+"
    r"(?:until|before|without)|(?:only )?(?:once|after|until) (?:we|they|you|the client) "
    r"(?:get|receive|have|send|share|provide|approve)|requires? (?:\w+\s){0,2}(?:access|approval|sign-?off|"
    r"credentials|keys?) (?:from|by)|needs? (?:\w+\s){0,3}(?:access|approval|sign-?off|credentials|keys?|assets|"
    r"content) from)\b|" + DV_START + "(?:" + dv(
        "पर निर्भर|निर्भर करता|निर्भर करती|निर्भर करेगा|निर्भर है|मिलने के बाद|मिलने पर ही|मिलते ही|के बिना शुरू नहीं|"
        "के बिना आगे नहीं|का इंतजार|की प्रतीक्षा|अप्रूवल के बाद|मंजूरी के बाद|अवलंबून|मिळाल्यानंतर|मिळाल्यावर|"
        "मिळेपर्यंत|शिवाय सुरू करता येणार नाही|शिवाय पुढे जाता येणार नाही|ची वाट|मंजुरीनंतर|मान्यतेनंतर"
    ) + ")",
    _I,
)
_DV_MONTHS = dv(
    "जनवरी|फरवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|अक्टूबर|नवंबर|दिसंबर|जानेवारी|फेब्रुवारी|एप्रिल|मे|"
    "जुलै|ऑगस्ट|सप्टेंबर|ऑक्टोबर|नोव्हेंबर|डिसेंबर"
)
_DV_DATE_BASE = r"[0-9\u0966-\u096F]{1,2}\s*(?:" + _DV_MONTHS + ")"
_DV_DATE = _DV_DATE_BASE + DV_END
# Explicit calendar dates (used to surface deadline statements such as "the launch date is March 15").
DATE_RE = re.compile(
    r"\b((?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?|"
    r"\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*(?:\s+\d{4})?|"
    r"\d{4}-\d{2}-\d{2})\b|" + _DV_DATE,
    _I,
)
# A Devanagari date followed by "until / before" ("20 मार्च तक", "२० मार्चपर्यंत") is a deadline on its own.
DV_DATE_DUE_RE = re.compile(
    _DV_DATE + r"\s*(?:" + dv("तक|से पहले|पर्यंत|च्या आधी|आधी") + ")" + DV_END
    + "|" + _DV_DATE_BASE + dv("पर्यंत") + DV_END,
    _I,
)
DEADLINE_WORD_RE = re.compile(
    r"\b(deadline|due date|due|go[- ]live|launch(?:es|ed)?|release date|delivery date|deliver(?:ed|y)?|hand ?over|"
    r"ship(?:ped)?|cut-?off)\b|" + DV_START + "(?:" + dv(
        "डेडलाइन|समय सीमा|समयसीमा|लॉन्च|लाँच|डिलीवरी|डिलिव्हरी|मुदत|अंतिम तारीख|शेवटची तारीख"
    ) + ")",
    _I,
)


def _deadline_in(sentence: str) -> Optional[str]:
    """An explicit due/deadline expression quoted from the sentence (never computed or normalised)."""
    m = DUE_RE.search(sentence) or DV_DATE_DUE_RE.search(sentence)
    if m:
        return m.group(0).strip()[:120]
    if DEADLINE_WORD_RE.search(sentence):
        d = DATE_RE.search(sentence)
        if d:
            return d.group(0).strip()[:120]
    return None


_TITLE_FILLERS = re.compile(
    r"^(?:(?:so|and|also|okay|ok|well|um+|uh+|yeah|yes|right|alright|now|then|but|actually|basically)\b[,\s]*)+", _I
)
_STOPWORDS = {
    "with", "that", "this", "from", "have", "will", "your", "their", "they", "them", "then", "than", "into", "onto",
    "about", "should", "would", "could", "need", "needs", "want", "wants", "like", "also", "just", "only", "some",
    "more", "less", "make", "able", "using", "used", "user", "users", "page", "feature", "system", "support",
}


def _norm(text: str) -> str:
    return re.sub(r"\s+", " ", (text or "").strip()).lower()


def _split_sentences(text: str) -> list[str]:
    parts = re.split(r"(?<=[.!?।])\s+(?=\S)", (text or "").strip())
    return [p.strip() for p in parts if p and p.strip()]


_DV_QUESTION_RE = re.compile(
    r"^\s*" + dv("क्या") + DV_END + r"|\s" + dv("का") + r"\s*[।.]?\s*$|\s" + dv("ना") + r"\s*\?"
)


def _is_question(sentence: str) -> bool:
    s = sentence.rstrip()
    # Hindi yes/no questions start with "क्या"; Marathi ones end with "का". Speech recognisers rarely add "?".
    return s.endswith("?") or bool(has_devanagari(s) and _DV_QUESTION_RE.search(s))


def _title_from(sentence: str, limit: int = 90) -> str:
    title = _TITLE_FILLERS.sub("", sentence.strip()).strip(" ,;:-")
    if not title:
        title = sentence.strip()
    title = title[0].upper() + title[1:] if title and title[0].isalpha() else title
    if len(title) > limit:
        cut = title[:limit].rsplit(" ", 1)[0].rstrip(" ,;:-")
        title = f"{cut}…"
    return title


def _tokens(text: str) -> set[str]:
    words = (w for w in re.findall(r"[a-z0-9]+", (text or "").lower()) if len(w) >= 4 and w not in _STOPWORDS)
    out = {w[:-1] if len(w) > 4 and w.endswith("s") and not w.endswith("ss") else w for w in words}
    if has_devanagari(text):
        english, native = devanagari_tokens(text)
        out |= {w for w in english if len(w) >= 4 and w not in _STOPWORDS} | native
    return out


def _money_key(text: str) -> str:
    key = re.sub(r"[\s,]", "", dv_normalize(text))
    for dv_unit, en in _DV_MONEY_EN.items():
        key = key.replace(dv_unit, en)
    return key


@dataclass
class _ReqRef:
    id: str
    code: str
    title: str


def _match_requirement(sentence: str, reqs: list[_ReqRef]) -> tuple[Optional[_ReqRef], Optional[str]]:
    """Explicit requirement code mention, else a clear title overlap. Returns (req, reason)."""
    by_code = {r.code.upper(): r for r in reqs}
    for code in REQ_CODE_RE.findall(sentence or ""):
        if code.upper() in by_code:
            return by_code[code.upper()], f"mentions requirement code {code.upper()}"
    words = _tokens(sentence)
    best: tuple[int, Optional[_ReqRef]] = (0, None)
    for r in reqs:
        title_tokens = _tokens(r.title)
        if not title_tokens:
            continue
        shared = len(words & title_tokens)
        needed = 1 if len(title_tokens) <= 2 else 2
        if shared >= needed and shared > best[0]:
            best = (shared, r)
    if best[1] is not None:
        return best[1], f"overlaps the title of {best[1].code}"
    return None, None


def _priority_from(sentence: str) -> Optional[str]:
    for rx, level in PRIORITY_RE:
        if rx.search(sentence):
            return level
    return None


def _confidence(signal_count: int) -> str:
    """Documented mapping: 3+ independent signals -> high, 2 -> medium, otherwise low."""
    if signal_count >= 3:
        return "high"
    if signal_count == 2:
        return "medium"
    return "low"


def _owner_for(sentence: str, speaker: Optional[str]) -> tuple[bool, Optional[str], str]:
    """(is_action, explicit_owner, reason). Owner is only set when the text names who will do it."""
    if FIRST_PERSON_RE.search(sentence):
        if speaker:
            return True, speaker, f"first-person commitment by {speaker}"
        return True, None, "first-person commitment; speaker not identified in the source"
    m = NAMED_FUTURE_RE.search(sentence)
    if m and m.group(1).split()[0].lower() not in _NOT_OWNERS:
        return True, m.group(1).strip(), f"names {m.group(1).strip()} as responsible"
    if GROUP_FUTURE_RE.search(sentence):
        return True, None, "commitment without a named individual owner"
    if ACTION_MARKER_RE.search(sentence):
        return True, None, "explicitly marked as an action item"
    return False, None, ""


@dataclass
class _Seg:
    id: str
    position: int
    text: str
    speaker: Optional[str]
    has_timestamp: bool
    timestamp_label: str


@dataclass
class ExtractedItem:
    suggestion_type: str
    classification: str
    title: str
    detail: str
    quote: str
    segment: _Seg
    confidence: str
    reason: str
    source: str = "rules"
    linked: Optional[_ReqRef] = None
    owner: Optional[str] = None
    due: Optional[str] = None
    priority: Optional[str] = None
    requirement_category: Optional[str] = None
    confirmation_status: Optional[str] = None
    extras: dict[str, Any] = field(default_factory=dict)


def _answered(segs: list[_Seg], idx: int, question: str, sentence_is_last: bool) -> bool:
    """
    A question counts as answered when another participant replies (not with a question) within the next 3 lines:
    the directly following line always counts; a later line must share a topic word with the question.
    Without speaker labels only the immediately following non-question line is treated as a reply.
    """
    q = segs[idx]
    if not sentence_is_last:
        return False
    q_tokens = _tokens(question)
    for j in range(idx + 1, min(idx + 4, len(segs))):
        nxt = segs[j]
        reply_is_question = all(_is_question(s) for s in _split_sentences(nxt.text))
        if q.speaker and nxt.speaker:
            if _norm(nxt.speaker) == _norm(q.speaker):
                continue
            if reply_is_question:
                return False
            return j == idx + 1 or bool(q_tokens & _tokens(nxt.text))
        return j == idx + 1 and not reply_is_question
    return False


def extract_items(segments: Iterable[_Seg], reqs: list[_ReqRef]) -> list[ExtractedItem]:
    segs = list(segments)
    items: list[ExtractedItem] = []
    money_mentions: list[tuple[str, str, _Seg]] = []
    duration_mentions: list[tuple[str, str, _Seg]] = []

    for idx, seg in enumerate(segs):
        sentences = _split_sentences(seg.text)
        for s_idx, sentence in enumerate(sentences):
            if len(sentence) < 6:
                continue
            is_q = _is_question(sentence)
            confirmed = bool(CONFIRMED_RE.search(sentence))
            hypothetical = bool(HYPOTHETICAL_RE.search(sentence))
            proposed = bool(PROPOSED_RE.search(sentence))
            choice = bool(CHOICE_RE.search(sentence))
            linked, link_reason = _match_requirement(sentence, reqs)
            speaker_signal = [f"speaker identified ({seg.speaker})"] if seg.speaker else []
            link_signal = [link_reason] if link_reason else []
            produced_decision = produced_action = False
            deadline = None if is_q else _deadline_in(sentence)
            deadline_signal = [f"explicit date '{deadline}'"] if deadline else []
            dependency_m = None if is_q else DEPENDENCY_RE.search(sentence)

            # 1) Unanswered questions / missing details
            if is_q and not _answered(segs, idx, sentence, s_idx == len(sentences) - 1):
                signals = ["question not answered by another participant in the following lines"]
                if seg.speaker:
                    signals += speaker_signal
                else:
                    signals.append("speaker labels unavailable, so the answer check is approximate")
                items.append(
                    ExtractedItem(
                        suggestion_type="open_question",
                        classification="unclear",
                        title=_title_from(sentence),
                        detail=sentence,
                        quote=sentence,
                        segment=seg,
                        confidence=_confidence(len(signals) - (0 if seg.speaker else 1) + len(link_signal)),
                        reason="; ".join(signals + link_signal),
                        linked=linked,
                    )
                )
            elif not is_q and MISSING_RE.search(sentence):
                marker = MISSING_RE.search(sentence).group(0)  # type: ignore[union-attr]
                signals = [f"missing detail marker '{marker}'"] + speaker_signal + link_signal
                items.append(
                    ExtractedItem(
                        suggestion_type="open_question",
                        classification="unclear",
                        title=_title_from(sentence),
                        detail=f"Could you confirm the open point from the meeting: “{_title_from(sentence, 160)}”?",
                        quote=sentence,
                        segment=seg,
                        confidence=_confidence(len(signals)),
                        reason="; ".join(signals),
                        linked=linked,
                    )
                )

            # 2) Action items (owner / due only when explicit)
            is_action, owner, owner_reason = (False, None, "")
            if not is_q:
                is_action, owner, owner_reason = _owner_for(sentence, seg.speaker)
            if is_action:
                due = deadline
                signals = [owner_reason] + ([f"explicit due date '{due}'"] if due else []) + link_signal
                if owner:
                    signals.append("explicit owner")
                items.append(
                    ExtractedItem(
                        suggestion_type="action_item",
                        classification="agreed" if confirmed else "mentioned",
                        title=_title_from(sentence),
                        detail=sentence,
                        quote=sentence,
                        segment=seg,
                        confidence=_confidence(len(signals)),
                        reason="; ".join(signals),
                        linked=linked,
                        owner=owner,
                        due=due,
                    )
                )
                produced_action = True

            # 3) Decisions (confirmed vs proposed vs hypothetical)
            # "work depends on the client's approval" is not an agreed decision: dependencies suppress decisions.
            if not is_q and not produced_action and not dependency_m and (
                confirmed or (choice and (proposed or hypothetical))
            ):
                if confirmed and hypothetical:
                    status, why = "unclear", "both agreement and hypothetical wording"
                elif confirmed:
                    status, why = "confirmed", f"explicit agreement wording '{CONFIRMED_RE.search(sentence).group(0)}'"  # type: ignore[union-attr]
                elif proposed:
                    status, why = "proposed", f"recommendation wording '{PROPOSED_RE.search(sentence).group(0)}'"  # type: ignore[union-attr]
                else:
                    status, why = "hypothetical", f"hypothetical wording '{HYPOTHETICAL_RE.search(sentence).group(0)}'"  # type: ignore[union-attr]
                owner_m = NAMED_FUTURE_RE.search(sentence)
                d_owner = owner_m.group(1).strip() if owner_m and owner_m.group(1).split()[0].lower() not in _NOT_OWNERS else None
                signals = [why] + speaker_signal + link_signal
                items.append(
                    ExtractedItem(
                        suggestion_type="decision",
                        classification={"confirmed": "agreed", "proposed": "suggested", "hypothetical": "suggested"}.get(status, "unclear"),
                        title=_title_from(sentence),
                        detail=sentence,
                        quote=sentence,
                        segment=seg,
                        confidence=_confidence(len(signals) - (1 if status in {"hypothetical", "unclear"} else 0)),
                        reason="; ".join(signals),
                        linked=linked,
                        owner=d_owner,
                        due=deadline,
                        confirmation_status=status,
                    )
                )
                produced_decision = True

            # 4) Potential scope changes
            dims: list[str] = []
            if not produced_action:
                for dim, rx in SCOPE_SIGNALS.items():
                    m = rx.search(sentence)
                    if not m:
                        continue
                    if dim in {"integration", "architecture"} and not CHANGE_WORD_RE.search(sentence):
                        continue
                    if dim == "budget" and not (NUMBER_MONEY_RE.search(sentence) or CHANGE_WORD_RE.search(sentence)):
                        continue
                    if dim == "timeline" and not (
                        DURATION_RE.search(sentence) or DUE_RE.search(sentence) or DATE_RE.search(sentence)
                        or CHANGE_WORD_RE.search(sentence)
                    ):
                        continue
                    dims.append(f"{dim} ('{m.group(0).strip()}')")
            if dims:
                signals = [f"scope signal: {', '.join(dims)}"] + speaker_signal + link_signal
                if confirmed and not hypothetical:
                    signals.append("stated as agreed")
                    cls = "agreed"
                elif hypothetical or proposed or is_q:
                    cls = "suggested"
                else:
                    cls = "discussed"
                items.append(
                    ExtractedItem(
                        suggestion_type="scope_change",
                        classification=cls,
                        title=_title_from(sentence),
                        detail=sentence,
                        quote=sentence,
                        segment=seg,
                        confidence=_confidence(len(signals) - (1 if hypothetical else 0)),
                        reason="; ".join(signals),
                        linked=linked,
                        priority=_priority_from(sentence),
                        due=deadline,
                        extras={"dimensions": [d.split(" ", 1)[0] for d in dims]},
                    )
                )

            # 5) New requirements
            req_m = REQUIREMENT_RE.search(sentence)
            if req_m and not (is_q or hypothetical or produced_action or produced_decision or dims or dependency_m):
                nfr = NFR_RE.search(sentence)
                priority = _priority_from(sentence)
                signals = [f"requirement wording '{req_m.group(0)}'"] + speaker_signal + link_signal
                if priority:
                    signals.append(f"priority stated ({priority})")
                items.append(
                    ExtractedItem(
                        suggestion_type="new_requirement",
                        classification="agreed" if confirmed else "mentioned",
                        title=_title_from(sentence),
                        detail=sentence,
                        quote=sentence,
                        segment=seg,
                        confidence=_confidence(len(signals)),
                        reason="; ".join(signals + ([f"non-functional keyword '{nfr.group(0)}'"] if nfr else [])),
                        linked=linked,
                        priority=priority,
                        due=deadline,
                        requirement_category="non_functional" if nfr else "functional",
                    )
                )

            # 6) Risks (explicit risk wording that is not negated, e.g. "no risk" / "कोई जोखिम नहीं")
            risk_m = None if is_q else RISK_RE.search(sentence)
            if risk_m and not RISK_NEGATED_RE.search(sentence):
                signals = [f"risk wording '{risk_m.group(0).strip()}'"] + speaker_signal + link_signal + deadline_signal
                items.append(
                    ExtractedItem(
                        suggestion_type="risk",
                        classification="suggested" if hypothetical else "mentioned",
                        title=_title_from(sentence),
                        detail=sentence,
                        quote=sentence,
                        segment=seg,
                        confidence=_confidence(len(signals)),
                        reason="; ".join(signals),
                        linked=linked,
                        due=deadline,
                        priority=_priority_from(sentence),
                    )
                )

            # 7) Dependencies (work that waits on someone or something else)
            if dependency_m:
                signals = [f"dependency wording '{dependency_m.group(0).strip()}'"] + speaker_signal + link_signal + deadline_signal
                items.append(
                    ExtractedItem(
                        suggestion_type="dependency",
                        classification="agreed" if confirmed and not hypothetical else "mentioned",
                        title=_title_from(sentence),
                        detail=sentence,
                        quote=sentence,
                        segment=seg,
                        confidence=_confidence(len(signals)),
                        reason="; ".join(signals),
                        linked=linked,
                        due=deadline,
                    )
                )

            for mm in NUMBER_MONEY_RE.finditer(sentence):
                money_mentions.append((_money_key(mm.group(0)), sentence, seg))
            if SCOPE_SIGNALS["timeline"].search(sentence):
                for dm in DURATION_RE.finditer(sentence):
                    unit = _DV_UNIT_EN.get(dv_normalize(dm.group(2)), dm.group(2).lower().rstrip("s"))
                    duration_mentions.append((f"{dm.group(1)} {unit}", sentence, seg))

    # Conflicting statements (different budget figures / timeline durations in the same meeting)
    for kind, mentions in (("budget figures", money_mentions), ("timeline durations", duration_mentions)):
        distinct = list(dict.fromkeys(m[0] for m in mentions))
        if len(distinct) < 2:
            continue
        first = next(m for m in mentions if m[0] == distinct[0])
        second = next(m for m in mentions if m[0] == distinct[1])
        where = first[2].timestamp_label or "earlier in the transcript"
        items.append(
            ExtractedItem(
                suggestion_type="open_question",
                classification="unclear",
                title=_title_from(f"Conflicting {kind}: {second[1]}"),
                detail=(
                    f"The meeting mentioned different {kind} (“{first[1]}” and “{second[1]}”). "
                    "Which one is correct?"
                ),
                quote=second[1],
                segment=second[2],
                confidence=_confidence(2 + (1 if second[2].speaker else 0)),
                reason=f"{CONFLICT_REASON_PREFIX}: differs from the statement at {where}",
                extras={"conflict_with_segment": first[2].id},
            )
        )

    # One item per (category, segment, quote)
    seen: set[tuple[str, str, str]] = set()
    unique: list[ExtractedItem] = []
    for it in items:
        key = (it.suggestion_type, it.segment.id, _norm(it.quote))
        if key in seen:
            continue
        seen.add(key)
        unique.append(it)
    unique.sort(key=lambda it: (it.segment.position, _CATEGORY_ORDER.get(it.suggestion_type, 9)))
    return unique


_GEMINI_TYPE_MAP = {
    "updated_requirement": "scope_change",
    "budget_change": "scope_change",
    "deadline_change": "scope_change",
    "client_preference": "new_requirement",
    "contradiction": "open_question",
}
_CATEGORY_SIGNAL = {
    "new_requirement": REQUIREMENT_RE,
    "decision": CHOICE_RE,
    "open_question": re.compile(r"\?|" + MISSING_RE.pattern, _I),
    "scope_change": re.compile("|".join(f"(?:{rx.pattern})" for rx in SCOPE_SIGNALS.values()), _I),
    "action_item": re.compile(f"(?:{FIRST_PERSON_RE.pattern})|(?:{GROUP_FUTURE_RE.pattern})", _I),
    "risk": RISK_RE,
    "dependency": DEPENDENCY_RE,
}


def _find_segment_for_quote(segs: list[_Seg], quote: str) -> tuple[Optional[_Seg], Optional[str]]:
    for seg in segs:
        s, e, ok = find_quote_span(seg.text, quote)
        if ok and s is not None and e is not None:
            return seg, seg.text[s:e]
    return None, None


def merge_gemini_items(
    rule_items: list[ExtractedItem], g_suggestions: list[Any], segs: list[_Seg], reqs: list[_ReqRef]
) -> list[ExtractedItem]:
    """Keep only AI items whose quote is verbatim in one segment; never trust provider owners/dates/codes blindly."""
    by_code = {r.code.upper(): r for r in reqs}
    covered = {(it.suggestion_type, it.segment.id) for it in rule_items}
    out = list(rule_items)
    for gs in g_suggestions[:15]:
        category = _GEMINI_TYPE_MAP.get(gs.suggestion_type, gs.suggestion_type)
        if category not in _CATEGORY_ORDER:
            continue
        seg, verified = _find_segment_for_quote(segs, gs.transcript_quote or "")
        if seg is None or not verified:
            continue
        if (category, seg.id) in covered:
            continue
        covered.add((category, seg.id))
        low = verified.lower()
        linked = by_code.get((gs.linked_requirement_code or "").upper()) if gs.linked_requirement_code else None
        owner = None
        if category in {"action_item", "decision"} and gs.owner:
            if gs.owner.lower() in low:
                owner = gs.owner.strip()[:160]
            elif seg.speaker and _norm(gs.owner) == _norm(seg.speaker) and FIRST_PERSON_RE.search(verified):
                owner = seg.speaker
        due = gs.due_date_text.strip()[:120] if gs.due_date_text and gs.due_date_text.lower() in low else None
        confirmation = None
        if category == "decision":
            confirmation = gs.confirmation_status or "unclear"
            if confirmation == "confirmed" and (not CONFIRMED_RE.search(verified) or HYPOTHETICAL_RE.search(verified)):
                confirmation = "unclear"
        signals = ["AI-suggested (Gemini); quote verified verbatim against the transcript"]
        if _CATEGORY_SIGNAL[category].search(verified):
            signals.append("matching rule signal present in the quote")
        if seg.speaker:
            signals.append(f"speaker identified ({seg.speaker})")
        detail = (gs.clarification_question or gs.detail) if category == "open_question" else gs.detail
        out.append(
            ExtractedItem(
                suggestion_type=category,
                classification=gs.classification,
                title=(gs.title or _title_from(verified))[:220],
                detail=(detail or verified)[:4000],
                quote=verified,
                segment=seg,
                confidence=_confidence(len(signals)),
                reason="; ".join(signals),
                source="gemini",
                linked=linked,
                owner=owner,
                due=due,
                priority=_priority_from(verified),
                requirement_category=(gs.requirement_category if category == "new_requirement" else None),
                confirmation_status=confirmation,
            )
        )
    out.sort(key=lambda it: (it.segment.position, _CATEGORY_ORDER.get(it.suggestion_type, 9)))
    return out


# ─────────────────────────────── service ───────────────────────────────


def _req_refs(brief: BriefRecord) -> list[_ReqRef]:
    return [
        _ReqRef(id=r.id, code=(r.requirement_code or f"BR-{r.position + 1:03d}").upper(), title=r.title)
        for r in brief.requirements
    ]


def _segs_of(tr: MeetingTranscriptRecord) -> list[_Seg]:
    return [
        _Seg(
            id=s.id,
            position=s.position,
            text=s.text,
            speaker=s.speaker,
            has_timestamp=bool(s.has_timestamp) and bool(s.timestamp_label),
            timestamp_label=s.timestamp_label if s.has_timestamp else "",
        )
        for s in sorted(tr.segments, key=lambda x: x.position)
    ]


def _consent_error() -> BriefReadyError:
    return BriefReadyError(
        "Explicit participant consent must be confirmed before uploading or analyzing meeting transcripts or audio.",
        status_code=422,
        code="meeting_consent_required",
    )


def _snapshot(sg: MeetingSuggestionRecord) -> dict[str, Any]:
    return {
        "reviewStatus": sg.review_status,
        "editedDetail": sg.edited_detail,
        "linkedRequirementId": sg.linked_requirement_id,
        "linkedRequirementCode": sg.linked_requirement_code,
        "evidenceId": sg.evidence_id,
        "changeRequestId": sg.change_request_id,
        "proposedScenarioId": sg.proposed_scenario_id,
        "reviewNote": sg.review_note,
        "version": sg.version,
    }


class MeetingCopilotService:
    # ───────────── capabilities ─────────────

    @staticmethod
    def capabilities() -> CopilotCapabilitiesSchema:
        settings = _settings()
        provider = transcription_provider()
        whisper = bool((settings.openai_api_key or "").strip())
        gemini = bool(settings.is_gemini_configured)
        if provider == "whisper":
            msg = "Audio is transcribed with OpenAI Whisper, which returns real segment timestamps (no speaker labels)."
        elif provider == "gemini":
            msg = "Audio is transcribed with Gemini. Gemini returns plain text, so recordings will not have timestamps."
        else:
            msg = (
                "Audio transcription is not configured (OPENAI_API_KEY or GEMINI_API_KEY). "
                "You can still upload or paste a text transcript."
            )
        return CopilotCapabilitiesSchema(
            transcription_available=provider != "none",
            transcription_provider=provider,  # type: ignore[arg-type]
            whisper_configured=whisper,
            gemini_configured=gemini,
            ai_analysis_available=gemini,
            provider_timestamps=provider == "whisper",
            accepted_transcript_extensions=ACCEPTED_TRANSCRIPT_EXTENSIONS,
            accepted_audio_extensions=ACCEPTED_MEETING_AUDIO_EXTENSIONS,
            max_transcript_bytes=MAX_TRANSCRIPT_FILE_BYTES,
            max_docx_bytes=MAX_DOCX_FILE_BYTES,
            max_audio_bytes=MAX_MEETING_AUDIO_BYTES,
            max_audio_seconds=MAX_MEETING_AUDIO_SECONDS,
            languages=LANGUAGES,
            message=msg,
        )

    # ───────────── meetings created for uploads ─────────────

    @staticmethod
    def create_upload_meeting(
        db: Session, *, brief: BriefRecord, freelancer_id: str, payload: CreateUploadMeetingRequest
    ) -> MeetingRecord:
        now = _now_iso()
        start_iso, end_iso = "", ""
        if payload.meeting_date:
            dt = _parse_iso(payload.meeting_date)
            if dt is None:
                raise BriefReadyError("Meeting date must be an ISO date/time.", status_code=422, code="invalid_meeting_date")
            start_iso = dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
            if payload.duration_minutes:
                end_iso = (dt + timedelta(minutes=payload.duration_minutes)).astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
            else:
                end_iso = start_iso
        rec = MeetingRecord(
            id=_uid("mtg"),
            brief_id=brief.id,
            freelancer_id=freelancer_id,
            client_id=brief.client_id,
            title=payload.title.strip(),
            agenda=payload.notes.strip(),
            start_time=start_iso,  # empty when the date of the recorded meeting is unknown (never invented)
            end_time=end_iso,
            duration_minutes=payload.duration_minutes or 0,
            timezone=payload.timezone,
            attendees_json=[a.model_dump() for a in payload.attendees],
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
        db.commit()
        db.refresh(rec)
        return rec

    # ───────────── intake ─────────────

    @staticmethod
    def _new_transcript(
        *, brief: BriefRecord, meeting: MeetingRecord, freelancer_id: str, source_type: str, consent_note: str,
        raw_transcript: str, language: Optional[str], filename: Optional[str], mime: Optional[str],
        size: Optional[int], status: str, transcription_provider_name: str,
    ) -> MeetingTranscriptRecord:
        now = _now_iso()
        return MeetingTranscriptRecord(
            id=_uid("mtr"),
            meeting_id=meeting.id,
            brief_id=brief.id,
            freelancer_id=freelancer_id,
            source_type=source_type,
            consent_obtained=True,
            consent_note=(consent_note or "")[:300],
            raw_transcript=raw_transcript,
            summary="",
            processing_status=status,
            language=language,
            original_filename=(filename or None) and filename[:240],
            file_mime=(mime or None) and mime[:80],
            file_size_bytes=size,
            transcription_provider=transcription_provider_name,
            analysis_provider=None,
            has_timestamps=False,
            has_speakers=False,
            attempt_count=0,
            clarified_question_ids_json=[],
            unresolved_question_ids_json=[],
            new_questions_json=[],
            action_items_json=[],
            created_at=now,
            updated_at=now,
        )

    @staticmethod
    def _store_segments(tr: MeetingTranscriptRecord, parsed: ParseResult) -> None:
        tr.segments = [
            TranscriptSegmentRecord(
                id=_uid("tseg"),
                transcript_id=tr.id,
                meeting_id=tr.meeting_id,
                position=idx,
                timestamp_label=(seg.timestamp_label if seg.has_timestamp else "")[:32],
                has_timestamp=bool(seg.has_timestamp and seg.timestamp_label),
                start_seconds=seg.start_seconds if seg.has_timestamp else None,
                speaker=(seg.speaker or None) and seg.speaker[:120],
                text=seg.text,
            )
            for idx, seg in enumerate(parsed.segments)
        ]
        tr.has_timestamps = parsed.has_timestamps
        tr.has_speakers = parsed.has_speakers

    @staticmethod
    def create_text_transcript(
        db: Session, *, brief: BriefRecord, meeting: MeetingRecord, freelancer_id: str, text: str, consent: bool,
        consent_note: str, language: str, source_type: str, filename: Optional[str] = None,
        mime: Optional[str] = None, size: Optional[int] = None,
    ) -> MeetingTranscriptRecord:
        if not consent:
            raise _consent_error()
        if len(text or "") > MAX_TRANSCRIPT_CHARS:
            raise BriefReadyError("The transcript is too long to analyze in one upload.", status_code=413, code="transcript_too_large")
        if len((text or "").strip()) < MIN_TRANSCRIPT_CHARS:
            raise BriefReadyError("Authorized transcript text is too short or empty.", status_code=422, code="empty_transcript")
        parsed = parse_transcript(text)
        if not parsed.segments:
            raise BriefReadyError("No transcript lines were found.", status_code=422, code="empty_transcript")
        tr = MeetingCopilotService._new_transcript(
            brief=brief, meeting=meeting, freelancer_id=freelancer_id, source_type=source_type,
            consent_note=consent_note, raw_transcript=text, language=language, filename=filename, mime=mime,
            size=size, status="queued", transcription_provider_name="none",
        )
        MeetingCopilotService._store_segments(tr, parsed)
        db.add(tr)
        db.commit()
        db.refresh(tr)
        return tr

    @staticmethod
    def create_audio_transcript(
        db: Session, *, brief: BriefRecord, meeting: MeetingRecord, freelancer_id: str, consent: bool,
        consent_note: str, language: str, filename: Optional[str], mime: str, size: int,
    ) -> MeetingTranscriptRecord:
        if not consent:
            raise _consent_error()
        provider = transcription_provider()
        tr = MeetingCopilotService._new_transcript(
            brief=brief, meeting=meeting, freelancer_id=freelancer_id, source_type="audio_upload",
            consent_note=consent_note, raw_transcript="", language=language, filename=filename, mime=mime,
            size=size, status="queued" if provider != "none" else "failed", transcription_provider_name=provider,
        )
        if provider == "none":
            tr.error_code = "transcription_not_configured"
            tr.error_message = (
                "Audio transcription is not configured on this server (OPENAI_API_KEY for Whisper or GEMINI_API_KEY). "
                "The recording was discarded. Upload or paste a text transcript instead."
            )
        db.add(tr)
        db.commit()
        db.refresh(tr)
        return tr

    # ───────────── processing (runs in a BackgroundTask with its own session) ─────────────

    @staticmethod
    def _set_status(db: Session, tr: MeetingTranscriptRecord, status: str, *, code: Optional[str] = None,
                    message: Optional[str] = None) -> None:
        tr.processing_status = status
        tr.error_code = code
        tr.error_message = message
        tr.updated_at = _now_iso()
        db.commit()

    @staticmethod
    def run_pipeline(
        session_factory: Callable[[], Session],
        transcript_id: str,
        *,
        audio_bytes: Optional[bytes] = None,
        audio_mime: Optional[str] = None,
        mode: str = "auto",
    ) -> None:
        db = session_factory()
        try:
            tr = db.get(MeetingTranscriptRecord, transcript_id)
            if tr is None:
                return
            if audio_bytes is not None:
                ok = MeetingCopilotService._transcribe_step(db, tr, audio_bytes, audio_mime or "audio/webm")
                audio_bytes = None  # discard the recording as soon as transcription has finished
                if not ok:
                    return
            MeetingCopilotService._analyze_step(db, tr, mode)
        except Exception:  # noqa: BLE001 - never leave a job stuck in an active state
            db.rollback()
            tr = db.get(MeetingTranscriptRecord, transcript_id)
            if tr is not None and tr.processing_status in ACTIVE_STATES:
                MeetingCopilotService._set_status(
                    db, tr, "failed", code="processing_failed",
                    message="Processing failed unexpectedly. Retry the analysis.",
                )
        finally:
            audio_bytes = None
            db.close()

    @staticmethod
    def _transcribe_step(db: Session, tr: MeetingTranscriptRecord, audio: bytes, mime: str) -> bool:
        tr.attempt_count = (tr.attempt_count or 0) + 1
        MeetingCopilotService._set_status(db, tr, "transcribing")
        provider = tr.transcription_provider or transcription_provider()
        try:
            result = transcribe_audio(audio, mime, tr.language, provider)
        except TranscriptionError as exc:
            MeetingCopilotService._set_status(db, tr, "failed", code=exc.code, message=exc.message)
            return False
        if len(result.raw_text) > MAX_TRANSCRIPT_CHARS or not result.parsed.segments:
            MeetingCopilotService._set_status(
                db, tr, "failed", code="transcription_empty", message="No usable speech was transcribed."
            )
            return False
        tr.raw_transcript = result.raw_text
        tr.transcription_provider = provider
        MeetingCopilotService._store_segments(tr, result.parsed)  # replaces any previous segments (delete-orphan)
        MeetingCopilotService._set_status(db, tr, "transcribed")
        return True

    @staticmethod
    def _analyze_step(db: Session, tr: MeetingTranscriptRecord, mode: str) -> None:
        MeetingCopilotService._set_status(db, tr, "analyzing")
        brief = db.get(BriefRecord, tr.brief_id)
        meeting = db.get(MeetingRecord, tr.meeting_id)
        if brief is None or meeting is None:
            MeetingCopilotService._set_status(db, tr, "failed", code="processing_failed", message="Meeting no longer exists.")
            return
        MeetingCopilotService._extract_into(db, tr=tr, brief=brief, meeting=meeting, mode=mode)
        MeetingCopilotService._set_status(db, tr, "ready_for_review")

    @staticmethod
    def _extract_into(db: Session, *, tr: MeetingTranscriptRecord, brief: BriefRecord, meeting: MeetingRecord,
                      mode: str, incremental: bool = False) -> None:
        """Extract review items from the transcript.

        ``incremental`` is used while a live session is still running: every existing item is kept (so item IDs a
        reviewer is looking at stay valid) and only newly detected items are added. The AI pass is skipped until the
        session is finished, when a full analysis replaces untouched items as usual.
        """
        segs = _segs_of(tr)
        reqs = _req_refs(brief)
        items = extract_items(segs, reqs)
        analysis_provider = "rules"
        summary = ""
        clarified: list[str] = []
        questions = list(brief.questions)

        settings = _settings()
        if not incremental and mode in {"auto", "gemini"} and settings.is_gemini_configured:
            try:
                req_ctx = "\n".join(f"- {r.code}: {r.title}" for r in reqs)
                q_ctx = "\n".join(f"- {q.id}: {q.question} (status={q.status})" for q in questions)
                g_out = GeminiService(settings=settings).analyze_meeting_transcript(
                    project_name=brief.name,
                    transcript_text="\n".join(
                        (f"[{s.timestamp_label}] " if s.timestamp_label else "") + (f"{s.speaker}: " if s.speaker else "") + s.text
                        for s in segs
                    ),
                    requirements_context=req_ctx,
                    open_questions_context=q_ctx,
                )
                items = merge_gemini_items(items, list(g_out.suggestions), segs, reqs)
                clarified = [qid for qid in g_out.clarified_question_ids if any(q.id == qid for q in questions)]
                summary = (g_out.summary or "").strip()[:4000]
                analysis_provider = "gemini"
            except (GeminiUnavailableError, GeminiAPIError):
                analysis_provider = "rules"

        # Re-analysis keeps anything a human already touched; untouched pending items are replaced.
        if incremental:
            kept = list(tr.suggestions)
        else:
            kept = [s for s in tr.suggestions if s.review_status != "pending" or (s.version or 1) > 1]
        for sg in list(tr.suggestions):
            if sg not in kept:
                tr.suggestions.remove(sg)  # delete-orphan cascade removes untouched pending items
        db.flush()
        kept_keys = {(category_for(s.suggestion_type), s.segment_id, _norm(s.transcript_quote)) for s in kept}

        new_records: list[MeetingSuggestionRecord] = []
        for it in items:
            if (it.suggestion_type, it.segment.id, _norm(it.quote)) in kept_keys:
                continue
            new_records.append(
                MeetingSuggestionRecord(
                    id=_uid("msug"),
                    transcript_id=tr.id,
                    meeting_id=meeting.id,
                    brief_id=brief.id,
                    suggestion_type=it.suggestion_type,
                    classification=it.classification,
                    title=it.title[:240],
                    detail=it.detail,
                    timestamp_label=it.segment.timestamp_label if it.segment.has_timestamp else "",
                    has_timestamp=it.segment.has_timestamp,
                    speaker=it.segment.speaker,
                    transcript_quote=it.quote,
                    segment_id=it.segment.id,
                    confidence=it.confidence,
                    extraction_reason=it.reason[:2000],
                    extraction_source=it.source,
                    item_owner=it.owner,
                    due_date_text=it.due,
                    priority=it.priority,
                    requirement_category=it.requirement_category,
                    confirmation_status=it.confirmation_status,
                    linked_requirement_id=it.linked.id if it.linked else None,
                    linked_requirement_code=it.linked.code if it.linked else None,
                    review_status="pending",
                    version=1,
                )
            )
        for rec in new_records:
            tr.suggestions.append(rec)

        all_items = kept + new_records
        counts = {c: 0 for c in CATEGORIES}
        for s in all_items:
            counts[category_for(s.suggestion_type)] += 1
        if not summary:
            summary = (
                f"Analyzed {len(segs)} transcript segment(s): {counts['new_requirement']} new requirement(s), "
                f"{counts['decision']} decision(s), {counts['open_question']} unanswered question(s), "
                f"{counts['scope_change']} potential scope change(s), {counts['action_item']} action item(s), "
                f"{counts['risk']} risk(s), {counts['dependency']} dependenc{'y' if counts['dependency'] == 1 else 'ies'}."
            )
        tr.summary = summary
        tr.analysis_provider = analysis_provider
        tr.clarified_question_ids_json = clarified
        tr.unresolved_question_ids_json = [q.id for q in questions if q.status != "answered" and q.id not in clarified]
        tr.new_questions_json = [s.detail for s in all_items if category_for(s.suggestion_type) == "open_question"][:10]
        tr.action_items_json = [s.detail for s in all_items if category_for(s.suggestion_type) == "action_item"][:10]
        tr.updated_at = _now_iso()
        db.flush()

    # ───────────── retry / re-analysis ─────────────

    @staticmethod
    def mark_stale(db: Session, tr: MeetingTranscriptRecord) -> None:
        if tr.processing_status not in ACTIVE_STATES:
            return
        updated = _parse_iso(tr.updated_at or tr.created_at)
        if updated and datetime.now(timezone.utc) - updated > STALE_PROCESSING_AFTER:
            MeetingCopilotService._set_status(
                db, tr, "failed", code="processing_interrupted",
                message="Processing was interrupted (for example by a server restart). Retry to continue.",
            )

    @staticmethod
    def prepare_retry(db: Session, tr: MeetingTranscriptRecord, *, has_file: bool) -> str:
        """Validate a retry and return 'audio' (needs re-uploaded audio) or 'analysis'."""
        MeetingCopilotService.mark_stale(db, tr)
        if tr.processing_status != "failed":
            raise ConflictError("Only failed transcripts can be retried.", code="meeting_retry_not_allowed")
        needs_audio = tr.source_type in AUDIO_SOURCE_TYPES and not (tr.raw_transcript or "").strip()
        if needs_audio:
            if not has_file:
                raise BriefReadyError(
                    "Recordings are never stored, so attach the same audio file again to retry transcription.",
                    status_code=422,
                    code="meeting_retry_requires_file",
                )
            provider = transcription_provider()
            if provider == "none":
                tr.attempt_count = (tr.attempt_count or 0) + 1
                MeetingCopilotService._set_status(
                    db, tr, "failed", code="transcription_not_configured",
                    message="Audio transcription is not configured on this server (OPENAI_API_KEY or GEMINI_API_KEY).",
                )
                return "none"
            tr.transcription_provider = provider
            MeetingCopilotService._set_status(db, tr, "queued")
            return "audio"
        if not tr.segments:
            # e.g. a live session that captured no speech: re-running the analysis would only report an empty review.
            raise ConflictError("There is no transcript text to analyze yet.", code="meeting_nothing_to_analyze")
        tr.attempt_count = (tr.attempt_count or 0) + 1
        MeetingCopilotService._set_status(db, tr, "queued")
        return "analysis"

    @staticmethod
    def prepare_reanalysis(db: Session, tr: MeetingTranscriptRecord) -> None:
        MeetingCopilotService.mark_stale(db, tr)
        if tr.processing_status == "live":
            raise ConflictError(
                "Finish the live session first; the full analysis runs automatically when it ends.",
                code="meeting_live_session_active",
            )
        if tr.processing_status in ACTIVE_STATES:
            raise ConflictError("This transcript is still being processed.", code="meeting_processing_in_progress")
        if not tr.segments:
            raise ConflictError("There is no transcript text to analyze yet.", code="meeting_nothing_to_analyze")
        MeetingCopilotService._set_status(db, tr, "queued")

    # ───────────── live capture ─────────────

    @staticmethod
    def active_live_session(db: Session, meeting_id: str) -> Optional[MeetingTranscriptRecord]:
        return db.scalars(
            select(MeetingTranscriptRecord).where(
                MeetingTranscriptRecord.meeting_id == meeting_id,
                MeetingTranscriptRecord.processing_status == "live",
            )
        ).first()

    @staticmethod
    def live_state(db: Session, meeting: MeetingRecord) -> LiveSessionStateSchema:
        """The meeting's open live session (if any) plus the server clock, so a reloaded page can resume it with
        truthful elapsed-time offsets (measured from the session start on the server, pauses included)."""
        now = datetime.now(timezone.utc)
        tr = MeetingCopilotService.active_live_session(db, meeting.id)
        if tr is None:
            return LiveSessionStateSchema(server_time=now.isoformat().replace("+00:00", "Z"))
        started = _parse_iso(tr.created_at)
        seqs = [
            int(m.group(1)) for m in (re.search(r"_(\d+)$", s.id) for s in tr.segments) if m is not None
        ]
        starts = [s.start_seconds for s in tr.segments if s.start_seconds is not None]
        return LiveSessionStateSchema(
            session=MeetingCopilotService.detail_schema(db, tr),
            server_time=now.isoformat().replace("+00:00", "Z"),
            elapsed_seconds=round(max(0.0, (now - started).total_seconds()), 1) if started else None,
            next_seq=max(seqs, default=-1) + 1,
            last_start_seconds=max(starts) if starts else None,
        )

    @staticmethod
    def start_live_session(
        db: Session, *, brief: BriefRecord, meeting: MeetingRecord, freelancer_id: str, consent: bool,
        consent_note: str, language: str, transcription_source: str,
    ) -> MeetingTranscriptRecord:
        if not consent:
            raise _consent_error()
        if MeetingCopilotService.active_live_session(db, meeting.id) is not None:
            raise ConflictError(
                "A live session is already running for this meeting. Finish it before starting another.",
                code="meeting_live_session_active",
            )
        tr = MeetingCopilotService._new_transcript(
            brief=brief, meeting=meeting, freelancer_id=freelancer_id, source_type=LIVE_SOURCE_TYPE,
            consent_note=consent_note, raw_transcript="", language=language, filename=None, mime=None, size=None,
            status="live", transcription_provider_name=transcription_source,
        )
        tr.has_timestamps = True
        db.add(tr)
        db.commit()
        db.refresh(tr)
        return tr

    @staticmethod
    def append_live_segments(
        db: Session, *, tr: MeetingTranscriptRecord, brief: BriefRecord, meeting: MeetingRecord,
        segments: list[LiveSegmentIn],
    ) -> int:
        """Append live phrases (idempotent per client ``seq``) and extract new items from them immediately."""
        if tr.source_type != LIVE_SOURCE_TYPE or tr.processing_status != "live":
            raise ConflictError("This live session has already finished.", code="meeting_live_session_closed")
        existing_ids = {s.id for s in tr.segments}
        position = len(tr.segments)
        # Timestamps are the client's measured wall-clock offsets (pauses show up as gaps). They are stored as sent,
        # but a phrase may not start clearly before the phrase already stored before it: that would reorder the
        # meeting, so the whole request is rejected and nothing is stored.
        last_start = max((s.start_seconds or 0.0 for s in tr.segments if s.start_seconds is not None), default=0.0)
        for seg in sorted(segments, key=lambda x: x.seq):
            if f"tseg_{tr.id}_{seg.seq}"[:80] in existing_ids or not " ".join((seg.text or "").split()):
                continue
            if float(seg.start_seconds) + LIVE_TIMESTAMP_TOLERANCE_SECONDS < last_start:
                raise BriefReadyError(
                    "A captured phrase is timestamped before an earlier phrase of this live session.",
                    status_code=422,
                    code="live_segment_out_of_order",
                )
            last_start = max(last_start, float(seg.start_seconds))
        total_chars = len(tr.raw_transcript or "")
        added_lines: list[str] = []
        for seg in sorted(segments, key=lambda x: x.seq):
            text = " ".join((seg.text or "").split())
            if not text:
                continue
            seg_id = f"tseg_{tr.id}_{seg.seq}"[:80]
            if seg_id in existing_ids:
                continue  # already stored by an earlier (retried) request
            label = seconds_to_label(seg.start_seconds)
            speaker = (seg.speaker or "").strip()[:120] or None
            line = f"[{label}] " + (f"{speaker}: " if speaker else "") + text
            if total_chars + len(line) + 1 > MAX_TRANSCRIPT_CHARS:
                raise BriefReadyError(
                    "This live session reached the maximum transcript length. Finish the session to analyze it.",
                    status_code=413,
                    code="transcript_too_large",
                )
            tr.segments.append(
                TranscriptSegmentRecord(
                    id=seg_id,
                    transcript_id=tr.id,
                    meeting_id=tr.meeting_id,
                    position=position,
                    timestamp_label=label,
                    has_timestamp=True,
                    start_seconds=float(seg.start_seconds),
                    speaker=speaker,
                    text=text,
                )
            )
            existing_ids.add(seg_id)
            position += 1
            total_chars += len(line) + 1
            added_lines.append(line)
        if added_lines:
            tr.raw_transcript = (f"{tr.raw_transcript}\n" if tr.raw_transcript else "") + "\n".join(added_lines)
            tr.has_speakers = any(s.speaker for s in tr.segments)
            db.flush()
            MeetingCopilotService._extract_into(db, tr=tr, brief=brief, meeting=meeting, mode="demo", incremental=True)
        tr.updated_at = _now_iso()
        db.commit()
        db.refresh(tr)
        return len(added_lines)

    @staticmethod
    def finish_live_session(db: Session, tr: MeetingTranscriptRecord) -> bool:
        """Close a live session. Returns True when a full analysis should be queued."""
        if tr.source_type != LIVE_SOURCE_TYPE or tr.processing_status != "live":
            raise ConflictError("This live session has already finished.", code="meeting_live_session_closed")
        if not tr.segments:
            MeetingCopilotService._set_status(
                db, tr, "failed", code="live_session_empty", message="No speech was captured during the live session."
            )
            return False
        tr.attempt_count = (tr.attempt_count or 0) + 1
        MeetingCopilotService._set_status(db, tr, "queued")
        return True

    # ───────────── read models ─────────────

    @staticmethod
    def status_schema(tr: MeetingTranscriptRecord) -> TranscriptStatusSchema:
        return TranscriptStatusSchema(**MeetingCopilotService._status_fields(tr))

    @staticmethod
    def _status_fields(tr: MeetingTranscriptRecord) -> dict[str, Any]:
        failed = tr.processing_status == "failed"
        return {
            "id": tr.id,
            "meeting_id": tr.meeting_id,
            "brief_id": tr.brief_id,
            "processing_status": tr.processing_status or "ready_for_review",
            "source_type": tr.source_type,
            "language": tr.language,
            "original_filename": tr.original_filename,
            "file_mime": tr.file_mime,
            "file_size_bytes": tr.file_size_bytes,
            "transcription_provider": tr.transcription_provider,
            "analysis_provider": tr.analysis_provider,
            "has_timestamps": bool(tr.has_timestamps) and any(s.has_timestamp for s in tr.segments),
            "has_speakers": bool(tr.has_speakers),
            "error_code": tr.error_code,
            "error_message": tr.error_message,
            "attempt_count": tr.attempt_count or 0,
            # An empty live session has nothing to re-analyze: start a new live session instead.
            "can_retry": failed and not (tr.source_type == LIVE_SOURCE_TYPE and not tr.segments),
            "retry_requires_file": failed and tr.source_type in AUDIO_SOURCE_TYPES and not (tr.raw_transcript or "").strip(),
            "segment_count": len(tr.segments),
            "item_count": len(tr.suggestions),
            "created_at": tr.created_at,
            "updated_at": tr.updated_at,
        }

    @staticmethod
    def _events_by_item(db: Session, ids: list[str]) -> dict[str, list[MeetingItemEventRecord]]:
        out: dict[str, list[MeetingItemEventRecord]] = {}
        if not ids:
            return out
        rows = db.scalars(
            select(MeetingItemEventRecord)
            .where(MeetingItemEventRecord.suggestion_id.in_(ids))
            .order_by(MeetingItemEventRecord.created_at, MeetingItemEventRecord.version)
        ).all()
        for r in rows:
            out.setdefault(r.suggestion_id, []).append(r)
        return out

    @staticmethod
    def _cr_map(db: Session, ids: list[str]) -> dict[str, ChangeRequestRecord]:
        ids = [i for i in ids if i]
        if not ids:
            return {}
        return {c.id: c for c in db.scalars(select(ChangeRequestRecord).where(ChangeRequestRecord.id.in_(ids))).all()}

    @staticmethod
    def item_schema(
        sg: MeetingSuggestionRecord,
        *,
        positions: dict[str, int],
        events: list[MeetingItemEventRecord],
        cr: Optional[ChangeRequestRecord],
        segment_id: Optional[str] = None,
    ) -> MeetingItemSchema:
        category = category_for(sg.suggestion_type)
        question_event = next(
            (e.after_json for e in reversed(events) if isinstance(e.after_json, dict) and e.after_json.get("questionId")),
            None,
        )
        question_id = question_event.get("questionId") if question_event else None
        question_text = question_event.get("questionText") if question_event else None
        has_ts = bool(sg.has_timestamp) and bool(sg.timestamp_label)
        return MeetingItemSchema(
            id=sg.id,
            transcript_id=sg.transcript_id,
            meeting_id=sg.meeting_id,
            brief_id=sg.brief_id,
            category=category,  # type: ignore[arg-type]
            suggestion_type=sg.suggestion_type,
            legacy_type=sg.suggestion_type not in _CATEGORY_ORDER,
            classification=sg.classification,
            title=sg.title,
            detail=sg.detail,
            edited_detail=sg.edited_detail,
            current_text=(sg.edited_detail or sg.detail),
            timestamp_label=sg.timestamp_label if has_ts else "",
            has_timestamp=has_ts,
            speaker=sg.speaker,
            transcript_quote=sg.transcript_quote,
            segment_id=segment_id or sg.segment_id,
            segment_position=positions.get(segment_id or sg.segment_id or ""),
            confidence=sg.confidence,
            extraction_reason=sg.extraction_reason,
            extraction_source=sg.extraction_source or ("rules" if sg.suggestion_type in LEGACY_TYPE_TO_CATEGORY else None),
            item_owner=sg.item_owner,
            due_date_text=sg.due_date_text,
            priority=sg.priority,
            requirement_category=sg.requirement_category,
            confirmation_status=sg.confirmation_status,
            action_status=("dismissed" if sg.review_status == "rejected" else "open") if category == "action_item" else None,
            linked_requirement_id=sg.linked_requirement_id,
            linked_requirement_code=sg.linked_requirement_code,
            review_status=sg.review_status,
            review_note=sg.review_note,
            reviewed_by=sg.reviewed_by,
            reviewed_at=sg.reviewed_at,
            evidence_id=sg.evidence_id,
            change_request_id=sg.change_request_id,
            change_request_classification=cr.classification if cr else None,
            change_request_status=cr.status if cr else None,
            proposed_scenario_id=sg.proposed_scenario_id,
            clarification_question_id=question_id,
            clarification_question=question_text if isinstance(question_text, str) else None,
            is_conflict=category == "open_question" and (
                sg.suggestion_type == "contradiction"
                or (sg.extraction_reason or "").startswith(CONFLICT_REASON_PREFIX)
            ),
            version=sg.version or 1,
        )

    @staticmethod
    def _segment_links(tr: MeetingTranscriptRecord) -> dict[str, Optional[str]]:
        """segment_id per item; older items without one are matched to the segment containing their quote."""
        segs: Optional[list[_Seg]] = None
        links: dict[str, Optional[str]] = {}
        for sg in tr.suggestions:
            if sg.segment_id or not sg.transcript_quote:
                links[sg.id] = sg.segment_id
                continue
            segs = segs if segs is not None else _segs_of(tr)
            seg, _ = _find_segment_for_quote(segs, sg.transcript_quote)
            links[sg.id] = seg.id if seg is not None else None
        return links

    @staticmethod
    def detail_schema(db: Session, tr: MeetingTranscriptRecord) -> TranscriptDetailSchema:
        positions = {s.id: s.position for s in tr.segments}
        links = MeetingCopilotService._segment_links(tr)
        sugs = sorted(
            tr.suggestions,
            key=lambda s: (positions.get(links.get(s.id) or "", 10**6), _CATEGORY_ORDER.get(category_for(s.suggestion_type), 9)),
        )
        events = MeetingCopilotService._events_by_item(db, [s.id for s in sugs])
        crs = MeetingCopilotService._cr_map(db, [s.change_request_id for s in sugs if s.change_request_id])
        items = [
            MeetingCopilotService.item_schema(
                s, positions=positions, events=events.get(s.id, []), cr=crs.get(s.change_request_id or ""),
                segment_id=links.get(s.id),
            )
            for s in sugs
        ]
        counts = CategoryCountsSchema()
        for it in items:
            setattr(counts, it.category, getattr(counts, it.category) + 1)
        return TranscriptDetailSchema(
            **MeetingCopilotService._status_fields(tr),
            consent_obtained=bool(tr.consent_obtained),
            consent_note=tr.consent_note,
            raw_transcript=tr.raw_transcript,
            summary=tr.summary,
            segments=[
                TranscriptSegmentOutSchema(
                    id=s.id,
                    position=s.position,
                    timestamp_label=s.timestamp_label if s.has_timestamp else "",
                    has_timestamp=bool(s.has_timestamp) and bool(s.timestamp_label),
                    start_seconds=s.start_seconds if s.has_timestamp else None,
                    speaker=s.speaker,
                    text=s.text,
                )
                for s in sorted(tr.segments, key=lambda x: x.position)
            ],
            items=items,
            counts=counts,
            pending_review_count=sum(1 for it in items if it.review_status == "pending"),
            unresolved_question_ids=list(tr.unresolved_question_ids_json or []),
            clarified_question_ids=list(tr.clarified_question_ids_json or []),
        )

    @staticmethod
    def list_for_meeting(db: Session, meeting_id: str) -> list[MeetingTranscriptRecord]:
        rows = list(
            db.scalars(
                select(MeetingTranscriptRecord)
                .where(MeetingTranscriptRecord.meeting_id == meeting_id)
                .order_by(MeetingTranscriptRecord.created_at.desc())
            ).all()
        )
        for tr in rows:
            MeetingCopilotService.mark_stale(db, tr)
        return rows

    # ───────────── review workflow ─────────────

    @staticmethod
    def item_events(db: Session, suggestion_id: str) -> list[MeetingItemEventSchema]:
        rows = MeetingCopilotService._events_by_item(db, [suggestion_id]).get(suggestion_id, [])
        return [
            MeetingItemEventSchema(
                id=r.id, suggestion_id=r.suggestion_id, action=r.action, actor=r.actor, from_status=r.from_status,
                to_status=r.to_status, before=r.before_json or {}, after=r.after_json or {}, note=r.note,
                version=r.version, created_at=r.created_at,
            )
            for r in rows
        ]

    @staticmethod
    def _requirement_in_brief(db: Session, brief: BriefRecord, requirement_id: Optional[str]) -> RequirementRecord:
        req = db.get(RequirementRecord, requirement_id) if requirement_id else None
        if req is None or req.brief_id != brief.id:
            raise EntityNotFoundError("Requirement", requirement_id or "")
        return req

    @staticmethod
    def apply_action(
        db: Session,
        *,
        brief: BriefRecord,
        suggestion: MeetingSuggestionRecord,
        payload: MeetingItemActionRequest,
        actor_name: str,
        legacy_status: Optional[str] = None,
    ) -> MeetingItemSchema:
        sg = suggestion
        if payload.expected_version is not None and payload.expected_version != (sg.version or 1):
            raise ConflictError(
                "This item was changed by another action. Reload and try again.", code="meeting_item_version_conflict"
            )
        action = payload.action
        category = category_for(sg.suggestion_type)
        if sg.review_status == "rejected" and action not in {"reopen", "edit"}:
            raise ConflictError("Reopen this rejected item before acting on it.", code="meeting_item_rejected")

        tr = db.get(MeetingTranscriptRecord, sg.transcript_id)
        meeting = db.get(MeetingRecord, sg.meeting_id)
        now = _now_iso()
        before = _snapshot(sg)
        from_status = sg.review_status
        note = (payload.note or "").strip() or None
        extra_after: dict[str, Any] = {}
        current_text = (sg.edited_detail or sg.detail).strip()
        ts_text = sg.timestamp_label if (sg.has_timestamp and sg.timestamp_label) else "timestamp unavailable"
        meeting_title = meeting.title if meeting else sg.meeting_id

        if action == "edit":
            text = (payload.edited_text or "").strip()
            if not text:
                raise BriefReadyError("Edited text cannot be empty.", status_code=422, code="meeting_item_edit_empty")
            if text != current_text:
                sg.edited_detail = text  # the original extraction in `detail` is never overwritten
        elif action == "accept":
            if not sg.evidence_id:
                linked = db.get(RequirementRecord, sg.linked_requirement_id) if sg.linked_requirement_id else None
                if linked is not None and linked.brief_id != brief.id:
                    linked = None
                ev = EvidenceRecord(
                    id=_uid("ev"),
                    brief_id=brief.id,
                    requirement_id=linked.id if linked else sg.id,
                    requirement_title=(linked.title if linked else sg.title)[:300],
                    quote=sg.transcript_quote or current_text,
                    start_index=None,
                    end_index=None,
                    # Proposed, not approved: the ledger shows it as needing review until a human verifies it.
                    verification_status="partial",
                    evidence_source="meeting",
                    note=(
                        f"Proposed from meeting “{meeting_title}” ({sg.meeting_id}) at {ts_text}"
                        f"{' · ' + sg.speaker if sg.speaker else ' · speaker not identified'}"
                        f" · {category.replace('_', ' ')} · needs review"
                    )[:2000],
                )
                db.add(ev)
                sg.evidence_id = ev.id
                extra_after["evidenceId"] = ev.id
            sg.review_status = legacy_status or "accepted"
        elif action == "reject":
            sg.review_status = "rejected"
            sg.review_note = note
        elif action == "request_clarification":
            prior = next(
                (
                    e.after_json.get("questionId")
                    for e in MeetingCopilotService._events_by_item(db, [sg.id]).get(sg.id, [])
                    if isinstance(e.after_json, dict) and e.after_json.get("questionId")
                ),
                None,
            )
            prior_q = db.get(QuestionRecord, prior) if prior else None
            if prior_q is not None and prior_q.brief_id == brief.id:
                # One clarification question per item: asking again keeps the drafted question.
                extra_after["questionId"] = prior_q.id
                extra_after["questionText"] = prior_q.question
            else:
                question_text = (payload.edited_text or "").strip() or (
                    current_text if category == "open_question" else f"Could you clarify this point from our meeting: {current_text}"
                )
                linked = db.get(RequirementRecord, sg.linked_requirement_id) if sg.linked_requirement_id else None
                q = QuestionRecord(
                    id=_uid("q"),
                    brief_id=brief.id,
                    question=question_text[:2000],
                    why_it_matters=(
                        f"Raised in meeting “{meeting_title}” at {ts_text}: “{(sg.transcript_quote or '')[:400]}”"
                    ),
                    affected_requirement=(linked.title if linked and linked.brief_id == brief.id else "Meeting follow-up")[:300],
                    priority="medium",
                    suggested_choices_json=[],
                    status="pending",  # drafted for the client; the freelancer decides when to send it
                    source_mode="manual",
                )
                db.add(q)
                extra_after["questionId"] = q.id
                extra_after["questionText"] = q.question
            sg.review_status = "needs_clarification"
            sg.review_note = note or sg.review_note
        elif action == "link_requirement":
            req = MeetingCopilotService._requirement_in_brief(db, brief, payload.requirement_id)
            if req.category != "confirmed":
                raise BriefReadyError(
                    "Meeting items can only be linked to confirmed requirements.",
                    status_code=422,
                    code="meeting_link_requirement_not_confirmed",
                )
            sg.linked_requirement_id = req.id
            sg.linked_requirement_code = (req.requirement_code or f"BR-{req.position + 1:03d}").upper()
            if sg.evidence_id:  # keep our own proposed ledger entry grouped under the linked requirement
                ev = db.get(EvidenceRecord, sg.evidence_id)
                if ev is not None and ev.evidence_source == "meeting" and ev.brief_id == brief.id:
                    ev.requirement_id = req.id
                    ev.requirement_title = req.title[:300]
        elif action == "unlink_requirement":
            sg.linked_requirement_id = None
            sg.linked_requirement_code = None
            if sg.evidence_id:
                ev = db.get(EvidenceRecord, sg.evidence_id)
                if ev is not None and ev.evidence_source == "meeting" and ev.brief_id == brief.id:
                    ev.requirement_id = sg.id
                    ev.requirement_title = sg.title[:300]
        elif action == "create_proposed_requirement":
            if category not in PROPOSAL_ELIGIBLE:
                raise BriefReadyError(
                    "Only requirements, decisions and scope changes can become proposed requirements.",
                    status_code=422, code="meeting_item_not_eligible",
                )
            existing = db.get(ScenarioRecord, sg.proposed_scenario_id) if sg.proposed_scenario_id else None
            if existing is None:
                overview = ""
                if isinstance(brief.final_brief_json, dict):
                    overview = str(brief.final_brief_json.get("projectOverview") or "")
                scn = ScenarioRecord(
                    id=_uid("scn"),
                    brief_id=brief.id,
                    title=f"Meeting proposal: {sg.title}"[:300],
                    original_summary=overview or "Current agreed scope (see Final Brief).",
                    proposed_change=current_text,
                    created_at=now,
                    status="proposed",
                    added_requirements_json=[current_text] if category != "decision" else [],
                    removed_requirements_json=[],
                    modified_requirements_json=[sg.linked_requirement_code] if sg.linked_requirement_code else [],
                    affected_components_json=[],
                    dependencies_json=[],
                    new_decisions_required_json=["Freelancer and client must approve before this enters the agreement."],
                    possible_risks_json=[],
                    questions_for_client_json=[],
                    consequence_summary=(
                        f"Proposed from meeting “{meeting_title}” at {ts_text}. "
                        "Impact has not been estimated; compare it in Scope Time Machine before any agreement change."
                    ),
                    estimated_debt_delta=0,  # not estimated (no invented numbers)
                )
                db.add(scn)
                sg.proposed_scenario_id = scn.id
                extra_after["scenarioId"] = scn.id
            sg.review_status = "accepted" if sg.review_status in {"pending", "reviewed"} else sg.review_status
        elif action == "send_to_scope":
            if category not in SCOPE_ELIGIBLE:
                raise BriefReadyError(
                    "Only requirements, decisions and scope changes can be sent to Scope Creep Radar.",
                    status_code=422, code="meeting_item_not_eligible",
                )
            cr = MeetingCopilotService._send_to_scope(db, brief=brief, sg=sg, text=current_text)
            sg.change_request_id = cr.id
            sg.review_status = "sent_to_scope"
            extra_after["changeRequestId"] = cr.id
        elif action == "mark_reviewed":
            sg.review_status = "reviewed"
            sg.review_note = note or sg.review_note
        elif action == "reopen":
            sg.review_status = "pending"
        else:  # pragma: no cover - guarded by the request schema
            raise BriefReadyError("Unsupported action.", status_code=422, code="meeting_item_bad_action")

        sg.version = (sg.version or 1) + 1
        if action != "edit":
            sg.reviewed_at = now
            sg.reviewed_by = actor_name[:200] if actor_name else None
        after = {**_snapshot(sg), **extra_after}
        db.add(
            MeetingItemEventRecord(
                id=_uid("mie"),
                suggestion_id=sg.id,
                brief_id=brief.id,
                action=action if not legacy_status else f"legacy_{action}",
                actor=(actor_name or None) and actor_name[:200],
                from_status=from_status,
                to_status=sg.review_status,
                before_json=before,
                after_json=after,
                note=note,
                version=sg.version,
                created_at=now,
            )
        )
        if tr is not None:
            tr.updated_at = now
        db.commit()
        db.refresh(sg)
        events = MeetingCopilotService._events_by_item(db, [sg.id]).get(sg.id, [])
        positions = {s.id: s.position for s in tr.segments} if tr is not None else {}
        crs = MeetingCopilotService._cr_map(db, [sg.change_request_id] if sg.change_request_id else [])
        return MeetingCopilotService.item_schema(
            sg, positions=positions, events=events, cr=crs.get(sg.change_request_id or "")
        )

    @staticmethod
    def _send_to_scope(db: Session, *, brief: BriefRecord, sg: MeetingSuggestionRecord, text: str) -> ChangeRequestRecord:
        if sg.change_request_id:
            existing = db.get(ChangeRequestRecord, sg.change_request_id)
            if existing is not None:
                return existing
        from .scope_creep_service import ScopeCreepService  # local import: avoid import cycles at module load

        dedupe_key = f"meeting:{sg.id}"
        kwargs: dict[str, Any] = dict(
            brief=brief,
            title=f"Meeting: {sg.title}"[:240],
            text=text or sg.transcript_quote,
            source="meeting",
            source_ref=sg.id,
            dedupe_key=dedupe_key,
        )
        params = inspect.signature(ScopeCreepService.analyze_work_item).parameters
        if "source_meeting_item_id" in params:
            kwargs["source_meeting_item_id"] = sg.id
        if "evidence_excerpt" in params:
            kwargs["evidence_excerpt"] = sg.transcript_quote
        rec = ScopeCreepService.analyze_work_item(db, **kwargs)
        if rec is None:  # duplicate: the radar already holds this item
            rec = db.scalars(
                select(ChangeRequestRecord).where(
                    ChangeRequestRecord.brief_id == brief.id, ChangeRequestRecord.dedupe_key == dedupe_key
                )
            ).first()
        if rec is None:
            raise BriefReadyError("Scope Creep Radar could not record this item.", status_code=502, code="scope_radar_failed")
        db.flush()
        return rec

    # ───────────── legacy API (round 1/2 contract, kept working) ─────────────

    @staticmethod
    def to_schema(rec: MeetingTranscriptRecord) -> MeetingTranscriptSchema:
        positions = {s.id: s.position for s in rec.segments}
        sugs = sorted(
            rec.suggestions,
            key=lambda s: (positions.get(s.segment_id or "", 10**6), _CATEGORY_ORDER.get(category_for(s.suggestion_type), 9)),
        )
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
                    timestamp_label=s.timestamp_label if s.has_timestamp else "",
                    has_timestamp=bool(s.has_timestamp) and bool(s.timestamp_label),
                    speaker=s.speaker,
                    text=s.text,
                )
                for s in sorted(rec.segments, key=lambda x: x.position)
            ],
            suggestions=[MeetingCopilotService._suggestion_schema(sg) for sg in sugs],
            created_at=rec.created_at,
        )

    @staticmethod
    def _suggestion_schema(sg: MeetingSuggestionRecord) -> MeetingSuggestionSchema:
        has_ts = bool(sg.has_timestamp) and bool(sg.timestamp_label)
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
            timestamp_label=sg.timestamp_label if has_ts else "",
            has_timestamp=has_ts,
            speaker=sg.speaker,
            transcript_quote=sg.transcript_quote,
            linked_requirement_id=sg.linked_requirement_id,
            linked_requirement_code=sg.linked_requirement_code,
            review_status=sg.review_status,  # type: ignore[arg-type]
            edited_detail=sg.edited_detail,
            reviewed_at=sg.reviewed_at,
            segment_id=sg.segment_id,
            confidence=sg.confidence,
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
        """Legacy synchronous JSON endpoint (pasted text or base64 audio). Same rules as the new pipeline."""
        if not payload.consent_obtained:
            raise _consent_error()
        text = (payload.transcript_text or "").strip()
        if text:
            tr = MeetingCopilotService.create_text_transcript(
                db, brief=brief, meeting=meeting, freelancer_id=freelancer_id, text=payload.transcript_text or "",
                consent=True, consent_note=payload.consent_note, language="en", source_type=payload.source_type,
            )
        elif payload.audio_base64:
            import base64
            import binascii

            try:
                raw = base64.b64decode(payload.audio_base64, validate=True)
            except (binascii.Error, ValueError) as exc:
                raise BriefReadyError("Invalid audio base64 encoding.", status_code=422, code="invalid_audio") from exc
            audio, mime, _ = validate_meeting_audio(raw, mime_type=payload.mime_type, filename=None, client_duration=None)
            del raw
            provider = transcription_provider()
            if provider == "none":
                raise BriefReadyError(
                    "Audio transcription requires OPENAI_API_KEY (Whisper) or GEMINI_API_KEY in backend/.env. "
                    "Alternatively, paste or upload an authorized text transcript.",
                    status_code=503,
                    code="transcription_not_configured",
                )
            try:
                result = transcribe_audio(audio, mime, None, provider)
            except TranscriptionError as exc:
                raise BriefReadyError(exc.message, status_code=502, code=exc.code) from exc
            finally:
                del audio
            tr = MeetingCopilotService._new_transcript(
                brief=brief, meeting=meeting, freelancer_id=freelancer_id, source_type="audio_upload",
                consent_note=payload.consent_note, raw_transcript=result.raw_text, language=None, filename=None,
                mime=mime, size=None, status="transcribed", transcription_provider_name=provider,
            )
            tr.attempt_count = 1
            MeetingCopilotService._store_segments(tr, result.parsed)
            db.add(tr)
            db.commit()
        else:
            raise BriefReadyError("Authorized transcript text is too short or empty.", status_code=422, code="empty_transcript")

        tr.processing_status = "analyzing"
        MeetingCopilotService._extract_into(db, tr=tr, brief=brief, meeting=meeting, mode=payload.mode)
        tr.processing_status = "ready_for_review"
        tr.updated_at = _now_iso()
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
        actor_name: str = "",
    ) -> MeetingSuggestionSchema:
        """Legacy approve / edit_and_approve / reject. 'Approve' == accept as a *proposed* Evidence Ledger entry."""
        if payload.action == "reject":
            MeetingCopilotService.apply_action(
                db, brief=brief, suggestion=suggestion, payload=MeetingItemActionRequest(action="reject"),
                actor_name=actor_name, legacy_status="rejected",
            )
        else:
            if payload.action == "edit_and_approve" and payload.edited_detail and payload.edited_detail.strip():
                MeetingCopilotService.apply_action(
                    db, brief=brief, suggestion=suggestion,
                    payload=MeetingItemActionRequest(action="edit", edited_text=payload.edited_detail),
                    actor_name=actor_name, legacy_status="edit",
                )
            MeetingCopilotService.apply_action(
                db, brief=brief, suggestion=suggestion, payload=MeetingItemActionRequest(action="accept"),
                actor_name=actor_name, legacy_status="approved",
            )
        db.refresh(suggestion)
        return MeetingCopilotService._suggestion_schema(suggestion)
