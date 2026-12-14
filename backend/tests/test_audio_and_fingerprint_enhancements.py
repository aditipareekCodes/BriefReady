"""
Comprehensive regression tests for Tasks 1, 2, and 3:
- Meeting Copilot audio upload & transcription pipeline (formats, validation, errors, duplicates,
  Gemini extraction incl. risk/dependency, retry, cross-account isolation, persistence).
- Client Questionnaire voice & audio upload (invited client access, expired/revoked rejection,
  per-question isolation, multilingual en/hi/mr/mixed preservation, draft & final submit, AI key secrecy).
- Digital Fingerprint interactive verification & Test Integrity demo (SHA-256 canonical serialization,
  tampering detection, draft vs approved distinction, audit trail + last_verified_at, version preservation,
  non-mutating Test Integrity comparison, cross-account authorization).
"""
import io
import json
import struct
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app.config import Settings
from app.database import Base, get_db
from app.exceptions import GeminiAPIError, GeminiUnavailableError
from app.main import create_app
from app.models import (
    ApprovedBriefVersionRecord,
    BriefRecord,
    ClientInvitationRecord,
    ClientResponseRecord,
    SecurityAuditLogRecord,
)
from app.rate_limit import (
    ai_analysis_limiter,
    auth_limiter,
    meeting_mutation_limiter,
    portal_auth_limiter,
    portal_read_limiter,
    portal_submit_limiter,
)
from app.schemas import GeminiClientVoiceOutput, GeminiMeetingCopilotOutput, GeminiMeetingSuggestionItem, GeminiMeetingTranscriptionOutput
from app.services.agreement_service import AgreementService, compute_canonical_sha256

NOW = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
GEMINI_KEY = "AIzaTestFakeKeyNotReal999"
GEMINI_ON = Settings(_env_file=None, gemini_api_key=GEMINI_KEY, openai_api_key="")
GEMINI_OFF = Settings(_env_file=None, gemini_api_key="", openai_api_key="")
WHISPER_ON = Settings(_env_file=None, gemini_api_key="", openai_api_key="sk-test-whisper-999")


def _wav(seconds: float = 0.25, rate: int = 8000) -> bytes:
    data = b"\x01\x00" * int(seconds * rate)
    header = b"RIFF" + struct.pack("<I", 36 + len(data)) + b"WAVE"
    fmt = b"fmt " + struct.pack("<IHHIIHH", 16, 1, 1, rate, rate * 2, 2, 16)
    return header + fmt + b"data" + struct.pack("<I", len(data)) + data


SAMPLES = {
    "call.mp3": ("audio/mpeg", b"ID3\x04\x00\x00\x00\x00\x00\x00" + b"\xff\xfb\x90\x00" * 64),
    "call.wav": ("audio/wav", _wav()),
    "call.m4a": ("audio/mp4", b"\x00\x00\x00\x20ftypM4A \x00\x00\x00\x00" + b"\x00" * 64),
    "call.webm": ("audio/webm", b"\x1a\x45\xdf\xa3" + b"\x00" * 64),
    "call.ogg": ("audio/ogg", b"OggS" + b"\x00" * 64),
}


