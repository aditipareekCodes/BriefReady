from typing import Optional
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..auth_deps import get_current_freelancer, get_owned_brief_or_404
from ..database import get_db
from ..exceptions import EntityNotFoundError
from ..models import FreelancerRecord
from ..schemas import (
    GenerateBlueprintRequest,
    ProductBlueprintSchema,
    ResolveBlueprintFeedbackRequest,
    UpdateBlueprintScreenRequest,
)
from ..services.blueprint_service import BlueprintService

router = APIRouter(prefix="/api", tags=["blueprint"])


@router.get("/briefs/{brief_id}/blueprint", response_model=Optional[ProductBlueprintSchema])
def get_project_blueprint(
    brief_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> Optional[ProductBlueprintSchema]:
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    if brief.blueprint is None:
        return None
    return BlueprintService().to_schema(brief.blueprint)


@router.post("/briefs/{brief_id}/blueprint/generate", response_model=ProductBlueprintSchema)
def generate_project_blueprint(
    brief_id: str,
    payload: GenerateBlueprintRequest,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ProductBlueprintSchema:
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    service = BlueprintService()
    bp = service.generate_or_update_blueprint(
        brief_record=brief,
        mode=payload.mode,
        strategy=payload.strategy,
    )
    db.commit()
    db.refresh(bp)
    return service.to_schema(bp)


@router.patch(
    "/briefs/{brief_id}/blueprint/screens/{screen_id}",
    response_model=ProductBlueprintSchema,
)
def update_blueprint_screen(
    brief_id: str,
    screen_id: str,
    payload: UpdateBlueprintScreenRequest,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ProductBlueprintSchema:
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    if brief.blueprint is None:
        raise EntityNotFoundError("ProductBlueprint", brief_id)
    service = BlueprintService()
    bp = service.update_screen_by_freelancer(
        blueprint=brief.blueprint,
        screen_id=screen_id,
        payload=payload,
    )
    db.commit()
    db.refresh(bp)
    return service.to_schema(bp)


@router.post(
    "/briefs/{brief_id}/blueprint/feedback/{feedback_id}/resolve",
    response_model=ProductBlueprintSchema,
)
def resolve_blueprint_feedback(
    brief_id: str,
    feedback_id: str,
    payload: ResolveBlueprintFeedbackRequest,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ProductBlueprintSchema:
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    if brief.blueprint is None:
        raise EntityNotFoundError("ProductBlueprint", brief_id)
    service = BlueprintService()
    bp = service.resolve_feedback(
        brief_record=brief,
        blueprint=brief.blueprint,
        feedback_id=feedback_id,
        payload=payload,
    )
    db.commit()
    db.refresh(bp)
    return service.to_schema(bp)


@router.post(
    "/briefs/{brief_id}/blueprint/sync-final-brief",
    response_model=ProductBlueprintSchema,
)
def sync_blueprint_to_final_brief(
    brief_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ProductBlueprintSchema:
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    if brief.blueprint is None:
        raise EntityNotFoundError("ProductBlueprint", brief_id)
    service = BlueprintService()
    bp = service.sync_to_final_brief(
        brief_record=brief,
        blueprint=brief.blueprint,
    )
    db.commit()
    db.refresh(bp)
    return service.to_schema(bp)
