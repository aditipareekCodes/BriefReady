"""
Round 3 completion: GitHub Requirement Coverage Tracker + Intelligent Scope Creep Radar.

GitHub is simulated with httpx.MockTransport (the FakeGitHub of test_github_coverage_round3); no network.
Scope analysis is rule-based (mode=demo), so every result is deterministic and needs no Gemini key.

Covers: PR author / branch / review status / commits in the requirement detail (no fabricated links),
webhook duplicate-delivery protection (sequential and concurrent), out-of-order events, rate-limit back-off,
insufficient-permission issue creation, audited acceptance changes; all three scope classifications with the full
analysis output, the clarification -> client answer -> re-analysis loop (history kept), client approval creating a
new scope version (previous preserved), client rejection, and unauthorised access.
"""
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.models import (
    ApprovedBriefVersionRecord,
    ChangeRequestRecord,
    EvidenceRecord,
    GitHubConnectionRecord,
    GitHubIssueMappingRecord,
    GitHubSyncRunRecord,
    GitHubWebhookEventRecord,
    GitHubWorkItemLinkRecord,
    RequirementRecord,
)
from app.services import github_service
from test_github_coverage_round3 import (  # noqa: F401 - `env` is a pytest fixture
    REPO,
    TOKEN,
    _connect_and_select,
    _coverage,
    _events,
    _hook,
    _row,
    _ts,
    env,
)
from test_scope_governance_round3 import (  # noqa: F401 - `gov` is a pytest fixture
    REQUIREMENTS,
    _action,
    _counts,
    _intake,
    _v1,
    gov,
)
from test_scope_governance_round3 import _register as _register_freelancer


# ═══════════════════════════════════════════ GitHub ═══════════════════════════════════════════


def _pr_payload(number: int, title: str, *, updated: int, draft: bool = False, body: str = "") -> dict:
    return {
        "action": "edited",
        "repository": {"full_name": REPO},
        "pull_request": {
            "number": number, "title": title, "body": body, "state": "open", "draft": draft, "merged": False,
            "merged_at": None, "user": {"login": "dev-a"}, "head": {"ref": "feature/x"},
            "html_url": f"https://github.com/{REPO}/pull/{number}", "updated_at": _ts(updated),
        },
    }


def _sync(env):
    return env["tc"].post(f"/api/briefs/{env['bid']}/github/sync")