@pytest.fixture()
def env_clients(tmp_path):
    for lim in (auth_limiter, portal_read_limiter, portal_auth_limiter, portal_submit_limiter, meeting_mutation_limiter, ai_analysis_limiter):
        lim.reset()
    engine = create_engine(f"sqlite:///{tmp_path / 'enhancements.db'}", connect_args={"check_same_thread": False})
    Session = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    Base.metadata.create_all(bind=engine)
    app = create_app()

    def override_get_db():
        db = Session()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db

    def _new_authed(email: str, name: str) -> TestClient:
        tc = TestClient(app)
        res = tc.post(
            "/api/auth/register",
            json={
                "fullName": name,
                "email": email,
                "password": "StrongPassword123!",
                "confirmPassword": "StrongPassword123!",
            },
        )
        assert res.status_code == 201, res.text
        tc.headers.update({"X-CSRF-Token": res.json()["csrfToken"]})
        return tc

    with _new_authed("owner1@briefready.test", "Aarav Freelancer") as owner, _new_authed(
        "other@briefready.test", "Intruder Account"
    ) as stranger:
        brief_res = owner.post(
            "/api/briefs/analyze",
            json={
                "name": "Clinic Booking Web App",
                "clientName": "Dr. Sharma",
                "clientEmail": "client@clinic.test",
                "rawClientRequest": (
                    "Need a patient appointment booking web app with Razorpay payment, SMS notifications, "
                    "budget Rs 50,000 and launch in 6 weeks."
                ),
                "mode": "demo",
            },
        )
        assert brief_res.status_code in (200, 201), brief_res.text
        bid = brief_res.json()["id"]

        mtg_res = owner.post(
            f"/api/briefs/{bid}/meetings/uploads",
            json={
                "title": "Clarification Recording",
                "meetingDate": NOW,
                "durationMinutes": 30,
                "attendees": [{"email": "client@clinic.test", "name": "Dr. Sharma"}],
            },
        )
        assert mtg_res.status_code == 201, mtg_res.text
        mid = mtg_res.json()["id"]

        inv_res = owner.post(f"/api/briefs/{bid}/invitations", json={"expiryDays": 7})
        assert inv_res.status_code == 201, inv_res.text
        inv = inv_res.json()

        with TestClient(app) as anon:
            yield {
                "owner": owner,
                "stranger": stranger,
                "anon": anon,
                "Session": Session,
                "bid": bid,
                "mid": mid,
                "inv": inv,
                "brief": brief_res.json(),
            }


# ---------------------------------------------------------------------------
# TASK 1: Meeting Copilot Audio Upload & Transcription Tests
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("filename,pair", list(SAMPLES.items()))
def test_meeting_audio_valid_formats_and_persistence(env_clients, filename, pair):
    owner, bid, mid = env_clients["owner"], env_clients["bid"], env_clients["mid"]
    mime, raw = pair

    transcript_text = (
        "Client: Let's finalize Razorpay checkout for patient fees.\n"
        "Client: We must also add SMS reminders, which could delay launch.\n"
        "Dev: SMS depends on DLT sender registration approval."
    )
    mocked_tx = GeminiMeetingTranscriptionOutput(
        transcript=transcript_text,
        detected_language="en",
        confidence="clear",
    )
    mocked_analysis = GeminiMeetingCopilotOutput(
        summary="Agreed on Razorpay checkout; flagged SMS DLT dependency and timeline risk.",
        suggestions=[
            GeminiMeetingSuggestionItem(
                suggestion_type="decision",
                classification="agreed",
                confirmation_status="confirmed",
                title="Finalize Razorpay checkout",
                detail="Client confirmed using Razorpay for patient fees.",
                transcript_quote="Let's finalize Razorpay checkout for patient fees.",
                confidence=0.95,
                reason="Explicitly agreed in recording.",
            ),
            GeminiMeetingSuggestionItem(
                suggestion_type="risk",
                classification="discussed",
                title="SMS reminders may delay launch",
                detail="Adding SMS reminders poses a schedule risk.",
                transcript_quote="We must also add SMS reminders, which could delay launch.",
                confidence=0.88,
                reason="Explicit delay risk mentioned.",
            ),
            GeminiMeetingSuggestionItem(
                suggestion_type="dependency",
                classification="discussed",
                title="DLT sender approval dependency",
                detail="SMS feature depends on DLT sender registration approval.",
                transcript_quote="SMS depends on DLT sender registration approval.",
                confidence=0.91,
                reason="External regulatory dependency.",
            ),
        ],
    )

    with (
        patch("app.services.meeting_copilot_service.get_settings", return_value=GEMINI_ON),
        patch("app.services.gemini_service.get_settings", return_value=GEMINI_ON),
        patch("app.services.gemini_service.GeminiService.transcribe_meeting_audio", return_value=mocked_tx),
        patch("app.services.gemini_service.GeminiService.analyze_meeting_transcript", return_value=mocked_analysis),
    ):
        res = owner.post(
            f"/api/briefs/{bid}/meetings/{mid}/copilot/transcripts/audio",
            files={"file": (filename, io.BytesIO(raw), mime)},
            data={"consent_obtained": "true", "confidentiality_acknowledged": "true", "language": "en"},
        )
    assert res.status_code == 202, res.text
    tid = res.json()["id"]

    # Refresh / re-fetch detail to verify completed processing + persistence + risk/dependency categories
    detail_res = owner.get(f"/api/briefs/{bid}/meetings/{mid}/copilot/transcripts/{tid}")
    assert detail_res.status_code == 200, detail_res.text
    detail = detail_res.json()
    assert detail["processingStatus"] == "ready_for_review", detail.get("errorMessage")
    assert detail["transcriptionProvider"] == "gemini"
    assert detail["hasTimestamps"] is False
    assert detail["rawTranscript"] == transcript_text
    assert detail["summary"].startswith("Agreed on Razorpay checkout")
    cats = {i["category"] for i in detail["items"]}
    assert {"decision", "risk", "dependency"}.issubset(cats)


