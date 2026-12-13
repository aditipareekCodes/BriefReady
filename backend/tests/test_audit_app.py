"""Regression tests for production-readiness audit fixes (auth/rate limits, requirement codes, Jira robustness)."""

import json
from unittest.mock import patch

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select, text
from sqlalchemy.orm import sessionmaker

import app.database as database_module
from app.config import Settings
from app.database import Base, get_db
from app.main import create_app
from app.models import JiraIssueMappingRecord, RequirementRecord
from app.rate_limit import (
    ai_analysis_limiter,
    auth_limiter,
    memory_mutation_limiter,
    password_reset_limiter,
)


@pytest.fixture()
def app_and_session(tmp_path):
    for limiter in (auth_limiter, password_reset_limiter, ai_analysis_limiter, memory_mutation_limiter):
        limiter.reset()
    engine = create_engine(f"sqlite:///{tmp_path / 'audit.db'}", connect_args={"check_same_thread": False})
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
    yield app, TestingSessionLocal, engine
    for limiter in (auth_limiter, password_reset_limiter, ai_analysis_limiter, memory_mutation_limiter):
        limiter.reset()


def _register(client: TestClient, email: str = "audit@studio.dev") -> dict:
    res = client.post(
        "/api/auth/register",
        json={
            "fullName": "Audit Freelancer",
            "email": email,
            "password": "AuditPassword2027!",
            "confirmPassword": "AuditPassword2027!",
        },
    )
    assert res.status_code == 201, res.text
    data = res.json()
    client.headers.update({"X-CSRF-Token": data["csrfToken"]})
    return data


def _analyze(client: TestClient) -> dict:
    res = client.post(
        "/api/briefs/analyze",
        json={
            "name": "Audit App",
            "clientName": "Client Audit",
            "rawClientRequest": "Users must log in with email. Admins must export PDF reports weekly. "
            "The app must send push notifications for new orders.",
            "mode": "demo",
        },
    )
    assert res.status_code == 201, res.text
    return res.json()


# --- Rate limits cannot be bypassed with a spoofed X-Forwarded-For header -------------------------------


def test_login_rate_limit_ignores_spoofed_forwarded_for(app_and_session):
    app, _, _ = app_and_session
    with TestClient(app) as tc:
        statuses = []
        for i in range(auth_limiter.max_requests + 1):
            res = tc.post(
                "/api/auth/login",
                json={"email": "victim@studio.dev", "password": f"guess-{i}"},
                headers={"X-Forwarded-For": f"203.0.113.{i}"},
            )
            statuses.append(res.status_code)
        assert statuses[:-1] == [401] * auth_limiter.max_requests
        assert statuses[-1] == 429


# --- Requirement codes are assigned once and never renumbered/duplicated --------------------------------


def _codes(TestingSessionLocal, brief_id: str) -> list[str]:
    with TestingSessionLocal() as db:
        return [
            r.requirement_code
            for r in db.scalars(
                select(RequirementRecord).where(RequirementRecord.brief_id == brief_id).order_by(RequirementRecord.position)
            ).all()
        ]


