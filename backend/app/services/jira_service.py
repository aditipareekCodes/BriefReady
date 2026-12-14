import base64
import hashlib
import hmac
import json
import re
import uuid
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from typing import Optional
from urllib.parse import urlencode

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import Settings, get_settings
from ..exceptions import AuthorizationError, BriefReadyError
from ..models import (
    AcceptanceTestRecord,
    AmbiguityEstimateRecord,
    BriefRecord,
    JiraConnectionRecord,
    JiraIssueMappingRecord,
    JiraOAuthStateRecord,
    JiraProjectMappingRecord,
    JiraWebhookEventRecord,
    RequirementRecord,
)
from ..schemas import (
    JiraApiTokenConnectRequest,
    JiraDashboardSchema,
    JiraIntegrationStatusSchema,
    JiraIssueMappingSchema,
    JiraProjectMappingSchema,
    JiraProjectSummarySchema,
    JiraSiteSchema,
    SelectJiraProjectRequest,
    SelectJiraSiteRequest,
)
from ..security import decrypt_secret, encrypt_secret, generate_secure_token
from .audit_service import log_security_event


ATLASSIAN_AUTH_URL = "https://auth.atlassian.com/authorize"
ATLASSIAN_TOKEN_URL = "https://auth.atlassian.com/oauth/token"
ATLASSIAN_RESOURCES_URL = "https://api.atlassian.com/oauth/token/accessible-resources"
ATLASSIAN_ME_URL = "https://api.atlassian.com/me"
JIRA_SCOPES = "read:jira-work write:jira-work read:me offline_access"
BR_REF_RE = re.compile(r"\b(BR-\d{3})\b", re.IGNORECASE)


