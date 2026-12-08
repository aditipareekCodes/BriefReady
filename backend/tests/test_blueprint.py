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
from app.schemas import (
    GeminiBlueprintElement,
    GeminiBlueprintJourney,
    GeminiBlueprintOutput,
    GeminiBlueprintRole,
    GeminiBlueprintScreen,
)


@pytest.fixture()
def client_and_second(tmp_path):
    auth_limiter.reset()
    portal_read_limiter.reset()
    portal_auth_limiter.reset()
    portal_submit_limiter.reset()

    db_file = tmp_path / "test_blueprint.db"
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
    with TestClient(app) as tc_a, TestClient(app) as tc_b, TestClient(app) as tc_public:
        reg_a = tc_a.post(
            "/api/auth/register",
            json={
                "fullName": "Aria Verma",
                "email": "aria@blueprint.test",
                "password": "StrongPassword123!",
                "confirmPassword": "StrongPassword123!",
                "studioName": "Verma Product Studio",
            },
        )
        assert reg_a.status_code == 201
        tc_a.headers.update({"X-CSRF-Token": reg_a.json()["csrfToken"]})

        reg_b = tc_b.post(
            "/api/auth/register",
            json={
                "fullName": "Other Freelancer",
                "email": "other@blueprint.test",
                "password": "StrongPassword123!",
                "confirmPassword": "StrongPassword123!",
            },
        )
        assert reg_b.status_code == 201
        tc_b.headers.update({"X-CSRF-Token": reg_b.json()["csrfToken"]})

        yield tc_a, tc_b, tc_public


