"""
GitHub Requirement Coverage Tracker (round 3).

GitHub is simulated with httpx.MockTransport (no network). Covers OAuth state handling, repository selection,
issue listing/mapping, single-issue creation, PR/commit traceability (BR code, REQ alias, closing keyword),
development status rules, independent acceptance, webhooks (signature, idempotency, out-of-order), sync runs
(rate limits, retries) and revoked tokens, plus cross-freelancer isolation.
"""
import hashlib
import hmac
import json
import re
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import httpx
import pytest
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app.config import Settings
from app.database import Base, get_db
from app.main import create_app
from app.models import (
    AcceptanceTestRecord,
    BriefRecord,
    ChangeRequestRecord,
    GitHubConnectionRecord,
    GitHubIssueMappingRecord,
    GitHubOAuthStateRecord,
    GitHubRepositoryMappingRecord,
    GitHubSyncRunRecord,
    GitHubTraceEventRecord,
    GitHubWebhookEventRecord,
    GitHubWorkItemLinkRecord,
    RequirementRecord,
)
from app.rate_limit import ai_analysis_limiter, auth_limiter, google_oauth_limiter
from app.routes import github_integration as gh_routes
from app.security import decrypt_secret
from app.services import github_service

NOW = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
TOKEN = "gho_SuperSecretTestToken1234567890"
WEBHOOK_SECRET = "wh-secret-round3"
REPO = "acme/shop"

REQS = [
    ("req-a", "BR-001", "Buyer login", "confirmed"),
    ("req-b", "BR-002", "Two-click reorder", "confirmed"),
    ("req-c", "BR-003", "Stripe checkout", "confirmed"),
    ("req-d", "BR-004", "Loyalty points idea", "unclear"),
]


def _ts(minutes: int = 0) -> str:
    return (datetime(2026, 12, 1, 10, 0, tzinfo=timezone.utc) + timedelta(minutes=minutes)).isoformat().replace("+00:00", "Z")


class FakeGitHub:
    """Minimal in-memory GitHub REST API."""

    def __init__(self) -> None:
        self.issues: dict[int, dict] = {}
        self.pulls: dict[int, dict] = {}
        self.commits: list[dict] = []
        self.reviews: dict[int, list] = {}
        self.next_number = 100
        self.revoked = False
        self.rate_limit_paths: set[str] = set()
        self.fail_once_paths: set[str] = set()
        self.calls: list[tuple[str, str]] = []
        self.created_payloads: list[dict] = []

    # ---- data helpers
    def add_issue(self, number: int, title: str, state: str = "open", body: str = "", labels=()) -> dict:
        self.issues[number] = {
            "id": 9000 + number, "number": number, "title": title, "state": state, "body": body,
            "labels": [{"name": lb} for lb in labels], "assignee": {"login": "dev-a"}, "user": {"login": "client"},
            "html_url": f"https://github.com/{REPO}/issues/{number}", "created_at": _ts(), "updated_at": _ts(1),
        }
        return self.issues[number]

    def add_pr(self, number: int, title: str, body: str = "", *, state: str = "open", draft: bool = False,
               merged: bool = False, branch: str = "feature/x", updated: int = 5) -> dict:
        self.pulls[number] = {
            "number": number, "title": title, "body": body, "state": "closed" if merged else state, "draft": draft,
            "merged_at": _ts(updated) if merged else None, "merged": merged, "user": {"login": "dev-a"},
            "head": {"ref": branch}, "html_url": f"https://github.com/{REPO}/pull/{number}", "updated_at": _ts(updated),
        }
        return self.pulls[number]

    def add_commit(self, sha: str, message: str) -> None:
        self.commits.append({
            "sha": sha, "html_url": f"https://github.com/{REPO}/commit/{sha}", "author": {"login": "dev-a"},
            "commit": {"message": message, "author": {"name": "Dev A", "date": _ts(3)}, "committer": {"date": _ts(3)}},
        })

    # ---- transport
    def handler(self, request: httpx.Request) -> httpx.Response:
        path = request.url.path
        method = request.method
        self.calls.append((method, path))
        rl = {"X-RateLimit-Remaining": "4321"}
        if request.url.host == "github.com" and path == "/login/oauth/access_token":
            return httpx.Response(200, json={"access_token": TOKEN, "scope": "repo", "token_type": "bearer"})
        assert request.url.host == "api.github.com", request.url
        if path.startswith("/applications/"):
            return httpx.Response(204)
        if self.revoked:
            return httpx.Response(401, json={"message": "Bad credentials"})
        assert request.headers.get("Authorization") == f"Bearer {TOKEN}"
        for p in list(self.fail_once_paths):
            if path == p:
                self.fail_once_paths.discard(p)
                return httpx.Response(502, json={"message": "bad gateway"})
        if path in self.rate_limit_paths:
            return httpx.Response(403, json={"message": "API rate limit exceeded"},
                                  headers={"X-RateLimit-Remaining": "0", "X-RateLimit-Reset": "1893456000"})
        params = request.url.params
        if path == "/user":
            return httpx.Response(200, json={"login": "octo-dev", "name": "Octo Dev"}, headers=rl)
        if path == "/user/repos":
            return httpx.Response(200, json=[
                {"id": 1, "name": "shop", "full_name": REPO, "owner": {"login": "acme"}, "private": True,
                 "default_branch": "main", "html_url": f"https://github.com/{REPO}"},
                {"id": 2, "name": "other", "full_name": "acme/other", "owner": {"login": "acme"}, "private": False,
                 "default_branch": "main", "html_url": "https://github.com/acme/other"},
            ], headers=rl)
        m = re.fullmatch(r"/repos/([^/]+)/([^/]+)(/.*)?", path)
        if not m:
            return httpx.Response(404, json={"message": "Not Found"})
        full, rest = f"{m.group(1)}/{m.group(2)}", m.group(3) or ""
        if full == "acme/secret":
            return httpx.Response(404, json={"message": "Not Found"})
        if rest == "":
            perms = {"pull": False, "push": False, "admin": False} if full == "acme/readonly" else {"pull": True, "push": True}
            return httpx.Response(200, json={
                "id": 77, "full_name": full, "name": m.group(2), "owner": {"login": m.group(1)}, "private": full == REPO,
                "default_branch": "main", "html_url": f"https://github.com/{full}", "permissions": perms,
            }, headers=rl)
        if rest == "/issues" and method == "GET":
            state = params.get("state", "open")
            items = list(self.issues.values()) + [
                {**self.pulls[n], "pull_request": {"url": "x"}} for n in self.pulls
            ]
            if state != "all":
                items = [i for i in items if i["state"] == state]
            return httpx.Response(200, json=items, headers=rl)
        if rest == "/issues" and method == "POST":
            body = json.loads(request.content)
            self.created_payloads.append(body)
            self.next_number += 1
            issue = self.add_issue(self.next_number, body["title"], body=body["body"])
            return httpx.Response(201, json=issue, headers=rl)
        im = re.fullmatch(r"/issues/(\d+)", rest)
        if im:
            n = int(im.group(1))
            if n in self.issues:
                return httpx.Response(200, json=self.issues[n], headers=rl)
            if n in self.pulls:
                return httpx.Response(200, json={**self.pulls[n], "pull_request": {"url": "x"}}, headers=rl)
            return httpx.Response(404, json={"message": "Not Found"})
        if rest == "/pulls":
            page, per_page = int(params.get("page", 1)), int(params.get("per_page", 30))
            items = sorted(self.pulls.values(), key=lambda p: p["updated_at"], reverse=True)
            return httpx.Response(200, json=items[(page - 1) * per_page: page * per_page], headers=rl)
        pm = re.fullmatch(r"/pulls/(\d+)(/reviews)?", rest)
        if pm:
            n = int(pm.group(1))
            if pm.group(2):
                return httpx.Response(200, json=self.reviews.get(n, []), headers=rl)
            if n in self.pulls:
                return httpx.Response(200, json=self.pulls[n], headers=rl)
            return httpx.Response(404, json={"message": "Not Found"})
        if rest == "/commits":
            return httpx.Response(200, json=self.commits, headers=rl)
        cm = re.fullmatch(r"/commits/([0-9a-f]+)", rest)
        if cm:
            found = next((c for c in self.commits if c["sha"].startswith(cm.group(1))), None)
            return httpx.Response(200, json=found, headers=rl) if found else httpx.Response(422, json={"message": "No commit"})
        return httpx.Response(404, json={"message": "Not Found"})


