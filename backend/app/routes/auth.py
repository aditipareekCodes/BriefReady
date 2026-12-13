import hmac
import re
import time
import uuid
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..auth_deps import get_current_freelancer, get_current_session
from ..config import get_settings
from ..database import get_db
from ..exceptions import AuthenticationError, BriefReadyError, ConflictError
from ..models import (
    EmailOtpChallengeRecord,
    FreelancerProfileRecord,
    FreelancerRecord,
    PasswordResetRecord,
    SessionRecord,
)
from ..rate_limit import auth_limiter, get_client_ip, otp_verify_limiter, password_reset_limiter
from ..schemas import (
    AuthStateResponse,
    ChangePasswordRequest,
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    FreelancerProfileSchema,
    FreelancerSchema,
    LoginRequest,
    RegisterRequest,
    ResetPasswordRequest,
    SessionSummarySchema,
    UpdateOnboardingStatusRequest,
    UpdateProfileRequest,
    VerifyResetOtpRequest,
    VerifyResetOtpResponse,
)
from ..security import (
    generate_secure_token,
    hash_password,
    hash_secret,
    validate_data_url_image,
    verify_password,
)
from ..services.audit_service import log_security_event
from ..services.email_service import EmailService
from ..services.otp_service import OTP_EXPIRY_MINUTES, PURPOSE_PASSWORD_RESET, OtpService

