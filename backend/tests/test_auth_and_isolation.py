from datetime import datetime, timedelta, timezone
import email
from email import policy
import re
import socket
import threading
from unittest.mock import patch
from urllib.parse import parse_qs, urlparse

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app.config import Settings
from app.database import Base, get_db
from app.main import create_app
from app.models import (
    ClientInvitationRecord,
    FreelancerRecord,
    PasswordResetRecord,
    QuestionnaireRecord,
    SessionRecord,
)
from app.rate_limit import (
    auth_limiter,
    password_reset_limiter,
    portal_auth_limiter,
    portal_read_limiter,
    portal_submit_limiter,
)
from app.security import hash_secret


@pytest.fixture()
def app_and_session(tmp_path):
    auth_limiter.reset()
    password_reset_limiter.reset()
    portal_read_limiter.reset()
    portal_auth_limiter.reset()
    portal_submit_limiter.reset()

    db_file = tmp_path / "test_auth_isolation.db"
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
    return app, TestingSessionLocal


def test_complete_two_system_workflow_and_cross_account_isolation(app_and_session):
    app, TestingSessionLocal = app_and_session

    with TestClient(app) as freelancer_a, TestClient(app) as freelancer_b, TestClient(app) as client_browser:
        # 0. Unauthenticated access to workspace endpoints is denied
        assert freelancer_a.get("/api/briefs").status_code == 401
        assert freelancer_a.get("/api/auth/me").status_code == 401
        assert freelancer_a.get("/api/invitations").status_code == 401

        # 1. Freelancer A registers
        reg_a = freelancer_a.post(
            "/api/auth/register",
            json={
                "fullName": "Elena Vance",
                "email": "elena@vance.studio",
                "password": "VancePassword2027!",
                "confirmPassword": "VancePassword2027!",
                "studioName": "Vance Product Studio",
            },
        )
        assert reg_a.status_code == 201
        auth_a = reg_a.json()
        assert auth_a["authenticated"] is True
        assert auth_a["freelancer"]["email"] == "elena@vance.studio"
        assert auth_a["profile"]["studioName"] == "Vance Product Studio"

        # Verify password is NOT stored in plaintext in SQLite
        with TestingSessionLocal() as db:
            rec = db.scalars(select(FreelancerRecord).where(FreelancerRecord.email == "elena@vance.studio")).first()
            assert rec is not None
            assert rec.password_hash.startswith("scrypt$")
            assert "VancePassword2027!" not in rec.password_hash

        # CSRF protection check on mutating endpoint without X-CSRF-Token
        bad_csrf = freelancer_a.put(
            "/api/profile",
            json={"fullName": "Elena Vance", "professionalTitle": "Principal Architect"},
        )
        assert bad_csrf.status_code == 403

        freelancer_a.headers.update({"X-CSRF-Token": auth_a["csrfToken"]})

        # 2. Freelancer A edits My Profile
        prof_res = freelancer_a.put(
            "/api/profile",
            json={
                "fullName": "Elena Vance",
                "professionalTitle": "Principal Product Architect",
                "bio": "Building crisp B2B SaaS systems for fintech founders.",
                "skills": ["FastAPI", "TypeScript", "Product Discovery"],
                "studioName": "Vance Product Studio",
                "portfolioUrl": "https://vance.studio",
                "contactInfo": "+1-555-0148 | San Francisco, CA",
                "preferredAnalysisMode": "auto",
                "strictEvidenceCheck": True,
            },
        )
        assert prof_res.status_code == 200
        assert prof_res.json()["profile"]["professionalTitle"] == "Principal Product Architect"
        assert "FastAPI" in prof_res.json()["profile"]["skills"]

        # 3. Freelancer A creates a project brief
        brief_res = freelancer_a.post(
            "/api/briefs/analyze",
            json={
                "name": "LedgerPulse Client Onboarding",
                "clientName": "LedgerPulse Finance",
                "rawClientRequest": (
                    "Accountants must sign in with email and password, upload monthly tax PDFs, "
                    "and track filing progress before Q2 2027. Maybe automated invoice reminders too."
                ),
                "mode": "demo",
            },
        )
        assert brief_res.status_code == 201
        brief_id = brief_res.json()["id"]

        # 4. Freelancer A logs out, verifies session cleared, and logs in again
        logout_res = freelancer_a.post("/api/auth/logout")
        assert logout_res.status_code == 200
        assert freelancer_a.get("/api/briefs").status_code == 401

        login_res = freelancer_a.post(
            "/api/auth/login",
            json={
                "email": "elena@vance.studio",
                "password": "VancePassword2027!",
                "rememberMe": False,
            },
        )
        assert login_res.status_code == 200
        freelancer_a.headers.update({"X-CSRF-Token": login_res.json()["csrfToken"]})
        assert len(freelancer_a.get("/api/briefs").json()) == 1

        # 5. Freelancer A generates a client invitation
        inv_res = freelancer_a.post(
            f"/api/briefs/{brief_id}/invitations",
            json={
                "clientEmail": "ops@ledgerpulse.io",
                "expiresInDays": 10,
                "requireEmailOtp": False,
                "mode": "demo",
            },
        )
        assert inv_res.status_code == 201
        token = inv_res.json()["invitationToken"]
        code = inv_res.json()["accessCode"]
        inv_id = inv_res.json()["invitation"]["id"]

        # Verify Questionnaire record was persisted cleanly
        with TestingSessionLocal() as db:
            qnr = db.scalars(select(QuestionnaireRecord).where(QuestionnaireRecord.invitation_id == inv_id)).first()
            assert qnr is not None
            assert qnr.status == "pending"

        # 6. Cross-account isolation: Freelancer B registers & cannot see or mutate Freelancer A's resources
        reg_b = freelancer_b.post(
            "/api/auth/register",
            json={
                "fullName": "Marcus Holt",
                "email": "marcus@holt.dev",
                "password": "HoltPassword2027!",
                "confirmPassword": "HoltPassword2027!",
            },
        )
        assert reg_b.status_code == 201
        freelancer_b.headers.update({"X-CSRF-Token": reg_b.json()["csrfToken"]})

        assert freelancer_b.get("/api/briefs").json() == []
        assert freelancer_b.get("/api/invitations").json() == []
        assert freelancer_b.get(f"/api/briefs/{brief_id}").status_code == 403
        assert freelancer_b.delete(f"/api/briefs/{brief_id}").status_code == 403
        assert freelancer_b.post(
            f"/api/briefs/{brief_id}/invitations",
            json={"expiresInDays": 7, "mode": "demo"},
        ).status_code == 403
        assert freelancer_b.post(f"/api/briefs/{brief_id}/invitations/{inv_id}/revoke").status_code == 403
        assert freelancer_b.post(
            f"/api/briefs/{brief_id}/invitations/{inv_id}/review",
            json={"reviewStatus": "approved", "approveUpdates": True},
        ).status_code == 403

        # 7. Client Portal access using isolated browser session (no freelancer login required!)
        meta = client_browser.get(f"/api/client-portal/{token}")
        assert meta.status_code == 200
        assert meta.json()["projectName"] == "LedgerPulse Client Onboarding"
        assert "elena@vance.studio" not in meta.text

        # Wrong code fails
        assert client_browser.post(
            f"/api/client-portal/{token}/verify",
            json={"accessCode": "BAD123"},
        ).status_code == 401

        # Correct code verifies & returns questionnaire
        verify_res = client_browser.post(
            f"/api/client-portal/{token}/verify",
            json={"accessCode": code},
        )
        assert verify_res.status_code == 200
        portal_data = verify_res.json()
        assert len(portal_data["questions"]) >= 4

        # Client submits responses & feature priorities
        answers = [
            {
                "questionId": q["id"],
                "selectedOptions": [q["options"][0]["value"]] if q["options"] else [],
                "textAnswer": "Automated PDF upload and Friday reminder digest.",
            }
            for q in portal_data["questions"]
        ]
        priorities = [
            {"id": fp["id"], "clientPriority": "must_have", "clientNote": "Critical for tax season"}
            for fp in portal_data["featurePriorities"]
        ]
        sub_res = client_browser.post(
            f"/api/client-portal/{token}/submit",
            json={
                "accessCode": code,
                "responses": answers,
                "featurePriorities": priorities,
                "additionalFeatures": [],
                "budgetPreference": {
                    "approximateBudget": "$10,000 - $25,000",
                    "budgetFlexibility": "somewhat_flexible",
                    "preferredTimeline": "2 - 3 months",
                    "willingToPhase": "yes",
                    "essentialOverOptional": "yes",
                },
                "mode": "demo",
            },
        )
        assert sub_res.status_code == 200
        assert sub_res.json()["submitted"] is True

        # Invitation cannot be reused
        reuse = client_browser.get(f"/api/client-portal/{token}")
        assert reuse.status_code == 409
        assert reuse.json()["error"] == "invitation_used"

        # 8. Freelancer A views responses, sees updated evidence & approves final brief
        inv_list = freelancer_a.get(f"/api/briefs/{brief_id}/invitations").json()
        assert inv_list[0]["status"] == "used"
        updated_brief = freelancer_a.get(f"/api/briefs/{brief_id}").json()
        assert any(ev["evidenceSource"] == "client_questionnaire" for ev in updated_brief["evidence"])

        approve_res = freelancer_a.post(
            f"/api/briefs/{brief_id}/invitations/{inv_id}/review",
            json={"reviewStatus": "approved", "approveUpdates": True},
        )
        assert approve_res.status_code == 200
        assert approve_res.json()["developerReviewStatus"] == "approved"