def test_pr_author_branch_review_status_and_commits_in_requirement_detail(env):
    _connect_and_select(env)
    tc, bid, fake = env["tc"], env["bid"], env["fake"]
    fake.add_issue(80, "BR-001: Buyer login")
    assert tc.post(f"/api/briefs/{bid}/github/requirements/req-a/issue-link", json={"issueNumber": 80}).status_code == 200
    fake.add_pr(41, "Login form", body="Implements BR-001", branch="feature/br-001-login", updated=6)
    fake.reviews[41] = [
        {"state": "APPROVED", "user": {"login": "rev-1"}, "submitted_at": _ts(7)},
        {"state": "CHANGES_REQUESTED", "user": {"login": "rev-2"}, "submitted_at": _ts(8)},
    ]
    fake.add_pr(42, "Session hardening (BR-001)", merged=True, branch="fix/session", updated=9)
    fake.reviews[42] = [{"state": "APPROVED", "user": {"login": "rev-1"}, "submitted_at": _ts(8)}]
    fake.add_pr(43, "Refactor CSS", branch="chore/css", updated=4)  # references no requirement
    sha = "abc1234def5678901234567890abcdef12345678"
    unrelated_sha = "fff1234def5678901234567890abcdef12345678"
    fake.add_commit(sha, "BR-001: add login form\n\nA longer body that is not the commit title.")
    fake.add_commit(unrelated_sha, "Tidy imports")

    r = _sync(env)
    assert r.status_code == 200, r.text
    detail = tc.get(f"/api/briefs/{bid}/github/requirements/req-a").json()
    prs = {p["externalId"]: p for p in detail["pullRequests"]}
    assert set(prs) == {"41", "42"}
    open_pr = prs["41"]
    assert (open_pr["author"], open_pr["headBranch"], open_pr["reviewState"]) == (
        "dev-a", "feature/br-001-login", "changes_requested")
    assert (open_pr["state"], open_pr["merged"], open_pr["title"], open_pr["requirementCode"]) == (
        "open", False, "Login form", "BR-001")
    assert open_pr["url"] == f"https://github.com/{REPO}/pull/41"
    merged_pr = prs["42"]
    # Review status of a merged PR is fetched once from GET /pulls/{n}/reviews as well.
    assert merged_pr["merged"] and merged_pr["state"] == "merged" and merged_pr["mergedAt"]
    assert merged_pr["reviewState"] == "approved" and merged_pr["headBranch"] == "fix/session"
    assert ("GET", f"/repos/{REPO}/pulls/41/reviews") in fake.calls
    assert ("GET", f"/repos/{REPO}/pulls/42/reviews") in fake.calls

    assert [c["externalId"] for c in detail["commits"]] == [sha]
    commit = detail["commits"][0]
    assert commit["title"] == "BR-001: add login form"  # first line of the message only
    assert (commit["author"], commit["displayId"]) == ("dev-a", sha[:7])
    assert commit["url"] == f"https://github.com/{REPO}/commit/{sha}"
    issue = detail["row"]["issue"]
    assert issue["issueNumber"] == 80 and issue["issueUrl"] == f"https://github.com/{REPO}/issues/80"
    assert detail["row"]["devStatus"] == "merged" and detail["row"]["acceptanceStatus"] == "not_tested"

    # Nothing is fabricated: the unreferenced PR / commit are linked to no requirement and not even suggested.
    cov = _coverage(env)
    linked_prs = {p["externalId"] for row in cov["rows"] for p in row["pullRequests"]}
    assert "43" not in linked_prs
    assert not any(x["externalId"] in {"43", unrelated_sha} for x in cov["needsReview"])
    for rid in ("req-b", "req-c"):
        other = tc.get(f"/api/briefs/{bid}/github/requirements/{rid}").json()
        assert other["pullRequests"] == [] and other["commits"] == [] and other["row"]["issue"] is None
    with env["Session"]() as db:
        assert not db.scalars(select(GitHubWorkItemLinkRecord).where(
            GitHubWorkItemLinkRecord.external_id.in_(["43", unrelated_sha]))).all()
    # Coverage metrics come from the persisted mappings / links.
    assert (cov["totalApproved"], cov["mapped"], cov["unmapped"]) == (3, 1, 2)
    assert cov["mappingCoverage"] == {"numerator": 1, "denominator": 3, "percent": 33}
    assert (cov["merged"], cov["awaitingAcceptance"], cov["accepted"]) == (1, 1, 0)
    assert cov["lastSuccessfulSyncAt"] and cov["rateLimitedUntil"] is None


