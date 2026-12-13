import hashlib
import hmac
import json
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import pytest
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app.config import Settings
from app.database import Base, get_db
from app.main import create_app
from app.models import (
    ApprovedBriefVersionRecord,
    GitHubConnectionRecord,
    JiraConnectionRecord,
)
from app.rate_limit import (
    ai_analysis_limiter,
    auth_limiter,
    google_oauth_limiter,
    meeting_mutation_limiter,
    memory_mutation_limiter,
    portal_auth_limiter,
    portal_read_limiter,
    portal_submit_limiter,
)


@pytest.fixture()
def app_and_session(tmp_path):
    for limiter in (
        auth_limiter,
        portal_read_limiter,
        portal_auth_limiter,
        portal_submit_limiter,
        ai_analysis_limiter,
        memory_mutation_limiter,
        google_oauth_limiter,
        meeting_mutation_limiter,
    ):
        limiter.reset()

    db_file = tmp_path / "test_master_lifecycle.db"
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
    return app, TestingSessionLocal


def _register(client: TestClient, *, name: str, email: str) -> dict:
    res = client.post(
        "/api/auth/register",
        json={
            "fullName": name,
            "email": email,
            "password": "StrongPassword2027!",
            "confirmPassword": "StrongPassword2027!",
            "studioName": "TechNova Studio",
        },
    )
    assert res.status_code == 201
    data = res.json()
    client.headers.update({"X-CSRF-Token": data["csrfToken"]})
    return data


def _mock_integration_settings() -> Settings:
    return Settings(
        google_client_id="google-cid",
        google_client_secret="google-csec",
        google_redirect_uri="http://127.0.0.1:8000/api/integrations/google/callback",
        github_client_id="gh-cid",
        github_client_secret="gh-csec",
        github_callback_url="http://127.0.0.1:8000/api/integrations/github/callback",
        github_webhook_secret="gh-wh-secret-123",
        jira_client_id="jr-cid",
        jira_client_secret="jr-csec",
        jira_callback_url="http://127.0.0.1:8000/api/integrations/jira/callback",
        jira_webhook_secret="jr-wh-secret-456",
        frontend_app_url="http://localhost:5173",
        oauth_token_encryption_key=Fernet.generate_key().decode("ascii"),
    )


