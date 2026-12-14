import uuid
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..auth_deps import get_current_freelancer, get_owned_brief_or_404
from ..config import get_settings
from ..database import get_db
from ..exceptions import (
    AuthorizationError,
    BriefReadyError,
    BriefNotFoundError,
    EntityNotFoundError,
    InvitationAuthError,
    RateLimitError,
)
from ..models import (
    ApprovedBriefVersionRecord,
    BriefMemoryApplicationRecord,
    BriefRecord,
    BudgetPreferenceRecord,
    ClientInvitationRecord,
    ClientResponseRecord,
    FeaturePriorityRecord,
    FreelancerRecord,
    InvitationAuditLogRecord,
    MeetingRecord,
    QuestionnaireRecord,
)
from ..schemas_scope import ClientChangeRequestDetailSchema
from ..rate_limit import (
    get_client_ip,
    portal_auth_limiter,
    portal_read_limiter,
    portal_submit_limiter,
)
from ..schemas import (
    ClientChangeRequestAccessInput,
    ClientChangeRequestDecisionInput,
    ClientChangeRequestSubmitInput,
    ApprovedBriefVersionSchema,
    ClientAgreementApproveRequest,
    ClientBlueprintFeedbackItemInput,
    ClientBlueprintFetchRequest,
    ClientBlueprintPayloadSchema,
    ClientBlueprintSaveDraftRequest,
    ClientInvitationSummarySchema,
    ClientPortalDraftSaveRequest,
    ClientPortalDraftSaveResponse,
    ClientPortalMetadataResponse,
    ClientPortalQuestionnairePayload,
    ClientPortalSubmitRequest,
    ClientPortalSubmitResponse,
    ClientQuestionResponseSchema,
    CreateInvitationRequest,
    CreateInvitationResponse,
    DeveloperReviewRequest,
    FeaturePrioritySchema,
    QuestionOptionSchema,
    QuestionnaireQuestionSchema,
    RequestOtpResponse,
    VerifyAccessRequest,
)
from ..security import (
    generate_access_code,
    generate_secure_token,
    hash_secret,
    verify_secret,
)
from ..services.blueprint_service import BlueprintService
from ..services.email_service import EmailService
from ..services.otp_service import OTP_EXPIRY_MINUTES, PURPOSE_CLIENT_PORTAL, OtpError, OtpService
from ..services.clarity_loop_service import ClarityLoopService
from ..services.mapper import (
    brief_record_to_schema,
    invitation_record_to_schema,
    meeting_record_to_schema,
)
from ..services.memory_service import MemoryService
from ..services.questionnaire_service import QuestionnaireService
from ..services.reanalysis_service import ReanalysisService
from ..services.scoring_service import ScoringService

router = APIRouter(prefix="/api", tags=["client-portal"])


