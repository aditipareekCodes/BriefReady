"""
Audio-answer upload (multipart) + voice capability tests.

Gemini transcription itself is mocked (no GEMINI_API_KEY is available in CI); everything else — multipart
parsing, size/type/magic-byte validation, access-code checks and response shape — runs for real.
"""
import io
import struct
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.config import Settings
from app.database import Base, get_db
from app.main import create_app
from app.rate_limit import auth_limiter, portal_auth_limiter, portal_read_limiter, portal_submit_limiter
from app.schemas import GeminiClientVoiceOutput
from app.services.voice_service import resolve_audio_container, sniff_audio_container, validate_audio_bytes
from app.exceptions import BriefReadyError


def _wav(seconds: float = 0.2, rate: int = 8000) -> bytes:
    n = int(seconds * rate)
    data = b"\x00\x00" * n
    header = b"RIFF" + struct.pack("<I", 36 + len(data)) + b"WAVE"
    fmt = b"fmt " + struct.pack("<IHHIIHH", 16, 1, 1, rate, rate * 2, 2, 16)
    return header + fmt + b"data" + struct.pack("<I", len(data)) + data


SAMPLES = {
    "answer.wav": ("audio/wav", _wav()),
    "answer.mp3": ("audio/mpeg", b"ID3\x04\x00\x00\x00\x00\x00\x00" + b"\xff\xfb\x90\x00" * 64),
    "answer.m4a": ("audio/x-m4a", b"\x00\x00\x00\x20ftypM4A \x00\x00\x00\x00" + b"\x00" * 64),
    "answer.webm": ("video/webm", b"\x1a\x45\xdf\xa3" + b"\x00" * 64),
    "answer.ogg": ("audio/ogg", b"OggS" + b"\x00" * 64),
    "answer.mp4": ("video/mp4", b"\x00\x00\x00\x18ftypmp42" + b"\x00" * 64),
}

GEMINI_ON = Settings(_env_file=None, gemini_api_key="test-key-not-real-123")
GEMINI_OFF = Settings(_env_file=None, gemini_api_key="")


@pytest.fixture()
def portal(tmp_path):
    for limiter in (auth_limiter, portal_read_limiter, portal_auth_limiter, portal_submit_limiter):
        limiter.reset()
    engine = create_engine(f"sqlite:///{tmp_path / 'voice_upload.db'}", connect_args={"check_same_thread": False})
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
    with TestClient(app) as tc:
        reg = tc.post(
            "/api/auth/register",
            json={
                "fullName": "Voice Owner",
                "email": "voice.owner@briefready.test",
                "password": "StrongPassword123!",
                "confirmPassword": "StrongPassword123!",
            },
        )
        tc.headers.update({"X-CSRF-Token": reg.json()["csrfToken"]})
        brief = tc.post(
            "/api/briefs/analyze",
            json={
                "name": "Audio Upload Store",
                "clientName": "Meera",
                "rawClientRequest": "Customers browse products, pay online and track orders.",
                "mode": "demo",
            },
        ).json()
        inv = tc.post(f"/api/briefs/{brief['id']}/invitations", json={"expiresInDays": 7, "mode": "demo"}).json()
        token, code = inv["invitationToken"], inv["accessCode"]
        payload = tc.post(f"/api/client-portal/{token}/verify", json={"accessCode": code}).json()
        q_id = payload["questions"][0]["id"]
        yield tc, token, code, q_id


def _upload(tc, token, code, q_id, filename, mime, data, **extra):
    form = {"access_code": code, "question_id": q_id, "preferred_language": "hi", "mode": "auto", **extra}
    return tc.post(
        f"/api/client-portal/{token}/voice-answer/upload",
        data=form,
        files={"file": (filename, io.BytesIO(data), mime)},
    )


def test_container_sniffing_and_mime_aliases():
    for name, (mime, data) in SAMPLES.items():
        assert sniff_audio_container(data) is not None, name
        assert resolve_audio_container(mime, name) is not None, name
    assert resolve_audio_container("", "clip.M4A") == "mp4"
    assert sniff_audio_container(b"%PDF-1.7\n...") is None


def test_validate_rejects_pdf_renamed_as_audio_and_oversize():
    with pytest.raises(BriefReadyError) as e1:
        validate_audio_bytes(b"%PDF-1.7 not audio", mime_type="audio/mpeg", filename="fake.mp3")
    assert e1.value.code == "audio_unsupported_type"
    with pytest.raises(BriefReadyError) as e2:
        validate_audio_bytes(b"%PDF-1.7", mime_type="application/pdf", filename="doc.pdf")
    assert e2.value.code == "audio_unsupported_type"
    with pytest.raises(BriefReadyError) as e3:
        validate_audio_bytes(b"RIFF" + b"\x00" * (10 * 1024 * 1024), mime_type="audio/wav")
    assert e3.value.code == "audio_too_large"
    with pytest.raises(BriefReadyError) as e4:
        validate_audio_bytes(b"", mime_type="audio/wav")
    assert e4.value.code == "audio_empty"


