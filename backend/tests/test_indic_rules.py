"""Hindi / Marathi (Devanagari) rule coverage for the Meeting Copilot and the Scope Creep Radar."""

from __future__ import annotations

from app.services.indic_terms import devanagari_tokens, english_gloss, normalize
from app.services.meeting_copilot_service import _is_question, _ReqRef, _Seg, extract_items
from app.services.scope_creep_service import ScopeCreepService, ScopeItem, ScopeReference, tokenize


def _segs(lines: list[str]) -> list[_Seg]:
    return [
        _Seg(id=f"s{i}", position=i, text=t, speaker=None, has_timestamp=False, timestamp_label="")
        for i, t in enumerate(lines)
    ]


def _by_segment(items):
    out: dict[str, set[str]] = {}
    for it in items:
        out.setdefault(it.segment.id, set()).add(it.suggestion_type)
    return out


REQS = [_ReqRef("r1", "BR-001", "Online payment checkout")]


def test_hindi_meeting_extracts_all_five_categories():
    items = extract_items(
        _segs([
            "हमें ऑनलाइन पेमेंट का विकल्प चाहिए।",
            "क्या हम लाइव चैट विजेट भी जोड़ सकते हैं?",
            "तय हो गया, हम रेज़रपे इस्तेमाल करेंगे।",
            "मैं कल तक डिज़ाइन भेज दूंगा।",
            "बजट अभी तय नहीं हुआ है।",
        ]),
        REQS,
    )
    found = _by_segment(items)
    assert "new_requirement" in found["s0"]
    assert "scope_change" in found["s1"]
    assert "decision" in found["s2"]
    assert "action_item" in found["s3"]
    assert "open_question" in found["s4"]

    req = next(it for it in items if it.segment.id == "s0")
    assert req.linked is not None and req.linked.code == "BR-001"  # glossary maps पेमेंट/ऑनलाइन to the English title
    decision = next(it for it in items if it.suggestion_type == "decision")
    assert decision.confirmation_status == "confirmed"
    action = next(it for it in items if it.suggestion_type == "action_item")
    assert action.due == "कल तक"
    assert action.owner is None  # no speaker label: never invented
    for it in items:
        assert it.quote in it.segment.text  # quotes stay verbatim


def test_marathi_meeting_extracts_all_five_categories():
    items = extract_items(
        _segs([
            "आम्हाला ऑनलाइन पेमेंट हवे आहे.",
            "आपण चॅट विजेट पण जोडू शकतो का",
            "ठरले, आम्ही रेझरपे वापरू.",
            "मी उद्यापर्यंत डिझाइन पाठवेन.",
            "बजेट अजून ठरले नाही.",
        ]),
        REQS,
    )
    found = _by_segment(items)
    assert "new_requirement" in found["s0"]
    assert "scope_change" in found["s1"]
    assert "decision" in found["s2"]
    assert "action_item" in found["s3"]
    assert "open_question" in found["s4"]
    assert "decision" not in found["s4"]  # "ठरले नाही" (not decided) is never a confirmed decision


def test_negated_agreement_is_not_confirmed():
    items = extract_items(_segs(["यह अभी पक्का नहीं है, मंजूर नहीं हुआ।", "हे अजून नक्की नाही."]), [])
    assert not any(it.confirmation_status == "confirmed" for it in items)


def test_question_detection_without_question_mark():
    assert _is_question("क्या आप लॉगिन पेज बदल सकते हैं")
    assert _is_question("तुम्ही रिपोर्ट पाठवाल का")
    assert not _is_question("हम रिपोर्ट भेजेंगे।")
    assert _is_question("Can we add chat?")


def test_conflicting_durations_compare_across_languages():
    items = extract_items(_segs(["डेडलाइन 3 हफ्ते आगे बढ़ा दें।", "The deadline will move by 3 weeks."]), [])
    assert not any("Conflicting" in it.title for it in items)  # same duration in two languages: no conflict
    items = extract_items(_segs(["डेडलाइन 3 हफ्ते आगे बढ़ा दें।", "The deadline will move by 2 weeks."]), [])
    assert any(it.suggestion_type == "open_question" and "Conflicting" in it.title for it in items)


def test_nukta_and_chandrabindu_variants_normalise():
    precomposed = "जोड़"  # जोड़ with precomposed ड़
    decomposed = "जोड़"  # जोड़ as ड + nukta
    assert normalize(precomposed) == normalize(decomposed) == normalize("जोड")
    assert normalize("हूँ") == normalize("हूं")


def test_devanagari_tokens_and_gloss():
    english, native = devanagari_tokens("ग्राहकांसाठी डॅशबोर्डमध्ये रिपोर्ट एक्सपोर्ट हवे")
    assert {"dashboard", "report", "export"} <= english
    assert "हवे" not in native  # function words dropped
    assert "live chat" in english_gloss("लाइव चैट विजेट")
    assert tokenize("क्या हम लाइव चैट विजेट भी जोड़ सकते हैं?") == {"live", "chat", "widget"}


def _reference(items: list[ScopeItem]) -> ScopeReference:
    return ScopeReference(
        basis="approved_agreement", version_id="v1", version_number=1, version_hash="h", version_status="approved",
        approved_at=None, integrity_valid=True, snapshot={}, items=items,
    )


def _req(code: str, title: str) -> ScopeItem:
    return ScopeItem("requirement", code, f"id-{code}", title, [title], tokenize(title), True, f"v1 · {code}")


def test_hindi_request_classified_against_english_scope():
    ref = _reference([
        _req("BR-001", "Online payment checkout with Razorpay"),
        _req("BR-002", "Admin sales report export"),
    ])
    out_of_scope = ScopeCreepService.classify(ref, "नया अनुरोध", "क्या हम लाइव चैट विजेट भी जोड़ सकते हैं?")
    assert out_of_scope.classification == "OUT_OF_SCOPE"
    assert out_of_scope.estimate_category == "realtime"  # estimate tables reused through the glossary

    covered = ScopeCreepService.classify(ref, "भुगतान", "ग्राहक चेकआउट पर ऑनलाइन पेमेंट कर सकें")
    assert covered.classification in {"IN_SCOPE", "AMBIGUOUS"}
    assert "BR-001" in covered.related_codes


def test_marathi_request_matches_devanagari_scope():
    ref = _reference([_req("BR-001", "शेतकऱ्यांसाठी पीक नोंदणी फॉर्म")])
    result = ScopeCreepService.classify(ref, "पीक नोंदणी", "शेतकऱ्यांसाठी पीक नोंदणी फॉर्म")
    assert result.classification == "IN_SCOPE"
    assert result.related_codes == ["BR-001"]
