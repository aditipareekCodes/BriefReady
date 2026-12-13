import base64
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app.database import Base, get_db
from app.main import create_app
from app.models import ClientResponseRecord
from app.rate_limit import (
    auth_limiter,
    portal_auth_limiter,
    portal_read_limiter,
    portal_submit_limiter,
)
from app.schemas import GeminiClientVoiceOutput, GeminiFreelancerVoiceOutput, GeminiProposedQuestionItem


@pytest.fixture()
def voice_env(tmp_path):
    auth_limiter.reset()
    portal_read_limiter.reset()
    portal_auth_limiter.reset()
    portal_submit_limiter.reset()

    db_file = tmp_path / "test_voice.db"
    engine = create_engine(f"sqlite:///{db_file}", connect_args={"check_same_thread": False})
    TestingSessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    Base.metadata.create_all(bind=engine)

    app = create_app()

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as tc:
        reg = tc.post(
            "/api/auth/register",
            json={
                "fullName": "Aarav Deshmukh",
                "email": "aarav@voice.test",
                "password": "StrongPassword123!",
                "confirmPassword": "StrongPassword123!",
                "studioName": "Sahyadri Studio",
            },
        )
        assert reg.status_code == 201
        tc.headers.update({"X-CSRF-Token": reg.json()["csrfToken"]})
        yield tc, TestingSessionLocal


def _create_brief_and_invite(tc: TestClient):
    create_res = tc.post(
        "/api/briefs/analyze",
        json={
            "name": "Pune Artisans Storefront",
            "clientName": "Meera Kulkarni",
            "rawClientRequest": (
                "We need an online store for handcrafted pottery. "
                "Customers should browse products and add items to cart. "
                "We want simple login and easy payments, plus maybe order updates."
            ),
            "mode": "demo",
        },
    )
    assert create_res.status_code == 201
    brief = create_res.json()

    inv_res = tc.post(
        f"/api/briefs/{brief['id']}/invitations",
        json={
            "clientEmail": "meera@pottery.test",
            "expiresInDays": 14,
            "requireEmailOtp": False,
            "includeBlueprint": False,
            "mode": "demo",
        },
    )
    assert inv_res.status_code == 201
    inv_data = inv_res.json()
    return brief, inv_data["invitationToken"], inv_data["accessCode"], inv_data["invitation"]


def test_freelancer_voice_extraction_requires_approval_before_saving(voice_env):
    tc, _ = voice_env
    brief, _, _, _ = _create_brief_and_invite(tc)
    initial_q_count = len(brief["questions"])

    extract_res = tc.post(
        f"/api/briefs/{brief['id']}/voice/questions",
        json={
            "transcriptOverride": (
                "I think we should ask the client whether they need Google login, "
                "guest checkout, and order tracking."
            ),
            "preferredLanguage": "en",
            "mode": "demo",
        },
    )
    assert extract_res.status_code == 200
    extracted = extract_res.json()
    assert extracted["detectedLanguage"] == "en"
    assert extracted["transcriptConfidence"] == "clear"
    assert len(extracted["proposedQuestions"]) >= 3

    # Verify questions were NOT automatically saved yet
    brief_check = tc.get(f"/api/briefs/{brief['id']}").json()
    assert len(brief_check["questions"]) == initial_q_count

    # Approve only the first two edited suggestions
    chosen = extracted["proposedQuestions"][:2]
    approve_res = tc.post(
        f"/api/briefs/{brief['id']}/voice/questions/approve",
        json={
            "voiceTranscript": extracted["originalTranscript"],
            "questions": [
                {
                    "question": chosen[0]["question"] + " (MVP)",
                    "whyItMatters": chosen[0]["whyItMatters"],
                    "affectedRequirement": chosen[0]["affectedRequirement"],
                    "priority": chosen[0]["priority"],
                    "suggestedChoices": chosen[0]["suggestedChoices"],
                    "voiceTranscript": extracted["originalTranscript"],
                    "sourceMode": "voice_approved",
                },
                {
                    "question": chosen[1]["question"],
                    "whyItMatters": chosen[1]["whyItMatters"],
                    "affectedRequirement": chosen[1]["affectedRequirement"],
                    "priority": chosen[1]["priority"],
                    "suggestedChoices": chosen[1]["suggestedChoices"],
                    "voiceTranscript": extracted["originalTranscript"],
                    "sourceMode": "voice_approved",
                },
            ],
        },
    )
    assert approve_res.status_code == 200
    updated_brief = approve_res.json()
    assert len(updated_brief["questions"]) == initial_q_count + 2
    voice_qs = [q for q in updated_brief["questions"] if q.get("sourceMode") == "voice_approved"]
    assert len(voice_qs) == 2
    assert voice_qs[0]["voiceTranscript"] == extracted["originalTranscript"]


