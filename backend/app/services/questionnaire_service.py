import uuid
from typing import Literal

from ..exceptions import GeminiAPIError, GeminiUnavailableError
from ..models import (
    FeaturePriorityRecord,
    QuestionnaireQuestionRecord,
    QuestionOptionRecord,
)
from ..schemas import ProjectBriefSchema
from .gemini_service import GeminiService


def _uid(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


def _make_options(
    question_id: str,
    labels: list[str],
    *,
    include_other: bool = True,
    include_not_sure: bool = True,
    include_not_applicable: bool = False,
) -> list[QuestionOptionRecord]:
    opts: list[QuestionOptionRecord] = []
    pos = 0
    for lbl in labels:
        opts.append(
            QuestionOptionRecord(
                id=_uid("opt"),
                question_id=question_id,
                position=pos,
                label=lbl,
                value=lbl,
                is_special=False,
            )
        )
        pos += 1
    if include_other:
        opts.append(
            QuestionOptionRecord(
                id=_uid("opt"),
                question_id=question_id,
                position=pos,
                label="Other",
                value="Other",
                is_special=True,
            )
        )
        pos += 1
    if include_not_sure:
        opts.append(
            QuestionOptionRecord(
                id=_uid("opt"),
                question_id=question_id,
                position=pos,
                label="Not sure yet",
                value="Not sure yet",
                is_special=True,
            )
        )
        pos += 1
    if include_not_applicable:
        opts.append(
            QuestionOptionRecord(
                id=_uid("opt"),
                question_id=question_id,
                position=pos,
                label="Not applicable",
                value="Not applicable",
                is_special=True,
            )
        )
    return opts


class QuestionnaireService:
    """Generates context-aware, mobile-friendly client questionnaires from an analyzed brief."""

    def __init__(self, gemini_service: GeminiService | None = None):
        self.gemini = gemini_service or GeminiService()

    def generate_for_brief(
        self,
        *,
        invitation_id: str,
        brief: ProjectBriefSchema,
        mode: Literal["auto", "demo", "gemini"] = "auto",
    ) -> tuple[str, list[QuestionnaireQuestionRecord], list[FeaturePriorityRecord]]:
        use_gemini = mode == "gemini" or (
            mode == "auto" and self.gemini.settings.is_gemini_configured
        )

        if use_gemini:
            try:
                return self._generate_with_gemini(invitation_id, brief)
            except (GeminiUnavailableError, GeminiAPIError):
                if mode == "gemini":
                    raise

        return self._generate_deterministic(invitation_id, brief)

    def _generate_with_gemini(
        self,
        invitation_id: str,
        brief: ProjectBriefSchema,
    ) -> tuple[str, list[QuestionnaireQuestionRecord], list[FeaturePriorityRecord]]:
        req_summary = "\n".join(
            f"- [{r.category.upper()}] {r.title}: {r.explanation}" for r in brief.requirements
        )
        gaps_summary = "\n".join(
            [f"- Risk/Conflict: {rk.title} — {rk.description}" for rk in brief.risks if not rk.resolved]
            + [f"- Open Decision: {d.title} — {d.description}" for d in brief.decisions if d.status == "open"]
            + [f"- Existing Question: {q.question}" for q in brief.questions if q.status != "answered"]
        )

        ai_out = self.gemini.generate_questionnaire(
            project_name=brief.name,
            client_name=brief.client_name,
            project_context=brief.project_context,
            requirements_summary=req_summary,
            gaps_summary=gaps_summary or "No major gaps flagged.",
        )

        questions: list[QuestionnaireQuestionRecord] = []
        req_by_title = {r.title.lower(): r.id for r in brief.requirements}

        for idx, q in enumerate(ai_out.questions):
            q_id = _uid("qq")
            linked_id = (
                req_by_title.get(q.linked_requirement_title.lower())
                if q.linked_requirement_title
                else None
            )
            q_rec = QuestionnaireQuestionRecord(
                id=q_id,
                invitation_id=invitation_id,
                brief_id=brief.id,
                position=idx,
                category=q.category,
                question_type=q.question_type,
                prompt=q.prompt,
                helper_text=q.helper_text,
                required=True,
                linked_requirement_id=linked_id,
            )
            opts = [
                QuestionOptionRecord(
                    id=_uid("opt"),
                    question_id=q_id,
                    position=o_idx,
                    label=opt.label,
                    value=opt.label,
                    is_special=opt.is_special,
                )
                for o_idx, opt in enumerate(q.options)
            ]
            # Ensure Not sure yet / Other exists without duplicating variants
            if q.question_type in {"single_select", "multi_select"}:
                labels_lower = [o.label.lower() for o in opts]
                if not any(lbl.startswith("other") for lbl in labels_lower):
                    opts.append(
                        QuestionOptionRecord(
                            id=_uid("opt"),
                            question_id=q_id,
                            position=len(opts),
                            label="Other",
                            value="Other",
                            is_special=True,
                        )
                    )
                if not any("not sure" in lbl for lbl in labels_lower):
                    opts.append(
                        QuestionOptionRecord(
                            id=_uid("opt"),
                            question_id=q_id,
                            position=len(opts),
                            label="Not sure yet",
                            value="Not sure yet",
                            is_special=True,
                        )
                    )
            q_rec.options = opts
            questions.append(q_rec)

        features = self._build_feature_priorities(invitation_id, brief, ai_out.suggested_features)
        return ai_out.project_summary_for_client, questions, features

    def _generate_deterministic(
        self,
        invitation_id: str,
        brief: ProjectBriefSchema,
    ) -> tuple[str, list[QuestionnaireQuestionRecord], list[FeaturePriorityRecord]]:
        raw_lower = brief.raw_client_request.lower()
        questions: list[QuestionnaireQuestionRecord] = []
        pos = 0

        def add_q(
            *,
            category: str,
            q_type: Literal["single_select", "multi_select", "text"],
            prompt: str,
            helper_text: str,
            options: list[str],
            linked_req_id: str | None = None,
            include_other: bool = True,
            include_not_sure: bool = True,
            include_na: bool = False,
        ) -> None:
            nonlocal pos
            q_id = _uid("qq")
            rec = QuestionnaireQuestionRecord(
                id=q_id,
                invitation_id=invitation_id,
                brief_id=brief.id,
                position=pos,
                category=category,
                question_type=q_type,
                prompt=prompt,
                helper_text=helper_text,
                required=q_type != "text",
                linked_requirement_id=linked_req_id,
            )
            if q_type != "text":
                rec.options = _make_options(
                    q_id,
                    options,
                    include_other=include_other,
                    include_not_sure=include_not_sure,
                    include_not_applicable=include_na,
                )
            questions.append(rec)
            pos += 1

        # 1. Project Objectives (always relevant)
        add_q(
            category="objectives",
            q_type="single_select",
            prompt=f"What is your primary goal for launching {brief.name}?",
            helper_text="Helps us prioritize the highest-value workflows for your first release.",
            options=[
                "Replace manual spreadsheets / email workflows",
                "Improve customer / user self-service experience",
                "Launch an MVP quickly to validate demand",
                "Automate internal team operations & reporting",
            ],
        )

        # 2. Convert unresolved brief questions into client-friendly multiple-choice questions
        req_by_title = {r.title.lower(): r.id for r in brief.requirements}
        for bq in brief.questions:
            if bq.status == "answered":
                continue
            aff_low = bq.affected_requirement.lower()
            linked_id = req_by_title.get(aff_low) or next(
                (
                    r.id
                    for r in brief.requirements
                    if aff_low in r.title.lower() or r.title.lower() in aff_low
                ),
                None,
            )
            q_lower = bq.question.lower()
            cat = "project_specific"
            if any(k in q_lower for k in ["login", "sso", "auth", "role", "password"]):
                cat = "authentication"
            elif any(k in q_lower for k in ["stripe", "payment", "invoice", "net-30", "deposit", "billing"]):
                cat = "payments"
            elif any(k in q_lower for k in ["quickbooks", "ehr", "calendar", "slack", "courier", "csv", "api", "erp"]):
                cat = "integrations"
            elif any(k in q_lower for k in ["launch", "deadline", "timeline", "week", "date"]):
                cat = "delivery"
            elif any(k in q_lower for k in ["map", "tracking", "dashboard", "intake", "quote", "booking"]):
                cat = "functionality"

            choices = bq.suggested_choices or [
                "Include in first release (v1)",
                "Start with a simplified workflow in v1",
                "Defer to Phase 2",
            ]
            add_q(
                category=cat,
                q_type="single_select",
                prompt=bq.question,
                helper_text=bq.why_it_matters,
                options=choices,
                linked_req_id=linked_id,
                include_other=True,
                include_not_sure=True,
            )

        # 3. Context-aware checks for design & content responsibilities
        add_q(
            category="design",
            q_type="single_select",
            prompt="What design direction fits your brand best for this project?",
            helper_text="Determines UI styling and whether existing brand guidelines are ready.",
            options=[
                "Clean, minimal modern SaaS look using our existing brand logo & colors",
                "Match our current website / marketing style",
                "Recommend a clean, professional layout from scratch",
            ],
        )

        add_q(
            category="content",
            q_type="multi_select",
            prompt="Which materials or assets will your team provide before build starts?",
            helper_text="Select all items your team already has or can supply.",
            options=[
                "Logo, brand colors & typography",
                "Sample spreadsheets, CSVs, or existing forms",
                "Legal terms, consent forms, or policy copy",
                "Product/service catalog or pricing data",
            ],
            include_other=True,
            include_not_sure=True,
            include_na=True,
        )

        # 4. Authentication if not already covered by brief questions
        if not any(q.category == "authentication" for q in questions):
            auth_needed = any(k in raw_lower for k in ["login", "account", "admin", "sso", "role", "portal"])
            if auth_needed:
                add_q(
                    category="authentication",
                    q_type="single_select",
                    prompt="How should users sign in to the application?",
                    helper_text="Let us know your preferred authentication experience.",
                    options=[
                        "Email & password",
                        "Passwordless magic email link / SMS code",
                        "Google / Microsoft Single Sign-On (SSO)",
                    ],
                    include_na=False,
                )

        # 5. Delivery & Launch expectations if not already covered
        if not any(q.category == "delivery" for q in questions):
            add_q(
                category="delivery",
                q_type="single_select",
                prompt="How would you prefer to handle rollout and user onboarding?",
                helper_text="Helps plan staging, pilot testing, and launch milestones.",
                options=[
                    "Pilot launch with a small internal or VIP group first",
                    "Full launch to all users at once",
                    "Phased rollout by feature set",
                ],
            )

        # 6. Optional open context
        add_q(
            category="project_specific",
            q_type="text",
            prompt="Anything else we should know about your users, workflow constraints, or launch goals?",
            helper_text="Optional — leave blank if the options above cover everything.",
            options=[],
        )

        features = self._build_feature_priorities(invitation_id, brief, [])
        client_summary = (
            brief.project_context
            or brief.final_brief.project_overview
            or f"Quick onboarding questionnaire to confirm priorities, workflows, and launch preferences for {brief.name}."
        )
        return client_summary, questions, features

    def _build_feature_priorities(
        self,
        invitation_id: str,
        brief: ProjectBriefSchema,
        ai_suggestions: list,
    ) -> list[FeaturePriorityRecord]:
        records: list[FeaturePriorityRecord] = []
        bucket_map = {
            "must_have": "must_have",
            "should_have": "should_have",
            "could_have": "could_have",
            "needs_clarification": "need_more_info",
        }
        seen_titles: set[str] = set()
        pos = 0

        for req in brief.requirements:
            if req.category == "missing":
                continue
            seen_titles.add(req.title.lower())
            records.append(
                FeaturePriorityRecord(
                    id=_uid("fp"),
                    invitation_id=invitation_id,
                    position=pos,
                    requirement_id=req.id,
                    feature_title=req.title,
                    feature_description=req.explanation,
                    suggested_priority=bucket_map.get(req.scope_bucket, "should_have"),
                    client_priority=None,
                    origin="extracted",
                )
            )
            pos += 1

        for sug in ai_suggestions:
            if sug.feature_title.lower() in seen_titles:
                continue
            seen_titles.add(sug.feature_title.lower())
            records.append(
                FeaturePriorityRecord(
                    id=_uid("fp"),
                    invitation_id=invitation_id,
                    position=pos,
                    requirement_id=None,
                    feature_title=sug.feature_title,
                    feature_description=sug.feature_description,
                    suggested_priority=sug.suggested_priority,
                    client_priority=None,
                    origin="ai_suggested",
                )
            )
            pos += 1

        # Add 1 helpful contextual suggestion in Demo Mode if none came from AI
        if not ai_suggestions and len(records) < 8:
            records.append(
                FeaturePriorityRecord(
                    id=_uid("fp"),
                    invitation_id=invitation_id,
                    position=pos,
                    requirement_id=None,
                    feature_title="Admin Audit Log & Activity History",
                    feature_description="Track who edited records, approved requests, or exported reports.",
                    suggested_priority="could_have",
                    client_priority=None,
                    origin="ai_suggested",
                )
            )

        return records