class _LocalSmtpCaptureServer:
    """Minimal real TCP SMTP receiver for testing actual smtplib email delivery."""

    def __init__(self):
        self._sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        self._sock.bind(("127.0.0.1", 0))
        self._sock.listen(5)
        self._sock.settimeout(0.5)
        self.port = self._sock.getsockname()[1]
        self.messages: list[str] = []
        self._stop = threading.Event()
        self._thread = threading.Thread(target=self._serve, daemon=True)

    def __enter__(self):
        self._thread.start()
        return self

    def __exit__(self, *args):
        self._stop.set()
        self._thread.join(timeout=2)
        self._sock.close()

    def _serve(self):
        while not self._stop.is_set():
            try:
                conn, _ = self._sock.accept()
            except socket.timeout:
                continue
            except OSError:
                break
            with conn:
                conn.sendall(b"220 127.0.0.1 BriefReady Test SMTP\r\n")
                buf = b""
                in_data = False
                data_lines: list[bytes] = []
                while True:
                    chunk = conn.recv(4096)
                    if not chunk:
                        break
                    buf += chunk
                    while b"\r\n" in buf:
                        line, buf = buf.split(b"\r\n", 1)
                        if in_data:
                            if line == b".":
                                self.messages.append(b"\r\n".join(data_lines).decode("utf-8", errors="replace"))
                                in_data = False
                                data_lines = []
                                conn.sendall(b"250 2.0.0 Ok\r\n")
                            else:
                                data_lines.append(line[1:] if line.startswith(b"..") else line)
                        else:
                            upper = line.upper()
                            if upper.startswith(b"EHLO") or upper.startswith(b"HELO"):
                                conn.sendall(b"250-127.0.0.1\r\n250 SIZE 10485760\r\n")
                            elif upper.startswith(b"MAIL FROM") or upper.startswith(b"RCPT TO"):
                                conn.sendall(b"250 2.1.0 Ok\r\n")
                            elif upper.startswith(b"DATA"):
                                in_data = True
                                conn.sendall(b"354 End data with <CR><LF>.<CR><LF>\r\n")
                            elif upper.startswith(b"QUIT"):
                                conn.sendall(b"221 2.0.0 Bye\r\n")
                                return
                            else:
                                conn.sendall(b"250 Ok\r\n")