def _settings(**overrides) -> Settings:
    base = dict(
        _env_file=None, github_client_id="gh-cid", github_client_secret="gh-csec",
        github_callback_url="http://127.0.0.1:8001/api/integrations/github/callback",
        github_webhook_secret=WEBHOOK_SECRET, frontend_app_url="http://localhost:5180",
        backend_url="http://127.0.0.1:8001", oauth_token_encryption_key=Fernet.generate_key().decode(),
    )
    base.update(overrides)
    return Settings(**base)


def _register(tc: TestClient, email: str) -> None:
    reg = tc.post("/api/auth/register", json={"fullName": "Owner " + email.split("@")[0], "email": email,
                                               "password": "StrongPassword123!", "confirmPassword": "StrongPassword123!"})
    assert reg.status_code == 201, reg.text
    tc.headers.update({"X-CSRF-Token": reg.json()["csrfToken"]})


@pytest.fixture()
def env(tmp_path):
    for lim in (auth_limiter, ai_analysis_limiter, google_oauth_limiter, gh_routes.github_read_limiter,
                gh_routes.github_mutation_limiter, gh_routes.github_sync_limiter):
        lim.reset()
    engine = create_engine(f"sqlite:///{tmp_path / 'gh.db'}", connect_args={"check_same_thread": False})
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
    settings = _settings()
    real_client = httpx.Client

    def client_factory(timeout: float) -> httpx.Client:
        return real_client(transport=httpx.MockTransport(fake.handler), timeout=timeout)

    with (
        patch.object(github_service, "_http_client", client_factory),
        patch.object(github_service, "RETRY_BACKOFF_SECONDS", 0),
        patch("app.services.github_service.get_settings", return_value=settings),
        patch("app.routes.github_integration.get_settings", return_value=settings),
        TestClient(app) as tc,
        TestClient(app) as other,
    ):
        _register(tc, "owner@gh.test")
        _register(other, "intruder@gh.test")
        brief = tc.post("/api/briefs/analyze", json={"name": "Acme Shop", "clientName": "Acme",
                                                       "rawClientRequest": "Wholesale shop portal.", "mode": "demo"})
        assert brief.status_code == 201, brief.text
        bid = brief.json()["id"]
        with Session() as db:
            b = db.get(BriefRecord, bid)
            for r in list(b.requirements):
                db.delete(r)
            db.flush()
            for i, (rid, code, title, cat) in enumerate(REQS):
                db.add(RequirementRecord(
                    id=rid, brief_id=bid, position=i, requirement_code=code, title=title, explanation=f"{title} details.",
                    category=cat, source_evidence=title, evidence_source="manual", verification_status="confirmed",
                    impact_level="high" if i == 0 else "medium", scope_bucket="must_have", dependencies_json=[],
                    origin="user_edited", created_at=NOW, updated_at=NOW, confirmation_history_json=[],
                ))
            db.add(AcceptanceTestRecord(
                id="at-1", brief_id=bid, requirement_id="req-a", requirement_code="BR-001", requirement_title="Buyer login",
                given_clause="an approved buyer", when_clause="they sign in", then_clause="contract prices are shown",
                test_status="ready", created_at=NOW, updated_at=NOW,
            ))
            db.commit()
        yield {"tc": tc, "other": other, "Session": Session, "bid": bid, "fake": fake, "settings": settings}


