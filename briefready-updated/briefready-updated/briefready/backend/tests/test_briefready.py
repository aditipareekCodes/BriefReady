import os
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database import Base, get_db
from app.exceptions import GeminiAPIError
from app.main import create_app
from app.rate_limit import auth_limiter, portal_auth_limiter, portal_read_limiter, portal_submit_limiter
from app.schemas import GeminiExtractedRequirement, GeminiExtractionOutput
from app.seed import seed_demo_briefs


@pytest.fixture()
def client(tmp_path):
    auth_limiter.reset()
    portal_read_limiter.reset()
    portal_auth_limiter.reset()
    portal_submit_limiter.reset()

    db_file = tmp_path / "test_briefready.db"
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
                "fullName": "Priya Nair",
                "email": "priya@briefready.test",
                "password": "StrongPassword123!",
                "confirmPassword": "StrongPassword123!",
                "studioName": "Nair Digital Studio",
            },
        )
        assert reg.status_code == 201
        csrf = reg.json()["csrfToken"]
        tc.headers.update({"X-CSRF-Token": csrf})
        freelancer_id = reg.json()["freelancer"]["id"]
        with TestingSessionLocal() as db:
            seed_demo_briefs(db, force_reset=False, freelancer_id=freelancer_id)
        yield tc


def test_health_and_demo_mode(client: TestClient):
    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.json()
    assert body["connected"] is True
    assert body["activeMode"] in {"demo", "gemini"}

    briefs_res = client.get("/api/briefs")
    assert briefs_res.status_code == 200
    assert len(briefs_res.json()) == 5


def test_clear_client_request_in_demo_mode(client: TestClient):
    payload = {
        "name": "FieldOps Dispatch Portal",
        "clientName": "Apex Solar",
        "rawClientRequest": (
            "Dispatchers must log in with Google SSO before March 1, 2027, view a weekly crew calendar, "
            "and export completed jobs as CSV every Friday."
        ),
        "mode": "demo",
    }
    res = client.post("/api/briefs/analyze", json=payload)
    assert res.status_code == 201
    brief = res.json()
    assert brief["analysisMode"] == "demo"
    confirmed = [r for r in brief["requirements"] if r["category"] == "confirmed"]
    assert len(confirmed) >= 1
    assert confirmed[0]["sourceEvidence"] in payload["rawClientRequest"]
    assert confirmed[0]["verificationStatus"] == "confirmed"


def test_vague_client_request_flags_unclear_and_questions(client: TestClient):
    payload = {
        "name": "Next-Gen Creator Hub",
        "clientName": "Luminary Media",
        "rawClientRequest": (
            "We want a super sleek, intuitive, modern AI-powered workspace that is fast, flexible, "
            "and scalable with smart notifications and maybe payments later."
        ),
        "mode": "demo",
    }
    res = client.post("/api/briefs/analyze", json=payload)
    assert res.status_code == 201
    brief = res.json()
    unclear = [r for r in brief["requirements"] if r["category"] == "unclear"]
    assert len(unclear) >= 1
    assert len(brief["questions"]) >= 1


def test_missing_information_creates_missing_reqs_and_questions(client: TestClient):
    payload = {
        "name": "Campus Shuttle Booking",
        "clientName": "Westridge University",
        "rawClientRequest": (
            "Students book a campus shuttle seat and receive a boarding pass code. "
            "Drivers view passenger names at each stop."
        ),
        "mode": "demo",
    }
    res = client.post("/api/briefs/analyze", json=payload)
    assert res.status_code == 201
    brief = res.json()
    missing = [r for r in brief["requirements"] if r["category"] == "missing"]
    assert len(missing) >= 1
    assert all(r["sourceEvidence"] is None for r in missing)
    assert any(q["priority"] == "high" for q in brief["questions"])


def test_contradictory_requirements_detected(client: TestClient):
    payload = {
        "name": "FinPulse Client Vault",
        "clientName": "Harborview Advisory",
        "rawClientRequest": (
            "Keep the v1 super lean and simple on a small budget. "
            "Clients must not have to create accounts or log in. "
            "Every client must see their personal saved tax vault and real-time custom ERP sync."
        ),
        "mode": "demo",
    }
    res = client.post("/api/briefs/analyze", json=payload)
    assert res.status_code == 201
    brief = res.json()
    contradictions = [r for r in brief["risks"] if r["kind"] == "contradiction"]
    assert len(contradictions) >= 1
    assert contradictions[0]["sourceEvidenceA"] is not None
    assert contradictions[0]["sourceEvidenceB"] is not None


