import re
from typing import Iterable, Optional

from ..models import (
    BriefMemoryApplicationRecord,
    BriefRecord,
    ClientInvitationRecord,
    ClientMemoryRecord,
    DecisionRecord,
    EvidenceRecord,
    MeetingRecord,
    QuestionRecord,
    RequirementRecord,
    RiskRecord,
    ScenarioRecord,
)
from ..schemas import (
    BriefMemoryApplicationSchema,
    BriefVerificationSummarySchema,
    BudgetPreferenceSchema,
    ClientInvitationSummarySchema,
    ClientMemorySchema,
    ClientQuestionResponseSchema,
    ClientQuestionSchema,
    EvidenceSpanSchema,
    FeaturePrioritySchema,
    FinalBriefContentSchema,
    InvitationAuditLogSchema,
    MeetingAttendeeSchema,
    MeetingSchema,
    ProjectBriefSchema,
    QuestionnaireQuestionSchema,
    QuestionOptionSchema,
    RequirementItemSchema,
    RequirementVerificationDetailSchema,
    RiskContradictionSchema,
    ScopeScenarioSchema,
    UnresolvedDecisionSchema,
)


def next_requirement_code(taken_codes: Iterable[Optional[str]], position: int) -> str:
    """
    Stable BR-XXX code for a requirement created at `position`. Prefers BR-{position+1} (the code the app
    shows for an uncoded requirement) and otherwise the next number not used by any code in `taken_codes`,
    so a brief never ends up with two requirements sharing one code.
    """
    taken = {str(c).strip().upper() for c in taken_codes if c and str(c).strip()}
    preferred = f"BR-{position + 1:03d}"
    if preferred not in taken:
        return preferred
    nums = [int(c[3:]) for c in taken if re.fullmatch(r"BR-\d+", c)]
    n = max([position + 1, *nums]) + 1
    while f"BR-{n:03d}" in taken:
        n += 1
    return f"BR-{n:03d}"


def effective_requirement_codes(requirements: Iterable[RequirementRecord]) -> list[str]:
    """Codes as displayed for existing requirements (uncoded legacy rows show BR-{position+1})."""
    return [r.requirement_code or f"BR-{(r.position or 0) + 1:03d}" for r in requirements]


