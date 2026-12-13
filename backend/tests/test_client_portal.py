from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database import Base, get_db
from app.main import create_app
from app.models import ClientInvitationRecord
from app.rate_limit import auth_limiter, portal_auth_limiter, portal_read_limiter, portal_submit_limiter
from app.seed import seed_demo_briefs
from unittest.mock import patch

from smtp_helpers import LocalSmtpCaptureServer, capture_settings, extract_otp_from_raw_email, parse_message


@pytest.fixture()
def client(tmp_path):
    auth_limiter.reset()
    portal_read_limiter.reset()
    portal_auth_limiter.reset()
    portal_submit_limiter.reset()

    db_file = tmp_path / "test_portal.db"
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
    app.state.test_session_maker = TestingSessionLocal
    with TestClient(app) as tc:
        reg = tc.post(
            "/api/auth/register",
            json={
                "fullName": "Samira Chen",
                "email": "samira@studio.test",
                "password": "StrongPassword123!",
                "confirmPassword": "StrongPassword123!",
                "studioName": "Chen Product Lab",
            },
        )
        assert reg.status_code == 201
        tc.headers.update({"X-CSRF-Token": reg.json()["csrfToken"]})
        with TestingSessionLocal() as db:
            seed_demo_briefs(db, force_reset=False, freelancer_id=reg.json()["freelancer"]["id"])
        yield tc


