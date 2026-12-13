"""
Meeting Intelligence workspace (Live Meeting Copilot, round 3).

Covers: transcript intake (txt / docx / vtt / srt / pasted), content-based file validation, consent, audio upload
with a mocked transcription provider (success with real provider timings, failure + retry, not configured), no
fabricated timestamps, speaker handling, the five extraction categories with verbatim quotes linked to segments,
the human review workflow with version history, Scope Creep Radar hand-off (idempotent), the guarantee that no
copilot action modifies approved requirements / agreement versions / the final brief, and cross-account 404s.
Gemini and OpenAI are disabled via settings patches unless a test enables a mocked provider.
"""
import copy
import io
import json
import struct
import zipfile
from datetime import datetime, timezone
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
    ApprovalRecord,
    ApprovedBriefVersionRecord,
    BriefRecord,
    ChangeRequestRecord,
    EvidenceRecord,
    MeetingItemEventRecord,
    MeetingSuggestionRecord,
    MeetingTranscriptRecord,
    QuestionRecord,
    RequirementRecord,
    ScenarioRecord,
    TranscriptSegmentRecord,
)
from app.rate_limit import (
    ai_analysis_limiter,
    auth_limiter,
    meeting_mutation_limiter,
    portal_auth_limiter,
    portal_read_limiter,
    portal_submit_limiter,
)
from app.services.agreement_service import AgreementService

NOW = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
NO_PROVIDERS = Settings(_env_file=None, gemini_api_key="", openai_api_key="")
WHISPER_ONLY = Settings(_env_file=None, gemini_api_key="", openai_api_key="sk-test-whisper")

REQUIREMENTS = [
    ("BR-001", "Invoice PDF export", "Buyers export invoices as PDF files."),
    ("BR-002", "Stripe checkout", "Checkout with Stripe card payments."),
    ("BR-003", "Buyer login", "Approved buyers sign in with email and password."),
]

TRANSCRIPT = """[00:01:10] Client: We need buyers to download invoices as PDF files.
[00:02:05] Client: Let's go with Stripe for payments, that's final.
[00:02:40] Dev: Maybe we could use Firebase for authentication.
[00:03:15] Client: Can we also add a live chat widget?
[00:03:50] Client: Our budget is 5 lakh.
[00:05:30] Dev: I'll send the revised estimate by Friday.
[00:06:00] Dev: We'll share the wireframes.
[00:06:40] Client: The payment gateway region is TBD.
[00:07:00] Client: Which CSV columns does QuickBooks need?
[00:07:20] Dev: Date, SKU and quantity are enough for the import.
[00:08:00] Client: Pages must load in under 2 seconds, it's a must-have.
"""


def _wav(seconds: float = 0.5, rate: int = 8000) -> bytes:
    data = b"\x00\x00" * int(seconds * rate)
    header = b"RIFF" + struct.pack("<I", 36 + len(data)) + b"WAVE"
    fmt = b"fmt " + struct.pack("<IHHIIHH", 16, 1, 1, rate, rate * 2, 2, 16)
    return header + fmt + b"data" + struct.pack("<I", len(data)) + data


def _docx(paragraphs: list[str]) -> bytes:
    body = "".join(
        f'<w:p><w:r><w:t xml:space="preserve">{p.replace("&", "&amp;").replace("<", "&lt;")}</w:t></w:r></w:p>'
        for p in paragraphs
    )
    document = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        f"<w:body>{body}</w:body></w:document>"
    )
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>')
        zf.writestr("word/document.xml", document)
    return buf.getvalue()


def _register(tc: TestClient, email: str, name: str) -> None:
    res = tc.post(
        "/api/auth/register",
        json={"fullName": name, "email": email, "password": "StrongPassword123!", "confirmPassword": "StrongPassword123!"},
    )
    assert res.status_code in (200, 201), res.text
    tc.headers.update({"X-CSRF-Token": res.json()["csrfToken"]})