def _make_external_http_mock():
    """Unified httpx mock for Google Calendar, GitHub, and Jira Cloud REST APIs."""
    state = {"gh_issue_seq": 100, "jira_issue_seq": 10}

    class FakeResp:
        def __init__(self, status_code: int, json_data: dict | list):
            self.status_code = status_code
            self._data = json_data
            self.text = json.dumps(json_data)

        def json(self):
            return self._data

    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, **kwargs):
            # Google OAuth & Calendar
            if "oauth2.googleapis.com/token" in url:
                return FakeResp(
                    200,
                    {
                        "access_token": "g-acc-tok",
                        "refresh_token": "g-ref-tok",
                        "expires_in": 3600,
                        "scope": "https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/userinfo.email",
                    },
                )
            if "calendar/v3/calendars/primary/events" in url:
                return FakeResp(
                    200,
                    {
                        "id": "gcal_e2e_1",
                        "htmlLink": "https://calendar.google.com/event?eid=gcal_e2e_1",
                        "hangoutLink": "https://meet.google.com/e2e-meet-url",
                        "conferenceData": {
                            "createRequest": {"status": {"statusCode": "success"}},
                            "entryPoints": [{"entryPointType": "video", "uri": "https://meet.google.com/e2e-meet-url"}],
                        },
                    },
                )

            # GitHub OAuth & Issues
            if "github.com/login/oauth/access_token" in url:
                return FakeResp(200, {"access_token": "gho_secret_token", "scope": "repo read:user"})
            if "api.github.com/repos/" in url and url.endswith("/issues"):
                state["gh_issue_seq"] += 1
                num = state["gh_issue_seq"]
                return FakeResp(
                    201,
                    {
                        "number": num,
                        "html_url": f"https://github.com/technova/shop/issues/{num}",
                        "state": "open",
                    },
                )

            # Jira Cloud OAuth & Issues
            if "auth.atlassian.com/oauth/token" in url:
                return FakeResp(
                    200,
                    {
                        "access_token": "jr_access_token",
                        "refresh_token": "jr_refresh_token",
                        "expires_in": 3600,
                        "scope": "read:jira-work write:jira-work offline_access",
                    },
                )
            if "api.atlassian.com/ex/jira/" in url and url.endswith("/issue"):
                state["jira_issue_seq"] += 1
                seq = state["jira_issue_seq"]
                key = f"BR-{seq}"
                return FakeResp(201, {"id": str(1000 + seq), "key": key})

            return FakeResp(404, {"error": "unhandled post url"})

        def get(self, url, **kwargs):
            if "googleapis.com/oauth2/v2/userinfo" in url:
                return FakeResp(200, {"email": "founder@technova.dev"})
            if url == "https://api.github.com/user":
                return FakeResp(200, {"login": "technova-dev", "name": "TechNova Dev"})
            if url == "https://api.github.com/user/repos":
                return FakeResp(
                    200,
                    [
                        {
                            "id": 99,
                            "name": "shop",
                            "full_name": "technova/shop",
                            "owner": {"login": "technova"},
                            "private": False,
                            "default_branch": "main",
                            "html_url": "https://github.com/technova/shop",
                        }
                    ],
                )
            if url == "https://api.github.com/repos/technova/shop":
                return FakeResp(
                    200,
                    {"id": 99, "full_name": "technova/shop", "default_branch": "main"},
                )
            if "/issues/" in url and "api.github.com" in url:
                return FakeResp(200, {"state": "open"})
            if url.endswith("/pulls") and "api.github.com" in url:
                return FakeResp(
                    200,
                    [
                        {
                            "number": 7,
                            "title": "Implement core workflow (Closes BR-001)",
                            "body": "Closes BR-001",
                            "state": "closed",
                            "merged_at": "2026-12-08T10:00:00Z",
                            "html_url": "https://github.com/technova/shop/pull/7",
                        }
                    ],
                )
            if url.endswith("/commits") and "api.github.com" in url:
                return FakeResp(
                    200,
                    [
                        {
                            "sha": "abc1234567",
                            "commit": {"message": "feat: implement BR-001 module"},
                            "html_url": "https://github.com/technova/shop/commit/abc1234567",
                        }
                    ],
                )
            if url == "https://api.atlassian.com/oauth/token/accessible-resources":
                return FakeResp(
                    200,
                    [{"id": "cloud-site-1", "url": "https://technova.atlassian.net", "name": "TechNova Jira"}],
                )
            if url == "https://api.atlassian.com/me":
                return FakeResp(200, {"email": "pm@technova.dev"})
            if "/rest/api/3/project/search" in url:
                return FakeResp(
                    200,
                    {"values": [{"id": "10001", "key": "SHOP", "name": "E-commerce Shop"}]},
                )
            return FakeResp(404, {"error": "unhandled get url"})

    return FakeClient, state