def test_full_client_clarification_portal_workflow(client: TestClient):
    # 1. Developer creates & analyzes a new brief
    raw_req = (
        "We need a mobile-friendly fitness studio booking portal. "
        "Members should log in and reserve reformer pilates classes. "
        "Maybe Stripe payments or class packs later."
    )
    create_res = client.post(
        "/api/briefs/analyze",
        json={
            "name": "CoreFlow Studio Booking",
            "clientName": "CoreFlow Pilates",
            "rawClientRequest": raw_req,
            "mode": "demo",
        },
    )
    assert create_res.status_code == 201
    brief = create_res.json()
    brief_id = brief["id"]

    # 2. Developer generates Client Questionnaire invitation
    inv_res = client.post(
        f"/api/briefs/{brief_id}/invitations",
        json={"clientEmail": "owner@coreflow.test", "expiresInDays": 14, "requireEmailOtp": False, "mode": "demo"},
    )
    assert inv_res.status_code == 201
    inv_data = inv_res.json()
    token = inv_data["invitationToken"]
    code = inv_data["accessCode"]
    inv_id = inv_data["invitation"]["id"]
    assert inv_data["invitation"]["status"] == "pending"
    assert inv_data["portalPath"].startswith("/client/invite/")
    assert len(inv_data["invitation"]["questions"]) >= 4
    assert len(inv_data["invitation"]["featurePriorities"]) >= 2

    # 3. Client opens metadata endpoint (must NOT expose internal developer risks/debt or questions before auth)
    meta_res = client.get(f"/api/client-portal/{token}")
    assert meta_res.status_code == 200
    meta = meta_res.json()
    assert meta["projectName"] == "CoreFlow Studio Booking"
    assert "risks" not in meta
    assert "questions" not in meta

    # 4. Wrong access code is rejected
    bad_verify = client.post(
        f"/api/client-portal/{token}/verify",
        json={"accessCode": "ZZZZZZ"},
    )
    assert bad_verify.status_code == 401

    # 5. Correct access code unlocks questionnaire & feature priorities
    ok_verify = client.post(
        f"/api/client-portal/{token}/verify",
        json={"accessCode": code},
    )
    assert ok_verify.status_code == 200
    portal_payload = ok_verify.json()
    questions = portal_payload["questions"]
    features = portal_payload["featurePriorities"]
    assert len(questions) >= 4

    # 5b. Client saves partial draft progress and resumes
    draft_res = client.post(
        f"/api/client-portal/{token}/save-draft",
        json={
            "accessCode": code,
            "responses": [{"questionId": questions[0]["id"], "selectedOptions": [questions[0]["options"][0]["value"]]}],
            "featurePriorities": [],
        },
    )
    assert draft_res.status_code == 200
    assert draft_res.json()["saved"] is True
    assert draft_res.json()["answeredQuestions"] == 1

    # 6. Client answers questions (including one 'Not sure yet' to trigger selective follow-up)
    responses = []
    for i, q in enumerate(questions):
        if q["questionType"] == "text":
            responses.append({"questionId": q["id"], "selectedOptions": [], "textAnswer": "Pilot with 30 VIP members first."})
        elif i == 1:
            responses.append({"questionId": q["id"], "selectedOptions": ["Not sure yet"]})
        else:
            first_opt = q["options"][0]["value"]
            responses.append({"questionId": q["id"], "selectedOptions": [first_opt]})

    # Mark features with many Must Haves + strict tight budget to verify mismatch detection
    feature_subs = [
        {"id": fp["id"], "clientPriority": "must_have"} for fp in features
    ]
    submit_res = client.post(
        f"/api/client-portal/{token}/submit",
        json={
            "accessCode": code,
            "responses": responses,
            "featurePriorities": feature_subs,
            "additionalFeatures": [
                {
                    "featureTitle": "Instructor Substitute Swap Board",
                    "featureDescription": "Allow instructors to trade class slots.",
                    "clientPriority": "must_have",
                },
                {
                    "featureTitle": "Waitlist SMS Auto-Notify",
                    "featureDescription": "Notify waitlisted members on cancellation.",
                    "clientPriority": "must_have",
                },
                {
                    "featureTitle": "Monthly Class Pack Auto-Renew",
                    "featureDescription": "Auto-renew 10-class packs.",
                    "clientPriority": "must_have",
                },
            ],
            "budgetPreference": {
                "approximateBudget": "Under $10,000",
                "budgetFlexibility": "strict",
                "preferredTimeline": "2-4 weeks (Urgent MVP)",
                "willingToPhase": "no",
                "essentialOverOptional": "yes",
                "additionalNotes": "Need launch before studio anniversary.",
            },
            "mode": "demo",
        },
    )
    assert submit_res.status_code == 200
    sub_body = submit_res.json()
    assert sub_body["submitted"] is True
    assert len(sub_body["mismatchWarnings"]) >= 1

    # 7. Verify brief updated in DB while preserving original rawClientRequest & separating evidence sources
    updated_brief = client.get(f"/api/briefs/{brief_id}").json()
    assert updated_brief["rawClientRequest"] == raw_req
    ev_sources = {ev["evidenceSource"] for ev in updated_brief["evidence"]}
    assert "original_request" in ev_sources
    assert "client_questionnaire" in ev_sources
    assert any("Instructor Substitute Swap Board" == r["title"] for r in updated_brief["requirements"])
    # Follow-up question generated for 'Not sure yet'
    assert any("Not sure yet" in q["question"] for q in updated_brief["questions"])

    # 7b. Verify one-time invitation is marked 'used' and cannot be reused or resubmitted
    reuse_meta = client.get(f"/api/client-portal/{token}")
    assert reuse_meta.status_code == 409
    assert reuse_meta.json()["error"] == "invitation_used"

    reuse_submit = client.post(
        f"/api/client-portal/{token}/submit",
        json={
            "accessCode": code,
            "responses": responses,
            "featurePriorities": feature_subs,
            "additionalFeatures": [],
            "budgetPreference": {
                "approximateBudget": "Under $10,000",
                "budgetFlexibility": "strict",
                "preferredTimeline": "2-4 weeks (Urgent MVP)",
                "willingToPhase": "no",
                "essentialOverOptional": "yes",
            },
            "mode": "demo",
        },
    )
    assert reuse_submit.status_code == 409
    assert reuse_submit.json()["error"] == "invitation_used"

    # 8. Developer inspects Client Responses & approves updates
    all_inv_list = client.get("/api/invitations").json()
    assert any(item["id"] == inv_id for item in all_inv_list)
    dev_inv_list = client.get(f"/api/briefs/{brief_id}/invitations").json()
    assert len(dev_inv_list) == 1
    assert dev_inv_list[0]["status"] == "used"
    assert dev_inv_list[0]["completionPercent"] >= 80
    assert len(dev_inv_list[0]["budgetPreference"]["mismatchWarnings"]) >= 1
    assert len(dev_inv_list[0]["auditLogs"]) >= 3

    review_res = client.post(
        f"/api/briefs/{brief_id}/invitations/{inv_id}/review",
        json={"reviewStatus": "approved", "approveUpdates": True},
    )
    assert review_res.status_code == 200
    assert review_res.json()["developerReviewStatus"] == "approved"