def test_meeting_audio_duplicate_submission_prevented_and_retry_works(env_clients):
    owner, bid, mid = env_clients["owner"], env_clients["bid"], env_clients["mid"]
    wav_bytes = _wav(0.3)

    # First upload fails due to transient timeout, storing transcript record in failed state
    with (
        patch("app.services.meeting_copilot_service.get_settings", return_value=GEMINI_ON),
        patch("app.services.gemini_service.get_settings", return_value=GEMINI_ON),
        patch(
            "app.services.gemini_service.GeminiService.transcribe_meeting_audio",
            side_effect=GeminiAPIError("504 Deadline Exceeded: request timed out"),
        ),
    ):
        fail_res = owner.post(
            f"/api/briefs/{bid}/meetings/{mid}/copilot/transcripts/audio",
            files={"file": ("retryable.wav", io.BytesIO(wav_bytes), "audio/wav")},
            data={"consent_obtained": "true", "confidentiality_acknowledged": "true"},
        )
    assert fail_res.status_code == 202
    failed_id = fail_res.json()["id"]
    failed = owner.get(f"/api/briefs/{bid}/meetings/{mid}/copilot/transcripts/{failed_id}/status").json()
    assert failed["processingStatus"] == "failed"
    assert failed["errorCode"] == "transcription_timeout"
    assert failed["canRetry"] is True
    assert failed["retryRequiresFile"] is True

    # Retry on that same transcript record succeeds without creating a duplicate record
    mocked_tx = GeminiMeetingTranscriptionOutput(
        transcript="Client: Please send the revised timeline tomorrow.",
        detected_language="en",
        confidence="clear",
    )
    with (
        patch("app.services.meeting_copilot_service.get_settings", return_value=GEMINI_ON),
        patch("app.services.gemini_service.get_settings", return_value=GEMINI_ON),
        patch("app.services.gemini_service.GeminiService.transcribe_meeting_audio", return_value=mocked_tx),
    ):
        retry_res = owner.post(
            f"/api/briefs/{bid}/meetings/{mid}/copilot/transcripts/{failed['id']}/retry",
            files={"file": ("retryable.wav", io.BytesIO(wav_bytes), "audio/wav")},
            data={"consent_obtained": "true"},
        )
    assert retry_res.status_code == 202, retry_res.text
    retried = owner.get(f"/api/briefs/{bid}/meetings/{mid}/copilot/transcripts/{failed['id']}/status").json()
    assert retried["id"] == failed["id"]
    assert retried["processingStatus"] == "ready_for_review"

    # Uploading the exact same audio bytes again as a new upload is rejected as duplicate
    with patch("app.services.meeting_copilot_service.get_settings", return_value=GEMINI_ON):
        dup_res = owner.post(
            f"/api/briefs/{bid}/meetings/{mid}/copilot/transcripts/audio",
            files={"file": ("retryable.wav", io.BytesIO(wav_bytes), "audio/wav")},
            data={"consent_obtained": "true", "confidentiality_acknowledged": "true"},
        )
    assert dup_res.status_code == 409
    assert dup_res.json()["error"] == "duplicate_audio_upload"


