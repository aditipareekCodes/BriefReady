"""
Regression tests for bugs found during the BloomCart end-to-end QA pass (see qa/BUG_REPORT.md).
All AI paths run in deterministic demo mode; no external services are called.
"""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database import Base, get_db
from app.main import create_app
from app.rate_limit import (
    ai_analysis_limiter,
    auth_limiter,
    meeting_mutation_limiter,
    portal_auth_limiter,
    portal_read_limiter,
    portal_submit_limiter,
)

BLOOMCART_REQUEST = (
    "Hi, I run a flower and gift business called BloomCart. I want a modern website where customers can browse "
    "flowers and gifts, place orders, make online payments and track their deliveries. The website should look "
    "premium, attractive and professional. It should work perfectly on mobile and desktop. I also want an admin "
    "dashboard where I can manage products and orders. I need fast delivery functionality, good security, customer "
    "notifications and something similar to popular shopping websites. My budget is around ₹25,000 and I want the "
    "complete website ready within 15 days. Please make sure everything works smoothly."
)


@pytest.fixture()
def tc(tmp_path):
    for limiter in (auth_limiter, portal_read_limiter, portal_auth_limiter, portal_submit_limiter, ai_analysis_limiter, meeting_mutation_limiter):
        limiter.reset()
    engine = create_engine(f"sqlite:///{tmp_path / 'qa_regressions.db'}", connect_args={"check_same_thread": False})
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
    with TestClient(app) as client:
        reg = client.post(
            "/api/auth/register",
            json={"fullName": "Arjun Mehta", "email": "arjun.qa@bloomcart.test", "password": "StrongPassword123!", "confirmPassword": "StrongPassword123!"},
        )
        client.headers.update({"X-CSRF-Token": reg.json()["csrfToken"]})
        yield client


def _create_bloomcart(tc):
    res = tc.post(
        "/api/briefs/analyze",
        json={"name": "BloomCart", "clientName": "Priya Sharma", "rawClientRequest": BLOOMCART_REQUEST, "mode": "demo"},
    )
    assert res.status_code == 201, res.text
    return res.json()


def test_user_project_analysed_without_gemini_is_not_a_sample(tc):
    brief = _create_bloomcart(tc)
    assert brief["analysisMode"] == "demo"
    assert brief["isDemo"] is False


def test_loading_sample_projects_never_deletes_user_projects(tc):
    brief = _create_bloomcart(tc)
    res = tc.post("/api/demo/reset")
    assert res.status_code == 200
    ids = [b["id"] for b in res.json()]
    assert brief["id"] in ids
    assert tc.get(f"/api/briefs/{brief['id']}").status_code == 200
    # Seeded samples are (re)created and a second reset replaces them without duplicates
    samples = [b for b in res.json() if b["isDemo"]]
    assert samples
    res2 = tc.post("/api/demo/reset")
    assert sorted(b["id"] for b in res2.json()) == sorted(ids)


def _invitation(tc, brief_id):
    inv = tc.post(f"/api/briefs/{brief_id}/invitations", json={"expiresInDays": 7, "mode": "demo"}).json()
    payload = tc.post(f"/api/client-portal/{inv['invitationToken']}/verify", json={"accessCode": inv["accessCode"]}).json()
    return inv["invitationToken"], inv["accessCode"], payload


BUDGET = {"approximateBudget": "₹25,000", "budgetFlexibility": "strict", "preferredTimeline": "15 days", "willingToPhase": "yes", "essentialOverOptional": "yes"}


def test_empty_submission_is_rejected_and_invitation_stays_usable_but_partial_is_allowed(tc):
    brief = _create_bloomcart(tc)
    token, code, payload = _invitation(tc, brief["id"])
    questions = payload["questions"]
    assert len(questions) > 1

    # Zero answers would burn the one-time invitation and give the freelancer nothing -> rejected
    for responses in ([], [{"questionId": questions[0]["id"], "selectedOptions": [], "textAnswer": "   "}]):
        empty = tc.post(f"/api/client-portal/{token}/submit", json={"accessCode": code, "responses": responses, "featurePriorities": [], "budgetPreference": BUDGET})
        assert empty.status_code == 422, empty.text
        assert empty.json()["error"] == "empty_submission"

    # The invitation was not consumed: the client can still open it
    assert tc.post(f"/api/client-portal/{token}/verify", json={"accessCode": code}).status_code == 200

    # Skipping some questions is an intended workflow ("Skip for now"; Clarity Loop asks follow-ups)
    partial = [{"questionId": questions[0]["id"], "textAnswer": "Fresh flower bouquets, customized gift boxes, chocolates and greeting cards."}]
    ok = tc.post(f"/api/client-portal/{token}/submit", json={"accessCode": code, "responses": partial, "featurePriorities": [], "budgetPreference": BUDGET})
    assert ok.status_code == 200, ok.text
    assert ok.json()["submitted"] is True


