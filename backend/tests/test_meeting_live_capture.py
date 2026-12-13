"""
Live Meeting Copilot - genuinely live capture.

Phrases are transcribed while the meeting is running (in the browser) and streamed to the backend as timestamped
segments. Covers: consent before any speech is accepted, real elapsed-time timestamps, immediate rules-based
extraction with stable item IDs, idempotent retries, one live session per meeting, no re-analysis while live,
finishing into the normal review pipeline, Hindi/Marathi text preservation, validation limits, approved scope never
changing, and cross-account 404s. AI providers are disabled by the shared fixture.
"""
from sqlalchemy import select

from app.models import MeetingTranscriptRecord, TranscriptSegmentRecord
from app.rate_limit import meeting_live_limiter
from test_meeting_copilot_round3 import (  # noqa: F401 - `ws` is a pytest fixture
    _act,
    _approved_state,
    _base,
    _detail,
    _register,
    ws,
)

FIRST_BATCH = [
    {"seq": 0, "text": "We need buyers to download invoices as PDF files.", "startSeconds": 70.2, "speaker": "Client"},
    {"seq": 1, "text": "Let's go with Stripe for payments, that's final.", "startSeconds": 125.0, "speaker": "Client"},
]
SECOND_BATCH = [
    {"seq": 2, "text": "Can we also add a live chat widget?", "startSeconds": 195.5, "speaker": "Client"},
    {"seq": 3, "text": "I'll send the revised estimate by Friday.", "startSeconds": 330.0, "speaker": "Dev"},
]


def _start(w, consent=True, ack=True, language="en"):
    return w["tc"].post(
        f"{_base(w)}/live",
        json={"consentObtained": consent, "confidentialityAcknowledged": ack, "language": language},
    )


def _append(w, tid, segments):
    return w["tc"].post(f"{_base(w)}/live/{tid}/segments", json={"segments": segments})


def _finish(w, tid, mode="auto"):
    return w["tc"].post(f"{_base(w)}/live/{tid}/finish", json={"mode": mode})


def _live(w):
    meeting_live_limiter.reset()
    res = _start(w)
    assert res.status_code == 201, res.text
    body = res.json()
    assert body["processingStatus"] == "live" and body["sourceType"] == "live_capture"
    assert body["transcriptionProvider"] == "browser_speech" and body["segments"] == [] and body["items"] == []
    return body["id"]


def test_live_session_requires_consent_and_confidentiality(ws):
    assert _start(ws, consent=False).json()["error"] == "meeting_consent_required"
    assert _start(ws, ack=False).json()["error"] == "meeting_confidentiality_ack_required"
    with ws["Session"]() as db:
        assert db.scalars(select(MeetingTranscriptRecord)).all() == []


def test_segments_stream_in_with_real_timestamps_and_items_appear_immediately(ws):
    tid = _live(ws)
    first = _append(ws, tid, FIRST_BATCH)
    assert first.status_code == 200, first.text
    d1 = first.json()
    assert d1["processingStatus"] == "live"
    assert [s["timestampLabel"] for s in d1["segments"]] == ["01:10", "02:05"]
    assert [s["startSeconds"] for s in d1["segments"]] == [70.2, 125.0]
    assert all(s["hasTimestamp"] for s in d1["segments"]) and d1["segments"][0]["speaker"] == "Client"
    assert d1["items"], "rules-based extraction must run while the meeting is live"
    seg_ids = {s["id"] for s in d1["segments"]}
    for item in d1["items"]:
        assert item["segmentId"] in seg_ids and item["transcriptQuote"]
        assert item["timestampLabel"] in {"01:10", "02:05"}
    assert "[01:10] Client: We need buyers" in d1["rawTranscript"]

    ids_before = {i["id"] for i in d1["items"]}
    d2 = _append(ws, tid, SECOND_BATCH).json()
    assert len(d2["segments"]) == 4
    # Items a reviewer may already be looking at keep their IDs while new phrases arrive.
    assert ids_before <= {i["id"] for i in d2["items"]}
    assert any("live chat" in i["transcriptQuote"].lower() for i in d2["items"])


