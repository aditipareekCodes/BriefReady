import re
import uuid
from datetime import datetime, timezone
from typing import Optional

from ..exceptions import GeminiAPIError, GeminiUnavailableError
from ..schemas import (
    AnalyzeBriefRequest,
    ClientQuestionSchema,
    FinalBriefContentSchema,
    ProjectBriefSchema,
    RequirementItemSchema,
    RiskContradictionSchema,
    UnresolvedDecisionSchema,
)
from .evidence_service import EvidenceService, detect_fabricated_specifics
from .gemini_service import GeminiService
from .question_service import QuestionService
from .scoring_service import ScoringService


def _uid(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


VAGUE_MARKERS = [
    "simple",
    "fast",
    "modern",
    "intuitive",
    "scalable",
    "something like",
    "maybe",
    "later",
    "etc",
    "asap",
    "some kind of",
    "flexible",
    "smart",
    "ai-powered",
    "seamless",
    "awesome",
]


def build_final_brief(
    *,
    name: str,
    client_name: str,
    project_context: Optional[str],
    requirements: list[RequirementItemSchema],
    decisions: list[UnresolvedDecisionSchema],
    applied_client_preferences: Optional[list[str]] = None,
) -> FinalBriefContentSchema:
    # Strictly only client-verified confirmed items belong in confirmed deliverables/acceptance criteria
    confirmed = [
        r
        for r in requirements
        if r.category == "confirmed" and r.verification_status == "confirmed"
    ]
    unclear = [r for r in requirements if r.category == "unclear"]
    missing = [r for r in requirements if r.category == "missing"]

    overview = (
        (project_context or "").strip()
        or f"{name} for {client_name}, structured around {len(confirmed)} client-verified requirements and {len(unclear) + len(missing)} clarification items."
    )

    objectives = [f"Deliver {r.title}: {r.explanation}" for r in confirmed[:4]] or [
        f"Clarify and confirm core {name} scope with {client_name} before delivery."
    ]
    deliverables = [
        f"{r.title} ({r.scope_bucket.replace('_', ' ')})" for r in confirmed
    ] or ["Discovery & Requirement Sign-Off Package"]

    out_of_scope = [
        "Unverified suggestions or third-party integrations not explicitly confirmed by the client"
    ] + [
        f"Deferred optional candidate: {r.title}"
        for r in requirements
        if r.scope_bucket == "could_have"
    ]

    acceptance = [
        f'{r.title} backed by client quote ("{(r.source_evidence or "")[:70]}")'
        for r in confirmed
    ]

    assumptions = [
        f"Open decision: {d.title} — {d.recommended_action}"
        for d in decisions
        if d.status == "open"
    ] + [f"Missing detail: {m.title}" for m in missing] + [
        f"Unverified suggestion awaiting client confirmation: {u.title}"
        for u in unclear[:5]
    ]

    return FinalBriefContentSchema(
        project_overview=overview,
        objectives=objectives,
        deliverables=deliverables,
        out_of_scope=out_of_scope,
        acceptance_criteria=acceptance,
        assumptions_and_limitations=assumptions,
        applied_client_preferences=list(applied_client_preferences or []),
    )


class ExtractionService:
    """
    Orchestrates structured extraction from unstructured client requests using
    either Google Gemini (with Pydantic schema output) or deterministic Demo Mode,
    always followed by strict EvidenceService & QuestionService verification.
    """

    def __init__(self, gemini_service: GeminiService | None = None):
        self.gemini = gemini_service or GeminiService()

    def analyze_request(self, payload: AnalyzeBriefRequest) -> ProjectBriefSchema:
        now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
        use_gemini = payload.mode == "gemini" or (
            payload.mode == "auto" and self.gemini.settings.is_gemini_configured
        )

        if use_gemini:
            try:
                return self._run_gemini_pipeline(payload, now)
            except (GeminiUnavailableError, GeminiAPIError):
                if payload.mode == "gemini":
                    raise
                # Graceful auto-fallback to Demo Mode if key is unavailable or upstream API fails
                return self._run_demo_pipeline(payload, now)

        return self._run_demo_pipeline(payload, now)

    def _run_gemini_pipeline(self, payload: AnalyzeBriefRequest, now: str) -> ProjectBriefSchema:
        ai_out = self.gemini.extract_brief(
            name=payload.name,
            client_name=payload.client_name,
            raw_client_request=payload.raw_client_request,
            project_context=payload.project_context,
            target_deadline=payload.target_deadline,
            budget_range=payload.budget_range,
        )

        raw_reqs = [
            RequirementItemSchema(
                id=_uid("req"),
                title=item.title,
                explanation=item.explanation,
                category=item.category,
                source_evidence=item.source_evidence,
                verification_status="confirmed" if item.category == "confirmed" else "needs_review",
                impact_level=item.impact_level,
                scope_bucket=item.scope_bucket,
                dependencies=[],
                origin="client_stated" if item.category != "missing" else "ai_inferred",
            )
            for item in ai_out.requirements
        ]

        verified_reqs, evidence_spans = EvidenceService.verify_requirements(
            payload.raw_client_request, raw_reqs
        )

        raw_risks = [
            RiskContradictionSchema(
                id=_uid("risk"),
                title=r.title,
                description=r.description,
                kind=r.kind,
                severity=r.severity,
                source_evidence_a=r.source_evidence_a,
                source_evidence_b=r.source_evidence_b,
                affected_requirements=[],
                resolved=False,
            )
            for r in ai_out.risks
        ]
        risks, unverified_risks = EvidenceService.verify_risks(payload.raw_client_request, raw_risks)

        decisions = [
            UnresolvedDecisionSchema(
                id=_uid("dec"),
                title=d.title,
                description=d.description,
                impact_level=d.impact_level,
                dependency_count=max(1, d.dependency_count),
                urgency=d.urgency,
                status="open",
                affected_component=d.affected_component,
                recommended_action=d.recommended_action,
            )
            for d in ai_out.decisions
        ]

        questions = QuestionService.ensure_questions(
            verified_reqs,
            risks,
            [
                ClientQuestionSchema(
                    id=_uid("q"),
                    question=q.question,
                    why_it_matters=q.why_it_matters,
                    affected_requirement=q.affected_requirement,
                    priority=q.priority,
                    suggested_choices=q.suggested_choices,
                    status="pending",
                )
                for q in ai_out.questions
            ],
        )

        # Build final brief strictly from verified requirements + filter out hallucinated AI specifics
        safe_overview = (
            ai_out.project_overview
            if not detect_fabricated_specifics(ai_out.project_overview, payload.raw_client_request)
            else None
        )
        final_brief = build_final_brief(
            name=payload.name.strip(),
            client_name=payload.client_name.strip(),
            project_context=payload.project_context or safe_overview,
            requirements=verified_reqs,
            decisions=decisions,
        )
        verification_summary = EvidenceService.summarize_verification(verified_reqs, unverified_risks)

        brief = ProjectBriefSchema(
            id=_uid("brief"),
            name=payload.name.strip(),
            client_id=payload.client_id,
            client_name=payload.client_name.strip(),
            client_email=payload.client_email.strip().lower() if payload.client_email else None,
            created_at=now,
            updated_at=now,
            status="needs_clarification" if (decisions or risks) else "in_review",
            is_demo=False,
            analysis_mode="gemini",
            raw_client_request=payload.raw_client_request.strip(),
            project_context=payload.project_context,
            target_deadline=payload.target_deadline,
            budget_range=payload.budget_range,
            requirements=verified_reqs,
            risks=risks,
            evidence=evidence_spans,
            decisions=decisions,
            questions=questions,
            scenarios=[],
            final_brief=final_brief,
            verification_summary=verification_summary,
        )
        scores = ScoringService.calculate_scores(brief)
        if scores.open_decisions_count == 0 and scores.unresolved_risks_count == 0 and scores.readiness_score >= 80:
            brief.status = "ready"
        return brief

    def _run_demo_pipeline(self, payload: AnalyzeBriefRequest, now: str) -> ProjectBriefSchema:
        raw = payload.raw_client_request.strip()
        sentences = [
            s.strip()
            for s in re.split(r"(?<=[.!?])\s+|\n+", raw)
            if len(s.strip()) > 8
        ]
        if not sentences:
            sentences = [raw]

        raw_reqs: list[RequirementItemSchema] = []
        risks: list[RiskContradictionSchema] = []
        decisions: list[UnresolvedDecisionSchema] = []
        questions: list[ClientQuestionSchema] = []

        for idx, sentence in enumerate(sentences):
            lower = sentence.lower()
            is_vague = any(marker in lower for marker in VAGUE_MARKERS)
            short_title = (
                f"{sentence[:51].rstrip(',:;')}..." if len(sentence) > 54 else sentence
            )
            category = "unclear" if is_vague else "confirmed"
            raw_reqs.append(
                RequirementItemSchema(
                    id=_uid("req"),
                    title=f"Requirement {idx + 1}: {short_title}",
                    explanation=sentence,
                    category=category,
                    source_evidence=sentence,
                    verification_status="confirmed" if category == "confirmed" else "needs_review",
                    impact_level="high" if idx < 2 else "medium",
                    scope_bucket="must_have" if category == "confirmed" else "needs_clarification",
                    dependencies=[],
                    origin="client_stated",
                )
            )

        lower_raw = raw.lower()

        def check_missing(
            keywords: list[str],
            title: str,
            desc: str,
            question_text: str,
            choices: list[str],
            component: str,
        ) -> None:
            if not any(kw in lower_raw for kw in keywords):
                raw_reqs.append(
                    RequirementItemSchema(
                        id=_uid("req"),
                        title=title,
                        explanation=desc,
                        category="missing",
                        source_evidence=None,
                        verification_status="unverified",
                        impact_level="high",
                        scope_bucket="needs_clarification",
                        dependencies=[],
                        origin="ai_inferred",
                    )
                )
                decisions.append(
                    UnresolvedDecisionSchema(
                        id=_uid("dec"),
                        title=f"Clarify {title}",
                        description=desc,
                        impact_level="high",
                        dependency_count=2,
                        urgency="immediate",
                        status="open",
                        affected_component=component,
                        recommended_action=f"Confirm with {payload.client_name.strip()} before sprint kickoff.",
                    )
                )
                questions.append(
                    ClientQuestionSchema(
                        id=_uid("q"),
                        question=question_text,
                        why_it_matters=desc,
                        affected_requirement=title,
                        priority="high",
                        suggested_choices=choices,
                        status="pending",
                    )
                )

        check_missing(
            ["login", "auth", "sso", "password", "role", "admin", "permission", "account"],
            "Authentication & User Role Permissions",
            "No login method, user roles, or access boundaries were specified in the client request.",
            "Who needs to log in, and what distinct user roles or permissions are required?",
            ["Email/password + Admin & User roles", "Google/Microsoft SSO", "Public access + Admin only"],
            "Auth & Access Control",
        )

        check_missing(
            ["deadline", "launch", "week", "month", "date", "february", "january", "march", "q1", "q2"],
            "Target Launch Timeline & Milestones",
            "No target release date or milestone cadence was specified in the client request.",
            "What is your target v1 launch date, and are there any fixed external deadlines?",
            ["4-6 weeks MVP", "8-12 weeks full v1", "Flexible based on scope"],
            "Delivery Schedule",
        )

        # Contradiction detection rules
        if any(k in lower_raw for k in ["simple", "lean", "mvp", "small budget"]) and any(
            k in lower_raw for k in ["real-time", "live", "custom erp", "legacy desktop"]
        ):
            stmt_a = next((s for s in sentences if re.search(r"simple|lean|mvp|small budget", s, re.I)), None)
            stmt_b = next((s for s in sentences if re.search(r"real-time|live|erp|legacy", s, re.I)), None)
            risks.append(
                RiskContradictionSchema(
                    id=_uid("risk"),
                    title="Lean MVP Scope vs. High-Complexity Integration",
                    description="Client asks for a lean/simple delivery while also requesting real-time or custom ERP/legacy integrations.",
                    kind="contradiction",
                    severity="high",
                    source_evidence_a=stmt_a,
                    source_evidence_b=stmt_b,
                    affected_requirements=[r.id for r in raw_reqs[:2]],
                    resolved=False,
                )
            )

        if any(k in lower_raw for k in ["no login", "not have to create accounts", "public link", "anonymous"]) and any(
            k in lower_raw for k in ["personal", "saved", "private", "vault"]
        ):
            stmt_a = next(
                (s for s in sentences if re.search(r"no login|create accounts|public link|anonymous", s, re.I)),
                None,
            )
            stmt_b = next(
                (s for s in sentences if re.search(r"personal|saved|private|vault", s, re.I)),
                None,
            )
            risks.append(
                RiskContradictionSchema(
                    id=_uid("risk"),
                    title="No-Login Public Access vs. Private Personalized Data",
                    description="Client asks for no accounts/login alongside private personalized user vaults or analytics.",
                    kind="contradiction",
                    severity="high",
                    source_evidence_a=stmt_a,
                    source_evidence_b=stmt_b,
                    affected_requirements=[r.id for r in raw_reqs[:2]],
                    resolved=False,
                )
            )

        verified_reqs, evidence_spans = EvidenceService.verify_requirements(raw, raw_reqs)
        verified_risks, unverified_risks = EvidenceService.verify_risks(raw, risks)
        all_questions = QuestionService.ensure_questions(verified_reqs, verified_risks, questions)
        final_brief = build_final_brief(
            name=payload.name.strip(),
            client_name=payload.client_name.strip(),
            project_context=payload.project_context,
            requirements=verified_reqs,
            decisions=decisions,
        )
        verification_summary = EvidenceService.summarize_verification(verified_reqs, unverified_risks)

        brief = ProjectBriefSchema(
            id=_uid("brief"),
            name=payload.name.strip(),
            client_id=payload.client_id,
            client_name=payload.client_name.strip(),
            client_email=payload.client_email.strip().lower() if payload.client_email else None,
            created_at=now,
            updated_at=now,
            status="needs_clarification" if (decisions or verified_risks) else "in_review",
            # A user-created project analysed without Gemini is still the user's own project, not a seeded sample:
            # `analysis_mode` records the engine, `is_demo` is reserved for seeded sample projects.
            is_demo=False,
            analysis_mode="demo",
            raw_client_request=raw,
            project_context=payload.project_context,
            target_deadline=payload.target_deadline,
            budget_range=payload.budget_range,
            requirements=verified_reqs,
            risks=verified_risks,
            evidence=evidence_spans,
            decisions=decisions,
            questions=all_questions,
            scenarios=[],
            final_brief=final_brief,
            verification_summary=verification_summary,
        )
        scores = ScoringService.calculate_scores(brief)
        if scores.open_decisions_count == 0 and scores.unresolved_risks_count == 0 and scores.readiness_score >= 80:
            brief.status = "ready"
        return brief