def test_meeting_audio_rejects_corrupt_empty_unsupported_oversize_and_error_codes(env_clients):
    owner, stranger, bid, mid = (
        env_clients["owner"],
        env_clients["stranger"],
        env_clients["bid"],
        env_clients["mid"],
    )

    with patch("app.services.meeting_copilot_service.get_settings", return_value=GEMINI_ON):
        # Empty file
        r_empty = owner.post(
            f"/api/briefs/{bid}/meetings/{mid}/copilot/transcripts/audio",
            files={"file": ("empty.wav", io.BytesIO(b""), "audio/wav")},
            data={"consent_obtained": "true", "confidentiality_acknowledged": "true"},
        )
        assert r_empty.status_code in (400, 415) and r_empty.json()["error"] == "audio_empty"

        # Corrupted WAV (valid RIFF+WAVE magic header >= 44 bytes, corrupted fmt chunk)
        corrupt_wav = b"RIFF\x24\x00\x00\x00WAVEfmt \x10\x00\x00\x00\x00\x00" + b"\xff" * 40
        r_corrupt = owner.post(
            f"/api/briefs/{bid}/meetings/{mid}/copilot/transcripts/audio",
            files={"file": ("broken.wav", io.BytesIO(corrupt_wav), "audio/wav")},
            data={"consent_obtained": "true", "confidentiality_acknowledged": "true"},
        )
        assert r_corrupt.status_code in (400, 415) and r_corrupt.json()["error"] in {"invalid_audio", "corrupt_audio_file"}

        # Unsupported extension / text spoofed as mp3
        r_bad = owner.post(
            f"/api/briefs/{bid}/meetings/{mid}/copilot/transcripts/audio",
            files={"file": ("notes.txt", io.BytesIO(b"hello world"), "text/plain")},
            data={"consent_obtained": "true", "confidentiality_acknowledged": "true"},
        )
        assert r_bad.status_code in (400, 415) and r_bad.json()["error"] in {"invalid_file_type", "audio_unsupported_type"}

        # Cross-account unauthorized access returns 403 or 404
        r_unauth = stranger.post(
            f"/api/briefs/{bid}/meetings/{mid}/copilot/transcripts/audio",
            files={"file": ("a.wav", io.BytesIO(_wav()), "audio/wav")},
            data={"consent_obtained": "true", "confidentiality_acknowledged": "true"},
        )
        assert r_unauth.status_code in (403, 404)

    # Oversized file against small limit
    with patch("app.routes.meetings.MAX_MEETING_AUDIO_BYTES", 64):
        r_big = owner.post(
            f"/api/briefs/{bid}/meetings/{mid}/copilot/transcripts/audio",
            files={"file": ("big.wav", io.BytesIO(_wav(0.5)), "audio/wav")},
            data={"consent_obtained": "true", "confidentiality_acknowledged": "true"},
        )
        assert r_big.status_code == 413 and r_big.json()["error"] in {"file_too_large", "audio_too_large"}

    # Missing provider credentials -> marks transcript failed with transcription_not_configured
    with patch("app.services.meeting_copilot_service.get_settings", return_value=GEMINI_OFF):
        r_nocred = owner.post(
            f"/api/briefs/{bid}/meetings/{mid}/copilot/transcripts/audio",
            files={"file": ("nocred.wav", io.BytesIO(_wav()), "audio/wav")},
            data={"consent_obtained": "true", "confidentiality_acknowledged": "true"},
        )
        assert r_nocred.status_code == 202
        st_nocred = owner.get(f"/api/briefs/{bid}/meetings/{mid}/copilot/transcripts/{r_nocred.json()['id']}/status").json()
        assert st_nocred["processingStatus"] == "failed"
        assert st_nocred["errorCode"] == "transcription_not_configured"

    # Invalid API key + rate limit + Whisper 429
    with (
        patch("app.services.meeting_copilot_service.get_settings", return_value=GEMINI_ON),
        patch("app.services.gemini_service.get_settings", return_value=GEMINI_ON),
        patch(
            "app.services.gemini_service.GeminiService.transcribe_meeting_audio",
            side_effect=GeminiAPIError("401 API_KEY_INVALID: API key not valid"),
        ),
    ):
        r_badkey = owner.post(
            f"/api/briefs/{bid}/meetings/{mid}/copilot/transcripts/audio",
            files={"file": ("badkey.wav", io.BytesIO(_wav()), "audio/wav")},
            data={"consent_obtained": "true", "confidentiality_acknowledged": "true"},
        )
        assert r_badkey.status_code == 202
        st_badkey = owner.get(f"/api/briefs/{bid}/meetings/{mid}/copilot/transcripts/{r_badkey.json()['id']}/status").json()
        assert st_badkey["errorCode"] in {"transcription_auth_failed", "provider_auth_failed"}

    class _RateLimitedWhisper:
        def __init__(self, *a, **kw): pass
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def post(self, *a, **kw):
            req = httpx.Request("POST", "https://api.openai.com/v1/audio/transcriptions")
            return httpx.Response(429, request=req, json={"error": {"message": "Rate limit"}})

    with (
        patch("app.services.meeting_copilot_service.get_settings", return_value=WHISPER_ON),
        patch("app.services.meeting_copilot_service.httpx.Client", _RateLimitedWhisper),
    ):
        r_rl = owner.post(
            f"/api/briefs/{bid}/meetings/{mid}/copilot/transcripts/audio",
            files={"file": ("rl.wav", io.BytesIO(_wav()), "audio/wav")},
            data={"consent_obtained": "true", "confidentiality_acknowledged": "true"},
        )
        assert r_rl.status_code == 202
        st_rl = owner.get(f"/api/briefs/{bid}/meetings/{mid}/copilot/transcripts/{r_rl.json()['id']}/status").json()
        assert st_rl["errorCode"] in {"provider_rate_limited", "transcription_rate_limited"}