def test_part16_complete_sample_lifecycle_and_all_eight_features(app_and_session):
    """
    Tests Part 16.4 full 15-step lifecycle on the exact reference project:
    'I want an e-commerce website with a modern design, fast checkout, UPI payments,
    product search and order tracking. Budget ₹20,000. Deadline 10 days.'
    plus Features 1–8 and security isolation.
    """
    app, TestingSessionLocal = app_and_session
    fake_settings = _mock_integration_settings()
    FakeClient, _ = _make_external_http_mock()

    with TestClient(app) as tc, TestClient(app) as other_tc, TestClient(app) as portal_tc:
        _register(tc, name="Aditi Developer", email="aditi@technova.dev")
        _register(other_tc, name="Other User", email="other@outside.dev")

        # 1. Analyze sample client request (automatically creates feasibility, ambiguity, vague terms)
        sample_request = (
            "I want an e-commerce website with a modern design, fast checkout, "
            "UPI payments, product search and order tracking. Budget ₹20,000. Deadline 10 days. "
            "Must load under 2.5 seconds on product search API."
        )
        b_res = tc.post(
            "/api/briefs/analyze",
            json={
                "name": "QuickKart E-Commerce",
                "clientName": "Rohan Traders",
                "clientEmail": "rohan@traders.in",
                "rawClientRequest": sample_request,
                "budgetRange": "₹20,000",
                "targetDeadline": "10 days",
                "mode": "demo",
            },
        )
        assert b_res.status_code == 201
        brief = b_res.json()
        brief_id = brief["id"]
        assert len(brief["requirements"]) >= 2
        # Stable BR-XXX IDs attached
        assert all((r.get("requirementCode") or "").startswith("BR-") for r in brief["requirements"])

        # Cross-account isolation check on all new routes
        assert other_tc.get(f"/api/briefs/{brief_id}/feasibility").status_code == 403
        assert other_tc.get(f"/api/briefs/{brief_id}/ambiguity").status_code == 403
        assert other_tc.get(f"/api/briefs/{brief_id}/vague-terms").status_code == 403
        # GitHub tracker hides other freelancers' briefs entirely (404, not 403).
        assert other_tc.get(f"/api/briefs/{brief_id}/github/coverage").status_code == 404
        assert other_tc.get(f"/api/briefs/{brief_id}/agreements").status_code == 403
        # Scope Creep Radar also hides other freelancers' briefs entirely (404, not 403).
        assert other_tc.get(f"/api/briefs/{brief_id}/scope-creep").status_code == 404
        assert other_tc.get(f"/api/briefs/{brief_id}/jira").status_code == 403

        # 2 & 3. Vague-Word Decoder detects 'modern design' and 'fast checkout', skips measurable spec, saves choice
        vague_list = tc.get(f"/api/briefs/{brief_id}/vague-terms").json()
        terms_lower = [t["vagueTerm"].lower() for t in vague_list]
        assert any("modern" in t for t in terms_lower)
        assert any("fast" in t for t in terms_lower)
        # Ensure already-specific sentence ('under 2.5 seconds') was NOT flagged unnecessarily
        assert all("2.5 seconds" not in t["originalSentence"] for t in vague_list)

        first_term = vague_list[0]
        assert len(first_term["options"]) == 3
        picked_opt = first_term["options"][0]["id"]
        resolved_term = tc.post(
            f"/api/briefs/{brief_id}/vague-terms/{first_term['id']}/resolve",
            json={"selectedOptionId": picked_opt, "approveClarification": True},
        )
        assert resolved_term.status_code == 200
        assert resolved_term.json()["status"] == "clarified"

        # 5. Feasibility Checker flags budget ₹20,000 / deadline / UPI dependency conflicts + trade-offs
        feas = tc.get(f"/api/briefs/{brief_id}/feasibility").json()
        assert feas["budgetAmount"] == 20000.0
        assert feas["deadlineDays"] == 10
        cats = {c["category"] for c in feas["conflicts"]}
        assert "BUDGET_CONFLICT" in cats or "DEPENDENCY_CONFLICT" in cats
        if feas["conflicts"]:
            c0 = feas["conflicts"][0]
            assert len(c0["tradeoffs"]) >= 2
            tr_res = tc.post(
                f"/api/briefs/{brief_id}/feasibility/conflicts/{c0['id']}/tradeoff",
                json={"tradeoffId": c0["tradeoffs"][0]["id"], "resolveConflict": True},
            )
            assert tr_res.status_code == 200
            assert tr_res.json()["resolved"] is True

        # 6. Ambiguity Cost Meter calculates min/max cost at configured hourly rate & records history
        amb = tc.post(
            f"/api/briefs/{brief_id}/ambiguity/recalculate",
            json={"hourlyRate": 500, "currencyCode": "INR", "triggerReason": "rate_check", "mode": "demo"},
        ).json()
        assert amb["hourlyRate"] == 500
        assert amb["totalMinCost"] == round(amb["totalMinHours"] * 500, 2)
        assert amb["totalMaxCost"] == round(amb["totalMaxHours"] * 500, 2)
        assert len(amb["history"]) >= 2

        # Ensure at least one confirmed requirement exists for downstream GitHub / Jira / Tests
        first_req = brief["requirements"][0]
        if first_req["category"] != "confirmed":
            tc.patch(
                f"/api/briefs/{brief_id}/requirements/{first_req['id']}",
                json={"category": "confirmed", "verificationStatus": "confirmed"},
            )

        # 7 & 8. Verifiable Digital Agreement (SHA-256 fingerprint + dual approval via Portal + tampering check)
        ver_res = tc.post(
            f"/api/briefs/{brief_id}/agreements/versions",
            json={"changeSummary": "Initial E-commerce MVP scope"},
        )
        assert ver_res.status_code == 201
        ver = ver_res.json()
        assert len(ver["sha256Hash"]) == 64

        f_app = tc.post(f"/api/briefs/{brief_id}/agreements/approve", json={"versionId": ver["id"]})
        assert f_app.status_code == 200
        assert f_app.json()["freelancerApprovedAt"] is not None

        # Client Portal invitation & independent client approval of Agreement v1
        inv = tc.post(
            f"/api/briefs/{brief_id}/invitations",
            json={"clientEmail": "rohan@traders.in", "requireEmailOtp": False},
        ).json()
        c_app = portal_tc.post(
            f"/api/client-portal/{inv['invitationToken']}/agreement/approve",
            json={"accessCode": inv["accessCode"], "versionId": ver["id"]},
        )
        assert c_app.status_code == 200
        assert c_app.json()["status"] == "approved"

        # Hash integrity verification succeeds cleanly, then detects tampering!
        v_ok = tc.get(f"/api/briefs/{brief_id}/agreements/{ver['id']}/verify").json()
        assert v_ok["integrityValid"] is True
        with TestingSessionLocal() as db:
            v_row = db.get(ApprovedBriefVersionRecord, ver["id"])
            assert v_row is not None
            snap = dict(v_row.canonical_snapshot_json)
            snap["projectName"] = "Tampered Scope"
            v_row.canonical_snapshot_json = snap
            db.commit()
        v_bad = tc.get(f"/api/briefs/{brief_id}/agreements/{ver['id']}/verify").json()
        assert v_bad["integrityValid"] is False

        # 9. Auto-Acceptance Tests generated in Given/When/Then & linked to BR-XXX
        tests_res = tc.post(f"/api/briefs/{brief_id}/acceptance-tests/generate?mode=demo")
        assert tests_res.status_code == 200
        at_list = tests_res.json()
        assert len(at_list) >= 1
        assert at_list[0]["requirementCode"].startswith("BR-")
        assert len(at_list[0]["givenClause"]) > 3

        # Mock external OAuth + REST APIs for GitHub, Jira, and Google Meet/Copilot
        with (
            patch("app.services.github_service.get_settings", return_value=fake_settings),
            patch("app.routes.github_integration.get_settings", return_value=fake_settings),
            patch("app.services.github_service.httpx.Client", FakeClient),
            patch("app.services.jira_service.get_settings", return_value=fake_settings),
            patch("app.routes.jira_integration.get_settings", return_value=fake_settings),
            patch("app.services.jira_service.httpx.Client", FakeClient),
            patch("app.services.google_calendar_service.get_settings", return_value=fake_settings),
            patch("app.routes.meetings.get_settings", return_value=fake_settings),
            patch("app.services.google_calendar_service.httpx.Client", FakeClient),
        ):
            # 10. GitHub OAuth + Repo link + Idempotent Issue push + Sync + Webhook HMAC check
            gh_auth = tc.get("/api/integrations/github/auth-url").json()
            cb_gh = tc.get(
                f"/api/integrations/github/callback?code=gh_code&state={gh_auth['state']}",
                follow_redirects=False,
            )
            assert cb_gh.status_code == 302
            assert "github=connected" in cb_gh.headers["location"]

            with TestingSessionLocal() as db:
                gh_conn = db.scalars(select(GitHubConnectionRecord)).first()
                assert gh_conn is not None and "gho_secret_token" not in gh_conn.encrypted_access_token

            repos = tc.get("/api/integrations/github/repos").json()
            assert len(repos) == 1
            tc.post(
                f"/api/briefs/{brief_id}/github/repository",
                json={"repoOwner": "technova", "repoName": "shop", "repoId": "99"},
            )
            push1 = tc.post(f"/api/briefs/{brief_id}/github/push-issues").json()
            count1 = push1["issuesCreated"]
            assert count1 >= 1
            # Retry push is idempotent (no duplicate issues!)
            push2 = tc.post(f"/api/briefs/{brief_id}/github/push-issues").json()
            assert push2["issuesCreated"] == count1

            synced_gh = tc.post(f"/api/briefs/{brief_id}/github/sync").json()
            assert synced_gh["merged"] >= 1

            # Webhook rejects bad signature and accepts valid SHA-256 HMAC
            wh_payload = json.dumps(
                {
                    "repository": {"full_name": "technova/shop"},
                    "pull_request": {"number": 88, "title": "Add unrelated crypto miner", "body": "", "merged": False},
                }
            ).encode("utf-8")
            bad_wh = tc.post(
                "/api/webhooks/github",
                content=wh_payload,
                headers={"X-Hub-Signature-256": "sha256=bad", "X-GitHub-Event": "pull_request", "X-GitHub-Delivery": "del-1"},
            )
            assert bad_wh.status_code == 403

            good_sig = "sha256=" + hmac.new(b"gh-wh-secret-123", wh_payload, hashlib.sha256).hexdigest()
            ok_wh = tc.post(
                "/api/webhooks/github",
                content=wh_payload,
                headers={"X-Hub-Signature-256": good_sig, "X-GitHub-Event": "pull_request", "X-GitHub-Delivery": "del-1"},
            )
            assert ok_wh.status_code == 200
            assert ok_wh.json()["flaggedOutOfScope"] is True

            # 11. Jira OAuth + Project link + Idempotent Epic & Story push + Webhook Scope Creep alert
            jr_auth = tc.get("/api/integrations/jira/auth-url").json()
            cb_jr = tc.get(
                f"/api/integrations/jira/callback?code=jr_code&state={jr_auth['state']}",
                follow_redirects=False,
            )
            assert cb_jr.status_code == 302
            assert "jira=connected" in cb_jr.headers["location"]
            with TestingSessionLocal() as db:
                jr_conn = db.scalars(select(JiraConnectionRecord)).first()
                assert jr_conn is not None and "jr_access_token" not in jr_conn.encrypted_access_token

            j_projs = tc.get("/api/integrations/jira/projects").json()
            assert j_projs[0]["key"] == "SHOP"
            tc.post(
                f"/api/briefs/{brief_id}/jira/project",
                json={"cloudId": "cloud-site-1", "projectId": "10001", "projectKey": "SHOP", "projectName": "E-commerce Shop"},
            )
            j_push = tc.post(f"/api/briefs/{brief_id}/jira/push-backlog").json()
            assert any(i["issueType"] == "Epic" for i in j_push["issues"])
            assert any(i["issueType"] == "Story" for i in j_push["issues"])

            # 12 & 13. Schedule Meeting + Meeting Copilot consent enforcement & transcript analysis
            g_auth = tc.get("/api/integrations/google/auth-url").json()
            tc.get(f"/api/integrations/google/callback?code=gc&state={g_auth['state']}", follow_redirects=False)
            start_iso = (datetime.now(timezone.utc) + timedelta(days=1)).replace(microsecond=0).isoformat().replace("+00:00", "Z")
            mtg = tc.post(
                f"/api/briefs/{brief_id}/meetings",
                json={"title": "E-commerce Kickoff", "startTime": start_iso, "durationMinutes": 30, "timezone": "UTC"},
            ).json()

            # Without consent -> blocked (422)
            no_consent = tc.post(
                f"/api/briefs/{brief_id}/meetings/{mtg['id']}/copilot/analyze",
                json={"consentObtained": False, "sourceType": "uploaded_transcript", "transcriptText": "[12:40] Client: We only need Android for now."},
            )
            assert no_consent.status_code == 422

            # With explicit consent -> extracts suggestion with timestamp & verbatim quote
            with_consent = tc.post(
                f"/api/briefs/{brief_id}/meetings/{mtg['id']}/copilot/analyze",
                json={
                    "consentObtained": True,
                    "sourceType": "uploaded_transcript",
                    "transcriptText": "[12:40] Client: We only need Android for now.\n[13:05] Client: Can we also add live chat later?",
                },
            )
            assert with_consent.status_code == 200
            copilot_res = with_consent.json()
            assert len(copilot_res["suggestions"]) >= 1
            sug0 = copilot_res["suggestions"][0]
            assert sug0["timestampLabel"] == "12:40"

            rev_sug = tc.post(
                f"/api/briefs/{brief_id}/meetings/{mtg['id']}/copilot/suggestions/{sug0['id']}/review",
                json={"action": "approve"},
            )
            assert rev_sug.status_code == 200
            assert rev_sug.json()["reviewStatus"] == "approved"

        # 14 & 15. Scope Creep Radar detects new out-of-scope request & versions approved change cleanly
        creep = tc.post(
            f"/api/briefs/{brief_id}/scope-creep/analyze",
            json={
                "title": "Live Support Chat Widget",
                "requestText": "Can you also add a real-time live chat widget with agent handoff?",
                "mode": "demo",
            },
        ).json()
        assert creep["classification"] == "OUT_OF_SCOPE"
        assert creep["status"] == "proposed"

        decided = tc.post(
            f"/api/briefs/{brief_id}/scope-creep/{creep['id']}/decide",
            json={"decision": "approved", "actorRole": "freelancer"},
        ).json()
        assert decided["status"] == "approved"
        assert decided["resultingVersionNumber"] == 2
        # Version 1 remains untouched & preserved!
        all_versions = tc.get(f"/api/briefs/{brief_id}/agreements").json()
        assert len(all_versions) >= 2


