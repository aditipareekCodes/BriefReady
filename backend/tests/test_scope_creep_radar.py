"""
Scope Creep Radar: classification against the approved agreement, evidence, estimates, de-duplication,
freelancer workflow, client portal decisions, version history and GitHub/Jira integration scanning.
All analysis here is rule-based (mode=demo) so it is deterministic and needs no Gemini key.
"""
from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app.database import Base, get_db
from app.main import create_app
from app.models import (
    ApprovedBriefVersionRecord,
    BriefRecord,
    ChangeRequestRecord,
    GitHubRepositoryMappingRecord,
    GitHubWebhookEventRecord,
    JiraWebhookEventRecord,
    RequirementRecord,
    ScopeChangeEventRecord,
)
from app.rate_limit import ai_analysis_limiter, auth_limiter, portal_auth_limiter, portal_read_limiter, portal_submit_limiter
from app.services.agreement_service import AgreementService

NOW = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")

REQUIREMENTS = [
    ("BR-001", "Wholesale buyer login", "Approved cafe buyers sign in with email and password to see contract pricing."),
    ("BR-002", "Two-click reorder", "Buyers reorder a previous shipment from order history in two clicks."),
    ("BR-003", "Stripe checkout", "Checkout with Stripe card payment or approved Net-30 invoice terms."),
    ("BR-004", "Inventory CSV export", "Admin exports SKU inventory adjustments as a QuickBooks-ready CSV file."),
]


@pytest.fixture()
def radar(tmp_path):
    for limiter in (auth_limiter, ai_analysis_limiter, portal_read_limiter, portal_auth_limiter, portal_submit_limiter):
        limiter.reset()
    engine = create_engine(f"sqlite:///{tmp_path / 'radar.db'}", connect_args={"check_same_thread": False})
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
            json={"fullName": "Radar Owner", "email": "radar@briefready.test", "password": "StrongPassword123!",
                  "confirmPassword": "StrongPassword123!"},
        )
        tc.headers.update({"X-CSRF-Token": reg.json()["csrfToken"]})
        brief = tc.post(
            "/api/briefs/analyze",
            json={"name": "Veloce Wholesale", "clientName": "Veloce", "rawClientRequest": "Wholesale ordering portal for cafes.",
                  "mode": "demo"},
        ).json()
        bid = brief["id"]
        with Session() as db:
            b = db.get(BriefRecord, bid)
            for r in list(b.requirements):
                db.delete(r)
            db.flush()
            for i, (code, title, expl) in enumerate(REQUIREMENTS):
                db.add(RequirementRecord(
                    id=f"req-t{i}", brief_id=bid, position=i, requirement_code=code, title=title, explanation=expl,
                    category="confirmed", source_evidence=expl, evidence_source="client_questionnaire",
                    verification_status="confirmed", impact_level="medium", scope_bucket="must_have",
                    dependencies_json=[], origin="user_edited", created_at=NOW, updated_at=NOW,
                    confirmation_history_json=[],
                ))
            b.budget_range = "INR 4-5 lakh"
            b.target_deadline = "2027-02-15"
            b.final_brief_json = {
                "projectOverview": "Wholesale ordering portal for cafe partners.",
                "objectives": ["Replace spreadsheet ordering."],
                "deliverables": ["Authenticated wholesale buyer portal with contract price lists"],
                "outOfScope": ["Live ERP or QuickBooks API sync (CSV export only in v1)", "Native mobile apps for Android and iOS"],
                "acceptanceCriteria": ["Approved wholesale buyer sees negotiated unit prices upon login."],
                "assumptionsAndLimitations": [],
            }
            db.commit()
            db.refresh(b)
            ver = AgreementService.create_version(db, brief=b, freelancer_id=b.freelancer_id, change_summary="v1")
            rec = db.get(ApprovedBriefVersionRecord, ver.id)
            rec.status = "approved"
            rec.freelancer_approved_at = rec.client_approved_at = NOW
            db.commit()
        yield tc, Session, bid


def _analyze(tc, bid, title, text, **extra):
    return tc.post(f"/api/briefs/{bid}/scope-creep/analyze",
                   json={"title": title, "requestText": text, "mode": "demo", **extra})


def _action(tc, bid, cid, action, **extra):
    return tc.post(f"/api/briefs/{bid}/scope-creep/{cid}/action", json={"action": action, **extra})