def _extract_reset_token_from_raw_email(raw_mime: str) -> str:
    msg = email.message_from_string(raw_mime, policy=policy.default)
    html_part = msg.get_body(preferencelist=("html",))
    assert html_part is not None
    html_text = html_part.get_content()
    assert "Reset Password" in html_text
    match = re.search(r'href="([^"]+/reset-password\?token=[^"]+)"', html_text)
    assert match is not None
    url = match.group(1)
    parsed = urlparse(url)
    tokens = parse_qs(parsed.query).get("token")
    assert tokens and len(tokens[0]) >= 20
    return tokens[0]


def test_forgot_password_session_expiry_and_failed_attempt_lockout(app_and_session):
    app, TestingSessionLocal = app_and_session

    with _LocalSmtpCaptureServer() as smtp_srv, TestClient(app) as tc:
        smtp_settings = Settings(
            _env_file=None,
            smtp_host="127.0.0.1",
            smtp_port=smtp_srv.port,
            smtp_username="",
            smtp_password="",
            smtp_from_email="security@briefready.test",
            smtp_use_tls=False,
            frontend_url="http://localhost:5173",
        )
        reg = tc.post(
            "/api/auth/register",
            json={
                "fullName": "Devon Brooks",
                "email": "devon@brooks.io",
                "password": "InitialPass99!",
                "confirmPassword": "InitialPass99!",
            },
        )
        assert reg.status_code == 201
        tc.headers.update({"X-CSRF-Token": reg.json()["csrfToken"]})

        brief = tc.post(
            "/api/briefs/analyze",
            json={
                "name": "Lockout Security Test",
                "clientName": "Acme Corp",
                "rawClientRequest": "Users sign in and submit weekly expenses.",
                "mode": "demo",
            },
        ).json()
        inv = tc.post(f"/api/briefs/{brief['id']}/invitations", json={"expiresInDays": 7, "mode": "demo"}).json()
        token = inv["invitationToken"]
        inv_id = inv["invitation"]["id"]

        # 5 wrong attempts trigger temporary lockout
        for _ in range(4):
            r = tc.post(f"/api/client-portal/{token}/verify", json={"accessCode": "WRONG1"})
            assert r.status_code == 401
        locked = tc.post(f"/api/client-portal/{token}/verify", json={"accessCode": "WRONG1"})
        assert locked.status_code == 429

        # Forgot password sends real email over SMTP & NEVER exposes token in response
        with patch("app.services.email_service.get_settings", return_value=smtp_settings):
            forgot = tc.post("/api/auth/forgot-password", json={"email": "devon@brooks.io"})
        assert forgot.status_code == 200
        forgot_body = forgot.json()
        assert forgot_body == {
            "accepted": True,
            "message": "If an account exists with this email, password reset instructions have been sent.",
        }
        assert "simulatedResetToken" not in forgot_body
        assert len(smtp_srv.messages) == 1
        reset_token = _extract_reset_token_from_raw_email(smtp_srv.messages[0])

        # Verify only hash is stored in DB
        with TestingSessionLocal() as db:
            rec = db.scalars(select(PasswordResetRecord)).first()
            assert rec is not None
            assert rec.token_hash == hash_secret(reset_token)
            assert rec.token_hash != reset_token
            assert rec.used_at is None

        # Reset password -> old session invalidated -> reuse blocked -> login with new password
        reset = tc.post(
            "/api/auth/reset-password",
            json={
                "token": reset_token,
                "newPassword": "UpdatedPass2027!",
                "confirmPassword": "UpdatedPass2027!",
            },
        )
        assert reset.status_code == 200
        assert tc.get("/api/auth/me").status_code == 401

        # Reusing the same token must fail
        reuse = tc.post(
            "/api/auth/reset-password",
            json={
                "token": reset_token,
                "newPassword": "AnotherPass2027!",
                "confirmPassword": "AnotherPass2027!",
            },
        )
        assert reuse.status_code == 401

        # Old password must fail; new password succeeds
        old_login = tc.post(
            "/api/auth/login",
            json={"email": "devon@brooks.io", "password": "InitialPass99!", "rememberMe": False},
        )
        assert old_login.status_code == 401

        relogin = tc.post(
            "/api/auth/login",
            json={"email": "devon@brooks.io", "password": "UpdatedPass2027!", "rememberMe": False},
        )
        assert relogin.status_code == 200

        # Expired session is rejected
        with TestingSessionLocal() as db:
            ses = db.scalars(select(SessionRecord).where(SessionRecord.revoked_at.is_(None))).first()
            assert ses is not None
            ses.expires_at = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat().replace("+00:00", "Z")
            inv_rec = db.get(ClientInvitationRecord, inv_id)
            assert inv_rec is not None
            db.commit()

        assert tc.get("/api/auth/me").status_code == 401