def test_audio_upload_validation_and_mocked_gemini_audio_discard(voice_env):
    tc, SessionLocal = voice_env
    brief, token, access_code, inv = _create_brief_and_invite(tc)
    q_id = inv["questions"][0]["id"]

    # Reject unsupported MIME
    bad_mime = tc.post(
        f"/api/briefs/{brief['id']}/voice/questions",
        json={
            "audioBase64": base64.b64encode(b"fake").decode(),
            "mimeType": "application/pdf",
            "durationSeconds": 5,
        },
    )
    assert bad_mime.status_code == 415  # Unsupported Media Type
    assert bad_mime.json()["error"] == "audio_unsupported_type"

    # Reject excessive duration (>120s)
    bad_dur = tc.post(
        f"/api/briefs/{brief['id']}/voice/questions",
        json={
            "audioBase64": base64.b64encode(b"fake").decode(),
            "mimeType": "audio/webm",
            "durationSeconds": 185,
        },
    )
    assert bad_dur.status_code in (400, 422)

    # Reject >10 MB payload
    huge_bytes = b"a" * (10 * 1024 * 1024 + 32)
    too_big = tc.post(
        f"/api/briefs/{brief['id']}/voice/questions",
        json={
            "audioBase64": base64.b64encode(huge_bytes).decode(),
            "mimeType": "audio/webm",
            "durationSeconds": 20,
        },
    )
    assert too_big.status_code == 413

    # Test mocked Gemini binary audio transcription for Freelancer & Client (audio bytes never stored)
    sample_audio_b64 = base64.b64encode(b"RIFF\x00\x00\x00\x00WAVEfmt ").decode()
    with patch(
        "app.services.gemini_service.GeminiService.analyze_freelancer_voice",
        return_value=GeminiFreelancerVoiceOutput(
            original_transcript="क्या हमें Google Login और OTP चाहिए?",
            english_translation="Should we include Google Login and OTP?",
            detected_language="hi-en",
            transcript_confidence="clear",
            proposed_questions=[
                GeminiProposedQuestionItem(
                    question="Do users need Google Login and OTP sign-in?",
                    why_it_matters="Defines authentication scope.",
                    affected_requirement="User Authentication",
                    priority="high",
                    suggested_choices=["Google Login + OTP", "Email + Password only"],
                )
            ],
        ),
    ):
        ok_f_voice = tc.post(
            f"/api/briefs/{brief['id']}/voice/questions",
            json={
                "audioBase64": sample_audio_b64,
                "mimeType": "audio/wav",
                "durationSeconds": 6,
                "preferredLanguage": "hi",
                "mode": "gemini",
            },
        )
        assert ok_f_voice.status_code == 200
        assert ok_f_voice.json()["detectedLanguage"] == "hi-en"

    with patch(
        "app.services.gemini_service.GeminiService.transcribe_and_extract_client_voice",
        return_value=GeminiClientVoiceOutput(
            original_transcript="मला guest checkout आणि order tracking हवे आहे",
            english_translation="I need guest checkout and order tracking",
            detected_language="mr-en",
            transcript_confidence="clear",
            extracted_requirement="Guest checkout and customer order tracking required",
            matched_options=[],
        ),
    ):
        ok_c_voice = tc.post(
            f"/api/client-portal/{token}/voice-answer",
            json={
                "accessCode": access_code,
                "questionId": q_id,
                "audioBase64": sample_audio_b64,
                "mimeType": "audio/wav",
                "durationSeconds": 8,
                "preferredLanguage": "mr",
                "mode": "gemini",
            },
        )
        assert ok_c_voice.status_code == 200
        cdata = ok_c_voice.json()
        assert cdata["detectedLanguage"] == "mr-en"
        assert cdata["originalTranscript"] == "मला guest checkout आणि order tracking हवे आहे"
        assert cdata["englishTranslation"] == "I need guest checkout and order tracking"
        assert cdata["needsRetry"] is False

    # Verify DB has zero audio columns or raw base64 stored
    cols = {c.name for c in ClientResponseRecord.__table__.columns}
    assert "audio_base64" not in cols
    assert "audio_bytes" not in cols