def test_complete_blueprint_expectation_match_and_final_brief_workflow(client_and_second):
    tc_a, tc_b, tc_public = client_and_second

    # 1. Create a booking/pilates brief (verify non-ecommerce domain adaptation)
    raw_req = (
        "Members must log in before March 2027 to browse available pilates class timeslots, "
        "reserve reformer spots, and receive confirmation passes. Studio managers need an admin schedule overview."
    )
    br = tc_a.post(
        "/api/briefs/analyze",
        json={
            "name": "CoreFlow Studio Booking",
            "clientName": "CoreFlow Pilates",
            "rawClientRequest": raw_req,
            "mode": "demo",
        },
    ).json()
    brief_id = br["id"]

    # 2. Generate Visual Product Blueprint
    bp_res = tc_a.post(
        f"/api/briefs/{brief_id}/blueprint/generate",
        json={"mode": "demo", "strategy": "incremental"},
    )
    assert bp_res.status_code == 200
    bp = bp_res.json()
    assert bp["version"] == 1
    assert bp["generationMode"] == "deterministic"
    assert "Scheduling & Booking" in bp["productTypeLabel"]
    assert len(bp["screens"]) >= 3
    assert len(bp["userRoles"]) >= 1
    assert len(bp["userJourneys"]) >= 1

    # Verify AI suggestions are NOT marked confirmed automatically
    for sc in bp["screens"]:
        if sc["origin"] == "ai_suggested":
            assert sc["expectationStatus"] == "suggested"
            assert sc["freelancerApproved"] is False
            assert sc["clientConfirmed"] is False

    # Cross-account isolation on blueprint endpoints
    assert tc_b.get(f"/api/briefs/{brief_id}/blueprint").status_code == 403
    assert tc_b.post(
        f"/api/briefs/{brief_id}/blueprint/generate",
        json={"mode": "demo", "strategy": "incremental"},
    ).status_code == 403

    # 3. Invite client with blueprint enabled
    inv = tc_a.post(
        f"/api/briefs/{brief_id}/invitations",
        json={"expiresInDays": 14, "requireEmailOtp": False, "includeBlueprint": True, "mode": "demo"},
    ).json()
    token = inv["invitationToken"]
    code = inv["accessCode"]

    meta = tc_public.get(f"/api/client-portal/{token}").json()
    assert meta["includeBlueprint"] is True

    # Fetch client blueprint with invitation verification
    c_bp = tc_public.post(
        f"/api/client-portal/{token}/blueprint",
        json={"accessCode": code},
    )
    assert c_bp.status_code == 200
    c_bp_data = c_bp.json()
    assert len(c_bp_data["screens"]) == len(bp["screens"])

    s0 = c_bp_data["screens"][0]
    s1 = c_bp_data["screens"][1]
    s_last = c_bp_data["screens"][-1]
    el0 = s1["elements"][0]

    # 4. Client saves DRAFT feedback and resumes
    draft_items = [
        {
            "targetType": "screen",
            "targetId": s0["id"],
            "screenId": s0["id"],
            "targetTitle": s0["title"],
            "clientAction": "confirm",
            "clientExplanation": "Home hub matches our expectations.",
        },
        {
            "targetType": "screen",
            "targetId": s1["id"],
            "screenId": s1["id"],
            "targetTitle": s1["title"],
            "clientAction": "modify",
            "proposedChange": "Show instructor photo and remaining reformer count on each class card.",
            "clientExplanation": "Members always ask who teaches the class.",
        },
    ]
    draft_save = tc_public.post(
        f"/api/client-portal/{token}/blueprint/save-draft",
        json={"accessCode": code, "feedbackItems": draft_items},
    )
    assert draft_save.status_code == 200
    assert draft_save.json()["saved"] is True

    resumed_bp = tc_public.post(
        f"/api/client-portal/{token}/blueprint",
        json={"accessCode": code},
    ).json()
    assert len(resumed_bp["feedbackItems"]) == 2
    assert resumed_bp["feedbackItems"][0]["isDraft"] is True

    # 5. Client submits complete review + new screen + new element + element removal
    q_payload = tc_public.post(
        f"/api/client-portal/{token}/verify",
        json={"accessCode": code},
    ).json()
    final_fb_items = draft_items + [
        {
            "targetType": "screen",
            "targetId": s_last["id"],
            "screenId": s_last["id"],
            "targetTitle": s_last["title"],
            "clientAction": "reject",
            "clientExplanation": "Not needed for v1.",
        },
        {
            "targetType": "element",
            "targetId": el0["id"],
            "screenId": s1["id"],
            "targetTitle": el0["label"],
            "clientAction": "remove_element",
            "clientExplanation": "Simplify filters for launch.",
        },
        {
            "targetType": "new_screen",
            "targetTitle": "Waitlist & Pass Credits Screen",
            "clientAction": "request_new_screen",
            "clientExplanation": "Members need a screen showing remaining class pack credits.",
            "requestedLayoutType": "dashboard",
        },
        {
            "targetType": "new_element",
            "screenId": s0["id"],
            "targetTitle": "One-Click Next Class Check-In",
            "clientAction": "request_new_element",
            "clientExplanation": "Show upcoming booked class banner on home hub.",
        },
    ]

    sub_res = tc_public.post(
        f"/api/client-portal/{token}/submit",
        json={
            "accessCode": code,
            "responses": [
                {
                    "questionId": q["id"],
                    "selectedOptions": [q["options"][0]["value"]] if q["options"] else [],
                    "textAnswer": "Concrete class schedule rules confirmed.",
                }
                for q in q_payload["questions"]
            ],
            "featurePriorities": [
                {"id": fp["id"], "clientPriority": "must_have"}
                for fp in q_payload["featurePriorities"]
            ],
            "additionalFeatures": [],
            "budgetPreference": {
                "approximateBudget": "$15,000 - $25,000",
                "budgetFlexibility": "somewhat_flexible",
                "preferredTimeline": "2-3 months",
                "willingToPhase": "yes",
                "essentialOverOptional": "yes",
            },
            "blueprintFeedback": final_fb_items,
            "mode": "demo",
        },
    )
    assert sub_res.status_code == 200

    # Reuse blocked after submission
    assert tc_public.post(
        f"/api/client-portal/{token}/blueprint",
        json={"accessCode": code},
    ).status_code == 409

    # 6. Verify Expectation Match mutual confirmation rule!
    post_bp = tc_a.get(f"/api/briefs/{brief_id}/blueprint").json()
    assert post_bp["status"] == "client_reviewed"
    assert any(s["origin"] == "client_requested" and s["title"] == "Waitlist & Pass Credits Screen" for s in post_bp["screens"])

    modify_fb = next(f for f in post_bp["feedbackItems"] if f["clientAction"] == "modify")
    reject_fb = next(f for f in post_bp["feedbackItems"] if f["clientAction"] == "reject")
    req_screen_fb = next(f for f in post_bp["feedbackItems"] if f["clientAction"] == "request_new_screen")
    assert modify_fb["mutuallyConfirmed"] is False

    # Cannot mark a 'modify' item mutually confirmed directly without accepting/resolving
    blocked_confirm = tc_a.post(
        f"/api/briefs/{brief_id}/blueprint/feedback/{modify_fb['id']}/resolve",
        json={"resolution": "mark_mutually_confirmed"},
    )
    assert blocked_confirm.status_code == 409

    # Freelancer counter-proposes on reject -> remains NOT mutually confirmed!
    counter = tc_a.post(
        f"/api/briefs/{brief_id}/blueprint/feedback/{reject_fb['id']}/resolve",
        json={"resolution": "counter_propose", "note": "Keep read-only schedule view for staff only."},
    ).json()
    counter_fb = next(f for f in counter["feedbackItems"] if f["id"] == reject_fb["id"])
    assert counter_fb["mutuallyConfirmed"] is False

    # Freelancer accepts modified screen & requested new screen -> becomes mutually confirmed
    acc1 = tc_a.post(
        f"/api/briefs/{brief_id}/blueprint/feedback/{modify_fb['id']}/resolve",
        json={"resolution": "accept_client_change", "note": "Added instructor photo & spots badge."},
    )
    assert acc1.status_code == 200
    acc2 = tc_a.post(
        f"/api/briefs/{brief_id}/blueprint/feedback/{req_screen_fb['id']}/resolve",
        json={"resolution": "accept_client_change", "note": "Included Waitlist & Pass Credits in v1."},
    )
    assert acc2.status_code == 200

    # 7. Sync confirmed decisions to Final Brief (immutable rawClientRequest preserved!)
    synced = tc_a.post(f"/api/briefs/{brief_id}/blueprint/sync-final-brief")
    assert synced.status_code == 200
    brief_after = tc_a.get(f"/api/briefs/{brief_id}").json()
    assert brief_after["rawClientRequest"] == raw_req
    fb = brief_after["finalBrief"]
    assert fb["blueprintVersion"] == 1
    assert len(fb["confirmedScreens"]) >= 2
    assert len(fb["unresolvedDifferences"]) >= 1
    assert fb["clientFeedbackSummary"] is not None

    # 8. Safe incremental regeneration after adding a new requirement preserves confirmed & client_requested screens!
    tc_a.post(
        f"/api/briefs/{brief_id}/requirements",
        json={
            "title": "Stripe Auto-Pay Memberships",
            "explanation": "Recurring billing via Stripe monthly memberships.",
            "category": "unclear",
            "impactLevel": "high",
            "scopeBucket": "should_have",
        },
    )
    regen = tc_a.post(
        f"/api/briefs/{brief_id}/blueprint/generate",
        json={"mode": "demo", "strategy": "incremental"},
    )
    assert regen.status_code == 200
    regen_bp = regen.json()
    assert regen_bp["version"] == 2
    assert any(s["title"] == "Waitlist & Pass Credits Screen" for s in regen_bp["screens"])
    assert any(rev["action"] == "incremental_regeneration" for rev in regen_bp["revisions"])


