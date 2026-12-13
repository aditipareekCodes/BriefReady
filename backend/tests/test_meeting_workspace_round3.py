"""
Live Meeting Copilot workspace (round 3): risks, dependencies, deadlines, conflict labelling, clarification requests,
linking to confirmed requirements, truthful pause gaps in live timestamps, resuming an open live session after a
reload, and ownership. AI providers are disabled by the shared fixture, so everything here is rule-based.
"""
from sqlalchemy import select

from app.models import (
    EvidenceRecord,
    MeetingItemEventRecord,
    QuestionRecord,
    RequirementRecord,
    TranscriptSegmentRecord,
)
from app.rate_limit import meeting_live_limiter
from app.services.meeting_copilot_service import _ReqRef, _Seg, extract_items
from test_meeting_copilot_round3 import (  # noqa: F401 - `ws` is a pytest fixture
    NOW,
    _act,
    _approved_state,
    _base,
    _detail,
    _ingest,
    _register,
    ws,
)


def _segs(lines: list[str]) -> list[_Seg]:
    return [
        _Seg(id=f"s{i}", position=i, text=t, speaker=None, has_timestamp=False, timestamp_label="")
        for i, t in enumerate(lines)
    ]


def _types(items, seg_id):
    return {it.suggestion_type for it in items if it.segment.id == seg_id}


# ─────────────────────────────── extraction rules ───────────────────────────────


def test_risks_extracted_in_english_hindi_marathi_and_negations_ignored():
    items = extract_items(
        _segs([
            "The main risk is that the payment API might not scale.",
            "There is no risk here.",
            "इस डेडलाइन में देरी का जोखिम है।",
            "कोई जोखिम नहीं है।",
            "सर्व्हर बदलल्यास डेटा गमावण्याचा धोका आहे.",
            "काही धोका नाही.",
            "Don't worry about hosting.",
            "Are there any risks with the payment gateway?",
            "As far as payments are concerned, we use Stripe.",
        ]),
        [],
    )
    assert "risk" in _types(items, "s0")
    assert "risk" not in _types(items, "s1")
    assert "risk" in _types(items, "s2")
    assert "risk" not in _types(items, "s3")
    assert "risk" in _types(items, "s4")
    assert "risk" not in _types(items, "s5")
    assert "risk" not in _types(items, "s6")
    assert "risk" not in _types(items, "s7")  # a question stays an open question
    assert "risk" not in _types(items, "s8")
    for it in items:
        assert it.quote in it.segment.text  # verbatim, linked to the segment it came from
        if it.suggestion_type == "risk":
            assert it.reason.startswith("risk wording")


def test_dependencies_extracted_in_english_hindi_marathi():
    items = extract_items(
        _segs([
            "Integration depends on the client sharing API keys.",
            "We are blocked until they send the logo files.",
            "डिज़ाइन का काम क्लाइंट की मंजूरी पर निर्भर है।",
            "पेमेंटचे काम बँकेच्या मंजुरीवर अवलंबून आहे.",
            "We need a CSV export for orders.",
        ]),
        [],
    )
    for seg_id in ("s0", "s1", "s2", "s3"):
        assert "dependency" in _types(items, seg_id), seg_id
    # "depends on the client's approval" is not an agreed decision
    assert "decision" not in _types(items, "s2")
    assert "dependency" not in _types(items, "s4") and "new_requirement" in _types(items, "s4")


def test_explicit_deadlines_are_quoted_never_computed():
    items = extract_items(
        _segs([
            "The launch date is March 15.",
            "We need the dashboard live by March 3.",
            "लॉगिन पेज 20 मार्च तक तैयार होना चाहिए।",
            "लॉगिन पेज २० मार्चपर्यंत तयार असले पाहिजे.",
            "I'll send the revised estimate by Friday.",
            "We need a reorder button.",
        ]),
        [],
    )
    due = {it.segment.id: it.due for it in items}
    assert due["s0"] == "March 15"
    assert due["s1"] == "by March 3"
    assert due["s2"] == "20 मार्च तक"
    assert due["s3"] == "२० मार्चपर्यंत"
    assert due["s4"] == "by Friday"
    assert due["s5"] is None
    for it in items:
        if it.due:
            assert it.due in it.segment.text


def test_existing_five_category_transcript_produces_no_spurious_risks():
    from test_meeting_copilot_round3 import TRANSCRIPT

    lines = [ln.split(": ", 1)[1] for ln in TRANSCRIPT.strip().splitlines()]
    items = extract_items(_segs(lines), [_ReqRef("r1", "BR-001", "Invoice PDF export")])
    assert not [it for it in items if it.suggestion_type in {"risk", "dependency"}]


# ─────────────────────────────── API: categories, conflicts, review ───────────────────────────────

RISK_TRANSCRIPT = """[00:00:20] Client: The main risk is that the payment API might not scale.
[00:01:05] Dev: Integration depends on the client sharing API keys.
[00:01:40] Client: Our budget is 5 lakh.
[00:02:30] Client: Actually the budget is 7 lakh.
[00:03:10] Client: The launch date is March 15.
[00:03:50] Client: The payment gateway region is TBD.
"""