@pytest.fixture()
def ws(tmp_path):
    for limiter in (auth_limiter, ai_analysis_limiter, portal_read_limiter, portal_auth_limiter, portal_submit_limiter,
                    meeting_mutation_limiter):
        limiter.reset()
    engine = create_engine(f"sqlite:///{tmp_path / 'meetings.db'}", connect_args={"check_same_thread": False})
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
    with patch("app.services.meeting_copilot_service.get_settings", return_value=NO_PROVIDERS), TestClient(app) as tc:
        _register(tc, "owner@briefready.test", "Meera Owner")
        brief = tc.post(
            "/api/briefs/analyze",
            json={"name": "Cafe Wholesale", "clientName": "Veloce", "rawClientRequest": "Wholesale ordering portal for cafes.",
                  "mode": "demo"},
        ).json()
        bid = brief["id"]
        with Session() as db:
            b = db.get(BriefRecord, bid)
            for r in list(b.requirements):
                db.delete(r)
            db.flush()
            for i, (code, title, expl) in enumerate(REQUIREMENTS):
                db.add(RequirementRecord(
                    id=f"req-m{i}", brief_id=bid, position=i, requirement_code=code, title=title, explanation=expl,
                    category="confirmed", source_evidence=expl, evidence_source="client_questionnaire",
                    verification_status="confirmed", impact_level="medium", scope_bucket="must_have",
                    dependencies_json=[], origin="user_edited", created_at=NOW, updated_at=NOW,
                    confirmation_history_json=[],
                ))
            b.final_brief_json = {
                "projectOverview": "Wholesale ordering portal for cafe partners.",
                "objectives": ["Replace spreadsheet ordering."],
                "deliverables": ["Buyer portal with invoices"],
                "outOfScope": ["Live chat support", "Native mobile apps"],
                "acceptanceCriteria": ["Buyer downloads an invoice PDF."],
                "assumptionsAndLimitations": [],
            }
            db.commit()
            db.refresh(b)
            ver = AgreementService.create_version(db, brief=b, freelancer_id=b.freelancer_id, change_summary="v1")
            rec = db.get(ApprovedBriefVersionRecord, ver.id)
            rec.status = "approved"
            rec.freelancer_approved_at = rec.client_approved_at = NOW
            db.commit()
        mtg = tc.post(
            f"/api/briefs/{bid}/meetings/uploads",
            json={"title": "Kickoff recording", "meetingDate": "2026-12-01T10:00:00Z", "durationMinutes": 45,
                  "attendees": [{"email": "client@veloce.test", "name": "Client"}]},
        )
        assert mtg.status_code == 201, mtg.text
        yield {"tc": tc, "Session": Session, "bid": bid, "mid": mtg.json()["id"], "app": app}


def _base(w):
    return f"/api/briefs/{w['bid']}/meetings/{w['mid']}/copilot"


def _upload(w, filename, data, mime="text/plain", consent=True, ack=True, **form):
    return w["tc"].post(
        f"{_base(w)}/transcripts/upload",
        files={"file": (filename, io.BytesIO(data), mime)},
        data={"consent_obtained": str(consent).lower(), "confidentiality_acknowledged": str(ack).lower(), **form},
    )


def _upload_audio(w, data, filename="meeting.wav", mime="audio/wav", consent=True, **form):
    return w["tc"].post(
        f"{_base(w)}/transcripts/audio",
        files={"file": (filename, io.BytesIO(data), mime)},
        data={"consent_obtained": str(consent).lower(), "confidentiality_acknowledged": "true", **form},
    )


def _detail(w, tid):
    res = w["tc"].get(f"{_base(w)}/transcripts/{tid}")
    assert res.status_code == 200, res.text
    return res.json()


def _ingest(w, text=TRANSCRIPT, filename="kickoff.txt"):
    res = _upload(w, filename, text.encode("utf-8"))
    assert res.status_code == 202, res.text
    return _detail(w, res.json()["id"])


def _act(w, item_id, action, **extra):
    return w["tc"].post(f"{_base(w)}/items/{item_id}/actions", json={"action": action, **extra})


def _by_quote(detail, category, fragment):
    hits = [i for i in detail["items"] if i["category"] == category and fragment.lower() in i["transcriptQuote"].lower()]
    assert hits, f"no {category} item containing {fragment!r}: {[ (i['category'], i['transcriptQuote']) for i in detail['items']]}"
    return hits[0]


def _approved_state(Session, bid):
    with Session() as db:
        reqs = [
            {c.name: getattr(r, c.name) for c in RequirementRecord.__table__.columns}
            for r in db.scalars(select(RequirementRecord).where(RequirementRecord.brief_id == bid).order_by(RequirementRecord.id))
        ]
        versions = [
            {c.name: getattr(v, c.name) for c in ApprovedBriefVersionRecord.__table__.columns}
            for v in db.scalars(select(ApprovedBriefVersionRecord).where(ApprovedBriefVersionRecord.brief_id == bid))
        ]
        approvals = db.scalars(select(ApprovalRecord).where(ApprovalRecord.brief_id == bid)).all()
        b = db.get(BriefRecord, bid)
        return copy.deepcopy({
            "requirements": reqs,
            "versions": versions,
            "approvals": len(approvals),
            "final_brief": b.final_brief_json,
            "agreement_version": b.current_agreement_version,
        })


# ─────────────────────────────── intake + parsing ───────────────────────────────


