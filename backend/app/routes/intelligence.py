from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from ..auth_deps import get_current_freelancer, get_owned_brief_or_404
from ..database import get_db
from ..exceptions import EntityNotFoundError
from ..models import (
    FeasibilityConflictRecord,
    FreelancerRecord,
    VagueTermRecord,
)
from ..rate_limit import ai_analysis_limiter, get_client_ip
from ..schemas import (
    AmbiguityDashboardSchema,
    FeasibilityAssessmentSchema,
    FeasibilityConflictSchema,
    ResolveVagueTermRequest,
    RunAmbiguityRequest,
    RunFeasibilityRequest,
    ScanVagueTermsRequest,
    SelectTradeOffRequest,
    VagueTermSchema,
)
from ..services.ambiguity_service import AmbiguityService
from ..services.audit_service import log_security_event
from ..services.feasibility_service import FeasibilityService
from ..services.vague_word_service import VagueWordService

router = APIRouter(prefix="/api", tags=["phase1-intelligence"])


# --- Feature 1: Contradiction & Feasibility Checker ---


@router.get("/briefs/{brief_id}/feasibility", response_model=FeasibilityAssessmentSchema)
def get_feasibility_assessment(
    brief_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> FeasibilityAssessmentSchema:
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    latest = FeasibilityService.get_latest(db, brief.id)
    if latest is not None:
        return latest
    return FeasibilityService.run_check(
        db,
        brief=brief,
        freelancer_id=current_freelancer.id,
        payload=RunFeasibilityRequest(mode="demo"),
    )


@router.post("/briefs/{brief_id}/feasibility", response_model=FeasibilityAssessmentSchema)
def run_feasibility_check(
    brief_id: str,
    payload: RunFeasibilityRequest,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> FeasibilityAssessmentSchema:
    ai_analysis_limiter.check(f"feas:{current_freelancer.id}:{get_client_ip(request)}")
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    res = FeasibilityService.run_check(
        db,
        brief=brief,
        freelancer_id=current_freelancer.id,
        payload=payload,
    )
    log_security_event(
        db,
        event_type="feasibility_checked",
        actor_type="freelancer",
        freelancer_id=current_freelancer.id,
        resource_type="brief",
        resource_id=brief.id,
        detail=f"Ran feasibility check ({res.status}, {len(res.conflicts)} conflict(s)).",
        ip_address=get_client_ip(request),
        commit=True,
    )
    return res


@router.post(
    "/briefs/{brief_id}/feasibility/conflicts/{conflict_id}/tradeoff",
    response_model=FeasibilityConflictSchema,
)
def select_conflict_tradeoff(
    brief_id: str,
    conflict_id: str,
    payload: SelectTradeOffRequest,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> FeasibilityConflictSchema:
    get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    conflict = db.get(FeasibilityConflictRecord, conflict_id)
    if conflict is None or conflict.brief_id != brief_id:
        raise EntityNotFoundError("FeasibilityConflict", conflict_id)

    updated = FeasibilityService.select_tradeoff(
        db,
        conflict=conflict,
        tradeoff_id=payload.tradeoff_id,
        resolve_conflict=payload.resolve_conflict,
    )
    log_security_event(
        db,
        event_type="tradeoff_selected",
        actor_type="freelancer",
        freelancer_id=current_freelancer.id,
        resource_type="conflict",
        resource_id=conflict_id,
        detail=f"Selected trade-off {payload.tradeoff_id} (resolved={payload.resolve_conflict}).",
        ip_address=get_client_ip(request),
        commit=True,
    )
    return updated


# --- Feature 2: Ambiguity Cost Meter ---


@router.get("/briefs/{brief_id}/ambiguity", response_model=AmbiguityDashboardSchema)
def get_ambiguity_dashboard(
    brief_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> AmbiguityDashboardSchema:
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    dash = AmbiguityService.get_dashboard(db, brief, current_freelancer.id)
    if not dash.estimates and not dash.history:
        return AmbiguityService.recalculate(
            db,
            brief=brief,
            freelancer_id=current_freelancer.id,
            payload=RunAmbiguityRequest(trigger_reason="initial_baseline", mode="demo"),
        )
    return dash


@router.post("/briefs/{brief_id}/ambiguity/recalculate", response_model=AmbiguityDashboardSchema)
def recalculate_ambiguity_cost(
    brief_id: str,
    payload: RunAmbiguityRequest,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> AmbiguityDashboardSchema:
    ai_analysis_limiter.check(f"amb:{current_freelancer.id}:{get_client_ip(request)}")
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    return AmbiguityService.recalculate(
        db,
        brief=brief,
        freelancer_id=current_freelancer.id,
        payload=payload,
    )


# --- Feature 3: Vague-Word Decoder ---


@router.get("/briefs/{brief_id}/vague-terms", response_model=list[VagueTermSchema])
def list_vague_terms(
    brief_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> list[VagueTermSchema]:
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    existing = VagueWordService.list_terms(db, brief.id)
    if existing:
        return existing
    return VagueWordService.scan_brief(
        db,
        brief=brief,
        freelancer_id=current_freelancer.id,
        payload=ScanVagueTermsRequest(mode="demo"),
    )


@router.post("/briefs/{brief_id}/vague-terms/scan", response_model=list[VagueTermSchema])
def scan_vague_terms(
    brief_id: str,
    payload: ScanVagueTermsRequest,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> list[VagueTermSchema]:
    ai_analysis_limiter.check(f"vag:{current_freelancer.id}:{get_client_ip(request)}")
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    return VagueWordService.scan_brief(
        db,
        brief=brief,
        freelancer_id=current_freelancer.id,
        payload=payload,
    )


@router.post("/briefs/{brief_id}/vague-terms/{term_id}/resolve", response_model=VagueTermSchema)
def resolve_vague_term(
    brief_id: str,
    term_id: str,
    payload: ResolveVagueTermRequest,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> VagueTermSchema:
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    term = db.get(VagueTermRecord, term_id)
    if term is None or term.brief_id != brief_id:
        raise EntityNotFoundError("VagueTerm", term_id)

    resolved = VagueWordService.resolve_term(
        db,
        brief=brief,
        term=term,
        payload=payload,
        actor_label=f"freelancer:{current_freelancer.full_name}",
    )
    if resolved.status == "clarified":
        # Recompute Ambiguity Cost Meter deterministically after requirement updates
        AmbiguityService.recalculate(
            db,
            brief=brief,
            freelancer_id=current_freelancer.id,
            payload=RunAmbiguityRequest(trigger_reason=f"vague_term_resolved:{term.vague_term}", mode="demo"),
        )
    log_security_event(
        db,
        event_type="vague_term_updated",
        actor_type="freelancer",
        freelancer_id=current_freelancer.id,
        resource_type="vague_term",
        resource_id=term_id,
        detail=f"Updated vague term '{term.vague_term}' -> status={resolved.status}.",
        ip_address=get_client_ip(request),
        commit=True,
    )
    return resolved