def test_risk_dependency_conflict_and_deadline_items_via_api(ws):
    d = _ingest(ws, RISK_TRANSCRIPT, filename="risks.txt")
    assert d["processingStatus"] == "ready_for_review"
    assert d["counts"]["risk"] >= 1 and d["counts"]["dependency"] >= 1
    segs = {s["id"]: s for s in d["segments"]}
    risk = next(i for i in d["items"] if i["category"] == "risk")
    dep = next(i for i in d["items"] if i["category"] == "dependency")
    for item in (risk, dep):
        seg = segs[item["segmentId"]]
        assert item["transcriptQuote"] in seg["text"] and item["timestampLabel"] == seg["timestampLabel"]
    assert risk["timestampLabel"] == "00:00:20" and dep["speaker"] == "Dev"

    conflict = next(i for i in d["items"] if i["isConflict"])
    assert conflict["category"] == "open_question" and "5 lakh" in conflict["detail"] and "7 lakh" in conflict["detail"]
    assert not [i for i in d["items"] if i["isConflict"] and i["category"] != "open_question"]
    plain_question = next(i for i in d["items"] if i["category"] == "open_question" and "TBD" in i["transcriptQuote"])
    assert plain_question["isConflict"] is False

    launch = next(i for i in d["items"] if "launch date" in i["transcriptQuote"])
    assert launch["dueDateText"] == "March 15"

    # Risks / dependencies can be accepted as proposed evidence but never sent to Scope Creep Radar.
    accepted = _act(ws, risk["id"], "accept").json()["item"]
    with ws["Session"]() as db:
        ev = db.get(EvidenceRecord, accepted["evidenceId"])
        assert ev.evidence_source == "meeting" and ev.verification_status == "partial" and "risk" in ev.note
    assert _act(ws, dep["id"], "send_to_scope").json()["error"] == "meeting_item_not_eligible"
    assert _act(ws, dep["id"], "create_proposed_requirement").status_code == 422


def test_request_clarification_records_question_text_and_history(ws):
    before = _approved_state(ws["Session"], ws["bid"])
    d = _ingest(ws, RISK_TRANSCRIPT, filename="risks.txt")
    dep = next(i for i in d["items"] if i["category"] == "dependency")
    question = "When will you share the payment API keys?"
    res = _act(ws, dep["id"], "request_clarification", editedText=question, note="Needed before sprint 2")
    assert res.status_code == 200, res.text
    item = res.json()["item"]
    assert item["reviewStatus"] == "needs_clarification"
    assert item["clarificationQuestion"] == question and item["clarificationQuestionId"]
    assert item["reviewNote"] == "Needed before sprint 2"
    events = res.json()["events"]
    assert events[-1]["action"] == "request_clarification"
    assert events[-1]["after"]["questionText"] == question and events[-1]["toStatus"] == "needs_clarification"

    # Asking again keeps the one drafted question (no duplicates), and the detail view shows it.
    again = _act(ws, dep["id"], "request_clarification", editedText="Something else?").json()["item"]
    assert again["clarificationQuestionId"] == item["clarificationQuestionId"]
    assert again["clarificationQuestion"] == question
    shown = next(i for i in _detail(ws, d["id"])["items"] if i["id"] == dep["id"])
    assert shown["reviewStatus"] == "needs_clarification" and shown["clarificationQuestion"] == question
    with ws["Session"]() as db:
        qs = db.scalars(select(QuestionRecord).where(QuestionRecord.id == item["clarificationQuestionId"])).all()
        assert len(qs) == 1 and qs[0].question == question and qs[0].status == "pending"
        assert "Kickoff recording" in qs[0].why_it_matters
        events = db.scalars(select(MeetingItemEventRecord).where(MeetingItemEventRecord.suggestion_id == dep["id"])).all()
        assert [e.action for e in events] == ["request_clarification", "request_clarification"]
    assert _approved_state(ws["Session"], ws["bid"]) == before


def test_link_requirement_only_to_confirmed_requirements_of_this_brief(ws):
    with ws["Session"]() as db:
        db.add(RequirementRecord(
            id="req-unclear", brief_id=ws["bid"], position=9, requirement_code="BR-010", title="Loyalty points",
            explanation="Not agreed yet.", category="unclear", source_evidence="", evidence_source="client_questionnaire",
            verification_status="partial", impact_level="low", scope_bucket="nice_to_have", dependencies_json=[],
            origin="user_edited", created_at=NOW, updated_at=NOW, confirmation_history_json=[],
        ))
        db.commit()
    d = _ingest(ws, RISK_TRANSCRIPT, filename="risks.txt")
    risk = next(i for i in d["items"] if i["category"] == "risk")
    bad = _act(ws, risk["id"], "link_requirement", requirementId="req-unclear")
    assert bad.status_code == 422 and bad.json()["error"] == "meeting_link_requirement_not_confirmed"
    assert _act(ws, risk["id"], "link_requirement", requirementId="nope").status_code == 404
    ok = _act(ws, risk["id"], "link_requirement", requirementId="req-m1")
    assert ok.status_code == 200, ok.text
    item = ok.json()["item"]
    assert item["linkedRequirementId"] == "req-m1" and item["linkedRequirementCode"] == "BR-002"
    assert ok.json()["events"][-1]["action"] == "link_requirement"
    with ws["Session"]() as db:
        req = db.get(RequirementRecord, "req-m1")
        assert req.title == "Stripe checkout" and req.category == "confirmed"  # the requirement itself is untouched


