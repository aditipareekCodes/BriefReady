"""
Production-readiness audit regressions for the Live Meeting Copilot (live capture, uploads, review workflow).
AI providers are disabled by the shared ``ws`` fixture; nothing here calls Google, Gemini or OpenAI.
"""
from app.rate_limit import meeting_live_limiter
from test_meeting_copilot_round3 import (  # noqa: F401 - `ws` is a pytest fixture
    _act,
    _base,
    _by_quote,
    _detail,
    _ingest,
    ws,
)


def _start_live(w):
    meeting_live_limiter.reset()
    res = w["tc"].post(
        f"{_base(w)}/live",
        json={"consentObtained": True, "confidentialityAcknowledged": True, "language": "en"},
    )
    assert res.status_code == 201, res.text
    return res.json()["id"]


def test_empty_live_session_retry_is_rejected_instead_of_reporting_an_empty_review(ws):
    tid = _start_live(ws)
    fin = ws["tc"].post(f"{_base(ws)}/live/{tid}/finish", json={"mode": "auto"}).json()
    assert fin["processingStatus"] == "failed" and fin["canRetry"] is False
    res = ws["tc"].post(f"{_base(ws)}/transcripts/{tid}/retry", data={"mode": "auto"})
    assert res.status_code == 409, res.text
    assert res.json()["error"] == "meeting_nothing_to_analyze"
    status = ws["tc"].get(f"{_base(ws)}/transcripts/{tid}/status").json()
    # Still honestly failed: no "ready for review" transcript with zero segments is fabricated.
    assert status["processingStatus"] == "failed" and status["errorCode"] == "live_session_empty"
    assert status["attemptCount"] == fin["attemptCount"]


def test_stale_version_and_rejected_item_guards(ws):
    d = _ingest(ws)
    item = _by_quote(d, "new_requirement", "pdf")
    ok = _act(ws, item["id"], "mark_reviewed", expectedVersion=item["version"])
    assert ok.status_code == 200, ok.text
    stale = _act(ws, item["id"], "accept", expectedVersion=item["version"])
    assert stale.status_code == 409 and stale.json()["error"] == "meeting_item_version_conflict"
    rej = _act(ws, item["id"], "reject", expectedVersion=ok.json()["item"]["version"])
    assert rej.status_code == 200
    blocked = _act(ws, item["id"], "send_to_scope")
    assert blocked.status_code == 409 and blocked.json()["error"] == "meeting_item_rejected"
    assert _detail(ws, d["id"])["items"]