def test_txt_upload_processes_to_ready_with_verbatim_quotes_linked_to_segments(ws):
    d = _ingest(ws)
    assert d["processingStatus"] == "ready_for_review"
    assert d["rawTranscript"] == TRANSCRIPT  # stored exactly as uploaded
    assert d["transcriptionProvider"] == "none" and d["analysisProvider"] == "rules"
    assert d["hasTimestamps"] is True and d["hasSpeakers"] is True
    assert d["originalFilename"] == "kickoff.txt"
    segs = {s["id"]: s for s in d["segments"]}
    assert segs and all(s["hasTimestamp"] for s in segs.values())
    assert {c for c in d["counts"] if d["counts"][c] > 0} == {
        "newRequirement", "decision", "openQuestion", "scopeChange", "actionItem"
    }
    for item in d["items"]:
        seg = segs[item["segmentId"]]
        assert item["transcriptQuote"] and item["transcriptQuote"] in seg["text"]
        assert item["transcriptQuote"] in d["rawTranscript"]
        assert item["timestampLabel"] == seg["timestampLabel"] and item["speaker"] == seg["speaker"]
        assert item["confidence"] in {"high", "medium", "low"} and item["extractionReason"]
        assert item["reviewStatus"] == "pending" and item["version"] == 1
        # titles are taken from the quote, never "Budget Discussion (ts)"-style templates
        assert "(" + item["timestampLabel"] + ")" not in item["title"]


def test_no_fabricated_timestamps_and_speaker_only_from_name_prefix(ws):
    text = (
        "Client: We need offline mode for drivers.\n"
        "Note: this line is a note, not a speaker.\n"
        "We should keep the existing logo.\n"
        "Priya: I'll send the brand guide tomorrow.\n"
    )
    d = _ingest(ws, text)
    assert d["hasTimestamps"] is False
    for s in d["segments"]:
        assert s["hasTimestamp"] is False and s["timestampLabel"] == "" and s["startSeconds"] is None
    speakers = [s["speaker"] for s in d["segments"]]
    assert speakers == ["Client", None, None, "Priya"]
    assert d["items"]
    for item in d["items"]:
        assert item["hasTimestamp"] is False and item["timestampLabel"] == ""
    with ws["Session"]() as db:
        for seg in db.scalars(select(TranscriptSegmentRecord)).all():
            assert seg.timestamp_label == "" and seg.has_timestamp is False
    legacy = ws["tc"].get(_base(ws)).json()
    assert all(s["timestampLabel"] == "" and s["hasTimestamp"] is False for s in legacy["segments"])


def test_docx_upload_is_parsed_with_stdlib(ws):
    data = _docx(["[00:00:05] Client: We need a reorder button on the order history page.",
                  "[00:00:40] Dev: I'll draft the reorder flow by Monday."])
    res = _upload(ws, "notes.docx", data, mime="application/vnd.openxmlformats-officedocument.wordprocessingml.document")
    assert res.status_code == 202, res.text
    d = _detail(ws, res.json()["id"])
    assert d["processingStatus"] == "ready_for_review"
    assert [s["timestampLabel"] for s in d["segments"]] == ["00:00:05", "00:00:40"]
    action = _by_quote(d, "action_item", "reorder flow")
    assert action["itemOwner"] == "Dev" and action["dueDateText"] == "by Monday"


def test_vtt_and_srt_cue_times_become_real_timestamps(ws):
    vtt = (
        "WEBVTT\n\n1\n00:00:01.000 --> 00:00:04.000\n<v Priya>We need SMS alerts for late deliveries.</v>\n\n"
        "00:01:05.500 --> 00:01:08.000\nClient: Let's go with Twilio, that's confirmed.\n"
    )
    d = _detail(ws, _upload(ws, "call.vtt", vtt.encode()).json()["id"])
    assert [(s["timestampLabel"], s["speaker"], s["startSeconds"]) for s in d["segments"]] == [
        ("00:01", "Priya", 1.0), ("01:05", "Client", 65.5)
    ]
    assert _by_quote(d, "decision", "Twilio")["confirmationStatus"] == "confirmed"

    srt = "1\n00:00:01,000 --> 00:00:03,000\nWe agreed on React for the admin.\n\n2\n01:00:02,000 --> 01:00:05,000\nMaybe we add dark mode.\n"
    d2 = _detail(ws, _upload(ws, "call.srt", srt.encode()).json()["id"])
    assert [s["timestampLabel"] for s in d2["segments"]] == ["00:01", "01:00:02"]
    assert all(s["speaker"] is None for s in d2["segments"])