def test_offline_vs_live_sync_technical_conflict():
    """Verify Feature 1 rule detects offline + continuous live cloud sync contradiction cleanly."""
    from app.services.feasibility_service import FeasibilityService
    from app.schemas import RunFeasibilityRequest
    from app.models import BriefRecord

    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    Base.metadata.create_all(bind=engine)

    with SessionLocal() as db:
        from app.models import FreelancerRecord
        fl = FreelancerRecord(
            id="fl-tech-1",
            email="tech@test.io",
            password_hash="x",
            full_name="Tester",
            created_at="2026-01-01T00:00:00Z",
            updated_at="2026-01-01T00:00:00Z",
        )
        br = BriefRecord(
            id="br-offline-1",
            freelancer_id="fl-tech-1",
            name="Field App",
            client_name="FieldOps",
            created_at="2026-01-01T00:00:00Z",
            updated_at="2026-01-01T00:00:00Z",
            raw_client_request="We need a completely offline app with continuous live sync across all devices, Uber-like live location tracking, budget ₹15,000, deadline 1 week.",
            final_brief_json={"projectOverview": "", "objectives": [], "deliverables": []},
        )
        db.add(fl)
        db.add(br)
        db.commit()

        res = FeasibilityService.run_check(
            db,
            brief=br,
            freelancer_id="fl-tech-1",
            payload=RunFeasibilityRequest(mode="demo"),
        )
        cats = {c.category for c in res.conflicts}
        assert "TECHNICAL_CONFLICT" in cats
        assert "BUDGET_CONFLICT" in cats
        assert "DEADLINE_CONFLICT" in cats
        assert res.status == "infeasible"


