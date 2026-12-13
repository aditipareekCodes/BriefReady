import base64
import binascii
import re
import uuid
from typing import Optional

from ..exceptions import BriefReadyError, GeminiAPIError, GeminiUnavailableError
from ..schemas import (
    ClientQuestionResponseSchema,
    ClientVoiceAnswerRequest,
    ClientVoiceAnswerResponse,
    ConversationalNextResponse,
    FreelancerVoiceQuestionsRequest,
    FreelancerVoiceQuestionsResponse,
    VoiceQuestionSuggestionSchema,
)
from .gemini_service import GeminiService

MAX_AUDIO_BYTES = 10 * 1024 * 1024  # 10 MB
MAX_DURATION_SECONDS = 120.0
MAX_UPLOAD_DURATION_SECONDS = 300.0

# Browser-reported MIME types (which vary by OS/browser) mapped to a canonical container.
_MIME_ALIASES = {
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
_EXTENSION_ALIASES = {
    "webm": "webm", "weba": "webm", "wav": "wav", "wave": "wav", "mp3": "mp3", "ogg": "ogg", "oga": "ogg",
    "opus": "ogg", "m4a": "mp4", "mp4": "mp4", "aac": "aac", "flac": "flac",
}
# MIME types sent to the transcription provider for each container.
_PROVIDER_MIME = {
    "webm": "audio/webm",
    "wav": "audio/wav",
    "mp3": "audio/mp3",
    "ogg": "audio/ogg",
    "mp4": "audio/mp4",
    "aac": "audio/aac",
    "flac": "audio/flac",
}
# Kept for backwards compatibility with callers/tests that import it.
ALLOWED_AUDIO_MIME_TYPES = set(_MIME_ALIASES)
ACCEPTED_AUDIO_EXTENSIONS = sorted({f".{ext}" for ext in _EXTENSION_ALIASES})
SUPPORTED_FORMAT_LABEL = "MP3, WAV, M4A, WebM, OGG, AAC, FLAC or MP4 audio"


def _audio_error(message: str, code: str, status_code: int = 400) -> BriefReadyError:
    return BriefReadyError(message, status_code=status_code, code=code)


def sniff_audio_container(data: bytes) -> Optional[str]:
    """Identify the audio container from magic bytes so a renamed non-audio file is rejected."""
    head = data[:16]
    if len(head) < 4:
        return None
    if head[:4] == b"RIFF" and data[8:12] == b"WAVE":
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
    if base in _MIME_ALIASES:
        return _MIME_ALIASES[base]
    if filename and "." in filename:
        return _EXTENSION_ALIASES.get(filename.rsplit(".", 1)[-1].strip().lower())
    return None


def validate_audio_bytes(
    data: Optional[bytes],
    *,
    mime_type: Optional[str],
    filename: Optional[str] = None,
    duration_seconds: Optional[float] = None,
    max_duration: float = MAX_DURATION_SECONDS,
    max_bytes: int = MAX_AUDIO_BYTES,
) -> tuple[bytes, str]:
    """
    Validate raw audio (size, declared type, actual container via magic bytes, duration) and return the
    bytes plus the MIME type to send to the transcription provider. Audio is only ever held in memory.
    """
    if data is None or len(data) == 0:
        raise _audio_error("The audio recording is empty.", "audio_empty")
    if len(data) > max_bytes:
        raise _audio_error(
            f"Audio file exceeds maximum size limit of {max_bytes // (1024 * 1024)} MB.", "audio_too_large", 413
        )
    if duration_seconds is not None and duration_seconds > max_duration:
        raise _audio_error(
            f"Audio recording exceeds maximum allowed duration of {int(max_duration)} seconds.",
            "audio_too_long",
        )
    declared = resolve_audio_container(mime_type, filename)
    base_mime = (mime_type or "").split(";")[0].strip().lower()
    if declared is None and base_mime and base_mime != "application/octet-stream":
        raise _audio_error(
            f"Unsupported audio type '{base_mime}'. Use {SUPPORTED_FORMAT_LABEL}.",
            "audio_unsupported_type",
            415,
        )
    sniffed = sniff_audio_container(data)
    if sniffed is None:
        raise _audio_error(
            f"The file does not look like a supported audio recording. Use {SUPPORTED_FORMAT_LABEL}.",
            "audio_unsupported_type",
            415,
        )
    return data, _PROVIDER_MIME[sniffed]


_DEVANAGARI_RE = re.compile(r"[\u0900-\u097F]")
_LATIN_WORD_RE = re.compile(r"[A-Za-z]{2,}")

_MARATHI_MARKERS = {
    "आहे", "नाही", "मला", "हवे", "हवी", "पाहिजे", "कसे", "करा", "करायचे", "असेल", "आम्ही", "माहिती", "नको",
    "ahe", "aahe", "mala", "hava", "havi", "pahije", "kasa", "kase", "karaycha", "amhi", "nako", "tumhi",
}
_HINDI_MARKERS = {
    "है", "हैं", "नहीं", "मुझे", "चाहिए", "कैसे", "करना", "होगा", "हम", "मैं", "और", "को", "के", "लिए", "नहीं",
    "hai", "hain", "nahi", "mujhe", "chahiye", "kaise", "karna", "hoga", "hum", "aur", "chahie", "banwana", "bhi",
}

_UNCLEAR_MARKERS = (
    "[inaudible]",
    "[unclear]",
    "???",
    "inaudible",
    "unintelligible",
    "static noise",
)

# Common Hindi / Marathi -> English domain phrase helpers for deterministic/demo translation
_INDIC_GLOSSARY: list[tuple[str, str]] = [
    ("गूगल लॉगिन", "Google login"),
    ("गूगल लॅागिन", "Google login"),
    ("गेस्ट चेकआउट", "guest checkout"),
    ("ऑर्डर ट्रैकिंग", "order tracking"),
    ("पेमेंट", "payment"),
    ("यूपीआई", "UPI"),
    ("upi", "UPI"),
    ("व्हाट्सएप", "WhatsApp"),
    ("ईमेल", "email"),
    ("पासवर्ड", "password"),
    ("मोबाइल ओटीपी", "mobile OTP"),
    ("ओटीपी", "OTP"),
    ("डैशबोर्ड", "dashboard"),
    ("एडमिन", "admin"),
    ("बजट", "budget"),
    ("हमें", "we"),
    ("मुझे", "I"),
    ("मला", "I"),
    ("आम्हाला", "we"),
    ("चाहिए", "need"),
    ("हवे आहे", "is needed"),
    ("पाहिजे", "is needed"),
    ("नहीं", "not"),
    ("नको", "not needed"),
    ("nahi", "not"),
    ("nako", "not"),
    ("chahiye", "needed"),
    ("pahije", "needed"),
    ("aur", "and"),
    ("ani", "and"),
    ("आणि", "and"),
    ("और", "and"),
    ("या", "or"),
    ("किंवा", "or"),
]


def _decode_ephemeral_audio(
    audio_base64: Optional[str], mime_type: Optional[str], duration_seconds: Optional[float]
) -> tuple[Optional[bytes], Optional[str]]:
    """
    Decode a base64 audio payload solely in memory for transient transcription and validate it.
    Callers MUST NOT persist or log the returned bytes.
    """
    if not audio_base64:
        return None, None
    raw_b64 = audio_base64.strip()
    if "," in raw_b64 and raw_b64.lower().startswith("data:"):
        raw_b64 = raw_b64.split(",", 1)[1]
    if len(raw_b64) > int(MAX_AUDIO_BYTES * 1.4) + 64:
        raise _audio_error("Audio file exceeds maximum size limit of 10 MB.", "audio_too_large", 413)
    try:
        decoded = base64.b64decode(raw_b64, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise _audio_error("Invalid base64 audio payload.", "invalid_audio") from exc
    return validate_audio_bytes(decoded, mime_type=mime_type, duration_seconds=duration_seconds)


def detect_spoken_language(text: str, preferred_language: str = "auto") -> str:
    stripped = (text or "").strip()
    if not stripped:
        return "unknown"

    has_devanagari = bool(_DEVANAGARI_RE.search(stripped))
    tokens = {t.strip(".,!?;:\"'()[]{}").lower() for t in re.split(r"\s+", stripped) if t.strip()}
    latin_words = _LATIN_WORD_RE.findall(stripped)

    has_marathi = bool(tokens & _MARATHI_MARKERS) or any(tok.endswith("ायचे") or tok.endswith("ावे") for tok in tokens)
    has_hindi = bool(tokens & _HINDI_MARKERS)

    if has_devanagari:
        base_indic = "mr" if (has_marathi and not has_hindi) or (preferred_language == "mr" and not has_hindi) else "hi"
        # Mixed Devanagari + meaningful English words (like "Google login", "checkout", "API")
        if len(latin_words) >= 2:
            return f"{base_indic}-en"
        return base_indic

    if has_marathi and not has_hindi:
        return "mr-en" if latin_words else "mr"
    if has_hindi:
        return "hi-en" if latin_words else "hi"

    if latin_words:
        return "en"
    return "unknown"


def assess_transcript_clarity(transcript: str) -> tuple[str, Optional[str]]:
    text = (transcript or "").strip()
    low = text.lower()
    if not text:
        return "unclear", "No intelligible speech was detected. Please record again or type your answer."
    for marker in _UNCLEAR_MARKERS:
        if marker in low:
            return "unclear", "Audio contained unclear or inaudible segments. Please review and edit or re-record."
    words = [w for w in re.split(r"\s+", text) if re.search(r"[A-Za-z0-9\u0900-\u097F]", w)]
    if len(words) < 2 and len(text) < 6:
        return "unclear", "Spoken response was very brief or clipped. Please review or add more detail."
    return "clear", None


def deterministic_translate_to_english(text: str, detected_language: str) -> str:
    if detected_language == "en":
        return text.strip()

    translated = text.strip()
    for src, tgt in _INDIC_GLOSSARY:
        if _DEVANAGARI_RE.search(src):
            translated = translated.replace(src, tgt)
        else:
            translated = re.sub(rf"\b{re.escape(src)}\b", tgt, translated, flags=re.IGNORECASE)

    # Collapse extra spaces cleanly while retaining preserved English terms
    translated = re.sub(r"\s+", " ", translated).strip()
    if detected_language in {"hi", "mr", "hi-en", "mr-en"} and translated == text.strip():
        return f"[Translated from {detected_language}] {text.strip()}"
    return translated


class VoiceService:
    def __init__(self, gemini_service: GeminiService) -> None:
        self.gemini = gemini_service

    def _use_gemini(self, mode: str) -> bool:
        if mode == "demo":
            return False
        if mode == "gemini":
            return True
        return self.gemini.settings.is_gemini_configured

    def analyze_freelancer_voice(
        self,
        *,
        project_name: str,
        project_summary: str,
        payload: FreelancerVoiceQuestionsRequest,
    ) -> FreelancerVoiceQuestionsResponse:
        audio_bytes, clean_mime = _decode_ephemeral_audio(
            payload.audio_base64, payload.mime_type, payload.duration_seconds
        )
        transcript_text = (payload.transcript_override or "").strip() or None

        if audio_bytes is None and not transcript_text:
            raise _audio_error(
                "Provide either a voice recording or a spoken transcript to extract questions.",
                "empty_transcript",
            )

        use_gemini = self._use_gemini(payload.mode)
        if use_gemini:
            try:
                out = self.gemini.analyze_freelancer_voice(
                    project_name=project_name,
                    project_summary=project_summary,
                    audio_bytes=audio_bytes,
                    mime_type=clean_mime,
                    transcript_text=transcript_text,
                    preferred_language=payload.preferred_language,
                )
                # Explicit immediate reference clear for ephemeral audio buffer
                audio_bytes = None
                suggestions = [
                    VoiceQuestionSuggestionSchema(
                        id=f"vq_{uuid.uuid4().hex[:8]}",
                        question=q.question.strip(),
                        why_it_matters=q.why_it_matters.strip(),
                        affected_requirement=q.affected_requirement.strip(),
                        priority=q.priority,
                        suggested_choices=list(q.suggested_choices or []),
                        approved=True,
                    )
                    for q in out.proposed_questions
                    if q.question.strip()
                ]
                return FreelancerVoiceQuestionsResponse(
                    original_transcript=out.original_transcript.strip(),
                    english_translation=out.english_translation.strip() or out.original_transcript.strip(),
                    detected_language=out.detected_language,
                    transcript_confidence=out.transcript_confidence,
                    confidence_reason=out.confidence_reason,
                    analysis_mode="gemini",
                    proposed_questions=suggestions,
                )
            except (GeminiUnavailableError, GeminiAPIError) as exc:
                if audio_bytes is not None and not transcript_text:
                    audio_bytes = None
                    raise _audio_error(
                        "Audio transcription failed at the speech service. You can type or edit your transcript manually.",
                        "transcription_failed",
                        502,
                    ) from exc

        # If binary audio was sent in demo/offline mode with no transcript text, fail honestly without fabricating audio transcription
        if audio_bytes is not None and not transcript_text:
            audio_bytes = None
            raise _audio_error(
                "Server-side audio transcription is not available because GEMINI_API_KEY is not configured. Please enter or edit your spoken notes in the text box instead.",
                "transcription_unavailable",
                503,
            )

        assert transcript_text is not None
        detected = detect_spoken_language(transcript_text, payload.preferred_language)
        confidence, reason = assess_transcript_clarity(transcript_text)
        english_ver = deterministic_translate_to_english(transcript_text, detected)
        proposed = self._extract_questions_deterministic(english_ver)
        return FreelancerVoiceQuestionsResponse(
            original_transcript=transcript_text,
            english_translation=english_ver,
            detected_language=detected,
            transcript_confidence="unclear" if confidence == "unclear" else "clear",
            confidence_reason=reason,
            analysis_mode="demo",
            proposed_questions=proposed if confidence == "clear" else [],
        )

    def _extract_questions_deterministic(self, english_text: str) -> list[VoiceQuestionSuggestionSchema]:
        low = english_text.lower()
        items: list[VoiceQuestionSuggestionSchema] = []

        patterns: list[tuple[tuple[str, ...], str, str, str, str, list[str]]] = [
            (
                ("google login", "sso", "oauth", "login", "authentication", "otp"),
                "Which sign-in methods do users need at launch?",
                "Determines authentication architecture, security flows, and third-party setup.",
                "User Authentication",
                "high",
                ["Email + Password", "Google Login", "Mobile OTP", "Magic Link"],
            ),
            (
                ("guest checkout", "checkout", "guest"),
                "Should buyers be able to complete guest checkout without creating an account?",
                "Affects cart conversion, order lookup, and user session tracking.",
                "Checkout Flow",
                "high",
                ["Yes, allow guest checkout", "Account required before checkout", "Optional account creation after order"],
            ),
            (
                ("order tracking", "tracking", "shipment", "delivery status"),
                "What level of order tracking do customers need after checkout?",
                "Clarifies carrier webhook integration vs manual status updates.",
                "Order Tracking",
                "medium",
                ["Real-time courier tracking", "Simple milestone statuses (Placed/Shipped/Delivered)", "Email updates only"],
            ),
            (
                ("payment", "stripe", "razorpay", "upi", "invoice", "billing"),
                "Which payment providers and checkout methods must be supported?",
                "Drives payment gateway integration and compliance scope.",
                "Payments & Billing",
                "high",
                ["UPI & Cards (Razorpay)", "Stripe Cards & Wallets", "Manual Invoice / Bank Transfer"],
            ),
            (
                ("admin", "dashboard", "role", "moderator"),
                "Which admin and staff management capabilities are required in v1?",
                "Defines role-based access control and back-office screens.",
                "Admin & Roles",
                "medium",
                ["Single admin managing orders/content", "Multiple staff roles with permissions", "Not needed in v1"],
            ),
        ]

        seen_prompts: set[str] = set()
        for kws, q_txt, why, req_lbl, prio, choices in patterns:
            if any(k in low for k in kws) and q_txt not in seen_prompts:
                seen_prompts.add(q_txt)
                items.append(
                    VoiceQuestionSuggestionSchema(
                        id=f"vq_{uuid.uuid4().hex[:8]}",
                        question=q_txt,
                        why_it_matters=why,
                        affected_requirement=req_lbl,
                        priority=prio,  # type: ignore[arg-type]
                        suggested_choices=choices,
                        approved=True,
                    )
                )

        if not items:
            # Split spoken clauses on "and", commas, or "whether"
            clauses = [c.strip(" .?!") for c in re.split(r"[,.;]|\band\b", english_text) if len(c.strip()) >= 8]
            for clause in clauses[:4]:
                prompt_clean = clause[0].upper() + clause[1:]
                if not prompt_clean.endswith("?"):
                    prompt_clean = f"Could you clarify: {prompt_clean}?"
                items.append(
                    VoiceQuestionSuggestionSchema(
                        id=f"vq_{uuid.uuid4().hex[:8]}",
                        question=prompt_clean,
                        why_it_matters="Captured from freelancer voice briefing for client clarification.",
                        affected_requirement="Project Scope Clarification",
                        priority="medium",
                        suggested_choices=["Required in v1", "Optional / Phase 2", "Not needed"],
                        approved=True,
                    )
                )

        return items

    @property
    def server_transcription_available(self) -> bool:
        return bool(self.gemini.settings.is_gemini_configured)

    def transcribe_client_voice_answer(
        self,
        *,
        payload: ClientVoiceAnswerRequest,
        audio_bytes: Optional[bytes] = None,
        audio_mime: Optional[str] = None,
    ) -> ClientVoiceAnswerResponse:
        """
        Transcribe (when Gemini is configured) or analyse an edited transcript. Raw `audio_bytes` may be
        passed directly by the multipart upload route (already validated); otherwise base64 is decoded.
        """
        if audio_bytes is not None:
            clean_mime = audio_mime
        else:
            audio_bytes, clean_mime = _decode_ephemeral_audio(
                payload.audio_base64, payload.mime_type, payload.duration_seconds
            )
        if audio_bytes is not None and not (payload.transcript_override or "").strip() and payload.mode != "demo":
            if not self.server_transcription_available and payload.mode != "gemini":
                audio_bytes = None
                raise _audio_error(
                    "Server-side audio transcription is not available because GEMINI_API_KEY is not configured. "
                    "Use live dictation in your browser or type your answer instead.",
                    "transcription_unavailable",
                    503,
                )
        transcript_text = (payload.transcript_override or "").strip() or None
        user_eng_override = (payload.english_translation_override or "").strip() or None

        if audio_bytes is None and not transcript_text:
            raise _audio_error("Provide either a voice recording or transcript text to analyze.", "empty_transcript")

        use_gemini = self._use_gemini(payload.mode)
        if use_gemini:
            try:
                out = self.gemini.transcribe_and_extract_client_voice(
                    question_text=payload.question_text,
                    question_options=payload.question_options,
                    audio_bytes=audio_bytes,
                    mime_type=clean_mime,
                    transcript_text=transcript_text,
                    preferred_language=payload.preferred_language,
                )
                audio_bytes = None
                english_final = user_eng_override or out.english_translation.strip() or out.original_transcript.strip()
                is_unclear = out.transcript_confidence == "unclear"
                return ClientVoiceAnswerResponse(
                    question_id=payload.question_id,
                    original_transcript=out.original_transcript.strip(),
                    english_translation=english_final,
                    detected_language=out.detected_language,
                    transcript_confidence=out.transcript_confidence,
                    confidence_reason=out.confidence_reason,
                    needs_retry=is_unclear,
                    extracted_requirement=None if is_unclear else (out.extracted_requirement or english_final),
                    matched_options=[] if is_unclear else list(out.matched_options or []),
                    analysis_mode="gemini",
                )
            except (GeminiUnavailableError, GeminiAPIError) as exc:
                if audio_bytes is not None and not transcript_text:
                    audio_bytes = None
                    raise _audio_error(
                        "Audio transcription failed at the speech service. Please type or edit your answer instead.",
                        "transcription_failed",
                        502,
                    ) from exc

        if audio_bytes is not None and not transcript_text:
            audio_bytes = None
            raise _audio_error(
                "Server-side audio transcription is not available because GEMINI_API_KEY is not configured. Please type or edit your answer instead.",
                "transcription_unavailable",
                503,
            )

        assert transcript_text is not None
        detected = detect_spoken_language(transcript_text, payload.preferred_language)
        confidence, reason = assess_transcript_clarity(transcript_text)
        english_ver = user_eng_override or deterministic_translate_to_english(transcript_text, detected)

        matched_options: list[str] = []
        eng_low = english_ver.lower()
        for opt in payload.question_options:
            opt_clean = opt.strip()
            if not opt_clean or opt_clean.lower() in {"other", "not sure yet"}:
                continue
            opt_words = [w for w in re.findall(r"[a-z0-9]+", opt_clean.lower()) if len(w) >= 3]
            if opt_clean.lower() in eng_low or (opt_words and sum(1 for w in opt_words if w in eng_low) >= max(1, len(opt_words) // 2)):
                matched_options.append(opt_clean)

        is_unclear = confidence == "unclear"
        return ClientVoiceAnswerResponse(
            question_id=payload.question_id,
            original_transcript=transcript_text,
            english_translation=english_ver,
            detected_language=detected,
            transcript_confidence="unclear" if is_unclear else "clear",
            confidence_reason=reason,
            needs_retry=is_unclear,
            extracted_requirement=None if is_unclear else english_ver,
            matched_options=[] if is_unclear else matched_options,
            analysis_mode="demo",
        )

    def evaluate_conversational_next(
        self,
        *,
        question_prompt: str,
        available_options: list[str],
        response: ClientQuestionResponseSchema,
        preferred_language: str,
        follow_up_count_for_question: int,
        mode: str,
    ) -> ConversationalNextResponse:
        # Check unclear voice speech first
        if response.transcript_confidence == "unclear":
            msg = {
                "hi": "आपकी आवाज़ पूरी तरह स्पष्ट नहीं थी। कृपया थोड़ा सुधारें या दोबारा रिकॉर्ड करें।",
                "mr": "तुमचा आवाज पूर्णपणे स्पष्ट नव्हता. कृपया दुरुस्त करा किंवा पुन्हा रेकॉर्ड करा.",
                "en": "Parts of your spoken answer looked unclear. Please review the text or record again before continuing.",
            }.get(preferred_language, "Parts of your spoken answer looked unclear.")
            return ConversationalNextResponse(
                needs_follow_up=False,
                resolution_status="unclear_speech",
                summary_for_client=msg,
            )

        eng_text = " ".join(
            p.strip()
            for p in [
                ", ".join(response.selected_options or []),
                response.other_text or "",
                response.english_translation or response.text_answer or "",
            ]
            if p and p.strip()
        ).strip()

        if not eng_text:
            msg = {
                "hi": "इस प्रश्न को छोड़ दिया गया है — आप बाद में उत्तर दे सकते हैं।",
                "mr": "हा प्रश्न वगळला आहे — आपण नंतर उत्तर देऊ शकता.",
                "en": "Skipped for now — you can revisit it in the final review.",
            }.get(preferred_language, "Skipped for now.")
            return ConversationalNextResponse(
                needs_follow_up=False,
                resolution_status="skipped",
                summary_for_client=msg,
            )

        # Never create endless conversational loops: max 1 follow-up per question
        if follow_up_count_for_question >= 1:
            done_msg = {
                "hi": "धन्यवाद, आपका उत्तर दर्ज कर लिया गया है। अगले प्रश्न पर चलें।",
                "mr": "धन्यवाद, तुमचे उत्तर नोंदवले आहे. पुढच्या प्रश्नाकडे वळूया.",
                "en": "Thanks, noted! Let's move to the next question.",
            }.get(preferred_language, "Thanks, noted!")
            return ConversationalNextResponse(
                needs_follow_up=False,
                resolution_status="resolved",
                summary_for_client=done_msg,
            )

        low = eng_text.lower()
        is_vague = (
            low in {"not sure", "not sure yet", "tbd", "maybe", "simple", "normal", "standard", "later"}
            or (not response.selected_options and len(eng_text) < 10)
            or any(p in low for p in ("not sure yet", "decide later", "figure out later"))
        )

        if self._use_gemini(mode) and not response.selected_options:
            try:
                ai_next = self.gemini.evaluate_conversational_follow_up(
                    question_prompt=question_prompt,
                    answer_english=eng_text,
                    preferred_language=preferred_language,
                    available_options=available_options,
                )
                return ConversationalNextResponse(
                    needs_follow_up=ai_next.needs_follow_up,
                    follow_up_question=ai_next.follow_up_question,
                    follow_up_why=ai_next.follow_up_why,
                    follow_up_choices=list(ai_next.follow_up_choices or []),
                    resolution_status="needs_follow_up" if ai_next.needs_follow_up else "resolved",
                    summary_for_client=ai_next.summary_for_client or "Response recorded.",
                )
            except (GeminiUnavailableError, GeminiAPIError):
                pass

        if is_vague:
            follow_q = {
                "hi": "थोड़ा और स्पष्ट बताएं — क्या आप इनमें से कोई विकल्प या साधारण उदाहरण चुन सकते हैं?",
                "mr": "थोडं अधिक स्पष्ट सांगाल का — यापैकी एखादा पर्याय किंवा उदाहरण निवडता येईल का?",
                "en": "Could you add one concrete detail or pick the closest option for launch?",
            }.get(preferred_language, "Could you add one concrete detail?")
            follow_why = {
                "hi": "ताकि टीम गलत अनुमान न लगाए।",
                "mr": "जेणेकरून टीम चुकीचा अंदाज लावणार नाही.",
                "en": "So the team doesn't have to guess this behavior.",
            }.get(preferred_language, "Helps prevent assumptions.")
            return ConversationalNextResponse(
                needs_follow_up=True,
                follow_up_question=follow_q,
                follow_up_why=follow_why,
                follow_up_choices=[o for o in available_options if o.lower() != "not sure yet"][:3],
                resolution_status="needs_follow_up",
                summary_for_client=follow_q,
            )

        ok_msg = {
            "hi": "बहुत बढ़िया — यह जानकारी स्पष्ट है।",
            "mr": "छान — ही माहिती स्पष्ट आहे.",
            "en": "Got it — that makes the requirement clear.",
        }.get(preferred_language, "Got it — clear.")
        return ConversationalNextResponse(
            needs_follow_up=False,
            resolution_status="resolved",
            summary_for_client=ok_msg,
        )
