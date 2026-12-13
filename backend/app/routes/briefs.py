import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, Response, status
from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from ..auth_deps import get_current_freelancer, get_owned_brief_or_404
from ..database import get_db
from ..exceptions import EntityNotFoundError
from ..models import (
    AcceptanceTestRecord,
    AmbiguityEstimateRecord,
    BriefRecord,
    DecisionRecord,
    EvidenceRecord,
    FreelancerRecord,
    QuestionRecord,
    RequirementRecord,
    RiskRecord,
    ScenarioRecord,
    VagueTermRecord,
)
from ..schemas import (
    AnswerQuestionRequest,
    CreateQuestionRequest,
    CreateRequirementRequest,
    DecisionResolveRequest,
    FinalBriefContentSchema,
    ProjectBriefSchema,
    UpdateBriefMetaRequest,
    UpdateRequirementRequest,
    UpdateScenarioStatusRequest,
)
from ..seed import seed_demo_briefs
from ..services.evidence_service import find_quote_span
from ..services.mapper import brief_record_to_schema, effective_requirement_codes, next_requirement_code
from ..services.scoring_service import ScoringService

router = APIRouter(prefix="/api", tags=["briefs"])


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _uid(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


def _get_brief_or_404(db: Session, brief_id: str, freelancer_id: str) -> BriefRecord:
    return get_owned_brief_or_404(db, brief_id, freelancer_id)


def _refresh_status_and_timestamp(db: Session, record: BriefRecord) -> ProjectBriefSchema:
    record.updated_at = _now_iso()
    db.flush()
    db.refresh(record)
    schema = brief_record_to_schema(record)
    scores = ScoringService.calculate_scores(schema)
    if (
        scores.open_decisions_count == 0
        and scores.unresolved_risks_count == 0
        and scores.readiness_score >= 80
    ):
        record.status = "ready"
    elif record.status == "ready" and scores.open_decisions_count > 0:
        record.status = "needs_clarification"
    db.commit()
    db.refresh(record)
    return brief_record_to_schema(record)


@router.get("/briefs", response_model=list[ProjectBriefSchema])
def list_briefs(
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> list[ProjectBriefSchema]:
    records = db.scalars(
        select(BriefRecord)
        .where(BriefRecord.freelancer_id == current_freelancer.id)
        .order_by(BriefRecord.updated_at.desc())
    ).all()
    return [brief_record_to_schema(r) for r in records]


@router.get("/briefs/{brief_id}", response_model=ProjectBriefSchema)
def get_brief(
    brief_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ProjectBriefSchema:
    record = _get_brief_or_404(db, brief_id, current_freelancer.id)
    return brief_record_to_schema(record)


@router.patch("/briefs/{brief_id}", response_model=ProjectBriefSchema)
def update_brief_meta(
    brief_id: str,
    payload: UpdateBriefMetaRequest,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ProjectBriefSchema:
    record = _get_brief_or_404(db, brief_id, current_freelancer.id)
    for field in ["name", "client_name", "status", "project_context", "target_deadline", "budget_range"]:
        val = getattr(payload, field)
        if val is not None:
            setattr(record, field, val)
    return _refresh_status_and_timestamp(db, record)


@router.delete("/briefs/{brief_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_brief(
    brief_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> Response:
    record = _get_brief_or_404(db, brief_id, current_freelancer.id)
    db.delete(record)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- Requirements ---
@router.post("/briefs/{brief_id}/requirements", response_model=ProjectBriefSchema)
def add_requirement(
    brief_id: str,
    payload: CreateRequirementRequest,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ProjectBriefSchema:
    record = _get_brief_or_404(db, brief_id, current_freelancer.id)
    req_id = _uid("req")

    source_ev = (payload.source_evidence or "").strip() or None
    start_idx, end_idx, found = find_quote_span(record.raw_client_request, source_ev)

    category = payload.category
    if category == "confirmed" and not found:
        category = "unclear"

    ver_status = (
        "confirmed"
        if category == "confirmed" and found
        else "unverified"
        if category == "missing"
        else "needs_review"
    )

    next_pos = len(record.requirements)
    record.requirements.append(
        RequirementRecord(
            id=req_id,
            brief_id=brief_id,
            position=next_pos,
            requirement_code=next_requirement_code(effective_requirement_codes(record.requirements), next_pos),
            title=payload.title.strip(),
            explanation=payload.explanation.strip(),
            category=category,
            source_evidence=record.raw_client_request[start_idx:end_idx] if found and start_idx is not None and end_idx is not None else source_ev,
            verification_status=ver_status,
            impact_level=payload.impact_level,
            scope_bucket=payload.scope_bucket,
            dependencies_json=payload.dependencies,
            origin=payload.origin,
        )
    )
    record.evidence.append(
        EvidenceRecord(
            id=_uid("ev"),
            brief_id=brief_id,
            requirement_id=req_id,
            requirement_title=payload.title.strip(),
            quote=(
                record.raw_client_request[start_idx:end_idx]
                if found and start_idx is not None and end_idx is not None
                else source_ev or "No direct quote provided"
            ),
            start_index=start_idx,
            end_index=end_idx,
            verification_status="verified" if found else "partial" if source_ev else "unverified",
            note="Added manually in AI Analysis.",
        )
    )
    return _refresh_status_and_timestamp(db, record)


@router.patch("/briefs/{brief_id}/requirements/{req_id}", response_model=ProjectBriefSchema)
def update_requirement(
    brief_id: str,
    req_id: str,
    payload: UpdateRequirementRequest,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ProjectBriefSchema:
    record = _get_brief_or_404(db, brief_id, current_freelancer.id)
    req = next((r for r in record.requirements if r.id == req_id), None)
    if req is None:
        raise EntityNotFoundError("Requirement", req_id)

    if payload.title is not None:
        req.title = payload.title.strip()
    if payload.explanation is not None:
        req.explanation = payload.explanation.strip()
    if payload.impact_level is not None:
        req.impact_level = payload.impact_level
    if payload.scope_bucket is not None:
        req.scope_bucket = payload.scope_bucket
    if payload.dependencies is not None:
        req.dependencies_json = payload.dependencies
    if payload.origin is not None:
        req.origin = payload.origin
    if "source_evidence" in payload.model_fields_set:
        req.source_evidence = (payload.source_evidence or "").strip() or None
    if payload.category is not None:
        req.category = payload.category

    start_idx, end_idx, found = find_quote_span(record.raw_client_request, req.source_evidence)
    if req.category == "confirmed":
        if found and start_idx is not None and end_idx is not None:
            req.source_evidence = record.raw_client_request[start_idx:end_idx]
            req.verification_status = "confirmed"
        else:
            req.category = "unclear"
            req.verification_status = "needs_review" if req.source_evidence else "unverified"
    elif req.category == "missing":
        req.verification_status = "unverified"
    else:
        req.verification_status = "needs_review" if req.source_evidence else "unverified"

    # Only the original-request evidence row is re-derived here; meeting evidence is a separate,
    # human-reviewed record and must never be overwritten by a requirement edit.
    ev = next(
        (e for e in record.evidence if e.requirement_id == req_id and e.evidence_source != "meeting"),
        None,
    )
    ev_quote = req.source_evidence or "No direct quote found in original request"
    ev_status = "verified" if found else ("partial" if req.source_evidence else "unverified")
    if ev is not None:
        ev.requirement_title = req.title
        ev.quote = ev_quote
        ev.start_index = start_idx
        ev.end_index = end_idx
        ev.verification_status = ev_status
    else:
        record.evidence.append(
            EvidenceRecord(
                id=_uid("ev"),
                brief_id=brief_id,
                requirement_id=req_id,
                requirement_title=req.title,
                quote=ev_quote,
                start_index=start_idx,
                end_index=end_idx,
                verification_status=ev_status,
            )
        )

    return _refresh_status_and_timestamp(db, record)


@router.delete("/briefs/{brief_id}/requirements/{req_id}", response_model=ProjectBriefSchema)
def delete_requirement(
    brief_id: str,
    req_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ProjectBriefSchema:
    record = _get_brief_or_404(db, brief_id, current_freelancer.id)
    req = next((r for r in record.requirements if r.id == req_id), None)
    if req is None:
        raise EntityNotFoundError("Requirement", req_id)
    record.requirements.remove(req)
    for ev in list(record.evidence):
        if ev.requirement_id == req_id:
            record.evidence.remove(ev)
    # Apply the schema's declared ON DELETE behaviour explicitly: SQLite does not enforce foreign keys here,
    # so without this the Clarification Tracker, Agreements & Tests and Ambiguity Cost Meter kept showing
    # rows for a requirement that no longer exists.
    for clar in list(record.clarifications):
        if clar.requirement_id == req_id:
            record.clarifications.remove(clar)
    db.execute(delete(AcceptanceTestRecord).where(AcceptanceTestRecord.brief_id == brief_id, AcceptanceTestRecord.requirement_id == req_id))
    db.execute(delete(AmbiguityEstimateRecord).where(AmbiguityEstimateRecord.brief_id == brief_id, AmbiguityEstimateRecord.requirement_id == req_id))
    db.execute(update(VagueTermRecord).where(VagueTermRecord.brief_id == brief_id, VagueTermRecord.requirement_id == req_id).values(requirement_id=None))
    return _refresh_status_and_timestamp(db, record)


# --- Risks / Contradictions ---
@router.post("/briefs/{brief_id}/risks/{risk_id}/toggle", response_model=ProjectBriefSchema)
def toggle_risk(
    brief_id: str,
    risk_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ProjectBriefSchema:
    record = _get_brief_or_404(db, brief_id, current_freelancer.id)
    risk = next((r for r in record.risks if r.id == risk_id), None)
    if risk is None:
        raise EntityNotFoundError("Risk", risk_id)
    risk.resolved = not risk.resolved
    return _refresh_status_and_timestamp(db, record)


# --- Decisions ---
@router.post("/briefs/{brief_id}/decisions/{decision_id}/resolve", response_model=ProjectBriefSchema)
def resolve_decision(
    brief_id: str,
    decision_id: str,
    payload: DecisionResolveRequest | None = None,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ProjectBriefSchema:
    record = _get_brief_or_404(db, brief_id, current_freelancer.id)
    dec = next((d for d in record.decisions if d.id == decision_id), None)
    if dec is None:
        raise EntityNotFoundError("Decision", decision_id)
    dec.status = "answered"
    dec.resolved_answer = (payload.answer if payload and payload.answer else None) or dec.recommended_action
    return _refresh_status_and_timestamp(db, record)


@router.post("/briefs/{brief_id}/decisions/{decision_id}/reopen", response_model=ProjectBriefSchema)
def reopen_decision(
    brief_id: str,
    decision_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ProjectBriefSchema:
    record = _get_brief_or_404(db, brief_id, current_freelancer.id)
    dec = next((d for d in record.decisions if d.id == decision_id), None)
    if dec is None:
        raise EntityNotFoundError("Decision", decision_id)
    dec.status = "open"
    dec.resolved_answer = None
    return _refresh_status_and_timestamp(db, record)


@router.post("/briefs/{brief_id}/decisions/{decision_id}/defer", response_model=ProjectBriefSchema)
def defer_decision(
    brief_id: str,
    decision_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ProjectBriefSchema:
    record = _get_brief_or_404(db, brief_id, current_freelancer.id)
    dec = next((d for d in record.decisions if d.id == decision_id), None)
    if dec is None:
        raise EntityNotFoundError("Decision", decision_id)
    dec.status = "deferred"
    return _refresh_status_and_timestamp(db, record)


# --- Client Questions ---
@router.post("/briefs/{brief_id}/questions", response_model=ProjectBriefSchema)
def add_question(
    brief_id: str,
    payload: CreateQuestionRequest,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ProjectBriefSchema:
    record = _get_brief_or_404(db, brief_id, current_freelancer.id)
    record.questions.append(
        QuestionRecord(
            id=_uid("q"),
            brief_id=brief_id,
            question=payload.question.strip(),
            why_it_matters=payload.why_it_matters.strip(),
            affected_requirement=payload.affected_requirement.strip(),
            priority=payload.priority,
            suggested_choices_json=payload.suggested_choices,
            status="pending",
            voice_transcript=payload.voice_transcript,
            source_mode=payload.source_mode,
        )
    )
    return _refresh_status_and_timestamp(db, record)


@router.post("/briefs/{brief_id}/questions/{question_id}/answer", response_model=ProjectBriefSchema)
def answer_question(
    brief_id: str,
    question_id: str,
    payload: AnswerQuestionRequest,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ProjectBriefSchema:
    record = _get_brief_or_404(db, brief_id, current_freelancer.id)
    q = next((item for item in record.questions if item.id == question_id), None)
    if q is None:
        raise EntityNotFoundError("Question", question_id)
    q.status = "answered"
    q.confirmed_answer = payload.answer.strip()
    return _refresh_status_and_timestamp(db, record)


@router.post("/briefs/{brief_id}/questions/{question_id}/sent", response_model=ProjectBriefSchema)
def mark_question_sent(
    brief_id: str,
    question_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ProjectBriefSchema:
    record = _get_brief_or_404(db, brief_id, current_freelancer.id)
    q = next((item for item in record.questions if item.id == question_id), None)
    if q is None:
        raise EntityNotFoundError("Question", question_id)
    if q.status == "pending":
        q.status = "sent"
    return _refresh_status_and_timestamp(db, record)


# --- Scope Scenarios ---
@router.patch("/briefs/{brief_id}/scenarios/{scenario_id}", response_model=ProjectBriefSchema)
def update_scenario_status(
    brief_id: str,
    scenario_id: str,
    payload: UpdateScenarioStatusRequest,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ProjectBriefSchema:
    record = _get_brief_or_404(db, brief_id, current_freelancer.id)
    sc = next((s for s in record.scenarios if s.id == scenario_id), None)
    if sc is None:
        raise EntityNotFoundError("ScopeScenario", scenario_id)
    sc.status = payload.status
    return _refresh_status_and_timestamp(db, record)


# --- Final Brief ---
@router.put("/briefs/{brief_id}/final-brief", response_model=ProjectBriefSchema)
def update_final_brief(
    brief_id: str,
    payload: FinalBriefContentSchema,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ProjectBriefSchema:
    record = _get_brief_or_404(db, brief_id, current_freelancer.id)
    record.final_brief_json = payload.model_dump(by_alias=True)
    return _refresh_status_and_timestamp(db, record)


# --- Demo Reset ---
@router.post("/demo/reset", response_model=list[ProjectBriefSchema])
def reset_demo(
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> list[ProjectBriefSchema]:
    seed_demo_briefs(db, force_reset=True, freelancer_id=current_freelancer.id)
    records = db.scalars(
        select(BriefRecord)
        .where(BriefRecord.freelancer_id == current_freelancer.id)
        .order_by(BriefRecord.updated_at.desc())
    ).all()
    return [brief_record_to_schema(r) for r in records]
