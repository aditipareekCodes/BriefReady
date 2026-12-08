from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, Depends, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..auth_deps import get_current_freelancer, get_owned_brief_or_404
from ..database import get_db
from ..exceptions import AuthorizationError, BriefReadyError, EntityNotFoundError
from ..models import (
    BriefMemoryApplicationRecord,
    BriefRecord,
    ClientMemoryRecord,
    ClientRecord,
    FreelancerRecord,
)
from ..rate_limit import get_client_ip, memory_mutation_limiter
from ..schemas import (
    BriefMemoryApplicationSchema,
    ClientMemorySchema,
    ClientSchema,
    CreateClientRequest,
    CreateMemoryRequest,
    MemoryApplicationDecisionRequest,
    UpdateMemoryRequest,
)
from ..services.audit_service import log_security_event
from ..services.mapper import memory_app_to_schema, memory_record_to_schema
from ..services.memory_service import MemoryService, normalize_text_key

router = APIRouter(prefix="/api", tags=["client-memory"])


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _get_owned_client_or_404(
    db: Session,
    client_id: str,
    freelancer_id: str,
    request: Optional[Request] = None,
) -> ClientRecord:
    rec = db.get(ClientRecord, client_id)
    if rec is None:
        raise EntityNotFoundError("Client", client_id)
    if rec.freelancer_id != freelancer_id:
        log_security_event(
            db,
            event_type="cross_account_client_denied",
            actor_type="freelancer",
            freelancer_id=freelancer_id,
            resource_type="client",
            resource_id=client_id,
            detail=f"Denied cross-account access attempt to client {client_id}.",
            ip_address=get_client_ip(request) if request else None,
            commit=True,
        )
        raise AuthorizationError("You do not have access to this client profile.")
    return rec


def _get_owned_memory_or_404(
    db: Session,
    memory_id: str,
    freelancer_id: str,
    request: Optional[Request] = None,
) -> ClientMemoryRecord:
    rec = db.get(ClientMemoryRecord, memory_id)
    if rec is None:
        raise EntityNotFoundError("ClientMemory", memory_id)
    if rec.freelancer_id != freelancer_id:
        log_security_event(
            db,
            event_type="cross_account_memory_denied",
            actor_type="freelancer",
            freelancer_id=freelancer_id,
            resource_type="client_memory",
            resource_id=memory_id,
            detail=f"Denied cross-account access attempt to client memory {memory_id}.",
            ip_address=get_client_ip(request) if request else None,
            commit=True,
        )
        raise AuthorizationError("You do not have access to this client memory.")
    return rec


