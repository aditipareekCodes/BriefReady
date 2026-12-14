import uuid
from datetime import datetime, timezone
from typing import Literal

from ..exceptions import GeminiAPIError, GeminiUnavailableError
from ..models import (
    BriefRecord,
    ClientInvitationRecord,
    EvidenceRecord,
    QuestionRecord,
    RequirementRecord,
    RiskRecord,
)
from ..schemas import (
    BudgetPreferenceSchema,
    ClientPortalSubmitRequest,
    ProjectBriefSchema,
    RequirementItemSchema,
)
from .clarity_loop_service import ClarityLoopService, VAGUE_PHRASES
from .evidence_service import detect_fabricated_specifics, find_quote_span
from .extraction_service import build_final_brief
from .gemini_service import GeminiService
from .mapper import brief_record_to_schema, effective_requirement_codes, next_requirement_code
from .scoring_service import ScoringService


def _uid(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


_UNDECIDED_ANSWERS = {"", "not sure", "not sure yet", "flexible / not sure yet", "flexible", "unsure", "n/a"}


def _decided_value(value: str | None) -> str | None:
    """Return the client's budget/timeline answer only when it is an actual choice."""
    cleaned = (value or "").strip()
    return None if cleaned.lower() in _UNDECIDED_ANSWERS else cleaned


def detect_budget_and_scope_mismatches(
    *,
    feature_priorities: list[tuple[str, str]],
    budget: BudgetPreferenceSchema,
) -> list[str]:
    """
    Transparent, rule-based mismatch detector between requested functionality,
    feature priorities, budget flexibility, and delivery timeline.
    Never fabricates exact dollar development costs.
    """
    warnings: list[str] = []
    must_count = sum(1 for _, prio in feature_priorities if prio == "must_have")
    need_info_count = sum(1 for _, prio in feature_priorities if prio == "need_more_info")

    budget_lower = budget.approximate_budget.lower()
    timeline_lower = budget.preferred_timeline.lower()

    is_small_budget = any(k in budget_lower for k in ["under", "5k", "10k", "< $10", "not sure"])
    is_fast_timeline = any(k in timeline_lower for k in ["2-4 week", "under 1 month", "asap", "3 week", "1 month"])

    if must_count >= 5 and budget.budget_flexibility == "strict":
        warnings.append(
            f"{must_count} features were marked 'Must Have' while budget flexibility is Strict ({budget.approximate_budget}). "
            "Consider moving secondary items to 'Should Have' or splitting into phases."
        )

    if must_count >= 3 and is_fast_timeline and budget.willing_to_phase == "no" and (
        must_count >= 4 or budget.budget_flexibility == "strict"
    ):
        warnings.append(
            f"Tight timeline ({budget.preferred_timeline}) combined with {must_count} Must-Have features and 'No' to phased delivery creates schedule risk."
        )

    if is_small_budget and must_count >= 5 and budget.willing_to_phase in {"no", "not_sure"}:
        warnings.append(
            f"Selected budget range ({budget.approximate_budget}) may require prioritizing the core workflow first or enabling phased delivery."
        )

    if budget.essential_over_optional == "yes" and must_count >= 6:
        warnings.append(
            "You indicated essential features take priority over optional ones, yet almost every feature is marked Must Have—reviewing top 3-4 Must Haves will keep v1 focused."
        )

    if need_info_count >= 2:
        warnings.append(
            f"{need_info_count} proposed features are marked 'Need More Information'—clarifying these will prevent scope surprises."
        )

    return warnings


class ReanalysisService:
    """
    Processes submitted Client Clarification Portal responses, preserves original
    client request as a distinct evidence source, updates requirements/decisions/
    contradictions/questions, and regenerates the structured project brief.
    """

    def __init__(self, gemini_service: GeminiService | None = None):
        self.gemini = gemini_service or GeminiService()

    def apply_submission_and_reanalyze(
        self,
        *,
        brief_record: BriefRecord,
        invitation: ClientInvitationRecord,
        payload: ClientPortalSubmitRequest,
        mode: Literal["auto", "demo", "gemini"] = "auto",
    ) -> tuple[ProjectBriefSchema, list[str]]:
        # Build lookup of questions & formatted answers
        q_by_id = {q.id: q for q in invitation.questions}
        formatted_answers: list[tuple[str, str, str | None, str]] = []
        # tuple: (category, prompt, linked_requirement_id, answer_summary)

        for resp in payload.responses:
            q_rec = q_by_id.get(resp.question_id)
            if q_rec is None:
                continue
            parts: list[str] = []
            if resp.selected_options:
                parts.append(", ".join(resp.selected_options))
            if resp.other_text and resp.other_text.strip():
                parts.append(f"Other: {resp.other_text.strip()}")
            english_voice = getattr(resp, "english_translation", None)
            orig_voice = getattr(resp, "original_transcript", None)
            voice_conf = getattr(resp, "transcript_confidence", None)
            effective_text = (
                english_voice.strip()
                if english_voice and english_voice.strip()
                else (resp.text_answer.strip() if resp.text_answer and resp.text_answer.strip() else "")
            )
            if effective_text:
                if voice_conf == "unclear":
                    parts.append(f"[UNCLEAR VOICE TRANSCRIPT - DO NOT AUTO-CONFIRM]: {effective_text}")
                elif orig_voice and orig_voice.strip() and orig_voice.strip() != effective_text:
                    parts.append(f"{effective_text} (Original {getattr(resp, 'detected_language', 'voice')}: {orig_voice.strip()})")
                else:
                    parts.append(effective_text)
            ans_text = " | ".join(parts).strip()
            if ans_text:
                formatted_answers.append(
                    (q_rec.category, q_rec.prompt, q_rec.linked_requirement_id, ans_text)
                )

        # Map feature priorities
        prio_pairs: list[tuple[str, str]] = []
        fp_by_id = {fp.id: fp for fp in invitation.feature_priorities}
        prio_by_req_id: dict[str, str] = {}
        for fp_sub in payload.feature_priorities:
            fp_rec = fp_by_id.get(fp_sub.id)
            if fp_rec:
                prio_pairs.append((fp_rec.feature_title, fp_sub.client_priority))
                if fp_rec.requirement_id:
                    prio_by_req_id[fp_rec.requirement_id] = fp_sub.client_priority

        for add_f in payload.additional_features:
            prio_pairs.append((add_f.feature_title, add_f.client_priority))

        mismatch_warnings = detect_budget_and_scope_mismatches(
            feature_priorities=prio_pairs,
            budget=payload.budget_preference,
        )

        # Deterministic/AI reanalysis preserving original raw_client_request
        use_gemini = mode == "gemini" or (
            mode == "auto" and self.gemini.settings.is_gemini_configured
        )

        if use_gemini:
            try:
                self._apply_gemini_reanalysis(
                    brief_record=brief_record,
                    invitation=invitation,
                    payload=payload,
                    formatted_answers=formatted_answers,
                    prio_by_req_id=prio_by_req_id,
                    mismatch_warnings=mismatch_warnings,
                )
            except (GeminiUnavailableError, GeminiAPIError):
                if mode == "gemini":
                    raise
                self._apply_deterministic_reanalysis(
                    brief_record=brief_record,
                    invitation=invitation,
                    payload=payload,
                    formatted_answers=formatted_answers,
                    prio_by_req_id=prio_by_req_id,
                    mismatch_warnings=mismatch_warnings,
                )
        else:
            self._apply_deterministic_reanalysis(
                brief_record=brief_record,
                invitation=invitation,
                payload=payload,
                formatted_answers=formatted_answers,
                prio_by_req_id=prio_by_req_id,
                mismatch_warnings=mismatch_warnings,
            )

        # Run requirement-level Clarity Loop evaluation (evaluating relevance, vagueness, conflicts, and evidence)
        ClarityLoopService(self.gemini).evaluate_submission(
            brief_record=brief_record,
            invitation=invitation,
            responses_override=payload.responses,
            feature_priorities_override=payload.feature_priorities,
            budget_preference=payload.budget_preference,
            mode=mode,
        )

        # Regenerate final brief after Clarity Loop requirement statuses settle
        schema_post = brief_record_to_schema(brief_record)
        updated_fb = build_final_brief(
            name=schema_post.name,
            client_name=schema_post.client_name,
            project_context=schema_post.project_context,
            requirements=schema_post.requirements,
            decisions=schema_post.decisions,
        )
        if mismatch_warnings:
            for w in mismatch_warnings:
                if w not in updated_fb.assumptions_and_limitations:
                    updated_fb.assumptions_and_limitations.append(w)
        brief_record.final_brief_json = updated_fb.model_dump(by_alias=True)

        # Update brief metadata & status
        # An undecided client answer ("Not sure yet", blank) must not replace a budget or
        # deadline the freelancer already recorded for the project.
        brief_record.target_deadline = (
            _decided_value(payload.budget_preference.preferred_timeline) or brief_record.target_deadline
        )
        brief_record.budget_range = (
            _decided_value(payload.budget_preference.approximate_budget) or brief_record.budget_range
        )
        brief_record.updated_at = _now_iso()

        schema = brief_record_to_schema(brief_record)
        scores = ScoringService.calculate_scores(schema)
        if scores.open_decisions_count == 0 and scores.unresolved_risks_count == 0 and scores.readiness_score >= 80:
            brief_record.status = "ready"
        elif scores.open_decisions_count > 0 or scores.unresolved_risks_count > 0:
            brief_record.status = "needs_clarification"
        else:
            brief_record.status = "in_review"

        return brief_record_to_schema(brief_record), mismatch_warnings

    def _apply_deterministic_reanalysis(
        self,
        *,
        brief_record: BriefRecord,
        invitation: ClientInvitationRecord,
        payload: ClientPortalSubmitRequest,
        formatted_answers: list[tuple[str, str, str | None, str]],
        prio_by_req_id: dict[str, str],
        mismatch_warnings: list[str],
    ) -> None:
        bucket_map = {
            "must_have": "must_have",
            "should_have": "should_have",
            "could_have": "could_have",
            "need_more_info": "needs_clarification",
        }
        not_needed_titles: list[str] = []

        # 1. Update requirements from feature priorities & linked questionnaire answers
        answers_by_req_id = {
            req_id: (cat, prompt, ans)
            for cat, prompt, req_id, ans in formatted_answers
            if req_id
        }

        for req in list(brief_record.requirements):
            chosen_prio = prio_by_req_id.get(req.id)
            if chosen_prio == "not_needed":
                not_needed_titles.append(req.title)
                req.scope_bucket = "could_have"
                req.explanation = f"[Marked Not Needed by Client] {req.explanation}"
                continue

            if chosen_prio and chosen_prio in bucket_map:
                req.scope_bucket = bucket_map[chosen_prio]

            linked_ans = answers_by_req_id.get(req.id)
            if linked_ans:
                cat, _prompt, ans = linked_ans
                ans_norm = ans.strip().lower()
                is_uncertain = (
                    "not sure yet" in ans_norm
                    or chosen_prio == "need_more_info"
                    or ans_norm in VAGUE_PHRASES
                    or len(ans_norm) < 8
                )
                if is_uncertain:
                    req.category = "unclear"
                    req.verification_status = "needs_review"
                else:
                    req.category = "confirmed"
                    req.verification_status = "confirmed"
                    # Preserve original_request quote if it exists; otherwise cite questionnaire
                    if not req.source_evidence or req.evidence_source == "client_questionnaire":
                        req.source_evidence = f"Client Questionnaire ({cat}): {ans}"
                        req.evidence_source = "client_questionnaire"
                    else:
                        # Keep original quote intact and add a separate questionnaire evidence record!
                        brief_record.evidence.append(
                            EvidenceRecord(
                                id=_uid("ev"),
                                brief_id=brief_record.id,
                                requirement_id=req.id,
                                requirement_title=req.title,
                                quote=f"Client Questionnaire ({cat}): {ans}",
                                start_index=None,
                                end_index=None,
                                verification_status="verified",
                                evidence_source="client_questionnaire",
                                note="Confirmed via Client Clarification Portal (original request preserved separately).",
                            )
                        )

        # Ensure every newly questionnaire-confirmed requirement has an evidence span
        existing_q_ev_reqs = {
            ev.requirement_id
            for ev in brief_record.evidence
            if getattr(ev, "evidence_source", "original_request") == "client_questionnaire"
        }
        for req in brief_record.requirements:
            if (
                getattr(req, "evidence_source", "original_request") == "client_questionnaire"
                and req.id not in existing_q_ev_reqs
            ):
                brief_record.evidence.append(
                    EvidenceRecord(
                        id=_uid("ev"),
                        brief_id=brief_record.id,
                        requirement_id=req.id,
                        requirement_title=req.title,
                        quote=req.source_evidence or "Confirmed via Client Questionnaire",
                        start_index=None,
                        end_index=None,
                        verification_status="verified",
                        evidence_source="client_questionnaire",
                        note="Collected directly from Client Clarification Portal submission.",
                    )
                )

        # 2. Add client-selected AI-suggested features & client-added features
        fp_by_id = {fp.id: fp for fp in invitation.feature_priorities}
        existing_req_titles = {r.title.lower() for r in brief_record.requirements}

        for fp_sub in payload.feature_priorities:
            fp_rec = fp_by_id.get(fp_sub.id)
            if (
                fp_rec
                and fp_rec.origin == "ai_suggested"
                and fp_sub.client_priority in {"must_have", "should_have", "could_have"}
                and fp_rec.feature_title.lower() not in existing_req_titles
            ):
                new_id = _uid("req")
                quote = f"Client Questionnaire Feature Selection: Marked '{fp_sub.client_priority.replace('_', ' ').title()}'"
                brief_record.requirements.append(
                    RequirementRecord(
                        id=new_id,
                        brief_id=brief_record.id,
                        position=len(brief_record.requirements),
                        requirement_code=next_requirement_code(
                            effective_requirement_codes(brief_record.requirements), len(brief_record.requirements)
                        ),
                        title=fp_rec.feature_title,
                        explanation=fp_rec.feature_description,
                        category="confirmed",
                        source_evidence=quote,
                        evidence_source="client_questionnaire",
                        verification_status="confirmed",
                        impact_level="medium",
                        scope_bucket=bucket_map[fp_sub.client_priority],
                        dependencies_json=[],
                        origin="client_stated",
                    )
                )
                brief_record.evidence.append(
                    EvidenceRecord(
                        id=_uid("ev"),
                        brief_id=brief_record.id,
                        requirement_id=new_id,
                        requirement_title=fp_rec.feature_title,
                        quote=quote,
                        start_index=None,
                        end_index=None,
                        verification_status="verified",
                        evidence_source="client_questionnaire",
                        note="Client opted into suggested feature via portal.",
                    )
                )

        for add_f in payload.additional_features:
            if add_f.feature_title.lower() in existing_req_titles:
                continue
            new_id = _uid("req")
            cat = "unclear" if add_f.client_priority == "need_more_info" else "confirmed"
            quote = f"Client Questionnaire Addition: {add_f.feature_title}"
            brief_record.requirements.append(
                RequirementRecord(
                    id=new_id,
                    brief_id=brief_record.id,
                    position=len(brief_record.requirements),
                    requirement_code=next_requirement_code(
                        effective_requirement_codes(brief_record.requirements), len(brief_record.requirements)
                    ),
                    title=add_f.feature_title,
                    explanation=add_f.feature_description or "Requested by client in onboarding portal.",
                    category=cat,
                    source_evidence=quote,
                    evidence_source="client_questionnaire",
                    verification_status="confirmed" if cat == "confirmed" else "needs_review",
                    impact_level="medium",
                    scope_bucket=bucket_map.get(add_f.client_priority, "should_have"),
                    dependencies_json=[],
                    origin="client_stated",
                )
            )
            brief_record.evidence.append(
                EvidenceRecord(
                    id=_uid("ev"),
                    brief_id=brief_record.id,
                    requirement_id=new_id,
                    requirement_title=add_f.feature_title,
                    quote=quote,
                    start_index=None,
                    end_index=None,
                    verification_status="verified" if cat == "confirmed" else "partial",
                    evidence_source="client_questionnaire",
                    note="Added by client in Clarification Portal.",
                )
            )

        # 3. Resolve existing brief questions & matching decisions when client gave a decisive answer
        for bq in brief_record.questions:
            if bq.status == "answered":
                continue
            for cat, prompt, _req_id, ans in formatted_answers:
                if bq.question.lower()[:32] in prompt.lower() or prompt.lower()[:32] in bq.question.lower():
                    if "not sure yet" not in ans.lower():
                        bq.status = "answered"
                        bq.confirmed_answer = ans
                    break

        for dec in brief_record.decisions:
            if dec.status != "open":
                continue
            dec_words = set(dec.title.lower().split()) - {"confirm", "clarify", "define", "the", "and", "vs."}
            for cat, prompt, _req_id, ans in formatted_answers:
                if "not sure yet" in ans.lower():
                    continue
                prompt_words = set(prompt.lower().split())
                if len(dec_words & prompt_words) >= 2 or cat in dec.affected_component.lower():
                    dec.status = "answered"
                    dec.resolved_answer = f"Client Questionnaire ({cat}): {ans}"
                    break

        # 4. Detect conflicting answers & budget/scope mismatches as risks
        raw_lower = brief_record.raw_client_request.lower()
        for cat, prompt, _req_id, ans in formatted_answers:
            ans_lower = ans.lower()
            if "defer to phase 2" in ans_lower and ("must" in raw_lower or "live" in raw_lower):
                pass
            if ("no" in ans_lower or "not applicable" in ans_lower) and cat == "authentication" and "login" in raw_lower:
                brief_record.risks.append(
                    RiskRecord(
                        id=_uid("risk"),
                        brief_id=brief_record.id,
                        title="Conflict: Login Mentioned in Original Request vs. Questionnaire",
                        description="Original request referenced login/accounts, while questionnaire response marked authentication Not Applicable.",
                        kind="contradiction",
                        severity="high",
                        source_evidence_a="Original request login/account requirement",
                        source_evidence_b=f"Questionnaire ({prompt}): {ans}",
                        affected_requirements_json=[],
                        resolved=False,
                    )
                )

        if mismatch_warnings:
            brief_record.risks.append(
                RiskRecord(
                    id=_uid("risk"),
                    brief_id=brief_record.id,
                    title="Budget, Timeline & Priority Mismatch Detected",
                    description=" | ".join(mismatch_warnings),
                    kind="scope_risk",
                    severity="high",
                    source_evidence_a=f"Budget: {payload.budget_preference.approximate_budget} ({payload.budget_preference.budget_flexibility})",
                    source_evidence_b=f"Timeline: {payload.budget_preference.preferred_timeline} · Phasing: {payload.budget_preference.willing_to_phase}",
                    affected_requirements_json=[],
                    resolved=False,
                )
            )

        # 5. Follow-up questions ONLY when client answered 'Not sure yet' or Need More Info
        existing_q_prompts = {q.question.lower() for q in brief_record.questions}
        for _cat, prompt, _req_id, ans in formatted_answers:
            if "not sure yet" in ans.lower():
                follow_up = f"Follow-up on '{prompt}' (client selected 'Not sure yet'): can we schedule a 10-minute alignment call?"
                if follow_up.lower() not in existing_q_prompts:
                    brief_record.questions.append(
                        QuestionRecord(
                            id=_uid("q"),
                            brief_id=brief_record.id,
                            question=follow_up,
                            why_it_matters="Client indicated uncertainty in the Clarification Portal.",
                            affected_requirement=prompt[:80],
                            priority="medium",
                            suggested_choices_json=["Discuss on kickoff call", "Use studio recommended default"],
                            status="pending",
                        )
                    )

        # 6. Regenerate updated Final Brief
        schema_now = brief_record_to_schema(brief_record)
        updated_fb = build_final_brief(
            name=schema_now.name,
            client_name=schema_now.client_name,
            project_context=schema_now.project_context,
            requirements=schema_now.requirements,
            decisions=schema_now.decisions,
        )
        if not_needed_titles:
            updated_fb.out_of_scope.extend(
                [f"Excluded by client in questionnaire: {t}" for t in not_needed_titles]
            )
        if mismatch_warnings:
            updated_fb.assumptions_and_limitations.extend(mismatch_warnings)
        brief_record.final_brief_json = updated_fb.model_dump(by_alias=True)

    def _apply_gemini_reanalysis(
        self,
        *,
        brief_record: BriefRecord,
        invitation: ClientInvitationRecord,
        payload: ClientPortalSubmitRequest,
        formatted_answers: list[tuple[str, str, str | None, str]],
        prio_by_req_id: dict[str, str],
        mismatch_warnings: list[str],
    ) -> None:
        schema_now = brief_record_to_schema(brief_record)
        req_text = "\n".join(
            f"- [{r.category.upper()}] {r.title}: {r.explanation} (Evidence: {r.source_evidence})"
            for r in schema_now.requirements
        )
        ans_text = "\n".join(
            f"- [{cat}] {prompt} => {ans}" for cat, prompt, _rid, ans in formatted_answers
        )
        fp_by_id = {fp.id: fp for fp in invitation.feature_priorities}
        prio_lines = [
            f"- {fp_by_id[s.id].feature_title}: {s.client_priority}"
            for s in payload.feature_priorities
            if s.id in fp_by_id
        ] + [f"- [Client Added] {a.feature_title}: {a.client_priority}" for a in payload.additional_features]
        budget_text = (
            f"Budget: {payload.budget_preference.approximate_budget} "
            f"(Flexibility: {payload.budget_preference.budget_flexibility}), "
            f"Timeline: {payload.budget_preference.preferred_timeline}, "
            f"Willing to phase: {payload.budget_preference.willing_to_phase}, "
            f"Essential over optional: {payload.budget_preference.essential_over_optional}"
        )

        ai_out = self.gemini.reanalyze_with_responses(
            project_name=brief_record.name,
            client_name=brief_record.client_name,
            raw_client_request=brief_record.raw_client_request,
            current_requirements_text=req_text,
            questionnaire_answers_text=ans_text,
            feature_priorities_text="\n".join(prio_lines),
            budget_text=budget_text,
        )

        # Keep deterministic priority/question resolution, then merge Gemini updates with evidence verification
        self._apply_deterministic_reanalysis(
            brief_record=brief_record,
            invitation=invitation,
            payload=payload,
            formatted_answers=formatted_answers,
            prio_by_req_id=prio_by_req_id,
            mismatch_warnings=mismatch_warnings + ai_out.budget_mismatch_warnings,
        )

        # Verify any new requirements or risks returned by Gemini
        existing_titles = {r.title.lower() for r in brief_record.requirements}
        combined_sources = brief_record.raw_client_request + "\n" + "\n".join(ans for _, _, _, ans in formatted_answers)
        for item in ai_out.updated_requirements:
            if item.title.lower() in existing_titles:
                continue
            _, _, found_raw = find_quote_span(brief_record.raw_client_request, item.source_evidence)
            in_answers = bool(item.source_evidence) and any(
                item.source_evidence.lower() in ans.lower() or ans.lower() in item.source_evidence.lower()
                for _, _, _, ans in formatted_answers
            )
            fabricated = detect_fabricated_specifics(f"{item.title} {item.explanation}", combined_sources)
            ev_source = "original_request" if found_raw else ("client_questionnaire" if in_answers else "original_request")
            verified = (found_raw or in_answers) and not fabricated
            cat = item.category if (item.category != "confirmed" or verified) else "unclear"
            new_id = _uid("req")
            brief_record.requirements.append(
                RequirementRecord(
                    id=new_id,
                    brief_id=brief_record.id,
                    position=len(brief_record.requirements),
                    requirement_code=next_requirement_code(
                        effective_requirement_codes(brief_record.requirements), len(brief_record.requirements)
                    ),
                    title=item.title,
                    explanation=item.explanation,
                    category=cat,
                    source_evidence=item.source_evidence,
                    evidence_source=ev_source,
                    verification_status="confirmed" if (cat == "confirmed" and verified) else "needs_review",
                    impact_level=item.impact_level,
                    scope_bucket=item.scope_bucket,
                    dependencies_json=[],
                    origin="ai_inferred" if fabricated else "client_stated",
                    verification_details_json={
                        "quoteVerified": found_raw or in_answers,
                        "semanticSupport": "weak" if fabricated else ("strong" if verified else "none"),
                        "fabricatedSpecificsFlagged": fabricated,
                        "downgradedFromConfirmed": item.category == "confirmed" and cat != "confirmed",
                        "originType": "ai_suggestion" if not verified else "client_fact",
                    },
                )
            )
            brief_record.evidence.append(
                EvidenceRecord(
                    id=_uid("ev"),
                    brief_id=brief_record.id,
                    requirement_id=new_id,
                    requirement_title=item.title,
                    quote=item.source_evidence or "No direct quote found",
                    start_index=None,
                    end_index=None,
                    verification_status="verified" if verified else "unverified",
                    evidence_source=ev_source,
                )
            )

        for rk in ai_out.new_contradictions_or_risks:
            ev_a = rk.source_evidence_a if (rk.source_evidence_a and find_quote_span(combined_sources, rk.source_evidence_a)[2]) else None
            ev_b = rk.source_evidence_b if (rk.source_evidence_b and find_quote_span(combined_sources, rk.source_evidence_b)[2]) else None
            brief_record.risks.append(
                RiskRecord(
                    id=_uid("risk"),
                    brief_id=brief_record.id,
                    title=rk.title,
                    description=rk.description,
                    kind=rk.kind,
                    severity=rk.severity,
                    source_evidence_a=ev_a,
                    source_evidence_b=ev_b,
                    affected_requirements_json=[],
                    resolved=False,
                )
            )