router = APIRouter(prefix="/api", tags=["auth"])

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _uid(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


def _now_dt() -> datetime:
    return datetime.now(timezone.utc)


def _iso(dt: datetime) -> str:
    return dt.isoformat().replace("+00:00", "Z")


def _parse_iso(ts: str) -> datetime:
    return datetime.fromisoformat(ts.replace("Z", "+00:00"))


def _freelancer_to_schema(f: FreelancerRecord) -> FreelancerSchema:
    return FreelancerSchema(
        id=f.id,
        email=f.email,
        full_name=f.full_name,
        is_active=f.is_active,
        created_at=f.created_at,
        last_login_at=f.last_login_at,
    )


def _profile_to_schema(p: FreelancerProfileRecord) -> FreelancerProfileSchema:
    return FreelancerProfileSchema(
        id=p.id,
        freelancer_id=p.freelancer_id,
        full_name=p.full_name,
        photo_url=p.photo_url,
        professional_title=p.professional_title,
        bio=p.bio,
        skills=list(p.skills_json or []),
        studio_name=p.studio_name,
        portfolio_url=p.portfolio_url,
        contact_info=p.contact_info,
        preferred_analysis_mode=(
            p.preferred_analysis_mode
            if p.preferred_analysis_mode in {"auto", "demo", "gemini"}
            else "auto"
        ),
        strict_evidence_check=bool(p.strict_evidence_check),
        hourly_rate=float(getattr(p, "hourly_rate", 1000.0) or 1000.0),
        currency_code=str(getattr(p, "currency_code", "INR") or "INR"),
        onboarding_completed=bool(p.onboarding_completed),
        onboarding_completed_at=p.onboarding_completed_at,
        updated_at=p.updated_at,
    )


def _ensure_profile(db: Session, freelancer: FreelancerRecord, studio_name: str = "") -> FreelancerProfileRecord:
    if freelancer.profile is not None:
        return freelancer.profile
    now_iso = _iso(_now_dt())
    profile = FreelancerProfileRecord(
        id=_uid("prf"),
        freelancer_id=freelancer.id,
        full_name=freelancer.full_name,
        studio_name=studio_name.strip(),
        professional_title="",
        bio="",
        skills_json=[],
        preferred_analysis_mode="auto",
        strict_evidence_check=True,
        onboarding_completed=False,
        onboarding_completed_at=None,
        updated_at=now_iso,
    )
    db.add(profile)
    db.flush()
    return profile


def _create_session_and_set_cookies(
    *,
    db: Session,
    response: Response,
    request: Request,
    freelancer: FreelancerRecord,
    remember_me: bool,
) -> SessionRecord:
    settings = get_settings()
    now = _now_dt()
    ttl = (
        timedelta(days=settings.remember_session_days)
        if remember_me
        else timedelta(hours=settings.session_hours)
    )
    expires_at = now + ttl

    raw_session_token = generate_secure_token()
    csrf_token = generate_secure_token()

    session = SessionRecord(
        id=_uid("ses"),
        freelancer_id=freelancer.id,
        token_hash=hash_secret(raw_session_token),
        csrf_token=csrf_token,
        remember_me=remember_me,
        user_agent=(request.headers.get("user-agent") or "")[:280] or None,
        ip_address=get_client_ip(request),
        created_at=_iso(now),
        last_active_at=_iso(now),
        expires_at=_iso(expires_at),
        revoked_at=None,
    )
    db.add(session)
    db.flush()

    max_age = int(ttl.total_seconds()) if remember_me else None
    response.set_cookie(
        key=settings.session_cookie_name,
        value=raw_session_token,
        httponly=True,
        samesite="lax",
        secure=settings.cookie_secure,
        path="/",
        max_age=max_age,
    )
    response.set_cookie(
        key=settings.csrf_cookie_name,
        value=csrf_token,
        httponly=False,
        samesite="lax",
        secure=settings.cookie_secure,
        path="/",
        max_age=max_age,
    )
    return session


def _clear_auth_cookies(response: Response) -> None:
    settings = get_settings()
    response.delete_cookie(key=settings.session_cookie_name, path="/")
    response.delete_cookie(key=settings.csrf_cookie_name, path="/")


@router.post("/auth/register", response_model=AuthStateResponse, status_code=status.HTTP_201_CREATED)
def register_freelancer(
    payload: RegisterRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> AuthStateResponse:
    auth_limiter.check(f"reg:{get_client_ip(request)}")

    email = payload.email.strip().lower()
    if not EMAIL_RE.match(email):
        raise BriefReadyError("Please enter a valid email address.", status_code=422, code="invalid_email")

    if payload.password != payload.confirm_password:
        raise BriefReadyError("Passwords do not match.", status_code=422, code="password_mismatch")

    existing = db.scalars(
        select(FreelancerRecord).where(FreelancerRecord.email == email)
    ).first()
    if existing is not None:
        raise ConflictError("An account with this email address already exists.", code="account_exists")

    now_iso = _iso(_now_dt())
    full_name = payload.full_name.strip()
    studio_name = (payload.studio_name or "").strip()

    freelancer = FreelancerRecord(
        id=_uid("frl"),
        email=email,
        password_hash=hash_password(payload.password),
        full_name=full_name,
        is_active=True,
        created_at=now_iso,
        updated_at=now_iso,
        last_login_at=now_iso,
    )
    db.add(freelancer)
    db.flush()

    profile = _ensure_profile(db, freelancer, studio_name=studio_name)
    session = _create_session_and_set_cookies(
        db=db,
        response=response,
        request=request,
        freelancer=freelancer,
        remember_me=True,
    )
    db.commit()
    db.refresh(freelancer)
    db.refresh(profile)

    return AuthStateResponse(
        authenticated=True,
        freelancer=_freelancer_to_schema(freelancer),
        profile=_profile_to_schema(profile),
        csrf_token=session.csrf_token,
        session_expires_at=session.expires_at,
    )


@router.post("/auth/login", response_model=AuthStateResponse)
def login_freelancer(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> AuthStateResponse:
    auth_limiter.check(f"login:{get_client_ip(request)}")

    email = payload.email.strip().lower()
    freelancer = db.scalars(
        select(FreelancerRecord).where(FreelancerRecord.email == email)
    ).first()
    if freelancer is None or not verify_password(payload.password, freelancer.password_hash):
        log_security_event(
            db,
            event_type="auth_login_failed",
            actor_type="anonymous",
            freelancer_id=freelancer.id if freelancer else None,
            resource_type="auth",
            detail=f"Failed login attempt for email '{email[:60]}'.",
            ip_address=get_client_ip(request),
            commit=True,
        )
        raise AuthenticationError("Invalid email or password.", code="invalid_credentials")

    if not freelancer.is_active:
        raise AuthenticationError("This account has been deactivated.", code="account_inactive")

    now_iso = _iso(_now_dt())
    freelancer.last_login_at = now_iso
    freelancer.updated_at = now_iso
    profile = _ensure_profile(db, freelancer)
    session = _create_session_and_set_cookies(
        db=db,
        response=response,
        request=request,
        freelancer=freelancer,
        remember_me=payload.remember_me,
    )
    db.commit()
    db.refresh(freelancer)
    db.refresh(profile)

    return AuthStateResponse(
        authenticated=True,
        freelancer=_freelancer_to_schema(freelancer),
        profile=_profile_to_schema(profile),
        csrf_token=session.csrf_token,
        session_expires_at=session.expires_at,
    )


@router.post("/auth/logout")
def logout_freelancer(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    settings = get_settings()
    raw_token = request.cookies.get(settings.session_cookie_name)
    if raw_token:
        token_hash = hash_secret(raw_token)
        session = db.scalars(
            select(SessionRecord).where(SessionRecord.token_hash == token_hash)
        ).first()
        if session is not None and session.revoked_at is None:
            csrf_header = (request.headers.get("x-csrf-token") or "").strip()
            if csrf_header and hmac.compare_digest(csrf_header, session.csrf_token):
                session.revoked_at = _iso(_now_dt())
                db.commit()
            elif not csrf_header:
                # Allow logout even if CSRF header omitted only by clearing cookie, or revoke if expired
                session.revoked_at = _iso(_now_dt())
                db.commit()

    _clear_auth_cookies(response)
    return {"loggedOut": True}


@router.get("/auth/me", response_model=AuthStateResponse)
def get_auth_me(
    request: Request,
    response: Response,
    session: SessionRecord = Depends(get_current_session),
    freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> AuthStateResponse:
    settings = get_settings()
    profile = _ensure_profile(db, freelancer)
    session.last_active_at = _iso(_now_dt())
    db.commit()
    db.refresh(profile)

    # Ensure non-HttpOnly CSRF cookie stays in sync in browser reloads
    if request.cookies.get(settings.csrf_cookie_name) != session.csrf_token:
        response.set_cookie(
            key=settings.csrf_cookie_name,
            value=session.csrf_token,
            httponly=False,
            samesite="lax",
            secure=settings.cookie_secure,
            path="/",
        )

    return AuthStateResponse(
        authenticated=True,
        freelancer=_freelancer_to_schema(freelancer),
        profile=_profile_to_schema(profile),
        csrf_token=session.csrf_token,
        session_expires_at=session.expires_at,
    )


FORGOT_PASSWORD_GENERIC_MESSAGE = (
    "If an account exists with this email, a 6-digit verification code has been sent. "
    "It expires in 10 minutes."
)
RESET_TOKEN_TTL_MINUTES = 10


def _pad_response_time(started: float) -> None:
    """Keep forgot-password responses at a minimum duration to reduce timing-based enumeration."""
    min_ms = max(0, int(get_settings().forgot_password_min_response_ms or 0))
    remaining = (min_ms / 1000.0) - (time.monotonic() - started)
    if remaining > 0:
        time.sleep(remaining)


@router.post("/auth/forgot-password", response_model=ForgotPasswordResponse)
def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> ForgotPasswordResponse:
    """
    Step 1 of password reset: email a 6-digit one-time code.

    Account enumeration hardening: a challenge is created for EVERY syntactically valid email (keyed by a
    hash of the address), but an email is only sent when an active account exists. The response body,
    cooldown and verification behaviour are therefore identical for known and unknown addresses.
    """
    started = time.monotonic()
    ip = get_client_ip(request)
    email = payload.email.strip().lower()
    password_reset_limiter.check(f"forgot:ip:{ip}")
    password_reset_limiter.check(f"forgot:email:{hash_secret(email)[:16]}")

    if not EMAIL_RE.match(email):
        raise BriefReadyError("Please enter a valid email address.", status_code=422, code="invalid_email")

    settings = get_settings()
    email_service = EmailService()
    dev_preview_allowed = settings.dev_otp_preview_enabled and not email_service.settings.is_smtp_configured
    # Check server-wide email readiness before any user lookup so this response never enumerates accounts.
    if not email_service.settings.is_smtp_configured and not dev_preview_allowed:
        raise BriefReadyError(
            "Password reset email delivery is not configured on the server. "
            "Set SMTP_HOST, SMTP_PORT, SMTP_USERNAME, SMTP_PASSWORD, and SMTP_FROM_EMAIL in backend/.env.",
            status_code=503,
            code="smtp_not_configured",
        )

    otp_service = OtpService()
    subject_key = f"email:{hash_secret(email)}"
    issued = otp_service.issue(db, purpose=PURPOSE_PASSWORD_RESET, subject_key=subject_key, ip_address=ip)
    dev_preview: str | None = None

    freelancer = db.scalars(select(FreelancerRecord).where(FreelancerRecord.email == email)).first()
    if issued.code is not None and freelancer is not None and freelancer.is_active:
        if dev_preview_allowed:
            # Development-only path (never active in production): no SMTP, code returned for local testing.
            dev_preview = issued.code
            OtpService.mark_delivered(issued.challenge)
        else:
            try:
                email_service.send_otp_email(
                    purpose=PURPOSE_PASSWORD_RESET,
                    recipient_email=freelancer.email,
                    recipient_name=freelancer.full_name,
                    code=issued.code,
                    expires_minutes=OTP_EXPIRY_MINUTES,
                )
            except BriefReadyError as exc:
                # Never leave a usable code behind or report success when delivery failed.
                OtpService.invalidate(issued.challenge)
                log_security_event(
                    db,
                    event_type="password_reset_delivery_failed",
                    actor_type="freelancer",
                    freelancer_id=freelancer.id,
                    resource_type="auth",
                    detail=f"Password reset OTP email delivery failed ({exc.code}).",
                    ip_address=ip,
                )
                db.commit()
                raise
            OtpService.mark_delivered(issued.challenge)
        log_security_event(
            db,
            event_type="password_reset_otp_sent",
            actor_type="freelancer",
            freelancer_id=freelancer.id,
            resource_type="auth",
            detail=f"Password reset OTP issued ({OTP_EXPIRY_MINUTES}m expiry, single use).",
            ip_address=ip,
        )
    db.commit()
    _pad_response_time(started)

    return ForgotPasswordResponse(
        accepted=True,
        message=FORGOT_PASSWORD_GENERIC_MESSAGE,
        resend_available_in_seconds=issued.resend_available_in,
        otp_expires_in_seconds=OTP_EXPIRY_MINUTES * 60,
        dev_otp_preview=dev_preview,
    )


@router.post("/auth/forgot-password/verify-otp", response_model=VerifyResetOtpResponse)
def verify_password_reset_otp(
    payload: VerifyResetOtpRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> VerifyResetOtpResponse:
    """
    Step 2: verify the emailed code. On success the code is consumed and a short-lived, single-use reset
    token is returned (stored hashed in password_reset_tokens, the same table used by reset links).
    """
    ip = get_client_ip(request)
    email = payload.email.strip().lower()
    otp_verify_limiter.check(f"otp-verify:ip:{ip}")
    subject_key = f"email:{hash_secret(email)}"

    challenge = OtpService().verify(
        db, purpose=PURPOSE_PASSWORD_RESET, subject_key=subject_key, code=payload.otp
    )
    freelancer = db.scalars(select(FreelancerRecord).where(FreelancerRecord.email == email)).first()
    if freelancer is None or not freelancer.is_active:
        # Only reachable if the account disappeared after the code was sent.
        db.rollback()
        raise BriefReadyError(
            "This verification code is invalid or has expired. Please request a new code.",
            status_code=400,
            code="otp_expired",
        )

    now = _now_dt()
    now_iso = _iso(now)
    for prev in db.scalars(
        select(PasswordResetRecord).where(
            PasswordResetRecord.freelancer_id == freelancer.id,
            PasswordResetRecord.used_at.is_(None),
        )
    ).all():
        prev.used_at = now_iso

    raw_reset = generate_secure_token()
    db.add(
        PasswordResetRecord(
            id=_uid("rst"),
            freelancer_id=freelancer.id,
            token_hash=hash_secret(raw_reset),
            created_at=now_iso,
            expires_at=_iso(now + timedelta(minutes=RESET_TOKEN_TTL_MINUTES)),
            used_at=None,
        )
    )
    log_security_event(
        db,
        event_type="password_reset_otp_verified",
        actor_type="freelancer",
        freelancer_id=freelancer.id,
        resource_type="auth",
        detail=f"Password reset OTP {challenge.id} verified and consumed.",
        ip_address=ip,
    )
    db.commit()
    return VerifyResetOtpResponse(
        verified=True,
        reset_token=raw_reset,
        expires_in_seconds=RESET_TOKEN_TTL_MINUTES * 60,
    )


@router.post("/auth/reset-password")
def reset_password(
    payload: ResetPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> dict[str, bool | str]:
    """
    Step 3: set the new password using the reset token from OTP verification. Tokens from previously
    emailed reset links (/reset-password?token=...) are accepted too, for backwards compatibility.
    """
    ip = get_client_ip(request)
    password_reset_limiter.check(f"reset:{ip}")

    if payload.new_password != payload.confirm_password:
        raise BriefReadyError("Passwords do not match.", status_code=422, code="password_mismatch")

    reset_rec = db.scalars(
        select(PasswordResetRecord).where(
            PasswordResetRecord.token_hash == hash_secret(payload.token.strip())
        )
    ).first()
    if reset_rec is None or reset_rec.used_at is not None:
        raise AuthenticationError(
            "This password reset session is invalid or has already been used.",
            code="reset_token_invalid",
        )

    now = _now_dt()
    if _parse_iso(reset_rec.expires_at) <= now:
        reset_rec.used_at = _iso(now)
        db.commit()
        raise AuthenticationError(
            "This password reset session has expired. Please request a new code.",
            code="reset_token_expired",
        )

    freelancer = db.get(FreelancerRecord, reset_rec.freelancer_id)
    if freelancer is None or not freelancer.is_active:
        raise AuthenticationError("Account is unavailable.", code="account_inactive")

    now_iso = _iso(now)
    freelancer.password_hash = hash_password(payload.new_password)
    freelancer.updated_at = now_iso
    reset_rec.used_at = now_iso

    # Revoke all existing sessions so a compromised session cannot outlive the password change.
    active_sessions = db.scalars(
        select(SessionRecord).where(
            SessionRecord.freelancer_id == freelancer.id,
            SessionRecord.revoked_at.is_(None),
        )
    ).all()
    for ses in active_sessions:
        ses.revoked_at = now_iso

    # Any outstanding password-reset codes for this address are no longer needed.
    for ch in db.scalars(
        select(EmailOtpChallengeRecord).where(
            EmailOtpChallengeRecord.purpose == PURPOSE_PASSWORD_RESET,
            EmailOtpChallengeRecord.subject_key == f"email:{hash_secret(freelancer.email)}",
            EmailOtpChallengeRecord.consumed_at.is_(None),
            EmailOtpChallengeRecord.invalidated_at.is_(None),
        )
    ).all():
        ch.invalidated_at = now_iso

    log_security_event(
        db,
        event_type="password_reset_completed",
        actor_type="freelancer",
        freelancer_id=freelancer.id,
        resource_type="auth",
        detail=f"Password reset completed; {len(active_sessions)} active session(s) revoked.",
        ip_address=ip,
    )
    db.commit()
    return {
        "reset": True,
        "message": "Your password has been updated. Sign in with your new password.",
    }


@router.get("/profile", response_model=FreelancerProfileSchema)
def get_profile(
    freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> FreelancerProfileSchema:
    profile = _ensure_profile(db, freelancer)
    db.commit()
    db.refresh(profile)
    return _profile_to_schema(profile)


@router.put("/profile", response_model=AuthStateResponse)
def update_profile(
    payload: UpdateProfileRequest,
    session: SessionRecord = Depends(get_current_session),
    freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> AuthStateResponse:
    profile = _ensure_profile(db, freelancer)
    now_iso = _iso(_now_dt())

    clean_name = payload.full_name.strip()
    freelancer.full_name = clean_name
    freelancer.updated_at = now_iso

    profile.full_name = clean_name
    try:
        profile.photo_url = validate_data_url_image(payload.photo_url)
    except ValueError as exc:
        raise BriefReadyError(str(exc), status_code=422, code="invalid_photo_upload") from exc
    profile.professional_title = payload.professional_title.strip()
    profile.bio = payload.bio.strip()
    profile.skills_json = [s.strip() for s in payload.skills if s.strip()][:20]
    profile.studio_name = payload.studio_name.strip()
    profile.portfolio_url = payload.portfolio_url.strip() if payload.portfolio_url else None
    profile.contact_info = payload.contact_info.strip() if payload.contact_info else None
    profile.preferred_analysis_mode = payload.preferred_analysis_mode
    profile.strict_evidence_check = payload.strict_evidence_check
    if payload.hourly_rate is not None:
        profile.hourly_rate = float(payload.hourly_rate)
    if payload.currency_code is not None:
        profile.currency_code = payload.currency_code.strip().upper()
    profile.updated_at = now_iso

    db.commit()
    db.refresh(freelancer)
    db.refresh(profile)

    return AuthStateResponse(
        authenticated=True,
        freelancer=_freelancer_to_schema(freelancer),
        profile=_profile_to_schema(profile),
        csrf_token=session.csrf_token,
        session_expires_at=session.expires_at,
    )


@router.post("/profile/onboarding", response_model=AuthStateResponse)
def update_onboarding_status(
    payload: UpdateOnboardingStatusRequest,
    session: SessionRecord = Depends(get_current_session),
    freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> AuthStateResponse:
    profile = _ensure_profile(db, freelancer)
    now_iso = _iso(_now_dt())
    profile.onboarding_completed = bool(payload.completed)
    profile.onboarding_completed_at = now_iso if payload.completed else None
    profile.updated_at = now_iso

    db.commit()
    db.refresh(freelancer)
    db.refresh(profile)

    return AuthStateResponse(
        authenticated=True,
        freelancer=_freelancer_to_schema(freelancer),
        profile=_profile_to_schema(profile),
        csrf_token=session.csrf_token,
        session_expires_at=session.expires_at,
    )


@router.post("/profile/change-password")
def change_password(
    payload: ChangePasswordRequest,
    session: SessionRecord = Depends(get_current_session),
    freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> dict[str, bool | str]:
    # Bound current-password guessing from a stolen/unattended session (per account, like login per IP).
    auth_limiter.check(f"chpw:{freelancer.id}")
    if not verify_password(payload.current_password, freelancer.password_hash):
        raise AuthenticationError("Current password is incorrect.", code="current_password_incorrect")
    if payload.new_password != payload.confirm_password:
        raise BriefReadyError("New passwords do not match.", status_code=422, code="password_mismatch")

    now_iso = _iso(_now_dt())
    freelancer.password_hash = hash_password(payload.new_password)
    freelancer.updated_at = now_iso

    other_sessions = db.scalars(
        select(SessionRecord).where(
            SessionRecord.freelancer_id == freelancer.id,
            SessionRecord.id != session.id,
            SessionRecord.revoked_at.is_(None),
        )
    ).all()
    for ses in other_sessions:
        ses.revoked_at = now_iso

    db.commit()
    return {
        "changed": True,
        "message": "Password changed. Other active sessions were signed out.",
    }


@router.get("/auth/sessions", response_model=list[SessionSummarySchema])
def list_sessions(
    session: SessionRecord = Depends(get_current_session),
    freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> list[SessionSummarySchema]:
    now = _now_dt()
    rows = db.scalars(
        select(SessionRecord)
        .where(
            SessionRecord.freelancer_id == freelancer.id,
            SessionRecord.revoked_at.is_(None),
        )
        .order_by(SessionRecord.last_active_at.desc())
    ).all()

    active_rows = [r for r in rows if _parse_iso(r.expires_at) > now]
    return [
        SessionSummarySchema(
            id=r.id,
            created_at=r.created_at,
            last_active_at=r.last_active_at,
            expires_at=r.expires_at,
            remember_me=r.remember_me,
            user_agent=r.user_agent,
            ip_address=r.ip_address,
            is_current=r.id == session.id,
        )
        for r in active_rows
    ]


@router.post("/auth/sessions/revoke-others")
def revoke_other_sessions(
    session: SessionRecord = Depends(get_current_session),
    freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> dict[str, int]:
    now_iso = _iso(_now_dt())
    others = db.scalars(
        select(SessionRecord).where(
            SessionRecord.freelancer_id == freelancer.id,
            SessionRecord.id != session.id,
            SessionRecord.revoked_at.is_(None),
        )
    ).all()
    for ses in others:
        ses.revoked_at = now_iso
    db.commit()
    return {"revokedCount": len(others)}