def test_vague_decoder_detects_bloomcart_vague_phrases(tc):
    brief = _create_bloomcart(tc)
    res = tc.post(f"/api/briefs/{brief['id']}/vague-terms/scan", json={"mode": "demo"})
    assert res.status_code == 200, res.text
    phrases = " | ".join(t["vagueTerm"].lower() for t in res.json())
    for expected in ("modern", "premium", "fast", "security", "perfectly", "smoothly", "similar to popular"):
        assert expected in phrases, (expected, phrases)
    for term in res.json():
        assert len(term["options"]) == 3
        assert term["whyAmbiguous"] and term["clarificationQuestion"]


def test_invalid_meeting_start_time_is_a_validation_error(tc):
    brief = _create_bloomcart(tc)
    res = tc.post(f"/api/briefs/{brief['id']}/meetings", json={"title": "BloomCart kickoff", "startTime": "not-a-date-value", "durationMinutes": 30})
    assert res.status_code == 422


def test_retail_store_blueprint_is_not_the_wholesale_coffee_template(tc):
    brief = _create_bloomcart(tc)
    res = tc.post(f"/api/briefs/{brief['id']}/blueprint/generate", json={"mode": "demo", "strategy": "incremental"})
    assert res.status_code in (200, 201), res.text
    bp = res.json()
    blob = str(bp).lower()
    for unrelated in ("espresso", "net-30", "wholesale", "roast", "contract catalog"):
        assert unrelated not in blob, unrelated
    titles = [s["title"] for s in bp["screens"]]
    assert "Product Catalog" in titles and "Cart, Checkout & Payment" in titles
    checkout = next(s for s in bp["screens"] if s["title"] == "Cart, Checkout & Payment")
    options = [o for el in checkout["elements"] for o in el.get("options", [])]
    assert "Card / online payment" in options  # grounded in "make online payments"


def test_wholesale_blueprint_keeps_the_wholesale_template(tc):
    res = tc.post(
        "/api/briefs/analyze",
        json={"name": "Cafe Wholesale", "clientName": "Veloce", "mode": "demo",
              "rawClientRequest": "Wholesale ordering portal for cafes with a catalog, cart, Net-30 invoices and Stripe payments."},
    )
    assert res.status_code == 201, res.text
    bp = tc.post(f"/api/briefs/{res.json()['id']}/blueprint/generate", json={"mode": "demo", "strategy": "incremental"}).json()
    assert bp["productTypeLabel"] == "Commerce & Wholesale Ordering Platform"
    assert any(s["title"] == "Wholesale Portal Overview" for s in bp["screens"])


def test_feasibility_treats_works_on_mobile_as_responsive_web_and_reads_client_followups(tc):
    brief = _create_bloomcart(tc)
    body = {"hourlyRate": 600, "currencyCode": "INR", "budgetOverride": 25000, "deadlineDaysOverride": 15, "mode": "demo"}
    first = tc.post(f"/api/briefs/{brief['id']}/feasibility", json=body)
    assert first.status_code == 200, first.text
    # "It should work perfectly on mobile and desktop" is a responsive website, not native apps
    assert first.json()["platforms"] == ["Web"]

    added = tc.post(
        f"/api/briefs/{brief['id']}/requirements",
        json={"title": "Native Android app and live GPS delivery tracking", "explanation": "Client follow-up: a separate Android application with live GPS tracking.",
              "category": "confirmed", "sourceEvidence": "I want advanced live GPS delivery tracking and a mobile application",
              "impactLevel": "high", "scopeBucket": "must_have", "origin": "client_stated"},
    )
    assert added.status_code == 200, added.text
    second = tc.post(f"/api/briefs/{brief['id']}/feasibility", json=body).json()
    assert "Android" in second["platforms"]
    # More than the flat 9 h per added requirement: the GPS module and the native platforms are estimated too
    assert second["estimatedMinHours"] - first.json()["estimatedMinHours"] > 20


def _submit_budget(tc, budget_range, deadline, budget_answer):
    res = tc.post(
        "/api/briefs/analyze",
        json={"name": "BloomCart", "clientName": "Priya Sharma", "rawClientRequest": BLOOMCART_REQUEST, "mode": "demo",
              "budgetRange": budget_range, "targetDeadline": deadline},
    )
    assert res.status_code == 201, res.text
    brief = res.json()
    token, code, payload = _invitation(tc, brief["id"])
    answer = [{"questionId": payload["questions"][0]["id"], "textAnswer": "Fresh flower bouquets and gift boxes."}]
    ok = tc.post(f"/api/client-portal/{token}/submit", json={"accessCode": code, "responses": answer, "featurePriorities": [], "budgetPreference": budget_answer})
    assert ok.status_code == 200, ok.text
    return tc.get(f"/api/briefs/{brief['id']}").json()


def test_undecided_client_budget_answer_keeps_the_stated_budget_and_deadline(tc):
    undecided = {"approximateBudget": "Not sure yet", "budgetFlexibility": "not_sure", "preferredTimeline": "Flexible / Not sure yet",
                 "willingToPhase": "open_to_it", "essentialOverOptional": "yes"}
    brief = _submit_budget(tc, "₹25,000", "15 days", undecided)
    assert brief["budgetRange"] == "₹25,000"
    assert brief["targetDeadline"] == "15 days"


