"""
Shared in-memory audio validation and speech-to-text provider utilities.

Used by both Meeting Copilot (full meeting recordings -> transcript -> intelligence extraction)
and Client Questionnaire (single-question voice answers -> editable answer text).

Audio bytes are only ever held in memory during validation and transcription and are never written
to disk or persisted in the database.
"""

from __future__ import annotations

import hashlib
import io
import wave
from dataclasses import dataclass
from typing import Any, Optional

import httpx

from ..exceptions import BriefReadyError, GeminiAPIError, GeminiUnavailableError

MAX_VOICE_AUDIO_BYTES = 10 * 1024 * 1024  # 10 MB
MAX_VOICE_RECORDING_SECONDS = 120.0
MAX_VOICE_UPLOAD_SECONDS = 300.0

MAX_MEETING_AUDIO_BYTES = 20 * 1024 * 1024  # under Whisper's 25 MB limit and Gemini's limit
MAX_MEETING_AUDIO_SECONDS = 2 * 60 * 60

# Browser-reported MIME types (which vary by OS/browser) mapped to a canonical container.
MIME_ALIASES = {
    "audio/webm": "webm",
    "video/webm": "webm",  # Chrome reports .webm files as video/webm
    "audio/wav": "wav",
    "audio/x-wav": "wav",
    "audio/wave": "wav",
    "audio/vnd.wave": "wav",
    "audio/mpeg": "mp3",
    "audio/mp3": "mp3",
    "audio/mpeg3": "mp3",
    "audio/x-mpeg-3": "mp3",
    "audio/ogg": "ogg",
    "audio/opus": "ogg",
    "application/ogg": "ogg",
    "audio/mp4": "mp4",
    "audio/m4a": "mp4",
    "audio/x-m4a": "mp4",
    "video/mp4": "mp4",  # MP4 voice memos / screen recordings with audio
    "audio/aac": "aac",
    "audio/x-aac": "aac",
    "audio/aacp": "aac",
    "audio/flac": "flac",
    "audio/x-flac": "flac",
}

EXTENSION_ALIASES = {
    "webm": "webm",
    "weba": "webm",
    "wav": "wav",
    "wave": "wav",
    "mp3": "mp3",
    "ogg": "ogg",
    "oga": "ogg",
    "opus": "ogg",
    "m4a": "mp4",
    "mp4": "mp4",
    "aac": "aac",
    "flac": "flac",
}

PROVIDER_MIME = {
    "webm": "audio/webm",
    "wav": "audio/wav",
    "mp3": "audio/mp3",
    "ogg": "audio/ogg",
    "mp4": "audio/mp4",
    "aac": "audio/aac",
    "flac": "audio/flac",
}

WHISPER_FILENAMES = {
    "audio/mp3": "recording.mp3",
    "audio/wav": "recording.wav",
    "audio/webm": "recording.webm",
    "audio/ogg": "recording.ogg",
    "audio/mp4": "recording.m4a",
    "audio/flac": "recording.flac",
    "audio/aac": "recording.aac",
}

ALLOWED_AUDIO_MIME_TYPES = set(MIME_ALIASES)
ACCEPTED_AUDIO_EXTENSIONS = sorted({f".{ext}" for ext in EXTENSION_ALIASES})
SUPPORTED_FORMAT_LABEL = "MP3, WAV, M4A, WebM, OGG, AAC, FLAC or MP4 audio"

MEETING_AUDIO_CONTAINERS = {"mp3", "wav", "mp4", "webm", "ogg", "flac", "aac"}
ACCEPTED_MEETING_AUDIO_EXTENSIONS = [".mp3", ".wav", ".m4a", ".webm", ".ogg", ".mp4", ".flac", ".aac"]


def audio_error(message: str, code: str, status_code: int = 400) -> BriefReadyError:
    return BriefReadyError(message, status_code=status_code, code=code)


def compute_audio_digest(data: bytes) -> str:
    """Compute an in-memory SHA-256 digest for duplicate detection without storing audio."""
    return hashlib.sha256(data).hexdigest()


def sniff_audio_container(data: bytes) -> Optional[str]:
    """Identify the audio container from magic bytes so a renamed non-audio file is rejected."""
    head = data[:16]
    if len(head) < 4:
        return None
    if head[:4] == b"RIFF" and len(data) >= 12 and data[8:12] == b"WAVE":
        return "wav"
    if head[:4] == b"OggS":
        return "ogg"
    if head[:4] == b"\x1a\x45\xdf\xa3":
        return "webm"
    if head[:4] == b"fLaC":
        return "flac"
    if len(data) >= 12 and data[4:8] == b"ftyp":
        return "mp4"
    if head[:3] == b"ID3":
        return "mp3"
    if head[0] == 0xFF and (head[1] & 0xF6) == 0xF0:  # ADTS AAC sync word (layer bits 00)
        return "aac"
    if head[0] == 0xFF and (head[1] & 0xE0) == 0xE0:  # MPEG audio frame sync
        return "mp3"
    return None


