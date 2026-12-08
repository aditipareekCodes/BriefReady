import uuid
from datetime import datetime, timezone
from typing import Optional
from sqlalchemy.orm import Session

from ..models import SecurityAuditLogRecord


def _uid(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def log_security_event(
    db: Session,
    *,
    event_type: str,
    actor_type: str,
    detail: str,
    freelancer_id: Optional[str] = None,
    resource_type: Optional[str] = None,
    resource_id: Optional[str] = None,
    ip_address: Optional[str] = None,
    commit: bool = False,
) -> SecurityAuditLogRecord:
    """
    Record security-sensitive operations (auth, cross-account denials, OAuth, memory approvals, meetings).
    Never pass raw passwords, OAuth tokens, access codes, or API keys in `detail`.
    """
    entry = SecurityAuditLogRecord(
        id=_uid("sec"),
        freelancer_id=freelancer_id,
        actor_type=actor_type,
        event_type=event_type,
        resource_type=resource_type,
        resource_id=resource_id,
        detail=detail[:1000],
        ip_address=ip_address,
        created_at=_now_iso(),
    )
    db.add(entry)
    if commit:
        db.commit()
    return entry