# ─────────────────────────────── live capture: pauses, resume, ordering ───────────────────────────────


def _start(w):
    meeting_live_limiter.reset()
    res = w["tc"].post(f"{_base(w)}/live", json={"consentObtained": True, "confidentialityAcknowledged": True})
    assert res.status_code == 201, res.text
    return res.json()["id"]


def _append(w, tid, segments):
    return w["tc"].post(f"{_base(w)}/live/{tid}/segments", json={"segments": segments})


def test_pause_shows_as_a_gap_and_timestamps_are_stored_as_sent(ws):
    tid = _start(ws)
    first = _append(ws, tid, [{"seq": 0, "text": "We need SMS alerts for late deliveries.", "startSeconds": 10.4}])
    assert first.status_code == 200, first.text
    # The client paused for about six minutes: the next phrase keeps its real wall-clock offset.
    after_pause = _append(ws, tid, [{"seq": 1, "text": "The main risk is the SMS provider cost.", "startSeconds": 400.0}])
    assert after_pause.status_code == 200, after_pause.text
    d = after_pause.json()
    assert [(s["timestampLabel"], s["startSeconds"]) for s in d["segments"]] == [("00:10", 10.4), ("06:40", 400.0)]
    risk = next(i for i in d["items"] if i["category"] == "risk")
    assert risk["timestampLabel"] == "06:40"


def test_live_segments_out_of_order_are_rejected_without_storing_anything(ws):
    tid = _start(ws)
    assert _append(ws, tid, [{"seq": 0, "text": "First phrase here.", "startSeconds": 120}]).status_code == 200
    bad = _append(ws, tid, [
        {"seq": 1, "text": "Second phrase here.", "startSeconds": 130},
        {"seq": 2, "text": "Third phrase, timestamped in the past.", "startSeconds": 30},
    ])
    assert bad.status_code == 422 and bad.json()["error"] == "live_segment_out_of_order"
    with ws["Session"]() as db:
        stored = db.scalars(select(TranscriptSegmentRecord).where(TranscriptSegmentRecord.transcript_id == tid)).all()
        assert len(stored) == 1
    # A small regression (clock re-sync after a reload) is tolerated.
    assert _append(ws, tid, [{"seq": 1, "text": "Second phrase here.", "startSeconds": 119.0}]).status_code == 200
    # Re-sending an already stored sequence number is a no-op, even with a different time.
    again = _append(ws, tid, [{"seq": 0, "text": "First phrase here.", "startSeconds": 1}])
    assert again.status_code == 200 and len(again.json()["segments"]) == 2


def test_live_state_endpoint_supports_resume_after_reload(ws):
    idle = ws["tc"].get(f"{_base(ws)}/live")
    assert idle.status_code == 200 and idle.json()["session"] is None and idle.json()["serverTime"]
    tid = _start(ws)
    _append(ws, tid, [
        {"seq": 0, "text": "We need SMS alerts for late deliveries.", "startSeconds": 5},
        {"seq": 3, "text": "Integration depends on the carrier API.", "startSeconds": 42.5},
    ])
    state = ws["tc"].get(f"{_base(ws)}/live").json()
    assert state["session"]["id"] == tid and state["session"]["processingStatus"] == "live"
    assert len(state["session"]["segments"]) == 2 and state["session"]["items"]
    assert state["nextSeq"] == 4 and state["lastStartSeconds"] == 42.5
    assert state["elapsedSeconds"] is not None and state["elapsedSeconds"] >= 0
    assert ws["tc"].post(f"{_base(ws)}/live/{tid}/finish", json={"mode": "auto"}).status_code == 202
    assert ws["tc"].get(f"{_base(ws)}/live").json()["session"] is None


def test_other_freelancer_gets_404_on_workspace_endpoints(ws):
    tid = _start(ws)
    d = _append(ws, tid, [{"seq": 0, "text": "The main risk is the SMS provider cost.", "startSeconds": 3}]).json()
    item_id = d["items"][0]["id"]
    ws["tc"].cookies.clear()
    _register(ws["tc"], "intruder-ws@briefready.test", "Ivan Intruder")
    try:
        assert ws["tc"].get(f"{_base(ws)}/live").status_code == 404
        assert _act(ws, item_id, "request_clarification", editedText="Hijack?").status_code == 404
        assert _act(ws, item_id, "link_requirement", requirementId="req-m0").status_code == 404
    finally:
        ws["tc"].cookies.clear()
    with ws["Session"]() as db:
        assert not db.scalars(select(MeetingItemEventRecord).where(MeetingItemEventRecord.suggestion_id == item_id)).all()
