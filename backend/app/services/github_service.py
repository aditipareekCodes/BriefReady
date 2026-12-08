import hashlib
import hmac
import json
import re
import uuid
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
    BriefRecord,
    GitHubConnectionRecord,
    GitHubIssueMappingRecord,
    GitHubOAuthStateRecord,
    GitHubRepositoryMappingRecord,
    GitHubWebhookEventRecord,
    RequirementRecord,
)
from ..schemas import (
    GitHubCoverageDashboardSchema,
    GitHubIntegrationStatusSchema,
    GitHubIssueMappingSchema,
    GitHubRepoMappingSchema,
    GitHubRepoSummarySchema,
    GitHubWebhookAlertSchema,
    SelectGitHubRepoRequest,
)
from ..security import decrypt_secret, encrypt_secret, generate_secure_token
from .audit_service import log_security_event


GITHUB_AUTH_URL = "https://github.com/login/oauth/authorize"
GITHUB_TOKEN_URL = "https://github.com/login/oauth/access_token"
GITHUB_API_BASE = "https://api.github.com"
GITHUB_SCOPES = "repo read:user"

BR_REF_RE = re.compile(r"\b(BR-\d{3})\b", re.IGNORECASE)


def _uid(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


def _now_dt() -> datetime:
    return datetime.now(timezone.utc)


def _iso(dt: datetime) -> str:
    return dt.isoformat().replace("+00:00", "Z")


def _now_iso() -> str:
    return _iso(_now_dt())


def _parse_iso(ts: str) -> datetime:
    dt = datetime.fromisoformat(ts.strip().replace("Z", "+00:00"))
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


class GitHubService:
    """
    Feature 6: Official GitHub OAuth 2.0 + REST API + Webhook Requirement Coverage Tracker.
    - Encrypts access tokens at rest via Fernet.
    - Enforces single-use server-side OAuth state against CSRF.
    - Idempotent requirement-to-issue conversion carrying BR-XXX traceability IDs.
    - Signature-verified, idempotent webhook ingestion supporting 'Closes BR-XXX'.
    """

    def __init__(self, settings: Optional[Settings] = None):
        self.settings = settings or get_settings()

    def get_status(self, db: Session, freelancer_id: str) -> GitHubIntegrationStatusSchema:
        if not self.settings.is_github_oauth_configured:
            return GitHubIntegrationStatusSchema(
                configured=False,
                connected=False,
                github_login=None,
                github_name=None,
                status="unconfigured",
                callback_url=self.settings.github_callback_url,
                message=(
                    "GitHub OAuth credentials are not configured yet. "
                    "Add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in backend/.env."
                ),
            )
        conn = db.scalars(
            select(GitHubConnectionRecord).where(
                GitHubConnectionRecord.freelancer_id == freelancer_id
            )
        ).first()
        if conn is None or conn.status != "connected":
            return GitHubIntegrationStatusSchema(
                configured=True,
                connected=False,
                github_login=None,
                github_name=None,
                status="disconnected",
                callback_url=self.settings.github_callback_url,
                message="GitHub is ready to connect.",
            )
        return GitHubIntegrationStatusSchema(
            configured=True,
            connected=True,
            github_login=conn.github_login,
            github_name=conn.github_name,
            status="connected",
            callback_url=self.settings.github_callback_url,
            message=f"Connected to GitHub as @{conn.github_login or 'authorized-user'}.",
        )

    def create_auth_url(
        self,
        db: Session,
        *,
        freelancer_id: str,
        redirect_after: Optional[str] = None,
    ) -> tuple[str, str]:
        if not self.settings.is_github_oauth_configured:
            raise BriefReadyError(
                "GitHub OAuth requires GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in backend/.env.",
                status_code=503,
                code="github_oauth_not_configured",
            )
        now = _now_dt()
        state_token = generate_secure_token()
        db.add(
            GitHubOAuthStateRecord(
                id=_uid("ghst"),
                freelancer_id=freelancer_id,
                state_token=state_token,
                redirect_after=redirect_after or "/app/github",
                created_at=_iso(now),
                expires_at=_iso(now + timedelta(minutes=10)),
                used_at=None,
            )
        )
        db.commit()
        params = {
            "client_id": self.settings.github_client_id.strip(),
            "redirect_uri": self.settings.github_callback_url.strip(),
            "scope": GITHUB_SCOPES,
            "state": state_token,
        }
        return f"{GITHUB_AUTH_URL}?{urlencode(params)}", state_token

    def complete_oauth_callback(
        self,
        db: Session,
        *,
        code: str,
        state: str,
        ip_address: Optional[str] = None,
    ) -> tuple[GitHubConnectionRecord, str]:
        if not self.settings.is_github_oauth_configured:
            raise BriefReadyError("GitHub OAuth is not configured.", status_code=503, code="github_oauth_not_configured")

        state_rec = db.scalars(
            select(GitHubOAuthStateRecord).where(GitHubOAuthStateRecord.state_token == state)
        ).first()
        if state_rec is None or state_rec.used_at is not None:
            raise AuthorizationError("Invalid or already used GitHub OAuth state token.")
        now = _now_dt()
        if _parse_iso(state_rec.expires_at) <= now:
            raise AuthorizationError("GitHub OAuth sign-in state expired. Please retry.")

        state_rec.used_at = _iso(now)
        db.flush()

        with httpx.Client(timeout=15.0) as client:
            token_resp = client.post(
                GITHUB_TOKEN_URL,
                headers={"Accept": "application/json"},
                data={
                    "client_id": self.settings.github_client_id.strip(),
                    "client_secret": self.settings.github_client_secret.strip(),
                    "code": code,
                    "redirect_uri": self.settings.github_callback_url.strip(),
                },
            )
            if token_resp.status_code >= 400:
                raise BriefReadyError("GitHub refused OAuth authorization code.", status_code=502, code="github_oauth_failed")
            token_data = token_resp.json()
            access_token = token_data.get("access_token")
            if not access_token:
                raise BriefReadyError("GitHub token response did not include an access token.", status_code=502, code="github_missing_token")

            user_resp = client.get(
                f"{GITHUB_API_BASE}/user",
                headers={
                    "Authorization": f"Bearer {access_token}",
                    "Accept": "application/vnd.github+json",
                },
            )
            gh_login = None
            gh_name = None
            if user_resp.status_code == 200:
                ujson = user_resp.json()
                gh_login = ujson.get("login")
                gh_name = ujson.get("name")

        now_iso = _iso(now)
        enc_tok = encrypt_secret(access_token)
        existing = db.scalars(
            select(GitHubConnectionRecord).where(
                GitHubConnectionRecord.freelancer_id == state_rec.freelancer_id
            )
        ).first()
        if existing is None:
            conn = GitHubConnectionRecord(
                id=_uid("ghc"),
                freelancer_id=state_rec.freelancer_id,
                github_login=gh_login,
                github_name=gh_name,
                encrypted_access_token=enc_tok,
                scopes=str(token_data.get("scope") or GITHUB_SCOPES),
                status="connected",
                created_at=now_iso,
                updated_at=now_iso,
            )
            db.add(conn)
        else:
            conn = existing
            conn.github_login = gh_login or conn.github_login
            conn.github_name = gh_name or conn.github_name
            conn.encrypted_access_token = enc_tok
            conn.scopes = str(token_data.get("scope") or GITHUB_SCOPES)
            conn.status = "connected"
            conn.updated_at = now_iso

        log_security_event(
            db,
            event_type="github_oauth_connected",
            actor_type="freelancer",
            freelancer_id=state_rec.freelancer_id,
            resource_type="github_oauth",
            resource_id=conn.id,
            detail=f"Connected GitHub account (@{conn.github_login or 'unknown'}).",
            ip_address=ip_address,
        )
        db.commit()
        db.refresh(conn)
        return conn, (state_rec.redirect_after or "/app/github")

    def disconnect(self, db: Session, *, freelancer_id: str, ip_address: Optional[str] = None) -> None:
        conn = db.scalars(
            select(GitHubConnectionRecord).where(
                GitHubConnectionRecord.freelancer_id == freelancer_id
            )
        ).first()
        if conn is None:
            return
        log_security_event(
            db,
            event_type="github_oauth_disconnected",
            actor_type="freelancer",
            freelancer_id=freelancer_id,
            resource_type="github_oauth",
            resource_id=conn.id,
            detail="Disconnected GitHub integration and removed encrypted token.",
            ip_address=ip_address,
        )
        db.delete(conn)
        db.commit()

    def _get_token(self, db: Session, freelancer_id: str) -> str:
        conn = db.scalars(
            select(GitHubConnectionRecord).where(
                GitHubConnectionRecord.freelancer_id == freelancer_id
            )
        ).first()
        if conn is None or conn.status != "connected":
            raise BriefReadyError("Connect your GitHub account before syncing repositories.", status_code=400, code="github_not_connected")
        return decrypt_secret(conn.encrypted_access_token)

    def list_repositories(self, db: Session, freelancer_id: str) -> list[GitHubRepoSummarySchema]:
        token = self._get_token(db, freelancer_id)
        with httpx.Client(timeout=15.0) as client:
            resp = client.get(
                f"{GITHUB_API_BASE}/user/repos",
                params={"per_page": 50, "sort": "updated"},
                headers={
                    "Authorization": f"Bearer {token}",
                    "Accept": "application/vnd.github+json",
                },
            )
        if resp.status_code >= 400:
            raise BriefReadyError(f"GitHub rejected repository lookup (HTTP {resp.status_code}).", status_code=502, code="github_repos_failed")
        repos: list[GitHubRepoSummarySchema] = []
        for item in resp.json():
            if not isinstance(item, dict):
                continue
            owner_obj = item.get("owner") or {}
            repos.append(
                GitHubRepoSummarySchema(
                    id=str(item.get("id", "")),
                    name=str(item.get("name", "")),
                    full_name=str(item.get("full_name", "")),
                    owner=str(owner_obj.get("login", "")),
                    private=bool(item.get("private", False)),
                    default_branch=str(item.get("default_branch", "main")),
                    html_url=str(item.get("html_url", "")),
                )
            )
        return repos

    def select_repository(
        self,
        db: Session,
        *,
        brief: BriefRecord,
        freelancer_id: str,
        payload: SelectGitHubRepoRequest,
        ip_address: Optional[str] = None,
    ) -> GitHubRepoMappingSchema:
        # Ensure freelancer has an active GitHub token and verify repository access
        token = self._get_token(db, freelancer_id)
        full_name = f"{payload.repo_owner.strip()}/{payload.repo_name.strip()}"
        with httpx.Client(timeout=15.0) as client:
            resp = client.get(
                f"{GITHUB_API_BASE}/repos/{full_name}",
                headers={
                    "Authorization": f"Bearer {token}",
                    "Accept": "application/vnd.github+json",
                },
            )
        if resp.status_code >= 400:
            raise BriefReadyError(
                f"GitHub could not access repository '{full_name}' (HTTP {resp.status_code}).",
                status_code=403 if resp.status_code == 403 else 404,
                code="github_repo_inaccessible",
            )
        repo_json = resp.json()
        now = _now_iso()
        mapping = db.scalars(
            select(GitHubRepositoryMappingRecord).where(
                GitHubRepositoryMappingRecord.brief_id == brief.id
            )
        ).first()
        if mapping is None:
            mapping = GitHubRepositoryMappingRecord(
                id=_uid("ghrep"),
                brief_id=brief.id,
                freelancer_id=freelancer_id,
                repo_id=str(repo_json.get("id") or payload.repo_id or ""),
                repo_owner=payload.repo_owner.strip(),
                repo_name=payload.repo_name.strip(),
                full_name=str(repo_json.get("full_name") or full_name),
                default_branch=str(repo_json.get("default_branch") or payload.default_branch),
                webhook_configured=bool(self.settings.github_webhook_secret.strip()),
                created_at=now,
                updated_at=now,
            )
            db.add(mapping)
        else:
            mapping.repo_id = str(repo_json.get("id") or payload.repo_id or mapping.repo_id or "")
            mapping.repo_owner = payload.repo_owner.strip()
            mapping.repo_name = payload.repo_name.strip()
            mapping.full_name = str(repo_json.get("full_name") or full_name)
            mapping.default_branch = str(repo_json.get("default_branch") or payload.default_branch)
            mapping.updated_at = now

        log_security_event(
            db,
            event_type="github_repo_selected",
            actor_type="freelancer",
            freelancer_id=freelancer_id,
            resource_type="brief",
            resource_id=brief.id,
            detail=f"Mapped repository {mapping.full_name} to brief {brief.id}.",
            ip_address=ip_address,
        )
        db.commit()
        db.refresh(mapping)
        return GitHubRepoMappingSchema(
            id=mapping.id,
            brief_id=mapping.brief_id,
            repo_id=mapping.repo_id,
            repo_owner=mapping.repo_owner,
            repo_name=mapping.repo_name,
            full_name=mapping.full_name,
            default_branch=mapping.default_branch,
            webhook_configured=mapping.webhook_configured,
            updated_at=mapping.updated_at,
        )

    def push_confirmed_requirements(
        self,
        db: Session,
        *,
        brief: BriefRecord,
        freelancer_id: str,
        ip_address: Optional[str] = None,
    ) -> GitHubCoverageDashboardSchema:
        token = self._get_token(db, freelancer_id)
        repo_map = db.scalars(
            select(GitHubRepositoryMappingRecord).where(
                GitHubRepositoryMappingRecord.brief_id == brief.id
            )
        ).first()
        if repo_map is None:
            raise BriefReadyError("Select a GitHub repository for this project first.", status_code=400, code="github_repo_not_selected")

        existing_by_req = {
            m.requirement_id: m
            for m in db.scalars(
                select(GitHubIssueMappingRecord).where(
                    GitHubIssueMappingRecord.brief_id == brief.id,
                    GitHubIssueMappingRecord.repo_full_name == repo_map.full_name,
                )
            ).all()
        }
        tests_by_req: dict[str, list[AcceptanceTestRecord]] = {}
        for at in db.scalars(
            select(AcceptanceTestRecord).where(AcceptanceTestRecord.brief_id == brief.id)
        ).all():
            tests_by_req.setdefault(at.requirement_id, []).append(at)

        confirmed_reqs = [r for r in brief.requirements if r.category == "confirmed"]
        if not confirmed_reqs:
            raise BriefReadyError("Approve or confirm at least one requirement before pushing to GitHub.", status_code=400, code="no_confirmed_requirements")

        now = _now_iso()
        headers = {
            "Authorization": f"Bearer {token}",
            "Accept": "application/vnd.github+json",
        }
        created_count = 0
        with httpx.Client(timeout=20.0) as client:
            for idx, req in enumerate(confirmed_reqs):
                # Idempotent: never create a duplicate issue for the same requirement + repository!
                if req.id in existing_by_req:
                    continue
                code = req.requirement_code or f"BR-{req.position + 1:03d}"
                issue_title = f"{code}: {req.title[:160]}"
                ac_lines = [
                    f"- Given {t.given_clause}, When {t.when_clause}, Then {t.then_clause}"
                    for t in tests_by_req.get(req.id, [])
                ]
                body_parts = [
                    f"**BriefReady Requirement:** `{code}` (`{req.id}`)",
                    f"**Project:** {brief.name}",
                    f"**Priority / Impact:** {req.impact_level} | Scope Bucket: {req.scope_bucket}",
                    f"**Status:** {req.category} ({req.verification_status})",
                    "",
                    "### Description",
                    req.explanation,
                    "",
                    "### Original Client Evidence",
                    f"> {req.source_evidence or 'Clarified via freelancer/client sign-off.'}",
                ]
                if ac_lines:
                    body_parts.extend(["", "### Acceptance Criteria", *ac_lines])
                body_parts.append(f"\n---\n*Reference `{code}` in commits/PRs (e.g. `Closes {code}`).*")

                resp = client.post(
                    f"{GITHUB_API_BASE}/repos/{repo_map.full_name}/issues",
                    headers=headers,
                    json={
                        "title": issue_title,
                        "body": "\n".join(body_parts),
                    },
                )
                if resp.status_code >= 400:
                    raise BriefReadyError(
                        f"GitHub rejected issue creation for {code} (HTTP {resp.status_code}).",
                        status_code=502,
                        code="github_issue_create_failed",
                    )
                issue_json = resp.json()
                db.add(
                    GitHubIssueMappingRecord(
                        id=_uid("ghi"),
                        brief_id=brief.id,
                        requirement_id=req.id,
                        requirement_code=code,
                        repo_full_name=repo_map.full_name,
                        github_issue_number=int(issue_json["number"]),
                        github_issue_url=str(issue_json["html_url"]),
                        issue_title=issue_title,
                        issue_state=str(issue_json.get("state", "open")),
                        dev_status="not_started",
                        linked_commits_json=[],
                        linked_prs_json=[],
                        potential_out_of_scope=False,
                        created_at=now,
                        updated_at=now,
                    )
                )
                created_count += 1

        log_security_event(
            db,
            event_type="github_issues_pushed",
            actor_type="freelancer",
            freelancer_id=freelancer_id,
            resource_type="brief",
            resource_id=brief.id,
            detail=f"Pushed {created_count} new GitHub issue(s) to {repo_map.full_name}.",
            ip_address=ip_address,
        )
        db.commit()
        return self.get_coverage_dashboard(db, brief)

    def sync_repository_activity(
        self,
        db: Session,
        *,
        brief: BriefRecord,
        freelancer_id: str,
    ) -> GitHubCoverageDashboardSchema:
        token = self._get_token(db, freelancer_id)
        repo_map = db.scalars(
            select(GitHubRepositoryMappingRecord).where(
                GitHubRepositoryMappingRecord.brief_id == brief.id
            )
        ).first()
        if repo_map is None:
            raise BriefReadyError("Select a GitHub repository first.", status_code=400, code="github_repo_not_selected")

        headers = {
            "Authorization": f"Bearer {token}",
            "Accept": "application/vnd.github+json",
        }
        mappings = list(
            db.scalars(
                select(GitHubIssueMappingRecord).where(
                    GitHubIssueMappingRecord.brief_id == brief.id,
                    GitHubIssueMappingRecord.repo_full_name == repo_map.full_name,
                )
            ).all()
        )
        by_code = {m.requirement_code.upper(): m for m in mappings}
        now = _now_iso()

        with httpx.Client(timeout=20.0) as client:
            for m in mappings:
                iresp = client.get(
                    f"{GITHUB_API_BASE}/repos/{repo_map.full_name}/issues/{m.github_issue_number}",
                    headers=headers,
                )
                if iresp.status_code == 200:
                    idata = iresp.json()
                    m.issue_state = str(idata.get("state", m.issue_state))
                    if m.issue_state == "closed" and m.dev_status == "not_started":
                        m.dev_status = "merged"

            prs_resp = client.get(
                f"{GITHUB_API_BASE}/repos/{repo_map.full_name}/pulls",
                params={"state": "all", "per_page": 30},
                headers=headers,
            )
            if prs_resp.status_code == 200:
                for pr in prs_resp.json():
                    text = f"{pr.get('title', '')} {pr.get('body', '')}"
                    matched_codes = {c.upper() for c in BR_REF_RE.findall(text)}
                    for code in matched_codes:
                        target = by_code.get(code)
                        if target is None:
                            continue
                        prs = list(target.linked_prs_json or [])
                        pr_num = pr.get("number")
                        if not any(p.get("number") == pr_num for p in prs):
                            prs.append(
                                {
                                    "number": pr_num,
                                    "title": pr.get("title", ""),
                                    "state": pr.get("state", "open"),
                                    "merged": bool(pr.get("merged_at")),
                                    "url": pr.get("html_url", ""),
                                }
                            )
                            target.linked_prs_json = prs
                        if pr.get("merged_at"):
                            target.dev_status = "merged"
                        elif target.dev_status in {"not_started", "in_progress"}:
                            target.dev_status = "pr_opened"
                        target.updated_at = now

            commits_resp = client.get(
                f"{GITHUB_API_BASE}/repos/{repo_map.full_name}/commits",
                params={"per_page": 30},
                headers=headers,
            )
            if commits_resp.status_code == 200:
                for cm in commits_resp.json():
                    msg = ((cm.get("commit") or {}).get("message") or "")
                    matched_codes = {c.upper() for c in BR_REF_RE.findall(msg)}
                    for code in matched_codes:
                        target = by_code.get(code)
                        if target is None:
                            continue
                        commits = list(target.linked_commits_json or [])
                        sha = str(cm.get("sha", ""))[:7]
                        if sha and not any(c.get("sha") == sha for c in commits):
                            commits.append(
                                {
                                    "sha": sha,
                                    "message": msg.splitlines()[0][:140],
                                    "url": cm.get("html_url", ""),
                                }
                            )
                            target.linked_commits_json = commits
                        if target.dev_status == "not_started":
                            target.dev_status = "in_progress"
                        target.updated_at = now

        db.commit()
        return self.get_coverage_dashboard(db, brief)

    def handle_webhook(
        self,
        db: Session,
        *,
        raw_body: bytes,
        signature_header: Optional[str],
        delivery_id: str,
        event_type: str,
    ) -> dict:
        secret = self.settings.github_webhook_secret.strip()
        if not secret:
            raise BriefReadyError("GITHUB_WEBHOOK_SECRET is not configured on the server.", status_code=503, code="webhook_not_configured")

        if not signature_header or not signature_header.startswith("sha256="):
            raise AuthorizationError("Missing GitHub webhook SHA-256 signature.")
        expected = "sha256=" + hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, signature_header.strip()):
            raise AuthorizationError("Invalid GitHub webhook signature.")

        # Idempotent delivery check
        existing = db.scalars(
            select(GitHubWebhookEventRecord).where(
                GitHubWebhookEventRecord.delivery_id == delivery_id
            )
        ).first()
        if existing is not None:
            return {"processed": True, "duplicate": True, "eventId": existing.id}

        payload = json.loads(raw_body.decode("utf-8") or "{}")
        repo_full = ((payload.get("repository") or {}).get("full_name") or "").strip()
        repo_map = db.scalars(
            select(GitHubRepositoryMappingRecord).where(
                GitHubRepositoryMappingRecord.full_name == repo_full
            )
        ).first()
        brief_id = repo_map.brief_id if repo_map else None
        now = _now_iso()
        flagged_oos = False
        matched_code: Optional[str] = None
        summary = f"{event_type} on {repo_full or 'unknown repo'}"

        if brief_id:
            mappings = list(
                db.scalars(
                    select(GitHubIssueMappingRecord).where(
                        GitHubIssueMappingRecord.brief_id == brief_id
                    )
                ).all()
            )
            by_code = {m.requirement_code.upper(): m for m in mappings}

            texts_to_scan: list[str] = []
            if event_type == "push":
                for cm in payload.get("commits") or []:
                    texts_to_scan.append(str(cm.get("message") or ""))
                summary = f"Push with {len(texts_to_scan)} commit(s)"
            elif event_type == "pull_request":
                pr = payload.get("pull_request") or {}
                texts_to_scan.append(f"{pr.get('title', '')} {pr.get('body', '')}")
                summary = f"PR #{pr.get('number')}: {pr.get('title', '')}"
            elif event_type == "issues":
                iss = payload.get("issue") or {}
                texts_to_scan.append(f"{iss.get('title', '')} {iss.get('body', '')}")
                summary = f"Issue #{iss.get('number')}: {iss.get('title', '')}"

            combined = " ".join(texts_to_scan)
            codes = {c.upper() for c in BR_REF_RE.findall(combined)}
            if not codes and combined.strip():
                flagged_oos = True
            for code in codes:
                matched_code = code
                target = by_code.get(code)
                if target is None:
                    flagged_oos = True
                    continue
                if event_type == "pull_request":
                    pr = payload.get("pull_request") or {}
                    prs = list(target.linked_prs_json or [])
                    prs.append(
                        {
                            "number": pr.get("number"),
                            "title": pr.get("title", ""),
                            "state": pr.get("state", "open"),
                            "merged": bool(pr.get("merged")),
                            "url": pr.get("html_url", ""),
                        }
                    )
                    target.linked_prs_json = prs
                    target.dev_status = "merged" if pr.get("merged") else "pr_opened"
                    target.updated_at = now
                elif event_type == "push":
                    commits = list(target.linked_commits_json or [])
                    for cm in payload.get("commits") or []:
                        commits.append(
                            {
                                "sha": str(cm.get("id", ""))[:7],
                                "message": str(cm.get("message", "")).splitlines()[0][:140],
                                "url": cm.get("url", ""),
                            }
                        )
                    target.linked_commits_json = commits
                    if target.dev_status == "not_started":
                        target.dev_status = "in_progress"
                    target.updated_at = now
                elif event_type == "issues":
                    iss = payload.get("issue") or {}
                    target.issue_state = str(iss.get("state", target.issue_state))
                    target.updated_at = now

        evt_rec = GitHubWebhookEventRecord(
            id=_uid("ghw"),
            delivery_id=delivery_id,
            brief_id=brief_id,
            event_type=event_type,
            repo_full_name=repo_full,
            requirement_code=matched_code,
            payload_summary=summary[:500],
            signature_verified=True,
            flagged_out_of_scope=flagged_oos,
            created_at=now,
        )
        db.add(evt_rec)
        db.commit()
        return {
            "processed": True,
            "duplicate": False,
            "eventId": evt_rec.id,
            "flaggedOutOfScope": flagged_oos,
        }

    def get_coverage_dashboard(self, db: Session, brief: BriefRecord) -> GitHubCoverageDashboardSchema:
        repo_map = db.scalars(
            select(GitHubRepositoryMappingRecord).where(
                GitHubRepositoryMappingRecord.brief_id == brief.id
            )
        ).first()
        mappings = list(
            db.scalars(
                select(GitHubIssueMappingRecord).where(
                    GitHubIssueMappingRecord.brief_id == brief.id
                )
            ).all()
        )
        events = list(
            db.scalars(
                select(GitHubWebhookEventRecord)
                .where(GitHubWebhookEventRecord.brief_id == brief.id)
                .order_by(GitHubWebhookEventRecord.created_at.desc())
                .limit(15)
            ).all()
        )

        confirmed_reqs: list[RequirementRecord] = [r for r in brief.requirements if r.category == "confirmed"]
        mapped_ids = {m.requirement_id for m in mappings}
        unlinked = [
            f"{r.requirement_code or f'BR-{r.position + 1:03d}'}: {r.title}"
            for r in confirmed_reqs
            if r.id not in mapped_ids
        ]
        not_started = sum(1 for m in mappings if m.dev_status == "not_started")
        in_progress = sum(1 for m in mappings if m.dev_status == "in_progress")
        pr_opened = sum(1 for m in mappings if m.dev_status == "pr_opened")
        merged = sum(1 for m in mappings if m.dev_status == "merged")
        total_conf = len(confirmed_reqs)
        active_or_done = in_progress + pr_opened + merged
        coverage_pct = round((active_or_done / max(1, total_conf)) * 100) if total_conf else 0

        return GitHubCoverageDashboardSchema(
            brief_id=brief.id,
            repo_mapping=(
                GitHubRepoMappingSchema(
                    id=repo_map.id,
                    brief_id=repo_map.brief_id,
                    repo_id=repo_map.repo_id,
                    repo_owner=repo_map.repo_owner,
                    repo_name=repo_map.repo_name,
                    full_name=repo_map.full_name,
                    default_branch=repo_map.default_branch,
                    webhook_configured=repo_map.webhook_configured,
                    updated_at=repo_map.updated_at,
                )
                if repo_map
                else None
            ),
            total_confirmed_requirements=total_conf,
            issues_created=len(mappings),
            not_started=not_started,
            in_progress=in_progress,
            pr_opened=pr_opened,
            merged=merged,
            unlinked_requirements=unlinked,
            coverage_percent=coverage_pct,
            issue_mappings=[
                GitHubIssueMappingSchema(
                    id=m.id,
                    brief_id=m.brief_id,
                    requirement_id=m.requirement_id,
                    requirement_code=m.requirement_code,
                    repo_full_name=m.repo_full_name,
                    github_issue_number=m.github_issue_number,
                    github_issue_url=m.github_issue_url,
                    issue_title=m.issue_title,
                    issue_state=m.issue_state,
                    dev_status=m.dev_status,  # type: ignore[arg-type]
                    linked_commits=list(m.linked_commits_json or []),
                    linked_prs=list(m.linked_prs_json or []),
                    potential_out_of_scope=bool(m.potential_out_of_scope),
                    updated_at=m.updated_at,
                )
                for m in mappings
            ],
            recent_events=[
                GitHubWebhookAlertSchema(
                    id=e.id,
                    event_type=e.event_type,
                    repo_full_name=e.repo_full_name,
                    requirement_code=e.requirement_code,
                    payload_summary=e.payload_summary,
                    flagged_out_of_scope=bool(e.flagged_out_of_scope),
                    created_at=e.created_at,
                )
                for e in events
            ],
        )