def _connect(tc: TestClient) -> None:
    state = tc.get("/api/integrations/github/auth-url").json()["state"]
    cb = tc.get(f"/api/integrations/github/callback?code=abc&state={state}", follow_redirects=False)
    assert cb.status_code == 302 and "github=connected" in cb.headers["location"], cb.headers.get("location")


def _connect_and_select(env) -> None:
    _connect(env["tc"])
    r = env["tc"].post(f"/api/briefs/{env['bid']}/github/repository", json={"repoOwner": "acme", "repoName": "shop"})
    assert r.status_code == 200, r.text


def _sign(body: bytes) -> str:
    return "sha256=" + hmac.new(WEBHOOK_SECRET.encode(), body, hashlib.sha256).hexdigest()


def _hook(tc: TestClient, event: str, payload: dict, delivery: str, signature: str | None = None):
    body = json.dumps(payload).encode()
    return tc.post("/api/webhooks/github", content=body, headers={
        "X-Hub-Signature-256": signature or _sign(body), "X-GitHub-Event": event, "X-GitHub-Delivery": delivery,
        "Content-Type": "application/json",
    })


def _row(dashboard: dict, rid: str) -> dict:
    return next(r for r in dashboard["rows"] if r["requirementId"] == rid)


def _coverage(env) -> dict:
    r = env["tc"].get(f"/api/briefs/{env['bid']}/github/coverage")
    assert r.status_code == 200, r.text
    return r.json()


def _events(env, rid: str, event_type: str) -> list[GitHubTraceEventRecord]:
    with env["Session"]() as db:
        return list(db.scalars(select(GitHubTraceEventRecord).where(
            GitHubTraceEventRecord.requirement_id == rid, GitHubTraceEventRecord.event_type == event_type
        ).order_by(GitHubTraceEventRecord.created_at)).all())


# ───────────────────────────────── OAuth / connection ─────────────────────────────────


def test_oauth_state_validation_and_token_never_exposed(env):
    tc, Session = env["tc"], env["Session"]
    bad = tc.get("/api/integrations/github/callback?code=abc&state=not-a-real-state", follow_redirects=False)
    assert bad.status_code == 302 and "github=error" in bad.headers["location"]
    assert "github_oauth_state_invalid" in bad.headers["location"]
    with Session() as db:
        assert db.scalars(select(GitHubConnectionRecord)).first() is None

    # Expired state is rejected (and burned).
    expired_state = tc.get("/api/integrations/github/auth-url").json()["state"]
    with Session() as db:
        st = db.scalars(select(GitHubOAuthStateRecord).where(GitHubOAuthStateRecord.state_token == expired_state)).one()
        st.expires_at = "2020-01-01T00:00:00Z"
        db.commit()
    exp = tc.get(f"/api/integrations/github/callback?code=abc&state={expired_state}", follow_redirects=False)
    assert "github_oauth_state_expired" in exp.headers["location"]
    with Session() as db:
        assert db.scalars(select(GitHubConnectionRecord)).first() is None

    auth = tc.get("/api/integrations/github/auth-url").json()
    assert "scope=repo" in auth["authUrl"] and "read%3Auser" not in auth["authUrl"]
    ok = tc.get(f"/api/integrations/github/callback?code=abc&state={auth['state']}", follow_redirects=False)
    assert "github=connected" in ok.headers["location"]
    reused = tc.get(f"/api/integrations/github/callback?code=abc&state={auth['state']}", follow_redirects=False)
    assert "github=error" in reused.headers["location"]

    with Session() as db:
        conn = db.scalars(select(GitHubConnectionRecord)).one()
        assert TOKEN not in conn.encrypted_access_token
        assert decrypt_secret(conn.encrypted_access_token) == TOKEN
        assert conn.status == "connected" and conn.last_validated_at

    status = tc.get("/api/integrations/github/status")
    assert status.status_code == 200
    body = status.json()
    assert body["connected"] is True and body["githubLogin"] == "octo-dev"
    assert body["webhookUrl"].endswith("/api/webhooks/github")
    for resp in (status, tc.get("/api/integrations/github/repos"), tc.get(f"/api/briefs/{env['bid']}/github/coverage")):
        assert TOKEN not in resp.text and "encryptedAccessToken" not in resp.text


def test_unconfigured_status_lists_required_configuration(env):
    with patch("app.services.github_service.get_settings", return_value=_settings(github_client_id="", github_client_secret="")):
        body = env["tc"].get("/api/integrations/github/status").json()
        assert body["configured"] is False and body["status"] == "unconfigured" and body["connected"] is False
        names = {c["name"]: c for c in body["configItems"]}
        assert names["GITHUB_CLIENT_ID"]["required"] and not names["GITHUB_CLIENT_ID"]["configured"]
        assert names["GITHUB_CALLBACK_URL"]["valueHint"].endswith("/api/integrations/github/callback")
        assert names["GITHUB_WEBHOOK_SECRET"]["required"] is False
        r = env["tc"].get("/api/integrations/github/auth-url")
        assert r.status_code == 503 and r.json()["error"] == "github_oauth_not_configured"


# ───────────────────────────────── repository ─────────────────────────────────