def test_capabilities_reflect_gemini_configuration(portal):
    tc, *_ = portal
    with patch("app.routes.voice.get_settings", return_value=GEMINI_OFF):
        off = tc.get("/api/voice/capabilities").json()
    with patch("app.routes.voice.get_settings", return_value=GEMINI_ON):
        on = tc.get("/api/voice/capabilities").json()
    assert off["serverTranscriptionAvailable"] is False and off["provider"] is None
    assert on["serverTranscriptionAvailable"] is True and on["provider"] == "gemini"
    assert ".m4a" in on["acceptedExtensions"] and "audio/x-m4a" in on["acceptedMimeTypes"]
    assert on["supportedLanguages"] == {"en": "en-IN", "hi": "hi-IN", "mr": "mr-IN"}
    assert "key" not in str(on).lower() or "test-key" not in str(on)


def test_upload_without_gemini_is_refused_honestly(portal):
    tc, token, code, q_id = portal
    with patch("app.services.gemini_service.get_settings", return_value=GEMINI_OFF):
        res = _upload(tc, token, code, q_id, "answer.wav", "audio/wav", SAMPLES["answer.wav"][1])
    assert res.status_code == 503
    assert res.json()["error"] == "transcription_unavailable"
    # base64 JSON path behaves the same way (no fake transcript)
    with patch("app.services.gemini_service.get_settings", return_value=GEMINI_OFF):
        res2 = tc.post(
            f"/api/client-portal/{token}/voice-answer",
            json={"accessCode": code, "questionId": q_id, "audioBase64": "UklGRgAAAABXQVZFZm10IA==", "mimeType": "audio/wav"},
        )
    assert res2.status_code == 503 and res2.json()["error"] == "transcription_unavailable"


@pytest.mark.parametrize("filename", sorted(SAMPLES))
def test_upload_each_supported_format_with_mocked_transcription(portal, filename):
    tc, token, code, q_id = portal
    mime, data = SAMPLES[filename]
    seen = {}

    def fake_transcribe(self, **kwargs):
        seen.update(kwargs)
        return GeminiClientVoiceOutput(
            original_transcript="हमें ऑर्डर ट्रैकिंग चाहिए",
            english_translation="We need order tracking",
            detected_language="hi",
            transcript_confidence="clear",
            extracted_requirement="Order tracking",
            matched_options=[],
        )

    with patch("app.services.gemini_service.get_settings", return_value=GEMINI_ON), patch(
        "app.services.gemini_service.GeminiService.transcribe_and_extract_client_voice", fake_transcribe
    ):
        res = _upload(tc, token, code, q_id, filename, mime, data, duration_seconds="12.5")
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["originalTranscript"] == "हमें ऑर्डर ट्रैकिंग चाहिए"
    assert body["englishTranslation"] == "We need order tracking"
    assert body["analysisMode"] == "gemini"
    assert seen["audio_bytes"] == data
    assert seen["mime_type"].startswith("audio/")
    assert seen["preferred_language"] == "hi"


def test_upload_validation_errors(portal):
    tc, token, code, q_id = portal
    with patch("app.services.gemini_service.get_settings", return_value=GEMINI_ON):
        pdf = _upload(tc, token, code, q_id, "brief.pdf", "application/pdf", b"%PDF-1.7 data")
        assert pdf.status_code == 415 and pdf.json()["error"] == "audio_unsupported_type"
        fake = _upload(tc, token, code, q_id, "fake.mp3", "audio/mpeg", b"this is not audio at all")
        assert fake.status_code == 415
        empty = _upload(tc, token, code, q_id, "empty.wav", "audio/wav", b"")
        assert empty.status_code == 400 and empty.json()["error"] == "audio_empty"
        big = _upload(tc, token, code, q_id, "big.wav", "audio/wav", b"RIFF" + b"\x00" * (10 * 1024 * 1024 + 10))
        assert big.status_code == 413 and big.json()["error"] == "audio_too_large"
        long = _upload(tc, token, code, q_id, "long.wav", "audio/wav", SAMPLES["answer.wav"][1], duration_seconds="900")
        assert long.status_code == 400 and long.json()["error"] == "audio_too_long"
        bad_code = _upload(tc, token, "WRONG9", q_id, "answer.wav", "audio/wav", SAMPLES["answer.wav"][1])
        assert bad_code.status_code == 401 and bad_code.json()["error"] == "invalid_access_code"
        missing_file = tc.post(
            f"/api/client-portal/{token}/voice-answer/upload", data={"access_code": code, "question_id": q_id}
        )
        assert missing_file.status_code == 422