def test_webhook_duplicate_delivery_is_ignored_sequential_and_concurrent(env):
    _connect_and_select(env)
    tc, Session = env["tc"], env["Session"]
    payload = _pr_payload(51, "BR-002 reorder", updated=5)
    first = _hook(tc, "pull_request", payload, "dup-1")
    assert first.status_code == 200 and first.json()["duplicate"] is False and first.json()["status"] == "processed"
    second = _hook(tc, "pull_request", payload, "dup-1")
    assert second.status_code == 200
    assert second.json() == {"processed": True, "duplicate": True, "eventId": first.json()["eventId"]}
    with Session() as db:
        assert db.scalar(select(func.count()).select_from(GitHubWebhookEventRecord)
                         .where(GitHubWebhookEventRecord.delivery_id == "dup-1")) == 1
        assert len(db.scalars(select(GitHubWorkItemLinkRecord).where(GitHubWorkItemLinkRecord.external_id == "51")).all()) == 1
    assert len(_events(env, "req-b", "pr_linked")) == 1

    # Concurrent duplicate: another worker stores the same X-GitHub-Delivery between the duplicate check and the
    # commit. The unique index wins, this copy reports a duplicate and none of its changes are kept.
    original = github_service.GitHubService._webhook_summary

    def racing_summary(event_type, payload, repo_full):
        with Session() as db2:
            db2.add(GitHubWebhookEventRecord(
                id="ghw-race", delivery_id="race-1", brief_id=None, event_type=event_type, repo_full_name=repo_full,
                payload_summary="stored by another worker", signature_verified=True, created_at=_ts(),
            ))
            db2.commit()
        return original(event_type, payload, repo_full)

    with patch.object(github_service.GitHubService, "_webhook_summary", staticmethod(racing_summary)):
        raced = _hook(tc, "pull_request", _pr_payload(52, "BR-003 checkout", updated=5), "race-1")
    assert raced.status_code == 200, raced.text
    assert raced.json() == {"processed": True, "duplicate": True, "eventId": "ghw-race"}
    with Session() as db:
        assert not db.scalars(select(GitHubWorkItemLinkRecord).where(GitHubWorkItemLinkRecord.external_id == "52")).all()
    assert _events(env, "req-c", "pr_linked") == []


def test_out_of_order_webhook_events_are_ignored(env):
    _connect_and_select(env)
    tc, bid, fake = env["tc"], env["bid"], env["fake"]
    newer = _pr_payload(61, "BR-002 reorder", updated=20)  # open, ready for review
    older = _pr_payload(61, "BR-002 reorder (draft)", updated=10, draft=True)
    assert _hook(tc, "pull_request", newer, "ooo-new").json()["status"] == "processed"
    stale = _hook(tc, "pull_request", older, "ooo-old")
    assert stale.status_code == 200 and stale.json()["status"] == "ignored_stale"
    row = _row(_coverage(env), "req-b")
    assert row["devStatus"] == "in_review"
    pr = row["pullRequests"][0]
    assert (pr["title"], pr["isDraft"], pr["sourceUpdatedAt"]) == ("BR-002 reorder", False, _ts(20))

    fake.add_issue(70, "BR-003: Stripe checkout")
    assert tc.post(f"/api/briefs/{bid}/github/requirements/req-c/issue-link", json={"issueNumber": 70}).status_code == 200
    issue = dict(fake.issues[70])
    closed = {"action": "closed", "repository": {"full_name": REPO}, "issue": {**issue, "state": "closed", "updated_at": _ts(30)}}
    reopened_old = {"action": "reopened", "repository": {"full_name": REPO},
                    "issue": {**issue, "state": "open", "updated_at": _ts(25)}}
    assert _hook(tc, "issues", closed, "iss-new").json()["status"] == "processed"
    assert _hook(tc, "issues", reopened_old, "iss-old").json()["status"] == "ignored_stale"
    with env["Session"]() as db:
        m = db.scalars(select(GitHubIssueMappingRecord).where(GitHubIssueMappingRecord.github_issue_number == 70)).one()
        assert m.issue_state == "closed" and m.issue_updated_at == _ts(30)