def test_jira_direct_api_token_connection_and_backlog(app_and_session):
    """Any freelancer can connect any Jira Cloud email + API token without developer-side OAuth setup."""
    app, TestingSessionLocal = app_and_session

    class FakeResp:
        def __init__(self, status_code: int, data: dict):
            self.status_code = status_code
            self._data = data
            self.text = json.dumps(data)

        def json(self):
            return self._data

    class FakeJiraTokenClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def get(self, url, **kwargs):
            auth = (kwargs.get("headers") or {}).get("Authorization", "")
            assert auth.startswith("Basic ")
            if url.endswith("/rest/api/3/myself"):
                if "invalid" in auth or b"badtoken" in auth.encode("utf-8"):
                    return FakeResp(401, {"message": "Unauthorized"})
                return FakeResp(200, {"emailAddress": "anyuser@company.com"})
            if url.endswith("/rest/api/3/project/search"):
                return FakeResp(200, {"values": [{"id": "200", "key": "ANY", "name": "Any Project"}]})
            return FakeResp(404, {})

        def post(self, url, **kwargs):
            assert url.startswith("https://anyteam.atlassian.net/rest/api/3/issue")
            return FakeResp(201, {"id": "555", "key": "ANY-1"})

    with TestClient(app) as tc:
        _register(tc, name="Freelancer", email="free@anywhere.dev")
        brief = tc.post(
            "/api/briefs/analyze",
            json={
                "name": "Direct Token App",
                "clientName": "Client X",
                "rawClientRequest": "Users must log in with email and export PDF reports weekly.",
                "mode": "demo",
            },
        ).json()

        with patch("app.services.jira_service.httpx.Client", FakeJiraTokenClient):
            st = tc.get("/api/integrations/jira/status")
            assert st.status_code == 200
            assert st.json()["configured"] is True

            ok = tc.post(
                "/api/integrations/jira/connect-token",
                json={
                    "siteUrl": "https://anyteam.atlassian.net",
                    "accountEmail": "anyuser@company.com",
                    "apiToken": "ATATT3x_valid_token_example",
                },
            )
            assert ok.status_code == 200
            assert ok.json()["connected"] is True
            assert ok.json()["authMode"] == "api_token"
            assert ok.json()["accountEmail"] == "anyuser@company.com"

            with TestingSessionLocal() as db:
                conn = db.scalars(select(JiraConnectionRecord)).first()
                assert conn is not None
                assert "ATATT3x" not in conn.encrypted_access_token

            projs = tc.get("/api/integrations/jira/projects")
            assert projs.status_code == 200
            assert projs.json()[0]["key"] == "ANY"

            tc.post(
                f"/api/briefs/{brief['id']}/jira/project",
                json={"cloudId": "direct", "projectId": "200", "projectKey": "ANY", "projectName": "Any Project"},
            )
            pushed = tc.post(f"/api/briefs/{brief['id']}/jira/push-backlog")
            assert pushed.status_code == 200
            assert len(pushed.json()["issues"]) >= 1
