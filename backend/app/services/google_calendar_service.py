import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional
from urllib.parse import urlencode

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import Settings, get_settings
from ..exceptions import AuthorizationError, BriefReadyError, EntityNotFoundError
from ..models import (
    BriefRecord,
    GoogleOAuthConnectionRecord,
    GoogleOAuthStateRecord,
    MeetingRecord,
)
from ..schemas import (
    ConferenceStatus,
    CreateMeetingRequest,
    GoogleIntegrationStatusSchema,
    RescheduleMeetingRequest,
)
from ..security import decrypt_secret, encrypt_secret, generate_secure_token
from .audit_service import log_security_event


GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token"
GOOGLE_USERINFO_ENDPOINT = "https://www.googleapis.com/oauth2/v2/userinfo"
GOOGLE_REVOKE_ENDPOINT = "https://oauth2.googleapis.com/revoke"
GOOGLE_CALENDAR_EVENTS_URL = "https://www.googleapis.com/calendar/v3/calendars/primary/events"
GOOGLE_SCOPES = "https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/userinfo.email"
# Opt-in (incremental consent): read-only Google Meet REST API access to the user's conference records, participants
# and transcripts. Only requested when the user chooses to import Meet transcripts, never for plain calendar use.
GOOGLE_MEET_READ_SCOPE = "https://www.googleapis.com/auth/meetings.space.readonly"
GOOGLE_MEET_TRANSCRIPT_SCOPES = f"{GOOGLE_SCOPES} {GOOGLE_MEET_READ_SCOPE}"
AUTH_FEATURE_CALENDAR = "calendar"
AUTH_FEATURE_MEET_TRANSCRIPTS = "meet_transcripts"
AUTH_FEATURES = {AUTH_FEATURE_CALENDAR, AUTH_FEATURE_MEET_TRANSCRIPTS}