def test_rate_limit_retry_after_is_honoured_and_sync_resumes_after_reset(env):
    _connect_and_select(env)
    tc, fake, Session = env["tc"], env["fake"], env["Session"]
    original_handler = fake.handler

    def secondary_limit(request: httpx.Request) -> httpx.Response:
        if request.url.path == f"/repos/{REPO}/pulls":
            fake.calls.append((request.method, request.url.path))
            return httpx.Response(403, json={"message": "You have exceeded a secondary rate limit."},
                                  headers={"Retry-After": "120"})
        return original_handler(request)

    fake.handler = secondary_limit
    started = datetime.now(timezone.utc)
    r = _sync(env)
    assert r.status_code == 429 and r.json()["error"] == "github_rate_limited"
    assert TOKEN not in r.text
    with Session() as db:
        run = db.scalars(select(GitHubSyncRunRecord)).one()
        assert run.error_code == "github_rate_limited" and run.rate_limit_reset_at
        reset = datetime.fromisoformat(run.rate_limit_reset_at.replace("Z", "+00:00"))
        assert started + timedelta(seconds=110) <= reset <= started + timedelta(seconds=300)
        reset_at = run.rate_limit_reset_at
    cov = _coverage(env)
    assert cov["rateLimitedUntil"] == reset_at and cov["syncRuns"][0]["rateLimitResetAt"] == reset_at
    assert cov["repoMapping"]["lastSyncStatus"] in {"failed", "partial"} and cov["repoMapping"]["lastSyncError"]

    # While the limit is in force no request reaches GitHub and no new run is recorded.
    calls_before = len(fake.calls)
    again = _sync(env)
    assert again.status_code == 429 and again.json()["error"] == "github_rate_limited"
    assert len(fake.calls) == calls_before
    with Session() as db:
        assert db.scalar(select(func.count()).select_from(GitHubSyncRunRecord)) == 1

    # Once the reset time has passed, syncing resumes normally.
    with Session() as db:
        db.scalars(select(GitHubSyncRunRecord)).one().rate_limit_reset_at = _ts(-60 * 24 * 365)
        db.commit()
    fake.handler = original_handler
    ok = _sync(env)
    assert ok.status_code == 200, ok.text
    body = ok.json()
    assert body["syncRuns"][0]["status"] == "success" and body["rateLimitedUntil"] is None and body["lastSuccessfulSyncAt"]


def test_insufficient_permission_on_issue_creation_is_a_coded_error(env):
    _connect_and_select(env)
    tc, bid, fake, Session = env["tc"], env["bid"], env["fake"], env["Session"]
    original_handler = fake.handler

    def read_only(request: httpx.Request) -> httpx.Response:
        if request.method == "POST" and request.url.path == f"/repos/{REPO}/issues":
            fake.calls.append((request.method, request.url.path))
            return httpx.Response(403, json={"message": "Resource not accessible by integration"},
                                  headers={"X-RateLimit-Remaining": "4000"})
        return original_handler(request)

    fake.handler = read_only
    r = tc.post(f"/api/briefs/{bid}/github/requirements/req-a/create-issue")
    assert r.status_code == 403 and r.json()["error"] == "github_insufficient_permission"
    assert "write" in r.json()["detail"] and TOKEN not in r.text
    push = tc.post(f"/api/briefs/{bid}/github/push-issues")
    assert push.status_code == 403 and push.json()["error"] == "github_insufficient_permission"
    assert "0 issue(s) were created" in push.json()["detail"]
    with Session() as db:
        assert db.scalars(select(GitHubIssueMappingRecord)).all() == []
        # A permission problem is not a revoked token: the connection stays usable for reading.
        assert db.scalars(select(GitHubConnectionRecord)).one().status == "connected"
    assert _coverage(env)["unmapped"] == 3


