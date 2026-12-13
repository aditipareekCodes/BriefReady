"""
Transcript file decoding + parsing for the Meeting Copilot.

Rules (enforced here, relied upon by the copilot and its tests):
- Timestamps are only ever taken from the source: inline labels such as ``[00:06:42]``, ``00:06:42`` or ``12:40``,
  WebVTT / SRT cue start times, or real provider segment timings. A line without one gets ``has_timestamp=False``
  and an empty label — nothing is ever synthesised from line numbers.
- A speaker is only recorded when the source has an explicit ``Name:`` prefix (or a WebVTT ``<v Name>`` voice tag).
- Google Meet transcript exports (Google Doc downloaded as .docx/.txt) put a bare timestamp line such as ``00:03:15``
  before a block of ``Speaker Name: text`` lines. That source timestamp applies to the speaker lines of its block;
  lines before the first timestamp line (title, attendees) and non-speaker lines get no timestamp.
- Uploaded files are identified by content, never by extension alone. DOCX is read with the standard library
  (``zipfile`` + ``xml.etree``) with size limits and DTD/entity declarations rejected.
"""

from __future__ import annotations

import io
import re
import zipfile
from dataclasses import dataclass, field
from typing import Optional
from xml.etree import ElementTree

from ..exceptions import BriefReadyError

MAX_TRANSCRIPT_FILE_BYTES = 2 * 1024 * 1024  # .txt / .md / .vtt / .srt
MAX_DOCX_FILE_BYTES = 5 * 1024 * 1024
MAX_DOCX_XML_BYTES = 10 * 1024 * 1024  # uncompressed word/document.xml (zip-bomb guard)
MAX_TRANSCRIPT_CHARS = 300_000
MIN_TRANSCRIPT_CHARS = 8

TEXT_EXTENSIONS = {"txt", "md", "markdown", "vtt", "srt"}
DOCX_EXTENSIONS = {"docx"}
ACCEPTED_TRANSCRIPT_EXTENSIONS = sorted(f".{e}" for e in (TEXT_EXTENSIONS | DOCX_EXTENSIONS) if e != "markdown")


@dataclass
class ParsedSegment:
    text: str
    speaker: Optional[str] = None
    timestamp_label: str = ""
    has_timestamp: bool = False
    start_seconds: Optional[float] = None


@dataclass
class ParseResult:
    segments: list[ParsedSegment] = field(default_factory=list)
    source_format: str = "plain"  # plain | vtt | srt | provider
    has_timestamps: bool = False
    has_speakers: bool = False


def _err(message: str, code: str, status_code: int = 415) -> BriefReadyError:
    return BriefReadyError(message, status_code=status_code, code=code)


# ─────────────────────────────── timestamps ───────────────────────────────

_TS_CORE = r"(?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,]\d{1,3})?"
_LINE_TS_RE = re.compile(
    rf"^\s*(?:\[(?P<b>{_TS_CORE})\]|\((?P<p>{_TS_CORE})\)|(?P<n>{_TS_CORE})(?=[\s\-–—|:]))\s*[-–—|]?\s*(?P<rest>.*)$"
)
# "Name [00:01:02]: text" / "Name (12:40): text"
_SPEAKER_TS_RE = re.compile(
    rf"^\s*(?P<sp>[^\W\d_][\w .'\-]{{0,39}}?)\s*[\[(](?P<ts>{_TS_CORE})[\])]\s*:?\s*(?P<rest>.+)$"
)
_SPEAKER_RE = re.compile(r"^\s*(?P<sp>[^\W\d_][\w .'\-]{0,39}?)\s*:\s+(?P<rest>\S.*)$")
_NOT_SPEAKERS = {
    "note", "notes", "http", "https", "agenda", "action", "action item", "action items", "todo", "to do", "q", "a",
    "question", "answer", "summary", "decision", "decisions", "re", "subject", "date", "time", "location",
    "also", "so", "ok", "okay", "well", "update", "reminder", "important", "fyi", "next", "then", "example", "eg",
    "e.g", "i.e", "ps", "p.s", "warning", "tip", "result", "results", "status", "goal", "goals", "problem", "issue",
}
# A line that is only a timestamp ("00:03:15", "[00:03:15]", "(12:40)") - the block marker of Google Meet exports.
_TS_ONLY_RE = re.compile(rf"^\s*[\[(]?(?P<ts>{_TS_CORE})[\])]?\s*$")
_TIME_OF_DAY_RE = re.compile(r"^\s*(?:a\.?m\.?|p\.?m\.?|o'?clock|hrs|hours|ist|utc|gmt)\b", re.IGNORECASE)