def test_edited_transcript_is_analysed_without_audio(portal):
    """Manual typing / browser dictation path: transcript text is analysed with no audio at all."""
    tc, token, code, q_id = portal
    with patch("app.services.gemini_service.get_settings", return_value=GEMINI_OFF):
        res = tc.post(
            f"/api/client-portal/{token}/voice-answer",
            json={
                "accessCode": code,
                "questionId": q_id,
                "transcriptOverride": "मला ऑर्डर ट्रॅकिंग हवे आहे",
                "preferredLanguage": "mr",
            },
        )
    assert res.status_code == 200
    body = res.json()
    assert body["originalTranscript"] == "मला ऑर्डर ट्रॅकिंग हवे आहे"  # user text preserved verbatim
    assert body["analysisMode"] == "demo"


class _FakeResp:
    def __init__(self, status_code: int, body: dict):
        self.status_code = status_code
        self._body = body

    def json(self):
        return self._body


class _FakeHttpClient:
    def __init__(self, resp: "_FakeResp", **_kwargs):
        self._resp = resp

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def post(self, *_args, **_kwargs):
        return self._resp


def test_whisper_insufficient_quota_is_reported_as_quota_not_rate_limit():
    from app.services.audio_transcription_service import TranscriptionError, transcribe_with_whisper

    resp = _FakeResp(429, {"error": {"code": "insufficient_quota", "type": "insufficient_quota"}})
    with pytest.raises(TranscriptionError) as err:
        transcribe_with_whisper(
            audio=b"x", mime="audio/wav", language="en", api_key="k", client_cls=lambda **kw: _FakeHttpClient(resp)
        )
    assert err.value.code == "transcription_quota_exceeded"
    assert "OPENAI_API_KEY" in err.value.message

    plain = _FakeResp(429, {"error": {"code": "rate_limit_exceeded", "type": "requests"}})
    with pytest.raises(TranscriptionError) as err2:
        transcribe_with_whisper(
            audio=b"x", mime="audio/wav", language="en", api_key="k", client_cls=lambda **kw: _FakeHttpClient(plain)
        )
    assert err2.value.code == "transcription_rate_limited"


def test_upload_quota_error_is_actionable_503(portal):
    from app.services.audio_transcription_service import TranscriptionError

    tc, token, code, q_id = portal
    whisper_only = Settings(_env_file=None, gemini_api_key="", openai_api_key="sk-test-not-real")

    def quota_fail(**_kwargs):
        raise TranscriptionError("transcription_quota_exceeded", "The OpenAI account for OPENAI_API_KEY has no remaining credits or quota.")

    with patch("app.services.gemini_service.get_settings", return_value=whisper_only), patch(
        "app.services.voice_service.transcribe_with_whisper", side_effect=quota_fail
    ):
        res = _upload(tc, token, code, q_id, "answer.wav", "audio/wav", SAMPLES["answer.wav"][1])
    assert res.status_code == 503
    assert res.json()["error"] == "transcription_quota_exceeded"
    assert "OPENAI_API_KEY" in res.json()["detail"]


def test_gemini_failure_falls_back_to_configured_whisper(portal):
    from app.exceptions import GeminiAPIError
    from app.services.audio_transcription_service import WhisperTranscriptionResult

    tc, token, code, q_id = portal
    both = Settings(_env_file=None, gemini_api_key="test-key-not-real-123", openai_api_key="sk-test-not-real")

    def gemini_quota(self, **_kwargs):
        raise GeminiAPIError("429 RESOURCE_EXHAUSTED: You exceeded your current quota")

    with patch("app.services.gemini_service.get_settings", return_value=both), patch(
        "app.services.gemini_service.GeminiService.transcribe_and_extract_client_voice", gemini_quota
    ), patch(
        "app.services.voice_service.transcribe_with_whisper",
        return_value=WhisperTranscriptionResult(raw_text="We need guest checkout", timed_segments=[]),
    ) as whisper:
        res = _upload(tc, token, code, q_id, "answer.wav", "audio/wav", SAMPLES["answer.wav"][1], preferred_language="en")
    assert res.status_code == 200, res.text
    assert res.json()["originalTranscript"] == "We need guest checkout"
    assert whisper.call_args.kwargs["language"] == "en"