def test_explicit_client_budget_answer_still_updates_the_brief(tc):
    chosen = {"approximateBudget": "Under $10,000", "budgetFlexibility": "strict", "preferredTimeline": "2-4 weeks (Urgent MVP)",
              "willingToPhase": "yes", "essentialOverOptional": "yes"}
    brief = _submit_budget(tc, "₹25,000", "15 days", chosen)
    assert brief["budgetRange"] == "Under $10,000"
    assert brief["targetDeadline"] == "2-4 weeks (Urgent MVP)"


def test_sqlite_reader_waits_for_a_long_writer_instead_of_failing(tmp_path, monkeypatch):
    """A project analysis can hold the SQLite write lock for several seconds; a concurrent request used to
    fail with 'database is locked' (HTTP 500) after the 5 s default busy timeout."""
    import threading
    import time
    from types import SimpleNamespace

    from sqlalchemy import text

    import app.database as database

    monkeypatch.setattr(database, "get_settings", lambda: SimpleNamespace(database_url=f"sqlite:///{tmp_path / 'lock.db'}"))
    engine = database._build_engine()
    with engine.begin() as conn:
        conn.execute(text("CREATE TABLE t (x INTEGER)"))

    locked = threading.Event()

    def long_writer():
        with engine.connect() as conn:
            conn.exec_driver_sql("BEGIN EXCLUSIVE")
            conn.exec_driver_sql("INSERT INTO t VALUES (1)")
            locked.set()
            time.sleep(9)  # beyond the default busy timeout (5 s nominal, ~6.7 s observed on Windows)
            conn.exec_driver_sql("COMMIT")

    writer = threading.Thread(target=long_writer)
    writer.start()
    assert locked.wait(5)
    with engine.connect() as conn:
        assert conn.execute(text("SELECT COUNT(*) FROM t")).scalar() == 1
    writer.join()
    engine.dispose()


def test_lock_scope_baseline_needs_freelancer_then_client_approval_and_unblocks_the_radar(tc):
    brief = _create_bloomcart(tc)
    token, code, payload = _invitation(tc, brief["id"])
    answer = [{"questionId": payload["questions"][0]["id"], "textAnswer": "Fresh flower bouquets and gift boxes."}]
    assert tc.post(f"/api/client-portal/{token}/submit", json={"accessCode": code, "responses": answer, "featurePriorities": [], "budgetPreference": BUDGET}).status_code == 200

    # Nothing proposed yet: the client cannot approve, and nothing is created on her behalf
    none = tc.post(f"/api/client-portal/{token}/agreement/approve", json={"accessCode": code})
    assert none.status_code == 409 and none.json()["error"] == "no_scope_baseline"
    assert tc.post(f"/api/client-portal/{token}/scope-baseline", json={"accessCode": code}).json() == {"baseline": None}

    # Freelancer proposes the baseline; the client still cannot approve before the freelancer does
    ver = tc.post(f"/api/briefs/{brief['id']}/agreements/versions", json={"changeSummary": "Lock scope baseline"}).json()
    early = tc.post(f"/api/client-portal/{token}/agreement/approve", json={"accessCode": code, "versionId": ver["id"]})
    assert early.status_code == 409 and early.json()["error"] == "scope_baseline_not_ready"
    assert tc.post(f"/api/briefs/{brief['id']}/agreements/approve", json={"versionId": ver["id"]}).json()["status"] == "pending_signatures"

    # The client sees what she approves (even though her questionnaire invitation was already used)
    seen = tc.post(f"/api/client-portal/{token}/scope-baseline", json={"accessCode": code}).json()["baseline"]
    assert seen["versionId"] == ver["id"] and seen["freelancerApprovedAt"] and not seen["clientApprovedAt"]
    assert tc.post(f"/api/client-portal/{token}/scope-baseline", json={"accessCode": "WRONG1"}).status_code in (401, 403)
    approved = tc.post(f"/api/client-portal/{token}/agreement/approve", json={"accessCode": code, "versionId": ver["id"]})
    assert approved.status_code == 200 and approved.json()["status"] == "approved"

    # The Scope Creep Radar now has a baseline: the native-app request is no longer "no approved scope"
    res = tc.post(f"/api/briefs/{brief['id']}/scope-creep/analyze", json={"title": "Native apps", "requestText": "Please develop a native Android and iOS application too.",
                                                                           "hourlyRate": 600, "currencyCode": "INR", "mode": "demo", "source": "client_message", "submittedByName": "Priya Sharma"})
    assert res.status_code in (200, 201), res.text
    assert "No approved scope version exists yet" not in res.text
    summary = tc.get(f"/api/briefs/{brief['id']}/scope-creep/summary").json()
    assert summary["reference"]["basis"] == "approved_agreement"