def _uid(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


def _now_dt() -> datetime:
    return datetime.now(timezone.utc)


def _iso(dt: datetime) -> str:
    return dt.isoformat().replace("+00:00", "Z")


def _parse_iso(ts: str) -> datetime:
    cleaned = ts.strip().replace("Z", "+00:00")
    dt = datetime.fromisoformat(cleaned)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt


def _extract_meet_details(event_json: dict) -> tuple[Optional[str], ConferenceStatus]:
    """
    Extract real Google Meet URL and conference creation status from Google Calendar event payload.
    Never constructs fake Meet URLs.
    """
    conf = event_json.get("conferenceData") or {}
    create_req = conf.get("createRequest") or {}
    raw_status = ((create_req.get("status") or {}).get("statusCode") or "").lower()

    meet_url: Optional[str] = None
    for ep in conf.get("entryPoints") or []:
        if isinstance(ep, dict) and ep.get("entryPointType") == "video" and ep.get("uri"):
            meet_url = str(ep["uri"])
            break
    if not meet_url and event_json.get("hangoutLink"):
        meet_url = str(event_json["hangoutLink"])

    if raw_status == "success" or (meet_url and not raw_status):
        return meet_url, "success"
    if raw_status == "pending":
        return meet_url, "pending"
    if raw_status == "failure":
        return None, "failure"
    return meet_url, "unknown" if not meet_url else "success"


def _has_calendar_scope(scopes_str: Optional[str]) -> bool:
    if not scopes_str:
        return False
    tokens = set(scopes_str.split())
    return bool(
        tokens.intersection(
            {
                "https://www.googleapis.com/auth/calendar.events",
                "https://www.googleapis.com/auth/calendar",
            }
        )
    )


def has_meet_transcript_scope(scopes_str: Optional[str]) -> bool:
    """True when the stored grant includes read access to Google Meet conference records / transcripts."""
    if not scopes_str:
        return False
    tokens = set(scopes_str.split())
    return bool(
        tokens.intersection(
            {
                GOOGLE_MEET_READ_SCOPE,
                "https://www.googleapis.com/auth/meetings.space.created",
            }
        )
    )


def _extract_google_api_error(resp: httpx.Response) -> tuple[str, str]:
    """Return (reason, message) from a Google API JSON error response safely."""
    try:
        payload = resp.json()
    except Exception:
        return "", (resp.text or "")[:240]

    err = payload.get("error") if isinstance(payload, dict) else None
    if isinstance(err, dict):
        msg = str(err.get("message") or "")
        reasons: list[str] = []
        for item in err.get("errors") or []:
            if isinstance(item, dict) and item.get("reason"):
                reasons.append(str(item["reason"]))
        return (reasons[0] if reasons else ""), msg
    return "", (resp.text or "")[:240]


def _raise_google_api_error(
    resp: httpx.Response,
    *,
    fallback_message: str,
    code: str,
    db: Optional[Session] = None,
    freelancer_id: Optional[str] = None,
) -> None:
    reason, g_msg = _extract_google_api_error(resp)
    lowered = f"{reason} {g_msg}".lower()

    if reason == "accessnotconfigured" or "has not been used in project" in lowered or "is disabled" in lowered:
        raise BriefReadyError(
            "Google Calendar API is disabled in your Google Cloud project. "
            "Open Google Cloud Console -> APIs & Services -> Library, enable 'Google Calendar API', wait 1-2 minutes, and try again.",
            status_code=502,
            code=code,
        )

    if (
        resp.status_code == 403
        and (
            reason in {"insufficientPermissions", "forbidden", "insufficientScope"}
            or "insufficient permission" in lowered
            or "insufficient authentication scopes" in lowered
            or "scope" in lowered
        )
    ):
        if db is not None and freelancer_id:
            conn = db.scalars(
                select(GoogleOAuthConnectionRecord).where(
                    GoogleOAuthConnectionRecord.freelancer_id == freelancer_id
                )
            ).first()
            if conn is not None:
                conn.status = "error"
                conn.updated_at = _iso(_now_dt())
                db.commit()
        raise BriefReadyError(
            "Your Google account connection does not have Calendar Events permission. "
            "Click 'Connect Google Calendar' and make sure to check the Calendar permission checkbox on Google's consent screen.",
            status_code=403,
            code="google_calendar_scope_missing",
        )

    detail = f": {g_msg}" if g_msg else ""
    raise BriefReadyError(
        f"{fallback_message} (HTTP {resp.status_code}{detail}).",
        status_code=502,
        code=code,
    )


class GoogleCalendarService:
    """
    Official Google OAuth 2.0 + Google Calendar API v3 + Google Meet conference client.
    - Encrypts access & refresh tokens at rest using Fernet.
    - Enforces server-validated single-use OAuth state against CSRF.
    - Uses conferenceDataVersion=1 and conferenceData.createRequest with unique requestId.
    - Never fakes OAuth success or fabricates Meet links.
    """

    def __init__(self, settings: Optional[Settings] = None):
        self.settings = settings or get_settings()

    def get_status(self, db: Session, freelancer_id: str) -> GoogleIntegrationStatusSchema:
        if not self.settings.is_google_oauth_configured:
            return GoogleIntegrationStatusSchema(
                configured=False,
                connected=False,
                google_email=None,
                status="unconfigured",
                redirect_uri=self.settings.google_redirect_uri,
                message=(
                    "Google Cloud OAuth credentials are not configured yet. "
                    "Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in backend/.env to connect Google Calendar & Meet."
                ),
            )

        conn = db.scalars(
            select(GoogleOAuthConnectionRecord).where(
                GoogleOAuthConnectionRecord.freelancer_id == freelancer_id
            )
        ).first()
        if conn is None or conn.status == "disconnected":
            return GoogleIntegrationStatusSchema(
                configured=True,
                connected=False,
                google_email=None,
                status="disconnected",
                redirect_uri=self.settings.google_redirect_uri,
                message="Google Calendar is ready to connect.",
            )

        if conn.status != "connected" or not _has_calendar_scope(conn.scopes):
            return GoogleIntegrationStatusSchema(
                configured=True,
                connected=False,
                google_email=conn.google_email,
                status="error",
                redirect_uri=self.settings.google_redirect_uri,
                message=(
                    f"Google account ({conn.google_email or 'authorized'}) is missing Calendar Events permission. "
                    "Please reconnect Google Calendar and check the Calendar Events permission box on Google's consent screen."
                ),
            )

        return GoogleIntegrationStatusSchema(
            configured=True,
            connected=True,
            google_email=conn.google_email,
            status="connected",
            redirect_uri=self.settings.google_redirect_uri,
            message=f"Connected to Google Calendar & Meet as {conn.google_email or 'authorized account'}.",
            meet_transcripts_granted=has_meet_transcript_scope(conn.scopes),
        )

    def create_auth_url(
        self,
        db: Session,
        *,
        freelancer_id: str,
        redirect_after: Optional[str] = None,
        feature: str = AUTH_FEATURE_CALENDAR,
    ) -> tuple[str, str]:
        if feature not in AUTH_FEATURES:
            raise BriefReadyError("Unknown Google authorization feature.", status_code=422, code="google_auth_feature_invalid")
        if not self.settings.is_google_oauth_configured:
            raise BriefReadyError(
                "Google Calendar integration requires GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in backend/.env.",
                status_code=503,
                code="google_oauth_not_configured",
            )

        now = _now_dt()
        state_token = generate_secure_token()
        state_rec = GoogleOAuthStateRecord(
            id=_uid("gst"),
            freelancer_id=freelancer_id,
            state_token=state_token,
            redirect_after=redirect_after or "/app/meetings",
            created_at=_iso(now),
            expires_at=_iso(now + timedelta(minutes=10)),
            used_at=None,
        )
        db.add(state_rec)
        db.commit()

        params = {
            "client_id": self.settings.google_client_id.strip(),
            "redirect_uri": self.settings.google_redirect_uri.strip(),
            "response_type": "code",
            # Calendar users are only asked for calendar scopes. The Meet transcript scope is requested on top of
            # them (incremental consent, include_granted_scopes) only when the user opts into transcript import.
            "scope": GOOGLE_MEET_TRANSCRIPT_SCOPES if feature == AUTH_FEATURE_MEET_TRANSCRIPTS else GOOGLE_SCOPES,
            "access_type": "offline",
            "prompt": "consent select_account",
            "include_granted_scopes": "true",
            "state": state_token,
        }
        if feature == AUTH_FEATURE_MEET_TRANSCRIPTS:
            existing = db.scalars(
                select(GoogleOAuthConnectionRecord).where(GoogleOAuthConnectionRecord.freelancer_id == freelancer_id)
            ).first()
            if existing is not None and existing.google_email:
                params["login_hint"] = existing.google_email
        return f"{GOOGLE_AUTH_ENDPOINT}?{urlencode(params)}", state_token

    def complete_oauth_callback(
        self,
        db: Session,
        *,
        code: str,
        state: str,
        ip_address: Optional[str] = None,
    ) -> tuple[GoogleOAuthConnectionRecord, str]:
        if not self.settings.is_google_oauth_configured:
            raise BriefReadyError(
                "Google OAuth is not configured on the server.",
                status_code=503,
                code="google_oauth_not_configured",
            )

        state_rec = db.scalars(
            select(GoogleOAuthStateRecord).where(GoogleOAuthStateRecord.state_token == state)
        ).first()
        if state_rec is None or state_rec.used_at is not None:
            raise AuthorizationError("Invalid or already used Google OAuth state token.")

        now = _now_dt()
        if _parse_iso(state_rec.expires_at) <= now:
            raise AuthorizationError("Google OAuth sign-in state expired. Please retry connecting Google Calendar.")

        state_rec.used_at = _iso(now)
        db.flush()

        with httpx.Client(timeout=15.0) as client:
            token_resp = client.post(
                GOOGLE_TOKEN_ENDPOINT,
                data={
                    "code": code,
                    "client_id": self.settings.google_client_id.strip(),
                    "client_secret": self.settings.google_client_secret.strip(),
                    "redirect_uri": self.settings.google_redirect_uri.strip(),
                    "grant_type": "authorization_code",
                },
            )
            if token_resp.status_code >= 400:
                raise BriefReadyError(
                    "Google refused the OAuth authorization code. Please try connecting again.",
                    status_code=502,
                    code="google_token_exchange_failed",
                )
            token_data = token_resp.json()
            access_token = token_data.get("access_token")
            if not access_token:
                raise BriefReadyError(
                    "Google token response did not include an access token.",
                    status_code=502,
                    code="google_missing_access_token",
                )

            refresh_token = token_data.get("refresh_token")
            expires_in = int(token_data.get("expires_in", 3600))
            expires_at = _iso(now + timedelta(seconds=max(60, expires_in - 60)))
            granted_scopes = str(token_data.get("scope") or "")

            if granted_scopes and not _has_calendar_scope(granted_scopes):
                db.commit()
                raise BriefReadyError(
                    "Google Calendar Events permission checkbox was not selected on the consent screen. "
                    "Please click Connect Google Calendar again and check the Calendar Events permission box.",
                    status_code=403,
                    code="google_calendar_scope_missing",
                )

            google_email: Optional[str] = None
            info_resp = client.get(
                GOOGLE_USERINFO_ENDPOINT,
                headers={"Authorization": f"Bearer {access_token}"},
            )
            if info_resp.status_code == 200:
                google_email = info_resp.json().get("email")

        existing = db.scalars(
            select(GoogleOAuthConnectionRecord).where(
                GoogleOAuthConnectionRecord.freelancer_id == state_rec.freelancer_id
            )
        ).first()

        now_iso = _iso(now)
        enc_access = encrypt_secret(access_token)
        enc_refresh = encrypt_secret(refresh_token) if refresh_token else (existing.encrypted_refresh_token if existing else None)

        if existing is None:
            conn = GoogleOAuthConnectionRecord(
                id=_uid("goc"),
                freelancer_id=state_rec.freelancer_id,
                google_email=google_email,
                encrypted_access_token=enc_access,
                encrypted_refresh_token=enc_refresh,
                token_expires_at=expires_at,
                scopes=granted_scopes or GOOGLE_SCOPES,
                status="connected",
                created_at=now_iso,
                updated_at=now_iso,
            )
            db.add(conn)
        else:
            conn = existing
            conn.google_email = google_email or conn.google_email
            conn.encrypted_access_token = enc_access
            if enc_refresh:
                conn.encrypted_refresh_token = enc_refresh
            conn.token_expires_at = expires_at
            conn.scopes = granted_scopes or GOOGLE_SCOPES
            conn.status = "connected"
            conn.updated_at = now_iso

        log_security_event(
            db,
            event_type="google_oauth_connected",
            actor_type="freelancer",
            freelancer_id=state_rec.freelancer_id,
            resource_type="google_oauth",
            resource_id=conn.id,
            detail=f"Connected Google Calendar OAuth account ({conn.google_email or 'email unavailable'}).",
            ip_address=ip_address,
        )
        db.commit()
        db.refresh(conn)
        return conn, (state_rec.redirect_after or "/app/meetings")

    def disconnect(
        self,
        db: Session,
        *,
        freelancer_id: str,
        ip_address: Optional[str] = None,
    ) -> None:
        conn = db.scalars(
            select(GoogleOAuthConnectionRecord).where(
                GoogleOAuthConnectionRecord.freelancer_id == freelancer_id
            )
        ).first()
        if conn is None:
            return

        # Best-effort revoke with Google before deleting locally
        try:
            token_to_revoke = decrypt_secret(conn.encrypted_refresh_token or conn.encrypted_access_token)
            if token_to_revoke:
                with httpx.Client(timeout=8.0) as client:
                    client.post(GOOGLE_REVOKE_ENDPOINT, params={"token": token_to_revoke})
        except Exception:
            pass

        log_security_event(
            db,
            event_type="google_oauth_disconnected",
            actor_type="freelancer",
            freelancer_id=freelancer_id,
            resource_type="google_oauth",
            resource_id=conn.id,
            detail="Disconnected Google Calendar & Meet integration.",
            ip_address=ip_address,
        )
        db.delete(conn)
        db.commit()

    def _get_valid_access_token(self, db: Session, freelancer_id: str) -> str:
        if not self.settings.is_google_oauth_configured:
            raise BriefReadyError(
                "Google Calendar integration requires GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in backend/.env.",
                status_code=503,
                code="google_oauth_not_configured",
            )

        conn = db.scalars(
            select(GoogleOAuthConnectionRecord).where(
                GoogleOAuthConnectionRecord.freelancer_id == freelancer_id
            )
        ).first()
        if conn is None or conn.status != "connected":
            raise BriefReadyError(
                "Connect your Google Calendar account before scheduling meetings.",
                status_code=400,
                code="google_not_connected",
            )
        if not _has_calendar_scope(conn.scopes):
            conn.status = "error"
            conn.updated_at = _iso(_now_dt())
            db.commit()
            raise BriefReadyError(
                "Your Google OAuth connection is missing Calendar Events permission. "
                "Please reconnect Google Calendar and check the Calendar Events checkbox on Google's consent screen.",
                status_code=403,
                code="google_calendar_scope_missing",
            )

        return self._access_token_for(db, conn)

    def _access_token_for(
        self,
        db: Session,
        conn: GoogleOAuthConnectionRecord,
        *,
        force_refresh: bool = False,
        reauth_status: int = 401,
    ) -> str:
        """Return a usable access token for ``conn``, refreshing it when expired (or when forced after a 401)."""
        now = _now_dt()
        needs_refresh = force_refresh
        if conn.token_expires_at and not needs_refresh:
            try:
                needs_refresh = _parse_iso(conn.token_expires_at) <= now
            except ValueError:
                needs_refresh = True

        if not needs_refresh:
            return decrypt_secret(conn.encrypted_access_token)

        if not conn.encrypted_refresh_token:
            conn.status = "error"
            db.commit()
            raise BriefReadyError(
                "Google session expired and no refresh token is available. Please reconnect Google Calendar.",
                status_code=reauth_status,
                code="google_reauth_required",
            )

        refresh_tok = decrypt_secret(conn.encrypted_refresh_token)
        with httpx.Client(timeout=15.0) as client:
            resp = client.post(
                GOOGLE_TOKEN_ENDPOINT,
                data={
                    "client_id": self.settings.google_client_id.strip(),
                    "client_secret": self.settings.google_client_secret.strip(),
                    "refresh_token": refresh_tok,
                    "grant_type": "refresh_token",
                },
            )
        if resp.status_code >= 400:
            conn.status = "error"
            db.commit()
            raise BriefReadyError(
                "Unable to refresh Google OAuth access token. Please reconnect Google Calendar.",
                status_code=reauth_status,
                code="google_refresh_failed",
            )

        data = resp.json()
        new_access = data.get("access_token")
        if not new_access:
            raise BriefReadyError(
                "Google refresh response did not return an access token.",
                status_code=502,
                code="google_refresh_failed",
            )

        expires_in = int(data.get("expires_in", 3600))
        conn.encrypted_access_token = encrypt_secret(new_access)
        conn.token_expires_at = _iso(now + timedelta(seconds=max(60, expires_in - 60)))
        conn.status = "connected"
        conn.updated_at = _iso(now)
        db.commit()
        return new_access

    def get_meet_access_token(self, db: Session, freelancer_id: str, *, force_refresh: bool = False) -> str:
        """
        Access token for read-only Google Meet REST API calls. Requires the opt-in Meet transcript scope.
        Re-authentication problems answer 409 (not 401) so the BriefReady session itself is never ended.
        """
        if not self.settings.is_google_oauth_configured:
            raise BriefReadyError(
                "Google integration requires GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in backend/.env.",
                status_code=503,
                code="google_oauth_not_configured",
            )
        conn = db.scalars(
            select(GoogleOAuthConnectionRecord).where(GoogleOAuthConnectionRecord.freelancer_id == freelancer_id)
        ).first()
        if conn is None or conn.status != "connected":
            raise BriefReadyError(
                "Connect your Google account before importing Google Meet transcripts.",
                status_code=400,
                code="google_not_connected",
            )
        if not has_meet_transcript_scope(conn.scopes):
            raise BriefReadyError(
                "Google Meet transcript access has not been granted yet. Choose 'Allow transcript access' and "
                "approve the Google Meet permission on Google's consent screen.",
                status_code=403,
                code="google_meet_scope_missing",
            )
        return self._access_token_for(db, conn, force_refresh=force_refresh, reauth_status=409)

    def _build_event_description(
        self,
        *,
        brief: BriefRecord,
        agenda: str,
        linked_question_ids: list[str],
        linked_scenario_ids: list[str],
    ) -> str:
        lines = [f"Project: {brief.name} ({brief.client_name})"]
        if agenda.strip():
            lines.extend(["", "Agenda:", agenda.strip()])
        if linked_question_ids:
            q_map = {q.id: q.question for q in brief.questions}
            matched_qs = [q_map[qid] for qid in linked_question_ids if qid in q_map]
            if matched_qs:
                lines.extend(["", "Open Questions to Discuss:"] + [f"- {q}" for q in matched_qs])
        if linked_scenario_ids:
            sc_map = {s.id: s.title for s in brief.scenarios}
            matched_sc = [sc_map[sid] for sid in linked_scenario_ids if sid in sc_map]
            if matched_sc:
                lines.extend(
                    ["", "Scope Change Discussions (Requires explicit workspace approval after meeting):"]
                    + [f"- {s}" for s in matched_sc]
                )
        return "\n".join(lines)[:4000]

    def create_meeting(
        self,
        db: Session,
        *,
        brief: BriefRecord,
        freelancer_id: str,
        payload: CreateMeetingRequest,
        ip_address: Optional[str] = None,
    ) -> MeetingRecord:
        access_token = self._get_valid_access_token(db, freelancer_id)
        start_dt = _parse_iso(payload.start_time)
        end_dt = start_dt + timedelta(minutes=payload.duration_minutes)
        request_id = f"br-{uuid.uuid4().hex}"

        description = self._build_event_description(
            brief=brief,
            agenda=payload.agenda,
            linked_question_ids=payload.linked_question_ids,
            linked_scenario_ids=payload.linked_scenario_ids,
        )

        event_body = {
            "summary": payload.title.strip(),
            "description": description,
            "start": {
                "dateTime": start_dt.isoformat(),
                "timeZone": payload.timezone.strip(),
            },
            "end": {
                "dateTime": end_dt.isoformat(),
                "timeZone": payload.timezone.strip(),
            },
            "attendees": [
                {"email": a.email.strip(), **({"displayName": a.name.strip()} if a.name else {})}
                for a in payload.attendees
            ],
            "conferenceData": {
                "createRequest": {
                    "requestId": request_id,
                    "conferenceSolutionKey": {"type": "hangoutsMeet"},
                }
            },
        }

        with httpx.Client(timeout=20.0) as client:
            resp = client.post(
                GOOGLE_CALENDAR_EVENTS_URL,
                params={"conferenceDataVersion": "1", "sendUpdates": "all"},
                headers={"Authorization": f"Bearer {access_token}"},
                json=event_body,
            )
            if resp.status_code >= 400:
                _raise_google_api_error(
                    resp,
                    fallback_message="Google Calendar API rejected event creation",
                    code="google_calendar_create_failed",
                    db=db,
                    freelancer_id=freelancer_id,
                )
            ev = resp.json()
            google_event_id = ev.get("id")
            meet_url, conf_status = _extract_meet_details(ev)

            # Handle asynchronous Google Meet conference provisioning cleanly
            attempts = 0
            while conf_status == "pending" and not meet_url and google_event_id and attempts < 2:
                attempts += 1
                time.sleep(0.5)
                poll = client.get(
                    f"{GOOGLE_CALENDAR_EVENTS_URL}/{google_event_id}",
                    params={"conferenceDataVersion": "1"},
                    headers={"Authorization": f"Bearer {access_token}"},
                )
                if poll.status_code == 200:
                    ev = poll.json()
                    meet_url, conf_status = _extract_meet_details(ev)

        now_iso = _iso(_now_dt())
        rec = MeetingRecord(
            id=_uid("mtg"),
            brief_id=brief.id,
            freelancer_id=freelancer_id,
            client_id=brief.client_id,
            title=payload.title.strip(),
            agenda=payload.agenda.strip(),
            start_time=_iso(start_dt),
            end_time=_iso(end_dt),
            duration_minutes=payload.duration_minutes,
            timezone=payload.timezone.strip(),
            attendees_json=[a.model_dump() for a in payload.attendees],
            linked_question_ids_json=list(payload.linked_question_ids),
            linked_scenario_ids_json=list(payload.linked_scenario_ids),
            linked_requirement_ids_json=list(payload.linked_requirement_ids),
            google_event_id=google_event_id,
            google_calendar_html_link=ev.get("htmlLink"),
            meet_url=meet_url,
            conference_request_id=request_id,
            conference_status=conf_status,
            status="scheduled",
            created_at=now_iso,
            updated_at=now_iso,
            cancelled_at=None,
        )
        db.add(rec)
        log_security_event(
            db,
            event_type="meeting_scheduled",
            actor_type="freelancer",
            freelancer_id=freelancer_id,
            resource_type="meeting",
            resource_id=rec.id,
            detail=f"Scheduled Google Calendar meeting '{rec.title}' for brief {brief.id} (conference={conf_status}).",
            ip_address=ip_address,
        )
        db.commit()
        db.refresh(rec)
        return rec

    def sync_meeting(
        self,
        db: Session,
        *,
        meeting: MeetingRecord,
        freelancer_id: str,
    ) -> MeetingRecord:
        if not meeting.google_event_id:
            raise BriefReadyError("Meeting has no Google Calendar event ID.", status_code=400, code="missing_google_event")
        access_token = self._get_valid_access_token(db, freelancer_id)
        with httpx.Client(timeout=15.0) as client:
            resp = client.get(
                f"{GOOGLE_CALENDAR_EVENTS_URL}/{meeting.google_event_id}",
                params={"conferenceDataVersion": "1"},
                headers={"Authorization": f"Bearer {access_token}"},
            )
        if resp.status_code == 404 or resp.status_code == 410:
            meeting.status = "cancelled"
            meeting.cancelled_at = _iso(_now_dt())
            meeting.updated_at = _iso(_now_dt())
            db.commit()
            db.refresh(meeting)
            return meeting
        if resp.status_code >= 400:
            _raise_google_api_error(
                resp,
                fallback_message="Failed to sync meeting status from Google Calendar",
                code="google_sync_failed",
                db=db,
                freelancer_id=freelancer_id,
            )

        ev = resp.json()
        if ev.get("status") == "cancelled":
            meeting.status = "cancelled"
            meeting.cancelled_at = meeting.cancelled_at or _iso(_now_dt())
        meet_url, conf_status = _extract_meet_details(ev)
        if meet_url:
            meeting.meet_url = meet_url
        meeting.conference_status = conf_status
        meeting.google_calendar_html_link = ev.get("htmlLink") or meeting.google_calendar_html_link
        meeting.updated_at = _iso(_now_dt())
        db.commit()
        db.refresh(meeting)
        return meeting

    def reschedule_meeting(
        self,
        db: Session,
        *,
        brief: BriefRecord,
        meeting: MeetingRecord,
        freelancer_id: str,
        payload: RescheduleMeetingRequest,
        ip_address: Optional[str] = None,
    ) -> MeetingRecord:
        if meeting.status == "cancelled":
            raise BriefReadyError("Cancelled meetings cannot be rescheduled.", status_code=400, code="meeting_cancelled")
        access_token = self._get_valid_access_token(db, freelancer_id)

        start_dt = _parse_iso(payload.start_time)
        end_dt = start_dt + timedelta(minutes=payload.duration_minutes)
        new_title = payload.title.strip() if payload.title is not None else meeting.title
        new_agenda = payload.agenda.strip() if payload.agenda is not None else meeting.agenda
        new_attendees = (
            [a.model_dump() for a in payload.attendees]
            if payload.attendees is not None
            else list(meeting.attendees_json or [])
        )

        patch_body = {
            "summary": new_title,
            "description": self._build_event_description(
                brief=brief,
                agenda=new_agenda,
                linked_question_ids=list(meeting.linked_question_ids_json or []),
                linked_scenario_ids=list(meeting.linked_scenario_ids_json or []),
            ),
            "start": {"dateTime": start_dt.isoformat(), "timeZone": payload.timezone.strip()},
            "end": {"dateTime": end_dt.isoformat(), "timeZone": payload.timezone.strip()},
            "attendees": [
                {"email": a["email"], **({"displayName": a["name"]} if a.get("name") else {})}
                for a in new_attendees
                if isinstance(a, dict) and a.get("email")
            ],
        }

        if meeting.google_event_id:
            with httpx.Client(timeout=15.0) as client:
                resp = client.patch(
                    f"{GOOGLE_CALENDAR_EVENTS_URL}/{meeting.google_event_id}",
                    params={"conferenceDataVersion": "1", "sendUpdates": "all"},
                    headers={"Authorization": f"Bearer {access_token}"},
                    json=patch_body,
                )
            if resp.status_code >= 400:
                _raise_google_api_error(
                    resp,
                    fallback_message="Google Calendar rejected reschedule",
                    code="google_reschedule_failed",
                    db=db,
                    freelancer_id=freelancer_id,
                )
            ev = resp.json()
            meet_url, conf_status = _extract_meet_details(ev)
            if meet_url:
                meeting.meet_url = meet_url
            meeting.conference_status = conf_status
            meeting.google_calendar_html_link = ev.get("htmlLink") or meeting.google_calendar_html_link

        meeting.title = new_title
        meeting.agenda = new_agenda
        meeting.start_time = _iso(start_dt)
        meeting.end_time = _iso(end_dt)
        meeting.duration_minutes = payload.duration_minutes
        meeting.timezone = payload.timezone.strip()
        meeting.attendees_json = new_attendees
        meeting.status = "rescheduled"
        meeting.updated_at = _iso(_now_dt())

        log_security_event(
            db,
            event_type="meeting_rescheduled",
            actor_type="freelancer",
            freelancer_id=freelancer_id,
            resource_type="meeting",
            resource_id=meeting.id,
            detail=f"Rescheduled meeting '{meeting.title}' to {meeting.start_time}.",
            ip_address=ip_address,
        )
        db.commit()
        db.refresh(meeting)
        return meeting

    def cancel_meeting(
        self,
        db: Session,
        *,
        meeting: MeetingRecord,
        freelancer_id: str,
        ip_address: Optional[str] = None,
    ) -> MeetingRecord:
        if meeting.status == "cancelled":
            return meeting

        if meeting.google_event_id:
            access_token = self._get_valid_access_token(db, freelancer_id)
            with httpx.Client(timeout=15.0) as client:
                resp = client.delete(
                    f"{GOOGLE_CALENDAR_EVENTS_URL}/{meeting.google_event_id}",
                    params={"sendUpdates": "all"},
                    headers={"Authorization": f"Bearer {access_token}"},
                )
            if resp.status_code not in {200, 204, 404, 410}:
                _raise_google_api_error(
                    resp,
                    fallback_message="Google Calendar failed to cancel event",
                    code="google_cancel_failed",
                    db=db,
                    freelancer_id=freelancer_id,
                )

        now_iso = _iso(_now_dt())
        meeting.status = "cancelled"
        meeting.cancelled_at = now_iso
        meeting.updated_at = now_iso
        log_security_event(
            db,
            event_type="meeting_cancelled",
            actor_type="freelancer",
            freelancer_id=freelancer_id,
            resource_type="meeting",
            resource_id=meeting.id,
            detail=f"Cancelled meeting '{meeting.title}'.",
            ip_address=ip_address,
        )
        db.commit()
        db.refresh(meeting)
        return meeting