def test_manual_requirement_gets_stable_code_that_survives_startup_backfill(app_and_session, monkeypatch):
    app, TestingSessionLocal, engine = app_and_session
    with TestClient(app) as tc:
        _register(tc)
        brief = _analyze(tc)
        before = [r["requirementCode"] for r in brief["requirements"]]
        assert len(before) == len(set(before))

        added = tc.post(
            f"/api/briefs/{brief['id']}/requirements",
            json={
                "title": "Dark mode",
                "explanation": "Support a dark colour theme.",
                "category": "unclear",
                "impactLevel": "low",
                "scopeBucket": "could_have",
                "dependencies": [],
                "origin": "user_edited",
            },
        )
        assert added.status_code == 200, added.text
        shown = {r["title"]: r["requirementCode"] for r in added.json()["requirements"]}
        new_code = shown["Dark mode"]
        assert new_code not in before
        # The code is persisted at creation time (previously NULL until a restart renumbered it).
        assert new_code in _codes(TestingSessionLocal, brief["id"])

        # Delete one requirement and add another: positions now collide, codes must not.
        first_id = brief["requirements"][0]["id"]
        assert tc.delete(f"/api/briefs/{brief['id']}/requirements/{first_id}").status_code == 200
        again = tc.post(
            f"/api/briefs/{brief['id']}/requirements",
            json={"title": "Offline mode", "explanation": "Works offline.", "category": "unclear"},
        )
        assert again.status_code == 200, again.text
        codes_now = [r["requirementCode"] for r in again.json()["requirements"]]
        assert len(codes_now) == len(set(codes_now)), codes_now

    # Legacy rows (created before this fix) have NULL codes and are displayed as BR-{position+1}. The startup
    # backfill must keep that displayed code instead of restarting at BR-001 (which duplicated existing codes).
    with TestingSessionLocal() as db:
        legacy = db.scalars(
            select(RequirementRecord).where(RequirementRecord.brief_id == brief["id"], RequirementRecord.title == "Dark mode")
        ).one()
        legacy_id, legacy_pos = legacy.id, legacy.position
        db.execute(text("UPDATE requirements SET requirement_code = NULL WHERE id = :id"), {"id": legacy_id})
        db.commit()
    monkeypatch.setattr(database_module, "engine", engine)
    database_module._ensure_columns()
    database_module._ensure_columns()  # idempotent
    codes_after = _codes(TestingSessionLocal, brief["id"])
    assert len(codes_after) == len(set(codes_after)), codes_after
    with TestingSessionLocal() as db:
        assert db.get(RequirementRecord, legacy_id).requirement_code == f"BR-{legacy_pos + 1:03d}"


# --- Jira: network failures are coded, partial pushes never duplicate issues ----------------------------


class _Resp:
    def __init__(self, status_code: int, data=None, raw: str | None = None):
        self.status_code = status_code
        self._data = data
        self.text = raw if raw is not None else json.dumps(data)

    def json(self):
        if self._data is None:
            raise json.JSONDecodeError("Expecting value", self.text, 0)
        return self._data


def _connect_jira(tc: TestClient):
    return tc.post(
        "/api/integrations/jira/connect-token",
        json={"siteUrl": "https://auditteam.atlassian.net", "accountEmail": "a@b.dev", "apiToken": "ATATT-audit"},
    )


def test_jira_connect_network_error_and_non_jira_site_are_coded(app_and_session):
    app, _, _ = app_and_session

    class Unreachable:
        def __init__(self, *a, **k):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def get(self, url, **kwargs):
            raise httpx.ConnectError("Name or service not known")

    class HtmlSite(Unreachable):
        def get(self, url, **kwargs):
            return _Resp(200, None, raw="<html>not jira</html>")

    with TestClient(app) as tc:
        _register(tc)
        with patch("app.services.jira_service.httpx.Client", Unreachable):
            res = _connect_jira(tc)
        assert res.status_code == 502
        assert res.json()["error"] == "jira_unreachable"
        with patch("app.services.jira_service.httpx.Client", HtmlSite):
            res = _connect_jira(tc)
        assert res.status_code == 422
        assert res.json()["error"] == "invalid_jira_site_url"
        # The session is still valid afterwards.
        assert tc.get("/api/auth/me").status_code == 200