# ---------------------------------------------------------------------------
# TASK 2: Client Questionnaire Audio Upload & Voice Answers Tests
# ---------------------------------------------------------------------------


def test_client_portal_audio_upload_isolation_multilingual_draft_and_submit(env_clients):
    anon, inv, Session, brief = (
        env_clients["anon"],
        env_clients["inv"],
        env_clients["Session"],
        env_clients["brief"],
    )
    token, code = inv["invitationToken"], inv["accessCode"]

    portal_res = anon.post(f"/api/client-portal/{token}/verify", json={"accessCode": code})
    assert portal_res.status_code == 200, portal_res.text
    questions = portal_res.json()["questions"]
    assert len(questions) >= 2
    q1, q2 = questions[0], questions[1]

    # Answer 1: Hinglish mixed-language speech uploaded via multipart
    hinglish = "Mujhe website six weeks mein chahiye aur mera budget fifty thousand rupees hai."
    mock_out_q1 = GeminiClientVoiceOutput(
        original_transcript=hinglish,
        english_translation="I want the website within six weeks and my budget is fifty thousand rupees.",
        detected_language="hi-en",
        transcript_confidence="clear",
        confidence_reason="",
        extracted_requirement="Budget Rs 50,000, 6-week timeline",
        matched_options=[],
    )
    with (
        patch("app.routes.voice.get_settings", return_value=GEMINI_ON),
        patch("app.services.gemini_service.get_settings", return_value=GEMINI_ON),
        patch("app.services.voice_service.GeminiService.transcribe_and_extract_client_voice", return_value=mock_out_q1),
    ):
        up1 = anon.post(
            f"/api/client-portal/{token}/voice-answer/upload",
            files={"file": ("q1.mp3", io.BytesIO(SAMPLES["call.mp3"][1]), "audio/mpeg")},
            data={
                "access_code": code,
                "question_id": q1["id"],
                "question_text": q1["prompt"],
                "preferred_language": "auto",
                "duration_seconds": "5",
            },
        )
    assert up1.status_code == 200, up1.text
    d1 = up1.json()
    assert d1["originalTranscript"] == hinglish
    assert d1["detectedLanguage"] == "hi-en"
    assert GEMINI_KEY not in up1.text

    # Answer 2: Marathi speech uploaded for Q2; must NOT overwrite Q1
    marathi = "मला सर्व पेमेंट रिपोर्ट्स एक्सेलमध्ये हवे आहेत."
    mock_out_q2 = GeminiClientVoiceOutput(
        original_transcript=marathi,
        english_translation="I want all payment reports in Excel.",
        detected_language="mr",
        transcript_confidence="clear",
        confidence_reason="",
        extracted_requirement="Export payment reports as Excel",
        matched_options=[],
    )
    with (
        patch("app.routes.voice.get_settings", return_value=GEMINI_ON),
        patch("app.services.gemini_service.get_settings", return_value=GEMINI_ON),
        patch("app.services.voice_service.GeminiService.transcribe_and_extract_client_voice", return_value=mock_out_q2),
    ):
        up2 = anon.post(
            f"/api/client-portal/{token}/voice-answer/upload",
            files={"file": ("q2.m4a", io.BytesIO(SAMPLES["call.m4a"][1]), "audio/mp4")},
            data={
                "access_code": code,
                "question_id": q2["id"],
                "question_text": q2["prompt"],
                "preferred_language": "mr",
                "duration_seconds": "4",
            },
        )
    assert up2.status_code == 200, up2.text
    assert up2.json()["originalTranscript"] == marathi

    # Save edited answers as draft without auto-submitting
    edited_q1 = f"{hinglish} (UPI also needed)"
    draft_res = anon.post(
        f"/api/client-portal/{token}/save-draft",
        json={
            "accessCode": code,
            "preferredLanguage": "en",
            "responses": [
                {
                    "questionId": q1["id"],
                    "selectedOptions": [],
                    "textAnswer": edited_q1,
                    "inputMode": "voice",
                    "detectedLanguage": "hi-en",
                    "originalTranscript": hinglish,
                    "englishTranslation": d1["englishTranslation"],
                    "transcriptConfidence": "clear",
                    "userEditedTranscript": True,
                },
                {
                    "questionId": q2["id"],
                    "selectedOptions": [],
                    "textAnswer": marathi,
                    "inputMode": "voice",
                    "detectedLanguage": "mr",
                    "originalTranscript": marathi,
                    "englishTranslation": up2.json()["englishTranslation"],
                    "transcriptConfidence": "clear",
                    "userEditedTranscript": False,
                },
            ],
            "featurePriorities": [],
            "budgetPreference": {
                "approximateBudget": "50,000 INR",
                "budgetFlexibility": "somewhat_flexible",
                "preferredTimeline": "6 weeks",
                "willingToPhase": "open_to_it",
                "essentialOverOptional": "yes",
            },
        },
    )
    assert draft_res.status_code == 200, draft_res.text

    # Re-fetch portal confirms draft persisted per question & NOT submitted yet
    refetch = anon.post(f"/api/client-portal/{token}/verify", json={"accessCode": code}).json()
    assert refetch["status"] == "pending"
    by_qid = {r["questionId"]: r for r in refetch["existingResponses"]}
    assert by_qid[q1["id"]]["textAnswer"] == edited_q1
    assert by_qid[q2["id"]]["textAnswer"] == marathi

    # Final submit
    submit_res = anon.post(
        f"/api/client-portal/{token}/submit",
        json={
            "accessCode": code,
            "preferredLanguage": "en",
            "responses": refetch["existingResponses"],
            "featurePriorities": [],
            "additionalFeatures": [],
            "budgetPreference": {
                "approximateBudget": "50,000 INR",
                "budgetFlexibility": "somewhat_flexible",
                "preferredTimeline": "6 weeks",
                "willingToPhase": "open_to_it",
                "essentialOverOptional": "yes",
            },
            "mode": "demo",
        },
    )
    assert submit_res.status_code == 200, submit_res.text
    assert submit_res.json()["submitted"] is True

    with Session() as db:
        inv_rec = db.scalar(select(ClientInvitationRecord).where(ClientInvitationRecord.brief_id == brief["id"]))
        rows = db.scalars(
            select(ClientResponseRecord).where(ClientResponseRecord.invitation_id == inv_rec.id)
        ).all()
        assert {r.question_id for r in rows} >= {q1["id"], q2["id"]}