def parse_timestamp_seconds(label: str) -> Optional[float]:
    """Seconds for a real 'HH:MM:SS', 'MM:SS' (optionally with .mmm/,mmm) label; None when not a valid time."""
    raw = (label or "").strip().replace(",", ".")
    if not raw:
        return None
    frac = 0.0
    if "." in raw:
        raw, frac_s = raw.split(".", 1)
        if not frac_s.isdigit():
            return None
        frac = float(f"0.{frac_s}")
    parts = raw.split(":")
    if len(parts) not in (2, 3) or not all(p.isdigit() for p in parts):
        return None
    nums = [int(p) for p in parts]
    if len(nums) == 2:
        mm, ss = nums
        hh = 0
    else:
        hh, mm, ss = nums
        if mm >= 60:
            return None
    if ss >= 60:
        return None
    return hh * 3600 + mm * 60 + ss + frac


def seconds_to_label(seconds: float) -> str:
    total = int(max(0.0, seconds))
    hh, rem = divmod(total, 3600)
    mm, ss = divmod(rem, 60)
    return f"{hh:02d}:{mm:02d}:{ss:02d}" if hh else f"{mm:02d}:{ss:02d}"


def _clean_label(label: str) -> str:
    """Keep the source label as written, minus milliseconds (display only)."""
    return re.split(r"[.,]", label.strip(), maxsplit=1)[0]


def _split_speaker(text: str) -> tuple[Optional[str], str]:
    m = _SPEAKER_RE.match(text)
    if not m:
        return None, text.strip()
    name = m.group("sp").strip()
    if not _plausible_speaker(name):
        return None, text.strip()
    return name, m.group("rest").strip()


def _plausible_speaker(name: str) -> bool:
    low = name.lower().strip()
    if not low or low in _NOT_SPEAKERS or len(name.split()) > 3 or low.startswith(("http", "www")):
        return False
    first = name.strip()[0]
    # Latin-script names/roles are written capitalised ("Client", "Priya", "PM"); other scripts have no case.
    if first.isascii() and first.isalpha() and not first.isupper():
        return False
    return True


# ─────────────────────────────── formats ───────────────────────────────

_CUE_TIME_RE = re.compile(
    r"^\s*(?P<start>(?:\d{1,2}:)?\d{1,2}:\d{2}[.,]\d{1,3})\s*-->\s*(?P<end>(?:\d{1,2}:)?\d{1,2}:\d{2}[.,]\d{1,3})"
)
_VTT_VOICE_RE = re.compile(r"<v(?:\.[^\s>]*)?\s+([^>]+)>")
_TAG_RE = re.compile(r"</?[^>]+>")


def detect_format(text: str) -> str:
    head = text.lstrip("﻿").lstrip()
    if head.startswith("WEBVTT"):
        return "vtt"
    lines = [ln for ln in head.splitlines()[:6] if ln.strip()]
    if len(lines) >= 2 and lines[0].strip().isdigit() and _CUE_TIME_RE.match(lines[1]) and "," in lines[1]:
        return "srt"
    if any(_CUE_TIME_RE.match(ln) for ln in lines[:3]):
        return "vtt"  # header-less cue file
    return "plain"


def _parse_cues(text: str, fmt: str) -> list[ParsedSegment]:
    segments: list[ParsedSegment] = []
    blocks = re.split(r"\r?\n\s*\r?\n", text.lstrip("﻿"))
    for block in blocks:
        lines = [ln.rstrip() for ln in block.splitlines() if ln.strip()]
        if not lines:
            continue
        first = lines[0].strip()
        if fmt == "vtt" and (first.startswith("WEBVTT") or first.startswith(("NOTE", "STYLE", "REGION"))):
            continue
        idx = next((i for i, ln in enumerate(lines[:3]) if _CUE_TIME_RE.match(ln)), None)
        if idx is None:
            continue
        start = _CUE_TIME_RE.match(lines[idx]).group("start")  # type: ignore[union-attr]
        body = " ".join(ln.strip() for ln in lines[idx + 1 :]).strip()
        if not body:
            continue
        speaker: Optional[str] = None
        voice = _VTT_VOICE_RE.search(body)
        if voice:
            speaker = voice.group(1).strip()[:120] or None
        body = re.sub(r"\s+", " ", _TAG_RE.sub("", body)).strip()
        if speaker is None:
            speaker, body = _split_speaker(body)
        if not body:
            continue
        secs = parse_timestamp_seconds(start)
        segments.append(
            ParsedSegment(
                text=body,
                speaker=speaker,
                timestamp_label=seconds_to_label(secs) if secs is not None else "",
                has_timestamp=secs is not None,
                start_seconds=secs,
            )
        )
    return segments