def test_multilingual_draft_edit_resume_and_unclear_speech_blocks_clarity_confirmation(voice_env):
    tc, SessionLocal = voice_env
    brief, token, access_code, inv = _create_brief_and_invite(tc)

    questions = inv["questions"]
    assert len(questions) >= 2
    q0 = questions[0]
    q1 = questions[1]

    # 1) Hindi/Hinglish clear voice answer + user transcript edit
    hi_voice = tc.post(
        f"/api/client-portal/{token}/voice-answer",
        json={
            "accessCode": access_code,
            "questionId": q0["id"],
            "transcriptOverride": "हमें गूगल लॉगिन और मोबाइल ओटीपी दोनों चाहिए",
            "preferredLanguage": "hi",
            "mode": "demo",
        },
    )
    assert hi_voice.status_code == 200
    hi_res = hi_voice.json()
    assert hi_res["detectedLanguage"] == "hi"
    assert hi_res["transcriptConfidence"] == "clear"
    assert "Google login" in hi_res["englishTranslation"]

    # 2) Unclear / inaudible speech answer on q1
    unclear_voice = tc.post(
        f"/api/client-portal/{token}/voice-answer",
        json={
            "accessCode": access_code,
            "questionId": q1["id"],
            "transcriptOverride": "[inaudible] ???",
            "preferredLanguage": "mr",
            "mode": "demo",
        },
    )
    assert unclear_voice.status_code == 200
    u_res = unclear_voice.json()
    assert u_res["transcriptConfidence"] == "unclear"
    assert u_res["needsRetry"] is True
    assert u_res["extractedRequirement"] is None

    # Save draft in Marathi with conversational mode enabled + edited q0 translation
    save_draft = tc.post(
        f"/api/client-portal/{token}/save-draft",
        json={
            "accessCode": access_code,
            "preferredLanguage": "mr",
            "conversationalMode": True,
            "responses": [
                {
                    "questionId": q0["id"],
                    "selectedOptions": [],
                    "textAnswer": "Google login and mobile OTP login are required",
                    "inputMode": "voice",
                    "detectedLanguage": hi_res["detectedLanguage"],
                    "preferredLanguage": "hi",
                    "originalTranscript": hi_res["originalTranscript"],
                    "englishTranslation": "Google login and mobile OTP login are required",
                    "transcriptConfidence": "clear",
                    "voiceExtractedRequirement": hi_res["extractedRequirement"],
                    "userEditedTranscript": True,
                },
                {
                    "questionId": q1["id"],
                    "selectedOptions": [],
                    "textAnswer": u_res["originalTranscript"],
                    "inputMode": "voice",
                    "detectedLanguage": "mr",
                    "preferredLanguage": "mr",
                    "originalTranscript": u_res["originalTranscript"],
                    "englishTranslation": u_res["englishTranslation"],
                    "transcriptConfidence": "unclear",
                    "userEditedTranscript": False,
                },
            ],
            "featurePriorities": [
                {"id": fp["id"], "clientPriority": fp["suggestedPriority"]}
                for fp in inv["featurePriorities"]
            ],
        },
    )
    assert save_draft.status_code == 200
    assert save_draft.json()["answeredQuestions"] == 2

    # Resume draft via verify and verify multilingual metadata & conversational mode restored
    resumed = tc.post(
        f"/api/client-portal/{token}/verify",
        json={"accessCode": access_code},
    )
    assert resumed.status_code == 200
    resumed_data = resumed.json()
    assert resumed_data["preferredLanguage"] == "mr"
    assert resumed_data["conversationalMode"] is True
    r0 = next(r for r in resumed_data["existingResponses"] if r["questionId"] == q0["id"])
    assert r0["originalTranscript"] == hi_res["originalTranscript"]
    assert r0["userEditedTranscript"] is True

    # Submit questionnaire and confirm Clarity Loop blocks unclear voice answer q1 from becoming confirmed/clarified
    submit_res = tc.post(
        f"/api/client-portal/{token}/submit",
        json={
            "accessCode": access_code,
            "preferredLanguage": "mr",
            "conversationalMode": True,
            "responses": resumed_data["existingResponses"],
            "featurePriorities": [
                {"id": fp["id"], "clientPriority": fp["suggestedPriority"]}
                for fp in inv["featurePriorities"]
            ],
            "additionalFeatures": [],
            "budgetPreference": {
                "approximateBudget": "$10,000 - $20,000",
                "budgetFlexibility": "somewhat_flexible",
                "preferredTimeline": "1-2 months",
                "willingToPhase": "yes",
                "essentialOverOptional": "yes",
            },
            "mode": "demo",
        },
    )
    assert submit_res.status_code == 200

    # Inspect DB / Clarity dashboard to confirm unclear voice answer is held as still_unclear
    clarity = tc.get(f"/api/briefs/{brief['id']}/clarity-loop").json()
    if q1.get("linkedRequirementId"):
        rec = next(
            (item for item in clarity["requirements"] if item["requirementId"] == q1["linkedRequirementId"]),
            None,
        )
        assert rec is not None
        assert rec["currentStatus"] == "still_unclear"
        assert rec["manualReviewFlagged"] is True


