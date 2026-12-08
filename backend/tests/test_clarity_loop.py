from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database import Base, get_db
from app.exceptions import GeminiAPIError
from app.main import create_app
from app.rate_limit import (
    auth_limiter,
    portal_auth_limiter,
    portal_read_limiter,
    portal_submit_limiter,
)
from app.schemas import GeminiClarityEvaluationOutput, GeminiClarityItem


@pytest.fixture()
def client(tmp_path):
    auth_limiter.reset()
    portal_read_limiter.reset()
    portal_auth_limiter.reset()
    portal_submit_limiter.reset()

    db_file = tmp_path / "test_clarity_loop.db"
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
                "fullName": "Nadia Lin",
                "email": "nadia@clarity.test",
                "password": "StrongPassword123!",
                "confirmPassword": "StrongPassword123!",
                "studioName": "Clarity Lab",
            },
        )
        assert reg.status_code == 201
        tc.headers.update({"X-CSRF-Token": reg.json()["csrfToken"]})
        yield tc


def test_clarity_loop_complete_vague_partial_contradictory_and_unanswered_responses(client: TestClient):
    # Create a brief that has a clear login requirement, unclear payment/notifications, and missing integrations
    raw_req = (
        "Cafes must log in to their wholesale portal account and export CSV reports. "
        "We want Stripe payments or maybe Net-30 invoicing later, plus a simple dashboard and notifications."
    )
    create_res = client.post(
        "/api/briefs/analyze",
        json={
            "name": "RoastFlow Wholesale Portal",
            "clientName": "RoastFlow Co.",
            "rawClientRequest": raw_req,
            "mode": "demo",
        },
    )
    assert create_res.status_code == 201
    brief = create_res.json()
    brief_id = brief["id"]

    # Initial Clarity Loop dashboard reflects confirmed vs still_unclear items
    init_dash = client.get(f"/api/briefs/{brief_id}/clarity-loop")
    assert init_dash.status_code == 200
    init_data = init_dash.json()
    assert init_data["summary"]["totalRequirements"] == len(brief["requirements"])
    assert init_data["summary"]["confirmedCount"] >= 1
    assert init_data["summary"]["stillUnclearCount"] >= 1

    # Generate Client Invitation -> linked requirements become awaiting_response
    inv_res = client.post(
        f"/api/briefs/{brief_id}/invitations",
        json={"expiresInDays": 14, "requireEmailOtp": False, "mode": "demo"},
    )
    assert inv_res.status_code == 201
    token = inv_res.json()["invitationToken"]
    code = inv_res.json()["accessCode"]

    awaiting_dash = client.get(f"/api/briefs/{brief_id}/clarity-loop").json()
    assert awaiting_dash["summary"]["awaitingResponseCount"] >= 1

    verify_payload = client.post(
        f"/api/client-portal/{token}/verify",
        json={"accessCode": code},
    ).json()
    questions = verify_payload["questions"]
    features = verify_payload["featurePriorities"]

    # Construct varied client responses:
    # - 1 unanswered question (omit last linked question)
    # - 1 vague text / 'Not sure yet'
    # - 1 partial ('probably' / Need More Information)
    # - 1 contradictory ('Not applicable' on authentication while original request requires login)
    # - 1 concrete & specific clarification
    responses = []
    skipped_one = False
    for idx, q in enumerate(questions):
        q_low = q["prompt"].lower()
        if q["linkedRequirementId"] and not skipped_one and idx > 1:
            # Leave one linked requirement completely unanswered!
            skipped_one = True
            continue
        if q["category"] == "authentication":
            responses.append(
                {
                    "questionId": q["id"],
                    "selectedOptions": ["Not applicable"],
                    "textAnswer": "No login needed at all",
                }
            )
        elif "stripe" in q_low or q["category"] == "payments":
            responses.append(
                {
                    "questionId": q["id"],
                    "selectedOptions": ["Other"],
                    "otherText": "Stripe cards for now, still deciding Net-30 rules",
                }
            )
        elif idx == 0:
            responses.append(
                {
                    "questionId": q["id"],
                    "selectedOptions": ["Not sure yet"],
                }
            )
        elif q["questionType"] == "text":
            responses.append(
                {
                    "questionId": q["id"],
                    "selectedOptions": [],
                    "textAnswer": "tbd",
                }
            )
        else:
            responses.append(
                {
                    "questionId": q["id"],
                    "selectedOptions": [q["options"][0]["value"]],
                    "textAnswer": "Launch with role-based CSV reports and weekly digest emails.",
                }
            )

    feature_subs = [
        {
            "id": fp["id"],
            "clientPriority": "need_more_info" if i == 0 else "must_have",
        }
        for i, fp in enumerate(features)
    ]

    sub_res = client.post(
        f"/api/client-portal/{token}/submit",
        json={
            "accessCode": code,
            "responses": responses,
            "featurePriorities": feature_subs,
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
    assert sub_res.status_code == 200

    dash = client.get(f"/api/briefs/{brief_id}/clarity-loop").json()
    reqs = dash["requirements"]
    statuses = {r["currentStatus"] for r in reqs}

    # Contradiction caught, vague/unanswered kept still_unclear, complete answers clarified
    assert "conflicting" in statuses
    assert "still_unclear" in statuses
    assert dash["summary"]["awaitingResponseCount"] == 0

    # Original request preserved immutably on every record
    for item in reqs:
        assert item["originalRequirementText"]
        assert item["originalSource"]
        assert item["resolutionExplanation"]
        assert len(item["revisions"]) >= 2

    # Pick an unresolved item and test freelancer review: request_clarification -> no duplicate question, then mark_resolved
    unresolved = next(r for r in reqs if r["currentStatus"] in {"still_unclear", "partially_clarified", "conflicting"})
    assert unresolved["followUpQuestion"] is not None
    prior_history_len = len(unresolved["askedQuestionsHistory"])

    req_more = client.post(
        f"/api/briefs/{brief_id}/clarity-loop/{unresolved['id']}/review",
        json={
            "action": "request_clarification",
            "reason": "Need exact threshold rule before engineering.",
            "followUpQuestion": unresolved["followUpQuestion"],  # Attempt same prompt -> service must avoid repeating verbatim
        },
    )
    assert req_more.status_code == 200
    req_more_body = req_more.json()
    assert req_more_body["currentStatus"] == "awaiting_response"
    assert req_more_body["freelancerReviewStatus"] == "clarification_requested"
    assert len(req_more_body["askedQuestionsHistory"]) >= prior_history_len + 1
    assert req_more_body["followUpQuestion"] != unresolved["followUpQuestion"]

    # Manual resolve requires reason
    missing_reason = client.post(
        f"/api/briefs/{brief_id}/clarity-loop/{unresolved['id']}/review",
        json={"action": "mark_resolved", "reason": ""},
    )
    assert missing_reason.status_code == 422

    manual_ok = client.post(
        f"/api/briefs/{brief_id}/clarity-loop/{unresolved['id']}/review",
        json={
            "action": "mark_resolved",
            "reason": "Client confirmed on phone call: Stripe card checkout only for v1.",
        },
    )
    assert manual_ok.status_code == 200
    resolved_body = manual_ok.json()
    assert resolved_body["currentStatus"] == "clarified"
    assert resolved_body["freelancerReviewStatus"] == "manually_resolved"
    assert any(ev["sourceType"] == "freelancer_resolution" for ev in resolved_body["supportingEvidence"])
    assert len(resolved_body["revisions"]) >= 4


def test_clarity_loop_ai_failure_retains_status_and_blocks_hallucinated_quotes(client: TestClient):
    raw_req = "Users log in and need a sleek dashboard with smart notifications."
    brief = client.post(
        "/api/briefs/analyze",
        json={
            "name": "PulseTrack Analytics",
            "clientName": "PulseTrack Inc.",
            "rawClientRequest": raw_req,
            "mode": "demo",
        },
    ).json()
    brief_id = brief["id"]

    inv = client.post(
        f"/api/briefs/{brief_id}/invitations",
        json={"expiresInDays": 7, "mode": "demo"},
    ).json()
    token = inv["invitationToken"]
    code = inv["accessCode"]
    q_payload = client.post(f"/api/client-portal/{token}/verify", json={"accessCode": code}).json()

    # Submit a vague answer first in demo mode
    client.post(
        f"/api/client-portal/{token}/submit",
        json={
            "accessCode": code,
            "responses": [{"questionId": q["id"], "selectedOptions": ["Not sure yet"]} for q in q_payload["questions"]],
            "featurePriorities": [{"id": fp["id"], "clientPriority": "should_have"} for fp in q_payload["featurePriorities"]],
            "additionalFeatures": [],
            "budgetPreference": {
                "approximateBudget": "$10,000 - $20,000",
                "budgetFlexibility": "flexible",
                "preferredTimeline": "1-2 months",
                "willingToPhase": "yes",
                "essentialOverOptional": "yes",
            },
            "mode": "demo",
        },
    )

    pre_dash = client.get(f"/api/briefs/{brief_id}/clarity-loop").json()
    pre_statuses = {r["id"]: r["currentStatus"] for r in pre_dash["requirements"]}

    # 1. Mock Gemini API failure -> must retain previous statuses and flag for manual review!
    with patch("app.services.gemini_service.GeminiService.evaluate_clarity_loop", side_effect=GeminiAPIError("Upstream 503")), \
         patch("app.config.Settings.is_gemini_configured", True):
        fail_eval = client.post(
            f"/api/briefs/{brief_id}/clarity-loop/evaluate",
            json={"mode": "gemini"},
        )
        assert fail_eval.status_code == 200
        fail_data = fail_eval.json()
        assert fail_data["summary"]["manualReviewCount"] == len(fail_data["requirements"])
        for req in fail_data["requirements"]:
            assert req["currentStatus"] == pre_statuses[req["id"]]
            assert req["manualReviewFlagged"] is True
            assert req["revisions"][0]["action"] == "ai_failed_retained"

    # 2. Mock Gemini hallucinating a verified client quote for a vague 'Not sure yet' submission -> downgraded to still_unclear!
    unclear_req = next(r for r in pre_dash["requirements"] if r["currentStatus"] == "still_unclear")
    hallucinated = GeminiClarityEvaluationOutput(
        evaluations=[
            GeminiClarityItem(
                requirement_id=unclear_req["requirementId"],
                evaluated_status="clarified",
                resolution_explanation="Client confirmed everything in full.",
                cited_original_quote="Nonexistent original quote xyz",
                cited_client_quote="Hallucinated client guarantee that was never submitted",
            )
        ]
    )
    with patch("app.services.gemini_service.GeminiService.evaluate_clarity_loop", return_value=hallucinated), \
         patch("app.config.Settings.is_gemini_configured", True):
        ev_res = client.post(
            f"/api/briefs/{brief_id}/clarity-loop/evaluate",
            json={"mode": "gemini"},
        )
        assert ev_res.status_code == 200
        checked = next(r for r in ev_res.json()["requirements"] if r["id"] == unclear_req["id"])
        assert checked["currentStatus"] == "still_unclear"