def test_paste_endpoint_and_legacy_analyze_still_work(ws):
    res = ws["tc"].post(f"{_base(ws)}/transcripts/paste", json={
        "consentObtained": True, "confidentialityAcknowledged": True, "transcriptText": TRANSCRIPT, "language": "en"})
    assert res.status_code == 202 and res.json()["sourceType"] == "pasted_transcript"
    assert _detail(ws, res.json()["id"])["processingStatus"] == "ready_for_review"

    legacy = ws["tc"].post(f"{_base(ws)}/analyze", json={
        "consentObtained": True, "sourceType": "uploaded_transcript",
        "transcriptText": "[12:40] Client: We only need Android for now.\n[13:05] Client: Can we also add live chat later?"})
    assert legacy.status_code == 200, legacy.text
    sug0 = legacy.json()["suggestions"][0]
    assert sug0["timestampLabel"] == "12:40"
    rev = ws["tc"].post(f"{_base(ws)}/suggestions/{sug0['id']}/review", json={"action": "approve"})
    assert rev.status_code == 200 and rev.json()["reviewStatus"] == "approved"
    with ws["Session"]() as db:
        ev = db.scalars(select(EvidenceRecord).where(EvidenceRecord.evidence_source == "meeting")).one()
        assert ev.verification_status != "verified"


def test_file_validation_rejects_by_content_not_extension(ws):
    png = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
    assert _upload(ws, "slides.pdf", b"%PDF-1.4 hello").status_code == 415
    spoof = _upload(ws, "transcript.txt", png)
    assert spoof.status_code == 415 and spoof.json()["error"] == "transcript_content_mismatch"
    fake_docx = _upload(ws, "notes.docx", b"Client: plain text pretending to be docx")
    assert fake_docx.status_code == 415 and fake_docx.json()["error"] == "transcript_content_mismatch"
    zip_as_txt = _upload(ws, "notes.txt", _docx(["Client: hidden"]))
    assert zip_as_txt.status_code == 415
    binary = _upload(ws, "notes.txt", b"abc\x00\x01\x02def" * 10)
    assert binary.status_code == 415
    big = _upload(ws, "big.txt", b"Client: hello there.\n" * 120_000)
    assert big.status_code == 413 and big.json()["error"] == "transcript_too_large"
    empty = _upload(ws, "empty.txt", b"")
    assert empty.status_code == 422
    entity = zipfile.ZipFile(io.BytesIO(), "w")
    entity.close()
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("word/document.xml", '<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "aaaa">]><x>&a;</x>')
    assert _upload(ws, "evil.docx", buf.getvalue()).status_code == 415
    with ws["Session"]() as db:
        assert db.scalars(select(MeetingTranscriptRecord)).all() == []


def test_consent_and_confidentiality_required_everywhere(ws):
    no_consent = _upload(ws, "a.txt", TRANSCRIPT.encode(), consent=False)
    assert no_consent.status_code == 422 and no_consent.json()["error"] == "meeting_consent_required"
    no_ack = _upload(ws, "a.txt", TRANSCRIPT.encode(), ack=False)
    assert no_ack.status_code == 422 and no_ack.json()["error"] == "meeting_confidentiality_ack_required"
    assert _upload_audio(ws, _wav(), consent=False).status_code == 422
    paste = ws["tc"].post(f"{_base(ws)}/transcripts/paste", json={
        "consentObtained": False, "confidentialityAcknowledged": True, "transcriptText": TRANSCRIPT})
    assert paste.status_code == 422
    legacy = ws["tc"].post(f"{_base(ws)}/analyze", json={"consentObtained": False, "transcriptText": TRANSCRIPT})
    assert legacy.status_code == 422
    with ws["Session"]() as db:
        assert db.scalars(select(MeetingTranscriptRecord)).all() == []


# ─────────────────────────────── audio ───────────────────────────────


class _FakeWhisper:
    calls: list[dict] = []
    mode = "ok"

    def __init__(self, *a, **k):
        pass

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def post(self, url, headers=None, files=None, data=None):
        _FakeWhisper.calls.append({"url": url, "data": dict(data or {}), "filename": files["file"][0]})
        if _FakeWhisper.mode == "timeout":
            raise httpx.ReadTimeout("timed out")
        if _FakeWhisper.mode == "503":
            return httpx.Response(503, json={"error": "unavailable"})
        body = {
            "text": "We need a refund button in the admin. Let's go with Razorpay, that's final. I'll share the API keys by Friday.",
            "segments": [
                {"start": 0.0, "end": 4.2, "text": " We need a refund button in the admin."},
                {"start": 6.5, "end": 9.0, "text": " Let's go with Razorpay, that's final."},
                {"start": 72.4, "end": 75.0, "text": " I'll share the API keys by Friday."},
            ],
        }
        return httpx.Response(200, content=json.dumps(body).encode(), headers={"content-type": "application/json"})


