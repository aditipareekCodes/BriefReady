import base64
import binascii
import re
import uuid
from typing import Optional

from fastapi import HTTPException

from ..exceptions import GeminiAPIError, GeminiUnavailableError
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
ALLOWED_AUDIO_MIME_TYPES = {
    "audio/webm",
    "audio/wav",
    "audio/x-wav",
    "audio/mpeg",
    "audio/mp3",
    "audio/ogg",
    "audio/mp4",
    "audio/m4a",
    "audio/aac",
}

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


def _normalize_mime(mime_type: Optional[str]) -> str:
    base = (mime_type or "").split(";")[0].strip().lower()
    return base


def _decode_ephemeral_audio(audio_base64: Optional[str], mime_type: Optional[str], duration_seconds: Optional[float]) -> tuple[Optional[bytes], Optional[str]]:
    """
    Validate audio payload bounds and decode bytes solely in memory for transient transcription.
    Callers MUST NOT persist or log the returned bytes.
    """
    if not audio_base64:
        return None, None

    if duration_seconds is not None and duration_seconds > MAX_DURATION_SECONDS:
        raise HTTPException(
            status_code=400,
            detail=f"Audio recording exceeds maximum allowed duration of {int(MAX_DURATION_SECONDS)} seconds.",
        )

    clean_mime = _normalize_mime(mime_type)
    if clean_mime not in ALLOWED_AUDIO_MIME_TYPES:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported audio MIME type '{clean_mime or 'unknown'}'. Allowed: webm, wav, mp3, ogg, mp4.",
        )

    raw_b64 = audio_base64.strip()
    if "," in raw_b64 and raw_b64.lower().startswith("data:"):
        raw_b64 = raw_b64.split(",", 1)[1]

    # Quick pre-check before decoding full buffer
    if len(raw_b64) > int(MAX_AUDIO_BYTES * 1.4) + 64:
        raise HTTPException(
            status_code=413,
            detail="Audio file exceeds maximum size limit of 10 MB.",
        )

    try:
        decoded = base64.b64decode(raw_b64, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise HTTPException(status_code=400, detail="Invalid base64 audio payload.") from exc

    if len(decoded) == 0:
        raise HTTPException(status_code=400, detail="Audio recording is empty.")
    if len(decoded) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="Audio file exceeds maximum size limit of 10 MB.")

    return decoded, "audio/mpeg" if clean_mime == "audio/mp3" else clean_mime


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
            raise HTTPException(
                status_code=400,
                detail="Provide either a voice recording or a spoken transcript to extract questions.",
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
                    raise HTTPException(
                        status_code=503,
                        detail=f"Audio transcription requires live Gemini speech processing ({exc}). You can type or edit your transcript manually.",
                    ) from exc

        # If binary audio was sent in demo/offline mode with no transcript text, fail honestly without fabricating audio transcription
        if audio_bytes is not None and not transcript_text:
            audio_bytes = None
            raise HTTPException(
                status_code=503,
                detail="Voice audio transcription requires a configured GEMINI_API_KEY. Please enter or edit your spoken notes in the text box instead.",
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

    def transcribe_client_voice_answer(
        self,
        *,
        payload: ClientVoiceAnswerRequest,
    ) -> ClientVoiceAnswerResponse:
        audio_bytes, clean_mime = _decode_ephemeral_audio(
            payload.audio_base64, payload.mime_type, payload.duration_seconds
        )
        transcript_text = (payload.transcript_override or "").strip() or None
        user_eng_override = (payload.english_translation_override or "").strip() or None

        if audio_bytes is None and not transcript_text:
            raise HTTPException(
                status_code=400,
                detail="Provide either a voice recording or transcript text to analyze.",
            )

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
                    raise HTTPException(
                        status_code=503,
                        detail=f"Audio transcription requires live Gemini speech processing ({exc}). Please type or edit your answer instead.",
                    ) from exc

        if audio_bytes is not None and not transcript_text:
            audio_bytes = None
            raise HTTPException(
                status_code=503,
                detail="Voice audio transcription requires a configured GEMINI_API_KEY. Please type or edit your answer instead.",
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