def test_blueprint_gemini_failure_preserves_existing_and_verifies_quotes(client_and_second):
    tc_a, _, _ = client_and_second

    raw_req = "Students must log in and track module completion inside our online academy."
    br = tc_a.post(
        "/api/briefs/analyze",
        json={
            "name": "SkillBridge Academy",
            "clientName": "SkillBridge Edu",
            "rawClientRequest": raw_req,
            "mode": "demo",
        },
    ).json()
    brief_id = br["id"]

    # Initial deterministic blueprint
    first = tc_a.post(
        f"/api/briefs/{brief_id}/blueprint/generate",
        json={"mode": "demo", "strategy": "incremental"},
    ).json()
    assert first["version"] == 1

    # Mock Gemini failure in strict mode="gemini" -> returns 502 and preserves existing v1 blueprint intact!
    with patch(
        "app.services.gemini_service.GeminiService.generate_product_blueprint",
        side_effect=GeminiAPIError("Gemini service timeout"),
    ), patch("app.config.Settings.is_gemini_configured", True):
        fail_res = tc_a.post(
            f"/api/briefs/{brief_id}/blueprint/generate",
            json={"mode": "gemini", "strategy": "incremental"},
        )
        assert fail_res.status_code == 502
        preserved = tc_a.get(f"/api/briefs/{brief_id}/blueprint").json()
        assert preserved["version"] == 1

    # Mock Gemini returning a hallucinated client_stated quote -> downgraded to ai_suggested!
    hallucinated_out = GeminiBlueprintOutput(
        product_type_label="Online Education Platform",
        summary="Learning portal.",
        user_roles=[
            GeminiBlueprintRole(
                id="role-student",
                name="Student",
                description="Takes courses",
                entry_screen_slug="course-home",
            )
        ],
        user_journeys=[
            GeminiBlueprintJourney(
                role_id="role-student",
                title="Learning Flow",
                summary="Open course",
                step_screen_slugs=["course-home"],
                step_actions=["Start module"],
            )
        ],
        screens=[
            GeminiBlueprintScreen(
                slug="course-home",
                title="AI Crypto Payments Dashboard",
                role_ids=["role-student"],
                layout_type="dashboard",
                purpose="Accept crypto tuition payments",
                origin="client_stated",
                source_quote="Completely fabricated quote never written by client",
                elements=[
                    GeminiBlueprintElement(
                        id="el-fake",
                        element_type="action_button",
                        label="Pay with Bitcoin",
                        description="Simulated",
                        origin="client_stated",
                        source_quote="Nonexistent crypto quote",
                    )
                ],
            )
        ],
    )
    with patch(
        "app.services.gemini_service.GeminiService.generate_product_blueprint",
        return_value=hallucinated_out,
    ), patch("app.config.Settings.is_gemini_configured", True):
        checked_res = tc_a.post(
            f"/api/briefs/{brief_id}/blueprint/generate",
            json={"mode": "gemini", "strategy": "fresh_unlocked"},
        )
        assert checked_res.status_code == 200
        crypto_scr = next(
            s for s in checked_res.json()["screens"] if s["title"] == "AI Crypto Payments Dashboard"
        )
        assert crypto_scr["origin"] == "ai_suggested"
        assert crypto_scr["expectationStatus"] == "suggested"
        assert crypto_scr["elements"][0]["origin"] == "ai_suggested"