def test_classification_uses_approved_agreement_with_evidence(radar):
    tc, Session, bid = radar
    inside = _analyze(tc, bid, "Reorder button", "Buyers want to reorder a previous shipment from their order history.").json()
    assert inside["classification"] == "IN_SCOPE"
    assert inside["status"] == "in_scope"
    assert "BR-002" in inside["relatedRequirementCodes"]
    assert inside["referenceBasis"] == "approved_agreement" and inside["referenceVersionNumber"] == 1
    assert any(e["reference"] == "BR-002" and e["quote"] for e in inside["evidence"])
    assert inside["estimateAvailable"] is False and inside["estimatedAdditionalCost"] == 0

    excluded = _analyze(tc, bid, "ERP sync", "Please add live QuickBooks API sync instead of the CSV export.").json()
    assert excluded["classification"] == "OUT_OF_SCOPE"
    assert excluded["confidence"] == "high"
    assert any(e["kind"] == "out_of_scope" for e in excluded["evidence"])
    assert excluded["estimateAvailable"] is True and excluded["estimateCategory"] == "integration"
    assert excluded["estimatedAdditionalCost"] == pytest.approx(excluded["estimatedAdditionalHours"] * 1000.0)
    assert excluded["currencyCode"] == "INR"
    assert excluded["recommendedAction"] == "send_change_request"

    unrelated = _analyze(tc, bid, "Loyalty programme", "Reward points for baristas every month with tiers and badges.").json()
    assert unrelated["classification"] == "OUT_OF_SCOPE"
    assert unrelated["evidence"][0]["kind"] == "no_match"
    # No known work category -> no invented estimate
    assert unrelated["estimateAvailable"] is False and unrelated["estimatedAdditionalHours"] == 0
    assert unrelated["recommendedAction"] == "add_estimate_then_send"

    partial = _analyze(tc, bid, "Checkout extras",
                       "Add Apple Pay wallet and gift cards to the Stripe checkout payment step.").json()
    assert partial["classification"] == "AMBIGUOUS"
    assert partial["status"] == "needs_clarification"
    assert "BR-003" in partial["relatedRequirementCodes"]
    assert partial["clarificationQuestions"] and partial["clarificationQuestions"][0]["code"] == "confirm_part_of_requirement"
    assert partial["estimateAvailable"] is False

    vague = _analyze(tc, bid, "Hmm", "Make it better.").json()
    assert vague["classification"] == "AMBIGUOUS"
    assert vague["clarificationQuestions"][0]["code"] == "describe_expected_behaviour"


def test_duplicates_are_rejected(radar):
    tc, Session, bid = radar
    first = _analyze(tc, bid, "Loyalty", "Reward points for baristas with tiers.")
    assert first.status_code == 201
    dup = _analyze(tc, bid, "Loyalty", "Reward points for baristas with tiers.")
    assert dup.status_code == 409 and dup.json()["error"] == "change_request_duplicate"


