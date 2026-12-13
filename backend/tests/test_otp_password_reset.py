"""
Password-reset OTP + client-portal email OTP tests.

Email delivery is exercised end-to-end over a real local SMTP socket (LocalSmtpCaptureServer); codes are
read from the delivered message, never from API responses.
"""
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app.config import Settings
from app.database import Base, get_db
from app.main import create_app
from app.models import EmailOtpChallengeRecord, PasswordResetRecord, SessionRecord
from app.rate_limit import (
    auth_limiter,
    otp_verify_limiter,
    password_reset_limiter,
    portal_auth_limiter,
    portal_read_limiter,
    portal_submit_limiter,
)
from app.security import generate_otp_code, hash_secret
from app.services.email_service import build_otp_email
from smtp_helpers import LocalSmtpCaptureServer, capture_settings, extract_otp_from_raw_email, parse_message

EMAIL = "otp.owner@briefready.test"
PASSWORD = "OriginalPass2027!"


@pytest.fixture()
def env(tmp_path):
    for limiter in (
        auth_limiter,
        password_reset_limiter,
        otp_verify_limiter,
        portal_read_limiter,
        portal_auth_limiter,
        portal_submit_limiter,
    ):
        limiter.reset()
    engine = create_engine(f"sqlite:///{tmp_path / 'otp.db'}", connect_args={"check_same_thread": False})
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
    with LocalSmtpCaptureServer() as smtp, patch(
        "app.services.email_service.get_settings", return_value=capture_settings(smtp.port)
    ), TestClient(app) as tc:
        reg = tc.post(
            "/api/auth/register",
            json={"fullName": "Otp Owner", "email": EMAIL, "password": PASSWORD, "confirmPassword": PASSWORD},
        )
        assert reg.status_code == 201
        tc.headers.update({"X-CSRF-Token": reg.json()["csrfToken"]})
        yield tc, Session, smtp


def _request(tc, email=EMAIL):
    return tc.post("/api/auth/forgot-password", json={"email": email})


def _verify(tc, otp, email=EMAIL):
    return tc.post("/api/auth/forgot-password/verify-otp", json={"email": email, "otp": otp})


def _wrong(otp: str) -> str:
    return f"{(int(otp) + 1) % 1_000_000:06d}"


def test_otp_generation_is_six_digits_and_cryptographic():
    codes = {generate_otp_code() for _ in range(300)}
    assert all(len(c) == 6 and c.isdigit() for c in codes)
    assert len(codes) > 290  # no obvious repetition / fixed values


def test_otp_email_is_branded_and_contains_security_guidance():
    msg = build_otp_email(
        purpose="password_reset",
        recipient_email="a@b.test",
        recipient_name="Asha",
        from_email="BriefReady <noreply@b.test>",
        code="123456",
        expires_minutes=10,
    )
    html = msg.get_body(preferencelist=("html",)).get_content()
    text = msg.get_body(preferencelist=("plain",)).get_content()
    assert msg["Subject"] == "Your BriefReady password reset code"
    for body in (html, text):
        assert "BriefReady" in body
        assert "10 minutes" in body
        assert "did not request" in body
        assert "Do not share it" in body
    assert "1 2 3 4 5 6" in html
    assert "123456" in text


def test_full_reset_flow_correct_otp_updates_password_and_revokes_sessions(env):
    tc, Session, smtp = env
    res = _request(tc)
    assert res.status_code == 200
    body = res.json()
    assert body["accepted"] is True and body.get("devOtpPreview") is None
    assert len(smtp.messages) == 1
    msg = parse_message(smtp.messages[0])
    assert msg["To"] == EMAIL
    otp = extract_otp_from_raw_email(smtp.messages[0])
    assert otp not in res.text  # never exposed in the API response

    # Only a salted, keyed hash is stored
    with Session() as db:
        ch = db.scalars(select(EmailOtpChallengeRecord)).one()
        assert ch.otp_hash != otp and otp not in ch.otp_hash and ch.salt
        assert ch.subject_key == f"email:{hash_secret(EMAIL)}"
        assert EMAIL not in ch.subject_key

    verify = _verify(tc, otp)
    assert verify.status_code == 200
    reset_token = verify.json()["resetToken"]

    # Password mismatch is rejected and does not consume the reset token
    mismatch = tc.post(
        "/api/auth/reset-password",
        json={"token": reset_token, "newPassword": "BrandNew2027!", "confirmPassword": "Different2027!"},
    )
    assert mismatch.status_code == 422 and mismatch.json()["error"] == "password_mismatch"
    # Too-short password fails validation
    short = tc.post(
        "/api/auth/reset-password", json={"token": reset_token, "newPassword": "short", "confirmPassword": "short"}
    )
    assert short.status_code == 422

    ok = tc.post(
        "/api/auth/reset-password",
        json={"token": reset_token, "newPassword": "BrandNew2027!", "confirmPassword": "BrandNew2027!"},
    )
    assert ok.status_code == 200 and ok.json()["reset"] is True
    with Session() as db:
        assert all(s.revoked_at is not None for s in db.scalars(select(SessionRecord)).all())
    assert tc.get("/api/auth/me").status_code == 401

    bad_login = tc.post("/api/auth/login", json={"email": EMAIL, "password": PASSWORD, "rememberMe": False})
    assert bad_login.status_code == 401 and bad_login.json()["error"] == "invalid_credentials"
    good_login = tc.post("/api/auth/login", json={"email": EMAIL, "password": "BrandNew2027!", "rememberMe": False})
    assert good_login.status_code == 200

    # Reused OTP and reused reset token are both rejected
    reuse_otp = _verify(tc, otp)
    assert reuse_otp.status_code == 400 and reuse_otp.json()["error"] == "otp_expired"
    reuse_token = tc.post(
        "/api/auth/reset-password",
        json={"token": reset_token, "newPassword": "Another2027!!", "confirmPassword": "Another2027!!"},
    )
    assert reuse_token.status_code == 401 and reuse_token.json()["error"] == "reset_token_invalid"