def test_repo_selection_permission_failure_switch_and_disconnect(env):
    tc, bid, Session = env["tc"], env["bid"], env["Session"]
    not_connected = tc.post(f"/api/briefs/{bid}/github/repository", json={"repoOwner": "acme", "repoName": "shop"})
    assert not_connected.status_code == 400 and not_connected.json()["error"] == "github_not_connected"
    _connect(tc)
    missing = tc.post(f"/api/briefs/{bid}/github/repository", json={"repoOwner": "acme", "repoName": "secret"})
    assert missing.status_code == 404 and missing.json()["error"] == "github_repo_inaccessible"
    no_perm = tc.post(f"/api/briefs/{bid}/github/repository", json={"repoOwner": "acme", "repoName": "readonly"})
    assert no_perm.status_code == 403 and no_perm.json()["error"] == "github_repo_inaccessible"
    ok = tc.post(f"/api/briefs/{bid}/github/repository", json={"repoOwner": "acme", "repoName": "shop"}).json()
    assert ok["fullName"] == REPO and ok["isPrivate"] is True and ok["htmlUrl"] == f"https://github.com/{REPO}"

    env["fake"].add_issue(5, "Login page")
    assert tc.post(f"/api/briefs/{bid}/github/requirements/req-a/issue-link", json={"issueNumber": 5}).status_code == 200

    switched = tc.post(f"/api/briefs/{bid}/github/repository", json={"repoOwner": "acme", "repoName": "other"})
    assert switched.status_code == 200
    cov = _coverage(env)
    assert cov["repoMapping"]["fullName"] == "acme/other"
    assert _row(cov, "req-a")["issue"] is None  # scoped to the active repo
    with Session() as db:
        kept = db.scalars(select(GitHubIssueMappingRecord).where(GitHubIssueMappingRecord.requirement_id == "req-a")).one()
        assert kept.repo_full_name == REPO and kept.mapping_status == "active"
        assert db.scalars(select(GitHubTraceEventRecord).where(GitHubTraceEventRecord.event_type == "repo_switched")).first()

    back = tc.post(f"/api/briefs/{bid}/github/repository", json={"repoOwner": "acme", "repoName": "shop"})
    assert back.status_code == 200
    assert _row(_coverage(env), "req-a")["issue"]["issueNumber"] == 5  # history restored on switching back

    disc = tc.delete(f"/api/briefs/{bid}/github/repository")
    assert disc.status_code == 200
    assert _coverage(env)["repoMapping"] is None
    with Session() as db:
        assert db.scalars(select(GitHubRepositoryMappingRecord)).first() is None
        assert db.scalars(select(GitHubIssueMappingRecord)).first() is not None  # history kept
    # The GitHub account is still connected.
    assert tc.get("/api/integrations/github/status").json()["connected"] is True


# ───────────────────────────────── issues ─────────────────────────────────


def test_issue_listing_excludes_pull_requests(env):
    _connect_and_select(env)
    fake = env["fake"]
    fake.add_issue(1, "Login bug", body="Users cannot sign in " * 40, labels=("bug",))
    fake.add_issue(2, "Old closed issue", state="closed")
    fake.add_pr(3, "BR-001 login PR")
    r = env["tc"].get(f"/api/briefs/{env['bid']}/github/issues?state=open").json()
    assert [i["number"] for i in r["items"]] == [1]
    item = r["items"][0]
    assert item["labels"] == ["bug"] and item["assignee"] == "dev-a" and item["url"].endswith("/issues/1")
    assert len(item["bodyExcerpt"]) <= 300 and item["createdAt"] and item["updatedAt"]
    all_items = env["tc"].get(f"/api/briefs/{env['bid']}/github/issues?state=all").json()["items"]
    assert sorted(i["number"] for i in all_items) == [1, 2]
    # Number lookup: an issue is returned, a PR number is not.
    assert [i["number"] for i in env["tc"].get(f"/api/briefs/{env['bid']}/github/issues?state=all&q=%232").json()["items"]] == [2]
    assert env["tc"].get(f"/api/briefs/{env['bid']}/github/issues?state=all&q=3").json()["items"] == []


def test_manual_mapping_duplicate_prevention_unlink_and_change_with_history(env):
    _connect_and_select(env)
    tc, bid, fake = env["tc"], env["bid"], env["fake"]
    fake.add_issue(10, "Login")
    fake.add_issue(11, "Login v2")
    fake.add_pr(12, "Some PR")

    linked = tc.post(f"/api/briefs/{bid}/github/requirements/req-a/issue-link", json={"issueNumber": 10})
    assert linked.status_code == 200 and linked.json()["row"]["issue"]["issueNumber"] == 10
    assert linked.json()["row"]["issue"]["linkSource"] == "manual"
    # Idempotent repeat
    assert tc.post(f"/api/briefs/{bid}/github/requirements/req-a/issue-link", json={"issueNumber": 10}).status_code == 200

    pr_as_issue = tc.post(f"/api/briefs/{bid}/github/requirements/req-b/issue-link", json={"issueNumber": 12})
    assert pr_as_issue.status_code == 400 and pr_as_issue.json()["error"] == "github_issue_is_pull_request"
    missing = tc.post(f"/api/briefs/{bid}/github/requirements/req-b/issue-link", json={"issueNumber": 999})
    assert missing.status_code == 404 and missing.json()["error"] == "github_issue_not_found"
    dup_issue = tc.post(f"/api/briefs/{bid}/github/requirements/req-b/issue-link", json={"issueNumber": 10})
    assert dup_issue.status_code == 409 and dup_issue.json()["error"] == "github_issue_already_mapped"
    dup_req = tc.post(f"/api/briefs/{bid}/github/requirements/req-a/issue-link", json={"issueNumber": 11})
    assert dup_req.status_code == 409 and dup_req.json()["error"] == "github_requirement_already_mapped"
    unapproved = tc.post(f"/api/briefs/{bid}/github/requirements/req-d/issue-link", json={"issueNumber": 11})
    assert unapproved.status_code == 409 and unapproved.json()["error"] == "github_requirement_not_approved"

    changed = tc.post(f"/api/briefs/{bid}/github/requirements/req-a/issue-link",
                      json={"issueNumber": 11, "replaceExisting": True, "note": "wrong issue"})
    assert changed.status_code == 200
    detail = changed.json()
    assert detail["row"]["issue"]["issueNumber"] == 11
    assert {(m["issueNumber"], m["mappingStatus"]) for m in detail["mappingHistory"]} == {(10, "removed"), (11, "active")}
    ev = _events(env, "req-a", "issue_changed")
    assert ev and ev[-1].from_value == "#10" and ev[-1].to_value == "#11" and ev[-1].note == "wrong issue"

    unlinked = tc.delete(f"/api/briefs/{bid}/github/requirements/req-a/issue-link")
    assert unlinked.status_code == 200 and unlinked.json()["row"]["issue"] is None
    assert _events(env, "req-a", "issue_unlinked")[-1].from_value == "#11"
    assert tc.delete(f"/api/briefs/{bid}/github/requirements/req-a/issue-link").json()["error"] == "github_mapping_not_found"
    with env["Session"]() as db:
        rows = db.scalars(select(GitHubIssueMappingRecord).where(GitHubIssueMappingRecord.requirement_id == "req-a")).all()
        assert len(rows) == 2 and all(r.mapping_status == "removed" for r in rows)
        # Issues never become requirements.
        assert len(db.get(BriefRecord, bid).requirements) == len(REQS)