def test_freelancer_workflow_client_decision_and_history(radar):
    tc, Session, bid = radar
    cr = _analyze(tc, bid, "Loyalty programme", "Reward points for baristas every month with tiers and badges.").json()
    # Out of scope without an estimate cannot be sent yet
    blocked = _action(tc, bid, cr["id"], "send_to_client")
    assert blocked.status_code == 409 and blocked.json()["error"] == "change_request_needs_freelancer_review"
    est = _action(tc, bid, cr["id"], "update_estimate", estimatedAdditionalHours=10, note="Points ledger + admin UI").json()
    assert est["estimateAvailable"] is True and est["estimatedAdditionalCost"] == 10000.0
    assert est["estimatedDaysMin"] == 2 and est["estimatedDaysMax"] == 2
    sent = _action(tc, bid, cr["id"], "send_to_client", note="This is new work; here is the quote.").json()
    assert sent["status"] == "awaiting_client" and sent["freelancerResponse"].startswith("This is new work")
    # Invalid transition
    bad = _action(tc, bid, cr["id"], "send_to_client")
    assert bad.status_code == 409 and bad.json()["error"] == "change_request_invalid_transition"

    inv = tc.post(f"/api/briefs/{bid}/invitations", json={"expiresInDays": 7, "mode": "demo"}).json()
    token, code = inv["invitationToken"], inv["accessCode"]
    listed = tc.post(f"/api/client-portal/{token}/change-requests", json={"accessCode": code})
    assert listed.status_code == 200
    items = listed.json()
    assert [i["id"] for i in items] == [cr["id"]]
    assert "events" not in items[0] and "freelancerDecision" not in items[0]

    wrong = tc.post(f"/api/client-portal/{token}/change-requests", json={"accessCode": "WRONG1"})
    assert wrong.status_code == 401

    no_note = tc.post(f"/api/client-portal/{token}/change-requests/{cr['id']}/decision",
                      json={"accessCode": code, "decision": "request_clarification"})
    assert no_note.status_code == 422
    clar = tc.post(f"/api/client-portal/{token}/change-requests/{cr['id']}/decision",
                   json={"accessCode": code, "decision": "request_clarification", "note": "Can tiers wait for v2?"}).json()
    assert clar["status"] == "clarification_requested" and clar["clientResponse"] == "Can tiers wait for v2?"

    _action(tc, bid, cr["id"], "update_estimate", estimatedAdditionalHours=6)
    resent = _action(tc, bid, cr["id"], "send_to_client", note="Without tiers: 6 h.").json()
    assert resent["status"] == "awaiting_client" and resent["revision"] == 2

    accepted = tc.post(f"/api/client-portal/{token}/change-requests/{cr['id']}/decision",
                       json={"accessCode": code, "decision": "accept"}).json()
    assert accepted["status"] == "approved"
    again = tc.post(f"/api/client-portal/{token}/change-requests/{cr['id']}/decision",
                    json={"accessCode": code, "decision": "reject"})
    assert again.status_code == 409 and again.json()["error"] == "change_request_not_pending"

    final = next(c for c in tc.get(f"/api/briefs/{bid}/scope-creep").json() if c["id"] == cr["id"])
    assert final["resultingVersionNumber"] == 2
    kinds = [e["eventType"] for e in final["events"]]
    assert kinds[0] == "created"
    for k in ("estimate_updated", "sent_to_client", "client_request_clarification", "client_accept", "agreement_version_created"):
        assert k in kinds
    assert any(e["actorRole"] == "client" for e in final["events"])

    versions = tc.get(f"/api/briefs/{bid}/agreements").json()
    assert [v["versionNumber"] for v in versions][:2] == [2, 1]
    assert versions[1]["status"] == "approved"  # v1 preserved untouched
    with Session() as db:
        new_req = db.scalars(select(RequirementRecord).where(RequirementRecord.brief_id == bid,
                                                             RequirementRecord.requirement_code == "BR-005")).one()
        assert new_req.title == "Loyalty programme"
        assert db.scalars(select(ScopeChangeEventRecord).where(ScopeChangeEventRecord.change_request_id == cr["id"])).all()

    # An approved change now counts as part of the scope for the next comparison
    follow_up = _analyze(tc, bid, "Loyalty points", "Show reward points for baristas on the monthly tiers badge page.").json()
    assert follow_up["classification"] in {"IN_SCOPE", "AMBIGUOUS"}
    assert any(e["kind"] == "approved_change" for e in follow_up["evidence"])


def test_reclassify_reject_reopen_and_summary(radar):
    tc, Session, bid = radar
    a = _analyze(tc, bid, "Reorder", "Buyers reorder a previous shipment from order history.").json()
    b = _analyze(tc, bid, "ERP sync", "Please add live QuickBooks API sync instead of the CSV export.").json()
    c = _analyze(tc, bid, "Checkout extras", "Add Apple Pay wallet and gift cards to the Stripe checkout payment step.").json()

    out = _action(tc, bid, c["id"], "mark_out_of_scope").json()
    assert out["classification"] == "OUT_OF_SCOPE" and out["status"] == "proposed"
    assert out["estimateAvailable"] is True and out["estimateCategory"] == "payments"
    rej = _action(tc, bid, b["id"], "reject", note="Not doing ERP in v1").json()
    assert rej["status"] == "rejected"
    reopened = _action(tc, bid, b["id"], "reopen").json()
    assert reopened["status"] == "proposed" and reopened["revision"] == 2
    _action(tc, bid, b["id"], "reject", note="Still not doing ERP in v1")

    s = tc.get(f"/api/briefs/{bid}/scope-creep/summary").json()
    assert s["reference"]["basis"] == "approved_agreement" and s["reference"]["versionNumber"] == 1
    assert s["reference"]["requirementCodes"] == ["BR-001", "BR-002", "BR-003", "BR-004"]
    assert s["reference"]["outOfScopeCount"] == 2 and s["reference"]["targetDeadline"] == "2027-02-15"
    assert (s["total"], s["inScope"], s["outOfScope"], s["ambiguous"]) == (3, 1, 2, 0)
    assert s["rejected"] == 1 and s["pendingChangeRequests"] == 1
    assert s["pendingCost"] == pytest.approx(out["estimatedAdditionalCost"])
    assert s["currencyCode"] == "INR"

    legacy = tc.post(f"/api/briefs/{bid}/scope-creep/{a['id']}/decide", json={"decision": "approved"})
    assert legacy.status_code == 409  # in-scope items need no approval