@pytest.fixture()
def whisper():
    _FakeWhisper.calls = []
    _FakeWhisper.mode = "ok"
    with patch("app.services.meeting_copilot_service.get_settings", return_value=WHISPER_ONLY), \
            patch("app.services.meeting_copilot_service.httpx.Client", _FakeWhisper):
        yield _FakeWhisper


def test_audio_upload_whisper_keeps_real_provider_timestamps_and_discards_audio(ws, whisper):
    caps = ws["tc"].get(f"/api/briefs/{ws['bid']}/meetings/copilot/capabilities").json()
    assert caps["transcriptionAvailable"] is True and caps["transcriptionProvider"] == "whisper"
    assert caps["providerTimestamps"] is True
    res = _upload_audio(ws, _wav(), language="hi")
    assert res.status_code == 202, res.text
    d = _detail(ws, res.json()["id"])
    assert d["processingStatus"] == "ready_for_review", d["errorMessage"]
    assert d["transcriptionProvider"] == "whisper" and d["attemptCount"] == 1 and d["language"] == "hi"
    assert whisper.calls[0]["data"]["response_format"] == "verbose_json"
    assert whisper.calls[0]["data"]["language"] == "hi"
    assert [(s["timestampLabel"], s["startSeconds"]) for s in d["segments"]] == [("00:00", 0.0), ("00:06", 6.5), ("01:12", 72.4)]
    assert all(s["speaker"] is None for s in d["segments"])  # Whisper does not diarize: no guessed speakers
    assert d["rawTranscript"].startswith("We need a refund button")
    action = _by_quote(d, "action_item", "API keys")
    assert action["itemOwner"] is None  # "I'll" but no speaker identified -> owner unknown, never invented
    assert action["dueDateText"] == "by Friday"
    with ws["Session"]() as db:
        tr = db.get(MeetingTranscriptRecord, d["id"])
        for col in MeetingTranscriptRecord.__table__.columns:
            val = getattr(tr, col.name)
            assert not isinstance(val, (bytes, bytearray)), col.name
            assert not (isinstance(val, str) and "RIFF" in val), col.name
        assert tr.file_size_bytes == len(_wav()) and tr.file_mime == "audio/wav"


def test_audio_provider_failure_marks_failed_and_retry_requires_file(ws, whisper):
    whisper.mode = "503"
    res = _upload_audio(ws, _wav())
    st = ws["tc"].get(f"{_base(ws)}/transcripts/{res.json()['id']}/status").json()
    assert st["processingStatus"] == "failed" and st["errorCode"] == "transcription_provider_error"
    assert st["attemptCount"] == 1 and st["canRetry"] is True and st["retryRequiresFile"] is True
    assert st["segmentCount"] == 0 and st["itemCount"] == 0

    no_file = ws["tc"].post(f"{_base(ws)}/transcripts/{st['id']}/retry", data={"mode": "auto"})
    assert no_file.status_code == 422 and no_file.json()["error"] == "meeting_retry_requires_file"

    whisper.mode = "timeout"
    retry1 = ws["tc"].post(f"{_base(ws)}/transcripts/{st['id']}/retry",
                           files={"file": ("meeting.wav", io.BytesIO(_wav()), "audio/wav")}, data={"consent_obtained": "true"})
    assert retry1.status_code == 202
    st1 = ws["tc"].get(f"{_base(ws)}/transcripts/{st['id']}/status").json()
    assert st1["processingStatus"] == "failed" and st1["errorCode"] == "transcription_timeout" and st1["attemptCount"] == 2

    whisper.mode = "ok"
    ws["tc"].post(f"{_base(ws)}/transcripts/{st['id']}/retry",
                  files={"file": ("meeting.wav", io.BytesIO(_wav()), "audio/wav")}, data={"consent_obtained": "true"})
    st2 = ws["tc"].get(f"{_base(ws)}/transcripts/{st['id']}/status").json()
    assert st2["processingStatus"] == "ready_for_review" and st2["attemptCount"] == 3 and st2["errorCode"] is None
    again = ws["tc"].post(f"{_base(ws)}/transcripts/{st['id']}/retry", data={})
    assert again.status_code == 409


def test_audio_without_configured_provider_fails_honestly(ws):
    caps = ws["tc"].get(f"/api/briefs/{ws['bid']}/meetings/copilot/capabilities").json()
    assert caps["transcriptionAvailable"] is False and caps["transcriptionProvider"] == "none"
    res = _upload_audio(ws, _wav())
    assert res.status_code == 202
    st = res.json()
    assert st["processingStatus"] == "failed" and st["errorCode"] == "transcription_not_configured"
    assert "OPENAI_API_KEY" in st["errorMessage"] and st["segmentCount"] == 0
    with ws["Session"]() as db:
        tr = db.get(MeetingTranscriptRecord, st["id"])
        assert tr.raw_transcript == "" and tr.suggestions == []
    legacy = ws["tc"].post(f"{_base(ws)}/analyze", json={"consentObtained": True, "audioBase64": "UklGRiQAAABXQVZF",
                                                       "mimeType": "audio/wav"})
    assert legacy.status_code in (415, 503)