def test_single_issue_creation_is_idempotent_and_uses_template(env):
    _connect_and_select(env)
    tc, bid, fake = env["tc"], env["bid"], env["fake"]
    first = tc.post(f"/api/briefs/{bid}/github/requirements/req-a/create-issue")
    assert first.status_code == 200, first.text
    second = tc.post(f"/api/briefs/{bid}/github/requirements/req-a/create-issue")
    assert second.status_code == 200
    assert len(fake.created_payloads) == 1
    assert first.json()["row"]["issue"]["issueNumber"] == second.json()["row"]["issue"]["issueNumber"]
    payload = fake.created_payloads[0]
    assert payload["title"] == "BR-001: Buyer login"
    body = payload["body"]
    for section in ("## Description", "## BriefReady Requirement ID", "`BR-001`", "## Acceptance Criteria",
                    "**Given** an approved buyer", "## Project reference", "Acme Shop", bid):
        assert section in body
    # Requirement without acceptance tests says so explicitly.
    tc.post(f"/api/briefs/{bid}/github/requirements/req-b/create-issue")
    assert "No approved acceptance criteria recorded yet" in fake.created_payloads[1]["body"]
    # Bulk push skips actively mapped requirements (no duplicates).
    bulk = tc.post(f"/api/briefs/{bid}/github/push-issues").json()
    assert len(fake.created_payloads) == 3 and bulk["issuesCreated"] == 3
    tc.post(f"/api/briefs/{bid}/github/push-issues")
    assert len(fake.created_payloads) == 3
    assert _events(env, "req-a", "issue_created")
    unapproved = tc.post(f"/api/briefs/{bid}/github/requirements/req-d/create-issue")
    assert unapproved.status_code == 409


# ───────────────────────────────── traceability ─────────────────────────────────


def test_pr_and_commit_association_rules(env):
    _connect_and_select(env)
    tc, bid, fake = env["tc"], env["bid"], env["fake"]
    fake.add_issue(20, "Checkout")
    assert tc.post(f"/api/briefs/{bid}/github/requirements/req-c/issue-link", json={"issueNumber": 20}).status_code == 200
    fake.add_pr(30, "Implement BR-001 login")                                     # explicit code
    fake.add_pr(31, "Reorder flow", body="Implements REQ-002 per spec")           # REQ alias
    fake.add_pr(32, "Stripe integration", body="This closes #20")                 # native closing keyword
    fake.add_pr(33, "Refactor CSS")                                               # repo membership only
    fake.add_pr(34, "Something", body="See BR-099")                               # unknown code
    fake.add_pr(35, "Branch-named work", branch="feature/br-002-reorder")         # branch name code
    fake.add_commit("a" * 40, "fix: BR-003 rounding")
    fake.add_commit("b" * 40, "chore: bump deps")

    dash = tc.post(f"/api/briefs/{bid}/github/sync")
    assert dash.status_code == 200, dash.text
    cov = dash.json()
    prs = {r["requirementId"]: sorted(p["externalId"] for p in r["pullRequests"]) for r in cov["rows"]}
    assert prs["req-a"] == ["30"]
    assert prs["req-b"] == ["31", "35"]
    assert prs["req-c"] == ["32"]
    assert _row(cov, "req-c")["commitCount"] == 1
    with env["Session"]() as db:
        links = db.scalars(select(GitHubWorkItemLinkRecord)).all()
        assert not any(x.external_id == "33" for x in links)  # never linked by repository membership
        assert not any(x.external_id == "b" * 40 for x in links)
        native = next(x for x in links if x.external_id == "32")
        assert native.link_source == "native_issue" and native.author == "dev-a" and native.head_branch == "feature/x"
    review = cov["needsReview"]
    assert len(review) == 1 and review[0]["externalId"] == "34" and review[0]["requirementCode"] == "BR-099"
    assert review[0]["requirementId"] is None

    run = cov["syncRuns"][0]
    assert run["status"] == "success" and run["pullsSeen"] == 6 and run["commitsSeen"] == 2
    assert run["issuesSeen"] == 1 and run["rateLimitRemaining"] == 4321
    assert cov["lastSuccessfulSyncAt"] and cov["repoMapping"]["lastSyncStatus"] == "success"

    # Resync does not duplicate links.
    tc.post(f"/api/briefs/{bid}/github/sync")
    with env["Session"]() as db:
        assert len(db.scalars(select(GitHubWorkItemLinkRecord)).all()) == len(links)

    # Manual link of the needs-review PR to a requirement, then dismissing another link.
    assigned = tc.post(f"/api/briefs/{bid}/github/work-links/{review[0]['id']}/link", json={"requirementId": "req-a"})
    assert assigned.status_code == 200
    assert assigned.json()["needsReview"] == []
    assert sorted(p["externalId"] for p in _row(assigned.json(), "req-a")["pullRequests"]) == ["30", "34"]
    link35 = next(p for p in _row(assigned.json(), "req-b")["pullRequests"] if p["externalId"] == "35")
    dismissed = tc.post(f"/api/briefs/{bid}/github/work-links/{link35['id']}/dismiss").json()
    assert [p["externalId"] for p in _row(dismissed, "req-b")["pullRequests"]] == ["31"]
    tc.post(f"/api/briefs/{bid}/github/sync")
    assert [p["externalId"] for p in _row(_coverage(env), "req-b")["pullRequests"]] == ["31"]  # stays dismissed

    # Manual link by PR number / commit SHA.
    manual = tc.post(f"/api/briefs/{bid}/github/requirements/req-b/work-items", json={"kind": "pull_request", "reference": "#33"})
    assert manual.status_code == 200 and any(p["externalId"] == "33" and p["linkSource"] == "manual"
                                             for p in manual.json()["pullRequests"])
    commit = tc.post(f"/api/briefs/{bid}/github/requirements/req-b/work-items", json={"kind": "commit", "reference": "bbbbbbb"})
    assert commit.status_code == 200 and commit.json()["commits"][0]["externalId"] == "b" * 40
    nf = tc.post(f"/api/briefs/{bid}/github/requirements/req-b/work-items", json={"kind": "pull_request", "reference": "404"})
    assert nf.status_code == 404 and nf.json()["error"] == "github_work_item_not_found"