def test_password_reset_security_expiry_enumeration_and_rate_limit(app_and_session):
    app, TestingSessionLocal = app_and_session

    with _LocalSmtpCaptureServer() as smtp_srv, TestClient(app) as tc:
        smtp_settings = Settings(
            _env_file=None,
            smtp_host="127.0.0.1",
            smtp_port=smtp_srv.port,
            smtp_username="",
            smtp_password="",
            smtp_from_email="security@briefready.test",
            smtp_use_tls=False,
            frontend_url="http://localhost:5173",
        )
        tc.post(
            "/api/auth/register",
            json={
                "fullName": "Nora Lin",
                "email": "nora@lin.studio",
                "password": "StartPass2027!",
                "confirmPassword": "StartPass2027!",
            },
        )

        # Unregistered email returns identical generic message and sends NO email
        with patch("app.services.email_service.get_settings", return_value=smtp_settings):
            unknown_res = tc.post("/api/auth/forgot-password", json={"email": "nobody@unknown.test"})
        assert unknown_res.status_code == 200
        assert unknown_res.json() == {
            "accepted": True,
            "message": "If an account exists with this email, password reset instructions have been sent.",
        }
        assert len(smtp_srv.messages) == 0

        # Registered email triggers email, then expire token in DB
        with patch("app.services.email_service.get_settings", return_value=smtp_settings):
            reg_res = tc.post("/api/auth/forgot-password", json={"email": "nora@lin.studio"})
        assert reg_res.status_code == 200
        assert len(smtp_srv.messages) == 1
        expired_token = _extract_reset_token_from_raw_email(smtp_srv.messages[0])

        with TestingSessionLocal() as db:
            rec = db.scalars(
                select(PasswordResetRecord).where(
                    PasswordResetRecord.token_hash == hash_secret(expired_token)
                )
            ).first()
            assert rec is not None
            rec.expires_at = (datetime.now(timezone.utc) - timedelta(minutes=1)).isoformat().replace("+00:00", "Z")
            db.commit()

        exp_attempt = tc.post(
            "/api/auth/reset-password",
            json={
                "token": expired_token,
                "newPassword": "NewPass2027!",
                "confirmPassword": "NewPass2027!",
            },
        )
        assert exp_attempt.status_code == 401

        # Rate limit triggers 429 after 5 total forgot-password requests from same IP
        with patch("app.services.email_service.get_settings", return_value=smtp_settings):
            for idx in range(3):
                r = tc.post("/api/auth/forgot-password", json={"email": f"other{idx}@example.com"})
                assert r.status_code == 200
            limited = tc.post("/api/auth/forgot-password", json={"email": "other9@example.com"})
        assert limited.status_code == 429