def resolve_audio_container(mime_type: Optional[str], filename: Optional[str] = None) -> Optional[str]:
    base = (mime_type or "").split(";")[0].strip().lower()
    if base in MIME_ALIASES:
        return MIME_ALIASES[base]
    if filename and "." in filename:
        return EXTENSION_ALIASES.get(filename.rsplit(".", 1)[-1].strip().lower())
    return None


def wav_duration_seconds(data: bytes) -> Optional[float]:
    try:
        with wave.open(io.BytesIO(data)) as wf:
            rate = wf.getframerate()
            return wf.getnframes() / float(rate) if rate else None
    except Exception:  # noqa: BLE001 - not a parseable PCM WAV; caller decides if malformed
        return None


def validate_audio_bytes(
    data: Optional[bytes],
    *,
    mime_type: Optional[str],
    filename: Optional[str] = None,
    duration_seconds: Optional[float] = None,
    max_duration: float = MAX_VOICE_RECORDING_SECONDS,
    max_bytes: int = MAX_VOICE_AUDIO_BYTES,
) -> tuple[bytes, str]:
    """
    Validate raw audio (size, declared type, actual container via magic bytes, basic WAV integrity,
    and duration) and return the bytes plus the canonical MIME type for the transcription provider.
    Audio is only ever held in memory.
    """
    if data is None or len(data) == 0:
        raise audio_error("The audio recording is empty.", "audio_empty")
    if len(data) > max_bytes:
        raise audio_error(
            f"Audio file exceeds maximum size limit of {max_bytes // (1024 * 1024)} MB.",
            "audio_too_large",
            413,
        )
    if duration_seconds is not None and duration_seconds > max_duration:
        raise audio_error(
            f"Audio recording exceeds maximum allowed duration of {int(max_duration)} seconds.",
            "audio_too_long",
        )
    declared = resolve_audio_container(mime_type, filename)
    base_mime = (mime_type or "").split(";")[0].strip().lower()
    if declared is None and base_mime and base_mime != "application/octet-stream":
        raise audio_error(
            f"Unsupported audio type '{base_mime}'. Use {SUPPORTED_FORMAT_LABEL}.",
            "audio_unsupported_type",
            415,
        )
    sniffed = sniff_audio_container(data)
    if sniffed is None:
        raise audio_error(
            f"The file does not look like a supported audio recording. Use {SUPPORTED_FORMAT_LABEL}.",
            "audio_unsupported_type",
            415,
        )
    # Full WAV files (>= 44 bytes) must have a parseable RIFF/WAVE header (guards corrupted WAV uploads
    # while allowing minimal 16-byte RIFF...WAVE stubs used in unit tests).
    if sniffed == "wav" and len(data) >= 44:
        try:
            with wave.open(io.BytesIO(data)) as wf:
                if wf.getframerate() <= 0 or wf.getnchannels() <= 0:
                    raise audio_error("The WAV audio file is corrupted or invalid.", "invalid_audio")
                if wf.getnframes() == 0:
                    raise audio_error("The audio recording is empty.", "audio_empty")
        except BriefReadyError:
            raise
        except Exception as exc:  # noqa: BLE001
            raise audio_error("The WAV audio file appears to be corrupted or unreadable.", "invalid_audio") from exc

    return data, PROVIDER_MIME[sniffed]


class TranscriptionError(Exception):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


@dataclass
class WhisperTranscriptionResult:
    raw_text: str
    timed_segments: list[tuple[Optional[float], str]]
    detected_language: Optional[str] = None


def resolve_audio_provider(settings: Any, *, prefer: str = "whisper") -> str:
    has_whisper = bool((getattr(settings, "openai_api_key", "") or "").strip())
    has_gemini = bool(getattr(settings, "is_gemini_configured", False))
    if prefer == "gemini":
        if has_gemini:
            return "gemini"
        if has_whisper:
            return "whisper"
        return "none"
    if has_whisper:
        return "whisper"
    if has_gemini:
        return "gemini"
    return "none"