def _uid(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


@contextmanager
def _jira_network_errors():
    """Turn transport failures (DNS, refused connection, TLS, timeout) into a coded 502 instead of a 500."""
    try:
        yield
    except httpx.HTTPError as exc:
        raise BriefReadyError(
            "Could not reach Jira. Check the site URL and your network connection, then try again.",
            status_code=502,
            code="jira_unreachable",
        ) from exc


def _now_dt() -> datetime:
    return datetime.now(timezone.utc)


def _iso(dt: datetime) -> str:
    return dt.isoformat().replace("+00:00", "Z")


def _now_iso() -> str:
    return _iso(_now_dt())


def _parse_iso(ts: str) -> datetime:
    dt = datetime.fromisoformat(ts.strip().replace("Z", "+00:00"))
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _adf_doc(lines: list[str]) -> dict:
    """Build valid Atlassian Document Format (ADF) payload for Jira Cloud v3 issue descriptions."""
    content = []
    for line in lines:
        txt = line.strip()
        if not txt:
            continue
        content.append(
            {
                "type": "paragraph",
                "content": [{"type": "text", "text": txt[:2000]}],
            }
        )
    if not content:
        content = [{"type": "paragraph", "content": [{"type": "text", "text": "BriefReady task"}]}]
    return {"type": "doc", "version": 1, "content": content}


class JiraService:
    """
    Feature 8: Official Jira Cloud OAuth 2.0 (3LO) + REST API v3 Backlog Converter.
    - Encrypts access & refresh tokens at rest with Fernet.
    - Refreshes expired tokens transparently.
    - Prevents duplicate Epic/Story creation across retries.
    - Preserves BR-XXX requirement IDs, original evidence, Given/When/Then criteria, and ambiguity estimates.
    """

    def __init__(self, settings: Optional[Settings] = None):
        self.settings = settings or get_settings()

    def get_status(self, db: Session, freelancer_id: str) -> JiraIntegrationStatusSchema:
        oauth_ok = self.settings.is_jira_oauth_configured
        conn = db.scalars(
            select(JiraConnectionRecord).where(
                JiraConnectionRecord.freelancer_id == freelancer_id
            )
        ).first()
        if conn is not None and conn.status == "connected":
            mode = "api_token" if conn.scopes == "api_token" else "oauth"
            return JiraIntegrationStatusSchema(
                configured=True,
                oauth_configured=oauth_ok,
                connected=True,
                auth_mode=mode,  # type: ignore[arg-type]
                account_email=conn.account_email,
                site_name=conn.site_name,
                site_url=conn.site_url,
                status="connected",
                callback_url=self.settings.jira_callback_url,
                message=f"Connected to Jira Cloud ({conn.site_name or conn.account_email or 'authorized site'}) via {'API Token' if mode == 'api_token' else 'OAuth 2.0'}.",
            )
        return JiraIntegrationStatusSchema(
            configured=True,
            oauth_configured=oauth_ok,
            connected=False,
            auth_mode=None,
            account_email=None,
            site_name=None,
            site_url=None,
            status="disconnected" if oauth_ok else "unconfigured",
            callback_url=self.settings.jira_callback_url,
            message=(
                "Connect your Jira Cloud workspace with Atlassian OAuth 2.0."
                if oauth_ok
                else "Jira OAuth 2.0 is not configured. Set JIRA_CLIENT_ID and JIRA_CLIENT_SECRET in backend/.env."
            ),
        )

    def connect_api_token(
        self,
        db: Session,
        *,
        freelancer_id: str,
        payload: JiraApiTokenConnectRequest,
        ip_address: Optional[str] = None,
    ) -> JiraIntegrationStatusSchema:
        site_url = payload.site_url.strip().rstrip("/")
        if not site_url.startswith("https://") or "." not in site_url:
            raise BriefReadyError(
                "Enter a valid Jira Cloud HTTPS site URL (e.g., https://your-team.atlassian.net).",
                status_code=422,
                code="invalid_jira_site_url",
            )
        email = payload.account_email.strip()
        raw_basic = base64.b64encode(f"{email}:{payload.api_token.strip()}".encode("utf-8")).decode("ascii")
        auth_header = f"Basic {raw_basic}"

        with _jira_network_errors(), httpx.Client(timeout=15.0) as client:
            me_resp = client.get(
                f"{site_url}/rest/api/3/myself",
                headers={"Authorization": auth_header, "Accept": "application/json"},
            )
        if me_resp.status_code >= 400:
            raise BriefReadyError(
                f"Jira rejected the email or API token for {site_url} (HTTP {me_resp.status_code}). Check your email, site URL, and API token.",
                status_code=401 if me_resp.status_code in {401, 403} else 400,
                code="jira_api_token_invalid",
            )
        try:
            me_json = me_resp.json()
        except ValueError:
            me_json = None
        if not isinstance(me_json, dict):
            raise BriefReadyError(
                f"{site_url} did not respond like a Jira Cloud site. Check the site URL.",
                status_code=422,
                code="invalid_jira_site_url",
            )
        verified_email = str(me_json.get("emailAddress") or email)
        site_name = site_url.replace("https://", "").split(".")[0]

        now_iso = _iso(_now_dt())
        enc_secret = encrypt_secret(auth_header)
        existing = db.scalars(
            select(JiraConnectionRecord).where(
                JiraConnectionRecord.freelancer_id == freelancer_id
            )
        ).first()
        if existing is None:
            conn = JiraConnectionRecord(
                id=_uid("jrc"),
                freelancer_id=freelancer_id,
                cloud_id="direct",
                site_url=site_url,
                site_name=site_name,
                account_email=verified_email,
                encrypted_access_token=enc_secret,
                encrypted_refresh_token=None,
                token_expires_at=None,
                scopes="api_token",
                status="connected",
                created_at=now_iso,
                updated_at=now_iso,
            )
            db.add(conn)
        else:
            conn = existing
            conn.cloud_id = "direct"
            conn.site_url = site_url
            conn.site_name = site_name
            conn.account_email = verified_email
            conn.encrypted_access_token = enc_secret
            conn.encrypted_refresh_token = None
            conn.token_expires_at = None
            conn.scopes = "api_token"
            conn.status = "connected"
            conn.updated_at = now_iso

        log_security_event(
            db,
            event_type="jira_api_token_connected",
            actor_type="freelancer",
            freelancer_id=freelancer_id,
            resource_type="jira_oauth",
            resource_id=conn.id,
            detail=f"Connected Jira Cloud site {site_url} via API token ({verified_email}).",
            ip_address=ip_address,
        )
        db.commit()
        return self.get_status(db, freelancer_id)

    def create_auth_url(
        self,
        db: Session,
        *,
        freelancer_id: str,
        redirect_after: Optional[str] = None,
    ) -> tuple[str, str]:
        if not self.settings.is_jira_oauth_configured:
            raise BriefReadyError(
                "Jira OAuth requires JIRA_CLIENT_ID and JIRA_CLIENT_SECRET in backend/.env.",
                status_code=503,
                code="jira_oauth_not_configured",
            )
        now = _now_dt()
        state_token = generate_secure_token()
        db.add(
            JiraOAuthStateRecord(
                id=_uid("jrst"),
                freelancer_id=freelancer_id,
                state_token=state_token,
                redirect_after=redirect_after or "/app/jira",
                created_at=_iso(now),
                expires_at=_iso(now + timedelta(minutes=10)),
                used_at=None,
            )
        )
        db.commit()
        params = {
            "audience": "api.atlassian.com",
            "client_id": self.settings.jira_client_id.strip(),
            "scope": JIRA_SCOPES,
            "redirect_uri": self.settings.jira_callback_url.strip(),
            "state": state_token,
            "response_type": "code",
            "prompt": "consent",
        }
        return f"{ATLASSIAN_AUTH_URL}?{urlencode(params)}", state_token

    def complete_oauth_callback(
        self,
        db: Session,
        *,
        code: str,
        state: str,
        ip_address: Optional[str] = None,
    ) -> tuple[JiraConnectionRecord, str]:
        if not self.settings.is_jira_oauth_configured:
            raise BriefReadyError("Jira OAuth is not configured.", status_code=503, code="jira_oauth_not_configured")

        state_rec = db.scalars(
            select(JiraOAuthStateRecord).where(JiraOAuthStateRecord.state_token == state)
        ).first()
        if state_rec is None or state_rec.used_at is not None:
            raise AuthorizationError("Invalid or already used Jira OAuth state token.")
        now = _now_dt()
        if _parse_iso(state_rec.expires_at) <= now:
            raise AuthorizationError("Jira OAuth state expired. Please retry.")

        state_rec.used_at = _iso(now)
        db.flush()

        with _jira_network_errors(), httpx.Client(timeout=15.0) as client:
            tok_resp = client.post(
                ATLASSIAN_TOKEN_URL,
                json={
                    "grant_type": "authorization_code",
                    "client_id": self.settings.jira_client_id.strip(),
                    "client_secret": self.settings.jira_client_secret.strip(),
                    "code": code,
                    "redirect_uri": self.settings.jira_callback_url.strip(),
                },
            )
            if tok_resp.status_code >= 400:
                raise BriefReadyError("Atlassian refused Jira OAuth code.", status_code=502, code="jira_oauth_failed")
            tok_data = tok_resp.json()
            access_token = tok_data.get("access_token")
            if not access_token:
                raise BriefReadyError("Atlassian token response lacked access_token.", status_code=502, code="jira_missing_token")
            refresh_token = tok_data.get("refresh_token")
            expires_in = int(tok_data.get("expires_in", 3600))
            expires_at = _iso(now + timedelta(seconds=max(60, expires_in - 60)))

            res_resp = client.get(
                ATLASSIAN_RESOURCES_URL,
                headers={"Authorization": f"Bearer {access_token}", "Accept": "application/json"},
            )
            cloud_id = None
            site_url = None
            site_name = None
            if res_resp.status_code == 200:
                sites = res_resp.json()
                if isinstance(sites, list) and sites:
                    cloud_id = sites[0].get("id")
                    site_url = sites[0].get("url")
                    site_name = sites[0].get("name")

            me_resp = client.get(
                ATLASSIAN_ME_URL,
                headers={"Authorization": f"Bearer {access_token}", "Accept": "application/json"},
            )
            account_email = me_resp.json().get("email") if me_resp.status_code == 200 else None

        now_iso = _iso(now)
        enc_access = encrypt_secret(access_token)
        enc_refresh = encrypt_secret(refresh_token) if refresh_token else None

        existing = db.scalars(
            select(JiraConnectionRecord).where(
                JiraConnectionRecord.freelancer_id == state_rec.freelancer_id
            )
        ).first()
        if existing is None:
            conn = JiraConnectionRecord(
                id=_uid("jrc"),
                freelancer_id=state_rec.freelancer_id,
                cloud_id=cloud_id,
                site_url=site_url,
                site_name=site_name,
                account_email=account_email,
                encrypted_access_token=enc_access,
                encrypted_refresh_token=enc_refresh,
                token_expires_at=expires_at,
                scopes=str(tok_data.get("scope") or JIRA_SCOPES),
                status="connected",
                created_at=now_iso,
                updated_at=now_iso,
            )
            db.add(conn)
        else:
            conn = existing
            conn.cloud_id = cloud_id or conn.cloud_id
            conn.site_url = site_url or conn.site_url
            conn.site_name = site_name or conn.site_name
            conn.account_email = account_email or conn.account_email
            conn.encrypted_access_token = enc_access
            if enc_refresh:
                conn.encrypted_refresh_token = enc_refresh
            conn.token_expires_at = expires_at
            conn.scopes = str(tok_data.get("scope") or JIRA_SCOPES)
            conn.status = "connected"
            conn.updated_at = now_iso

        log_security_event(
            db,
            event_type="jira_oauth_connected",
            actor_type="freelancer",
            freelancer_id=state_rec.freelancer_id,
            resource_type="jira_oauth",
            resource_id=conn.id,
            detail=f"Connected Jira Cloud ({conn.site_name or conn.cloud_id or 'site'}).",
            ip_address=ip_address,
        )
        db.commit()
        db.refresh(conn)
        return conn, (state_rec.redirect_after or "/app/jira")

    def disconnect(self, db: Session, *, freelancer_id: str, ip_address: Optional[str] = None) -> None:
        conn = db.scalars(
            select(JiraConnectionRecord).where(
                JiraConnectionRecord.freelancer_id == freelancer_id
            )
        ).first()
        if conn is None:
            return
        log_security_event(
            db,
            event_type="jira_oauth_disconnected",
            actor_type="freelancer",
            freelancer_id=freelancer_id,
            resource_type="jira_oauth",
            resource_id=conn.id,
            detail="Disconnected Jira Cloud integration.",
            ip_address=ip_address,
        )
        db.delete(conn)
        db.commit()

    def _get_valid_conn_and_token(self, db: Session, freelancer_id: str) -> tuple[JiraConnectionRecord, str]:
        conn = db.scalars(
            select(JiraConnectionRecord).where(
                JiraConnectionRecord.freelancer_id == freelancer_id
            )
        ).first()
        if conn is None or conn.status != "connected":
            raise BriefReadyError("Connect Jira Cloud before managing backlog items.", status_code=400, code="jira_not_connected")
        now = _now_dt()
        needs_refresh = bool(conn.token_expires_at and _parse_iso(conn.token_expires_at) <= now)
        if not needs_refresh:
            return conn, decrypt_secret(conn.encrypted_access_token)

        if not conn.encrypted_refresh_token:
            conn.status = "error"
            db.commit()
            raise BriefReadyError("Jira token expired. Please reconnect Jira Cloud.", status_code=401, code="jira_reauth_required")

        with _jira_network_errors(), httpx.Client(timeout=15.0) as client:
            resp = client.post(
                ATLASSIAN_TOKEN_URL,
                json={
                    "grant_type": "refresh_token",
                    "client_id": self.settings.jira_client_id.strip(),
                    "client_secret": self.settings.jira_client_secret.strip(),
                    "refresh_token": decrypt_secret(conn.encrypted_refresh_token),
                },
            )
        if resp.status_code >= 400:
            conn.status = "error"
            db.commit()
            raise BriefReadyError("Unable to refresh Jira access token.", status_code=401, code="jira_refresh_failed")
        data = resp.json()
        new_tok = data.get("access_token")
        if not new_tok:
            raise BriefReadyError("Jira refresh failed to return access token.", status_code=502, code="jira_refresh_failed")
        conn.encrypted_access_token = encrypt_secret(new_tok)
        if data.get("refresh_token"):
            conn.encrypted_refresh_token = encrypt_secret(data["refresh_token"])
        conn.token_expires_at = _iso(now + timedelta(seconds=max(60, int(data.get("expires_in", 3600)) - 60)))
        conn.updated_at = _iso(now)
        db.commit()
        return conn, new_tok

    def _jira_api_target(self, conn: JiraConnectionRecord, secret: str) -> tuple[str, dict[str, str]]:
        if conn.scopes == "api_token":
            base = (conn.site_url or "").rstrip("/") + "/rest/api/3"
            headers = {
                "Authorization": secret,
                "Accept": "application/json",
                "Content-Type": "application/json",
            }
            return base, headers
        if not conn.cloud_id:
            raise BriefReadyError("No accessible Jira Cloud site ID found.", status_code=400, code="jira_missing_cloud_id")
        base = f"https://api.atlassian.com/ex/jira/{conn.cloud_id}/rest/api/3"
        headers = {
            "Authorization": f"Bearer {secret}",
            "Accept": "application/json",
            "Content-Type": "application/json",
        }
        return base, headers

    def list_sites(self, db: Session, freelancer_id: str) -> list[JiraSiteSchema]:
        conn, token = self._get_valid_conn_and_token(db, freelancer_id)
        if conn.scopes == "api_token":
            return [
                JiraSiteSchema(
                    id=conn.cloud_id or "direct",
                    name=conn.site_name or conn.site_url or "Jira Cloud",
                    url=conn.site_url or "",
                )
            ]
        with _jira_network_errors(), httpx.Client(timeout=15.0) as client:
            resp = client.get(
                ATLASSIAN_RESOURCES_URL,
                headers={"Authorization": f"Bearer {token}", "Accept": "application/json"},
            )
        if resp.status_code >= 400:
            raise BriefReadyError(
                f"Atlassian rejected accessible sites lookup (HTTP {resp.status_code}).",
                status_code=502,
                code="jira_sites_failed",
            )
        sites = resp.json()
        if not isinstance(sites, list):
            return []
        return [
            JiraSiteSchema(
                id=str(s["id"]),
                name=str(s.get("name") or s.get("url") or s["id"]),
                url=str(s.get("url") or ""),
            )
            for s in sites
            if isinstance(s, dict) and s.get("id")
        ]

    def select_site(
        self,
        db: Session,
        *,
        freelancer_id: str,
        payload: SelectJiraSiteRequest,
        ip_address: Optional[str] = None,
    ) -> JiraIntegrationStatusSchema:
        conn = db.scalars(
            select(JiraConnectionRecord).where(
                JiraConnectionRecord.freelancer_id == freelancer_id
            )
        ).first()
        if conn is None or conn.status != "connected":
            raise BriefReadyError("Connect Jira Cloud before selecting a site.", status_code=400, code="jira_not_connected")
        conn.cloud_id = payload.cloud_id.strip()
        if payload.site_name is not None:
            conn.site_name = payload.site_name.strip()
        if payload.site_url is not None:
            conn.site_url = payload.site_url.strip()
        conn.updated_at = _now_iso()
        log_security_event(
            db,
            event_type="jira_site_selected",
            actor_type="freelancer",
            freelancer_id=freelancer_id,
            resource_type="jira_oauth",
            resource_id=conn.id,
            detail=f"Selected Jira Cloud site {conn.site_name or conn.cloud_id}.",
            ip_address=ip_address,
        )
        db.commit()
        return self.get_status(db, freelancer_id)

    def list_projects(self, db: Session, freelancer_id: str) -> list[JiraProjectSummarySchema]:
        conn, token = self._get_valid_conn_and_token(db, freelancer_id)
        api_base, headers = self._jira_api_target(conn, token)
        with _jira_network_errors(), httpx.Client(timeout=15.0) as client:
            resp = client.get(
                f"{api_base}/project/search",
                headers=headers,
            )
        if resp.status_code >= 400:
            raise BriefReadyError(f"Jira rejected project listing (HTTP {resp.status_code}).", status_code=502, code="jira_projects_failed")
        values = resp.json().get("values") or []
        return [
            JiraProjectSummarySchema(
                id=str(p["id"]),
                key=str(p["key"]),
                name=str(p["name"]),
                cloud_id=conn.cloud_id or "direct",
            )
            for p in values
            if isinstance(p, dict) and p.get("key")
        ]

    def select_project(
        self,
        db: Session,
        *,
        brief: BriefRecord,
        freelancer_id: str,
        payload: SelectJiraProjectRequest,
        ip_address: Optional[str] = None,
    ) -> JiraProjectMappingSchema:
        now = _now_iso()
        mapping = db.scalars(
            select(JiraProjectMappingRecord).where(
                JiraProjectMappingRecord.brief_id == brief.id
            )
        ).first()
        if mapping is None:
            mapping = JiraProjectMappingRecord(
                id=_uid("jrpm"),
                brief_id=brief.id,
                freelancer_id=freelancer_id,
                cloud_id=payload.cloud_id.strip(),
                project_id=payload.project_id.strip(),
                project_key=payload.project_key.strip().upper(),
                project_name=payload.project_name.strip(),
                created_at=now,
                updated_at=now,
            )
            db.add(mapping)
        else:
            mapping.cloud_id = payload.cloud_id.strip()
            mapping.project_id = payload.project_id.strip()
            mapping.project_key = payload.project_key.strip().upper()
            mapping.project_name = payload.project_name.strip()
            mapping.updated_at = now

        log_security_event(
            db,
            event_type="jira_project_selected",
            actor_type="freelancer",
            freelancer_id=freelancer_id,
            resource_type="brief",
            resource_id=brief.id,
            detail=f"Mapped Jira project {mapping.project_key} ({mapping.project_name}) to brief {brief.id}.",
            ip_address=ip_address,
        )
        db.commit()
        db.refresh(mapping)
        return JiraProjectMappingSchema(
            id=mapping.id,
            brief_id=mapping.brief_id,
            cloud_id=mapping.cloud_id,
            project_id=mapping.project_id,
            project_key=mapping.project_key,
            project_name=mapping.project_name,
            epic_issue_key=mapping.epic_issue_key,
            epic_issue_url=mapping.epic_issue_url,
            updated_at=mapping.updated_at,
        )

    def push_backlog(
        self,
        db: Session,
        *,
        brief: BriefRecord,
        freelancer_id: str,
        ip_address: Optional[str] = None,
    ) -> JiraDashboardSchema:
        conn, token = self._get_valid_conn_and_token(db, freelancer_id)
        proj_map = db.scalars(
            select(JiraProjectMappingRecord).where(
                JiraProjectMappingRecord.brief_id == brief.id
            )
        ).first()
        if proj_map is None:
            raise BriefReadyError("Select a Jira project for this brief first.", status_code=400, code="jira_project_not_selected")

        confirmed_reqs: list[RequirementRecord] = [r for r in brief.requirements if r.category == "confirmed"]
        if not confirmed_reqs:
            raise BriefReadyError("Confirm at least one requirement before pushing to Jira.", status_code=400, code="no_confirmed_requirements")

        existing_by_req = {
            m.requirement_id: m
            for m in db.scalars(
                select(JiraIssueMappingRecord).where(
                    JiraIssueMappingRecord.brief_id == brief.id
                )
            ).all()
            if m.requirement_id
        }
        tests_by_req: dict[str, list[AcceptanceTestRecord]] = {}
        for at in db.scalars(
            select(AcceptanceTestRecord).where(AcceptanceTestRecord.brief_id == brief.id)
        ).all():
            tests_by_req.setdefault(at.requirement_id, []).append(at)
        amb_by_req = {
            e.requirement_id: e
            for e in db.scalars(
                select(AmbiguityEstimateRecord).where(AmbiguityEstimateRecord.brief_id == brief.id)
            ).all()
        }

        api_base, headers = self._jira_api_target(conn, token)
        base_url = f"{api_base}/issue"
        site_browse = (conn.site_url or "https://atlassian.net").rstrip("/") + "/browse"
        now = _now_iso()
        created_count = 0

        try:
            with _jira_network_errors(), httpx.Client(timeout=20.0) as client:
                # 1. Idempotent Epic for the Brief
                if not proj_map.epic_issue_key:
                    epic_payload = {
                        "fields": {
                            "project": {"key": proj_map.project_key},
                            "summary": f"{brief.name} — Approved Brief Scope",
                            "issuetype": {"name": "Epic"},
                            "description": _adf_doc(
                                [
                                    f"BriefReady Project: {brief.name} ({brief.id})",
                                    f"Client: {brief.client_name}",
                                    f"Overview: {(brief.final_brief_json or {}).get('projectOverview', '')}",
                                ]
                            ),
                        }
                    }
                    er = client.post(base_url, headers=headers, json=epic_payload)
                    if er.status_code >= 400:
                        raise BriefReadyError(f"Jira rejected Epic creation (HTTP {er.status_code}).", status_code=502, code="jira_epic_failed")
                    ed = er.json()
                    proj_map.epic_issue_key = str(ed["key"])
                    proj_map.epic_issue_url = f"{site_browse}/{proj_map.epic_issue_key}"
                    proj_map.updated_at = now
                    db.add(
                        JiraIssueMappingRecord(
                            id=_uid("jri"),
                            brief_id=brief.id,
                            requirement_id=None,
                            requirement_code="EPIC",
                            jira_issue_id=str(ed["id"]),
                            jira_issue_key=proj_map.epic_issue_key,
                            jira_issue_url=proj_map.epic_issue_url,
                            issue_type="Epic",
                            summary=f"{brief.name} — Approved Brief Scope",
                            status_name="To Do",
                            estimated_hours=None,
                            potential_out_of_scope=False,
                            last_synced_at=now,
                        )
                    )

                # 2. Idempotent Stories for confirmed requirements
                for idx, req in enumerate(confirmed_reqs):
                    if req.id in existing_by_req:
                        continue
                    code = req.requirement_code or f"BR-{req.position + 1:03d}"
                    ac_lines = [
                        f"Acceptance Test: Given {t.given_clause}, When {t.when_clause}, Then {t.then_clause}"
                        for t in tests_by_req.get(req.id, [])
                    ]
                    amb = amb_by_req.get(req.id)
                    est_hours = round((amb.best_case_hours + amb.worst_case_hours) / 2.0, 1) if amb else None
                    desc_lines = [
                        f"BriefReady Requirement: {code} ({req.id})",
                        f"Description: {req.explanation}",
                        f"Original Client Evidence: {req.source_evidence or 'Confirmed via review'}",
                        *ac_lines,
                    ]
                    if est_hours is not None:
                        desc_lines.append(f"Suggested Illustrative Estimate: ~{est_hours}h (from Ambiguity Cost Meter)")

                    story_fields: dict = {
                        "project": {"key": proj_map.project_key},
                        "summary": f"{code}: {req.title[:200]}",
                        "issuetype": {"name": "Story"},
                        "description": _adf_doc(desc_lines),
                    }
                    if proj_map.epic_issue_key:
                        story_fields["parent"] = {"key": proj_map.epic_issue_key}

                    sr = client.post(base_url, headers=headers, json={"fields": story_fields})
                    if sr.status_code >= 400:
                        raise BriefReadyError(
                            f"Jira rejected Story creation for {code} (HTTP {sr.status_code}).",
                            status_code=502,
                            code="jira_story_failed",
                        )
                    sd = sr.json()
                    j_key = str(sd["key"])
                    db.add(
                        JiraIssueMappingRecord(
                            id=_uid("jri"),
                            brief_id=brief.id,
                            requirement_id=req.id,
                            requirement_code=code,
                            jira_issue_id=str(sd["id"]),
                            jira_issue_key=j_key,
                            jira_issue_url=f"{site_browse}/{j_key}",
                            issue_type="Story",
                            summary=f"{code}: {req.title[:200]}",
                            status_name="To Do",
                            estimated_hours=est_hours,
                            potential_out_of_scope=False,
                            last_synced_at=now,
                        )
                    )
                    created_count += 1
        except BriefReadyError:
            # Jira already holds every Epic/Story created before the failure. Keep their mappings so a
            # retry skips them instead of creating duplicate issues in Jira, then report the error.
            db.commit()
            raise

        log_security_event(
            db,
            event_type="jira_backlog_pushed",
            actor_type="freelancer",
            freelancer_id=freelancer_id,
            resource_type="brief",
            resource_id=brief.id,
            detail=f"Created {created_count} Jira Story issue(s) under project {proj_map.project_key}.",
            ip_address=ip_address,
        )
        db.commit()
        return self.get_dashboard(db, brief)

    def handle_webhook(
        self,
        db: Session,
        *,
        raw_body: bytes,
        secret_header: Optional[str],
    ) -> dict:
        secret = self.settings.jira_webhook_secret.strip()
        if not secret:
            raise BriefReadyError("JIRA_WEBHOOK_SECRET is not configured.", status_code=503, code="jira_webhook_not_configured")
        if not secret_header or not hmac.compare_digest(secret_header.strip(), secret):
            raise AuthorizationError("Invalid Jira webhook secret.")

        try:
            payload = json.loads(raw_body.decode("utf-8") or "{}")
        except ValueError:  # includes UnicodeDecodeError and json.JSONDecodeError
            payload = None
        if not isinstance(payload, dict):
            raise BriefReadyError("Webhook payload is not a valid JSON object.", status_code=400, code="jira_webhook_invalid")
        event_name = str(payload.get("webhookEvent") or "jira:issue_updated")
        issue = payload.get("issue") or {}
        fields = issue.get("fields") or {}
        issue_key = str(issue.get("key") or "")
        proj_key = str(((fields.get("project") or {}).get("key")) or "")
        summary_txt = str(fields.get("summary") or "")
        status_name = str(((fields.get("status") or {}).get("name")) or "To Do")
        delivery_key = f"{event_name}:{issue_key}:{issue.get('timestamp') or hashlib.sha256(raw_body).hexdigest()[:12]}"

        dup = db.scalars(
            select(JiraWebhookEventRecord).where(
                JiraWebhookEventRecord.delivery_key == delivery_key
            )
        ).first()
        if dup is not None:
            return {"processed": True, "duplicate": True}

        proj_map = (
            db.scalars(
                select(JiraProjectMappingRecord).where(
                    JiraProjectMappingRecord.project_key == proj_key
                )
            ).first()
            if proj_key
            else None
        )
        brief_id = proj_map.brief_id if proj_map else None
        now = _now_iso()
        flagged_oos = False

        if brief_id and issue_key:
            existing_map = db.scalars(
                select(JiraIssueMappingRecord).where(
                    JiraIssueMappingRecord.brief_id == brief_id,
                    JiraIssueMappingRecord.jira_issue_key == issue_key,
                )
            ).first()
            if existing_map:
                existing_map.status_name = status_name
                existing_map.last_synced_at = now
            else:
                codes = BR_REF_RE.findall(summary_txt)
                if not codes:
                    flagged_oos = True
                    brief_rec = db.get(BriefRecord, brief_id)
                    if brief_rec and summary_txt.strip():
                        # Analyse the unlinked task against the approved scope (deduplicated by issue key)
                        # instead of assuming it is out of scope with a fixed estimate.
                        from .scope_creep_service import ScopeCreepService

                        ScopeCreepService.analyze_work_item(
                            db,
                            brief=brief_rec,
                            title=f"Jira {issue_key}: {summary_txt}"[:240],
                            text=summary_txt,
                            source="jira",
                            source_ref=issue_key,
                            dedupe_key=f"jira:{issue_key}",
                        )

        db.add(
            JiraWebhookEventRecord(
                id=_uid("jrw"),
                delivery_key=delivery_key,
                brief_id=brief_id,
                webhook_event=event_name,
                issue_key=issue_key,
                summary=summary_txt[:400],
                flagged_out_of_scope=flagged_oos,
                created_at=now,
            )
        )
        db.commit()
        return {"processed": True, "flaggedOutOfScope": flagged_oos}

    def get_dashboard(self, db: Session, brief: BriefRecord) -> JiraDashboardSchema:
        proj_map = db.scalars(
            select(JiraProjectMappingRecord).where(
                JiraProjectMappingRecord.brief_id == brief.id
            )
        ).first()
        issues = list(
            db.scalars(
                select(JiraIssueMappingRecord)
                .where(JiraIssueMappingRecord.brief_id == brief.id)
                .order_by(JiraIssueMappingRecord.requirement_code.asc())
            ).all()
        )
        confirmed_count = sum(1 for r in brief.requirements if r.category == "confirmed")
        return JiraDashboardSchema(
            brief_id=brief.id,
            project_mapping=(
                JiraProjectMappingSchema(
                    id=proj_map.id,
                    brief_id=proj_map.brief_id,
                    cloud_id=proj_map.cloud_id,
                    project_id=proj_map.project_id,
                    project_key=proj_map.project_key,
                    project_name=proj_map.project_name,
                    epic_issue_key=proj_map.epic_issue_key,
                    epic_issue_url=proj_map.epic_issue_url,
                    updated_at=proj_map.updated_at,
                )
                if proj_map
                else None
            ),
            issues=[
                JiraIssueMappingSchema(
                    id=i.id,
                    brief_id=i.brief_id,
                    requirement_id=i.requirement_id,
                    requirement_code=i.requirement_code,
                    jira_issue_id=i.jira_issue_id,
                    jira_issue_key=i.jira_issue_key,
                    jira_issue_url=i.jira_issue_url,
                    issue_type=i.issue_type if i.issue_type in {"Epic", "Story"} else "Story",  # type: ignore[arg-type]
                    summary=i.summary,
                    status_name=i.status_name,
                    estimated_hours=i.estimated_hours,
                    potential_out_of_scope=bool(i.potential_out_of_scope),
                    last_synced_at=i.last_synced_at,
                )
                for i in issues
            ],
            epic_preview_title=f"{brief.name} — Approved Brief Scope",
            story_preview_count=confirmed_count,
        )
