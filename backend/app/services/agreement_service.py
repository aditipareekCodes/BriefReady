import copy
import hashlib
import json
import uuid
from datetime import datetime, timezone
from typing import Literal, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..exceptions import BriefReadyError, GeminiAPIError, GeminiUnavailableError
from ..models import (
    AcceptanceTestRecord,
    ApprovalRecord,
    ApprovedBriefVersionRecord,
    BriefRecord,
    RequirementRecord,
)
from ..schemas import (
    AcceptanceTestSchema,
    AgreementApprovalItemSchema,
    AgreementVerifyResponse,
    ApprovedBriefVersionSchema,
    TestIntegrityRequest,
    TestIntegrityResponse,
)
from .gemini_service import GeminiService


def _uid(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def compute_canonical_sha256(snapshot: dict) -> str:
    canonical = json.dumps(snapshot, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def _build_deterministic_gwt(req: RequirementRecord) -> tuple[str, str, str, bool, Optional[str]]:
    title_l = req.title.lower()
    if req.category != "confirmed":
        return (
            "a user interacts with this unconfirmed requirement",
            "clarification is still pending",
            "expected behavior must be confirmed with the client before acceptance testing",
            True,
            "Requirement is currently unclear or missing evidence; clarify details before locking test assertions.",
        )
    if any(k in title_l for k in ["login", "auth", "register", "signup"]):
        return (
            "a registered user with valid credentials",
            "they submit the authentication form",
            "they should access their authorized workspace and receive an active session",
            False,
            None,
        )
    if any(k in title_l for k in ["payment", "upi", "checkout", "billing"]):
        return (
            "a customer with items in their cart on checkout",
            "they complete payment via the agreed payment gateway",
            "the order is recorded with verified payment status and receipt confirmation",
            False,
            None,
        )
    if any(k in title_l for k in ["search", "filter"]):
        return (
            "catalog products exist in the system",
            "a user searches or applies filter parameters",
            "matching items are displayed accurately with empty-state handling if none match",
            False,
            None,
        )
    if any(k in title_l for k in ["order tracking", "tracking", "status"]):
        return (
            "an order has been placed in the system",
            "the user opens the order tracking view",
            "current fulfillment status and latest update timestamp are displayed accurately",
            False,
            None,
        )
    return (
        f"the system satisfies prerequisite scope for {req.requirement_code or 'this feature'}",
        f"an authorized user performs the workflow for '{req.title}'",
        "the system completes the action according to the approved specification and persists state reliably",
        False,
        None,
    )


class AgreementService:
    """
    Feature 4: Verifiable Digital Agreement Record (SHA-256 fingerprint + dual approval)
    and Auto-Acceptance Tests (Given / When / Then).
    Note: SHA-256 detects modifications accurately; it does not claim legal notarization.
    """

    @staticmethod
    def version_to_schema(rec: ApprovedBriefVersionRecord) -> ApprovedBriefVersionSchema:
        return ApprovedBriefVersionSchema(
            id=rec.id,
            brief_id=rec.brief_id,
            version_number=rec.version_number,
            sha256_hash=rec.sha256_hash,
            status=(
                rec.status if rec.status in {"pending_signatures", "approved", "superseded"} else "pending_signatures"  # type: ignore[arg-type]
            ),
            freelancer_approved_at=rec.freelancer_approved_at,
            client_approved_at=rec.client_approved_at,
            change_summary=rec.change_summary,
            canonical_snapshot=dict(rec.canonical_snapshot_json or {}),
            approvals=[
                AgreementApprovalItemSchema(
                    id=a.id,
                    version_id=a.version_id,
                    user_id=a.user_id,
                    user_role=a.user_role if a.user_role in {"freelancer", "client"} else "freelancer",  # type: ignore[arg-type]
                    actor_name=a.actor_name,
                    approval_status=a.approval_status,
                    document_hash=a.document_hash,
                    approved_at=a.approved_at,
                )
                for a in rec.approvals
            ],
            last_verified_at=rec.last_verified_at,
            created_at=rec.created_at,
        )

    @staticmethod
    def test_to_schema(rec: AcceptanceTestRecord) -> AcceptanceTestSchema:
        return AcceptanceTestSchema(
            id=rec.id,
            brief_id=rec.brief_id,
            requirement_id=rec.requirement_id,
            requirement_code=rec.requirement_code,
            requirement_title=rec.requirement_title,
            given_clause=rec.given_clause,
            when_clause=rec.when_clause,
            then_clause=rec.then_clause,
            test_status=(
                rec.test_status if rec.test_status in {"ready", "needs_clarification", "verified_by_human"} else "ready"  # type: ignore[arg-type]
            ),
            clarification_note=rec.clarification_note,
            created_at=rec.created_at,
            updated_at=rec.updated_at,
        )

    @staticmethod
    def build_canonical_snapshot(
        brief: BriefRecord, version_number: int, *, agreement_id: Optional[str] = None
    ) -> dict:
        confirmed = []
        unresolved = []
        for idx, r in enumerate(brief.requirements):
            code = r.requirement_code or f"BR-{idx + 1:03d}"
            entry = {
                "code": code,
                "id": r.id,
                "title": r.title,
                "explanation": r.explanation,
                "sourceEvidence": r.source_evidence,
                "verificationStatus": r.verification_status,
                "scopeBucket": r.scope_bucket,
            }
            if r.category == "confirmed":
                confirmed.append(entry)
            else:
                unresolved.append({**entry, "category": r.category})
        final_brief = dict(brief.final_brief_json or {})
        snapshot = {
            "briefId": brief.id,
            "versionNumber": version_number,
            "projectName": brief.name,
            "clientName": brief.client_name,
            "clientEmail": brief.client_email,
            "budgetRange": brief.budget_range,
            "targetDeadline": brief.target_deadline,
            "confirmedRequirements": confirmed,
            "unresolvedItemsSeparate": unresolved,
            "finalBrief": final_brief,
        }
        if agreement_id:
            snapshot["agreementId"] = agreement_id
        return snapshot

    @staticmethod
    def list_versions(db: Session, brief_id: str) -> list[ApprovedBriefVersionSchema]:
        rows = list(
            db.scalars(
                select(ApprovedBriefVersionRecord)
                .where(ApprovedBriefVersionRecord.brief_id == brief_id)
                .order_by(ApprovedBriefVersionRecord.version_number.desc())
            ).all()
        )
        return [AgreementService.version_to_schema(v) for v in rows]

    @staticmethod
    def create_version(
        db: Session,
        *,
        brief: BriefRecord,
        freelancer_id: str,
        change_summary: str = "Snapshot created for sign-off",
    ) -> ApprovedBriefVersionSchema:
        now = _now_iso()
        existing = list(
            db.scalars(
                select(ApprovedBriefVersionRecord)
                .where(ApprovedBriefVersionRecord.brief_id == brief.id)
                .order_by(ApprovedBriefVersionRecord.version_number.desc())
            ).all()
        )
        next_num = (existing[0].version_number + 1) if existing else 1
        version_id = _uid("agv")
        snapshot = AgreementService.build_canonical_snapshot(brief, next_num, agreement_id=version_id)
        sha = compute_canonical_sha256(snapshot)

        # Preserve prior approved versions intact; mark previous pending snapshots superseded
        for prev in existing:
            if prev.status == "pending_signatures":
                prev.status = "superseded"

        rec = ApprovedBriefVersionRecord(
            id=version_id,
            brief_id=brief.id,
            freelancer_id=freelancer_id,
            version_number=next_num,
            canonical_snapshot_json=snapshot,
            sha256_hash=sha,
            status="pending_signatures",
            freelancer_approved_at=None,
            client_approved_at=None,
            change_summary=change_summary[:480],
            created_at=now,
        )
        brief.current_agreement_version = next_num
        brief.updated_at = now
        db.add(rec)
        db.commit()
        db.refresh(rec)
        return AgreementService.version_to_schema(rec)

    @staticmethod
    def record_approval(
        db: Session,
        *,
        brief: BriefRecord,
        version: ApprovedBriefVersionRecord,
        user_id: str,
        user_role: Literal["freelancer", "client"],
        actor_name: str,
        ip_address: Optional[str] = None,
    ) -> ApprovedBriefVersionSchema:
        # Verify hash hasn't been tampered with before recording approval
        recomputed = compute_canonical_sha256(version.canonical_snapshot_json or {})
        if recomputed != version.sha256_hash:
            raise BriefReadyError(
                "Agreement snapshot integrity mismatch; cannot approve modified version.",
                status_code=409,
                code="agreement_hash_mismatch",
            )

        existing_role = next((a for a in version.approvals if a.user_role == user_role), None)
        if existing_role is not None:
            return AgreementService.version_to_schema(version)

        now = _now_iso()
        db.add(
            ApprovalRecord(
                id=_uid("apr"),
                brief_id=brief.id,
                version_id=version.id,
                user_id=user_id,
                user_role=user_role,
                actor_name=actor_name[:190],
                approval_status="approved",
                document_hash=version.sha256_hash,
                ip_address=ip_address,
                approved_at=now,
            )
        )
        if user_role == "freelancer":
            version.freelancer_approved_at = now
        else:
            version.client_approved_at = now

        if version.freelancer_approved_at and version.client_approved_at:
            version.status = "approved"
            brief.status = "ready"

        db.commit()
        db.refresh(version)
        return AgreementService.version_to_schema(version)

    @staticmethod
    def verify_version_integrity(
        version: ApprovedBriefVersionRecord,
        *,
        db: Optional[Session] = None,
        brief: Optional[BriefRecord] = None,
    ) -> AgreementVerifyResponse:
        computed = compute_canonical_sha256(version.canonical_snapshot_json or {})
        valid = computed == version.sha256_hash
        checked_at = _now_iso()
        if db is not None:
            version.last_verified_at = checked_at
            db.commit()
            db.refresh(version)

        snapshot = dict(version.canonical_snapshot_json or {})
        project_name = (brief.name if brief is not None else None) or str(snapshot.get("projectName") or "")
        ver_status = (
            version.status
            if version.status in {"pending_signatures", "approved", "superseded"}
            else "pending_signatures"
        )
        if valid:
            note = (
                "SHA-256 matches the mutually approved agreement snapshot. No content modifications detected. "
                "Note: SHA-256 verifies data integrity only, not legal notarization or biometric identity."
                if ver_status == "approved"
                else "SHA-256 matches the saved draft snapshot (pending mutual approval). "
                "Note: Draft agreements are not yet mutually approved."
            )
        else:
            note = (
                "WARNING: Recalculated SHA-256 hash does not match the stored fingerprint! "
                "Agreement contents differ from the approved snapshot."
            )
        return AgreementVerifyResponse(
            version_id=version.id,
            version_number=version.version_number,
            stored_hash=version.sha256_hash,
            computed_hash=computed,
            integrity_valid=valid,
            checked_at=checked_at,
            note=note,
            project_name=project_name or None,
            agreement_status=ver_status,  # type: ignore[arg-type]
            freelancer_approved_at=version.freelancer_approved_at,
            client_approved_at=version.client_approved_at,
            last_verified_at=version.last_verified_at or checked_at,
            change_summary=version.change_summary,
            approvals=[
                AgreementApprovalItemSchema(
                    id=a.id,
                    version_id=a.version_id,
                    user_id=a.user_id,
                    user_role=a.user_role if a.user_role in {"freelancer", "client"} else "freelancer",  # type: ignore[arg-type]
                    actor_name=a.actor_name,
                    approval_status=a.approval_status,
                    document_hash=a.document_hash,
                    approved_at=a.approved_at,
                )
                for a in version.approvals
            ],
        )

    @staticmethod
    def test_version_integrity(
        version: ApprovedBriefVersionRecord,
        payload: TestIntegrityRequest,
    ) -> TestIntegrityResponse:
        """
        Compute a SHA-256 fingerprint for a temporary, non-persisted demonstration copy of an
        agreement snapshot so users can verify how even minor edits invalidate the fingerprint
        without ever modifying real agreement data.
        """
        temp_snapshot = copy.deepcopy(version.canonical_snapshot_json or {})
        modified_fields: list[str] = []

        if payload.budget_range is not None and payload.budget_range.strip():
            val = payload.budget_range.strip()
            if val != (temp_snapshot.get("budgetRange") or ""):
                temp_snapshot["budgetRange"] = val
                modified_fields.append("budgetRange")

        if payload.target_deadline is not None and payload.target_deadline.strip():
            val = payload.target_deadline.strip()
            if val != (temp_snapshot.get("targetDeadline") or ""):
                temp_snapshot["targetDeadline"] = val
                modified_fields.append("targetDeadline")

        if payload.deliverable is not None and payload.deliverable.strip():
            val = payload.deliverable.strip()
            final_brief = dict(temp_snapshot.get("finalBrief") or {})
            deliverables = list(final_brief.get("deliverables") or [])
            if deliverables:
                if val != deliverables[0]:
                    deliverables[0] = val
                    modified_fields.append("deliverables")
            else:
                deliverables = [val]
                modified_fields.append("deliverables")
            final_brief["deliverables"] = deliverables
            temp_snapshot["finalBrief"] = final_brief

        if payload.requirement_title is not None and payload.requirement_title.strip():
            val = payload.requirement_title.strip()
            reqs = list(temp_snapshot.get("confirmedRequirements") or [])
            if reqs:
                first = dict(reqs[0])
                if val != (first.get("title") or ""):
                    first["title"] = val
                    reqs[0] = first
                    modified_fields.append("confirmedRequirements")
            else:
                reqs = [{"code": "DEMO-001", "title": val}]
                modified_fields.append("confirmedRequirements")
            temp_snapshot["confirmedRequirements"] = reqs

        modified_hash = compute_canonical_sha256(temp_snapshot)
        integrity_valid = modified_hash == version.sha256_hash
        if integrity_valid:
            explanation = (
                "No fields differed from the saved agreement snapshot, so the demonstration copy produces "
                "the exact same SHA-256 fingerprint. Edit a budget, timeline, deliverable, or requirement to see it change."
            )
        else:
            explanation = (
                f"Changing {', '.join(modified_fields)} in the temporary demonstration copy altered the canonical "
                "JSON payload, producing a completely different SHA-256 fingerprint. The actual saved agreement remains untouched."
            )
        return TestIntegrityResponse(
            version_id=version.id,
            version_number=version.version_number,
            original_hash=version.sha256_hash,
            modified_hash=modified_hash,
            integrity_valid=integrity_valid,
            is_demo_test=True,
            modified_fields=modified_fields,
            explanation=explanation,
            checked_at=_now_iso(),
        )

    @staticmethod
    def list_acceptance_tests(db: Session, brief_id: str) -> list[AcceptanceTestSchema]:
        rows = list(
            db.scalars(
                select(AcceptanceTestRecord)
                .where(AcceptanceTestRecord.brief_id == brief_id)
                .order_by(AcceptanceTestRecord.requirement_code.asc())
            ).all()
        )
        return [AgreementService.test_to_schema(t) for t in rows]

    @staticmethod
    def generate_acceptance_tests(
        db: Session,
        *,
        brief: BriefRecord,
        mode: Literal["auto", "demo", "gemini"] = "auto",
    ) -> list[AcceptanceTestSchema]:
        now = _now_iso()
        reqs = list(brief.requirements)
        if not reqs:
            return []

        gemini_map: dict = {}
        if mode in {"auto", "gemini"}:
            gemini = GeminiService()
            if gemini.configured or mode == "gemini":
                try:
                    ctx = "\n".join(
                        f"- {r.id} ({r.requirement_code or 'BR'}): {r.title} [{r.category}] - {r.explanation}"
                        for r in reqs
                    )
                    g_out = gemini.generate_acceptance_tests(
                        project_name=brief.name,
                        requirements_context=ctx,
                    )
                    gemini_map = {item.requirement_id: item for item in g_out.tests}
                except (GeminiUnavailableError, GeminiAPIError):
                    if mode == "gemini":
                        raise

        # Preserve human-verified tests, replace/upsert unverified ones
        existing = {
            t.requirement_id: t
            for t in db.scalars(
                select(AcceptanceTestRecord).where(AcceptanceTestRecord.brief_id == brief.id)
            ).all()
        }

        for idx, req in enumerate(reqs):
            code = req.requirement_code or f"BR-{idx + 1:03d}"
            cur = existing.get(req.id)
            if cur and cur.test_status == "verified_by_human":
                continue

            g_item = gemini_map.get(req.id)
            if g_item:
                given_c = g_item.given_clause
                when_c = g_item.when_clause
                then_c = g_item.then_clause
                needs_clar = bool(g_item.needs_clarification) or req.category != "confirmed"
                clar_note = g_item.clarification_note or (
                    "Clarify open details before marking acceptance test ready." if needs_clar else None
                )
            else:
                given_c, when_c, then_c, needs_clar, clar_note = _build_deterministic_gwt(req)

            status_val = "needs_clarification" if needs_clar else "ready"
            if cur is None:
                db.add(
                    AcceptanceTestRecord(
                        id=_uid("at"),
                        brief_id=brief.id,
                        requirement_id=req.id,
                        requirement_code=code,
                        requirement_title=req.title,
                        given_clause=given_c,
                        when_clause=when_c,
                        then_clause=then_c,
                        test_status=status_val,
                        clarification_note=clar_note,
                        created_at=now,
                        updated_at=now,
                    )
                )
            else:
                cur.requirement_code = code
                cur.requirement_title = req.title
                cur.given_clause = given_c
                cur.when_clause = when_c
                cur.then_clause = then_c
                cur.test_status = status_val
                cur.clarification_note = clar_note
                cur.updated_at = now

        db.commit()
        return AgreementService.list_acceptance_tests(db, brief.id)