def test_dev_status_rules_precedence_and_closed_issue_is_not_merged(env):
    _connect_and_select(env)
    tc, bid, fake = env["tc"], env["bid"], env["fake"]
    fake.add_issue(40, "Login", state="closed")
    tc.post(f"/api/briefs/{bid}/github/requirements/req-a/issue-link", json={"issueNumber": 40})
    cov = tc.post(f"/api/briefs/{bid}/github/sync").json()
    row = _row(cov, "req-a")
    assert row["issue"]["issueState"] == "closed" and row["devStatus"] == "not_started"
    assert cov["merged"] == 0

    fake.add_commit("c" * 40, "wip BR-001")
    assert _row(tc.post(f"/api/briefs/{bid}/github/sync").json(), "req-a")["devStatus"] == "in_progress"
    fake.add_pr(41, "BR-001 draft", draft=True, updated=6)
    assert _row(tc.post(f"/api/briefs/{bid}/github/sync").json(), "req-a")["devStatus"] == "in_progress"
    fake.add_pr(41, "BR-001 ready", draft=False, updated=7)
    fake.reviews[41] = [
        {"user": {"login": "r1"}, "state": "APPROVED", "submitted_at": _ts(8)},
        {"user": {"login": "r2"}, "state": "CHANGES_REQUESTED", "submitted_at": _ts(8)},
        {"user": {"login": "r2"}, "state": "APPROVED", "submitted_at": _ts(9)},
    ]
    cov = tc.post(f"/api/briefs/{bid}/github/sync").json()
    row = _row(cov, "req-a")
    assert row["devStatus"] == "in_review" and row["pullRequests"][0]["reviewState"] == "approved"
    fake.add_pr(42, "BR-001 follow-up", merged=True, updated=10)
    cov = tc.post(f"/api/briefs/{bid}/github/sync").json()
    assert _row(cov, "req-a")["devStatus"] == "merged"  # merged beats an open PR
    assert cov["developmentCoverage"] == {"numerator": 1, "denominator": 3, "percent": 33}
    assert cov["implementationCoverage"] == {"numerator": 1, "denominator": 3, "percent": 33}
    assert cov["acceptanceCoverage"] == {"numerator": 0, "denominator": 3, "percent": 0}
    assert cov["unmapped"] == 2 and cov["awaitingAcceptance"] == 1
    transitions = [(e.from_value, e.to_value) for e in _events(env, "req-a", "dev_status_changed")]
    assert transitions == [("not_started", "in_progress"), ("in_progress", "in_review"), ("in_review", "merged")]
    filtered = tc.get(f"/api/briefs/{bid}/github/coverage?dev_status=merged").json()
    assert [r["requirementId"] for r in filtered["rows"]] == ["req-a"] and filtered["totalApproved"] == 3
    assert [r["requirementId"] for r in tc.get(f"/api/briefs/{bid}/github/coverage?unmapped_only=true").json()["rows"]] == ["req-b", "req-c"]


def test_merge_never_sets_acceptance_and_acceptance_history(env):
    _connect_and_select(env)
    tc, bid, fake = env["tc"], env["bid"], env["fake"]
    no_map = tc.put(f"/api/briefs/{bid}/github/requirements/req-a/acceptance", json={"status": "accepted"})
    assert no_map.status_code == 409 and no_map.json()["error"] == "github_mapping_required"
    fake.add_issue(50, "Login")
    tc.post(f"/api/briefs/{bid}/github/requirements/req-a/issue-link", json={"issueNumber": 50})
    fake.add_pr(51, "BR-001", merged=True)
    cov = tc.post(f"/api/briefs/{bid}/github/sync").json()
    row = _row(cov, "req-a")
    assert row["devStatus"] == "merged" and row["acceptanceStatus"] == "not_tested"
    assert cov["accepted"] == 0 and cov["awaitingAcceptance"] == 1

    r1 = tc.put(f"/api/briefs/{bid}/github/requirements/req-a/acceptance", json={"status": "needs_rework", "note": "Price rounding off"})
    assert r1.status_code == 200 and r1.json()["row"]["acceptanceStatus"] == "needs_rework"
    r2 = tc.put(f"/api/briefs/{bid}/github/requirements/req-a/acceptance", json={"status": "accepted"})
    assert r2.json()["row"]["acceptanceStatus"] == "accepted" and r2.json()["row"]["acceptedBy"]
    bad = tc.put(f"/api/briefs/{bid}/github/requirements/req-a/acceptance", json={"status": "merged"})
    assert bad.status_code == 422
    hist = [(e.from_value, e.to_value, e.note) for e in _events(env, "req-a", "acceptance_changed")]
    assert hist == [("not_tested", "needs_rework", "Price rounding off"), ("needs_rework", "accepted", None)]
    cov = tc.post(f"/api/briefs/{bid}/github/sync").json()  # a later sync never changes acceptance
    assert _row(cov, "req-a")["acceptanceStatus"] == "accepted"
    assert cov["acceptanceCoverage"] == {"numerator": 1, "denominator": 3, "percent": 33} and cov["awaitingAcceptance"] == 0
    detail = tc.get(f"/api/briefs/{bid}/github/requirements/req-a").json()
    assert {h["eventType"] for h in detail["history"]} >= {"issue_linked", "acceptance_changed", "dev_status_changed", "pr_linked"}
    assert detail["acceptanceCriteria"][0]["givenClause"] == "an approved buyer"