def test_client_portal_rejects_bad_code_expired_and_revoked_invitations(env_clients):
    anon, inv, Session = env_clients["anon"], env_clients["inv"], env_clients["Session"]
    token = inv["invitationToken"]

    with patch("app.routes.voice.get_settings", return_value=GEMINI_ON):
        bad_code = anon.post(
            f"/api/client-portal/{token}/voice-answer/upload",
            files={"file": ("a.wav", io.BytesIO(_wav()), "audio/wav")},
            data={"access_code": "WRONG1", "question_id": "q1", "preferred_language": "en"},
        )
        assert bad_code.status_code in (401, 403)

        # Revoke invitation
        with Session() as db:
            rec = db.scalar(select(ClientInvitationRecord).where(ClientInvitationRecord.brief_id == env_clients["bid"]))
            rec.status = "revoked"
            db.commit()
        revoked = anon.post(
            f"/api/client-portal/{token}/voice-answer/upload",
            files={"file": ("a.wav", io.BytesIO(_wav()), "audio/wav")},
            data={"access_code": inv["accessCode"], "question_id": "q1", "preferred_language": "en"},
        )
        assert revoked.status_code in (401, 403, 410)

        # Expired invitation
        with Session() as db:
            rec = db.scalar(select(ClientInvitationRecord).where(ClientInvitationRecord.brief_id == env_clients["bid"]))
            rec.status = "pending"
            rec.expires_at = (datetime.now(timezone.utc) - timedelta(days=2)).isoformat().replace("+00:00", "Z")
            db.commit()
        expired = anon.post(
            f"/api/client-portal/{token}/voice-answer/upload",
            files={"file": ("a.wav", io.BytesIO(_wav()), "audio/wav")},
            data={"access_code": inv["accessCode"], "question_id": "q1", "preferred_language": "en"},
        )
        assert expired.status_code in (401, 403, 410)