def test_appends_are_idempotent_per_sequence_number(ws):
    tid = _live(ws)
    _append(ws, tid, FIRST_BATCH)
    again = _append(ws, tid, FIRST_BATCH).json()
    assert len(again["segments"]) == 2
    with ws["Session"]() as db:
        assert len(db.scalars(select(TranscriptSegmentRecord).where(TranscriptSegmentRecord.transcript_id == tid)).all()) == 2


def test_review_works_during_live_session(ws):
    tid = _live(ws)
    d = _append(ws, tid, FIRST_BATCH).json()
    item = d["items"][0]
    res = _act(ws, item["id"], "mark_reviewed")
    assert res.status_code == 200, res.text
    d2 = _append(ws, tid, SECOND_BATCH).json()
    kept = next(i for i in d2["items"] if i["id"] == item["id"])
    assert kept["reviewStatus"] == "reviewed"


def test_one_live_session_per_meeting_and_no_reanalysis_while_live(ws):
    tid = _live(ws)
    dup = _start(ws)
    assert dup.status_code == 409 and dup.json()["error"] == "meeting_live_session_active"
    _append(ws, tid, FIRST_BATCH)
    re = ws["tc"].post(f"{_base(ws)}/transcripts/{tid}/analyze", json={"mode": "auto"})
    assert re.status_code == 409 and re.json()["error"] == "meeting_live_session_active"


def test_finish_runs_full_analysis_and_closes_the_session(ws):
    tid = _live(ws)
    _append(ws, tid, FIRST_BATCH)
    _append(ws, tid, SECOND_BATCH)
    done = _finish(ws, tid)
    assert done.status_code == 202, done.text
    d = _detail(ws, tid)
    assert d["processingStatus"] == "ready_for_review"
    assert d["hasTimestamps"] is True and d["counts"]["scopeChange"] + d["counts"]["newRequirement"] >= 1
    late = _append(ws, tid, [{"seq": 9, "text": "One more thing.", "startSeconds": 400}])
    assert late.status_code == 409 and late.json()["error"] == "meeting_live_session_closed"
    assert _finish(ws, tid).status_code == 409
    # A new live session can start once the previous one is finished.
    assert _start(ws).status_code == 201


def test_empty_live_session_fails_honestly_and_cannot_be_retried(ws):
    tid = _live(ws)
    res = _finish(ws, tid)
    assert res.status_code == 202
    body = res.json()
    assert body["processingStatus"] == "failed" and body["errorCode"] == "live_session_empty"
    assert body["canRetry"] is False


def test_hindi_and_marathi_live_text_is_preserved(ws):
    meeting_live_limiter.reset()
    for lang, text in (("hi", "हमें इनवॉइस PDF डाउनलोड करने की सुविधा चाहिए।"), ("mr", "आम्हाला इनव्हॉइस PDF डाउनलोड करायचे आहे.")):
        res = _start(ws, language=lang)
        assert res.status_code == 201, res.text
        tid = res.json()["id"]
        d = _append(ws, tid, [{"seq": 0, "text": text, "startSeconds": 12}]).json()
        assert d["language"] == lang and d["segments"][0]["text"] == text and d["segments"][0]["timestampLabel"] == "00:12"
        assert _finish(ws, tid).status_code == 202


def test_live_input_validation(ws):
    tid = _live(ws)
    assert _append(ws, tid, []).status_code == 422
    assert _append(ws, tid, [{"seq": 0, "text": "x", "startSeconds": -1}]).status_code == 422
    assert _append(ws, tid, [{"seq": 0, "text": "y" * 2001, "startSeconds": 1}]).status_code == 422
    too_many = [{"seq": i, "text": f"phrase {i}", "startSeconds": i} for i in range(51)]
    assert _append(ws, tid, too_many).status_code == 422
    # Whitespace-only text is ignored rather than stored.
    assert _append(ws, tid, [{"seq": 0, "text": "   ", "startSeconds": 1}]).json()["segments"] == []


def test_live_capture_never_changes_approved_scope(ws):
    before = _approved_state(ws["Session"], ws["bid"])
    tid = _live(ws)
    d = _append(ws, tid, FIRST_BATCH + SECOND_BATCH).json()
    for item in d["items"]:
        _act(ws, item["id"], "accept")
    _finish(ws, tid)
    assert _approved_state(ws["Session"], ws["bid"]) == before