def test_evidence_gate_downgrades_hallucinated_gemini_claim(client: TestClient):
    fake_output = GeminiExtractionOutput(
        requirements=[
            GeminiExtractedRequirement(
                title="Verified Login",
                explanation="Users log in with email.",
                category="confirmed",
                source_evidence="Users log in with email",
                impact_level="high",
                scope_bucket="must_have",
            ),
            GeminiExtractedRequirement(
                title="Hallucinated Blockchain Audit",
                explanation="Store every click on an immutable ledger.",
                category="confirmed",
                source_evidence="immutable blockchain ledger",
                impact_level="high",
                scope_bucket="must_have",
            ),
        ],
        project_overview="Overview",
        objectives=["Obj 1"],
        deliverables=["Deliv 1"],
        out_of_scope=[],
        acceptance_criteria=["AC 1"],
        assumptions_and_limitations=[],
    )

    with patch("app.services.gemini_service.GeminiService.extract_brief", return_value=fake_output):
        res = client.post(
            "/api/briefs/analyze",
            json={
                "name": "Portal Test",
                "clientName": "Acme Corp",
                "rawClientRequest": "Users log in with email and view monthly invoices.",
                "mode": "gemini",
            },
        )
    assert res.status_code == 201
    brief = res.json()
    by_title = {r["title"]: r for r in brief["requirements"]}
    assert by_title["Verified Login"]["category"] == "confirmed"
    assert by_title["Verified Login"]["verificationStatus"] == "confirmed"
    # Hallucinated quote MUST NOT remain confirmed!
    assert by_title["Hallucinated Blockchain Audit"]["category"] == "unclear"
    assert by_title["Hallucinated Blockchain Audit"]["verificationStatus"] != "confirmed"


def test_gemini_api_failure_handled_gracefully(client: TestClient):
    with patch(
        "app.services.gemini_service.GeminiService.extract_brief",
        side_effect=GeminiAPIError("Upstream quota exceeded"),
    ):
        res = client.post(
            "/api/briefs/analyze",
            json={
                "name": "Failure Test",
                "clientName": "Acme",
                "rawClientRequest": "Users log in and download weekly PDF reports.",
                "mode": "gemini",
            },
        )
    assert res.status_code == 502
    assert res.json()["error"] == "gemini_api_error"
    assert "quota exceeded" in res.json()["detail"].lower()


def test_edit_save_decision_resolution_and_scope_comparison(client: TestClient):
    veloce = next(b for b in client.get("/api/briefs").json() if b["name"] == "Veloce B2B Ordering Portal")
    veloce_id = veloce["id"]
    dec_id = veloce["decisions"][0]["id"]

    # 1. Resolve a decision and verify persistence on GET
    res = client.post(
        f"/api/briefs/{veloce_id}/decisions/{dec_id}/resolve",
        json={"answer": "Use carrier tracking URLs for v1"},
    )
    assert res.status_code == 200
    dec = next(d for d in res.json()["decisions"] if d["id"] == dec_id)
    assert dec["status"] == "answered"
    assert dec["resolvedAnswer"] == "Use carrier tracking URLs for v1"

    # 2. Edit and save final brief
    updated_fb = {
        "projectOverview": "Updated Veloce B2B portal overview.",
        "objectives": ["Ship lean v1 by Feb 15"],
        "deliverables": ["Wholesale Portal", "QuickBooks CSV"],
        "outOfScope": ["Live GPS map"],
        "acceptanceCriteria": ["Cafes reorder in 2 clicks"],
        "assumptionsAndLimitations": ["Carrier tracking URLs used in v1"],
    }
    fb_res = client.put(f"/api/briefs/{veloce_id}/final-brief", json=updated_fb)
    assert fb_res.status_code == 200
    assert fb_res.json()["finalBrief"]["projectOverview"] == "Updated Veloce B2B portal overview."

    # 3. Scope comparison
    cmp_res = client.post(
        f"/api/briefs/{veloce_id}/scenarios/compare",
        json={
            "title": "Add Multi-Warehouse Inventory",
            "originalSummary": "Single roastery stock panel. QuickBooks CSV export.",
            "proposedChange": "Multi-warehouse stock allocation. QuickBooks CSV export. Automated low-stock Slack alert.",
            "mode": "demo",
        },
    )
    assert cmp_res.status_code == 201
    sc = cmp_res.json()
    assert len(sc["addedRequirements"]) >= 1
    assert len(sc["removedRequirements"]) >= 1

    # 4. Verify persistence in fresh GET
    get_res = client.get(f"/api/briefs/{veloce_id}")
    assert get_res.status_code == 200
    persisted = get_res.json()
    assert persisted["finalBrief"]["projectOverview"] == "Updated Veloce B2B portal overview."
    assert any(s["title"] == "Add Multi-Warehouse Inventory" for s in persisted["scenarios"])

    # 5. Health check endpoint
    hc_res = client.get(f"/api/briefs/{veloce_id}/health-check")
    assert hc_res.status_code == 200
    assert "overallHealth" in hc_res.json()