def test_incorrect_otp_counts_attempts_and_locks_after_five(env):
    tc, Session, smtp = env
    _request(tc)
    otp = extract_otp_from_raw_email(smtp.messages[0])
    for i in range(4):
        r = _verify(tc, _wrong(otp))
        assert r.status_code == 400 and r.json()["error"] == "otp_invalid"
        assert f"{4 - i} attempt" in r.json()["detail"]
    fifth = _verify(tc, _wrong(otp))
    assert fifth.status_code == 429 and fifth.json()["error"] == "otp_attempts_exceeded"
    # Even the correct code no longer works once the challenge is locked
    after = _verify(tc, otp)
    assert after.status_code == 429 and after.json()["error"] == "otp_attempts_exceeded"


def test_expired_otp_is_rejected(env):
    tc, Session, smtp = env
    _request(tc)
    otp = extract_otp_from_raw_email(smtp.messages[0])
    with Session() as db:
        ch = db.scalars(select(EmailOtpChallengeRecord)).one()
        ch.expires_at = (datetime.now(timezone.utc) - timedelta(seconds=1)).isoformat().replace("+00:00", "Z")
        db.commit()
    r = _verify(tc, otp)
    assert r.status_code == 400 and r.json()["error"] == "otp_expired"


def test_resend_cooldown_and_new_code_invalidates_old_one(env):
    tc, Session, smtp = env
    first = _request(tc)
    assert first.json()["resendAvailableInSeconds"] == 60
    second = _request(tc)  # inside the 60 s cooldown -> no new email
    assert second.status_code == 200
    assert 0 < second.json()["resendAvailableInSeconds"] <= 60
    assert len(smtp.messages) == 1
    old_otp = extract_otp_from_raw_email(smtp.messages[0])

    # Move the first challenge outside the cooldown window, then resend
    with Session() as db:
        ch = db.scalars(select(EmailOtpChallengeRecord)).one()
        ch.created_at = (datetime.now(timezone.utc) - timedelta(seconds=61)).isoformat().replace("+00:00", "Z")
        db.commit()
    third = _request(tc)
    assert third.status_code == 200
    assert len(smtp.messages) == 2
    new_otp = extract_otp_from_raw_email(smtp.messages[1])
    if new_otp != old_otp:
        stale = _verify(tc, old_otp)
        assert stale.status_code == 400
    assert _verify(tc, new_otp).status_code == 200


def test_unknown_email_is_indistinguishable_and_sends_nothing(env):
    tc, Session, smtp = env
    known = _request(tc)
    unknown = _request(tc, "nobody@nowhere.test")
    assert unknown.status_code == known.status_code == 200
    assert unknown.json() == known.json()
    assert len(smtp.messages) == 1  # only the real account received an email
    # Verifying an unknown address behaves like a wrong code
    r = _verify(tc, "123456", "nobody@nowhere.test")
    assert r.status_code == 400 and r.json()["error"] == "otp_invalid"


def test_rate_limit_on_otp_requests(env):
    tc, Session, smtp = env
    for i in range(5):
        assert _request(tc, f"rl{i}@example.test").status_code == 200
    limited = _request(tc, "rl9@example.test")
    assert limited.status_code == 429 and limited.json()["error"] == "rate_limit_exceeded"


def test_previously_issued_reset_links_still_work(env):
    tc, Session, smtp = env
    legacy_token = "legacy-link-token-abcdefghijklmnopqrstuvwxyz"
    with Session() as db:
        from app.models import FreelancerRecord

        fr = db.scalars(select(FreelancerRecord)).one()
        now = datetime.now(timezone.utc)
        db.add(
            PasswordResetRecord(
                id="rst-legacy1",
                freelancer_id=fr.id,
                token_hash=hash_secret(legacy_token),
                created_at=now.isoformat().replace("+00:00", "Z"),
                expires_at=(now + timedelta(minutes=20)).isoformat().replace("+00:00", "Z"),
                used_at=None,
            )
        )
        db.commit()
    r = tc.post(
        "/api/auth/reset-password",
        json={"token": legacy_token, "newPassword": "LegacyNew2027!", "confirmPassword": "LegacyNew2027!"},
    )
    assert r.status_code == 200


