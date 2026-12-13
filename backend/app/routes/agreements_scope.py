import os
import re
from typing import Literal, Optional

from fastapi import APIRouter, Depends, File, Form, Request, UploadFile, status
from pydantic import ValidationError
from sqlalchemy.orm import Session

from ..auth_deps import get_current_freelancer, get_owned_brief_or_404
from ..database import get_db
from ..exceptions import BriefNotFoundError, BriefReadyError, EntityNotFoundError
from ..models import (
    AcceptanceTestRecord,
    ApprovedBriefVersionRecord,
    BriefRecord,
    ChangeRequestRecord,
    FreelancerRecord,
)
from ..rate_limit import ai_analysis_limiter, get_client_ip
from ..schemas import (
    AcceptanceTestSchema,
    AgreementApproveRequest,
    AgreementVerifyResponse,
    AnalyzeChangeRequestInput,
    ApprovedBriefVersionSchema,
    ChangeRequestActionInput,
    CreateAgreementVersionRequest,
    ScopeIntegrationScanResponse,
    DecideChangeRequestInput,
    TestIntegrityRequest,
    TestIntegrityResponse,
)
from ..schemas_scope import (
    AnalysisBaselineSchema,
    ChangeRequestDetailSchema,
    ImpactProposalEditInput,
    ReanalyzeChangeRequestInput,
    ScopeIntakeFields,
    ScopeRadarDashboardSchema,
    ScopeVersionSchema,
)
from ..services.agreement_service import AgreementService
from ..services.audit_service import log_security_event
from ..services.scope_creep_service import ScopeCreepService

router = APIRouter(prefix="/api", tags=["agreements-and-scope-creep"])


# --- Feature 4: Verifiable Agreement ("Notarized Brief") & Acceptance Tests ---