def _parse_plain(text: str) -> list[ParsedSegment]:
    segments: list[ParsedSegment] = []
    block_label = ""
    block_secs: Optional[float] = None
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        m_only = _TS_ONLY_RE.match(line)
        if m_only and parse_timestamp_seconds(m_only.group("ts")) is not None:
            # Timestamp-only line: it times the speaker lines that follow it (Google Meet export format).
            block_label = _clean_label(m_only.group("ts"))
            block_secs = parse_timestamp_seconds(m_only.group("ts"))
            continue
        label = ""
        secs: Optional[float] = None
        speaker: Optional[str] = None
        body = line

        m_sp_ts = _SPEAKER_TS_RE.match(line)
        m_ts = _LINE_TS_RE.match(line)
        if m_sp_ts and parse_timestamp_seconds(m_sp_ts.group("ts")) is not None and not m_ts:
            candidate = m_sp_ts.group("sp").strip()
            if _plausible_speaker(candidate):
                speaker = candidate
                label = _clean_label(m_sp_ts.group("ts"))
                secs = parse_timestamp_seconds(m_sp_ts.group("ts"))
                body = m_sp_ts.group("rest").strip()
        elif m_ts:
            ts = m_ts.group("b") or m_ts.group("p") or m_ts.group("n") or ""
            parsed = parse_timestamp_seconds(ts)
            if parsed is not None and m_ts.group("rest").strip() and not _TIME_OF_DAY_RE.match(m_ts.group("rest")):
                label = _clean_label(ts)
                secs = parsed
                body = m_ts.group("rest").strip()
                # "00:06:42 Client: text" or "[00:06:42] - Client: text"
                speaker, body = _split_speaker(body.lstrip(":").strip())
        if not label:
            speaker, body = _split_speaker(line)
            if speaker and block_label:
                label, secs = block_label, block_secs
        if not body:
            continue
        segments.append(
            ParsedSegment(
                text=body,
                speaker=speaker[:120] if speaker else None,
                timestamp_label=label,
                has_timestamp=bool(label),
                start_seconds=secs,
            )
        )
    return segments


def parse_transcript(text: str) -> ParseResult:
    fmt = detect_format(text or "")
    segments = _parse_cues(text, fmt) if fmt in {"vtt", "srt"} else _parse_plain(text or "")
    return ParseResult(
        segments=segments,
        source_format=fmt,
        has_timestamps=any(s.has_timestamp for s in segments),
        has_speakers=any(s.speaker for s in segments),
    )


def segments_from_provider(items: list[tuple[Optional[float], str]]) -> ParseResult:
    """Segments returned by a transcription provider. A start time is only used when the provider supplied it."""
    segments: list[ParsedSegment] = []
    for start, txt in items:
        body = (txt or "").strip()
        if not body:
            continue
        has_ts = start is not None
        segments.append(
            ParsedSegment(
                text=body,
                speaker=None,  # Whisper does not diarize; never guess a speaker.
                timestamp_label=seconds_to_label(start) if has_ts else "",  # type: ignore[arg-type]
                has_timestamp=has_ts,
                start_seconds=float(start) if has_ts else None,
            )
        )
    return ParseResult(
        segments=segments,
        source_format="provider",
        has_timestamps=any(s.has_timestamp for s in segments),
        has_speakers=False,
    )


# ─────────────────────────────── file decoding ───────────────────────────────

_W_NS = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
_BINARY_MAGIC = (
    (b"%PDF", "PDF"),
    (b"\x89PNG", "PNG image"),
    (b"\xff\xd8\xff", "JPEG image"),
    (b"GIF8", "GIF image"),
    (b"MZ", "executable"),
    (b"\x7fELF", "executable"),
    (b"RIFF", "RIFF media"),
    (b"OggS", "audio"),
    (b"ID3", "audio"),
    (b"\x1a\x45\xdf\xa3", "media"),
    (b"fLaC", "audio"),
    (b"\xd0\xcf\x11\xe0", "legacy Office document"),
)


def _extension(filename: Optional[str]) -> str:
    name = (filename or "").strip().lower()
    return name.rsplit(".", 1)[-1] if "." in name else ""


