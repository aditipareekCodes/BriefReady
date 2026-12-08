from typing import Literal
from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.orm import Session

from ..auth_deps import get_current_freelancer, get_owned_brief_or_404
from ..database import get_db
from ..exceptions import EntityNotFoundError
from ..models import (
    AcceptanceTestRecord,
    ApprovedBriefVersionRecord,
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
    ChangeRequestSchema,
    CreateAgreementVersionRequest,
    DecideChangeRequestInput,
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
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> AgreementVerifyResponse:
    get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    ver_rec = db.get(ApprovedBriefVersionRecord, version_id)
    if ver_rec is None or ver_rec.brief_id != brief_id:
        raise EntityNotFoundError("ApprovedBriefVersion", version_id)
    return AgreementService.verify_version_integrity(ver_rec)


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


# --- Feature 5: Scope Creep Radar ---


@router.get("/briefs/{brief_id}/scope-creep", response_model=list[ChangeRequestSchema])
def list_change_requests(
    brief_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> list[ChangeRequestSchema]:
    get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    return ScopeCreepService.list_requests(db, brief_id)


@router.post(
    "/briefs/{brief_id}/scope-creep/analyze",
    response_model=ChangeRequestSchema,
    status_code=status.HTTP_201_CREATED,
)
def analyze_scope_creep_request(
    brief_id: str,
    payload: AnalyzeChangeRequestInput,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ChangeRequestSchema:
    ai_analysis_limiter.check(f"scr:{current_freelancer.id}:{get_client_ip(request)}")
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    return ScopeCreepService.analyze_request(
        db,
        brief=brief,
        freelancer_id=current_freelancer.id,
        payload=payload,
    )


@router.post(
    "/briefs/{brief_id}/scope-creep/{change_id}/decide",
    response_model=ChangeRequestSchema,
)
def decide_change_request(
    brief_id: str,
    change_id: str,
    payload: DecideChangeRequestInput,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ChangeRequestSchema:
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    cr = db.get(ChangeRequestRecord, change_id)
    if cr is None or cr.brief_id != brief_id:
        raise EntityNotFoundError("ChangeRequest", change_id)
    updated = ScopeCreepService.decide_request(
        db,
        brief=brief,
        change_req=cr,
        freelancer_id=current_freelancer.id,
        payload=payload,
    )
    log_security_event(
        db,
        event_type="change_request_decided",
        actor_type="freelancer",
        freelancer_id=current_freelancer.id,
        resource_type="change_request",
        resource_id=change_id,
        detail=f"Change request '{cr.title}' marked {payload.decision}.",
        ip_address=get_client_ip(request),
        commit=True,
    )
    return updated