@router.get("/clients", response_model=list[ClientSchema])
def list_clients(
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> list[ClientSchema]:
    clients = list(
        db.scalars(
            select(ClientRecord)
            .where(ClientRecord.freelancer_id == current_freelancer.id)
            .order_by(ClientRecord.updated_at.desc())
        ).all()
    )
    return [MemoryService.client_to_schema(db, c) for c in clients]


@router.post("/clients", response_model=ClientSchema, status_code=status.HTTP_201_CREATED)
def create_or_resolve_client(
    payload: CreateClientRequest,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ClientSchema:
    memory_mutation_limiter.check(f"mem:{current_freelancer.id}:{get_client_ip(request)}")
    client = MemoryService.resolve_or_create_client(
        db,
        freelancer_id=current_freelancer.id,
        client_name=payload.canonical_name,
        client_email=payload.email,
    )
    if payload.company_name is not None:
        client.company_name = payload.company_name.strip() or None
    if payload.notes is not None:
        client.notes = payload.notes.strip() or None
    client.updated_at = _now_iso()
    db.commit()
    db.refresh(client)
    return MemoryService.client_to_schema(db, client)


@router.get("/clients/{client_id}", response_model=ClientSchema)
def get_client_detail(
    client_id: str,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ClientSchema:
    client = _get_owned_client_or_404(db, client_id, current_freelancer.id, request)
    return MemoryService.client_to_schema(db, client)


@router.post("/clients/{client_id}/memories", response_model=ClientMemorySchema, status_code=status.HTTP_201_CREATED)
def create_client_memory(
    client_id: str,
    payload: CreateMemoryRequest,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ClientMemorySchema:
    memory_mutation_limiter.check(f"mem:{current_freelancer.id}:{get_client_ip(request)}")
    client = _get_owned_client_or_404(db, client_id, current_freelancer.id, request)
    source_brief = (
        get_owned_brief_or_404(db, payload.source_brief_id, current_freelancer.id)
        if payload.source_brief_id
        else None
    )
    mem = MemoryService.add_or_update_memory(
        db,
        freelancer_id=current_freelancer.id,
        client=client,
        memory_key=payload.memory_key,
        category=payload.category,
        title=payload.title,
        preference_value=payload.preference_value,
        summary=payload.summary,
        source_evidence=payload.source_evidence,
        status=payload.status,
        source_brief=source_brief,
    )
    log_security_event(
        db,
        event_type="client_memory_created",
        actor_type="freelancer",
        freelancer_id=current_freelancer.id,
        resource_type="client_memory",
        resource_id=mem.id,
        detail=f"Created memory '{mem.title}' ({mem.status}) for client {client.id}.",
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(mem)
    return memory_record_to_schema(mem)


@router.patch("/memories/{memory_id}", response_model=ClientMemorySchema)
def update_memory(
    memory_id: str,
    payload: UpdateMemoryRequest,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ClientMemorySchema:
    memory_mutation_limiter.check(f"mem:{current_freelancer.id}:{get_client_ip(request)}")
    mem = _get_owned_memory_or_404(db, memory_id, current_freelancer.id, request)
    now = _now_iso()

    if payload.title is not None:
        mem.title = payload.title.strip()
    if payload.preference_value is not None:
        new_norm = normalize_text_key(payload.preference_value)
        dup = db.scalars(
            select(ClientMemoryRecord).where(
                ClientMemoryRecord.client_id == mem.client_id,
                ClientMemoryRecord.memory_key == mem.memory_key,
                ClientMemoryRecord.normalized_value == new_norm,
                ClientMemoryRecord.id != mem.id,
                ClientMemoryRecord.status.in_(["suggested", "confirmed"]),
            )
        ).first()
        if dup is not None:
            raise BriefReadyError(
                f"Duplicate preference value '{payload.preference_value}' already exists for this client.",
                status_code=409,
                code="duplicate_memory",
            )
        mem.preference_value = payload.preference_value.strip()
        mem.normalized_value = new_norm
    if payload.summary is not None:
        mem.summary = payload.summary.strip()
    if payload.category is not None:
        mem.category = payload.category
    if payload.source_evidence is not None:
        mem.source_evidence = payload.source_evidence.strip()
    if payload.status is not None:
        mem.status = payload.status
        if payload.status == "confirmed" and mem.confirmed_at is None:
            mem.confirmed_at = now
    mem.updated_at = now

    log_security_event(
        db,
        event_type="client_memory_updated",
        actor_type="freelancer",
        freelancer_id=current_freelancer.id,
        resource_type="client_memory",
        resource_id=mem.id,
        detail=f"Updated memory '{mem.title}' -> status={mem.status}.",
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(mem)
    return memory_record_to_schema(mem)


@router.delete("/memories/{memory_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_memory(
    memory_id: str,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> None:
    memory_mutation_limiter.check(f"mem:{current_freelancer.id}:{get_client_ip(request)}")
    mem = _get_owned_memory_or_404(db, memory_id, current_freelancer.id, request)
    log_security_event(
        db,
        event_type="client_memory_deleted",
        actor_type="freelancer",
        freelancer_id=current_freelancer.id,
        resource_type="client_memory",
        resource_id=memory_id,
        detail=f"Deleted memory '{mem.title}'.",
        ip_address=get_client_ip(request),
    )
    db.delete(mem)
    db.commit()


@router.get("/briefs/{brief_id}/memories")
def get_brief_memory_context(
    brief_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> dict:
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    client: Optional[ClientRecord] = None
    if brief.client_id:
        client = db.get(ClientRecord, brief.client_id)
    if client is None:
        client = MemoryService.resolve_or_create_client(
            db,
            freelancer_id=current_freelancer.id,
            client_name=brief.client_name,
            client_email=brief.client_email,
        )
        brief.client_id = client.id
        db.flush()

    MemoryService.prepare_returning_client_applications(db, brief=brief, client=client)
    db.commit()
    db.refresh(client)

    client_schema = MemoryService.client_to_schema(db, client)
    applications = MemoryService.list_client_applications_for_brief(db, brief.id)
    project_candidates = [
        m for m in client_schema.memories if m.source_brief_id == brief.id
    ]
    return {
        "client": client_schema.model_dump(by_alias=True),
        "projectCandidates": [m.model_dump(by_alias=True) for m in project_candidates],
        "returningSuggestions": [a.model_dump(by_alias=True) for a in applications],
    }


@router.post("/briefs/{brief_id}/memories/extract")
def extract_brief_memories(
    brief_id: str,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> dict:
    memory_mutation_limiter.check(f"mem:{current_freelancer.id}:{get_client_ip(request)}")
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    client = MemoryService.resolve_or_create_client(
        db,
        freelancer_id=current_freelancer.id,
        client_name=brief.client_name,
        client_email=brief.client_email,
        client_id=brief.client_id,
    )
    brief.client_id = client.id
    created = MemoryService.create_suggested_memories_for_brief(
        db, brief=brief, client=client
    )
    apps = MemoryService.prepare_returning_client_applications(
        db, brief=brief, client=client
    )
    db.commit()
    db.refresh(client)
    return {
        "extractedCount": len(created),
        "client": MemoryService.client_to_schema(db, client).model_dump(by_alias=True),
        "returningSuggestions": [memory_app_to_schema(a).model_dump(by_alias=True) for a in apps],
    }


@router.post("/briefs/{brief_id}/memories/applications", response_model=BriefMemoryApplicationSchema)
def decide_brief_memory_application(
    brief_id: str,
    payload: MemoryApplicationDecisionRequest,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> BriefMemoryApplicationSchema:
    memory_mutation_limiter.check(f"mem:{current_freelancer.id}:{get_client_ip(request)}")
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)

    app_rec: Optional[BriefMemoryApplicationRecord] = None
    if payload.application_id:
        app_rec = db.get(BriefMemoryApplicationRecord, payload.application_id)
    elif payload.memory_id:
        app_rec = db.scalars(
            select(BriefMemoryApplicationRecord).where(
                BriefMemoryApplicationRecord.brief_id == brief.id,
                BriefMemoryApplicationRecord.memory_id == payload.memory_id,
            )
        ).first()

    if app_rec is None or app_rec.brief_id != brief.id:
        raise EntityNotFoundError("BriefMemoryApplication", payload.application_id or payload.memory_id or "")

    app_rec.decision = payload.decision
    app_rec.decided_by = "freelancer"
    if payload.project_override_value is not None:
        app_rec.project_override_value = payload.project_override_value.strip() or None
    app_rec.updated_at = _now_iso()

    MemoryService.sync_final_brief_preferences(db, brief)
    log_security_event(
        db,
        event_type="memory_application_decided",
        actor_type="freelancer",
        freelancer_id=current_freelancer.id,
        resource_type="brief",
        resource_id=brief.id,
        detail=f"Freelancer marked memory {app_rec.memory_id} as {payload.decision} for brief {brief.id}.",
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(app_rec)
    return memory_app_to_schema(app_rec)