def test_conversational_mode_follow_up_and_security_isolation(voice_env):
    tc, _ = voice_env
    brief, token, access_code, inv = _create_brief_and_invite(tc)
    q_id = inv["questions"][0]["id"]

    # Wrong access code must fail with 401
    unauth_voice = tc.post(
        f"/api/client-portal/{token}/voice-answer",
        json={
            "accessCode": "BAD999",
            "questionId": q_id,
            "transcriptOverride": "We want Stripe payment",
            "preferredLanguage": "en",
        },
    )
    assert unauth_voice.status_code == 401

    # Vague response triggers 1 concise Hindi follow-up, never infinite loops
    first_step = tc.post(
        f"/api/client-portal/{token}/conversational/next",
        json={
            "accessCode": access_code,
            "currentQuestionId": q_id,
            "response": {
                "questionId": q_id,
                "selectedOptions": [],
                "textAnswer": "not sure yet",
            },
            "preferredLanguage": "hi",
            "followUpCountForQuestion": 0,
            "mode": "demo",
        },
    )
    assert first_step.status_code == 200
    assert first_step.json()["needsFollowUp"] is True
    assert first_step.json()["resolutionStatus"] == "needs_follow_up"

    second_step = tc.post(
        f"/api/client-portal/{token}/conversational/next",
        json={
            "accessCode": access_code,
            "currentQuestionId": q_id,
            "response": {
                "questionId": q_id,
                "selectedOptions": [],
                "textAnswer": "not sure yet",
            },
            "preferredLanguage": "hi",
            "followUpCountForQuestion": 1,
            "mode": "demo",
        },
    )
    assert second_step.status_code == 200
    assert second_step.json()["needsFollowUp"] is False
    assert second_step.json()["resolutionStatus"] == "resolved"

    # Cross-account isolation: register a second freelancer and confirm they cannot access brief 1 voice endpoints
    reg2 = tc.post(
        "/api/auth/register",
        json={
            "fullName": "Other Freelancer",
            "email": "other@voice.test",
            "password": "StrongPassword123!",
            "confirmPassword": "StrongPassword123!",
        },
    )
    assert reg2.status_code == 201
    tc.headers.update({"X-CSRF-Token": reg2.json()["csrfToken"]})

    cross_access = tc.post(
        f"/api/briefs/{brief['id']}/voice/questions",
        json={"transcriptOverride": "Ask about billing", "mode": "demo"},
    )
    assert cross_access.status_code == 403