def extract_docx_text(data: bytes) -> str:
    """Paragraph text of a .docx using only the standard library (no external entities, size-limited)."""
    if len(data) > MAX_DOCX_FILE_BYTES:
        raise _err("The document exceeds the 5 MB limit for transcript uploads.", "transcript_too_large", 413)
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            try:
                info = zf.getinfo("word/document.xml")
            except KeyError as exc:
                raise _err("This file is not a Word (.docx) document.", "transcript_unsupported_type") from exc
            if info.file_size > MAX_DOCX_XML_BYTES:
                raise _err("The document is too large to process.", "transcript_too_large", 413)
            with zf.open(info) as fh:
                xml_bytes = fh.read(MAX_DOCX_XML_BYTES + 1)
    except zipfile.BadZipFile as exc:
        raise _err("The .docx file is damaged or not a Word document.", "transcript_unsupported_type") from exc
    if len(xml_bytes) > MAX_DOCX_XML_BYTES:
        raise _err("The document is too large to process.", "transcript_too_large", 413)
    head = xml_bytes[:4096].upper()
    if b"<!DOCTYPE" in head or b"<!ENTITY" in xml_bytes.upper():
        raise _err("The document contains unsupported XML declarations.", "transcript_unsupported_type")
    try:
        root = ElementTree.fromstring(xml_bytes)
    except ElementTree.ParseError as exc:
        raise _err("The .docx document could not be read.", "transcript_unsupported_type") from exc

    paragraphs: list[str] = []
    for para in root.iter(f"{_W_NS}p"):
        parts: list[str] = []
        for node in para.iter():
            if node.tag == f"{_W_NS}t" and node.text:
                parts.append(node.text)
            elif node.tag == f"{_W_NS}tab":
                parts.append("\t")
            elif node.tag in (f"{_W_NS}br", f"{_W_NS}cr"):
                parts.append("\n")
        paragraphs.append("".join(parts))
    return "\n".join(paragraphs).strip()


def _decode_text(data: bytes) -> str:
    if data.startswith(b"\xef\xbb\xbf"):
        data = data[3:]
    if data.startswith((b"\xff\xfe", b"\xfe\xff")):
        try:
            text = data.decode("utf-16")
        except UnicodeDecodeError as exc:
            raise _err("The transcript file encoding could not be read.", "transcript_unsupported_encoding") from exc
    else:
        if b"\x00" in data:
            raise _err("The file does not look like a text transcript.", "transcript_unsupported_type")
        try:
            text = data.decode("utf-8")
        except UnicodeDecodeError as exc:
            raise _err(
                "The transcript must be UTF-8 text. Re-save the file as UTF-8 and upload it again.",
                "transcript_unsupported_encoding",
            ) from exc
    bad = sum(1 for ch in text if ord(ch) < 32 and ch not in "\t\n\r\f")
    if bad > max(4, len(text) // 200):
        raise _err("The file does not look like a text transcript.", "transcript_unsupported_type")
    return text


def decode_transcript_file(data: Optional[bytes], filename: Optional[str]) -> tuple[str, str]:
    """
    Validate an uploaded transcript file by its content and return (text, detected_kind).
    detected_kind is one of: docx | vtt | srt | text. Extensions are only used to reject unexpected uploads.
    """
    if not data:
        raise _err("The uploaded transcript file is empty.", "transcript_empty", 422)
    ext = _extension(filename)
    if ext not in TEXT_EXTENSIONS | DOCX_EXTENSIONS:
        raise _err(
            "Unsupported transcript file. Upload .txt, .md, .vtt, .srt or .docx.", "transcript_unsupported_type"
        )
    is_zip = data[:4] == b"PK\x03\x04"
    if ext in DOCX_EXTENSIONS:
        if not is_zip:
            raise _err("The file content does not match a .docx document.", "transcript_content_mismatch")
        text = extract_docx_text(data)
        kind = "docx"
    else:
        if len(data) > MAX_TRANSCRIPT_FILE_BYTES:
            raise _err("The transcript file exceeds the 2 MB limit.", "transcript_too_large", 413)
        if is_zip:
            raise _err("The file content does not match its text extension.", "transcript_content_mismatch")
        for magic, label in _BINARY_MAGIC:
            if data.startswith(magic):
                raise _err(
                    f"The file looks like {label}, not a text transcript. Use the audio upload for recordings.",
                    "transcript_content_mismatch",
                )
        text = _decode_text(data)
        fmt = detect_format(text)
        kind = fmt if fmt in {"vtt", "srt"} else "text"
    if len(text) > MAX_TRANSCRIPT_CHARS:
        raise _err("The transcript is too long to analyze in one upload.", "transcript_too_large", 413)
    if len(text.strip()) < MIN_TRANSCRIPT_CHARS:
        raise _err("The transcript is empty or too short to analyze.", "transcript_empty", 422)
    return text, kind
