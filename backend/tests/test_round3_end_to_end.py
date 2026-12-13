"""
Round 3 end-to-end: GitHub Requirement Coverage + Meeting Copilot + Scope Creep Radar as one connected workflow.

Meeting evidence -> Evidence Ledger item -> Scope request -> client approval -> new scope version ->
approved requirement -> GitHub issue -> pull request -> merge -> (independent) functional acceptance.

GitHub is simulated with the in-memory FakeGitHub transport from test_github_coverage_round3 (no network);
analysis runs rule-based (no AI keys). Every relationship asserted here is a stored database relationship.
"""
import io
from unittest.mock import patch

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app.config import Settings
from app.database import Base, get_db
from app.main import create_app
from app.models import (
    ApprovedBriefVersionRecord,
    BriefRecord,
    ChangeRequestRecord,
    EvidenceRecord,
    GitHubIssueMappingRecord,
    MeetingSuggestionRecord,
    RequirementRecord,
)
from app.rate_limit import (
    ai_analysis_limiter,
    auth_limiter,
    google_oauth_limiter,
    meeting_mutation_limiter,
    portal_auth_limiter,
    portal_read_limiter,
    portal_submit_limiter,
)
from app.routes import github_integration as gh_routes
from app.services import github_service
from app.services.agreement_service import AgreementService
from test_github_coverage_round3 import NOW, FakeGitHub, _settings

REQUIREMENTS = [
    ("req-e1", "BR-001", "Buyer login", "Approved buyers sign in with email and password to see contract prices."),
    ("req-e2", "BR-002", "Two-click reorder", "Buyers reorder a previous shipment from order history in two clicks."),
    ("req-e3", "BR-003", "PDF invoice download", "Buyers download PDF invoices from their order history page."),
]
TRANSCRIPT = """[00:01:10] Client: The PDF invoices from order history look right to us.
[00:03:15] Client: Can we also add a live chat widget so buyers can message support?
[00:04:02] Dev: I'll send the revised estimate by Friday.
"""
NO_AI = Settings(_env_file=None, gemini_api_key="", openai_api_key="")


def _register(tc: TestClient, email: str, name: str) -> None:
    res = tc.post("/api/auth/register", json={"fullName": name, "email": email, "password": "StrongPassword123!",
                                               "confirmPassword": "StrongPassword123!"})
    assert res.status_code in (200, 201), res.text
    tc.headers.update({"X-CSRF-Token": res.json()["csrfToken"]})