def test_acceptance_changes_are_audited_and_never_set_by_merge(env):
    _connect_and_select(env)
    tc, other, bid, fake = env["tc"], env["other"], env["bid"], env["fake"]
    fake.add_issue(80, "BR-001: Buyer login")
    tc.post(f"/api/briefs/{bid}/github/requirements/req-a/issue-link", json={"issueNumber": 80})
    fake.add_pr(44, "BR-001 login", merged=True)
    assert _sync(env).status_code == 200
    row = _row(_coverage(env), "req-a")
    assert row["devStatus"] == "merged" and row["acceptanceStatus"] == "not_tested"  # merge never accepts

    url = f"/api/briefs/{bid}/github/requirements/req-a/acceptance"
    accepted = tc.put(url, json={"status": "accepted", "note": "Verified on staging"})
    assert accepted.status_code == 200, accepted.text
    arow = accepted.json()["row"]
    assert (arow["acceptanceStatus"], arow["acceptedBy"], arow["acceptanceNote"]) == (
        "accepted", "Owner owner", "Verified on staging")
    assert arow["acceptanceUpdatedAt"]
    rework = tc.put(url, json={"status": "needs_rework", "note": "Logout is broken"}).json()
    assert rework["row"]["acceptanceStatus"] == "needs_rework"
    assert _sync(env).status_code == 200  # a later sync never touches acceptance
    assert _row(_coverage(env), "req-a")["acceptanceStatus"] == "needs_rework"

    events = _events(env, "req-a", "acceptance_changed")
    assert [(e.from_value, e.to_value, e.actor, e.note) for e in events] == [
        ("not_tested", "accepted", "Owner owner", "Verified on staging"),
        ("accepted", "needs_rework", "Owner owner", "Logout is broken"),
    ]
    assert all(e.created_at for e in events)
    history = tc.get(f"/api/briefs/{bid}/github/requirements/req-a").json()["history"]
    assert [h["toValue"] for h in history if h["eventType"] == "acceptance_changed"] == ["needs_rework", "accepted"]

    # Another freelancer can neither read nor change it.
    assert other.put(url, json={"status": "accepted"}).status_code == 404
    assert other.get(f"/api/briefs/{bid}/github/requirements/req-a").status_code == 404
    assert _row(_coverage(env), "req-a")["acceptanceStatus"] == "needs_rework"


# ═══════════════════════════════════════════ Scope Creep Radar ═══════════════════════════════════════════

CODES = {c for c, *_ in REQUIREMENTS}


def _reanalyze(tc, bid, cid, **body):
    return tc.post(f"/api/briefs/{bid}/scope-creep/{cid}/reanalyze", json=body)


def _portal(tc, bid):
    inv = tc.post(f"/api/briefs/{bid}/invitations", json={"expiresInDays": 7, "mode": "demo"}).json()
    return inv["invitationToken"], inv["accessCode"]


def _decide(tc, token, code, cid, decision, note=None):
    return tc.post(f"/api/client-portal/{token}/change-requests/{cid}/decision",
                   json={"accessCode": code, "decision": decision, **({"note": note} if note else {})})