# ───────────────────────────────── webhooks ─────────────────────────────────


def _pr_payload(number: int, title: str, *, updated: int, state: str = "open", merged: bool = False, action: str = "opened",
                body: str = "") -> dict:
    return {
        "action": action, "repository": {"full_name": REPO},
        "pull_request": {"number": number, "title": title, "body": body, "state": state, "draft": False, "merged": merged,
                         "merged_at": _ts(updated) if merged else None, "updated_at": _ts(updated),
                         "html_url": f"https://github.com/{REPO}/pull/{number}", "user": {"login": "dev-b"},
                         "head": {"ref": "feature/login"}},
    }


def test_webhook_signature_idempotency_out_of_order_and_events(env):
    _connect_and_select(env)
    tc, Session = env["tc"], env["Session"]
    with Session() as db:
        before = len(db.scalars(select(GitHubWebhookEventRecord)).all())

    payload = _pr_payload(60, "BR-001 login", updated=5)
    bad = _hook(tc, "pull_request", payload, "d-bad", signature="sha256=" + "0" * 64)
    assert bad.status_code == 403
    missing = tc.post("/api/webhooks/github", content=b"{}", headers={"X-GitHub-Event": "push", "X-GitHub-Delivery": "d-x"})
    assert missing.status_code == 403
    with Session() as db:
        assert len(db.scalars(select(GitHubWebhookEventRecord)).all()) == before
        assert db.scalars(select(GitHubWorkItemLinkRecord)).first() is None

    ok = _hook(tc, "pull_request", payload, "d-1")
    assert ok.status_code == 200 and ok.json()["duplicate"] is False and ok.json()["flaggedOutOfScope"] is False
    dup = _hook(tc, "pull_request", payload, "d-1")
    assert dup.json()["duplicate"] is True
    merged = _hook(tc, "pull_request", _pr_payload(60, "BR-001 login", updated=20, state="closed", merged=True, action="closed"), "d-2")
    assert merged.status_code == 200
    # An older payload delivered late must not roll the PR back to open.
    stale = _hook(tc, "pull_request", _pr_payload(60, "BR-001 login", updated=10, action="edited"), "d-3")
    assert stale.json()["status"] == "ignored_stale"
    with Session() as db:
        rows = db.scalars(select(GitHubWorkItemLinkRecord).where(GitHubWorkItemLinkRecord.external_id == "60")).all()
        assert len(rows) == 1 and rows[0].merged is True and rows[0].author == "dev-b"
    assert _row(_coverage(env), "req-a")["devStatus"] == "merged"
    assert _row(_coverage(env), "req-a")["acceptanceStatus"] == "not_tested"

    # Push with REQ alias on a feature branch -> commit link; review event updates review state.
    push = {"ref": "refs/heads/feature/reorder", "repository": {"full_name": REPO},
            "commits": [{"id": "d" * 40, "message": "REQ-002 reorder button", "url": "https://github.com/x",
                         "timestamp": _ts(30), "author": {"username": "dev-c"}}]}
    assert _hook(tc, "push", push, "d-4").status_code == 200
    assert _row(_coverage(env), "req-b")["devStatus"] == "in_progress"
    _hook(tc, "pull_request", _pr_payload(61, "Reorder", body="REQ-002", updated=31), "d-5")
    review = {"action": "submitted", "repository": {"full_name": REPO}, "review": {"state": "changes_requested"},
              "pull_request": _pr_payload(61, "Reorder", body="REQ-002", updated=32)["pull_request"]}
    assert _hook(tc, "pull_request_review", review, "d-6").status_code == 200
    pr61 = next(p for p in _row(_coverage(env), "req-b")["pullRequests"] if p["externalId"] == "61")
    assert pr61["reviewState"] == "changes_requested"

    # Issue events update the mapped issue; unlinked issues are sent to Scope Creep Radar.
    env["fake"].add_issue(70, "Checkout")
    tc.post(f"/api/briefs/{env['bid']}/github/requirements/req-c/issue-link", json={"issueNumber": 70})
    closed = {"action": "closed", "repository": {"full_name": REPO},
              "issue": {**env["fake"].issues[70], "state": "closed", "updated_at": _ts(60)}}
    _hook(tc, "issues", closed, "d-7")
    row_c = _row(_coverage(env), "req-c")
    assert row_c["issue"]["issueState"] == "closed" and row_c["devStatus"] == "not_started"
    unlinked = {"action": "opened", "repository": {"full_name": REPO},
                "issue": {"number": 71, "title": "Add live chat widget", "body": "please", "state": "open", "updated_at": _ts(61)}}
    res = _hook(tc, "issues", unlinked, "d-8").json()
    assert res["flaggedOutOfScope"] is True
    with Session() as db:
        assert db.scalars(select(ChangeRequestRecord).where(ChangeRequestRecord.source == "github")).first() is not None
        statuses = {e.delivery_id: e.processing_status for e in db.scalars(select(GitHubWebhookEventRecord)).all()}
        assert statuses["d-1"] == "processed" and statuses["d-3"] == "ignored_stale"
    events = _coverage(env)["recentEvents"]
    assert any(e["action"] == "closed" for e in events)

    # Unknown repository -> recorded as ignored, nothing linked.
    other_repo = _hook(tc, "pull_request", {**_pr_payload(1, "BR-001", updated=1), "repository": {"full_name": "x/y"}}, "d-9")
    assert other_repo.json()["status"] == "ignored"