def test_audio_validation_magic_bytes_size_and_empty(ws, whisper):
    spoof = _upload_audio(ws, b"Client: not audio at all" * 10, filename="meeting.mp3", mime="audio/mpeg")
    assert spoof.status_code == 415 and spoof.json()["error"] == "audio_unsupported_type"
    big = _upload_audio(ws, b"RIFF" + b"\x00" * (20 * 1024 * 1024 + 10))
    assert big.status_code == 413 and big.json()["error"] == "audio_too_large"
    empty = _upload_audio(ws, b"")
    assert empty.status_code in (400, 422)
    too_long = _upload_audio(ws, _wav(), duration_seconds="99999")
    assert too_long.status_code == 400 and too_long.json()["error"] == "audio_too_long"
    assert whisper.calls == []


# ─────────────────────────────── extraction ───────────────────────────────


def test_five_categories_with_explicit_owner_due_priority_and_decision_status(ws):
    d = _ingest(ws)
    req = _by_quote(d, "new_requirement", "invoices as PDF")
    assert req["requirementCategory"] == "functional" and req["priority"] is None
    assert req["linkedRequirementCode"] == "BR-001"
    nfr = _by_quote(d, "new_requirement", "under 2 seconds")
    assert nfr["requirementCategory"] == "non_functional" and nfr["priority"] == "high"

    confirmed = _by_quote(d, "decision", "Stripe")
    assert confirmed["confirmationStatus"] == "confirmed" and confirmed["linkedRequirementCode"] == "BR-002"
    hypo = _by_quote(d, "decision", "Firebase")
    assert hypo["confirmationStatus"] == "hypothetical"

    unanswered = _by_quote(d, "open_question", "live chat")
    assert unanswered["category"] == "open_question"
    assert not [i for i in d["items"] if i["category"] == "open_question" and "QuickBooks" in i["transcriptQuote"]]
    missing = _by_quote(d, "open_question", "TBD")
    assert missing["detail"].endswith("?") and missing["transcriptQuote"] in d["rawTranscript"]

    _by_quote(d, "scope_change", "live chat")
    _by_quote(d, "scope_change", "5 lakh")

    mine = _by_quote(d, "action_item", "revised estimate")
    assert mine["itemOwner"] == "Dev" and mine["dueDateText"] == "by Friday" and mine["actionStatus"] == "open"
    group = _by_quote(d, "action_item", "wireframes")
    assert group["itemOwner"] is None and group["dueDateText"] is None


# ─────────────────────────────── review workflow ───────────────────────────────