def test_three_classifications_with_full_analysis_output(gov):
    _app, tc, Session, bid = gov
    v1_id, v1_hash, _snap = _v1(Session, bid)
    inside = _intake(tc, bid, "Reorder button", "Buyers want to reorder a previous shipment from their order history.").json()
    out = _intake(tc, bid, "ERP sync", "Please add live QuickBooks API sync instead of the CSV export.").json()
    amb = _intake(tc, bid, "Checkout extras", "Add Apple Pay wallet and gift cards to the Stripe checkout payment step.").json()
    vague = _intake(tc, bid, "Make it better", "Can you improve the thing a bit?").json()

    for cr, cls in ((inside, "IN_SCOPE"), (out, "OUT_OF_SCOPE"), (amb, "AMBIGUOUS"), (vague, "AMBIGUOUS")):
        a = cr["analysis"]
        assert cr["classification"] == a["classification"] == cls, (cr["title"], cr["classification"])
        assert cr["requestText"]  # original request, verbatim
        assert (a["baseline"]["basis"], a["baseline"]["versionId"], a["baseline"]["versionNumber"],
                a["baseline"]["versionHash"]) == ("approved_agreement", v1_id, 1, v1_hash)  # source scope version
        assert cr["explanation"] and a["explanation"] and a["confidenceBasis"]  # reasoning
        assert a["confidence"] in {"high", "medium", "low"} and 0.0 <= a["confidenceScore"] <= 1.0
        assert a["recommendedAction"] in {"link_to_requirement", "generate_change_proposal", "request_clarification"}
        assert set(a["matchingRequirementCodes"]) <= CODES and set(cr["relatedRequirementCodes"]) <= CODES
        assert isinstance(a["missingInformation"], list) and isinstance(a["acceptanceCriteriaRefs"], list)
        assert a["analysisRound"] == 1 and a["clarificationAnswer"] is None and cr["analysisHistory"] == []
        for ev in a["evidence"]:  # every evidence reference is a real baseline item, never invented
            if ev["sourceKind"] == "requirement":
                assert ev["reference"] in CODES and ev["excerpt"]

    assert "BR-002" in inside["analysis"]["matchingRequirementCodes"] and inside["analysis"]["matchingClauses"]
    assert inside["impact"] is None and inside["analysis"]["recommendedAction"] == "link_to_requirement"

    assert any(e["polarity"] == "excludes" for e in out["analysis"]["evidence"])
    imp = out["impact"]
    assert imp["proposedScopeChange"] and imp["functionalImpact"] and imp["testingImpact"] and imp["risks"]
    assert {t["area"] for t in imp["technicalImpact"]} == {"architecture", "api", "database", "integration", "infrastructure"}
    assert isinstance(imp["dependencies"], list) and imp["dependencyNotes"]
    assert imp["effort"]["available"] and imp["timelineImpact"]["available"] and imp["budget"]["available"]
    assert "edit_proposal" in out["allowedActions"]

    # Insufficient evidence is AMBIGUOUS, never OUT_OF_SCOPE, and no codes / evidence are invented.
    va = vague["analysis"]
    assert vague["status"] == "needs_clarification" and vague["impact"] is None
    assert va["matchingRequirementCodes"] == [] and vague["relatedRequirementCodes"] == []
    assert [e["sourceKind"] for e in va["evidence"]] == ["no_match"] and va["recommendedAction"] == "request_clarification"
    assert vague["clarificationQuestions"] and vague["missingInformation"]
    assert amb["clarificationQuestions"] and amb["impact"] is None

    s = tc.get(f"/api/briefs/{bid}/scope-creep/summary").json()
    assert (s["total"], s["inScope"], s["outOfScope"], s["ambiguous"]) == (4, 1, 1, 2)
    assert (s["pendingApproval"], s["approved"], s["rejected"], s["pendingClarification"]) == (0, 0, 0, 2)


def test_clarification_answer_reanalysis_keeps_history(gov):
    _app, tc, Session, bid = gov
    amb = _intake(tc, bid, "Invoices", "Something about invoices.").json()
    assert amb["classification"] == "AMBIGUOUS" and "reanalyze" not in amb["allowedActions"]
    early = _reanalyze(tc, bid, amb["id"])
    assert early.status_code == 409 and early.json()["error"] == "change_request_no_client_answer"

    sent = _action(tc, bid, amb["id"], "request_clarification", note="Which invoice feature do you mean?").json()
    assert sent["awaitingParty"] == "client" and sent["clarificationQuestions"][-1]["text"] == "Which invoice feature do you mean?"
    token, code = _portal(tc, bid)
    item = next(i for i in tc.post(f"/api/client-portal/{token}/change-requests", json={"accessCode": code}).json()
                if i["id"] == amb["id"])
    assert item["canReply"] and not item["canDecide"]
    answer = "Buyers should download PDF invoices from their order history page."
    reply = _decide(tc, token, code, amb["id"], "request_clarification", answer)
    assert reply.status_code == 200, reply.text
    assert reply.json()["clientResponse"] == answer and reply.json()["clientRespondedAt"]

    detail = tc.get(f"/api/briefs/{bid}/scope-creep/{amb['id']}").json()
    assert detail["clientResponse"] == answer and detail["clientRespondedAt"] == reply.json()["clientRespondedAt"]
    assert "reanalyze" in detail["allowedActions"] and detail["recommendedAction"] == "reanalyze_with_client_answer"
    stale = _reanalyze(tc, bid, amb["id"], expectedRevision=detail["revision"] + 5)
    assert stale.status_code == 409 and stale.json()["error"] == "change_request_stale_revision"

    re = _reanalyze(tc, bid, amb["id"], expectedRevision=detail["revision"])
    assert re.status_code == 200, re.text
    re = re.json()
    assert re["classification"] == "IN_SCOPE" and re["status"] == "in_scope"
    assert "BR-005" in re["analysis"]["matchingRequirementCodes"]
    assert re["analysis"]["analysisRound"] == 2 and answer in re["analysis"]["clarificationAnswer"]
    assert re["analysis"]["baseline"]["versionNumber"] == 1
    assert re["requestText"] == "Something about invoices."  # the original request is never rewritten
    assert re["revision"] == detail["revision"] + 1
    hist = re["analysisHistory"]
    assert len(hist) == 1 and hist[0]["classification"] == "AMBIGUOUS" and hist[0]["analysisRound"] == 1
    assert hist[0]["analysis"]["explanation"] == amb["analysis"]["explanation"] and hist[0]["replacedAt"]
    assert hist[0]["replacedBy"] == "Owner gov"
    ev = re["events"][-1]
    assert ev["eventType"] == "reanalysed" and ev["actorRole"] == "freelancer"
    assert ev["changes"]["classification"] == {"before": "AMBIGUOUS", "after": "IN_SCOPE"}
    # Same answer again: nothing new to analyse.
    assert _reanalyze(tc, bid, amb["id"]).status_code == 409
    with Session() as db:
        rec = db.get(ChangeRequestRecord, amb["id"])
        assert len(rec.analysis_history_json) == 1 and rec.original_analysis_json["analysis_round"] == 2