def test_smtp_rejection_is_reported_and_code_invalidated(env):
    tc, Session, _smtp = env
    with patch(
        "app.services.email_service.EmailService._deliver",
        side_effect=__import__("app.exceptions", fromlist=["BriefReadyError"]).BriefReadyError(
            "auth failed", status_code=502, code="smtp_auth_failed"
        ),
    ):
        r = _request(tc)
    assert r.status_code == 502 and r.json()["error"] == "smtp_auth_failed"
    with Session() as db:
        ch = db.scalars(select(EmailOtpChallengeRecord)).one()
        assert ch.invalidated_at is not None and ch.delivered is False


def test_dev_preview_only_outside_production():
    dev = Settings(_env_file=None, app_env="development", dev_otp_preview=True)
    prod = Settings(_env_file=None, app_env="production", dev_otp_preview=True)
    default = Settings(_env_file=None)
    assert dev.dev_otp_preview_enabled is True
    assert prod.dev_otp_preview_enabled is False
    assert default.dev_otp_preview_enabled is False


# --- Client portal email verification ---------------------------------------------------------------


def _portal_invite(tc):
    brief = tc.post(
        "/api/briefs/analyze",
        json={
            "name": "Portal OTP Project",
            "clientName": "Kiran",
            "rawClientRequest": "Customers log in and track their orders.",
            "mode": "demo",
        },
    ).json()
    inv = tc.post(
        f"/api/briefs/{brief['id']}/invitations",
        json={"clientEmail": "kiran.client@example.test", "expiresInDays": 7, "requireEmailOtp": True, "mode": "demo"},
    )
    assert inv.status_code == 201
    return inv.json()


def test_client_portal_otp_is_emailed_and_verified(env):
    tc, Session, smtp = env
    inv = _portal_invite(tc)
    token, code = inv["invitationToken"], inv["accessCode"]

    res = tc.post(f"/api/client-portal/{token}/request-otp")
    assert res.status_code == 200
    body = res.json()
    assert body["sent"] is True and body["deliveryMode"] == "email"
    assert body.get("simulatedOtpPreview") is None
    assert body["maskedEmail"].startswith("ki***@")
    assert len(smtp.messages) == 1
    msg = parse_message(smtp.messages[0])
    assert msg["To"] == "kiran.client@example.test"
    assert msg["Subject"] == "Your BriefReady verification code"
    otp = extract_otp_from_raw_email(smtp.messages[0])
    assert otp not in res.text

    # Cooldown: immediate resend sends nothing new
    again = tc.post(f"/api/client-portal/{token}/request-otp").json()
    assert again["sent"] is False and again["resendAvailableInSeconds"] > 0
    assert len(smtp.messages) == 1

    wrong = tc.post(f"/api/client-portal/{token}/verify", json={"accessCode": code, "otpCode": _wrong(otp)})
    assert wrong.status_code == 401 and wrong.json()["error"] == "invalid_otp"
    ok = tc.post(f"/api/client-portal/{token}/verify", json={"accessCode": code, "otpCode": otp})
    assert ok.status_code == 200


def test_client_portal_otp_without_smtp_fails_honestly_in_production_mode(env):
    tc, Session, smtp = env
    inv = _portal_invite(tc)
    no_smtp_prod = Settings(_env_file=None, smtp_host="", app_env="production", dev_otp_preview=True)
    with patch("app.services.email_service.get_settings", return_value=no_smtp_prod), patch(
        "app.routes.portal.get_settings", return_value=no_smtp_prod
    ):
        r = tc.post(f"/api/client-portal/{inv['invitationToken']}/request-otp")
    assert r.status_code == 503 and r.json()["error"] == "smtp_not_configured"
    assert "simulatedOtpPreview" not in r.text or r.json().get("simulatedOtpPreview") is None


def test_client_portal_dev_preview_requires_explicit_development_opt_in(env):
    tc, Session, smtp = env
    inv = _portal_invite(tc)
    dev_no_smtp = Settings(_env_file=None, smtp_host="", app_env="development", dev_otp_preview=True)
    with patch("app.services.email_service.get_settings", return_value=dev_no_smtp), patch(
        "app.routes.portal.get_settings", return_value=dev_no_smtp
    ):
        r = tc.post(f"/api/client-portal/{inv['invitationToken']}/request-otp")
    assert r.status_code == 200
    body = r.json()
    assert body["deliveryMode"] == "simulated"
    assert len(body["simulatedOtpPreview"]) == 6
    ok = tc.post(
        f"/api/client-portal/{inv['invitationToken']}/verify",
        json={"accessCode": inv["accessCode"], "otpCode": body["simulatedOtpPreview"]},
    )
    assert ok.status_code == 200