def test_invitation_security_otp_revoke_regenerate_expiry_and_rate_limit(client: TestClient):
    veloce = next(b for b in client.get("/api/briefs").json() if b["name"] == "Veloce B2B Ordering Portal")
    veloce_id = veloce["id"]

    # Create invitation with Email OTP enabled
    inv_res = client.post(
        f"/api/briefs/{veloce_id}/invitations",
        json={"clientEmail": "ops@veloce.coffee", "expiresInDays": 7, "requireEmailOtp": True, "mode": "demo"},
    )
    assert inv_res.status_code == 201
    inv_data = inv_res.json()
    token = inv_data["invitationToken"]
    code = inv_data["accessCode"]
    inv_id = inv_data["invitation"]["id"]

    # Verify without OTP fails with otp_required
    no_otp = client.post(f"/api/client-portal/{token}/verify", json={"accessCode": code})
    assert no_otp.status_code == 401
    assert no_otp.json()["error"] == "otp_required"

    # Request OTP: delivered by real SMTP to the client's address, never returned to the browser
    with LocalSmtpCaptureServer() as smtp_srv, patch(
        "app.services.email_service.get_settings", return_value=capture_settings(smtp_srv.port)
    ):
        otp_res = client.post(f"/api/client-portal/{token}/request-otp")
        assert otp_res.status_code == 200
        otp_body = otp_res.json()
        assert otp_body["sent"] is True
        assert otp_body["deliveryMode"] == "email"
        assert otp_body.get("simulatedOtpPreview") is None
        assert len(smtp_srv.messages) == 1
        assert parse_message(smtp_srv.messages[0])["To"] == "ops@veloce.coffee"
        otp = extract_otp_from_raw_email(smtp_srv.messages[0])
        assert otp not in otp_res.text

    with_otp = client.post(
        f"/api/client-portal/{token}/verify",
        json={"accessCode": code, "otpCode": otp},
    )
    assert with_otp.status_code == 200

    # Revoke blocks access
    rev_res = client.post(f"/api/briefs/{veloce_id}/invitations/{inv_id}/revoke")
    assert rev_res.status_code == 200
    assert rev_res.json()["status"] == "revoked"
    blocked = client.get(f"/api/client-portal/{token}")
    assert blocked.status_code == 403
    assert blocked.json()["error"] == "invitation_revoked"

    # Regenerate issues new token & invalidates old token
    regen_res = client.post(f"/api/briefs/{veloce_id}/invitations/{inv_id}/regenerate")
    assert regen_res.status_code == 200
    new_token = regen_res.json()["invitationToken"]
    new_code = regen_res.json()["accessCode"]
    assert new_token != token
    assert client.get(f"/api/client-portal/{token}").status_code == 404
    # Regenerated link also requires fresh OTP when requireEmailOtp=True
    assert client.post(
        f"/api/client-portal/{new_token}/verify",
        json={"accessCode": new_code},
    ).status_code == 401
    with LocalSmtpCaptureServer() as smtp_srv2, patch(
        "app.services.email_service.get_settings", return_value=capture_settings(smtp_srv2.port)
    ):
        assert client.post(f"/api/client-portal/{new_token}/request-otp").json()["sent"] is True
        new_otp = extract_otp_from_raw_email(smtp_srv2.messages[0])
    assert client.post(
        f"/api/client-portal/{new_token}/verify",
        json={"accessCode": new_code, "otpCode": new_otp},
    ).status_code == 200

    # Expired invitation returns 410
    SessionMaker = client.app.state.test_session_maker
    with SessionMaker() as db:
        inv_rec = db.get(ClientInvitationRecord, inv_id)
        assert inv_rec is not None
        inv_rec.expires_at = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat().replace("+00:00", "Z")
        db.commit()
    expired_res = client.get(f"/api/client-portal/{new_token}")
    assert expired_res.status_code == 410
    assert expired_res.json()["error"] == "invitation_expired"

    # Rate limit enforcement on verify endpoint
    portal_auth_limiter.reset()
    for _ in range(15):
        client.post(f"/api/client-portal/{new_token}/verify", json={"accessCode": "BADCODE"})
    limited = client.post(f"/api/client-portal/{new_token}/verify", json={"accessCode": "BADCODE"})
    assert limited.status_code == 429
    assert limited.json()["error"] == "rate_limit_exceeded"