def test_forgot_password_reports_unconfigured_and_failed_smtp_honestly(app_and_session):
    app, TestingSessionLocal = app_and_session
    password_reset_limiter.reset()

    with TestClient(app) as tc:
        tc.post(
            "/api/auth/register",
            json={
                "fullName": "Mia Patel",
                "email": "mia@patel.dev",
                "password": "StartPass2027!",
                "confirmPassword": "StartPass2027!",
            },
        )

        # 1. Unconfigured SMTP must return 503 (never falsely report email sent)
        unconfigured = Settings(_env_file=None, smtp_host="")
        with patch("app.services.email_service.get_settings", return_value=unconfigured):
            res_unconf = tc.post("/api/auth/forgot-password", json={"email": "mia@patel.dev"})
        assert res_unconf.status_code == 503
        assert res_unconf.json()["error"] == "smtp_not_configured"

        # 2. Unreachable SMTP server must return 502 and invalidate any created reset token
        # Bind and close an ephemeral port so connection fails immediately
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        s.bind(("127.0.0.1", 0))
        closed_port = s.getsockname()[1]
        s.close()

        broken_smtp = Settings(
            _env_file=None,
            smtp_host="127.0.0.1",
            smtp_port=closed_port,
            smtp_username="",
            smtp_password="",
            smtp_from_email="security@briefready.test",
            smtp_use_tls=False,
        )
        with patch("app.services.email_service.get_settings", return_value=broken_smtp):
            res_fail = tc.post("/api/auth/forgot-password", json={"email": "mia@patel.dev"})
        assert res_fail.status_code == 502
        assert res_fail.json()["error"] == "smtp_delivery_failed"

        with TestingSessionLocal() as db:
            recs = db.scalars(select(PasswordResetRecord)).all()
            assert len(recs) == 1
            assert recs[0].used_at is not None