@pytest.fixture()
def world(tmp_path):
    for lim in (auth_limiter, ai_analysis_limiter, google_oauth_limiter, meeting_mutation_limiter, portal_auth_limiter,
                portal_read_limiter, portal_submit_limiter, gh_routes.github_read_limiter,
                gh_routes.github_mutation_limiter, gh_routes.github_sync_limiter):
        lim.reset()
    engine = create_engine(f"sqlite:///{tmp_path / 'e2e.db'}", connect_args={"check_same_thread": False})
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
    fake = FakeGitHub()
    gh_settings = _settings()
    real_client = httpx.Client

    def client_factory(timeout: float) -> httpx.Client:
        return real_client(transport=httpx.MockTransport(fake.handler), timeout=timeout)

    with (
        patch.object(github_service, "_http_client", client_factory),
        patch.object(github_service, "RETRY_BACKOFF_SECONDS", 0),
        patch("app.services.github_service.get_settings", return_value=gh_settings),
        patch("app.routes.github_integration.get_settings", return_value=gh_settings),
        patch("app.services.meeting_copilot_service.get_settings", return_value=NO_AI),
        TestClient(app) as tc,
    ):
        _register(tc, "owner@e2e.test", "Asha Owner")
        res = tc.post("/api/briefs/analyze", json={"name": "Veloce Wholesale", "clientName": "Veloce",
                                                    "rawClientRequest": "Wholesale ordering portal for cafes.",
                                                    "mode": "demo"})
        assert res.status_code == 201, res.text
        bid = res.json()["id"]
        # 1. Approved baseline (scope version 1).
        with Session() as db:
            b = db.get(BriefRecord, bid)
            for r in list(b.requirements):
                db.delete(r)
            db.flush()
            for i, (rid, code, title, expl) in enumerate(REQUIREMENTS):
                db.add(RequirementRecord(
                    id=rid, brief_id=bid, position=i, requirement_code=code, title=title, explanation=expl,
                    category="confirmed", source_evidence=expl, evidence_source="client_questionnaire",
                    verification_status="confirmed", impact_level="medium", scope_bucket="must_have",
                    dependencies_json=[], origin="user_edited", created_at=NOW, updated_at=NOW,
                    confirmation_history_json=[],
                ))
            b.final_brief_json = {
                "projectOverview": "Wholesale ordering portal for cafe partners.",
                "deliverables": ["Authenticated wholesale buyer portal with contract price lists"],
                "outOfScope": ["Native mobile apps for Android and iOS"],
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
        yield {"tc": tc, "Session": Session, "bid": bid, "fake": fake}


def _row(cov: dict, rid: str) -> dict:
    return next(r for r in cov["rows"] if r["requirementId"] == rid)


def test_meeting_to_scope_to_approved_requirement_to_github_traceability(world):
    tc, Session, bid, fake = world["tc"], world["Session"], world["bid"], world["fake"]

    # 2. Connect GitHub and select the repository.
    state = tc.get("/api/integrations/github/auth-url").json()["state"]
    cb = tc.get(f"/api/integrations/github/callback?code=abc&state={state}", follow_redirects=False)
    assert cb.status_code == 302 and "github=connected" in cb.headers["location"]
    assert tc.post(f"/api/briefs/{bid}/github/repository", json={"repoOwner": "acme", "repoName": "shop"}).status_code == 200

    # 3. Map an approved requirement to an existing issue; 4. associate a PR through GitHub's closing keyword.
    fake.add_issue(5, "Reorder in two clicks")
    assert tc.post(f"/api/briefs/{bid}/github/requirements/req-e2/issue-link", json={"issueNumber": 5}).status_code == 200
    fake.add_pr(7, "Reorder flow", body="Closes #5", updated=6)
    cov = tc.post(f"/api/briefs/{bid}/github/sync").json()
    # 5. Development status from real PR state; 6. acceptance stays independent.
    assert _row(cov, "req-e2")["devStatus"] == "in_review"
    assert _row(cov, "req-e2")["acceptanceStatus"] == "not_tested"
    fake.add_pr(7, "Reorder flow", body="Closes #5", merged=True, updated=9)
    cov = tc.post(f"/api/briefs/{bid}/github/sync").json()
    assert _row(cov, "req-e2")["devStatus"] == "merged"
    assert _row(cov, "req-e2")["acceptanceStatus"] == "not_tested"  # merged != accepted
    assert cov["totalApproved"] == 3 and cov["accepted"] == 0 and cov["awaitingAcceptance"] == 1

    # 7. Upload an authorized meeting transcript; 8. extraction with verbatim evidence + real timestamp.
    mtg = tc.post(f"/api/briefs/{bid}/meetings/uploads", json={"title": "Client requirement discussion",
                                                               "meetingDate": "2026-12-01T10:00:00Z"})
    assert mtg.status_code == 201, mtg.text
    base = f"/api/briefs/{bid}/meetings/{mtg.json()['id']}/copilot"
    up = tc.post(f"{base}/transcripts/upload", files={"file": ("call.txt", io.BytesIO(TRANSCRIPT.encode()), "text/plain")},
                 data={"consent_obtained": "true", "confidentiality_acknowledged": "true"})
    assert up.status_code == 202, up.text
    detail = tc.get(f"{base}/transcripts/{up.json()['id']}").json()
    assert detail["processingStatus"] == "ready_for_review"
    chat = next(i for i in detail["items"] if "live chat" in i["transcriptQuote"].lower()
                and i["category"] in {"new_requirement", "scope_change"})
    assert chat["transcriptQuote"] in TRANSCRIPT and chat["timestampLabel"] == "00:03:15" and chat["speaker"] == "Client"

    # 9-10. Human review: accept as a proposed Evidence Ledger entry (never approved scope).
    accepted = tc.post(f"{base}/items/{chat['id']}/actions", json={"action": "accept"}).json()["item"]
    assert accepted["evidenceId"]
    with Session() as db:
        ev = db.get(EvidenceRecord, accepted["evidenceId"])
        assert ev.evidence_source == "meeting" and ev.quote == chat["transcriptQuote"] and "00:03:15" in ev.note
        assert not db.scalars(select(RequirementRecord).where(RequirementRecord.brief_id == bid,
                                                              RequirementRecord.title.ilike("%chat%"))).all()

    # 11. Send to Scope Creep Radar -> compared against approved v1 -> OUT_OF_SCOPE change request.
    sent = tc.post(f"{base}/items/{chat['id']}/actions", json={"action": "send_to_scope"}).json()["item"]
    cr_id = sent["changeRequestId"]
    cr = tc.get(f"/api/briefs/{bid}/scope-creep/{cr_id}").json()
    assert cr["classification"] == "OUT_OF_SCOPE" and cr["workflowState"] == "DRAFT"
    with Session() as db:
        rec = db.get(ChangeRequestRecord, cr_id)
        assert rec.source == "meeting" and rec.source_ref == chat["id"] and rec.source_meeting_item_id == chat["id"]
        assert rec.reference_version_number == 1 and rec.reference_version_hash
        assert db.get(MeetingSuggestionRecord, chat["id"]).change_request_id == cr_id
        v1 = db.scalars(select(ApprovedBriefVersionRecord).where(ApprovedBriefVersionRecord.brief_id == bid,
                                                                 ApprovedBriefVersionRecord.version_number == 1)).one()
        v1_hash, v1_snapshot = v1.sha256_hash, dict(v1.canonical_snapshot_json)

    # 12. Change proposal: freelancer reviews and edits the impact estimate, then sends it to the client.
    assert tc.post(f"/api/briefs/{bid}/scope-creep/{cr_id}/action", json={"action": "review"}).status_code == 200
    edited = tc.put(f"/api/briefs/{bid}/scope-creep/{cr_id}/proposal", json={
        "expectedRevision": tc.get(f"/api/briefs/{bid}/scope-creep/{cr_id}").json()["revision"],
        "lowHours": 18, "highHours": 24,
        "testingImpact": [{"given": "a signed-in buyer", "when": "they open the chat widget",
                           "then": "they can message support"}],
    })
    assert edited.status_code == 200, edited.text
    sent_cr = tc.post(f"/api/briefs/{bid}/scope-creep/{cr_id}/action", json={"action": "send_to_client"}).json()
    assert sent_cr["workflowState"] == "AWAITING_CLIENT_APPROVAL"
    with Session() as db:  # nothing has been approved yet
        assert db.get(ChangeRequestRecord, cr_id).resulting_version_number is None

    # 13. Client approves in the portal.
    inv = tc.post(f"/api/briefs/{bid}/invitations", json={"expiresInDays": 7, "mode": "demo"}).json()
    decision = tc.post(f"/api/client-portal/{inv['invitationToken']}/change-requests/{cr_id}/decision",
                       json={"accessCode": inv["accessCode"], "decision": "accept", "note": "Approved."})
    assert decision.status_code == 200, decision.text
    assert decision.json()["workflowState"] == "APPROVED"

    # 14. New scope version; the previous approved baseline is preserved untouched.
    with Session() as db:
        rec = db.get(ChangeRequestRecord, cr_id)
        assert rec.status == "approved" and rec.resulting_version_number == 2
        v1 = db.scalars(select(ApprovedBriefVersionRecord).where(ApprovedBriefVersionRecord.brief_id == bid,
                                                                 ApprovedBriefVersionRecord.version_number == 1)).one()
        assert v1.status == "approved" and v1.sha256_hash == v1_hash and v1.canonical_snapshot_json == v1_snapshot
        new_req = db.scalars(select(RequirementRecord).where(RequirementRecord.brief_id == bid,
                                                             RequirementRecord.requirement_code == "BR-004")).one()
        assert new_req.category == "confirmed"
        assert new_req.confirmation_history_json[0]["changeRequestId"] == cr_id
        new_req_id = new_req.id

    # 15. The newly approved requirement is available to GitHub coverage and can be mapped to a new issue.
    cov = tc.get(f"/api/briefs/{bid}/github/coverage").json()
    assert cov["totalApproved"] == 4 and _row(cov, new_req_id)["devStatus"] == "not_started"
    created = tc.post(f"/api/briefs/{bid}/github/requirements/{new_req_id}/create-issue")
    assert created.status_code == 200, created.text
    body = fake.created_payloads[-1]["body"]
    assert "BR-004" in body and "they can message support" in body
    again = tc.post(f"/api/briefs/{bid}/github/requirements/{new_req_id}/create-issue")
    assert again.status_code in (200, 409) and len(fake.created_payloads) == 1  # idempotent

    # Full stored chain: meeting item -> evidence -> change request -> requirement -> GitHub issue.
    with Session() as db:
        item = db.get(MeetingSuggestionRecord, chat["id"])
        assert item.evidence_id == accepted["evidenceId"] and item.change_request_id == cr_id
        # Approval closes the loop: the meeting item and its proposed evidence now point at BR-004.
        assert item.linked_requirement_id == new_req_id and item.linked_requirement_code == "BR-004"
        assert db.get(EvidenceRecord, item.evidence_id).requirement_id == new_req_id
        mapping = db.scalars(select(GitHubIssueMappingRecord).where(
            GitHubIssueMappingRecord.requirement_id == new_req_id,
            GitHubIssueMappingRecord.mapping_status == "active")).one()
        assert mapping.requirement_code == "BR-004" and mapping.acceptance_status == "not_tested"
