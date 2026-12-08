from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..auth_deps import get_current_freelancer, get_owned_brief_or_404
from ..database import get_db
from ..exceptions import EntityNotFoundError
from ..models import FreelancerRecord, RequirementClarificationRecord
from ..schemas import (
    ClarityEvaluateRequest,
    ClarityLoopDashboardSchema,
    ClarityReviewRequest,
    RequirementClarificationSchema,
    RunAmbiguityRequest,
)
from ..services.ambiguity_service import AmbiguityService
from ..services.clarity_loop_service import ClarityLoopService

router = APIRouter(prefix="/api", tags=["clarity-loop"])


@router.get("/briefs/{brief_id}/clarity-loop", response_model=ClarityLoopDashboardSchema)
def get_clarity_loop_dashboard(
    brief_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ClarityLoopDashboardSchema:
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    service = ClarityLoopService()
    before_count = len(brief.clarifications)
    service.ensure_clarifications_for_brief(brief)
    if len(brief.clarifications) != before_count:
        db.commit()
        db.refresh(brief)
    return service.to_dashboard_schema(brief)


@router.post("/briefs/{brief_id}/clarity-loop/evaluate", response_model=ClarityLoopDashboardSchema)
def evaluate_clarity_loop(
    brief_id: str,
    payload: ClarityEvaluateRequest,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ClarityLoopDashboardSchema:
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    service = ClarityLoopService()
    latest_submitted = next(
        (inv for inv in brief.invitations if inv.status in {"used", "submitted"}),
        None,
    )
    if latest_submitted is None:
        service.ensure_clarifications_for_brief(brief)
        db.commit()
        db.refresh(brief)
        return service.to_dashboard_schema(brief)

    service.evaluate_submission(
        brief_record=brief,
        invitation=latest_submitted,
        mode=payload.mode,
    )
    db.commit()
    db.refresh(brief)
    AmbiguityService.recalculate(
        db,
        brief=brief,
        freelancer_id=current_freelancer.id,
        payload=RunAmbiguityRequest(trigger_reason="clarity_loop_evaluation", mode="demo"),
    )
    db.refresh(brief)
    return service.to_dashboard_schema(brief)


@router.post(
    "/briefs/{brief_id}/clarity-loop/{clarification_id}/review",
    response_model=RequirementClarificationSchema,
)
def review_clarity_requirement(
    brief_id: str,
    clarification_id: str,
    payload: ClarityReviewRequest,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> RequirementClarificationSchema:
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    clarification = db.get(RequirementClarificationRecord, clarification_id)
    if clarification is None or clarification.brief_id != brief_id:
        raise EntityNotFoundError("RequirementClarification", clarification_id)

    service = ClarityLoopService()
    service.review_requirement(
        brief_record=brief,
        clarification=clarification,
        payload=payload,
    )
    db.commit()
    db.refresh(brief)
    AmbiguityService.recalculate(
        db,
        brief=brief,
        freelancer_id=current_freelancer.id,
        payload=RunAmbiguityRequest(trigger_reason=f"clarity_review:{payload.action}", mode="demo"),
    )
    db.refresh(brief)
    dashboard = service.to_dashboard_schema(brief)
    updated = next(c for c in dashboard.requirements if c.id == clarification_id)
    return updated
