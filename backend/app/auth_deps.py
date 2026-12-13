import hmac
from datetime import datetime, timezone
from fastapi import Depends, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import get_settings
from .database import get_db
from .exceptions import AuthenticationError, AuthorizationError, BriefNotFoundError
from .models import BriefRecord, FreelancerRecord, SessionRecord
from .security import hash_secret


def _now_dt() -> datetime:
    return datetime.now(timezone.utc)


def _iso(dt: datetime) -> str:
    return dt.isoformat().replace("+00:00", "Z")


def _parse_iso(ts: str) -> datetime:
    return datetime.fromisoformat(ts.replace("Z", "+00:00"))


def get_current_session(
    request: Request,
    db: Session = Depends(get_db),
) -> SessionRecord:
    settings = get_settings()
    raw_token = request.cookies.get(settings.session_cookie_name)
    if not raw_token:
        raise AuthenticationError("Authentication required. Please sign in.")

    token_hash = hash_secret(raw_token)
    session = db.scalars(
        select(SessionRecord).where(SessionRecord.token_hash == token_hash)
    ).first()
    if session is None or session.revoked_at is not None:
        raise AuthenticationError("Your session is invalid or has been signed out.")

    now = _now_dt()
    if _parse_iso(session.expires_at) <= now:
        session.revoked_at = _iso(now)
        db.commit()
        raise AuthenticationError("Your session has expired. Please sign in again.", code="session_expired")

    # CSRF protection for state-changing requests authenticated by HTTP-only cookie
    if request.method.upper() in {"POST", "PUT", "PATCH", "DELETE"}:
        csrf_header = (request.headers.get("x-csrf-token") or "").strip()
        if not csrf_header or not hmac.compare_digest(csrf_header, session.csrf_token):
            raise AuthorizationError("Invalid or missing CSRF verification token.", code="csrf_invalid")

    freelancer = db.get(FreelancerRecord, session.freelancer_id)
    if freelancer is None or not freelancer.is_active:
        raise AuthenticationError("Freelancer account is inactive or unavailable.", code="account_inactive")

    return session


def get_current_freelancer(
    session: SessionRecord = Depends(get_current_session),
    db: Session = Depends(get_db),
) -> FreelancerRecord:
    freelancer = db.get(FreelancerRecord, session.freelancer_id)
    if freelancer is None or not freelancer.is_active:
        raise AuthenticationError("Freelancer account is inactive or unavailable.", code="account_inactive")
    return freelancer


def get_owned_brief_or_404(
    db: Session,
    brief_id: str,
    freelancer_id: str,
) -> BriefRecord:
    record = db.get(BriefRecord, brief_id)
    if record is None:
        raise BriefNotFoundError(brief_id)
    if record.freelancer_id != freelancer_id:
        raise AuthorizationError("You do not have access to this project brief.")
    return record