def test_reanalysis_to_out_of_scope_then_client_approval_creates_new_version(gov):
    _app, tc, Session, bid = gov
    v1_id, v1_hash, v1_snap = _v1(Session, bid)
    reqs_before = _counts(Session, bid)[0]
    amb = _intake(tc, bid, "Checkout extras", "Add Apple Pay wallet and gift cards to the Stripe checkout payment step.").json()
    assert amb["classification"] == "AMBIGUOUS"
    _action(tc, bid, amb["id"], "request_clarification", note="Are these additions to the agreed checkout?")
    token, code = _portal(tc, bid)
    answer = "Please add live QuickBooks API sync instead of the CSV export as well."
    assert _decide(tc, token, code, amb["id"], "request_clarification", answer).status_code == 200

    re = _reanalyze(tc, bid, amb["id"]).json()
    assert re["classification"] == "OUT_OF_SCOPE" and re["workflowState"] == "DRAFT"
    assert re["impact"] and re["impact"]["effort"]["available"] and re["estimateAvailable"]
    assert re["analysisHistory"][0]["classification"] == "AMBIGUOUS"
    # Re-analysis never sends or approves anything: the client does not see the draft yet.
    listed = tc.post(f"/api/client-portal/{token}/change-requests", json={"accessCode": code}).json()
    assert all(i["id"] != amb["id"] for i in listed)

    sent = _action(tc, bid, amb["id"], "send_to_client", note="Quote for the additions.").json()
    assert sent["workflowState"] == "AWAITING_CLIENT_APPROVAL"
    accepted = _decide(tc, token, code, amb["id"], "accept", "Approved, go ahead.")
    assert accepted.status_code == 200, accepted.text
    assert accepted.json()["status"] == "approved"

    full = tc.get(f"/api/briefs/{bid}/scope-creep/{amb['id']}").json()
    assert full["workflowState"] == "APPROVED" and full["resultingVersionNumber"] == 2
    approval = next(e for e in full["events"] if e["eventType"] == "client_accept")
    assert approval["actorRole"] == "client" and approval["createdAt"] and approval["note"] == "Approved, go ahead."
    versions = tc.get(f"/api/briefs/{bid}/scope-versions").json()
    assert [v["versionNumber"] for v in versions] == [2, 1]
    assert versions[0]["createdByChangeRequestId"] == amb["id"]
    with Session() as db:
        v1 = db.get(ApprovedBriefVersionRecord, v1_id)
        assert v1.status == "approved" and v1.sha256_hash == v1_hash and v1.canonical_snapshot_json == v1_snap
        new_req = db.scalars(select(RequirementRecord).where(RequirementRecord.brief_id == bid,
                                                              RequirementRecord.requirement_code == "BR-008")).one()
        assert new_req.category == "confirmed"
        hist = new_req.confirmation_history_json[0]
        assert hist["actor"] == "client" and hist["changeRequestId"] == amb["id"] and hist["timestamp"]
        assert db.scalars(select(EvidenceRecord).where(EvidenceRecord.brief_id == bid,
                                                       EvidenceRecord.note.contains(amb["id"]))).one()
    assert _counts(Session, bid)[0] == reqs_before + 1