# ---------------------------------------------------------------------------
# TASK 3: Interactive Digital Fingerprint & Test Integrity Tests
# ---------------------------------------------------------------------------


def test_digital_fingerprint_verification_tampering_versions_and_test_integrity(env_clients):
    owner, stranger, bid, Session = (
        env_clients["owner"],
        env_clients["stranger"],
        env_clients["bid"],
        env_clients["Session"],
    )

    # Create draft v1
    v1_res = owner.post(f"/api/briefs/{bid}/agreements/versions", json={"changeSummary": "Initial scope"})
    assert v1_res.status_code == 201, v1_res.text
    v1 = v1_res.json()
    assert v1["status"] == "pending_signatures"
    assert len(v1["sha256Hash"]) == 64

    # Deterministic canonical serialization check
    assert compute_canonical_sha256(v1["canonicalSnapshot"]) == v1["sha256Hash"]
    mutated_copy = dict(v1["canonicalSnapshot"])
    mutated_copy["budgetRange"] = "Rs 60,000"
    assert compute_canonical_sha256(mutated_copy) != v1["sha256Hash"]

    # Draft verification clarifies draft status (not marked mutually approved)
    draft_verify = owner.post(f"/api/briefs/{bid}/agreements/{v1['id']}/verify")
    assert draft_verify.status_code == 200, draft_verify.text
    dv = draft_verify.json()
    assert dv["integrityValid"] is True
    assert dv["agreementStatus"] == "pending_signatures"
    assert dv["lastVerifiedAt"] is not None

    # Record both freelancer and client approvals so v1 becomes mutually approved
    with Session() as db:
        brief_rec = db.get(BriefRecord, bid)
        ver_rec = db.get(ApprovedBriefVersionRecord, v1["id"])
        AgreementService.record_approval(
            db, brief=brief_rec, version=ver_rec, user_id=brief_rec.freelancer_id, user_role="freelancer", actor_name="Aarav Freelancer"
        )
        AgreementService.record_approval(
            db, brief=brief_rec, version=ver_rec, user_id="client-dr-sharma", user_role="client", actor_name="Dr. Sharma"
        )

    approved_verify = owner.post(f"/api/briefs/{bid}/agreements/{v1['id']}/verify")
    assert approved_verify.status_code == 200
    av = approved_verify.json()
    assert av["integrityValid"] is True
    assert av["agreementStatus"] == "approved"
    assert av["storedHash"] == av["computedHash"] == v1["sha256Hash"]
    assert len(av["approvals"]) == 2

    # Interactive Test Integrity demo computes mismatch WITHOUT mutating the real agreement
    demo_res = owner.post(
        f"/api/briefs/{bid}/agreements/{v1['id']}/test-integrity",
        json={"budgetRange": "Rs 60,000"},
    )
    assert demo_res.status_code == 200, demo_res.text
    demo = demo_res.json()
    assert demo["isDemoTest"] is True
    assert demo["integrityValid"] is False
    assert demo["originalHash"] == v1["sha256Hash"]
    assert demo["modifiedHash"] != v1["sha256Hash"]
    assert "budgetRange" in demo["modifiedFields"]

    # Confirm real v1 stays completely untouched and still verifies cleanly
    after_demo_verify = owner.post(f"/api/briefs/{bid}/agreements/{v1['id']}/verify").json()
    assert after_demo_verify["integrityValid"] is True
    assert after_demo_verify["storedHash"] == v1["sha256Hash"]

    # New v2 created while preserving previously approved v1 intact
    v2 = owner.post(f"/api/briefs/{bid}/agreements/versions", json={"changeSummary": "Added Phase 2"}).json()
    assert v2["versionNumber"] == 2 and v2["id"] != v1["id"]
    versions = owner.get(f"/api/briefs/{bid}/agreements").json()
    v1_after = next(x for x in versions if x["id"] == v1["id"])
    assert v1_after["status"] == "approved"
    assert v1_after["sha256Hash"] == v1["sha256Hash"]
    assert v1_after["lastVerifiedAt"] is not None

    # Cross-account access rejected (403)
    assert stranger.post(f"/api/briefs/{bid}/agreements/{v1['id']}/verify").status_code == 403
    assert stranger.post(
        f"/api/briefs/{bid}/agreements/{v1['id']}/test-integrity", json={"budgetRange": "Rs 99,000"}
    ).status_code == 403

    # Simulate direct DB tampering of v1 snapshot -> verification MUST detect mismatch and log audit event
    with Session() as db:
        ver_rec = db.get(ApprovedBriefVersionRecord, v1["id"])
        snap = dict(ver_rec.canonical_snapshot_json)
        snap["budgetRange"] = "TAMPERED_BUDGET"
        ver_rec.canonical_snapshot_json = snap
        db.commit()

    tamper_res = owner.post(f"/api/briefs/{bid}/agreements/{v1['id']}/verify")
    assert tamper_res.status_code == 200
    tamper = tamper_res.json()
    assert tamper["integrityValid"] is False
    assert tamper["storedHash"] == v1["sha256Hash"]
    assert tamper["computedHash"] != tamper["storedHash"]

    with Session() as db:
        verified_audits = db.scalars(
            select(SecurityAuditLogRecord).where(SecurityAuditLogRecord.event_type == "agreement_integrity_verified")
        ).all()
        mismatch_audits = db.scalars(
            select(SecurityAuditLogRecord).where(SecurityAuditLogRecord.event_type == "agreement_integrity_mismatch")
        ).all()
        assert len(verified_audits) >= 3
        assert len(mismatch_audits) >= 1