def brief_record_to_schema(record: BriefRecord) -> ProjectBriefSchema:
    raw_summary = getattr(record, "verification_summary_json", None)
    return ProjectBriefSchema(
        id=record.id,
        name=record.name,
        client_id=getattr(record, "client_id", None),
        client_name=record.client_name,
        client_email=getattr(record, "client_email", None),
        created_at=record.created_at,
        updated_at=record.updated_at,
        status=record.status,  # type: ignore[arg-type]
        is_demo=record.is_demo,
        analysis_mode=record.analysis_mode,  # type: ignore[arg-type]
        raw_client_request=record.raw_client_request,
        project_context=record.project_context,
        target_deadline=record.target_deadline,
        budget_range=record.budget_range,
        requirements=[
            RequirementItemSchema(
                id=r.id,
                requirement_code=getattr(r, "requirement_code", None) or f"BR-{r.position + 1:03d}",
                title=r.title,
                explanation=r.explanation,
                category=r.category,  # type: ignore[arg-type]
                source_evidence=r.source_evidence,
                evidence_source=getattr(r, "evidence_source", "original_request") or "original_request",  # type: ignore[arg-type]
                verification_status=r.verification_status,  # type: ignore[arg-type]
                impact_level=r.impact_level,  # type: ignore[arg-type]
                scope_bucket=r.scope_bucket,  # type: ignore[arg-type]
                dependencies=list(r.dependencies_json or []),
                origin=r.origin,  # type: ignore[arg-type]
                verification_details=(
                    RequirementVerificationDetailSchema.model_validate(r.verification_details_json)
                    if getattr(r, "verification_details_json", None)
                    else None
                ),
                created_at=getattr(r, "created_at", None) or record.created_at,
                updated_at=getattr(r, "updated_at", None) or record.updated_at,
                confirmation_history=list(getattr(r, "confirmation_history_json", None) or []),
            )
            for idx_unused, r in enumerate(record.requirements)
        ],
        risks=[
            RiskContradictionSchema(
                id=rk.id,
                title=rk.title,
                description=rk.description,
                kind=rk.kind,  # type: ignore[arg-type]
                severity=rk.severity,  # type: ignore[arg-type]
                source_evidence_a=rk.source_evidence_a,
                source_evidence_b=rk.source_evidence_b,
                affected_requirements=list(rk.affected_requirements_json or []),
                resolved=rk.resolved,
            )
            for rk in record.risks
        ],
        evidence=[
            EvidenceSpanSchema(
                id=ev.id,
                requirement_id=ev.requirement_id,
                requirement_title=ev.requirement_title,
                quote=ev.quote,
                start_index=ev.start_index,
                end_index=ev.end_index,
                verification_status=ev.verification_status,  # type: ignore[arg-type]
                evidence_source=getattr(ev, "evidence_source", "original_request") or "original_request",  # type: ignore[arg-type]
                note=ev.note,
            )
            for ev in record.evidence
        ],
        decisions=[
            UnresolvedDecisionSchema(
                id=d.id,
                title=d.title,
                description=d.description,
                impact_level=d.impact_level,  # type: ignore[arg-type]
                dependency_count=d.dependency_count,
                urgency=d.urgency,  # type: ignore[arg-type]
                status=d.status,  # type: ignore[arg-type]
                affected_component=d.affected_component,
                recommended_action=d.recommended_action,
                resolved_answer=d.resolved_answer,
            )
            for d in record.decisions
        ],
        questions=[
            ClientQuestionSchema(
                id=q.id,
                question=q.question,
                why_it_matters=q.why_it_matters,
                affected_requirement=q.affected_requirement,
                priority=q.priority,  # type: ignore[arg-type]
                suggested_choices=list(q.suggested_choices_json or []),
                status=q.status,  # type: ignore[arg-type]
                confirmed_answer=q.confirmed_answer,
                voice_transcript=getattr(q, "voice_transcript", None),
                source_mode=getattr(q, "source_mode", "manual") or "manual",  # type: ignore[arg-type]
            )
            for q in record.questions
        ],
        scenarios=[
            ScopeScenarioSchema(
                id=sc.id,
                title=sc.title,
                original_summary=sc.original_summary,
                proposed_change=sc.proposed_change,
                created_at=sc.created_at,
                status=sc.status,  # type: ignore[arg-type]
                added_requirements=list(sc.added_requirements_json or []),
                removed_requirements=list(sc.removed_requirements_json or []),
                modified_requirements=list(sc.modified_requirements_json or []),
                affected_components=list(sc.affected_components_json or []),
                dependencies=list(sc.dependencies_json or []),
                new_decisions_required=list(sc.new_decisions_required_json or []),
                possible_risks=list(sc.possible_risks_json or []),
                questions_for_client=list(sc.questions_for_client_json or []),
                consequence_summary=sc.consequence_summary,
                estimated_debt_delta=sc.estimated_debt_delta,
            )
            for sc in record.scenarios
        ],
        final_brief=FinalBriefContentSchema.model_validate(record.final_brief_json),
        verification_summary=(
            BriefVerificationSummarySchema.model_validate(raw_summary)
            if raw_summary
            else None
        ),
    )