def test_client_rejection_keeps_scope_unchanged(gov):
    _app, tc, Session, bid = gov
    out = _intake(tc, bid, "ERP sync", "Please add live QuickBooks API sync instead of the CSV export.").json()
    _action(tc, bid, out["id"], "send_to_client")
    before = _counts(Session, bid)
    token, code = _portal(tc, bid)
    no_reason = _decide(tc, token, code, out["id"], "reject")
    assert no_reason.status_code == 422 and no_reason.json()["error"] == "change_request_reason_required"
    rejected = _decide(tc, token, code, out["id"], "reject", "Not in this budget.")
    assert rejected.status_code == 200 and rejected.json()["status"] == "rejected"
    assert rejected.json()["clientRespondedAt"]
    full = tc.get(f"/api/briefs/{bid}/scope-creep/{out['id']}").json()
    assert (full["workflowState"], full["clientDecision"], full["clientResponse"]) == (
        "REJECTED", "rejected", "Not in this budget.")
    ev = next(e for e in full["events"] if e["eventType"] == "client_reject")
    assert ev["actorRole"] == "client" and ev["fromStatus"] == "awaiting_client" and ev["toStatus"] == "rejected"
    assert full["resultingVersionNumber"] is None and _counts(Session, bid) == before
    assert _decide(tc, token, code, out["id"], "accept").status_code == 409
    assert tc.get(f"/api/briefs/{bid}/scope-creep/summary").json()["rejected"] == 1


def test_unauthorised_access_is_rejected(gov):
    app, tc, _Session, bid = gov
    amb = _intake(tc, bid, "Invoices", "Something about invoices.").json()
    _action(tc, bid, amb["id"], "request_clarification", note="Which invoice feature?")
    token, code = _portal(tc, bid)

    wrong_list = tc.post(f"/api/client-portal/{token}/change-requests", json={"accessCode": "WRONG999"})
    assert wrong_list.status_code == 401 and wrong_list.json()["error"] == "invalid_access_code"
    wrong_reply = tc.post(f"/api/client-portal/{token}/change-requests/{amb['id']}/decision",
                          json={"accessCode": "WRONG999", "decision": "request_clarification", "note": "hi"})
    assert wrong_reply.status_code == 401
    bad_token = tc.post(f"/api/client-portal/not-a-real-token/change-requests", json={"accessCode": code})
    assert bad_token.status_code == 404
    assert tc.get(f"/api/briefs/{bid}/scope-creep/{amb['id']}").json()["clientResponse"] is None

    _decide(tc, token, code, amb["id"], "request_clarification", "Buyers should download PDF invoices from their order history page.")
    with TestClient(app) as other:
        _register_freelancer(other, "intruder2@briefready.test")
        base = f"/api/briefs/{bid}/scope-creep/{amb['id']}"
        assert other.post(f"{base}/reanalyze", json={}).status_code == 404
        assert other.get(base).status_code == 404
        assert other.post(f"{base}/action", json={"action": "withdraw"}).status_code == 404
    still = tc.get(f"/api/briefs/{bid}/scope-creep/{amb['id']}").json()
    assert still["classification"] == "AMBIGUOUS" and still["analysisHistory"] == []