def test_gemini_unavailable_vs_auto_fallback(client: TestClient):
    # Force gemini when GEMINI_API_KEY is empty -> 503
    with patch("app.config.Settings.is_gemini_configured", False):
        res_err = client.post(
            "/api/briefs/analyze",
            json={
                "name": "Key Missing Test",
                "clientName": "Acme",
                "rawClientRequest": "Users log in and view weekly dashboard analytics.",
                "mode": "gemini",
            },
        )
        assert res_err.status_code == 503
        assert res_err.json()["error"] == "gemini_unavailable"

        # Auto mode falls back gracefully to Demo Mode
        res_auto = client.post(
            "/api/briefs/analyze",
            json={
                "name": "Auto Fallback Test",
                "clientName": "Acme",
                "rawClientRequest": "Users log in and view weekly dashboard analytics.",
                "mode": "auto",
            },
        )
        assert res_auto.status_code == 201
        assert res_auto.json()["analysisMode"] == "demo"


def test_requirement_crud_question_flow_risk_toggle_and_reset(client: TestClient):
    veloce = next(b for b in client.get("/api/briefs").json() if b["name"] == "Veloce B2B Ordering Portal")
    veloce_id = veloce["id"]
    risk_id = veloce["risks"][0]["id"]
    q_id = veloce["questions"][0]["id"]

    # Add requirement claiming confirmed WITHOUT quote -> auto-downgraded to unclear
    add_res = client.post(
        f"/api/briefs/{veloce_id}/requirements",
        json={
            "title": "Unquoted Requirement",
            "explanation": "Trying to confirm without source quote.",
            "category": "confirmed",
            "sourceEvidence": None,
            "impactLevel": "medium",
            "scopeBucket": "should_have",
        },
    )
    assert add_res.status_code == 200
    added = next(r for r in add_res.json()["requirements"] if r["title"] == "Unquoted Requirement")
    assert added["category"] == "unclear"

    # Toggle risk resolved
    risk_res = client.post(f"/api/briefs/{veloce_id}/risks/{risk_id}/toggle")
    assert risk_res.status_code == 200
    toggled = next(r for r in risk_res.json()["risks"] if r["id"] == risk_id)
    assert toggled["resolved"] is True

    # Mark question sent & answer it
    sent_res = client.post(f"/api/briefs/{veloce_id}/questions/{q_id}/sent")
    assert sent_res.status_code == 200
    ans_res = client.post(
        f"/api/briefs/{veloce_id}/questions/{q_id}/answer",
        json={"answer": "Use UPS courier tracking links for v1"},
    )
    assert ans_res.status_code == 200
    q = next(item for item in ans_res.json()["questions"] if item["id"] == q_id)
    assert q["status"] == "answered"

    # Demo reset restores clean state
    reset_res = client.post("/api/demo/reset")
    assert reset_res.status_code == 200
    assert len(reset_res.json()) == 5

    # Missing brief returns 404
    not_found = client.get("/api/briefs/does-not-exist")
    assert not_found.status_code == 404
    assert not_found.json()["error"] == "brief_not_found"