def schema_to_brief_record(
    brief: ProjectBriefSchema,
    *,
    freelancer_id: str | None = None,
) -> BriefRecord:
    record = BriefRecord(
        id=brief.id,
        freelancer_id=freelancer_id,
        client_id=brief.client_id,
        name=brief.name,
        client_name=brief.client_name,
        client_email=brief.client_email,
        created_at=brief.created_at,
        updated_at=brief.updated_at,
        status=brief.status,
        is_demo=brief.is_demo,
        analysis_mode=brief.analysis_mode,
        raw_client_request=brief.raw_client_request,
        project_context=brief.project_context,
        target_deadline=brief.target_deadline,
        budget_range=brief.budget_range,
        final_brief_json=brief.final_brief.model_dump(by_alias=True),
        verification_summary_json=(
            brief.verification_summary.model_dump(by_alias=True)
            if brief.verification_summary
            else None
        ),
    )

    for idx, req in enumerate(brief.requirements):
        record.requirements.append(
            RequirementRecord(
                id=req.id,
                brief_id=brief.id,
                position=idx,
                requirement_code=req.requirement_code or f"BR-{idx + 1:03d}",
                title=req.title,
                explanation=req.explanation,
                category=req.category,
                source_evidence=req.source_evidence,
                evidence_source=req.evidence_source,
                verification_status=req.verification_status,
                impact_level=req.impact_level,
                scope_bucket=req.scope_bucket,
                dependencies_json=req.dependencies,
                origin=req.origin,
                verification_details_json=(
                    req.verification_details.model_dump(by_alias=True)
                    if req.verification_details
                    else None
                ),
                created_at=req.created_at or brief.created_at,
                updated_at=req.updated_at or brief.updated_at,
                confirmation_history_json=list(req.confirmation_history or []),
            )
        )

    for rk in brief.risks:
        record.risks.append(
            RiskRecord(
                id=rk.id,
                brief_id=brief.id,
                title=rk.title,
                description=rk.description,
                kind=rk.kind,
                severity=rk.severity,
                source_evidence_a=rk.source_evidence_a,
                source_evidence_b=rk.source_evidence_b,
                affected_requirements_json=rk.affected_requirements,
                resolved=rk.resolved,
            )
        )

    for ev in brief.evidence:
        record.evidence.append(
            EvidenceRecord(
                id=ev.id,
                brief_id=brief.id,
                requirement_id=ev.requirement_id,
                requirement_title=ev.requirement_title,
                quote=ev.quote,
                start_index=ev.start_index,
                end_index=ev.end_index,
                verification_status=ev.verification_status,
                evidence_source=ev.evidence_source,
                note=ev.note,
            )
        )

    for dec in brief.decisions:
        record.decisions.append(
            DecisionRecord(
                id=dec.id,
                brief_id=brief.id,
                title=dec.title,
                description=dec.description,
                impact_level=dec.impact_level,
                dependency_count=dec.dependency_count,
                urgency=dec.urgency,
                status=dec.status,
                affected_component=dec.affected_component,
                recommended_action=dec.recommended_action,
                resolved_answer=dec.resolved_answer,
            )
        )

    for q in brief.questions:
        record.questions.append(
            QuestionRecord(
                id=q.id,
                brief_id=brief.id,
                question=q.question,
                why_it_matters=q.why_it_matters,
                affected_requirement=q.affected_requirement,
                priority=q.priority,
                suggested_choices_json=q.suggested_choices,
                status=q.status,
                confirmed_answer=q.confirmed_answer,
                voice_transcript=q.voice_transcript,
                source_mode=q.source_mode,
            )
        )

    for sc in brief.scenarios:
        record.scenarios.append(
            ScenarioRecord(
                id=sc.id,
                brief_id=brief.id,
                title=sc.title,
                original_summary=sc.original_summary,
                proposed_change=sc.proposed_change,
                created_at=sc.created_at,
                status=sc.status,
                added_requirements_json=sc.added_requirements,
                removed_requirements_json=sc.removed_requirements,
                modified_requirements_json=sc.modified_requirements,
                affected_components_json=sc.affected_components,
                dependencies_json=sc.dependencies,
                new_decisions_required_json=sc.new_decisions_required,
                possible_risks_json=sc.possible_risks,
                questions_for_client_json=sc.questions_for_client,
                consequence_summary=sc.consequence_summary,
                estimated_debt_delta=sc.estimated_debt_delta,
            )
        )

    return record