def test_integrations_unlinked_work_is_analysed_once(radar):
    tc, Session, bid = radar
    with Session() as db:
        b = db.get(BriefRecord, bid)
        db.add(GitHubRepositoryMappingRecord(**{
            k: v for k, v in {
                "id": "ghm-1", "brief_id": bid, "freelancer_id": b.freelancer_id, "repo_owner": "veloce",
                "repo_name": "portal", "full_name": "veloce/portal", "created_at": NOW, "updated_at": NOW,
            }.items() if hasattr(GitHubRepositoryMappingRecord, k)
        }))
        db.add(GitHubWebhookEventRecord(
            id="ghw-1", delivery_id="d-1", brief_id=bid, event_type="pull_request", repo_full_name="veloce/portal",
            requirement_code=None, payload_summary="PR #12: Add live chat widget for buyers",
            signature_verified=True, flagged_out_of_scope=True, created_at=NOW,
        ))
        db.add(GitHubWebhookEventRecord(
            id="ghw-2", delivery_id="d-2", brief_id=bid, event_type="push", repo_full_name="veloce/portal",
            requirement_code=None, payload_summary="Push with 1 commit(s)", signature_verified=True,
            flagged_out_of_scope=True, created_at=NOW,
        ))
        db.add(JiraWebhookEventRecord(
            id="jrw-1", delivery_key="k-1", brief_id=bid, webhook_event="jira:issue_created", issue_key="VEL-7",
            summary="Two-click reorder from order history", flagged_out_of_scope=True, created_at=NOW,
        ))
        db.commit()

    before = tc.get(f"/api/briefs/{bid}/scope-creep/summary").json()["integrations"]
    assert before["githubUnlinkedEvents"] == 2 and before["jiraUnlinkedEvents"] == 1
    assert before["unanalysedItems"] == 2  # pushes are reported but not turned into change requests

    scan = tc.post(f"/api/briefs/{bid}/scope-creep/scan-integrations").json()
    assert scan["scanned"] == 2 and len(scan["created"]) == 2 and scan["skippedDuplicates"] == 0
    assert scan["githubConnected"] is False and scan["jiraConnected"] is False
    by_source = {c["source"]: c for c in scan["created"]}
    assert by_source["github"]["classification"] == "OUT_OF_SCOPE"
    assert by_source["github"]["estimateCategory"] == "realtime"
    assert by_source["jira"]["classification"] == "IN_SCOPE"
    assert by_source["jira"]["sourceRef"] == "VEL-7"
    assert by_source["github"]["events"][0]["actorRole"] == "system"

    rescan = tc.post(f"/api/briefs/{bid}/scope-creep/scan-integrations").json()
    assert rescan["created"] == [] and rescan["skippedDuplicates"] == 2
    with Session() as db:
        assert len(db.scalars(select(ChangeRequestRecord).where(ChangeRequestRecord.brief_id == bid)).all()) == 2
    after = tc.get(f"/api/briefs/{bid}/scope-creep/summary").json()["integrations"]
    assert after["unanalysedItems"] == 0


def test_client_can_submit_new_request_and_other_freelancers_cannot_see_it(radar):
    tc, Session, bid = radar
    inv = tc.post(f"/api/briefs/{bid}/invitations", json={"expiresInDays": 7, "mode": "demo"}).json()
    res = tc.post(
        f"/api/client-portal/{inv['invitationToken']}/change-requests/submit",
        json={"accessCode": inv["accessCode"], "title": "Android app", "requestText": "We also need native mobile apps for Android and iOS."},
    )
    assert res.status_code == 201
    body = res.json()
    assert body["classification"] == "OUT_OF_SCOPE" and body["status"] == "proposed"
    listed = tc.get(f"/api/briefs/{bid}/scope-creep").json()
    assert listed[0]["source"] == "client_portal" and listed[0]["events"][0]["actorRole"] == "client"
    # Not yet shared with the client -> not in the client's list
    assert tc.post(f"/api/client-portal/{inv['invitationToken']}/change-requests",
                   json={"accessCode": inv["accessCode"]}).json() == []