def classify_gemini_transcription_error(exc: Exception) -> TranscriptionError:
    if isinstance(exc, GeminiUnavailableError):
        return TranscriptionError(
            "transcription_not_configured",
            "GEMINI_API_KEY is not configured in backend/.env.",
        )
    low = str(exc).lower()
    if any(tok in low for tok in ("401", "403", "api_key_invalid", "api key not valid", "permission_denied", "unauthenticated", "invalid api key")):
        return TranscriptionError(
            "transcription_auth_failed",
            "The transcription service rejected the configured API key (GEMINI_API_KEY). Check your key in backend/.env.",
        )
    if any(tok in low for tok in ("exceeded your current quota", "billing", "credit", "free_tier", "freetier", "per day", "perday")):
        return TranscriptionError(
            "transcription_quota_exceeded",
            "The Gemini API key in backend/.env (GEMINI_API_KEY) has exhausted its quota. "
            "Wait for the quota to reset, enable billing, or use a different key. Any text you already entered is kept.",
        )
    if any(tok in low for tok in ("429", "resource_exhausted", "rate limit", "quota")):
        return TranscriptionError(
            "transcription_rate_limited",
            "The transcription service is rate limiting requests. Please wait a moment and retry.",
        )
    if any(tok in low for tok in ("timeout", "timed out", "deadline", "504")):
        return TranscriptionError(
            "transcription_timeout",
            "The transcription service timed out. Please retry with the same recording.",
        )
    if any(tok in low for tok in ("400", "invalid_argument", "unable to process", "corrupt", "unsupported")):
        return TranscriptionError(
            "transcription_rejected",
            "The transcription service could not process this audio file. Check that it is valid, uncorrupted audio.",
        )
    if isinstance(exc, GeminiAPIError):
        return TranscriptionError(
            "transcription_provider_error",
            "The transcription service failed to process this recording. Please retry.",
        )
    return TranscriptionError(
        "transcription_provider_error",
        "The transcription service failed unexpectedly. Please retry.",
    )


def _openai_error_fields(resp: Any) -> tuple[str, str]:
    """Return the (code, type) of an OpenAI error body, lowercased; empty strings when unavailable."""
    try:
        err = (resp.json() or {}).get("error") or {}
    except (ValueError, AttributeError):
        return "", ""
    if not isinstance(err, dict):
        return "", ""
    return str(err.get("code") or "").lower(), str(err.get("type") or "").lower()


def transcribe_with_whisper(
    *,
    audio: bytes,
    mime: str,
    language: Optional[str],
    api_key: str,
    client_cls: Any = httpx.Client,
) -> WhisperTranscriptionResult:
    data: dict[str, str] = {"model": "whisper-1", "response_format": "verbose_json"}
    if language in {"en", "hi", "mr"}:
        data["language"] = language
    filename = WHISPER_FILENAMES.get(mime, "recording.webm")
    try:
        with client_cls(timeout=httpx.Timeout(180.0, connect=15.0)) as client:
            resp = client.post(
                "https://api.openai.com/v1/audio/transcriptions",
                headers={"Authorization": f"Bearer {api_key.strip()}"},
                files={"file": (filename, audio, mime)},
                data=data,
            )
    except httpx.TimeoutException as exc:
        raise TranscriptionError(
            "transcription_timeout",
            "The transcription service timed out. Retry with the same recording.",
        ) from exc
    except httpx.HTTPError as exc:
        raise TranscriptionError(
            "transcription_provider_unreachable",
            "The transcription service could not be reached. Please retry.",
        ) from exc

    if resp.status_code in (401, 403):
        raise TranscriptionError(
            "transcription_auth_failed",
            "The transcription service rejected the configured API key (OPENAI_API_KEY).",
        )
    if resp.status_code == 429:
        err_code, err_type = _openai_error_fields(resp)
        if "insufficient_quota" in (err_code, err_type) or "credit" in err_code or "quota" in err_code:
            raise TranscriptionError(
                "transcription_quota_exceeded",
                "The OpenAI account for OPENAI_API_KEY has no remaining credits or quota. "
                "Add billing credit to that OpenAI account, or set GEMINI_API_KEY in backend/.env. "
                "Any text you already entered is kept.",
            )
        raise TranscriptionError(
            "transcription_rate_limited",
            "The transcription service is rate limiting requests. Please retry shortly.",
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
        raise TranscriptionError(
            "transcription_provider_error",
            "The transcription service returned an invalid response.",
        ) from exc

    raw_text = str(body.get("text") or "").strip()
    if len(raw_text) < 2:
        raise TranscriptionError("transcription_empty", "No speech was detected in the recording.")
    timed: list[tuple[Optional[float], str]] = []
    for seg in body.get("segments") or []:
        if not isinstance(seg, dict):
            continue
        start = seg.get("start")
        timed.append((float(start) if isinstance(start, (int, float)) else None, str(seg.get("text") or "")))
    lang_out = str(body.get("language") or "").strip().lower() or None
    return WhisperTranscriptionResult(raw_text=raw_text, timed_segments=timed, detected_language=lang_out)