def test_review_actions_preserve_original_and_record_history(ws):
    before_state = _approved_state(ws["Session"], ws["bid"])
    d = _ingest(ws)
    item = _by_quote(d, "new_requirement", "invoices as PDF")

    edited = _act(ws, item["id"], "edit", editedText="Buyers download monthly invoice PDFs.", expectedVersion=1)
    assert edited.status_code == 200, edited.text
    e = edited.json()["item"]
    assert e["detail"] == item["detail"] and e["editedDetail"] == "Buyers download monthly invoice PDFs."
    assert e["currentText"] == "Buyers download monthly invoice PDFs." and e["version"] == 2
    stale = _act(ws, item["id"], "edit", editedText="x y z", expectedVersion=1)
    assert stale.status_code == 409

    accepted = _act(ws, item["id"], "accept").json()["item"]
    assert accepted["reviewStatus"] == "accepted" and accepted["evidenceId"] and accepted["reviewedBy"] == "Meera Owner"
    with ws["Session"]() as db:
        ev = db.get(EvidenceRecord, accepted["evidenceId"])
        assert ev.evidence_source == "meeting" and ev.verification_status == "partial"
        assert ev.quote == item["transcriptQuote"] and ev.requirement_id == "req-m0"
        assert "Kickoff recording" in ev.note and "00:01:10" in ev.note and "Client" in ev.note
    brief = ws["tc"].get(f"/api/briefs/{ws['bid']}").json()
    assert any(x["evidenceSource"] == "meeting" for x in brief["evidence"])
    again = _act(ws, item["id"], "accept").json()["item"]
    assert again["evidenceId"] == accepted["evidenceId"]

    hist = ws["tc"].get(f"{_base(ws)}/items/{item['id']}/history").json()
    assert [h["action"] for h in hist] == ["edit", "accept", "accept"]
    assert hist[0]["before"]["editedDetail"] is None and hist[0]["after"]["editedDetail"] == e["editedDetail"]
    assert hist[1]["fromStatus"] == "pending" and hist[1]["toStatus"] == "accepted" and hist[1]["actor"] == "Meera Owner"

    rej_item = _by_quote(d, "decision", "Firebase")
    rej = _act(ws, rej_item["id"], "reject", note="Not discussed seriously").json()["item"]
    assert rej["reviewStatus"] == "rejected" and rej["reviewNote"] == "Not discussed seriously"
    assert _act(ws, rej_item["id"], "accept").status_code == 409
    assert _act(ws, rej_item["id"], "reopen").json()["item"]["reviewStatus"] == "pending"

    scope = _by_quote(d, "scope_change", "live chat")
    linked = _act(ws, scope["id"], "link_requirement", requirementId="req-m2").json()["item"]
    assert linked["linkedRequirementCode"] == "BR-003"
    assert _act(ws, scope["id"], "link_requirement", requirementId="req-does-not-exist").status_code == 404

    proposal = _act(ws, scope["id"], "create_proposed_requirement").json()["item"]
    with ws["Session"]() as db:
        scn = db.get(ScenarioRecord, proposal["proposedScenarioId"])
        assert scn.status == "proposed" and scn.estimated_debt_delta == 0
        assert "live chat" in scn.proposed_change
    assert _act(ws, scope["id"], "create_proposed_requirement").json()["item"]["proposedScenarioId"] == proposal["proposedScenarioId"]
    with ws["Session"]() as db:
        assert len(db.scalars(select(ScenarioRecord).where(ScenarioRecord.brief_id == ws["bid"])).all()) == 1

    q_item = _by_quote(d, "open_question", "TBD")
    clar = _act(ws, q_item["id"], "request_clarification", note="Ask client").json()["item"]
    assert clar["reviewStatus"] == "needs_clarification" and clar["clarificationQuestionId"]
    _act(ws, q_item["id"], "request_clarification")
    with ws["Session"]() as db:
        qs = db.scalars(select(QuestionRecord).where(QuestionRecord.brief_id == ws["bid"], QuestionRecord.id == clar["clarificationQuestionId"])).all()
        assert len(qs) == 1 and qs[0].status == "pending" and "TBD" in qs[0].why_it_matters

    act_item = _by_quote(d, "action_item", "revised estimate")
    assert _act(ws, act_item["id"], "mark_reviewed").json()["item"]["reviewStatus"] == "reviewed"
    assert _act(ws, act_item["id"], "send_to_scope").status_code == 422

    with ws["Session"]() as db:
        orig = db.get(MeetingSuggestionRecord, item["id"])
        assert orig.detail == item["detail"]
        assert len(db.scalars(select(MeetingItemEventRecord)).all()) >= 10
    assert _approved_state(ws["Session"], ws["bid"]) == before_state


def test_send_to_scope_creates_change_request_idempotently(ws):
    d = _ingest(ws)
    scope = _by_quote(d, "scope_change", "live chat")
    first = _act(ws, scope["id"], "send_to_scope")
    assert first.status_code == 200, first.text
    item = first.json()["item"]
    assert item["reviewStatus"] == "sent_to_scope" and item["changeRequestId"]
    assert item["changeRequestClassification"] in {"IN_SCOPE", "OUT_OF_SCOPE", "AMBIGUOUS"}
    second = _act(ws, scope["id"], "send_to_scope").json()["item"]
    assert second["changeRequestId"] == item["changeRequestId"]
    with ws["Session"]() as db:
        crs = db.scalars(select(ChangeRequestRecord).where(ChangeRequestRecord.brief_id == ws["bid"])).all()
        assert len(crs) == 1
        cr = crs[0]
        assert cr.source == "meeting" and cr.source_ref == scope["id"] and cr.dedupe_key == f"meeting:{scope['id']}"
        assert cr.status != "approved" and cr.freelancer_decision == "pending" and cr.client_decision == "pending"
        # The radar may expose the optional hand-off kwargs; when it does the item id is recorded.
        if cr.source_meeting_item_id is not None:
            assert cr.source_meeting_item_id == scope["id"]
        db.get(MeetingSuggestionRecord, scope["id"]).change_request_id = None  # simulate a lost link
        db.commit()
    third = _act(ws, scope["id"], "send_to_scope").json()["item"]
    assert third["changeRequestId"] == item["changeRequestId"]  # dedupe_key prevents a duplicate CR


