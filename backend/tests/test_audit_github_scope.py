"""
Audit regressions for the GitHub Requirement Coverage Tracker and the Scope Creep Radar.

Each test reproduces a bug found during the production-readiness audit (it failed before the fix).
GitHub is simulated with the FakeGitHub MockTransport of test_github_coverage_round3 (no network);
scope analysis is rule-based (mode=demo), so every result is deterministic.
"""
import httpx
from sqlalchemy import select

from app.models import ChangeRequestRecord, GitHubConnectionRecord
from test_github_coverage_round3 import (  # noqa: F401 - `env` is a pytest fixture
    REPO,
    _connect,
    _connect_and_select,
    env,
)
from test_scope_governance_round3 import (  # noqa: F401 - `gov` is a pytest fixture
    _action,
    _intake,
    gov,
)


def _portal(tc, bid):
    inv = tc.post(f"/api/briefs/{bid}/invitations", json={"expiresInDays": 7, "mode": "demo"}).json()
    return inv["invitationToken"], inv["accessCode"]


def _reply(tc, token, code, cid, note):
    return tc.post(f"/api/client-portal/{token}/change-requests/{cid}/decision",
                   json={"accessCode": code, "decision": "request_clarification", "note": note})


# ═══════════════════════════════════════════ Scope Creep Radar ═══════════════════════════════════════════


def test_second_client_answer_can_be_reanalysed_even_if_it_repeats_an_earlier_answer(gov):
    """A client answering "No" to two different questions must still unlock re-analysis of the second answer.
    (Before the fix the answer was compared to the earlier answers by substring, so it was treated as already
    analysed and the clarification loop dead-ended.)"""
    _app, tc, _Session, bid = gov
    amb = _intake(tc, bid, "Invoices", "Something about invoices.").json()
    assert amb["classification"] == "AMBIGUOUS"
    token, code = _portal(tc, bid)

    assert _action(tc, bid, amb["id"], "request_clarification", note="Should invoices be emailed?").status_code == 200
    assert _reply(tc, token, code, amb["id"], "No").status_code == 200
    first = tc.post(f"/api/briefs/{bid}/scope-creep/{amb['id']}/reanalyze", json={})
    assert first.status_code == 200, first.text
    assert first.json()["status"] == "needs_clarification" and first.json()["analysis"]["analysisRound"] == 2
    # Nothing new from the client yet: re-analysis stays locked.
    assert "reanalyze" not in first.json()["allowedActions"]

    assert _action(tc, bid, amb["id"], "request_clarification", note="Do buyers need an invoice archive?").status_code == 200
    assert _reply(tc, token, code, amb["id"], "No").status_code == 200
    detail = tc.get(f"/api/briefs/{bid}/scope-creep/{amb['id']}").json()
    assert "reanalyze" in detail["allowedActions"], detail["allowedActions"]
    assert detail["recommendedAction"] == "reanalyze_with_client_answer"
    second = tc.post(f"/api/briefs/{bid}/scope-creep/{amb['id']}/reanalyze", json={"expectedRevision": detail["revision"]})
    assert second.status_code == 200, second.text
    body = second.json()
    assert body["analysis"]["analysisRound"] == 3 and len(body["analysisHistory"]) == 2
    # The answers used are recorded once each, in order (no duplicated earlier answers).
    assert body["analysis"]["clarificationAnswer"] == "No\nNo"
    # And once analysed, the same answer cannot be re-analysed again.
    assert tc.post(f"/api/briefs/{bid}/scope-creep/{amb['id']}/reanalyze", json={}).status_code == 409


def test_reclassifying_back_to_out_of_scope_restores_the_proposal_estimate(gov):
    """OUT_OF_SCOPE (with a rule-based estimate) -> mark in scope -> mark out of scope again. The kept proposal
    still shows its effort range, so the request must be sendable again (before the fix the estimate was lost:
    send_to_client was hidden and rejected while the proposal displayed hours and a budget)."""
    _app, tc, _Session, bid = gov
    out = _intake(tc, bid, "ERP sync", "Please add live QuickBooks API sync instead of the CSV export.").json()
    assert out["classification"] == "OUT_OF_SCOPE" and out["estimateAvailable"]
    assert "send_to_client" in out["allowedActions"]
    low, high = out["impact"]["effort"]["lowHours"], out["impact"]["effort"]["highHours"]

    inside = _action(tc, bid, out["id"], "mark_in_scope").json()
    assert inside["status"] == "in_scope" and not inside["estimateAvailable"]
    back = _action(tc, bid, out["id"], "mark_out_of_scope")
    assert back.status_code == 200, back.text
    back = back.json()
    assert back["classification"] == "OUT_OF_SCOPE" and back["status"] == "proposed"
    assert back["impact"]["effort"]["available"]
    assert back["estimateAvailable"], "proposal shows an estimate but the request lost it"
    assert (back["estimateLowHours"], back["estimateHighHours"]) == (low, high)
    assert "send_to_client" in back["allowedActions"]
    sent = _action(tc, bid, out["id"], "send_to_client")
    assert sent.status_code == 200, sent.text
    assert sent.json()["workflowState"] == "AWAITING_CLIENT_APPROVAL"