def _uid(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


def _now_dt() -> datetime:
    return datetime.now(timezone.utc)


def _iso(dt: datetime) -> str:
    return dt.isoformat().replace("+00:00", "Z")


def _parse_iso(ts: str) -> datetime:
    return datetime.fromisoformat(ts.replace("Z", "+00:00"))


def _mask_email(email: str | None) -> str | None:
    if not email or "@" not in email:
        return None
    local, domain = email.split("@", 1)
    masked_local = (local[0] + "***") if len(local) <= 2 else (local[:2] + "***")
    return f"{masked_local}@{domain}"


def _norm_status(raw_status: str) -> str:
    if raw_status == "active":
        return "pending"
    if raw_status == "submitted":
        return "used"
    return raw_status


def _add_audit(
    inv: ClientInvitationRecord,
    *,
    event_type: str,
    actor: str,
    detail: str,
) -> None:
    inv.audit_logs.insert(
        0,
        InvitationAuditLogRecord(
            id=_uid("aud"),
            invitation_id=inv.id,
            brief_id=inv.brief_id,
            event_type=event_type,
            actor=actor,
            detail=detail,
            created_at=_iso(_now_dt()),
        ),
    )


def _resolve_invitation(db: Session, raw_token: str, *, allow_used: bool = False) -> ClientInvitationRecord:
    """
    `allow_used=True` lets a client who already submitted the questionnaire keep acting on
    post-submission items (change requests); the access code / OTP are still verified by the caller.
    """
    token_hash = hash_secret(raw_token)
    inv = db.scalars(
        select(ClientInvitationRecord).where(ClientInvitationRecord.token_hash == token_hash)
    ).first()
    if inv is None:
        raise InvitationAuthError(
            "This invitation link is invalid or no longer exists.",
            status_code=status.HTTP_404_NOT_FOUND,
            code="invitation_not_found",
        )
    st = _norm_status(inv.status)
    if st == "revoked":
        raise InvitationAuthError(
            "This invitation link has been revoked by the project lead.",
            status_code=status.HTTP_403_FORBIDDEN,
            code="invitation_revoked",
        )
    if st == "used" and not allow_used:
        raise InvitationAuthError(
            "This one-time invitation has already been submitted and cannot be reused.",
            status_code=status.HTTP_409_CONFLICT,
            code="invitation_used",
        )
    if st == "expired" or _parse_iso(inv.expires_at) < _now_dt():
        if inv.status != "expired":
            inv.status = "expired"
            _add_audit(inv, event_type="expired", actor="system", detail="Invitation expired.")
            db.commit()
        raise InvitationAuthError(
            "This invitation link has expired. Please request a fresh link from the developer.",
            status_code=status.HTTP_410_GONE,
            code="invitation_expired",
        )
    return inv


def _record_failed_attempt(db: Session, inv: ClientInvitationRecord, reason: str) -> None:
    inv.failed_attempts = int(inv.failed_attempts or 0) + 1
    now = _now_dt()
    if inv.failed_attempts >= 5:
        inv.locked_until = _iso(now + timedelta(minutes=15))
        _add_audit(
            inv,
            event_type="locked_failed_attempts",
            actor="system",
            detail=f"Temporarily locked for 15 minutes after {inv.failed_attempts} failed attempts ({reason}).",
        )
        db.commit()
        raise RateLimitError(
            "Too many failed verification attempts. This invitation is temporarily locked for 15 minutes.",
            code="invitation_locked",
        )
    _add_audit(inv, event_type="failed_verification", actor="client", detail=reason)
    db.commit()


def _verify_access_and_otp(
    db: Session,
    inv: ClientInvitationRecord,
    access_code: str,
    otp_code: str | None,
) -> None:
    now = _now_dt()
    if inv.locked_until and _parse_iso(inv.locked_until) > now:
        raise RateLimitError(
            "Too many failed verification attempts. Please wait 15 minutes or request a new invitation from the freelancer.",
            code="invitation_locked",
        )

    if not verify_secret(access_code.upper(), inv.access_code_hash):
        _record_failed_attempt(db, inv, "Invalid access code submitted")
        raise InvitationAuthError(
            "Invalid access code. Please check the one-time code shared with you.",
            status_code=status.HTTP_401_UNAUTHORIZED,
            code="invalid_access_code",
        )
    if inv.require_email_otp and not inv.otp_verified:
        if not otp_code:
            raise InvitationAuthError(
                "Email OTP verification is required before opening this questionnaire.",
                status_code=status.HTTP_401_UNAUTHORIZED,
                code="otp_required",
            )
        try:
            OtpService().verify(
                db,
                purpose=PURPOSE_CLIENT_PORTAL,
                subject_key=f"invitation:{inv.id}",
                code=otp_code,
            )
        except OtpError as exc:
            if exc.code == "otp_invalid":
                _record_failed_attempt(db, inv, "Incorrect email OTP submitted")
                raise InvitationAuthError(
                    exc.message,
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    code="invalid_otp",
                ) from exc
            raise InvitationAuthError(
                exc.message,
                status_code=exc.status_code if exc.status_code == 429 else status.HTTP_401_UNAUTHORIZED,
                code=exc.code,
            ) from exc
        inv.otp_verified = True
        inv.otp_code_hash = None
        _add_audit(inv, event_type="otp_verified", actor="client", detail="Email OTP verified.")

    inv.failed_attempts = 0
    inv.locked_until = None
    db.flush()


# --- Developer Invitation Management Routes ---
@router.get("/invitations", response_model=list[ClientInvitationSummarySchema])
def list_all_invitations(
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> list[ClientInvitationSummarySchema]:
    records = db.scalars(
        select(ClientInvitationRecord)
        .join(BriefRecord, BriefRecord.id == ClientInvitationRecord.brief_id)
        .where(BriefRecord.freelancer_id == current_freelancer.id)
        .order_by(ClientInvitationRecord.created_at.desc())
    ).all()
    now = _now_dt()
    changed = False
    for inv in records:
        if _norm_status(inv.status) == "pending" and _parse_iso(inv.expires_at) < now:
            inv.status = "expired"
            changed = True
    if changed:
        db.commit()
    return [invitation_record_to_schema(inv) for inv in records]


@router.get("/briefs/{brief_id}/invitations", response_model=list[ClientInvitationSummarySchema])
def list_brief_invitations(
    brief_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> list[ClientInvitationSummarySchema]:
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    now = _now_dt()
    changed = False
    for inv in brief.invitations:
        if _norm_status(inv.status) == "pending" and _parse_iso(inv.expires_at) < now:
            inv.status = "expired"
            changed = True
    if changed:
        db.commit()
    return [invitation_record_to_schema(inv) for inv in brief.invitations]


@router.post(
    "/briefs/{brief_id}/invitations",
    response_model=CreateInvitationResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_client_invitation(
    brief_id: str,
    payload: CreateInvitationRequest,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> CreateInvitationResponse:
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)

    now = _now_dt()
    expires_at = now + timedelta(days=payload.expires_in_days)
    inv_id = _uid("inv")
    qnr_id = _uid("qnr")
    raw_token = generate_secure_token()
    access_code = generate_access_code()

    # Revoke any previously pending invitations to prevent stale tokens
    for existing in brief.invitations:
        if _norm_status(existing.status) == "pending":
            existing.status = "revoked"
            existing.revoked_at = _iso(now)
            _add_audit(
                existing,
                event_type="revoked",
                actor="freelancer",
                detail="Superseded by a newly generated invitation.",
            )

    brief_schema = brief_record_to_schema(brief)
    q_service = QuestionnaireService()
    client_summary, q_records, fp_records = q_service.generate_for_brief(
        invitation_id=inv_id,
        brief=brief_schema,
        mode=payload.mode,
    )

    now_iso = _iso(now)
    bp_id: str | None = None
    if payload.include_blueprint:
        bp_service = BlueprintService()
        bp = brief.blueprint
        if bp is None:
            bp = bp_service.generate_or_update_blueprint(
                brief_record=brief,
                mode=payload.mode,
            )
            db.flush()
        bp_id = bp.id

    clean_inv_email = payload.client_email.strip().lower() if payload.client_email else None
    client_rec = MemoryService.resolve_or_create_client(
        db,
        freelancer_id=current_freelancer.id,
        client_name=brief.client_name,
        client_email=clean_inv_email or brief.client_email,
        client_id=brief.client_id,
    )
    brief.client_id = client_rec.id
    if clean_inv_email and not brief.client_email:
        brief.client_email = clean_inv_email

    inv = ClientInvitationRecord(
        id=inv_id,
        brief_id=brief_id,
        freelancer_id=current_freelancer.id,
        client_id=client_rec.id,
        client_name=brief.client_name,
        client_email=clean_inv_email,
        token_hash=hash_secret(raw_token),
        token_prefix=raw_token[:8],
        access_code_hash=hash_secret(access_code),
        require_email_otp=bool(payload.require_email_otp and payload.client_email),
        otp_verified=False,
        failed_attempts=0,
        locked_until=None,
        status="pending",
        developer_review_status="pending_review",
        created_at=now_iso,
        expires_at=_iso(expires_at),
        project_summary_for_client=client_summary,
        include_blueprint=bool(payload.include_blueprint),
        blueprint_id=bp_id,
    )
    inv.questionnaire = QuestionnaireRecord(
        id=qnr_id,
        invitation_id=inv_id,
        brief_id=brief_id,
        title=f"{brief.name} — Client Clarification Questionnaire",
        instructions="Please answer these targeted project clarification questions and confirm your feature priorities.",
        status="pending",
        created_at=now_iso,
    )
    for q_rec in q_records:
        q_rec.questionnaire_id = qnr_id
    inv.questions = q_records
    inv.feature_priorities = fp_records
    _add_audit(
        inv,
        event_type="created",
        actor="freelancer",
        detail=f"Invitation created with {len(q_records)} questions (expires in {payload.expires_in_days}d).",
    )
    db.add(inv)
    ClarityLoopService().mark_awaiting_for_invitation(
        brief_record=brief,
        invitation=inv,
    )
    db.commit()
    db.refresh(inv)

    return CreateInvitationResponse(
        invitation=invitation_record_to_schema(inv),
        invitation_token=raw_token,
        access_code=access_code,
        portal_path=f"/client/invite/{raw_token}",
    )


@router.post(
    "/briefs/{brief_id}/invitations/{invitation_id}/revoke",
    response_model=ClientInvitationSummarySchema,
)
def revoke_invitation(
    brief_id: str,
    invitation_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ClientInvitationSummarySchema:
    _brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    inv = db.get(ClientInvitationRecord, invitation_id)
    if inv is None or inv.brief_id != brief_id:
        raise EntityNotFoundError("ClientInvitation", invitation_id)
    if inv.freelancer_id and inv.freelancer_id != current_freelancer.id:
        raise AuthorizationError("You do not have permission to manage this invitation.")
    inv.status = "revoked"
    inv.revoked_at = _iso(_now_dt())
    _add_audit(inv, event_type="revoked", actor="freelancer", detail="Revoked by freelancer.")
    db.commit()
    db.refresh(inv)
    return invitation_record_to_schema(inv)


@router.post(
    "/briefs/{brief_id}/invitations/{invitation_id}/regenerate",
    response_model=CreateInvitationResponse,
)
def regenerate_invitation(
    brief_id: str,
    invitation_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> CreateInvitationResponse:
    _brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    inv = db.get(ClientInvitationRecord, invitation_id)
    if inv is None or inv.brief_id != brief_id:
        raise EntityNotFoundError("ClientInvitation", invitation_id)
    if inv.freelancer_id and inv.freelancer_id != current_freelancer.id:
        raise AuthorizationError("You do not have permission to manage this invitation.")
    now = _now_dt()
    raw_token = generate_secure_token()
    access_code = generate_access_code()
    inv.token_hash = hash_secret(raw_token)
    inv.token_prefix = raw_token[:8]
    inv.access_code_hash = hash_secret(access_code)
    inv.status = "pending"
    inv.revoked_at = None
    inv.otp_verified = False
    inv.otp_code_hash = None
    OtpService().invalidate_all(db, PURPOSE_CLIENT_PORTAL, f"invitation:{inv.id}")
    inv.failed_attempts = 0
    inv.locked_until = None
    inv.expires_at = _iso(now + timedelta(days=14))
    _add_audit(
        inv,
        event_type="regenerated",
        actor="freelancer",
        detail="Regenerated new cryptographic token and one-time access code.",
    )
    db.commit()
    db.refresh(inv)
    return CreateInvitationResponse(
        invitation=invitation_record_to_schema(inv),
        invitation_token=raw_token,
        access_code=access_code,
        portal_path=f"/client/invite/{raw_token}",
    )


@router.post(
    "/briefs/{brief_id}/invitations/{invitation_id}/review",
    response_model=ClientInvitationSummarySchema,
)
def review_client_submission(
    brief_id: str,
    invitation_id: str,
    payload: DeveloperReviewRequest,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> ClientInvitationSummarySchema:
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    inv = db.get(ClientInvitationRecord, invitation_id)
    if inv is None or inv.brief_id != brief_id:
        raise EntityNotFoundError("ClientInvitation", invitation_id)
    if inv.freelancer_id and inv.freelancer_id != current_freelancer.id:
        raise AuthorizationError("You do not have permission to review this invitation.")

    inv.developer_review_status = payload.review_status
    inv.reviewed_at = _iso(_now_dt())

    if payload.review_status == "approved" and payload.approve_updates:
        schema = brief_record_to_schema(brief)
        scores = ScoringService.calculate_scores(schema)
        if scores.open_decisions_count == 0 and scores.unresolved_risks_count == 0:
            brief.status = "ready"
        else:
            brief.status = "in_review"
        brief.updated_at = _iso(_now_dt())

    _add_audit(
        inv,
        event_type=f"developer_{payload.review_status}",
        actor="freelancer",
        detail=f"Freelancer marked responses as {payload.review_status}.",
    )
    db.commit()
    db.refresh(inv)
    return invitation_record_to_schema(inv)


# --- Public Client-Facing Portal Routes (Strictly Isolated & Rate Limited) ---
@router.get("/client-portal/{token}", response_model=ClientPortalMetadataResponse)
def get_client_portal_metadata(
    token: str,
    request: Request,
    db: Session = Depends(get_db),
) -> ClientPortalMetadataResponse:
    portal_read_limiter.check(f"read:{get_client_ip(request)}")
    inv = _resolve_invitation(db, token)
    brief = db.get(BriefRecord, inv.brief_id)
    if brief is None:
        raise BriefNotFoundError(inv.brief_id)
    return ClientPortalMetadataResponse(
        project_name=brief.name,
        client_name=inv.client_name,
        status=_norm_status(inv.status),  # type: ignore[arg-type]
        require_email_otp=inv.require_email_otp,
        otp_verified=inv.otp_verified,
        masked_email=_mask_email(inv.client_email),
        expires_at=inv.expires_at,
        project_summary_for_client=inv.project_summary_for_client,
        include_blueprint=bool(getattr(inv, "include_blueprint", True) and (inv.blueprint_id or brief.blueprint)),
    )


@router.post("/client-portal/{token}/request-otp", response_model=RequestOtpResponse)
def request_portal_otp(
    token: str,
    request: Request,
    db: Session = Depends(get_db),
) -> RequestOtpResponse:
    """
    Email a 6-digit verification code to the invited client's address. The code itself is never returned
    to the browser, except in explicit development mode (APP_ENV=development + DEV_OTP_PREVIEW=true)
    when SMTP is not configured.
    """
    ip = get_client_ip(request)
    portal_auth_limiter.check(f"otp:{ip}:{token[:8]}")
    inv = _resolve_invitation(db, token)
    masked = _mask_email(inv.client_email)
    if not inv.require_email_otp or not inv.client_email:
        return RequestOtpResponse(
            sent=False,
            delivery_mode="none",
            message="Email verification is not required for this invitation.",
        )
    if inv.otp_verified:
        return RequestOtpResponse(
            sent=False,
            delivery_mode="none",
            message="This email address has already been verified.",
            masked_email=masked,
        )

    settings = get_settings()
    email_service = EmailService()
    dev_preview_allowed = settings.dev_otp_preview_enabled and not email_service.settings.is_smtp_configured
    if not email_service.settings.is_smtp_configured and not dev_preview_allowed:
        raise BriefReadyError(
            "Email verification codes cannot be sent because email delivery is not configured on the server. "
            "Please contact the person who invited you.",
            status_code=503,
            code="smtp_not_configured",
        )

    otp_service = OtpService()
    issued = otp_service.issue(db, purpose=PURPOSE_CLIENT_PORTAL, subject_key=f"invitation:{inv.id}", ip_address=ip)
    if issued.throttled or issued.code is None:
        db.commit()
        return RequestOtpResponse(
            sent=False,
            delivery_mode="email",
            message=f"A code was sent recently to {masked}. You can request a new code in {issued.resend_available_in} seconds.",
            masked_email=masked,
            resend_available_in_seconds=issued.resend_available_in,
            otp_expires_in_seconds=OTP_EXPIRY_MINUTES * 60,
        )

    # Clear any legacy (unsalted) code from before the OTP service existed.
    inv.otp_code_hash = None
    inv.otp_expires_at = issued.challenge.expires_at

    if dev_preview_allowed:
        OtpService.mark_delivered(issued.challenge)
        _add_audit(inv, event_type="otp_requested", actor="client", detail="Email OTP generated (development preview mode, no email sent).")
        db.commit()
        return RequestOtpResponse(
            sent=True,
            delivery_mode="simulated",
            message="Development mode: email delivery is not configured, so the code is shown here instead.",
            masked_email=masked,
            resend_available_in_seconds=issued.resend_available_in,
            otp_expires_in_seconds=OTP_EXPIRY_MINUTES * 60,
            simulated_otp_preview=issued.code,
        )

    brief = db.get(BriefRecord, inv.brief_id)
    try:
        email_service.send_otp_email(
            purpose=PURPOSE_CLIENT_PORTAL,
            recipient_email=inv.client_email,
            recipient_name=inv.client_name,
            code=issued.code,
            expires_minutes=OTP_EXPIRY_MINUTES,
            context_line=f"Project: {brief.name}" if brief is not None else None,
        )
    except BriefReadyError as exc:
        OtpService.invalidate(issued.challenge)
        _add_audit(inv, event_type="otp_delivery_failed", actor="system", detail=f"Email OTP delivery failed ({exc.code}).")
        db.commit()
        raise
    OtpService.mark_delivered(issued.challenge)
    _add_audit(inv, event_type="otp_requested", actor="client", detail="Email OTP sent to the invited address.")
    db.commit()
    return RequestOtpResponse(
        sent=True,
        delivery_mode="email",
        message=f"A 6-digit verification code was sent to {masked}. It expires in {OTP_EXPIRY_MINUTES} minutes.",
        masked_email=masked,
        resend_available_in_seconds=issued.resend_available_in,
        otp_expires_in_seconds=OTP_EXPIRY_MINUTES * 60,
    )


@router.post("/client-portal/{token}/verify", response_model=ClientPortalQuestionnairePayload)
def verify_portal_access(
    token: str,
    payload: VerifyAccessRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> ClientPortalQuestionnairePayload:
    portal_auth_limiter.check(f"verify:{get_client_ip(request)}:{token[:8]}")
    inv = _resolve_invitation(db, token)
    _verify_access_and_otp(db, inv, payload.access_code, payload.otp_code)
    _add_audit(inv, event_type="verified", actor="client", detail="Access code verified.")
    db.commit()

    brief = db.get(BriefRecord, inv.brief_id)
    if brief is None:
        raise BriefNotFoundError(inv.brief_id)

    inv_summary = invitation_record_to_schema(inv)
    returning_memories = MemoryService.list_client_applications_for_brief(db, brief.id)
    brief_meetings = [
        meeting_record_to_schema(m)
        for m in db.scalars(
            select(MeetingRecord)
            .where(
                MeetingRecord.brief_id == brief.id,
                MeetingRecord.status != "cancelled",
                # Uploaded recordings/transcripts are internal evidence, not scheduled client meetings.
                MeetingRecord.source_kind == "calendar",
            )
            .order_by(MeetingRecord.start_time.asc())
        ).all()
    ]
    return ClientPortalQuestionnairePayload(
        project_name=brief.name,
        client_name=inv.client_name,
        project_summary=inv.project_summary_for_client,
        expires_at=inv.expires_at,
        submitted_at=inv.submitted_at,
        status=_norm_status(inv.status),  # type: ignore[arg-type]
        questions=[
            QuestionnaireQuestionSchema(
                id=q.id,
                category=q.category,  # type: ignore[arg-type]
                question_type=q.question_type,  # type: ignore[arg-type]
                prompt=q.prompt,
                helper_text=q.helper_text,
                required=q.required,
                linked_requirement_id=q.linked_requirement_id,
                options=[
                    QuestionOptionSchema(
                        id=opt.id,
                        label=opt.label,
                        value=opt.value,
                        is_special=opt.is_special,
                    )
                    for opt in q.options
                ],
            )
            for q in inv.questions
        ],
        feature_priorities=[
            FeaturePrioritySchema(
                id=fp.id,
                requirement_id=fp.requirement_id,
                feature_title=fp.feature_title,
                feature_description=fp.feature_description,
                suggested_priority=fp.suggested_priority,  # type: ignore[arg-type]
                client_priority=fp.client_priority,  # type: ignore[arg-type]
                client_note=fp.client_note,
                origin=fp.origin,  # type: ignore[arg-type]
            )
            for fp in inv.feature_priorities
        ],
        existing_responses=inv_summary.responses,
        existing_budget_preference=inv_summary.budget_preference,
        preferred_language=inv_summary.preferred_language,
        conversational_mode=inv_summary.conversational_mode,
        returning_client_memories=returning_memories,
        scheduled_meetings=brief_meetings,
    )


def _response_has_content(resp: ClientQuestionResponseSchema) -> bool:
    return bool(
        resp.selected_options
        or (resp.other_text and resp.other_text.strip())
        or (resp.text_answer and resp.text_answer.strip())
        or (resp.english_translation and resp.english_translation.strip())
        or (resp.original_transcript and resp.original_transcript.strip())
    )


def _ensure_not_empty_submission(inv: ClientInvitationRecord, responses: list[ClientQuestionResponseSchema]) -> None:
    """Reject a final submission with no answers at all, before the one-time invitation is consumed.

    Skipping individual questions is intentional ("Skip for now"): the Clarity Loop keeps them open and asks
    follow-ups. A submission with zero answers, however, would burn the invitation and give the freelancer nothing.
    """
    question_ids = {q.id for q in inv.questions}
    if question_ids and not any(r.question_id in question_ids and _response_has_content(r) for r in responses):
        raise BriefReadyError(
            "Please answer at least one question before submitting. You can skip questions you are unsure about, "
            "or choose 'Not sure yet'.",
            status_code=422,
            code="empty_submission",
        )


def _store_portal_responses(
    *,
    db: Session,
    inv: ClientInvitationRecord,
    responses: list[ClientQuestionResponseSchema],
    preferred_language: str,
    conversational_mode: bool,
    now_iso: str,
) -> int:
    """Persist client questionnaire answers including multilingual voice transcripts."""
    inv.preferred_language = preferred_language
    inv.conversational_mode = conversational_mode
    inv.responses.clear()
    db.flush()

    valid_q_ids = {q.id for q in inv.questions}
    answered_count = 0
    for resp in responses:
        if resp.question_id not in valid_q_ids:
            continue
        has_content = bool(
            resp.selected_options
            or (resp.text_answer and resp.text_answer.strip())
            or (resp.english_translation and resp.english_translation.strip())
            or (resp.original_transcript and resp.original_transcript.strip())
        )
        if has_content:
            answered_count += 1
        inv.responses.append(
            ClientResponseRecord(
                id=_uid("cr"),
                invitation_id=inv.id,
                question_id=resp.question_id,
                selected_options_json=resp.selected_options,
                other_text=resp.other_text.strip() if resp.other_text else None,
                text_answer=resp.text_answer.strip() if resp.text_answer else None,
                answered_at=now_iso,
                input_mode=resp.input_mode,
                detected_language=resp.detected_language,
                preferred_language=resp.preferred_language or preferred_language,
                original_transcript=resp.original_transcript.strip() if resp.original_transcript else None,
                english_translation=resp.english_translation.strip() if resp.english_translation else None,
                transcript_confidence=resp.transcript_confidence,
                voice_extracted_requirement=(
                    resp.voice_extracted_requirement.strip() if resp.voice_extracted_requirement else None
                ),
                user_edited_transcript=bool(resp.user_edited_transcript),
            )
        )
    return answered_count


@router.post("/client-portal/{token}/save-draft", response_model=ClientPortalDraftSaveResponse)
def save_portal_draft(
    token: str,
    payload: ClientPortalDraftSaveRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> ClientPortalDraftSaveResponse:
    portal_submit_limiter.check(f"draft:{get_client_ip(request)}:{token[:8]}")
    inv = _resolve_invitation(db, token)
    _verify_access_and_otp(db, inv, payload.access_code, payload.otp_code)

    now_iso = _iso(_now_dt())
    answered_count = _store_portal_responses(
        db=db,
        inv=inv,
        responses=payload.responses,
        preferred_language=payload.preferred_language,
        conversational_mode=payload.conversational_mode,
        now_iso=now_iso,
    )

    fp_by_id = {fp.id: fp for fp in inv.feature_priorities}
    for fp_sub in payload.feature_priorities:
        fp_rec = fp_by_id.get(fp_sub.id)
        if fp_rec:
            fp_rec.client_priority = fp_sub.client_priority
            fp_rec.client_note = fp_sub.client_note.strip() if fp_sub.client_note else None

    if payload.budget_preference is not None:
        if inv.budget_preference is not None:
            db.delete(inv.budget_preference)
            db.flush()
        inv.budget_preference = BudgetPreferenceRecord(
            id=_uid("bp"),
            invitation_id=inv.id,
            approximate_budget=payload.budget_preference.approximate_budget,
            budget_flexibility=payload.budget_preference.budget_flexibility,
            preferred_timeline=payload.budget_preference.preferred_timeline,
            willing_to_phase=payload.budget_preference.willing_to_phase,
            essential_over_optional=payload.budget_preference.essential_over_optional,
            additional_notes=payload.budget_preference.additional_notes,
            mismatch_warnings_json=[],
            updated_at=now_iso,
        )

    _add_audit(
        inv,
        event_type="draft_saved",
        actor="client",
        detail=f"Client saved progress ({answered_count} questions answered).",
    )
    db.commit()

    return ClientPortalDraftSaveResponse(
        saved=True,
        saved_at=now_iso,
        answered_questions=answered_count,
    )


@router.post("/client-portal/{token}/submit", response_model=ClientPortalSubmitResponse)
def submit_client_questionnaire(
    token: str,
    payload: ClientPortalSubmitRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> ClientPortalSubmitResponse:
    portal_submit_limiter.check(f"submit:{get_client_ip(request)}:{token[:8]}")
    inv = _resolve_invitation(db, token)
    _verify_access_and_otp(db, inv, payload.access_code, payload.otp_code)

    brief = db.get(BriefRecord, inv.brief_id)
    if brief is None:
        raise BriefNotFoundError(inv.brief_id)

    _ensure_not_empty_submission(inv, payload.responses)
    now_iso = _iso(_now_dt())

    answered_count = _store_portal_responses(
        db=db,
        inv=inv,
        responses=payload.responses,
        preferred_language=payload.preferred_language,
        conversational_mode=payload.conversational_mode,
        now_iso=now_iso,
    )

    fp_by_id = {fp.id: fp for fp in inv.feature_priorities}
    for fp_sub in payload.feature_priorities:
        fp_rec = fp_by_id.get(fp_sub.id)
        if fp_rec:
            fp_rec.client_priority = fp_sub.client_priority
            fp_rec.client_note = fp_sub.client_note.strip() if fp_sub.client_note else None

    for add_f in payload.additional_features:
        inv.feature_priorities.append(
            FeaturePriorityRecord(
                id=_uid("fp"),
                invitation_id=inv.id,
                position=len(inv.feature_priorities),
                requirement_id=None,
                feature_title=add_f.feature_title.strip(),
                feature_description=add_f.feature_description.strip() or "Client-suggested feature.",
                suggested_priority=add_f.client_priority,
                client_priority=add_f.client_priority,
                client_note=add_f.client_note.strip() if add_f.client_note else None,
                origin="client_added",
            )
        )

    reanalyzer = ReanalysisService()
    _updated_brief, mismatch_warnings = reanalyzer.apply_submission_and_reanalyze(
        brief_record=brief,
        invitation=inv,
        payload=payload,
        mode=payload.mode,
    )

    # Apply client-confirmed returning memory reuse decisions (scoped strictly to THIS brief!)
    if payload.memory_decisions:
        app_by_id = {
            a.id: a
            for a in db.scalars(
                select(BriefMemoryApplicationRecord).where(
                    BriefMemoryApplicationRecord.brief_id == brief.id
                )
            ).all()
        }
        app_by_mem = {a.memory_id: a for a in app_by_id.values()}
        for dec in payload.memory_decisions:
            target_app = (
                app_by_id.get(dec.application_id)
                if dec.application_id
                else (app_by_mem.get(dec.memory_id) if dec.memory_id else None)
            )
            if target_app and target_app.brief_id == brief.id:
                target_app.decision = dec.decision
                target_app.decided_by = "client"
                if dec.project_override_value is not None:
                    target_app.project_override_value = dec.project_override_value.strip() or None
                target_app.updated_at = now_iso
        MemoryService.sync_final_brief_preferences(db, brief)

    # Also extract candidate suggested memories from newly submitted answers (requires freelancer review)
    if brief.client_id or inv.client_id:
        from ..models import ClientRecord
        client_rec = db.get(ClientRecord, brief.client_id or inv.client_id)
        if client_rec is not None:
            ans_blob = " ".join(
                " ".join(r.selected_options or []) + " " + (r.other_text or "") + " " + (r.text_answer or "")
                for r in payload.responses
            )
            MemoryService.create_suggested_memories_for_brief(
                db, brief=brief, client=client_rec, extra_text=ans_blob
            )

    if getattr(inv, "include_blueprint", True) and brief.blueprint is not None:
        bp_service = BlueprintService()
        fb_items = list(payload.blueprint_feedback)
        if not fb_items:
            fb_items = [
                ClientBlueprintFeedbackItemInput(
                    target_type=d.target_type,  # type: ignore[arg-type]
                    target_id=d.target_id,
                    screen_id=d.screen_id,
                    target_title=d.target_title,
                    client_action=d.client_action,  # type: ignore[arg-type]
                    client_explanation=d.client_explanation,
                    proposed_change=d.proposed_change,
                    requested_role_id=d.requested_role_id,
                    requested_layout_type=d.requested_layout_type,
                )
                for d in brief.blueprint.feedback_items
                if d.invitation_id == inv.id and d.is_draft
            ]
        if fb_items:
            bp_service.save_client_feedback(
                brief_record=brief,
                blueprint=brief.blueprint,
                invitation_id=inv.id,
                items=fb_items,
                is_draft=False,
            )

    if inv.budget_preference is not None:
        db.delete(inv.budget_preference)
        db.flush()

    inv.budget_preference = BudgetPreferenceRecord(
        id=_uid("bp"),
        invitation_id=inv.id,
        approximate_budget=payload.budget_preference.approximate_budget,
        budget_flexibility=payload.budget_preference.budget_flexibility,
        preferred_timeline=payload.budget_preference.preferred_timeline,
        willing_to_phase=payload.budget_preference.willing_to_phase,
        essential_over_optional=payload.budget_preference.essential_over_optional,
        additional_notes=payload.budget_preference.additional_notes,
        mismatch_warnings_json=mismatch_warnings,
        updated_at=now_iso,
    )

    # One-time submission enforcement: mark invitation as Used
    inv.status = "used"
    inv.submitted_at = now_iso
    inv.developer_review_status = "pending_review"
    if inv.questionnaire is not None:
        inv.questionnaire.status = "submitted"
        inv.questionnaire.submitted_at = now_iso
    _add_audit(
        inv,
        event_type="submitted",
        actor="client",
        detail=f"One-time questionnaire submitted ({answered_count} answers, {len(mismatch_warnings)} mismatch warnings). Brief reanalyzed.",
    )
    db.commit()

    return ClientPortalSubmitResponse(
        submitted=True,
        submitted_at=now_iso,
        project_name=brief.name,
        answered_questions=answered_count,
        mismatch_warnings=mismatch_warnings,
        message="Thank you! Your responses have been securely saved and your project brief has been updated.",
    )


@router.post("/client-portal/{token}/blueprint", response_model=ClientBlueprintPayloadSchema)
def fetch_client_portal_blueprint(
    token: str,
    payload: ClientBlueprintFetchRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> ClientBlueprintPayloadSchema:
    portal_read_limiter.check(f"bp-read:{get_client_ip(request)}:{token[:8]}")
    inv = _resolve_invitation(db, token)
    _verify_access_and_otp(db, inv, payload.access_code, payload.otp_code)

    brief = db.get(BriefRecord, inv.brief_id)
    if brief is None:
        raise BriefNotFoundError(inv.brief_id)

    bp_service = BlueprintService()
    bp = brief.blueprint
    if bp is None:
        bp = bp_service.generate_or_update_blueprint(brief_record=brief, mode="demo")
        inv.blueprint_id = bp.id
        db.commit()
        db.refresh(bp)

    return bp_service.to_client_payload(
        brief_record=brief,
        blueprint=bp,
        invitation_id=inv.id,
    )


@router.post("/client-portal/{token}/blueprint/save-draft")
def save_client_portal_blueprint_draft(
    token: str,
    payload: ClientBlueprintSaveDraftRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> dict[str, bool | int | str]:
    portal_submit_limiter.check(f"bp-draft:{get_client_ip(request)}:{token[:8]}")
    inv = _resolve_invitation(db, token)
    _verify_access_and_otp(db, inv, payload.access_code, payload.otp_code)

    brief = db.get(BriefRecord, inv.brief_id)
    if brief is None or brief.blueprint is None:
        raise BriefNotFoundError(inv.brief_id)

    now_iso = _iso(_now_dt())
    BlueprintService().save_client_feedback(
        brief_record=brief,
        blueprint=brief.blueprint,
        invitation_id=inv.id,
        items=payload.feedback_items,
        is_draft=True,
    )
    _add_audit(
        inv,
        event_type="blueprint_draft_saved",
        actor="client",
        detail=f"Client saved blueprint expectation draft ({len(payload.feedback_items)} review items).",
    )
    db.commit()
    return {
        "saved": True,
        "savedAt": now_iso,
        "itemCount": len(payload.feedback_items),
    }


@router.post("/client-portal/{token}/scope-baseline")
def get_client_portal_scope_baseline(
    token: str,
    payload: ClientChangeRequestAccessInput,
    request: Request,
    db: Session = Depends(get_db),
) -> dict:
    """Latest scope baseline proposed by the freelancer, summarised for the client (POST keeps the code out of URLs)."""
    from ..services.agreement_service import AgreementService

    portal_read_limiter.check(f"baseline-read:{get_client_ip(request)}:{token[:8]}")
    inv = _resolve_invitation(db, token, allow_used=True)
    _verify_access_and_otp(db, inv, payload.access_code, payload.otp_code)
    versions = [v for v in AgreementService.list_versions(db, inv.brief_id) if v.status != "superseded"]
    if not versions:
        return {"baseline": None}
    v = versions[0]
    snap = v.canonical_snapshot or {}
    reqs = snap.get("confirmedRequirements") or []
    return {
        "baseline": {
            "versionId": v.id,
            "versionNumber": v.version_number,
            "status": v.status,
            "freelancerApprovedAt": v.freelancer_approved_at,
            "clientApprovedAt": v.client_approved_at,
            "hashPrefix": v.sha256_hash[:12],
            "budgetRange": snap.get("budgetRange"),
            "targetDeadline": snap.get("targetDeadline"),
            "requirements": [str(r.get("title") or r.get("text") or "") for r in reqs if isinstance(r, dict)][:40],
        }
    }


@router.post("/client-portal/{token}/agreement/approve", response_model=ApprovedBriefVersionSchema)
def approve_client_portal_agreement(
    token: str,
    payload: ClientAgreementApproveRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> ApprovedBriefVersionSchema:
    from ..services.agreement_service import AgreementService

    portal_submit_limiter.check(f"agr-client:{get_client_ip(request)}:{token[:8]}")
    # Scope baselines are approved after the questionnaire was submitted, so a used invitation is allowed.
    inv = _resolve_invitation(db, token, allow_used=True)
    _verify_access_and_otp(db, inv, payload.access_code, payload.otp_code)

    brief = db.get(BriefRecord, inv.brief_id)
    if brief is None:
        raise BriefNotFoundError(inv.brief_id)

    # The client can only approve a scope the freelancer has proposed and approved first
    # (explicit approval by both parties); nothing is created on the client's behalf.
    versions = AgreementService.list_versions(db, brief.id)
    ver_id = payload.version_id or (versions[0].id if versions else None)
    ver_rec = db.get(ApprovedBriefVersionRecord, ver_id) if ver_id else None
    if ver_rec is None or ver_rec.brief_id != brief.id:
        raise BriefReadyError(
            "There is no scope baseline waiting for your approval yet.", status_code=409, code="no_scope_baseline"
        )
    if ver_rec.status == "superseded" or not ver_rec.freelancer_approved_at:
        raise BriefReadyError(
            "This scope baseline is not ready for your approval.", status_code=409, code="scope_baseline_not_ready"
        )

    res = AgreementService.record_approval(
        db,
        brief=brief,
        version=ver_rec,
        user_id=inv.id,
        user_role="client",
        actor_name=inv.client_name or inv.client_email,
        ip_address=get_client_ip(request),
    )
    _add_audit(
        inv,
        event_type="agreement_approved_client",
        actor="client",
        detail=f"Client approved verifiable agreement v{res.version_number} (sha256={res.sha256_hash[:12]}...).",
    )
    db.commit()
    return res


# --- Scope Creep Radar: client-side change-request review --------------------------------------------


def _client_change_request(db: Session, inv: ClientInvitationRecord, change_id: str):
    from ..models import ChangeRequestRecord

    rec = db.get(ChangeRequestRecord, change_id)
    if rec is None or rec.brief_id != inv.brief_id:
        raise EntityNotFoundError("ChangeRequest", change_id)
    return rec


@router.post("/client-portal/{token}/change-requests", response_model=list[ClientChangeRequestDetailSchema])
def list_client_change_requests(
    token: str,
    payload: ClientChangeRequestAccessInput,
    request: Request,
    db: Session = Depends(get_db),
) -> list[ClientChangeRequestDetailSchema]:
    """
    POST (not GET) so the access code / OTP travel in the body, never in URLs or logs.
    Returns only requests the freelancer shared, with the client view of the impact proposal
    (effort / timeline / budget ranges); internal notes, rates and technical flags are never exposed.
    """
    from ..services.scope_creep_service import ScopeCreepService

    portal_read_limiter.check(f"cr-read:{get_client_ip(request)}:{token[:8]}")
    inv = _resolve_invitation(db, token, allow_used=True)
    _verify_access_and_otp(db, inv, payload.access_code, payload.otp_code)
    return ScopeCreepService.list_for_client(db, inv.brief_id)


@router.post(
    "/client-portal/{token}/change-requests/{change_id}/decision",
    response_model=ClientChangeRequestDetailSchema,
)
def decide_client_change_request(
    token: str,
    change_id: str,
    payload: ClientChangeRequestDecisionInput,
    request: Request,
    db: Session = Depends(get_db),
) -> ClientChangeRequestDetailSchema:
    """
    accept -> approved (scope changes in one transaction); reject -> requires a reason;
    request_clarification -> requires a note (also used to answer the freelancer's questions).
    """
    from ..services.scope_creep_service import ScopeCreepService

    portal_submit_limiter.check(f"cr-decide:{get_client_ip(request)}:{token[:8]}")
    inv = _resolve_invitation(db, token, allow_used=True)
    _verify_access_and_otp(db, inv, payload.access_code, payload.otp_code)
    brief = db.get(BriefRecord, inv.brief_id)
    if brief is None:
        raise BriefNotFoundError(inv.brief_id)
    rec = _client_change_request(db, inv, change_id)
    result = ScopeCreepService.client_decide(
        db, brief=brief, rec=rec, client_name=inv.client_name or inv.client_email,
        decision=payload.decision, note=payload.note,
    )
    _add_audit(
        inv,
        event_type=f"change_request_{payload.decision}",
        actor="client",
        detail=(f"Client chose '{payload.decision}' for change request {change_id}"
                f" (status now {result.status}, revision {result.revision})."),
    )
    db.commit()
    return result


@router.post(
    "/client-portal/{token}/change-requests/submit",
    response_model=ClientChangeRequestDetailSchema,
    status_code=status.HTTP_201_CREATED,
)
def submit_client_change_request(
    token: str,
    payload: ClientChangeRequestSubmitInput,
    request: Request,
    db: Session = Depends(get_db),
) -> ClientChangeRequestDetailSchema:
    """A client asks for something new; it is analysed against the approved scope for the freelancer."""
    from ..services.scope_creep_service import ScopeCreepService

    portal_submit_limiter.check(f"cr-submit:{get_client_ip(request)}:{token[:8]}")
    inv = _resolve_invitation(db, token, allow_used=True)
    _verify_access_and_otp(db, inv, payload.access_code, payload.otp_code)
    brief = db.get(BriefRecord, inv.brief_id)
    if brief is None:
        raise BriefNotFoundError(inv.brief_id)
    result = ScopeCreepService.submit_from_client(
        db, brief=brief, title=payload.title, text=payload.request_text,
        client_name=inv.client_name or inv.client_email,
    )
    _add_audit(inv, event_type="change_request_submitted", actor="client",
               detail=f"Client submitted a new request ({result.id}).")
    db.commit()
    return result
