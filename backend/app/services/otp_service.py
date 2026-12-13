"""
Email one-time-password challenges shared by password reset and client-portal email verification.

Security properties
- Codes: 6 digits from `secrets` (CSPRNG).
- Storage: HMAC-SHA256(pepper, salt:code) only; the plaintext code is never persisted or logged.
- Expiry: 10 minutes. Resend cooldown: 60 seconds. Max 5 verification attempts per code.
- Single use: a successful verification consumes the code; issuing a new code invalidates older ones.
"""

import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import Settings, get_settings
from ..exceptions import BriefReadyError
from ..models import EmailOtpChallengeRecord
from ..security import generate_otp_code, generate_otp_salt, hash_otp, verify_otp_hash

OTP_EXPIRY_MINUTES = 10
OTP_RESEND_COOLDOWN_SECONDS = 60
OTP_MAX_ATTEMPTS = 5

PURPOSE_PASSWORD_RESET = "password_reset"
PURPOSE_CLIENT_PORTAL = "client_portal"


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _iso(dt: datetime) -> str:
    return dt.isoformat().replace("+00:00", "Z")


def _parse(ts: str) -> datetime:
    return datetime.fromisoformat(ts.replace("Z", "+00:00"))


class OtpError(BriefReadyError):
    """OTP verification failure with a stable machine-readable code."""

    def __init__(self, message: str, code: str, status_code: int = 400):
        super().__init__(message=message, status_code=status_code, code=code)


@dataclass
class IssuedOtp:
    challenge: EmailOtpChallengeRecord
    # Plaintext code: only for immediate delivery by the caller. Never persist, log or return it in production.
    code: Optional[str]
    # True when a code was issued less than the cooldown ago, so no new code was generated.
    throttled: bool
    resend_available_in: int


class OtpService:
    def __init__(self, settings: Optional[Settings] = None):
        self.settings = settings or get_settings()

    def _active_challenges(self, db: Session, purpose: str, subject_key: str) -> list[EmailOtpChallengeRecord]:
        return list(
            db.scalars(
                select(EmailOtpChallengeRecord)
                .where(
                    EmailOtpChallengeRecord.purpose == purpose,
                    EmailOtpChallengeRecord.subject_key == subject_key,
                    EmailOtpChallengeRecord.consumed_at.is_(None),
                    EmailOtpChallengeRecord.invalidated_at.is_(None),
                )
                .order_by(EmailOtpChallengeRecord.created_at.desc())
            ).all()
        )

    def latest_challenge(self, db: Session, purpose: str, subject_key: str) -> Optional[EmailOtpChallengeRecord]:
        return db.scalars(
            select(EmailOtpChallengeRecord)
            .where(
                EmailOtpChallengeRecord.purpose == purpose,
                EmailOtpChallengeRecord.subject_key == subject_key,
            )
            .order_by(EmailOtpChallengeRecord.created_at.desc())
        ).first()

    def cooldown_remaining(self, db: Session, purpose: str, subject_key: str) -> int:
        """Seconds before a new code may be issued. Only an active (unused, valid) code blocks a resend."""
        active = self._active_challenges(db, purpose, subject_key)
        latest = active[0] if active else None
        if latest is None:
            return 0
        elapsed = (_now() - _parse(latest.created_at)).total_seconds()
        return max(0, int(OTP_RESEND_COOLDOWN_SECONDS - elapsed + 0.999))

    def invalidate_all(self, db: Session, purpose: str, subject_key: str) -> None:
        """Invalidate every active code for a subject (e.g. when an invitation link is regenerated)."""
        now_iso = _iso(_now())
        for ch in self._active_challenges(db, purpose, subject_key):
            ch.invalidated_at = now_iso

    def issue(
        self,
        db: Session,
        *,
        purpose: str,
        subject_key: str,
        ip_address: Optional[str] = None,
    ) -> IssuedOtp:
        """
        Create a new challenge (invalidating older active ones) unless the cooldown is active.
        The caller must commit after delivering the email and call `mark_delivered` / `invalidate`.
        """
        remaining = self.cooldown_remaining(db, purpose, subject_key)
        if remaining > 0:
            latest = self._active_challenges(db, purpose, subject_key)[0]
            return IssuedOtp(challenge=latest, code=None, throttled=True, resend_available_in=remaining)

        now = _now()
        for prev in self._active_challenges(db, purpose, subject_key):
            prev.invalidated_at = _iso(now)

        code = generate_otp_code(6)
        salt = generate_otp_salt()
        challenge = EmailOtpChallengeRecord(
            id=f"otp-{uuid.uuid4().hex[:12]}",
            purpose=purpose,
            subject_key=subject_key,
            otp_hash=hash_otp(code, salt, self.settings.otp_pepper),
            salt=salt,
            attempts=0,
            max_attempts=OTP_MAX_ATTEMPTS,
            created_at=_iso(now),
            expires_at=_iso(now + timedelta(minutes=OTP_EXPIRY_MINUTES)),
            consumed_at=None,
            invalidated_at=None,
            delivered=False,
            ip_address=(ip_address or "")[:64] or None,
        )
        db.add(challenge)
        db.flush()
        return IssuedOtp(
            challenge=challenge,
            code=code,
            throttled=False,
            resend_available_in=OTP_RESEND_COOLDOWN_SECONDS,
        )

    @staticmethod
    def mark_delivered(challenge: EmailOtpChallengeRecord) -> None:
        challenge.delivered = True

    @staticmethod
    def invalidate(challenge: EmailOtpChallengeRecord) -> None:
        if challenge.invalidated_at is None:
            challenge.invalidated_at = _iso(_now())

    def verify(
        self,
        db: Session,
        *,
        purpose: str,
        subject_key: str,
        code: str,
    ) -> EmailOtpChallengeRecord:
        """
        Verify and consume the newest active code. Failed attempts are committed before raising so
        attempt counting cannot be bypassed by an exception rollback.
        """
        normalized = "".join((code or "").split())
        challenges = self._active_challenges(db, purpose, subject_key)
        challenge = challenges[0] if challenges else None
        if challenge is None:
            latest = self.latest_challenge(db, purpose, subject_key)
            if latest is not None and latest.attempts >= latest.max_attempts:
                raise OtpError(
                    "Too many incorrect attempts. Please request a new verification code.",
                    code="otp_attempts_exceeded",
                    status_code=429,
                )
            raise OtpError(
                "This verification code is invalid or has expired. Please request a new code.",
                code="otp_expired",
                status_code=400,
            )

        now = _now()
        if _parse(challenge.expires_at) <= now:
            challenge.invalidated_at = _iso(now)
            db.commit()
            raise OtpError(
                "This verification code has expired. Please request a new code.",
                code="otp_expired",
                status_code=400,
            )

        if not normalized.isdigit() or len(normalized) != 6 or not verify_otp_hash(
            normalized, challenge.salt, self.settings.otp_pepper, challenge.otp_hash
        ):
            challenge.attempts = int(challenge.attempts or 0) + 1
            if challenge.attempts >= challenge.max_attempts:
                challenge.invalidated_at = _iso(now)
                db.commit()
                raise OtpError(
                    "Too many incorrect attempts. Please request a new verification code.",
                    code="otp_attempts_exceeded",
                    status_code=429,
                )
            db.commit()
            remaining = challenge.max_attempts - challenge.attempts
            raise OtpError(
                f"The verification code is incorrect. {remaining} attempt(s) remaining.",
                code="otp_invalid",
                status_code=400,
            )

        challenge.consumed_at = _iso(now)
        db.flush()
        return challenge