def test_other_freelancer_gets_404_on_live_endpoints(ws):
    tid = _live(ws)
    _append(ws, tid, FIRST_BATCH)
    ws["tc"].cookies.clear()
    _register(ws["tc"], "intruder-live@briefready.test", "Ivan Intruder")
    try:
        assert _start(ws).status_code == 404
        assert _append(ws, tid, SECOND_BATCH).status_code == 404
        assert _finish(ws, tid).status_code == 404
    finally:
        ws["tc"].cookies.clear()
    with ws["Session"]() as db:
        tr = db.get(MeetingTranscriptRecord, tid)
        assert tr.processing_status == "live" and len(tr.segments) == 2


def _approve_via_portal(w, cr_id):
    tc, bid = w["tc"], w["bid"]
    assert tc.post(f"/api/briefs/{bid}/scope-creep/{cr_id}/action", json={"action": "review"}).status_code == 200
    edited = tc.put(f"/api/briefs/{bid}/scope-creep/{cr_id}/proposal", json={
        "expectedRevision": tc.get(f"/api/briefs/{bid}/scope-creep/{cr_id}").json()["revision"],
        "lowHours": 10, "highHours": 16,
    })
    assert edited.status_code == 200, edited.text
    sent = tc.post(f"/api/briefs/{bid}/scope-creep/{cr_id}/action", json={"action": "send_to_client"})
    assert sent.status_code == 200, sent.text
    inv = tc.post(f"/api/briefs/{bid}/invitations", json={"expiresInDays": 7, "mode": "demo"}).json()
    decision = tc.post(f"/api/client-portal/{inv['invitationToken']}/change-requests/{cr_id}/decision",
                       json={"accessCode": inv["accessCode"], "decision": "accept", "note": "Approved."})
    assert decision.status_code == 200, decision.text
    assert decision.json()["workflowState"] == "APPROVED"


def test_live_item_flows_to_scope_and_approval_links_the_new_requirement(ws):
    from app.models import ChangeRequestRecord, EvidenceRecord, MeetingItemEventRecord, MeetingSuggestionRecord, RequirementRecord

    tid = _live(ws)
    d = _append(ws, tid, SECOND_BATCH).json()
    chat = next(i for i in d["items"] if "live chat" in i["transcriptQuote"].lower()
                and i["category"] in {"new_requirement", "scope_change"})
    assert _act(ws, chat["id"], "accept").status_code == 200
    cr_id = _act(ws, chat["id"], "send_to_scope").json()["item"]["changeRequestId"]
    assert ws["tc"].get(f"/api/briefs/{ws['bid']}/scope-creep/{cr_id}").json()["classification"] == "OUT_OF_SCOPE"
    _approve_via_portal(ws, cr_id)
    with ws["Session"]() as db:
        cr = db.get(ChangeRequestRecord, cr_id)
        req = db.scalars(select(RequirementRecord).where(
            RequirementRecord.brief_id == ws["bid"],
            RequirementRecord.requirement_code == "BR-004")).one()
        assert cr.status == "approved" and req.category == "confirmed"
        item = db.get(MeetingSuggestionRecord, chat["id"])
        assert item.linked_requirement_id == req.id and item.linked_requirement_code == "BR-004"
        assert db.get(EvidenceRecord, item.evidence_id).requirement_id == req.id
        events = db.scalars(select(MeetingItemEventRecord).where(MeetingItemEventRecord.suggestion_id == chat["id"])).all()
        assert any(e.action == "linked_by_scope_approval" for e in events)


def test_scope_approval_keeps_a_link_the_reviewer_chose(ws):
    from app.models import MeetingSuggestionRecord

    tid = _live(ws)
    d = _append(ws, tid, SECOND_BATCH).json()
    chat = next(i for i in d["items"] if "live chat" in i["transcriptQuote"].lower()
                and i["category"] in {"new_requirement", "scope_change"})
    assert _act(ws, chat["id"], "link_requirement", requirementId="req-m2").status_code == 200
    cr_id = _act(ws, chat["id"], "send_to_scope").json()["item"]["changeRequestId"]
    _approve_via_portal(ws, cr_id)
    with ws["Session"]() as db:
        assert db.get(MeetingSuggestionRecord, chat["id"]).linked_requirement_id == "req-m2"
