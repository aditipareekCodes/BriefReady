import uuid
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..exceptions import GeminiAPIError, GeminiUnavailableError
from ..models import (
    AmbiguityEstimateRecord,
    AmbiguitySnapshotRecord,
    BriefRecord,
    FreelancerProfileRecord,
    RequirementClarificationRecord,
    RequirementRecord,
)
from ..schemas import (
    AmbiguityDashboardSchema,
    AmbiguityEstimateSchema,
    AmbiguitySnapshotSchema,
    RunAmbiguityRequest,
)
from .gemini_service import GeminiService


def _uid(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


_DOMAIN_HOUR_RANGES = [
    (["payment", "upi", "stripe", "checkout", "billing", "refund"], 5.0, 12.0,
     "Gateway choice (UPI/Cards/Netbanking), webhooks, refund rules, and failure recovery states are unspecified.",
     "Supporting multiple gateways or subscriptions doubles backend and QA integration complexity."),
    (["admin", "dashboard", "analytics", "report"], 4.0, 10.0,
     "Exact metrics, role permissions, export formats, and moderation actions are not defined.",
     "Custom reporting tables, RBAC rules, and CSV/PDF exports expand UI + API scope significantly."),
    (["modern", "attractive", "design", "ui", "ux", "responsive"], 3.0, 8.0,
     "Visual style, component density, mobile breakpoints, and brand assets are subjective.",
     "Multiple design revision rounds occur without a concrete layout or component specification."),
    (["fast", "performance", "scalable", "real-time", "live", "tracking"], 4.0, 11.0,
     "No concrete latency target, concurrency threshold, or polling/WebSocket mechanism is specified.",
     "Caching, indexing, or real-time infrastructure differs dramatically from standard CRUD."),
    (["auth", "login", "security", "secure", "role"], 3.0, 8.0,
     "Authentication methods (Email/OTP/OAuth), session lifetimes, and permission boundaries are missing.",
     "Adding OAuth, MFA, or multi-tenant roles changes database schema and access checks."),
    (["search", "filter", "order tracking", "notification"], 3.0, 7.0,
     "Search relevance rules, filter fields, and notification channels (email/SMS/WhatsApp) are open.",
     "Third-party messaging APIs and indexed search require extra setup and error handling."),
]


def _estimate_hours_for_requirement(req: RequirementRecord) -> tuple[str, str, float, float, list[str]]:
    text = f"{req.title} {req.explanation} {req.source_evidence or ''}".lower()
    for keywords, best_h, worst_h, missing, why in _DOMAIN_HOUR_RANGES:
        if any(k in text for k in keywords):
            mult = 1.25 if req.impact_level == "high" else (1.0 if req.impact_level == "medium" else 0.75)
            return (
                missing,
                why,
                round(best_h * mult, 1),
                round(worst_h * mult, 1),
                [
                    "Range compares single-path implementation (best case) vs multi-option/edge-case scope (worst case).",
                    "Estimated variance exposure—not a confirmed invoice or fixed quotation.",
                ],
            )
    best_h = 3.0 if req.category == "missing" else 2.0
    worst_h = 7.0 if req.impact_level == "high" else 5.0
    return (
        "Acceptance criteria, edge cases, and integration boundaries are not yet specified.",
        "Developers must otherwise make assumptions that may trigger rework during client review.",
        best_h,
        worst_h,
        ["Default pre-clarification uncertainty range based on requirement impact level."],
    )


class AmbiguityService:
    """
    Feature 2: Ambiguity Cost Meter converting unresolved requirements into
    illustrative best/worst engineering hours and currency cost risk exposure.
    """

    @staticmethod
    def _estimate_to_schema(rec: AmbiguityEstimateRecord) -> AmbiguityEstimateSchema:
        return AmbiguityEstimateSchema(
            id=rec.id,
            brief_id=rec.brief_id,
            requirement_id=rec.requirement_id,
            requirement_code=rec.requirement_code,
            requirement_title=rec.requirement_title,
            source_evidence=rec.source_evidence,
            missing_information=rec.missing_information,
            why_it_affects_dev=rec.why_it_affects_dev,
            best_case_hours=rec.best_case_hours,
            worst_case_hours=rec.worst_case_hours,
            hourly_rate=rec.hourly_rate,
            currency_code=rec.currency_code,
            min_cost=rec.min_cost,
            max_cost=rec.max_cost,
            assumptions=list(rec.assumptions_json or []),
            uncertainty_level=(
                rec.uncertainty_level if rec.uncertainty_level in {"high", "medium", "low"} else "medium"  # type: ignore[arg-type]
            ),
            resolved_uncertainty=bool(rec.resolved_uncertainty),
            created_at=rec.created_at,
            updated_at=rec.updated_at,
        )

    @staticmethod
    def _snapshot_to_schema(rec: AmbiguitySnapshotRecord) -> AmbiguitySnapshotSchema:
        return AmbiguitySnapshotSchema(
            id=rec.id,
            brief_id=rec.brief_id,
            total_unresolved=rec.total_unresolved,
            total_min_hours=rec.total_min_hours,
            total_max_hours=rec.total_max_hours,
            total_min_cost=rec.total_min_cost,
            total_max_cost=rec.total_max_cost,
            hourly_rate=rec.hourly_rate,
            currency_code=rec.currency_code,
            trigger_reason=rec.trigger_reason,
            created_at=rec.created_at,
        )

    @staticmethod
    def get_dashboard(db: Session, brief: BriefRecord, freelancer_id: str) -> AmbiguityDashboardSchema:
        profile = db.scalars(
            select(FreelancerProfileRecord).where(
                FreelancerProfileRecord.freelancer_id == freelancer_id
            )
        ).first()
        default_rate = float(profile.hourly_rate) if profile and getattr(profile, "hourly_rate", None) else 1000.0
        default_curr = (profile.currency_code if profile and getattr(profile, "currency_code", None) else "INR") or "INR"

        estimates = list(
            db.scalars(
                select(AmbiguityEstimateRecord)
                .where(AmbiguityEstimateRecord.brief_id == brief.id)
                .order_by(AmbiguityEstimateRecord.max_cost.desc())
            ).all()
        )
        history = list(
            db.scalars(
                select(AmbiguitySnapshotRecord)
                .where(AmbiguitySnapshotRecord.brief_id == brief.id)
                .order_by(AmbiguitySnapshotRecord.created_at.desc())
                .limit(20)
            ).all()
        )
        active = [e for e in estimates if not e.resolved_uncertainty]
        rate = history[0].hourly_rate if history else (active[0].hourly_rate if active else default_rate)
        curr = history[0].currency_code if history else (active[0].currency_code if active else default_curr)
        return AmbiguityDashboardSchema(
            brief_id=brief.id,
            hourly_rate=rate,
            currency_code=curr,
            confirmed_budget=brief.budget_range,
            total_unresolved=len(active),
            total_min_hours=round(sum(e.best_case_hours for e in active), 1),
            total_max_hours=round(sum(e.worst_case_hours for e in active), 1),
            total_min_cost=round(sum(e.min_cost for e in active), 2),
            total_max_cost=round(sum(e.max_cost for e in active), 2),
            assumptions_note=(
                f"Risk exposure is calculated deterministically as (Best/Worst Unresolved Hours × {curr} {rate:,.0f}/hr). "
                "This represents ambiguity cost exposure, NOT confirmed project budget or billed spend."
            ),
            estimates=[AmbiguityService._estimate_to_schema(e) for e in estimates],
            history=[AmbiguityService._snapshot_to_schema(h) for h in history],
        )

    @staticmethod
    def recalculate(
        db: Session,
        *,
        brief: BriefRecord,
        freelancer_id: str,
        payload: Optional[RunAmbiguityRequest] = None,
    ) -> AmbiguityDashboardSchema:
        now = _now_iso()
        req_payload = payload or RunAmbiguityRequest()
        profile = db.scalars(
            select(FreelancerProfileRecord).where(
                FreelancerProfileRecord.freelancer_id == freelancer_id
            )
        ).first()
        hourly_rate = float(
            req_payload.hourly_rate
            or (profile.hourly_rate if profile and getattr(profile, "hourly_rate", None) else 1000.0)
        )
        currency_code = (
            req_payload.currency_code
            or (profile.currency_code if profile and getattr(profile, "currency_code", None) else "INR")
            or "INR"
        ).upper()
        if profile is not None and req_payload.hourly_rate is not None:
            profile.hourly_rate = hourly_rate
            profile.currency_code = currency_code

        # Check Clarity Loop resolution statuses per requirement_id
        clarity_rows = {
            c.requirement_id: c
            for c in db.scalars(
                select(RequirementClarificationRecord).where(
                    RequirementClarificationRecord.brief_id == brief.id
                )
            ).all()
        }

        existing_map = {
            e.requirement_id: e
            for e in db.scalars(
                select(AmbiguityEstimateRecord).where(
                    AmbiguityEstimateRecord.brief_id == brief.id
                )
            ).all()
        }

        unresolved_reqs: list[RequirementRecord] = []
        for idx, req in enumerate(brief.requirements):
            clar = clarity_rows.get(req.id)
            is_resolved_by_clarity = (
                clar is not None
                and clar.current_status in {"confirmed", "clarified"}
                and not clar.manual_review_flagged
            )
            is_unresolved = (
                req.category in {"unclear", "missing"}
                or req.verification_status in {"needs_review", "unverified", "missing"}
                or (clar is not None and clar.current_status in {"unclear", "partially_clarified", "conflicting", "awaiting_response"})
            ) and not is_resolved_by_clarity

            code = req.requirement_code or f"BR-{idx + 1:03d}"
            if not is_unresolved:
                if req.id in existing_map and not existing_map[req.id].resolved_uncertainty:
                    old = existing_map[req.id]
                    old.resolved_uncertainty = True
                    old.updated_at = now
                continue
            unresolved_reqs.append(req)

        # Optional Gemini refinement for unresolved items
        gemini_by_id: dict = {}
        if unresolved_reqs and req_payload.mode in {"auto", "gemini"}:
            gemini = GeminiService()
            if gemini.configured or req_payload.mode == "gemini":
                try:
                    ctx = "\n".join(
                        f"- {r.id} ({r.requirement_code or 'BR'}): {r.title} | {r.explanation} | Evidence: {r.source_evidence or 'none'}"
                        for r in unresolved_reqs
                    )
                    g_out = gemini.estimate_ambiguity_costs(
                        project_name=brief.name,
                        raw_client_request=brief.raw_client_request,
                        unresolved_requirements_context=ctx,
                    )
                    gemini_by_id = {item.requirement_id: item for item in g_out.items}
                except (GeminiUnavailableError, GeminiAPIError):
                    if req_payload.mode == "gemini":
                        raise

        for idx, req in enumerate(brief.requirements):
            if req not in unresolved_reqs:
                continue
            code = req.requirement_code or f"BR-{idx + 1:03d}"
            g_item = gemini_by_id.get(req.id)
            if g_item:
                missing_info = g_item.missing_information
                why_dev = g_item.why_it_affects_dev
                best_h = max(0.5, round(float(g_item.best_case_hours), 1))
                worst_h = max(best_h + 0.5, round(float(g_item.worst_case_hours), 1))
                assumptions = g_item.assumptions or ["AI contextual estimate reviewed under freelancer hourly rate."]
                unc_lvl = g_item.uncertainty_level
            else:
                missing_info, why_dev, best_h, worst_h, assumptions = _estimate_hours_for_requirement(req)
                unc_lvl = req.impact_level if req.impact_level in {"high", "medium", "low"} else "medium"

            min_cost = round(best_h * hourly_rate, 2)
            max_cost = round(worst_h * hourly_rate, 2)

            if req.id in existing_map:
                rec = existing_map[req.id]
                rec.requirement_code = code
                rec.requirement_title = req.title
                rec.source_evidence = req.source_evidence
                rec.missing_information = missing_info
                rec.why_it_affects_dev = why_dev
                rec.best_case_hours = best_h
                rec.worst_case_hours = worst_h
                rec.hourly_rate = hourly_rate
                rec.currency_code = currency_code
                rec.min_cost = min_cost
                rec.max_cost = max_cost
                rec.assumptions_json = assumptions
                rec.uncertainty_level = unc_lvl
                rec.resolved_uncertainty = False
                rec.updated_at = now
            else:
                db.add(
                    AmbiguityEstimateRecord(
                        id=_uid("amb"),
                        brief_id=brief.id,
                        freelancer_id=freelancer_id,
                        requirement_id=req.id,
                        requirement_code=code,
                        requirement_title=req.title,
                        source_evidence=req.source_evidence,
                        missing_information=missing_info,
                        why_it_affects_dev=why_dev,
                        best_case_hours=best_h,
                        worst_case_hours=worst_h,
                        hourly_rate=hourly_rate,
                        currency_code=currency_code,
                        min_cost=min_cost,
                        max_cost=max_cost,
                        assumptions_json=assumptions,
                        uncertainty_level=unc_lvl,
                        resolved_uncertainty=False,
                        created_at=now,
                        updated_at=now,
                    )
                )

        db.flush()
        all_rows = list(
            db.scalars(
                select(AmbiguityEstimateRecord).where(AmbiguityEstimateRecord.brief_id == brief.id)
            ).all()
        )
        active = [r for r in all_rows if not r.resolved_uncertainty]
        snap = AmbiguitySnapshotRecord(
            id=_uid("ams"),
            brief_id=brief.id,
            total_unresolved=len(active),
            total_min_hours=round(sum(r.best_case_hours for r in active), 1),
            total_max_hours=round(sum(r.worst_case_hours for r in active), 1),
            total_min_cost=round(sum(r.min_cost for r in active), 2),
            total_max_cost=round(sum(r.max_cost for r in active), 2),
            hourly_rate=hourly_rate,
            currency_code=currency_code,
            trigger_reason=req_payload.trigger_reason,
            created_at=now,
        )
        db.add(snap)
        db.commit()
        return AmbiguityService.get_dashboard(db, brief, freelancer_id)