def test_saving_an_unchanged_proposal_is_rejected_and_bumps_nothing(gov):
    """The editor always sends every technical note ("" when empty). An unchanged save must be refused with
    change_request_no_changes instead of bumping the revision, logging a fake edit and moving DRAFT to review."""
    _app, tc, Session, bid = gov
    out = _intake(tc, bid, "ERP sync", "Please add live QuickBooks API sync instead of the CSV export.").json()
    imp = out["impact"]
    payload = {
        "expectedRevision": out["revision"],
        "requestSummary": imp["requestSummary"],
        "proposedScopeChange": imp["proposedScopeChange"],
        "functionalImpact": imp["functionalImpact"],
        "testingImpact": imp["testingImpact"],
        "risks": imp["risks"],
        "assumptions": imp["assumptions"],
        "dependencyNotes": imp["dependencyNotes"],
        "technicalNotes": {t["area"]: (t["note"] or "") for t in imp["technicalImpact"]},
    }
    r = tc.put(f"/api/briefs/{bid}/scope-creep/{out['id']}/proposal", json=payload)
    assert r.status_code == 422 and r.json()["error"] == "change_request_no_changes", r.text
    after = tc.get(f"/api/briefs/{bid}/scope-creep/{out['id']}").json()
    assert after["revision"] == out["revision"] and after["status"] == "proposed"
    assert [e["eventType"] for e in after["events"]] == ["created"]

    # A real note is saved, and clearing it again ("") is a real change back to "no note".
    payload["technicalNotes"] = {**payload["technicalNotes"], "api": "Needs QuickBooks sandbox"}
    saved = tc.put(f"/api/briefs/{bid}/scope-creep/{out['id']}/proposal", json=payload)
    assert saved.status_code == 200, saved.text
    api_note = next(t for t in saved.json()["impact"]["technicalImpact"] if t["area"] == "api")["note"]
    assert api_note == "Needs QuickBooks sandbox"
    payload["expectedRevision"] = saved.json()["revision"]
    payload["technicalNotes"] = {**payload["technicalNotes"], "api": ""}
    cleared = tc.put(f"/api/briefs/{bid}/scope-creep/{out['id']}/proposal", json=payload)
    assert cleared.status_code == 200, cleared.text
    assert next(t for t in cleared.json()["impact"]["technicalImpact"] if t["area"] == "api")["note"] is None
    with Session() as db:
        assert db.get(ChangeRequestRecord, out["id"]).revision == out["revision"] + 2


# ═══════════════════════════════════════════ GitHub ═══════════════════════════════════════════


def test_repository_search_finds_repositories_beyond_the_first_page(env):
    """The repo picker searches by name. With more than 100 repositories the match can be on a later page of
    GET /user/repos; before the fix only the first page was searched, so the repo could never be selected."""
    _connect(env["tc"])
    tc, fake = env["tc"], env["fake"]
    original = fake.handler

    def many_repos(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/user/repos":
            fake.calls.append((request.method, request.url.path))
            page = int(request.url.params.get("page", 1))
            if page == 1:
                items = [{"id": i, "name": f"repo{i}", "full_name": f"acme/repo{i}", "owner": {"login": "acme"},
                          "private": False, "default_branch": "main", "html_url": f"https://github.com/acme/repo{i}"}
                         for i in range(100)]
                return httpx.Response(200, json=items, headers={"Link": '<https://api.github.com/user/repos?page=2>; rel="next"'})
            return httpx.Response(200, json=[{"id": 500, "name": "legacy-billing", "full_name": "acme/legacy-billing",
                                              "owner": {"login": "acme"}, "private": True, "default_branch": "main",
                                              "html_url": "https://github.com/acme/legacy-billing"}])
        return original(request)

    fake.handler = many_repos
    found = tc.get("/api/integrations/github/repos?query=legacy")
    assert found.status_code == 200, found.text
    assert [r["fullName"] for r in found.json()] == ["acme/legacy-billing"]
    # Without a query only the first page is read (the picker shows the most recently updated repositories).
    calls_before = len(fake.calls)
    assert len(tc.get("/api/integrations/github/repos").json()) == 100
    assert len(fake.calls) - calls_before == 1


def test_undecryptable_token_is_reported_as_needing_reconnect(env):
    """If the stored token can no longer be decrypted (e.g. the encryption key changed) every GitHub action asks
    the user to reconnect; the status must say so too (before the fix it kept reporting "connected", so the UI
    offered no Reconnect button)."""
    _connect_and_select(env)
    tc, Session, bid = env["tc"], env["Session"], env["bid"]
    with Session() as db:
        conn = db.scalars(select(GitHubConnectionRecord)).one()
        conn.encrypted_access_token = "not-a-valid-fernet-token"
        db.commit()
    r = tc.post(f"/api/briefs/{bid}/github/sync")
    assert r.status_code == 409 and r.json()["error"] == "github_token_revoked"
    st = tc.get("/api/integrations/github/status").json()
    assert st["status"] == "revoked" and st["connected"] is False
    assert REPO  # repository mapping and history are kept
    assert tc.get(f"/api/briefs/{bid}/github/coverage").json()["repoMapping"]["fullName"] == REPO