def invitation_record_to_schema(inv: ClientInvitationRecord) -> ClientInvitationSummarySchema:
    questions = [
        QuestionnaireQuestionSchema(
            id=q.id,
            category=q.category,  # type: ignore[arg-type]
            question_type=q.question_type,  # type: ignore[arg-type]
            prompt=q.prompt,
            helper_text=q.helper_text,
            required=q.required,
            linked_requirement_id=q.linked_requirement_id,
            options=[
                QuestionOptionSchema(
                    id=opt.id,
                    label=opt.label,
                    value=opt.value,
                    is_special=opt.is_special,
                )
                for opt in q.options
            ],
        )
        for q in inv.questions
    ]

    responses = [
        ClientQuestionResponseSchema(
            question_id=r.question_id,
            selected_options=list(r.selected_options_json or []),
            other_text=r.other_text,
            text_answer=r.text_answer,
            answered_at=r.answered_at,
            input_mode=getattr(r, "input_mode", "text") or "text",  # type: ignore[arg-type]
            detected_language=getattr(r, "detected_language", None),
            preferred_language=getattr(r, "preferred_language", None),
            original_transcript=getattr(r, "original_transcript", None),
            english_translation=getattr(r, "english_translation", None),
            transcript_confidence=getattr(r, "transcript_confidence", None),  # type: ignore[arg-type]
            voice_extracted_requirement=getattr(r, "voice_extracted_requirement", None),
            user_edited_transcript=bool(getattr(r, "user_edited_transcript", False)),
        )
        for r in inv.responses
    ]

    priorities = [
        FeaturePrioritySchema(
            id=fp.id,
            requirement_id=fp.requirement_id,
            feature_title=fp.feature_title,
            feature_description=fp.feature_description,
            suggested_priority=fp.suggested_priority,  # type: ignore[arg-type]
            client_priority=fp.client_priority,  # type: ignore[arg-type]
            client_note=fp.client_note,
            origin=fp.origin,  # type: ignore[arg-type]
        )
        for fp in inv.feature_priorities
    ]

    budget = None
    if inv.budget_preference is not None:
        bp = inv.budget_preference
        budget = BudgetPreferenceSchema(
            approximate_budget=bp.approximate_budget,
            budget_flexibility=bp.budget_flexibility,  # type: ignore[arg-type]
            preferred_timeline=bp.preferred_timeline,
            willing_to_phase=bp.willing_to_phase,  # type: ignore[arg-type]
            essential_over_optional=bp.essential_over_optional,  # type: ignore[arg-type]
            additional_notes=bp.additional_notes,
            mismatch_warnings=list(bp.mismatch_warnings_json or []),
            updated_at=bp.updated_at,
        )

    total_q = len(questions)
    answered_q = len({
        r.question_id
        for r in responses
        if r.selected_options
        or (r.text_answer and r.text_answer.strip())
        or (r.english_translation and r.english_translation.strip())
        or (r.original_transcript and r.original_transcript.strip())
    })
    completion = round((answered_q / total_q) * 100) if total_q > 0 else 100

    normalized_status = (
        "pending"
        if inv.status == "active"
        else "used"
        if inv.status == "submitted"
        else inv.status
    )

    audit_logs = [
        InvitationAuditLogSchema(
            id=log.id,
            event_type=log.event_type,
            actor=log.actor,
            detail=log.detail,
            created_at=log.created_at,
        )
        for log in getattr(inv, "audit_logs", [])
    ]

    return ClientInvitationSummarySchema(
        id=inv.id,
        brief_id=inv.brief_id,
        client_name=inv.client_name,
        client_email=inv.client_email,
        token_prefix=inv.token_prefix,
        require_email_otp=inv.require_email_otp,
        otp_verified=inv.otp_verified,
        status=normalized_status,  # type: ignore[arg-type]
        developer_review_status=inv.developer_review_status,  # type: ignore[arg-type]
        created_at=inv.created_at,
        expires_at=inv.expires_at,
        submitted_at=inv.submitted_at,
        revoked_at=inv.revoked_at,
        reviewed_at=inv.reviewed_at,
        project_summary_for_client=inv.project_summary_for_client,
        total_questions=total_q,
        answered_questions=answered_q,
        completion_percent=completion,
        questions=questions,
        responses=responses,
        feature_priorities=priorities,
        budget_preference=budget,
        audit_logs=audit_logs,
        include_blueprint=bool(getattr(inv, "include_blueprint", True)),
        blueprint_id=getattr(inv, "blueprint_id", None),
        preferred_language=getattr(inv, "preferred_language", "en") or "en",  # type: ignore[arg-type]
        conversational_mode=bool(getattr(inv, "conversational_mode", False)),
    )