@router.get("/briefs/{brief_id}/agreements", response_model=list[ApprovedBriefVersionSchema])
def list_agreement_versions(
    brief_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> list[ApprovedBriefVersionSchema]:
    get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    return AgreementService.list_versions(db, brief_id)


@router.post(
    "/briefs/{brief_id}/agreements/versions",
    response_model=ApprovedBriefVersionSchema,
    status_code=status.HTTP_201_CREATED,
)
def create_agreement_version(
    brief_id: str,
    payload: CreateAgreementVersionRequest,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ApprovedBriefVersionSchema:
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    ver = AgreementService.create_version(
        db,
        brief=brief,
        freelancer_id=current_freelancer.id,
        change_summary=payload.change_summary,
    )
    log_security_event(
        db,
        event_type="agreement_version_created",
        actor_type="freelancer",
        freelancer_id=current_freelancer.id,
        resource_type="agreement_version",
        resource_id=ver.id,
        detail=f"Created agreement v{ver.version_number} (sha256={ver.sha256_hash[:12]}...).",
        ip_address=get_client_ip(request),
        commit=True,
    )
    return ver


@router.post("/briefs/{brief_id}/agreements/approve", response_model=ApprovedBriefVersionSchema)
def freelancer_approve_agreement(
    brief_id: str,
    payload: AgreementApproveRequest,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ApprovedBriefVersionSchema:
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    versions = AgreementService.list_versions(db, brief_id)
    if not versions:
        created = AgreementService.create_version(
            db,
            brief=brief,
            freelancer_id=current_freelancer.id,
            change_summary="Initial agreement snapshot for approval",
        )
        ver_id = created.id
    else:
        ver_id = payload.version_id or versions[0].id

    ver_rec = db.get(ApprovedBriefVersionRecord, ver_id)
    if ver_rec is None or ver_rec.brief_id != brief_id:
        raise EntityNotFoundError("ApprovedBriefVersion", ver_id)

    res = AgreementService.record_approval(
        db,
        brief=brief,
        version=ver_rec,
        user_id=current_freelancer.id,
        user_role="freelancer",
        actor_name=current_freelancer.full_name,
        ip_address=get_client_ip(request),
    )
    log_security_event(
        db,
        event_type="agreement_approved_freelancer",
        actor_type="freelancer",
        freelancer_id=current_freelancer.id,
        resource_type="agreement_version",
        resource_id=ver_rec.id,
        detail=f"Freelancer approved agreement v{res.version_number}.",
        ip_address=get_client_ip(request),
        commit=True,
    )
    return res


@router.get("/briefs/{brief_id}/agreements/{version_id}/verify", response_model=AgreementVerifyResponse)
def verify_agreement_hash(
    brief_id: str,
    version_id: str,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> AgreementVerifyResponse:
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    ver_rec = db.get(ApprovedBriefVersionRecord, version_id)
    if ver_rec is None or ver_rec.brief_id != brief_id:
        raise EntityNotFoundError("ApprovedBriefVersion", version_id)
    res = AgreementService.verify_version_integrity(ver_rec, db=db, brief=brief)
    log_security_event(
        db,
        event_type="agreement_integrity_verified" if res.integrity_valid else "agreement_integrity_mismatch",
        actor_type="freelancer",
        freelancer_id=current_freelancer.id,
        resource_type="agreement_version",
        resource_id=ver_rec.id,
        detail=f"Integrity check for agreement v{res.version_number}: valid={res.integrity_valid}.",
        ip_address=get_client_ip(request),
        commit=True,
    )
    return res


@router.post("/briefs/{brief_id}/agreements/{version_id}/verify", response_model=AgreementVerifyResponse)
def scan_verify_agreement_hash(
    brief_id: str,
    version_id: str,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> AgreementVerifyResponse:
    return verify_agreement_hash(
        brief_id=brief_id,
        version_id=version_id,
        request=request,
        current_freelancer=current_freelancer,
        db=db,
    )


@router.post("/briefs/{brief_id}/agreements/{version_id}/test-integrity", response_model=TestIntegrityResponse)
def test_agreement_integrity_demo(
    brief_id: str,
    version_id: str,
    payload: TestIntegrityRequest,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> TestIntegrityResponse:
    """
    Non-mutating integrity demonstration: computes a SHA-256 fingerprint for a temporary modified copy
    of the agreement snapshot without touching any stored agreement data.
    """
    get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    ver_rec = db.get(ApprovedBriefVersionRecord, version_id)
    if ver_rec is None or ver_rec.brief_id != brief_id:
        raise EntityNotFoundError("ApprovedBriefVersion", version_id)
    return AgreementService.test_version_integrity(ver_rec, payload)


@router.get("/briefs/{brief_id}/acceptance-tests", response_model=list[AcceptanceTestSchema])
def list_acceptance_tests(
    brief_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> list[AcceptanceTestSchema]:
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    tests = AgreementService.list_acceptance_tests(db, brief.id)
    if tests:
        return tests
    return AgreementService.generate_acceptance_tests(db, brief=brief, mode="demo")


@router.post("/briefs/{brief_id}/acceptance-tests/generate", response_model=list[AcceptanceTestSchema])
def generate_acceptance_tests(
    brief_id: str,
    request: Request,
    mode: Literal["auto", "demo", "gemini"] = "auto",
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> list[AcceptanceTestSchema]:
    ai_analysis_limiter.check(f"atgen:{current_freelancer.id}:{get_client_ip(request)}")
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    return AgreementService.generate_acceptance_tests(db, brief=brief, mode=mode)


@router.post(
    "/briefs/{brief_id}/acceptance-tests/{test_id}/verify-human",
    response_model=AcceptanceTestSchema,
)
def mark_acceptance_test_verified(
    brief_id: str,
    test_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> AcceptanceTestSchema:
    get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    rec = db.get(AcceptanceTestRecord, test_id)
    if rec is None or rec.brief_id != brief_id:
        raise EntityNotFoundError("AcceptanceTest", test_id)
    rec.test_status = "verified_by_human" if rec.test_status != "verified_by_human" else "ready"
    db.commit()
    db.refresh(rec)
    return AgreementService.test_to_schema(rec)


# --- Feature 5: Scope Creep Radar / scope governance ---
#
# Every scope-creep route resolves the brief with `_owned_brief`, which answers 404 (not 403) when the
# brief belongs to another freelancer, so the existence of other accounts' projects is never revealed.

ATTACHMENT_MAX_BYTES = 64 * 1024
ATTACHMENT_EXTENSIONS = {".txt", ".md", ".markdown"}
ATTACHMENT_CONTENT_TYPES = {"", "text/plain", "text/markdown", "text/x-markdown", "application/octet-stream"}


def _owned_brief(db: Session, brief_id: str, freelancer_id: str) -> BriefRecord:
    brief = db.get(BriefRecord, brief_id)
    if brief is None or brief.freelancer_id != freelancer_id:
        raise BriefNotFoundError(brief_id)
    return brief


def _owned_change_request(db: Session, brief_id: str, change_id: str) -> ChangeRequestRecord:
    cr = db.get(ChangeRequestRecord, change_id)
    if cr is None or cr.brief_id != brief_id:
        raise EntityNotFoundError("ChangeRequest", change_id)
    return cr


def _read_text_attachment(upload: Optional[UploadFile]) -> tuple[Optional[str], Optional[str]]:
    """Accept only small UTF-8 .txt/.md files; the text is stored, the binary never is."""
    if upload is None or not (upload.filename or "").strip():
        return None, None
    name = os.path.basename(upload.filename.replace("\\", "/"))
    name = re.sub(r"[\x00-\x1f\x7f]", "", name).strip()[:240] or "attachment.txt"
    ext = os.path.splitext(name)[1].lower()
    ctype = (upload.content_type or "").split(";")[0].strip().lower()
    if ext not in ATTACHMENT_EXTENSIONS or ctype not in ATTACHMENT_CONTENT_TYPES:
        raise BriefReadyError("Only plain-text (.txt) or Markdown (.md) attachments are accepted.",
                              status_code=415, code="scope_attachment_invalid_type")
    raw = upload.file.read(ATTACHMENT_MAX_BYTES + 1)
    if len(raw) > ATTACHMENT_MAX_BYTES:
        raise BriefReadyError("The attachment is larger than 64 KB.", status_code=413, code="scope_attachment_too_large")
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise BriefReadyError("The attachment is not valid UTF-8 text.", status_code=422,
                              code="scope_attachment_unreadable") from None
    if "\x00" in text or not text.strip():
        raise BriefReadyError("The attachment is empty or not a text file.", status_code=422,
                              code="scope_attachment_unreadable")
    return name, text


def _audit(db: Session, request: Request, freelancer_id: str, event_type: str, resource_id: str, detail: str) -> None:
    log_security_event(
        db, event_type=event_type, actor_type="freelancer", freelancer_id=freelancer_id,
        resource_type="change_request", resource_id=resource_id, detail=detail[:500],
        ip_address=get_client_ip(request), commit=True,
    )


@router.get("/briefs/{brief_id}/scope-creep", response_model=list[ChangeRequestDetailSchema])
def list_change_requests(
    brief_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> list[ChangeRequestDetailSchema]:
    _owned_brief(db, brief_id, current_freelancer.id)
    return ScopeCreepService.list_requests(db, brief_id)


@router.get("/briefs/{brief_id}/scope-creep/summary", response_model=ScopeRadarDashboardSchema)
def scope_creep_summary(
    brief_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ScopeRadarDashboardSchema:
    brief = _owned_brief(db, brief_id, current_freelancer.id)
    return ScopeCreepService.summary(db, brief)


@router.get("/briefs/{brief_id}/scope-versions", response_model=list[ScopeVersionSchema])
def list_scope_versions(
    brief_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> list[ScopeVersionSchema]:
    """Every agreement version with status, hash, integrity, change summary and the CR that created it."""
    brief = _owned_brief(db, brief_id, current_freelancer.id)
    return ScopeCreepService.list_versions(db, brief)


@router.post("/briefs/{brief_id}/scope-creep/scan-integrations", response_model=ScopeIntegrationScanResponse)
def scan_scope_creep_integrations(
    brief_id: str,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ScopeIntegrationScanResponse:
    ai_analysis_limiter.check(f"scr-scan:{current_freelancer.id}:{get_client_ip(request)}")
    brief = _owned_brief(db, brief_id, current_freelancer.id)
    return ScopeCreepService.scan_integrations(db, brief=brief)


@router.post(
    "/briefs/{brief_id}/scope-creep/requests",
    response_model=ChangeRequestDetailSchema,
    status_code=status.HTTP_201_CREATED,
)
def submit_scope_request(
    brief_id: str,
    request: Request,
    title: str = Form(...),
    description: str = Form(...),
    priority: str = Form("medium"),
    category: str = Form("feature"),
    related_requirement_id: Optional[str] = Form(None, alias="relatedRequirementId"),
    source: str = Form("manual"),
    source_ref: Optional[str] = Form(None, alias="sourceRef"),
    submitted_by_name: Optional[str] = Form(None, alias="submittedByName"),
    mode: str = Form("auto"),
    attachment: Optional[UploadFile] = File(None),
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ChangeRequestDetailSchema:
    """Freelancer intake form (multipart so an optional small text attachment can be validated server-side)."""
    ai_analysis_limiter.check(f"scr:{current_freelancer.id}:{get_client_ip(request)}")
    brief = _owned_brief(db, brief_id, current_freelancer.id)
    try:
        fields = ScopeIntakeFields(
            title=title, description=description, priority=priority, category=category,
            related_requirement_id=related_requirement_id or None, source=source, source_ref=source_ref or None,
            submitted_by_name=submitted_by_name or None, mode=mode,
        )
    except ValidationError as exc:
        first = exc.errors()[0] if exc.errors() else {}
        loc = ".".join(str(x) for x in first.get("loc", []))
        raise BriefReadyError(f"Invalid field {loc}: {first.get('msg', 'invalid value')}", status_code=422,
                              code="validation_error") from None
    att_name, att_text = _read_text_attachment(attachment)
    created = ScopeCreepService.intake(
        db, brief=brief, freelancer_id=current_freelancer.id, actor_name=current_freelancer.full_name,
        fields=fields, attachment_name=att_name, attachment_text=att_text,
    )
    _audit(db, request, current_freelancer.id, "change_request_submitted", created.id,
           f"Scope request submitted ({created.classification}, baseline v{created.reference_version_number}).")
    return created


@router.post(
    "/briefs/{brief_id}/scope-creep/analyze",
    response_model=ChangeRequestDetailSchema,
    status_code=status.HTTP_201_CREATED,
)
def analyze_scope_creep_request(
    brief_id: str,
    payload: AnalyzeChangeRequestInput,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ChangeRequestDetailSchema:
    ai_analysis_limiter.check(f"scr:{current_freelancer.id}:{get_client_ip(request)}")
    brief = _owned_brief(db, brief_id, current_freelancer.id)
    return ScopeCreepService.analyze_request(
        db,
        brief=brief,
        freelancer_id=current_freelancer.id,
        payload=payload,
        actor_name=current_freelancer.full_name,
    )


@router.get("/briefs/{brief_id}/scope-creep/{change_id}", response_model=ChangeRequestDetailSchema)
def get_change_request(
    brief_id: str,
    change_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ChangeRequestDetailSchema:
    _owned_brief(db, brief_id, current_freelancer.id)
    return ScopeCreepService.to_schema(_owned_change_request(db, brief_id, change_id))


@router.get("/briefs/{brief_id}/scope-creep/{change_id}/baseline", response_model=AnalysisBaselineSchema)
def get_change_request_baseline(
    brief_id: str,
    change_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> AnalysisBaselineSchema:
    """The exact approved baseline (version id / number / hash) the analysis used, and whether it still holds."""
    brief = _owned_brief(db, brief_id, current_freelancer.id)
    return ScopeCreepService.analysis_baseline(db, brief, _owned_change_request(db, brief_id, change_id))


@router.put("/briefs/{brief_id}/scope-creep/{change_id}/proposal", response_model=ChangeRequestDetailSchema)
def edit_change_request_proposal(
    brief_id: str,
    change_id: str,
    payload: ImpactProposalEditInput,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ChangeRequestDetailSchema:
    brief = _owned_brief(db, brief_id, current_freelancer.id)
    cr = _owned_change_request(db, brief_id, change_id)
    updated = ScopeCreepService.edit_proposal(
        db, brief=brief, rec=cr, freelancer_id=current_freelancer.id, actor_name=current_freelancer.full_name,
        payload=payload,
    )
    _audit(db, request, current_freelancer.id, "change_request_proposal_edited", change_id,
           f"Impact proposal edited (revision {updated.revision}).")
    return updated


@router.post("/briefs/{brief_id}/scope-creep/{change_id}/action", response_model=ChangeRequestDetailSchema)
def change_request_action(
    brief_id: str,
    change_id: str,
    payload: ChangeRequestActionInput,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ChangeRequestDetailSchema:
    brief = _owned_brief(db, brief_id, current_freelancer.id)
    cr = _owned_change_request(db, brief_id, change_id)
    updated = ScopeCreepService.apply_action(
        db, brief=brief, rec=cr, freelancer_id=current_freelancer.id,
        actor_name=current_freelancer.full_name, payload=payload,
    )
    _audit(db, request, current_freelancer.id, "change_request_action", change_id,
           f"Change request action '{payload.action}' -> {updated.status}.")
    return updated


@router.post("/briefs/{brief_id}/scope-creep/{change_id}/reanalyze", response_model=ChangeRequestDetailSchema)
def reanalyze_change_request(
    brief_id: str,
    change_id: str,
    payload: ReanalyzeChangeRequestInput,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ChangeRequestDetailSchema:
    """Clarification loop: re-classify the request with the client's answer (previous analysis kept)."""
    brief = _owned_brief(db, brief_id, current_freelancer.id)
    cr = _owned_change_request(db, brief_id, change_id)
    ai_analysis_limiter.check(f"scope-reanalyze:{current_freelancer.id}")
    updated = ScopeCreepService.reanalyze(
        db, brief=brief, rec=cr, freelancer_id=current_freelancer.id, actor_name=current_freelancer.full_name,
        note=payload.note, expected_revision=payload.expected_revision,
    )
    _audit(db, request, current_freelancer.id, "change_request_reanalysed", change_id,
           f"Re-analysed with the client's answer -> {updated.classification} / {updated.status} "
           f"(revision {updated.revision}).")
    return updated


@router.post(
    "/briefs/{brief_id}/scope-creep/{change_id}/decide",
    response_model=ChangeRequestDetailSchema,
)
def decide_change_request(
    brief_id: str,
    change_id: str,
    payload: DecideChangeRequestInput,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ChangeRequestDetailSchema:
    """Legacy endpoint (kept for API compatibility); maps onto record_client_approval / reject."""
    brief = _owned_brief(db, brief_id, current_freelancer.id)
    cr = _owned_change_request(db, brief_id, change_id)
    updated = ScopeCreepService.decide_request(
        db,
        brief=brief,
        change_req=cr,
        freelancer_id=current_freelancer.id,
        payload=payload,
    )
    _audit(db, request, current_freelancer.id, "change_request_decided", change_id,
           f"Change request marked {payload.decision} (legacy endpoint).")
    return updated
