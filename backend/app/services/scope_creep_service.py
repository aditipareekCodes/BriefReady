import re
import uuid
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..exceptions import GeminiAPIError, GeminiUnavailableError
from ..models import (
    BriefRecord,
    ChangeRequestRecord,
    FreelancerProfileRecord,
    RequirementRecord,
    ScenarioRecord,
)
from ..schemas import (
    AnalyzeChangeRequestInput,
    ChangeRequestSchema,
    DecideChangeRequestInput,
)
from .agreement_service import AgreementService
from .gemini_service import GeminiService


def _uid(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _tokenize(text: str) -> set[str]:
    stop = {"with", "from", "that", "this", "want", "need", "also", "website", "system", "feature"}
    return {w for w in re.findall(r"[a-z0-9]{3,}", (text or "").lower()) if w not in stop}


def _estimate_change_hours(text: str) -> tuple[float, list[str]]:
    lower = text.lower()
    if any(k in lower for k in ["live chat", "chat", "websocket", "video", "gps", "tracking", "erp"]):
        return 18.0, ["Real-time messaging / state sync backend", "Notification & moderation controls"]
    if any(k in lower for k in ["analytics", "dashboard", "export", "report", "multi-vendor"]):
        return 12.0, ["Role permission checks", "Reporting queries & UI views"]
    if any(k in lower for k in ["payment", "subscription", "wallet", "refund", "stripe", "upi"]):
        return 14.0, ["Payment webhook verification", "Failure/refund state handling"]
    return 8.0, ["Schema/API update", "UI implementation & QA regression"]


class ScopeCreepService:
    """
    Feature 5: Scope Creep Radar comparing new client/developer requests against
    the approved brief scope, generating Change Requests, and versioning approved changes.
    """

    @staticmethod
    def to_schema(rec: ChangeRequestRecord) -> ChangeRequestSchema:
        return ChangeRequestSchema(
            id=rec.id,
            brief_id=rec.brief_id,
            title=rec.title,
            request_text=rec.request_text,
            classification=(
                rec.classification if rec.classification in {"IN_SCOPE", "OUT_OF_SCOPE", "AMBIGUOUS"} else "OUT_OF_SCOPE"  # type: ignore[arg-type]
            ),
            matched_requirement_id=rec.matched_requirement_id,
            matched_requirement_code=rec.matched_requirement_code,
            agreement_evidence=rec.agreement_evidence,
            explanation=rec.explanation,
            confidence=(
                rec.confidence if rec.confidence in {"high", "medium", "low"} else "medium"  # type: ignore[arg-type]
            ),
            estimated_additional_hours=rec.estimated_additional_hours,
            estimated_additional_cost=rec.estimated_additional_cost,
            currency_code=rec.currency_code,
            deadline_impact=rec.deadline_impact,
            dependencies=list(rec.dependencies_json or []),
            risks=list(rec.risks_json or []),
            assumptions=list(rec.assumptions_json or []),
            status=(
                rec.status if rec.status in {"proposed", "approved", "rejected"} else "proposed"  # type: ignore[arg-type]
            ),
            freelancer_decision=rec.freelancer_decision,
            client_decision=rec.client_decision,
            resulting_version_number=rec.resulting_version_number,
            created_at=rec.created_at,
            updated_at=rec.updated_at,
        )

    @staticmethod
    def list_requests(db: Session, brief_id: str) -> list[ChangeRequestSchema]:
        rows = list(
            db.scalars(
                select(ChangeRequestRecord)
                .where(ChangeRequestRecord.brief_id == brief_id)
                .order_by(ChangeRequestRecord.created_at.desc())
            ).all()
        )
        return [ScopeCreepService.to_schema(r) for r in rows]

    @staticmethod
    def analyze_request(
        db: Session,
        *,
        brief: BriefRecord,
        freelancer_id: str,
        payload: AnalyzeChangeRequestInput,
    ) -> ChangeRequestSchema:
        now = _now_iso()
        profile = db.scalars(
            select(FreelancerProfileRecord).where(
                FreelancerProfileRecord.freelancer_id == freelancer_id
            )
        ).first()
        hourly_rate = float(
            payload.hourly_rate
            or (profile.hourly_rate if profile and getattr(profile, "hourly_rate", None) else 1000.0)
        )
        currency_code = (
            payload.currency_code
            or (profile.currency_code if profile and getattr(profile, "currency_code", None) else "INR")
            or "INR"
        ).upper()

        reqs: list[RequirementRecord] = list(brief.requirements)
        req_tokens = _tokenize(payload.request_text + " " + payload.title)

        best_req: Optional[RequirementRecord] = None
        best_overlap = 0
        for r in reqs:
            r_toks = _tokenize(r.title + " " + r.explanation + " " + (r.source_evidence or ""))
            overlap = len(req_tokens & r_toks)
            if overlap > best_overlap:
                best_overlap = overlap
                best_req = r

        classification = "OUT_OF_SCOPE"
        confidence = "medium"
        explanation = "No matching requirement was found in the current approved project brief."
        est_hours, deps = _estimate_change_hours(payload.request_text)
        risks = ["Adding new functionality mid-build affects testing budget and milestone target."]
        assumptions = [
            f"Estimated additional effort ({est_hours} hrs × {currency_code} {hourly_rate:,.0f}/hr) is an illustrative change-request estimate only.",
        ]
        deadline_impact = f"+{max(1, int(round(est_hours / 6.0)))}–{max(2, int(round(est_hours / 4.0)))} working days (estimate)"

        if best_req is not None and best_overlap >= 3:
            classification = "IN_SCOPE"
            confidence = "high"
            est_hours = 0.0
            deadline_impact = "No extra days if matching existing specification"
            explanation = (
                f"Matches existing requirement {best_req.requirement_code or best_req.id} ('{best_req.title}') "
                "covered in the project brief."
            )
        elif best_req is not None and best_overlap in {1, 2}:
            classification = "AMBIGUOUS"
            confidence = "medium"
            est_hours = round(est_hours * 0.6, 1)
            explanation = (
                f"Partially touches {best_req.requirement_code or best_req.id} ('{best_req.title}'), "
                "but exact boundaries and extra expectations need confirmation."
            )

        # Optional Gemini refinement (verifying matched code actually exists!)
        if payload.mode in {"auto", "gemini"}:
            gemini = GeminiService()
            if gemini.configured or payload.mode == "gemini":
                try:
                    ctx = "\n".join(
                        f"- {r.requirement_code or f'BR-{idx+1:03d}'}: {r.title} [{r.category}] ({r.source_evidence or 'no quote'})"
                        for idx, r in enumerate(reqs)
                    )
                    g_out = gemini.analyze_scope_creep(
                        project_name=brief.name,
                        approved_requirements_context=ctx,
                        new_request_text=f"{payload.title}: {payload.request_text}",
                    )
                    classification = g_out.classification
                    confidence = g_out.confidence
                    explanation = g_out.explanation
                    if g_out.matched_requirement_code:
                        found = next(
                            (r for r in reqs if (r.requirement_code or "").upper() == g_out.matched_requirement_code.upper()),
                            None,
                        )
                        if found is not None:
                            best_req = found
                    elif classification == "OUT_OF_SCOPE":
                        best_req = None
                    if classification == "IN_SCOPE":
                        est_hours = 0.0
                    elif g_out.estimated_additional_hours > 0:
                        est_hours = round(float(g_out.estimated_additional_hours), 1)
                    if g_out.deadline_impact:
                        deadline_impact = g_out.deadline_impact[:190]
                    if g_out.dependencies:
                        deps = g_out.dependencies[:6]
                    if g_out.risks:
                        risks = g_out.risks[:6]
                    if g_out.assumptions:
                        assumptions = g_out.assumptions[:5] + assumptions
                except (GeminiUnavailableError, GeminiAPIError):
                    if payload.mode == "gemini":
                        raise

        matched_id = best_req.id if (best_req and classification != "OUT_OF_SCOPE") else None
        matched_code = (best_req.requirement_code or None) if matched_id and best_req else None
        ag_evidence = (
            (best_req.source_evidence or f"Approved requirement: {best_req.title}")
            if matched_id and best_req
            else "Not covered by current approved scope."
        )

        rec = ChangeRequestRecord(
            id=_uid("chg"),
            brief_id=brief.id,
            freelancer_id=freelancer_id,
            title=payload.title.strip(),
            request_text=payload.request_text.strip(),
            classification=classification,
            matched_requirement_id=matched_id,
            matched_requirement_code=matched_code,
            agreement_evidence=ag_evidence,
            explanation=explanation,
            confidence=confidence,
            estimated_additional_hours=est_hours,
            estimated_additional_cost=round(est_hours * hourly_rate, 2),
            currency_code=currency_code,
            deadline_impact=deadline_impact,
            dependencies_json=deps,
            risks_json=risks,
            assumptions_json=assumptions,
            status="proposed",
            freelancer_decision="pending",
            client_decision="pending",
            resulting_version_number=None,
            created_at=now,
            updated_at=now,
        )
        db.add(rec)
        db.commit()
        db.refresh(rec)
        return ScopeCreepService.to_schema(rec)

    @staticmethod
    def decide_request(
        db: Session,
        *,
        brief: BriefRecord,
        change_req: ChangeRequestRecord,
        freelancer_id: str,
        payload: DecideChangeRequestInput,
    ) -> ChangeRequestSchema:
        now = _now_iso()
        if payload.actor_role == "freelancer":
            change_req.freelancer_decision = payload.decision
        else:
            change_req.client_decision = payload.decision

        if payload.decision == "rejected":
            change_req.status = "rejected"
            change_req.updated_at = now
            db.commit()
            db.refresh(change_req)
            return ScopeCreepService.to_schema(change_req)

        # Approved change request -> preserve prior agreement version and create a new scope version + requirement!
        if change_req.status != "approved":
            change_req.status = "approved"
            if change_req.classification != "IN_SCOPE":
                next_pos = len(brief.requirements)
                next_code = f"BR-{next_pos + 1:03d}"
                new_req = RequirementRecord(
                    id=_uid("req"),
                    brief_id=brief.id,
                    position=next_pos,
                    requirement_code=next_code,
                    title=change_req.title[:280],
                    explanation=change_req.request_text,
                    category="confirmed",
                    source_evidence=change_req.request_text[:400],
                    evidence_source="client_questionnaire",
                    verification_status="confirmed",
                    impact_level="medium",
                    scope_bucket="should_have",
                    dependencies_json=[],
                    origin="user_edited",
                    created_at=now,
                    updated_at=now,
                    confirmation_history_json=[
                        {
                            "action": "change_request_approved",
                            "changeRequestId": change_req.id,
                            "actor": payload.actor_role,
                            "timestamp": now,
                        }
                    ],
                )
                db.add(new_req)
                db.add(
                    ScenarioRecord(
                        id=_uid("scn"),
                        brief_id=brief.id,
                        title=f"Approved CR: {change_req.title}",
                        original_summary=f"Original approved scope v{brief.current_agreement_version or 1}",
                        proposed_change=change_req.request_text,
                        created_at=now,
                        status="accepted",
                        added_requirements_json=[f"{next_code}: {change_req.title}"],
                        removed_requirements_json=[],
                        modified_requirements_json=[],
                        affected_components_json=list(change_req.dependencies_json or []),
                        dependencies_json=[],
                        new_decisions_required_json=[],
                        possible_risks_json=list(change_req.risks_json or []),
                        questions_for_client_json=[],
                        consequence_summary=(
                            f"Approved change adds +{change_req.estimated_additional_hours}h "
                            f"({change_req.currency_code} {change_req.estimated_additional_cost:,.0f} est.)."
                        ),
                        estimated_debt_delta=0,
                    )
                )
                db.flush()
                db.refresh(brief)
                new_ver = AgreementService.create_version(
                    db,
                    brief=brief,
                    freelancer_id=freelancer_id,
                    change_summary=f"Change Request {change_req.id} approved: {change_req.title}",
                )
                change_req.resulting_version_number = new_ver.version_number

        change_req.updated_at = now
        db.commit()
        db.refresh(change_req)
        return ScopeCreepService.to_schema(change_req)