def test_per_user_onboarding_status_persistence(app_and_session):
    app, _ = app_and_session

    with TestClient(app) as user_a, TestClient(app) as user_b:
        # User A registers -> onboardingCompleted defaults to False
        reg_a = user_a.post(
            "/api/auth/register",
            json={
                "fullName": "Alex Mercer",
                "email": "alex@mercer.design",
                "password": "MercerPass2027!",
                "confirmPassword": "MercerPass2027!",
            },
        )
        assert reg_a.status_code == 201
        data_a = reg_a.json()
        assert data_a["profile"]["onboardingCompleted"] is False
        assert data_a["profile"]["onboardingCompletedAt"] is None
        user_a.headers.update({"X-CSRF-Token": data_a["csrfToken"]})

        # User B registers independently -> unaffected
        reg_b = user_b.post(
            "/api/auth/register",
            json={
                "fullName": "Sam Rivera",
                "email": "sam@rivera.studio",
                "password": "RiveraPass2027!",
                "confirmPassword": "RiveraPass2027!",
            },
        )
        assert reg_b.status_code == 201
        assert reg_b.json()["profile"]["onboardingCompleted"] is False

        # User A completes onboarding
        done_a = user_a.post("/api/profile/onboarding", json={"completed": True})
        assert done_a.status_code == 200
        assert done_a.json()["profile"]["onboardingCompleted"] is True
        assert done_a.json()["profile"]["onboardingCompletedAt"] is not None

        # Persists on /api/auth/me
        me_a = user_a.get("/api/auth/me")
        assert me_a.status_code == 200
        assert me_a.json()["profile"]["onboardingCompleted"] is True

        # User B still has onboardingCompleted == False
        me_b = user_b.get("/api/auth/me")
        assert me_b.status_code == 200
        assert me_b.json()["profile"]["onboardingCompleted"] is False

        # Persists across logout and subsequent login for User A
        user_a.post("/api/auth/logout")
        login_a = user_a.post(
            "/api/auth/login",
            json={"email": "alex@mercer.design", "password": "MercerPass2027!", "rememberMe": False},
        )
        assert login_a.status_code == 200
        assert login_a.json()["profile"]["onboardingCompleted"] is True