# ───────────────────────────────── sync failures ─────────────────────────────────


def test_sync_rate_limit_is_recorded_and_stops_gracefully(env):
    _connect_and_select(env)
    tc, bid, fake = env["tc"], env["bid"], env["fake"]
    fake.add_issue(80, "Login")
    tc.post(f"/api/briefs/{bid}/github/requirements/req-a/issue-link", json={"issueNumber": 80})
    fake.rate_limit_paths.add(f"/repos/{REPO}/pulls")
    r = tc.post(f"/api/briefs/{bid}/github/sync")
    assert r.status_code == 429 and r.json()["error"] == "github_rate_limited"
    with env["Session"]() as db:
        run = db.scalars(select(GitHubSyncRunRecord).order_by(GitHubSyncRunRecord.started_at.desc())).first()
        assert run.status == "partial" and run.error_code == "github_rate_limited"
        assert run.rate_limit_remaining == 0 and run.issues_seen == 1 and run.finished_at
        rm = db.scalars(select(GitHubRepositoryMappingRecord)).one()
        assert rm.last_sync_status == "partial" and "rate limit" in rm.last_sync_error
    runs = tc.get(f"/api/briefs/{bid}/github/sync-runs").json()
    assert runs[0]["errorCode"] == "github_rate_limited"
    assert _coverage(env)["lastSuccessfulSyncAt"] is None


def test_transient_5xx_is_retried_once(env):
    _connect_and_select(env)
    fake = env["fake"]
    fake.add_pr(90, "BR-001 done", merged=True)
    fake.fail_once_paths.add(f"/repos/{REPO}/pulls")
    r = env["tc"].post(f"/api/briefs/{env['bid']}/github/sync")
    assert r.status_code == 200 and r.json()["syncRuns"][0]["status"] == "success"
    assert sum(1 for c in fake.calls if c[1] == f"/repos/{REPO}/pulls") == 2


def test_revoked_token_marks_connection_and_requires_reconnect(env):
    _connect_and_select(env)
    tc, bid = env["tc"], env["bid"]
    env["fake"].revoked = True
    r = tc.post(f"/api/briefs/{bid}/github/sync")
    assert r.status_code == 409 and r.json()["error"] == "github_token_revoked"
    assert TOKEN not in r.text
    status = tc.get("/api/integrations/github/status").json()
    assert status["status"] == "revoked" and status["connected"] is False and status["lastErrorCode"] == "github_token_revoked"
    with env["Session"]() as db:
        run = db.scalars(select(GitHubSyncRunRecord)).one()
        assert run.status == "failed" and run.error_code == "github_token_revoked"
    again = tc.get(f"/api/briefs/{bid}/github/issues")
    assert again.status_code == 409 and again.json()["error"] == "github_token_revoked"
    # Session is still valid (409, not 401) and reconnecting restores the connection.
    env["fake"].revoked = False
    _connect(tc)
    assert tc.get("/api/integrations/github/status").json()["status"] == "connected"
    # Disconnecting the account deletes the token but keeps the repository mapping/history.
    assert tc.post("/api/integrations/github/disconnect").status_code == 200
    with env["Session"]() as db:
        assert db.scalars(select(GitHubConnectionRecord)).first() is None
        assert db.scalars(select(GitHubRepositoryMappingRecord)).first() is not None


def test_cross_freelancer_access_returns_404(env):
    _connect_and_select(env)
    other, bid = env["other"], env["bid"]
    env["fake"].add_issue(5, "x")
    checks = [
        other.get(f"/api/briefs/{bid}/github/coverage"),
        other.get(f"/api/briefs/{bid}/github/issues"),
        other.get(f"/api/briefs/{bid}/github/requirements/req-a"),
        other.get(f"/api/briefs/{bid}/github/sync-runs"),
        other.post(f"/api/briefs/{bid}/github/sync"),
        other.post(f"/api/briefs/{bid}/github/push-issues"),
        other.post(f"/api/briefs/{bid}/github/repository", json={"repoOwner": "acme", "repoName": "shop"}),
        other.delete(f"/api/briefs/{bid}/github/repository"),
        other.post(f"/api/briefs/{bid}/github/requirements/req-a/issue-link", json={"issueNumber": 5}),
        other.delete(f"/api/briefs/{bid}/github/requirements/req-a/issue-link"),
        other.post(f"/api/briefs/{bid}/github/requirements/req-a/create-issue"),
        other.put(f"/api/briefs/{bid}/github/requirements/req-a/acceptance", json={"status": "accepted"}),
        other.post(f"/api/briefs/{bid}/github/requirements/req-a/work-items", json={"kind": "pull_request", "reference": "1"}),
        other.post(f"/api/briefs/{bid}/github/work-links/x/dismiss"),
        other.post(f"/api/briefs/{bid}/github/work-links/x/link", json={"requirementId": "req-a"}),
    ]
    assert [c.status_code for c in checks] == [404] * len(checks)
    assert all(c.json()["error"] == "brief_not_found" for c in checks)
    with env["Session"]() as db:
        assert db.scalars(select(GitHubIssueMappingRecord)).first() is None
    # Unauthenticated requests are rejected outright.
    anon = TestClient(env["tc"].app)
    assert anon.get(f"/api/briefs/{bid}/github/coverage").status_code == 401


def test_reference_parsing_helpers():
    assert github_service.extract_requirement_numbers("Implements BR-001, REQ-002 and br_003; not ABR-004 nor BR-12") == [1, 2, 3]
    assert github_service.extract_requirement_numbers("feature/req-007-login") == [7]
    assert github_service.extract_closing_issue_numbers("Fixes #4, resolves acme/shop#5, closes other/repo#6", REPO) == [4, 5]
    assert github_service.redact_secrets(f"failed with {TOKEN} and Bearer abcdefghijkl") .count("[redacted]") == 2