def memory_record_to_schema(mem: ClientMemoryRecord) -> ClientMemorySchema:
    return ClientMemorySchema(
        id=mem.id,
        client_id=mem.client_id,
        source_brief_id=mem.source_brief_id,
        source_brief_name=mem.source_brief_name,
        memory_key=mem.memory_key,
        category=mem.category,  # type: ignore[arg-type]
        title=mem.title,
        preference_value=mem.preference_value,
        summary=mem.summary,
        source_evidence=mem.source_evidence,
        status=mem.status,  # type: ignore[arg-type]
        conflicts_with_memory_id=mem.conflicts_with_memory_id,
        created_at=mem.created_at,
        updated_at=mem.updated_at,
        confirmed_at=mem.confirmed_at,
    )


def memory_app_to_schema(app_rec: BriefMemoryApplicationRecord) -> BriefMemoryApplicationSchema:
    return BriefMemoryApplicationSchema(
        id=app_rec.id,
        brief_id=app_rec.brief_id,
        client_id=app_rec.client_id,
        memory_id=app_rec.memory_id,
        decision=app_rec.decision,  # type: ignore[arg-type]
        decided_by=app_rec.decided_by,
        conflict_note=app_rec.conflict_note,
        project_override_value=app_rec.project_override_value,
        created_at=app_rec.created_at,
        updated_at=app_rec.updated_at,
        memory=memory_record_to_schema(app_rec.memory),
    )


def meeting_record_to_schema(rec: MeetingRecord) -> MeetingSchema:
    attendees = []
    for raw_att in list(rec.attendees_json or []):
        if isinstance(raw_att, dict) and raw_att.get("email"):
            attendees.append(
                MeetingAttendeeSchema(email=str(raw_att["email"]), name=raw_att.get("name"))
            )
    return MeetingSchema(
        id=rec.id,
        brief_id=rec.brief_id,
        client_id=rec.client_id,
        title=rec.title,
        agenda=rec.agenda,
        start_time=rec.start_time,
        end_time=rec.end_time,
        duration_minutes=rec.duration_minutes,
        timezone=rec.timezone,
        attendees=attendees,
        linked_question_ids=list(rec.linked_question_ids_json or []),
        linked_scenario_ids=list(rec.linked_scenario_ids_json or []),
        linked_requirement_ids=list(rec.linked_requirement_ids_json or []),
        google_event_id=rec.google_event_id,
        google_calendar_html_link=rec.google_calendar_html_link,
        meet_url=rec.meet_url,
        conference_request_id=rec.conference_request_id,
        conference_status=rec.conference_status,  # type: ignore[arg-type]
        status=rec.status,  # type: ignore[arg-type]
        auto_approved_changes=False,
        created_at=rec.created_at,
        updated_at=rec.updated_at,
        cancelled_at=rec.cancelled_at,
    )
