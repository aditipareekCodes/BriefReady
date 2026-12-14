import re
import uuid
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..exceptions import BriefReadyError, GeminiAPIError, GeminiUnavailableError
from ..models import (
    BriefRecord,
    FeasibilityAssessmentRecord,
    FeasibilityConflictRecord,
    FreelancerProfileRecord,
    RequirementRecord,
    TradeOffOptionRecord,
)
from ..schemas import (
    ConflictCategory,
    FeasibilityAssessmentSchema,
    FeasibilityConflictSchema,
    RunFeasibilityRequest,
    TradeOffOptionSchema,
)
from .evidence_service import find_quote_span
from .gemini_service import GeminiService


def _uid(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


_BUDGET_PATTERNS = [
    (re.compile(r"(?:₹|\brs\.?|\binr\b)\s*([\d,]+(?:\.\d+)?)\s*(k|lakh|lakhs)?", re.IGNORECASE), "INR"),
    (re.compile(r"(?:\$|\busd\b)\s*([\d,]+(?:\.\d+)?)\s*(k)?", re.IGNORECASE), "USD"),
    (re.compile(r"(?:€|\beur\b)\s*([\d,]+(?:\.\d+)?)\s*(k)?", re.IGNORECASE), "EUR"),
    (re.compile(r"(?:£|\bgbp\b)\s*([\d,]+(?:\.\d+)?)\s*(k)?", re.IGNORECASE), "GBP"),
    (re.compile(r"budget[:\s]*(?:is\s*)?(?:₹|\brs\.?|\binr\b)?\s*([\d,]+(?:\.\d+)?)\s*(k)?", re.IGNORECASE), None),
]

_DEADLINE_PATTERNS = [
    (re.compile(r"(\d+)\s*(?:calendar\s*)?(?:days?|d)\b", re.IGNORECASE), 1),
    (re.compile(r"(\d+)\s*(?:weeks?|wks?|wk)\b", re.IGNORECASE), 7),
    (re.compile(r"(\d+)\s*(?:months?|mos?)\b", re.IGNORECASE), 30),
]


def _extract_budget(text: str, default_currency: str) -> tuple[Optional[float], str, Optional[str]]:
    for pattern, curr in _BUDGET_PATTERNS:
        m = pattern.search(text or "")
        if m:
            cleaned = m.group(1).replace(",", "").strip()
            if not cleaned:
                continue
            raw_num = float(cleaned)
            mult = (m.group(2) or "").lower()
            if mult == "k":
                raw_num *= 1000.0
            elif mult in {"lakh", "lakhs"}:
                raw_num *= 100_000.0
            return round(raw_num, 2), (curr or default_currency), m.group(0)
    return None, default_currency, None


def _extract_deadline_days(text: str) -> tuple[Optional[int], Optional[str]]:
    for pattern, mult in _DEADLINE_PATTERNS:
        m = pattern.search(text or "")
        if m:
            return max(1, int(m.group(1)) * mult), m.group(0)
    return None, None


def _build_default_tradeoffs(
    conflict_id: str,
    category: ConflictCategory,
    retained_core: list[str],
    deferred_items: list[str],
    budget_currency: str,
    estimated_min_cost: float,
    estimated_max_cost: float,
    min_days: int,
) -> list[TradeOffOptionRecord]:
    sym = "₹" if budget_currency == "INR" else ("$" if budget_currency == "USD" else f"{budget_currency} ")
    if category == "BUDGET_CONFLICT":
        return [
            TradeOffOptionRecord(
                id=_uid("trd"),
                conflict_id=conflict_id,
                option_label="A",
                title="Phase 1 Essential MVP Within Stated Budget",
                what_changes="Keep core launch capabilities and defer secondary dashboards/integrations to Phase 2.",
                retained_features_json=retained_core[:4] or ["Core user workflow", "Essential catalog & checkout"],
                removed_or_postponed_json=deferred_items[:4] or ["Advanced analytics", "Multi-provider automation"],
                timeline_impact="Fits shorter initial sprint cycle",
                budget_impact="Aligns closer to stated Phase 1 budget cap (illustrative MVP reduction)",
                risks_and_assumptions="Requires client sign-off to postpone secondary modules; assumes standard templates.",
                is_selected=False,
            ),
            TradeOffOptionRecord(
                id=_uid("trd"),
                conflict_id=conflict_id,
                option_label="B",
                title="Retain Full Scope with Revised Budget Range",
                what_changes="Deliver every requested module cleanly without cutting features by adjusting project budget.",
                retained_features_json=retained_core + deferred_items,
                removed_or_postponed_json=[],
                timeline_impact=f"Approx. {min_days}–{int(min_days * 1.4)} days illustrative engineering time",
                budget_impact=f"Illustrative range: {sym}{estimated_min_cost:,.0f} – {sym}{estimated_max_cost:,.0f} (estimate only)",
                risks_and_assumptions="Estimate computed from configurable hourly rate and unresolved gap buffers; not a binding fixed quote.",
                is_selected=False,
            ),
            TradeOffOptionRecord(
                id=_uid("trd"),
                conflict_id=conflict_id,
                option_label="C",
                title="Two-Milestone Split Delivery",
                what_changes="Launch revenue/critical flow first, then release remaining modules in Milestone 2.",
                retained_features_json=retained_core[:3] or ["Primary flow"],
                removed_or_postponed_json=deferred_items[:3] or ["Secondary admin tools (Milestone 2)"],
                timeline_impact="Milestone 1 faster; Milestone 2 scheduled separately",
                budget_impact="Splits investment across two approved milestones",
                risks_and_assumptions="Milestone 2 scope & fee require separate approval after Milestone 1 sign-off.",
                is_selected=False,
            ),
        ]
    if category == "DEADLINE_CONFLICT":
        return [
            TradeOffOptionRecord(
                id=_uid("trd"),
                conflict_id=conflict_id,
                option_label="A",
                title=f"Extend Target Timeline to {min_days}–{int(min_days * 1.35)} Days",
                what_changes="Keep all agreed features and allow sufficient testing, integration, and QA buffer.",
                retained_features_json=retained_core + deferred_items,
                removed_or_postponed_json=[],
                timeline_impact=f"+{max(3, min_days - 5)} days added for full build & QA",
                budget_impact="Maintains normal development pacing without rush fees",
                risks_and_assumptions="Assumes prompt client turnaround on open clarification questions.",
                is_selected=False,
            ),
            TradeOffOptionRecord(
                id=_uid("trd"),
                conflict_id=conflict_id,
                option_label="B",
                title="Ship Tight Launch MVP First",
                what_changes="Release a minimal usable flow within the short deadline and follow with fast-follow updates.",
                retained_features_json=retained_core[:3] or ["Core checkout / workflow"],
                removed_or_postponed_json=deferred_items[:4] or ["Full admin suite", "Secondary tracking"],
                timeline_impact="Targets stated launch window for essential MVP only",
                budget_impact="Reduces Phase 1 workload; remaining items billed in Phase 2",
                risks_and_assumptions="Post-launch iterations needed for deferred modules.",
                is_selected=False,
            ),
        ]
    return [
        TradeOffOptionRecord(
            id=_uid("trd"),
            conflict_id=conflict_id,
            option_label="A",
            title="Clarify & Prioritize Primary Behaviour",
            what_changes="Resolve mutually conflicting technical/product constraints by agreeing on one primary mode.",
            retained_features_json=retained_core[:3] or ["Primary agreed workflow"],
            removed_or_postponed_json=deferred_items[:2] or ["Incompatible secondary mode"],
            timeline_impact="Prevents rework during implementation",
            budget_impact="Eliminates dual-architecture overhead",
            risks_and_assumptions="Requires explicit client confirmation before architecture freeze.",
            is_selected=False,
        ),
        TradeOffOptionRecord(
            id=_uid("trd"),
            conflict_id=conflict_id,
            option_label="B",
            title="Implement Phased Hybrid Architecture",
            what_changes="Support standard connected mode first, adding offline sync or extra compatibility in Phase 2.",
            retained_features_json=retained_core,
            removed_or_postponed_json=["Offline queue reconciliation (Phase 2)"],
            timeline_impact="+1–2 weeks for sync/conflict resolution if kept in Phase 1",
            budget_impact="Higher QA and state-reconciliation effort",
            risks_and_assumptions="Sync edge cases require explicit conflict resolution rules.",
            is_selected=False,
        ),
    ]


class FeasibilityService:
    """
    Feature 1: AI-powered + deterministic rule-based Contradiction & Feasibility Checker.
    """

    @staticmethod
    def assessment_to_schema(rec: FeasibilityAssessmentRecord) -> FeasibilityAssessmentSchema:
        conflicts: list[FeasibilityConflictSchema] = []
        for c in rec.conflicts:
            conflicts.append(
                FeasibilityConflictSchema(
                    id=c.id,
                    assessment_id=c.assessment_id,
                    brief_id=c.brief_id,
                    category=c.category,  # type: ignore[arg-type]
                    title=c.title,
                    explanation=c.explanation,
                    severity=c.severity,  # type: ignore[arg-type]
                    confidence=c.confidence if c.confidence in {"high", "medium", "low"} else "medium",  # type: ignore[arg-type]
                    related_requirement_ids=list(c.related_requirement_ids_json or []),
                    supporting_evidence=c.supporting_evidence or "",
                    recommended_resolution=c.recommended_resolution or "",
                    selected_tradeoff_id=c.selected_tradeoff_id,
                    resolved=bool(c.resolved),
                    tradeoffs=[
                        TradeOffOptionSchema(
                            id=t.id,
                            conflict_id=t.conflict_id,
                            option_label=t.option_label,
                            title=t.title,
                            what_changes=t.what_changes,
                            retained_features_json=list(t.retained_features_json or []),
                            removed_or_postponed_json=list(t.removed_or_postponed_json or []),
                            timeline_impact=t.timeline_impact,
                            budget_impact=t.budget_impact,
                            risks_and_assumptions=t.risks_and_assumptions,
                            is_selected=bool(t.is_selected),
                        )
                        for t in c.tradeoffs
                    ],
                    created_at=c.created_at,
                    updated_at=c.updated_at,
                )
            )
        return FeasibilityAssessmentSchema(
            id=rec.id,
            brief_id=rec.brief_id,
            project_type=rec.project_type,
            budget_amount=rec.budget_amount,
            budget_currency=rec.budget_currency,
            deadline_days=rec.deadline_days,
            platforms=list(rec.platforms_json or []),
            constraints=list(rec.constraints_json or []),
            performance_expectations=list(rec.performance_expectations_json or []),
            status=rec.status,  # type: ignore[arg-type]
            summary=rec.summary,
            estimated_min_hours=rec.estimated_min_hours,
            estimated_max_hours=rec.estimated_max_hours,
            assumptions=list(rec.assumptions_json or []),
            analysis_mode=rec.analysis_mode if rec.analysis_mode in {"demo", "gemini"} else "demo",  # type: ignore[arg-type]
            conflicts=conflicts,
            created_at=rec.created_at,
            updated_at=rec.updated_at,
        )

    @staticmethod
    def get_latest(db: Session, brief_id: str) -> Optional[FeasibilityAssessmentSchema]:
        rec = db.scalars(
            select(FeasibilityAssessmentRecord)
            .where(FeasibilityAssessmentRecord.brief_id == brief_id)
            .order_by(FeasibilityAssessmentRecord.updated_at.desc())
        ).first()
        if rec is None:
            return None
        return FeasibilityService.assessment_to_schema(rec)

    @staticmethod
    def run_check(
        db: Session,
        *,
        brief: BriefRecord,
        freelancer_id: str,
        payload: RunFeasibilityRequest,
    ) -> FeasibilityAssessmentSchema:
        now = _now_iso()
        profile = db.scalars(
            select(FreelancerProfileRecord).where(
                FreelancerProfileRecord.freelancer_id == freelancer_id
            )
        ).first()
        hourly_rate = payload.hourly_rate or (float(profile.hourly_rate) if profile else 1000.0)
        default_currency = (
            payload.currency_code
            or (profile.currency_code if profile else "INR")
            or "INR"
        ).upper()

        combined_text = "\n".join(
            p for p in [brief.raw_client_request, brief.budget_range or "", brief.target_deadline or ""] if p
        )
        budget_amount, budget_currency, budget_quote = _extract_budget(combined_text, default_currency)
        if payload.budget_override is not None:
            budget_amount = float(payload.budget_override)
            budget_quote = f"Configured budget: {budget_currency} {budget_amount:,.0f}"
        deadline_days, deadline_quote = _extract_deadline_days(combined_text)
        if payload.deadline_days_override is not None:
            deadline_days = int(payload.deadline_days_override)
            deadline_quote = f"Configured deadline: {deadline_days} days"

        reqs: list[RequirementRecord] = list(brief.requirements)
        # Read the original request plus requirements the client stated later (or the freelancer edited), so that
        # follow-ups such as "live GPS tracking" or "a mobile application" are estimated too. AI-inferred items are
        # excluded so the engine does not estimate its own guesses.
        followups = " ".join(
            f"{r.title} {r.explanation or ''}" for r in reqs if (r.origin or "client_stated") in ("client_stated", "user_edited")
        )
        lower = f"{brief.raw_client_request or ''} {followups}".lower()
        req_codes_all = [r.requirement_code or r.id for r in reqs]
        req_titles = [r.title for r in reqs]

        # Platform & subsystem heuristics. "Works on mobile" means a responsive website, not native apps:
        # native platforms are only assumed when the client asks for an app or names the platform.
        mobile_app = re.search(r"\b(mobile|native|phone)\s+(app|apps|application|applications)\b|\bapp store\b|\bplay store\b", lower)
        platforms: list[str] = []
        if any(k in lower for k in ["web", "website", "portal", "dashboard"]):
            platforms.append("Web")
        if re.search(r"\bandroid\b", lower) or mobile_app:
            platforms.append("Android")
        if re.search(r"\b(ios|iphone|ipad)\b", lower) or mobile_app:
            platforms.append("iOS")
        if not platforms:
            platforms.append("Web")

        constraints: list[str] = []
        perf_expectations: list[str] = []
        if "offline" in lower:
            constraints.append("Offline support requested")
        if any(k in lower for k in ["live sync", "real-time", "realtime", "live location", "live tracking"]):
            constraints.append("Continuous real-time / live synchronization")
        if any(k in lower for k in ["fast", "instant", "under 2", "low latency", "high traffic", "scalable"]):
            perf_expectations.append("Fast response / high scalability expectation")

        # Estimate illustrative engineering hours from requirements + detected complex modules
        complexity_hours = max(24, len(reqs) * 9)
        feature_pairs = [
            (["payment", "upi", "stripe", "checkout", "billing"], 14, "Payment / UPI integration"),
            (["admin", "analytics", "report"], 16, "Admin dashboard & reporting"),
            (["gps", "location", "tracking", "map", "uber", "ride"], 28, "Live GPS / tracking system"),
            (["driver", "vendor", "multi-role", "roles"], 18, "Multi-role onboarding & workflows"),
            (["search", "filter", "catalog"], 10, "Product search & filtering"),
            (["order tracking", "notification", "sms", "whatsapp"], 10, "Order tracking & alerts"),
            (["offline"], 20, "Offline storage & sync reconciliation"),
        ]
        detected_modules: list[str] = []
        for keys, hrs, label in feature_pairs:
            if any(k in lower for k in keys):
                complexity_hours += hrs
                detected_modules.append(label)
        if "Android" in platforms and "iOS" in platforms:
            complexity_hours += 24
        min_hours = max(20, int(round(complexity_hours * 0.85)))
        max_hours = max(min_hours + 12, int(round(complexity_hours * 1.35)))
        min_cost = round(min_hours * hourly_rate, 2)
        max_cost = round(max_hours * hourly_rate, 2)
        min_days_needed = max(4, int(round(min_hours / 6.5)))

        project_type = "E-commerce / Transactional Web App" if any(k in lower for k in ["e-commerce", "ecommerce", "checkout", "cart", "product"]) else (
            "Real-time Marketplace / Mobility App" if any(k in lower for k in ["uber", "driver", "tracking", "marketplace"]) else "Custom Software Application"
        )

        # Clear previous assessment for this brief so re-analysis stays clean and current
        old_rows = list(
            db.scalars(
                select(FeasibilityAssessmentRecord).where(
                    FeasibilityAssessmentRecord.brief_id == brief.id
                )
            ).all()
        )
        for old in old_rows:
            db.delete(old)
        db.flush()

        assessment = FeasibilityAssessmentRecord(
            id=_uid("feas"),
            brief_id=brief.id,
            freelancer_id=freelancer_id,
            project_type=project_type,
            budget_amount=budget_amount,
            budget_currency=budget_currency,
            deadline_days=deadline_days,
            platforms_json=platforms,
            constraints_json=constraints,
            performance_expectations_json=perf_expectations,
            status="feasible",
            summary="",
            estimated_min_hours=min_hours,
            estimated_max_hours=max_hours,
            assumptions_json=[
                f"Illustrative engineering benchmark at {budget_currency} {hourly_rate:,.0f}/hour (~6.5 productive dev hrs/day).",
                "Includes setup, core UI/API build, error handling, and basic QA—not formal fixed-price bidding.",
                "Unresolved/ambiguous requirements increase variance until clarified with client.",
            ],
            analysis_mode="demo",
            created_at=now,
            updated_at=now,
        )
        db.add(assessment)
        db.flush()

        conflicts_to_add: list[FeasibilityConflictRecord] = []
        retained_core = req_titles[:3] or detected_modules[:2] or ["Core MVP workflow"]
        deferred_items = req_titles[3:] or detected_modules[2:] or ["Admin analytics", "Secondary integrations"]

        # Deterministic Rule 1: BUDGET_CONFLICT
        if budget_amount is not None and budget_amount < min_cost * 0.72:
            cid = _uid("conf")
            sym = "₹" if budget_currency == "INR" else f"{budget_currency} "
            conf = FeasibilityConflictRecord(
                id=cid,
                assessment_id=assessment.id,
                brief_id=brief.id,
                category="BUDGET_CONFLICT",
                title="Requested Feature Scope Exceeds Stated Budget",
                explanation=(
                    f"Stated budget ({sym}{budget_amount:,.0f}) covers ~{max(1, int(budget_amount / max(1, hourly_rate)))} hours "
                    f"at {sym}{hourly_rate:,.0f}/hr, whereas the requested modules ({len(reqs)} requirements) have an "
                    f"illustrative build range of {min_hours}–{max_hours} hours ({sym}{min_cost:,.0f}–{sym}{max_cost:,.0f})."
                ),
                severity="high",
                confidence="high",
                related_requirement_ids_json=req_codes_all[:6],
                supporting_evidence=budget_quote or (brief.budget_range or ""),
                recommended_resolution="Agree on a focused Phase 1 MVP or align budget with multi-module scope.",
                resolved=False,
                created_at=now,
                updated_at=now,
            )
            conf.tradeoffs = _build_default_tradeoffs(
                cid, "BUDGET_CONFLICT", retained_core, deferred_items, budget_currency, min_cost, max_cost, min_days_needed
            )
            conflicts_to_add.append(conf)

        # Deterministic Rule 2: DEADLINE_CONFLICT
        if deadline_days is not None and deadline_days < min_days_needed:
            cid = _uid("conf")
            conf = FeasibilityConflictRecord(
                id=cid,
                assessment_id=assessment.id,
                brief_id=brief.id,
                category="DEADLINE_CONFLICT",
                title="Target Deadline Too Tight for Requested Build & QA",
                explanation=(
                    f"Stated timeline ({deadline_days} days) leaves minimal margin for the estimated {min_hours}–{max_hours} "
                    f"hours of build, integrations, and QA (illustrative single-developer delivery: ~{min_days_needed}+ days)."
                ),
                severity="high",
                confidence="high",
                related_requirement_ids_json=req_codes_all[:6],
                supporting_evidence=deadline_quote or (brief.target_deadline or ""),
                recommended_resolution="Extend launch window or ship a core MVP first.",
                resolved=False,
                created_at=now,
                updated_at=now,
            )
            conf.tradeoffs = _build_default_tradeoffs(
                cid, "DEADLINE_CONFLICT", retained_core, deferred_items, budget_currency, min_cost, max_cost, min_days_needed
            )
            conflicts_to_add.append(conf)

        # Deterministic Rule 3: TECHNICAL_CONFLICT (Offline + Live Cloud Sync / GPS)
        if "offline" in lower and any(k in lower for k in ["live sync", "real-time", "realtime", "continuous cloud", "live location"]):
            cid = _uid("conf")
            _, _, ev_off = find_quote_span(brief.raw_client_request, "offline")
            conf = FeasibilityConflictRecord(
                id=cid,
                assessment_id=assessment.id,
                brief_id=brief.id,
                category="TECHNICAL_CONFLICT",
                title="Offline-Only Expectation vs Continuous Real-Time Sync",
                explanation=(
                    "Completely offline operation conflicts with continuous live cloud synchronization unless complex "
                    "offline queue reconciliation rules are explicitly defined."
                ),
                severity="high",
                confidence="high",
                related_requirement_ids_json=req_codes_all[:3],
                supporting_evidence="Client mentioned offline capability alongside real-time/live cloud expectations." if not ev_off else "Offline + live sync constraints in request",
                recommended_resolution="Clarify whether offline-cached queuing with periodic sync is acceptable.",
                resolved=False,
                created_at=now,
                updated_at=now,
            )
            conf.tradeoffs = _build_default_tradeoffs(
                cid, "TECHNICAL_CONFLICT", retained_core, deferred_items, budget_currency, min_cost, max_cost, min_days_needed
            )
            conflicts_to_add.append(conf)

        # Deterministic Rule 4: DEPENDENCY_CONFLICT / REQUIREMENT_CONFLICT from existing contradictions or missing gates
        if any(k in lower for k in ["payment", "upi", "checkout"]) and not any(k in lower for k in ["razorpay", "stripe", "cashfree", "paytm", "phonepe", "paypal"]):
            payment_ids = [
                r.requirement_code or r.id
                for r in reqs
                if any(w in (r.title + " " + r.explanation).lower() for w in ["payment", "upi", "checkout"])
            ]
            cid = _uid("conf")
            conf = FeasibilityConflictRecord(
                id=cid,
                assessment_id=assessment.id,
                brief_id=brief.id,
                category="DEPENDENCY_CONFLICT",
                title="Payment Provider & Compliance Dependencies Unspecified",
                explanation=(
                    "Checkout/UPI payment flows require merchant KYC, gateway choice (e.g., Razorpay/Cashfree/Stripe), "
                    "and refund/webhook rules before integration and testing can finish."
                ),
                severity="medium",
                confidence="high",
                related_requirement_ids_json=payment_ids or req_codes_all[:2],
                supporting_evidence="Payment/UPI mentioned without gateway or settlement rules.",
                recommended_resolution="Confirm preferred gateway and whether test/live merchant credentials are ready.",
                resolved=False,
                created_at=now,
                updated_at=now,
            )
            conf.tradeoffs = _build_default_tradeoffs(
                cid, "DEPENDENCY_CONFLICT", ["Checkout UI", "Order Confirmation"], ["Live merchant settlement until KYC"], budget_currency, min_cost, max_cost, min_days_needed
            )
            conflicts_to_add.append(conf)

        # Optional Gemini semantic check (preserving honest verification)
        if payload.mode in {"auto", "gemini"}:
            gemini = GeminiService()
            if gemini.configured or payload.mode == "gemini":
                try:
                    req_lines = "\n".join(
                        f"- {r.requirement_code or r.id}: {r.title} [{r.category}] ({r.source_evidence or 'no quote'})"
                        for r in reqs
                    )
                    g_out = gemini.analyze_feasibility(
                        project_name=brief.name,
                        raw_client_request=brief.raw_client_request,
                        requirements_context=req_lines,
                        budget_hint=brief.budget_range,
                        deadline_hint=brief.target_deadline,
                    )
                    assessment.analysis_mode = "gemini"
                    if g_out.project_type:
                        assessment.project_type = g_out.project_type[:150]
                    if budget_amount is None and g_out.budget_amount is not None:
                        # Only accept Gemini budget if budget text exists in source
                        _, _, ok_b = find_quote_span(combined_text, str(int(g_out.budget_amount)))
                        if ok_b:
                            assessment.budget_amount = g_out.budget_amount
                    seen_titles = {c.title.lower() for c in conflicts_to_add}
                    for gc in g_out.conflicts[:5]:
                        if gc.title.lower() in seen_titles:
                            continue
                        # Avoid duplicating budget/deadline if rule already added same category
                        if gc.category in {c.category for c in conflicts_to_add} and gc.category in {"BUDGET_CONFLICT", "DEADLINE_CONFLICT"}:
                            continue
                        cid = _uid("conf")
                        ev_text = gc.supporting_evidence or ""
                        if ev_text:
                            s, e, ok_ev = find_quote_span(combined_text, ev_text)
                            ev_text = combined_text[s:e] if (ok_ev and s is not None and e is not None) else "Contextual AI feasibility finding (review against source notes)"
                        conf = FeasibilityConflictRecord(
                            id=cid,
                            assessment_id=assessment.id,
                            brief_id=brief.id,
                            category=gc.category,
                            title=gc.title[:220],
                            explanation=gc.explanation,
                            severity=gc.severity,
                            confidence=gc.confidence,
                            related_requirement_ids_json=[x for x in gc.related_requirement_ids if x][:8],
                            supporting_evidence=ev_text,
                            recommended_resolution=gc.recommended_resolution,
                            resolved=False,
                            created_at=now,
                            updated_at=now,
                        )
                        if gc.tradeoffs:
                            conf.tradeoffs = [
                                TradeOffOptionRecord(
                                    id=_uid("trd"),
                                    conflict_id=cid,
                                    option_label=t.option_label[:8] or chr(65 + idx),
                                    title=t.title[:220],
                                    what_changes=t.what_changes,
                                    retained_features_json=t.retained_features[:8],
                                    removed_or_postponed_json=t.removed_or_postponed[:8],
                                    timeline_impact=t.timeline_impact[:190],
                                    budget_impact=t.budget_impact[:190],
                                    risks_and_assumptions=t.risks_and_assumptions,
                                    is_selected=False,
                                )
                                for idx, t in enumerate(gc.tradeoffs[:3])
                            ]
                        else:
                            conf.tradeoffs = _build_default_tradeoffs(
                                cid, gc.category, retained_core, deferred_items, budget_currency, min_cost, max_cost, min_days_needed
                            )
                        conflicts_to_add.append(conf)
                except (GeminiUnavailableError, GeminiAPIError):
                    if payload.mode == "gemini":
                        raise

        assessment.conflicts = conflicts_to_add
        high_conflicts = sum(1 for c in conflicts_to_add if c.severity == "high")
        if budget_amount is None and deadline_days is None and not conflicts_to_add:
            assessment.status = "insufficient_info"
            assessment.summary = (
                "No explicit budget or delivery deadline was stated in the client request. "
                "Clarify budget and target launch window before finalizing scope commitments."
            )
        elif high_conflicts >= 1:
            assessment.status = "infeasible"
            assessment.summary = (
                f"Detected {len(conflicts_to_add)} feasibility conflict(s) ({high_conflicts} high-severity) "
                "across stated budget, timeline, dependencies, or technical constraints. Review trade-off options with the client."
            )
        elif conflicts_to_add:
            assessment.status = "caution"
            assessment.summary = (
                f"Detected {len(conflicts_to_add)} moderate dependency/feasibility warning(s) to resolve before build."
            )
        else:
            assessment.status = "feasible"
            assessment.summary = "No critical budget, timeline, or technical contradictions detected under current assumptions."

        db.commit()
        db.refresh(assessment)
        return FeasibilityService.assessment_to_schema(assessment)

    @staticmethod
    def select_tradeoff(
        db: Session,
        *,
        conflict: FeasibilityConflictRecord,
        tradeoff_id: str,
        resolve_conflict: bool = True,
    ) -> FeasibilityConflictSchema:
        target = next((t for t in conflict.tradeoffs if t.id == tradeoff_id), None)
        if target is None:
            raise BriefReadyError("Selected trade-off option was not found on this conflict.", status_code=404, code="tradeoff_not_found")
        for opt in conflict.tradeoffs:
            opt.is_selected = opt.id == tradeoff_id
        conflict.selected_tradeoff_id = tradeoff_id
        conflict.resolved = bool(resolve_conflict)
        conflict.updated_at = _now_iso()
        db.commit()
        db.refresh(conflict)
        return FeasibilityConflictSchema(
            id=conflict.id,
            assessment_id=conflict.assessment_id,
            brief_id=conflict.brief_id,
            category=conflict.category,  # type: ignore[arg-type]
            title=conflict.title,
            explanation=conflict.explanation,
            severity=conflict.severity,  # type: ignore[arg-type]
            confidence=conflict.confidence if conflict.confidence in {"high", "medium", "low"} else "medium",  # type: ignore[arg-type]
            related_requirement_ids=list(conflict.related_requirement_ids_json or []),
            supporting_evidence=conflict.supporting_evidence or "",
            recommended_resolution=conflict.recommended_resolution or "",
            selected_tradeoff_id=conflict.selected_tradeoff_id,
            resolved=bool(conflict.resolved),
            tradeoffs=[
                TradeOffOptionSchema(
                    id=t.id,
                    conflict_id=t.conflict_id,
                    option_label=t.option_label,
                    title=t.title,
                    what_changes=t.what_changes,
                    retained_features_json=list(t.retained_features_json or []),
                    removed_or_postponed_json=list(t.removed_or_postponed_json or []),
                    timeline_impact=t.timeline_impact,
                    budget_impact=t.budget_impact,
                    risks_and_assumptions=t.risks_and_assumptions,
                    is_selected=bool(t.is_selected),
                )
                for t in conflict.tradeoffs
            ],
            created_at=conflict.created_at,
            updated_at=conflict.updated_at,
        )
