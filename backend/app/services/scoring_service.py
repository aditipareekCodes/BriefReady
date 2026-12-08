from ..schemas import (
    BriefHealthCheckSchema,
    HealthDimensionSchema,
    ProjectBriefSchema,
    ScoreBreakdownSchema,
)

IMPACT_WEIGHT = {"high": 8, "medium": 4, "low": 2}
URGENCY_MULTIPLIER = {"immediate": 1.4, "before_build": 1.15, "later": 0.85}


class ScoringService:
    """
    Transparent rule-based heuristic scoring engine (mirrors frontend/src/utils/scoring.ts).
    """

    @staticmethod
    def calculate_scores(brief: ProjectBriefSchema) -> ScoreBreakdownSchema:
        confirmed_count = sum(1 for r in brief.requirements if r.category == "confirmed")
        unclear_count = sum(1 for r in brief.requirements if r.category == "unclear")
        missing_count = sum(1 for r in brief.requirements if r.category == "missing")
        total_reqs = max(1, len(brief.requirements))

        verified_confirmed = sum(
            1
            for r in brief.requirements
            if r.category == "confirmed"
            and r.verification_status == "confirmed"
            and bool(r.source_evidence)
        )

        unverified_count = sum(
            1
            for r in brief.requirements
            if r.verification_status in {"unverified", "needs_review"}
        )

        open_decisions = [d for d in brief.decisions if d.status == "open"]
        open_decisions_count = len(open_decisions)
        high_impact_open_count = sum(1 for d in open_decisions if d.impact_level == "high")
        unresolved_risks_count = sum(1 for r in brief.risks if not r.resolved)

        decision_debt = 0.0
        for d in open_decisions:
            base = IMPACT_WEIGHT.get(d.impact_level, 4)
            dep_factor = 1 + min(d.dependency_count, 5) * 0.2
            urg_factor = URGENCY_MULTIPLIER.get(d.urgency, 1.0)
            decision_debt += base * dep_factor * urg_factor

        requirement_debt = (
            unclear_count * 3.5 + missing_count * 5.0 + unresolved_risks_count * 4.0
        )
        assumption_debt_score = round(min(100, decision_debt * 0.75 + requirement_debt))

        confirmed_ratio = (verified_confirmed / total_reqs) * 100
        answered_decisions = sum(1 for d in brief.decisions if d.status == "answered")
        total_decisions = max(1, len(brief.decisions))
        decision_resolution_bonus = (answered_decisions / total_decisions) * 18
        risk_penalty = unresolved_risks_count * 5 + missing_count * 4 + unverified_count * 3

        readiness_score = round(
            max(
                8,
                min(
                    98,
                    confirmed_ratio * 0.85
                    + decision_resolution_bonus
                    + 18
                    - risk_penalty * 0.45,
                ),
            )
        )

        return ScoreBreakdownSchema(
            readiness_score=readiness_score,
            assumption_debt_score=assumption_debt_score,
            confirmed_count=confirmed_count,
            unclear_count=unclear_count,
            missing_count=missing_count,
            open_decisions_count=open_decisions_count,
            high_impact_open_count=high_impact_open_count,
            unverified_count=unverified_count,
            unresolved_risks_count=unresolved_risks_count,
            formula_notes=[
                "Assumption Debt combines open decision impact (High=8, Med=4, Low=2), dependency count, urgency multiplier, plus unclear/missing requirements and unresolved risks.",
                "Brief Readiness weighs evidence-verified confirmed requirements and resolved decisions against unresolved gaps and contradictions.",
                "Heuristic pre-build clarity indicator — updates immediately when you resolve a decision or edit requirements.",
            ],
        )

    @classmethod
    def evaluate_health_check(cls, brief: ProjectBriefSchema) -> BriefHealthCheckSchema:
        scores = cls.calculate_scores(brief)
        total_reqs = max(1, len(brief.requirements))
        confirmed_reqs = sum(1 for r in brief.requirements if r.category == "confirmed")
        verified_reqs = sum(
            1
            for r in brief.requirements
            if r.category == "confirmed"
            and r.verification_status == "confirmed"
            and bool(r.source_evidence)
        )

        completeness = round(
            max(
                10,
                min(
                    100,
                    (confirmed_reqs / total_reqs) * 80
                    + (20 if len(brief.final_brief.acceptance_criteria) >= 2 else 5)
                    - scores.missing_count * 12,
                ),
            )
        )
        clarity = round(
            max(
                10,
                min(100, 100 - scores.unclear_count * 18 - scores.unresolved_risks_count * 20),
            )
        )
        total_decs = len(brief.decisions)
        answered_decs = sum(1 for d in brief.decisions if d.status == "answered")
        decision_score = 100 if total_decs == 0 else round((answered_decs / total_decs) * 100)
        evidence_score = 0 if confirmed_reqs == 0 else round((verified_reqs / confirmed_reqs) * 100)

        def _status(val: int):
            if val >= 80:
                return "pass"
            if val >= 55:
                return "warning"
            return "fail"

        dimensions = [
            HealthDimensionSchema(
                id="completeness",
                title="Scope Completeness",
                score=completeness,
                status=_status(completeness),
                summary=f"{confirmed_reqs} confirmed requirements and {scores.missing_count} missing prerequisites.",
            ),
            HealthDimensionSchema(
                id="clarity",
                title="Requirement Clarity & Contradictions",
                score=clarity,
                status=_status(clarity),
                summary=f"{scores.unclear_count} unclear items and {scores.unresolved_risks_count} open contradictions/risks.",
            ),
            HealthDimensionSchema(
                id="decisions",
                title="Decision Resolution",
                score=decision_score,
                status=_status(decision_score),
                summary=f"{scores.open_decisions_count} open decisions ({scores.high_impact_open_count} high impact).",
            ),
            HealthDimensionSchema(
                id="evidence",
                title="Source Evidence Coverage",
                score=evidence_score,
                status=_status(evidence_score),
                summary=f"{verified_reqs} of {confirmed_reqs} confirmed requirements verified against original text.",
            ),
        ]

        overall = round((completeness + clarity + decision_score + evidence_score) / 4)
        if overall >= 80 and scores.high_impact_open_count == 0 and scores.unresolved_risks_count == 0:
            verdict = "go"
            verdict_label = "Go — Ready for Engineering"
        elif overall >= 55:
            verdict = "conditional_go"
            verdict_label = "Conditional Go — Clarify Before Sprint 1"
        else:
            verdict = "hold"
            verdict_label = "Hold — Do Not Start Build Yet"

        return BriefHealthCheckSchema(
            brief_id=brief.id,
            overall_health=overall,
            verdict=verdict,
            verdict_label=verdict_label,
            dimensions=dimensions,
            scores=scores,
        )