def test_no_copilot_action_changes_approved_requirements_agreements_or_final_brief(ws):
    before = _approved_state(ws["Session"], ws["bid"])
    d = _ingest(ws)
    for item in d["items"]:
        _act(ws, item["id"], "edit", editedText=f"Edited: {item['currentText']}")
        if item["category"] in {"scope_change", "new_requirement", "decision"}:
            _act(ws, item["id"], "link_requirement", requirementId="req-m1")
            _act(ws, item["id"], "create_proposed_requirement")
            _act(ws, item["id"], "send_to_scope")
        _act(ws, item["id"], "request_clarification")
        _act(ws, item["id"], "accept")
    legacy = ws["tc"].post(f"{_base(ws)}/analyze", json={"consentObtained": True, "transcriptText": TRANSCRIPT}).json()
    for sug in legacy["suggestions"][:3]:
        ws["tc"].post(f"{_base(ws)}/suggestions/{sug['id']}/review", json={"action": "edit_and_approve", "editedDetail": "x y z"})
    ws["tc"].post(f"{_base(ws)}/transcripts/{d['id']}/analyze", json={"mode": "auto"})
    assert _approved_state(ws["Session"], ws["bid"]) == before


def test_reanalysis_keeps_reviewed_items_and_replaces_untouched_ones(ws):
    d = _ingest(ws)
    reviewed = d["items"][0]
    _act(ws, reviewed["id"], "mark_reviewed")
    res = ws["tc"].post(f"{_base(ws)}/transcripts/{d['id']}/analyze", json={"mode": "auto"})
    assert res.status_code == 202
    d2 = _detail(ws, d["id"])
    assert d2["processingStatus"] == "ready_for_review"
    kept = [i for i in d2["items"] if i["id"] == reviewed["id"]]
    assert kept and kept[0]["reviewStatus"] == "reviewed"
    assert len(d2["items"]) == len(d["items"])  # no duplicate of the reviewed item


def test_legacy_item_types_map_to_categories(ws):
    d = _ingest(ws)
    with ws["Session"]() as db:
        sg = db.get(MeetingSuggestionRecord, d["items"][0]["id"])
        sg.suggestion_type = "budget_change"
        sg.segment_id = None
        db.commit()
    item = next(i for i in _detail(ws, d["id"])["items"] if i["id"] == d["items"][0]["id"])
    assert item["category"] == "scope_change" and item["legacyType"] is True and item["segmentId"]


# ─────────────────────────────── meetings + ownership ───────────────────────────────


def test_upload_meeting_is_not_a_calendar_meeting(ws):
    listed = ws["tc"].get(f"/api/briefs/{ws['bid']}/meetings").json()
    m = next(x for x in listed if x["id"] == ws["mid"])
    assert m["sourceKind"] == "upload" and m["meetUrl"] is None and m["googleEventId"] is None
    assert ws["tc"].post(f"/api/briefs/{ws['bid']}/meetings/{ws['mid']}/sync").status_code == 409
    unknown_date = ws["tc"].post(f"/api/briefs/{ws['bid']}/meetings/uploads", json={"title": "Old call"}).json()
    assert unknown_date["startTime"] == "" and unknown_date["sourceKind"] == "upload"
    _ingest(ws)
    overview = ws["tc"].get(f"/api/briefs/{ws['bid']}/meetings/copilot/overview").json()
    row = next(r for r in overview if r["meetingId"] == ws["mid"])
    assert row["latest"]["processingStatus"] == "ready_for_review" and row["pendingReviewCount"] > 0


def test_other_freelancer_gets_404_everywhere(ws):
    d = _ingest(ws)
    item_id = d["items"][0]["id"]
    owner_headers = dict(ws["tc"].headers)
    owner_cookies = dict(ws["tc"].cookies)
    ws["tc"].cookies.clear()
    _register(ws["tc"], "intruder@briefready.test", "Ivan Intruder")
    try:
        base = _base(ws)
        assert ws["tc"].get(f"{base}/transcripts/{d['id']}").status_code == 404
        assert ws["tc"].get(f"{base}/transcripts/{d['id']}/status").status_code == 404
        assert ws["tc"].get(f"{base}/transcripts").status_code == 404
        assert ws["tc"].get(f"{base}/items/{item_id}/history").status_code == 404
        assert _act(ws, item_id, "accept").status_code == 404
        assert _upload(ws, "x.txt", TRANSCRIPT.encode()).status_code == 404
        assert ws["tc"].get(f"/api/briefs/{ws['bid']}/meetings/copilot/capabilities").status_code == 404
        assert ws["tc"].post(f"/api/briefs/{ws['bid']}/meetings/uploads", json={"title": "Hijack"}).status_code == 404
        assert ws["tc"].get(base).status_code == 404
    finally:
        ws["tc"].cookies.clear()
        for k, v in owner_cookies.items():
            ws["tc"].cookies.set(k, v)
        ws["tc"].headers.update(owner_headers)
    with ws["Session"]() as db:
        assert db.get(MeetingSuggestionRecord, item_id).review_status == "pending"
