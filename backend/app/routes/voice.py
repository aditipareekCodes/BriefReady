import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from ..auth_deps import get_current_freelancer, get_owned_brief_or_404
from ..database import get_db
from ..exceptions import EntityNotFoundError
from ..models import BriefRecord, FreelancerRecord, QuestionRecord
from ..rate_limit import get_client_ip, portal_read_limiter, portal_submit_limiter
from ..schemas import (
    ApproveVoiceQuestionsRequest,
    ClientVoiceAnswerRequest,
    ClientVoiceAnswerResponse,
    ConversationalNextRequest,
    ConversationalNextResponse,
    FreelancerVoiceQuestionsRequest,
    FreelancerVoiceQuestionsResponse,
    ProjectBriefSchema,
)
from ..services.gemini_service import GeminiService
from ..services.mapper import brief_record_to_schema
from ..services.voice_service import VoiceService
from .portal import _resolve_invitation, _verify_access_and_otp

router = APIRouter(prefix="/api", tags=["voice-multilingual"])


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _uid(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


def _get_voice_service() -> VoiceService:
    return VoiceService(GeminiService())


# --- Freelancer Voice-to-Questionnaire Routes (Authenticated + Isolated Workspace) ---
@router.post("/briefs/{brief_id}/voice/questions", response_model=FreelancerVoiceQuestionsResponse)
def extract_questions_from_freelancer_voice(
    brief_id: str,
    payload: FreelancerVoiceQuestionsRequest,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> FreelancerVoiceQuestionsResponse:
    """
    Transcribe freelancer speech (audio discarded immediately after processing) or re-analyze
    edited transcript, and return proposed structured questions for review.
    Does NOT save or send any questions until explicitly approved.
    """
    record = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    summary_context = (
        f"Summary: {record.raw_client_request[:500]}\n"
        f"Existing questions count: {len(record.questions)}"
    )
    voice_service = _get_voice_service()
    return voice_service.analyze_freelancer_voice(
        project_name=record.name,
        project_summary=summary_context,
        payload=payload,
    )


@router.post("/briefs/{brief_id}/voice/questions/approve", response_model=ProjectBriefSchema)
def approve_freelancer_voice_questions(
    brief_id: str,
    payload: ApproveVoiceQuestionsRequest,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ProjectBriefSchema:
    """Save only freelancer-reviewed and approved voice-generated questions into the brief."""
    record = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    transcript = payload.voice_transcript.strip()
    for q_in in payload.questions:
        record.questions.append(
            QuestionRecord(
                id=_uid("q"),
                brief_id=brief_id,
                question=q_in.question.strip(),
                why_it_matters=q_in.why_it_matters.strip(),
                affected_requirement=q_in.affected_requirement.strip(),
                priority=q_in.priority,
                suggested_choices_json=list(q_in.suggested_choices or []),
                status="pending",
                voice_transcript=transcript,
                source_mode="voice_approved",
            )
        )
    record.updated_at = _now_iso()
    db.commit()
    db.refresh(record)
    return brief_record_to_schema(record)


# --- Public Client Portal Voice & Conversational Routes (Token + Access Code Protected) ---
@router.post("/client-portal/{token}/voice-answer", response_model=ClientVoiceAnswerResponse)
def transcribe_client_voice_answer(
    token: str,
    payload: ClientVoiceAnswerRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> ClientVoiceAnswerResponse:
    """
    Transcribe and translate client spoken answer (English, Hindi, Marathi, or mixed speech)
    or analyze an edited transcript, returning editable original + English translation without
    auto-confirming unclear speech. Audio bytes are discarded immediately after processing.
    """
    portal_submit_limiter.check(f"voice:{get_client_ip(request)}:{token[:8]}")
    inv = _resolve_invitation(db, token)
    _verify_access_and_otp(db, inv, payload.access_code, payload.otp_code)

    q_rec = next((q for q in inv.questions if q.id == payload.question_id), None)
    if q_rec is None:
        raise EntityNotFoundError("QuestionnaireQuestion", payload.question_id)

    effective_q_text = payload.question_text.strip() or q_rec.prompt
    effective_opts = payload.question_options or [opt.label for opt in q_rec.options]

    enriched = ClientVoiceAnswerRequest(
        access_code=payload.access_code,
        otp_code=payload.otp_code,
        question_id=payload.question_id,
        question_text=effective_q_text,
        question_options=effective_opts,
        audio_base64=payload.audio_base64,
        mime_type=payload.mime_type,
        duration_seconds=payload.duration_seconds,
        transcript_override=payload.transcript_override,
        english_translation_override=payload.english_translation_override,
        preferred_language=payload.preferred_language,
        mode=payload.mode,
    )
    voice_service = _get_voice_service()
    return voice_service.transcribe_client_voice_answer(payload=enriched)


@router.post("/client-portal/{token}/conversational/next", response_model=ConversationalNextResponse)
def evaluate_conversational_step(
    token: str,
    payload: ConversationalNextRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> ConversationalNextResponse:
    """
    Evaluate a client's single-question response in Conversational Mode to decide whether
    one concise follow-up question is helpful or if the response is ready to advance.
    """
    portal_read_limiter.check(f"conv:{get_client_ip(request)}:{token[:8]}")
    inv = _resolve_invitation(db, token)
    _verify_access_and_otp(db, inv, payload.access_code, payload.otp_code)

    q_rec = next((q for q in inv.questions if q.id == payload.current_question_id), None)
    if q_rec is None:
        raise EntityNotFoundError("QuestionnaireQuestion", payload.current_question_id)

    voice_service = _get_voice_service()
    return voice_service.evaluate_conversational_next(
        question_prompt=q_rec.prompt,
        available_options=[opt.label for opt in q_rec.options],
        response=payload.response,
        preferred_language=payload.preferred_language,
        follow_up_count_for_question=payload.follow_up_count_for_question,
        mode=payload.mode,
    )