def test_jira_push_failure_keeps_mappings_of_already_created_issues(app_and_session):
    app, TestingSessionLocal, _ = app_and_session
    posts: list[str] = []
    state = {"fail_story": True, "seq": 0}

    class FakeJira:
        def __init__(self, *a, **k):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def get(self, url, **kwargs):
            if url.endswith("/rest/api/3/myself"):
                return _Resp(200, {"emailAddress": "a@b.dev"})
            return _Resp(404, {})

        def post(self, url, **kwargs):
            fields = kwargs["json"]["fields"]
            kind = fields["issuetype"]["name"]
            posts.append(kind)
            if kind == "Story" and state["fail_story"]:
                return _Resp(400, {"errors": {"summary": "bad"}})
            state["seq"] += 1
            return _Resp(201, {"id": str(1000 + state["seq"]), "key": f"AUD-{state['seq']}"})

    with TestClient(app) as tc:
        _register(tc)
        brief = _analyze(tc)
        confirmed = [r for r in brief["requirements"] if r["category"] == "confirmed"]
        if not confirmed:
            req = brief["requirements"][0]
            # Mark one requirement confirmed with a verbatim quote so the push has a story to create.
            tc.patch(
                f"/api/briefs/{brief['id']}/requirements/{req['id']}",
                json={"category": "confirmed", "sourceEvidence": "Users must log in with email."},
            )
        with patch("app.services.jira_service.httpx.Client", FakeJira):
            assert _connect_jira(tc).status_code == 200
            assert tc.post(
                f"/api/briefs/{brief['id']}/jira/project",
                json={"cloudId": "direct", "projectId": "1", "projectKey": "AUD", "projectName": "Audit"},
            ).status_code == 200

            failed = tc.post(f"/api/briefs/{brief['id']}/jira/push-backlog")
            assert failed.status_code == 502
            assert failed.json()["error"] == "jira_story_failed"
            assert posts.count("Epic") == 1

            # The Epic exists in Jira now; its mapping must have been kept.
            with TestingSessionLocal() as db:
                epics = db.scalars(
                    select(JiraIssueMappingRecord).where(
                        JiraIssueMappingRecord.brief_id == brief["id"], JiraIssueMappingRecord.issue_type == "Epic"
                    )
                ).all()
                assert len(epics) == 1

            state["fail_story"] = False
            ok = tc.post(f"/api/briefs/{brief['id']}/jira/push-backlog")
            assert ok.status_code == 200, ok.text
            # Retrying never creates a second Epic in Jira.
            assert posts.count("Epic") == 1


def test_jira_webhook_malformed_payload_is_400_not_500(app_and_session):
    app, _, _ = app_and_session
    settings = Settings(_env_file=None, jira_webhook_secret="audit-secret")
    with TestClient(app) as tc, patch("app.services.jira_service.get_settings", return_value=settings):
        for body in (b"{not json", b"[1, 2, 3]", b"\xff\xfe"):
            res = tc.post(
                "/api/webhooks/jira",
                content=body,
                headers={"X-BriefReady-Webhook-Secret": "audit-secret", "Content-Type": "application/json"},
            )
            assert res.status_code == 400, (body, res.status_code, res.text)
            assert res.json()["error"] == "jira_webhook_invalid"


# --- Deleting a requirement removes its requirement-scoped rows -----------------------------------------


def test_deleted_requirement_disappears_from_clarity_loop_and_acceptance_tests(app_and_session):
    app, TestingSessionLocal, _ = app_and_session
    with TestClient(app) as tc:
        _register(tc)
        brief = _analyze(tc)
        bid = brief["id"]
        clar = tc.get(f"/api/briefs/{bid}/clarity-loop").json()["requirements"]
        tests = tc.get(f"/api/briefs/{bid}/acceptance-tests").json()
        assert clar and tests
        rid = clar[0]["requirementId"]
        assert any(t["requirementId"] == rid for t in tests)
        tc.get(f"/api/briefs/{bid}/ambiguity")

        assert tc.delete(f"/api/briefs/{bid}/requirements/{rid}").status_code == 200

        clar_after = tc.get(f"/api/briefs/{bid}/clarity-loop").json()["requirements"]
        assert rid not in {c["requirementId"] for c in clar_after}
        assert len(clar_after) == len(clar) - 1
        tests_after = tc.get(f"/api/briefs/{bid}/acceptance-tests").json()
        assert rid not in {t["requirementId"] for t in tests_after}
        with TestingSessionLocal() as db:
            from app.models import AmbiguityEstimateRecord

            assert not db.scalars(
                select(AmbiguityEstimateRecord).where(AmbiguityEstimateRecord.requirement_id == rid)
            ).all()


def test_change_password_guessing_is_rate_limited_and_keeps_session(app_and_session):
    app, _, _ = app_and_session
    with TestClient(app) as tc:
        _register(tc)
        statuses = []
        for i in range(auth_limiter.max_requests + 1):
            res = tc.post(
                "/api/profile/change-password",
                json={"currentPassword": f"wrong-{i}", "newPassword": "NewPassword2027!", "confirmPassword": "NewPassword2027!"},
            )
            statuses.append((res.status_code, res.json().get("error")))
        assert statuses[0] == (401, "current_password_incorrect")
        assert statuses[-1] == (429, "rate_limit_exceeded")
        # A wrong current password is not a session problem: the session stays valid.
        assert tc.get("/api/auth/me").status_code == 200
