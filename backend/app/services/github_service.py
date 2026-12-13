"""
GitHub Requirement Coverage Tracker.

Traceability model (documented rules; the UI shows the same definitions):

* Approved requirements are ``RequirementRecord.category == "confirmed"``. Only they can be mapped. GitHub issues,
  pull requests and commits never create or change requirements.
* Requirement codes: ``BR-001`` is canonical. ``REQ-001`` is accepted as an alias for the SAME number (``BR-001``).
  Codes are matched in PR titles, PR bodies, PR head-branch names, commit messages and push branch names
  (case-insensitive; ``BR-001``, ``BR_001``, ``br001`` and ``REQ-001`` all mean requirement number 1).
* A PR is also linked through GitHub's native issue relationship: a closing keyword in its title/body
  (``closes|fixes|resolves #123`` or ``owner/repo#123`` for the same repository) that points at an issue mapped
  to an approved requirement. Repository membership alone NEVER links anything.
* A referenced code that matches no approved requirement is stored as a ``needs_review`` link (no requirement) so
  a human can link or dismiss it.
* One ACTIVE issue mapping per requirement per repository. Removed mappings are kept (``mapping_status="removed"``)
  and every change is written to the append-only trace history.

Development status (computed from linked, non-dismissed PRs/commits in the active repository; precedence
``merged > in_review > in_progress > not_started``):

* ``merged``      - at least one linked pull request has been merged.
* ``in_review``   - at least one linked pull request is open and not a draft.
* ``in_progress`` - at least one linked open draft PR, or at least one linked commit (default branch or a pushed
  branch whose name / commit message references the requirement).
* ``not_started`` - none of the above. A mapped issue that is open, or CLOSED without a merged PR, is still
  ``not_started``: closing an issue is not a merge. Issue state is reported separately.

Acceptance status (``not_tested | pending_review | accepted | rejected | needs_rework``) is set only by the owning
freelancer and is never derived from merge state.
"""
import hashlib
import hmac
import json
import logging
import re
import threading
import time
import uuid
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from typing import Any, Iterator, Optional
from urllib.parse import urlencode

import httpx
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..config import Settings, get_settings
from ..exceptions import AuthorizationError, BriefReadyError, ConflictError, EntityNotFoundError
from ..models import (
    AcceptanceTestRecord,
    BriefRecord,
    GitHubConnectionRecord,
    GitHubIssueMappingRecord,
    GitHubOAuthStateRecord,
    GitHubRepositoryMappingRecord,
    GitHubSyncRunRecord,
    GitHubTraceEventRecord,
    GitHubWebhookEventRecord,
    GitHubWorkItemLinkRecord,
    RequirementRecord,
)
from ..schemas import GitHubRepoSummarySchema, SelectGitHubRepoRequest
from ..schemas_github import (
    AcceptanceUpdateRequest,
    CoverageMetricSchema,
    GitHubAcceptanceCriterionSchema,
    GitHubConfigItemSchema,
    GitHubConnectionStatusSchema,
    GitHubIssueListResponse,
    GitHubIssueMappingDetailSchema,
    GitHubIssueSummarySchema,
    GitHubRepoMappingDetailSchema,
    GitHubRequirementDetailSchema,
    GitHubSyncRunSchema,
    GitHubTraceabilityDashboardSchema,
    GitHubTraceEventSchema,
    GitHubTraceRowSchema,
    GitHubWebhookEventSchema,
    GitHubWorkLinkSchema,
    LinkIssueRequest,
    ManualWorkItemLinkRequest,
)
from ..security import decrypt_secret, encrypt_secret, generate_secure_token
from .audit_service import log_security_event

logger = logging.getLogger(__name__)

GITHUB_AUTH_URL = "https://github.com/login/oauth/authorize"
GITHUB_TOKEN_URL = "https://github.com/login/oauth/access_token"
GITHUB_API_BASE = "https://api.github.com"
# Least privilege: GitHub OAuth Apps have no read-only scope for PRIVATE repositories, and creating issues needs
# write access, so `repo` is the minimum scope that works for private client projects. `read:user` is not
# requested: GET /user returns the login/name with any token. Deployments that only track public repositories can
# set GITHUB_OAUTH_SCOPES=public_repo (if that setting is defined) to narrow the grant.
DEFAULT_GITHUB_SCOPES = "repo"
ALLOWED_SCOPE_SETS = {"repo", "public_repo"}

# Sync limits (keep each manual sync well inside GitHub's 5,000 requests/hour budget).
PR_PAGE_SIZE = 50
PR_MAX_PAGES = 3
COMMIT_PAGE_SIZE = 100
ISSUE_REFRESH_CAP = 100
REPO_PAGE_SIZE = 100
REPO_SEARCH_MAX_PAGES = 5  # a repository name search scans at most 500 repositories
REVIEW_FETCH_CAP = 20
RETRY_BACKOFF_SECONDS = 0.6
SYNC_STALE_AFTER = timedelta(minutes=5)

DEV_STATUSES = ("not_started", "in_progress", "in_review", "merged")
ACCEPTANCE_STATUSES = ("not_tested", "pending_review", "accepted", "rejected", "needs_rework")

REQ_REF_RE = re.compile(r"(?<![A-Za-z0-9])(BR|REQ)[-_]?(\d{3,5})(?![0-9])", re.IGNORECASE)
CLOSING_RE = re.compile(
    r"\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\b\s*:?\s+(?:([A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+))?#(\d+)\b",
    re.IGNORECASE,
)
SHA_RE = re.compile(r"^[0-9a-fA-F]{7,40}$")
_TOKEN_PATTERNS = (
    re.compile(r"gh[opsur]_[A-Za-z0-9]{10,}"),
    re.compile(r"github_pat_[A-Za-z0-9_]{10,}"),
    re.compile(r"(?i)(bearer|token)\s+[A-Za-z0-9._\-]{8,}"),
    re.compile(r"(?i)(access_token|client_secret)=[^&\s]+"),
)

_create_locks: dict[str, threading.Lock] = {}
_create_locks_guard = threading.Lock()


# ─────────────────────────────── helpers ───────────────────────────────


def _uid(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:12]}"


def _now_dt() -> datetime:
    return datetime.now(timezone.utc)


def _iso(dt: datetime) -> str:
    return dt.isoformat().replace("+00:00", "Z")


def _now_iso() -> str:
    return _iso(_now_dt())


def _parse_iso(ts: str) -> datetime:
    dt = datetime.fromisoformat(ts.strip().replace("Z", "+00:00"))
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _safe_parse(ts: Optional[str]) -> Optional[datetime]:
    if not ts or not isinstance(ts, str):
        return None
    try:
        return _parse_iso(ts)
    except ValueError:
        return None


def redact_secrets(text: Optional[str]) -> str:
    """Remove anything that looks like a GitHub token / OAuth secret from text destined for logs or the DB."""
    out = str(text or "")
    for pat in _TOKEN_PATTERNS:
        out = pat.sub("[redacted]", out)
    return out


def _http_client(timeout: float) -> httpx.Client:
    """Factory for the outbound HTTP client (tests patch this or httpx.Client)."""
    return httpx.Client(timeout=timeout)


def _req_code(req: RequirementRecord) -> str:
    return (req.requirement_code or f"BR-{req.position + 1:03d}").upper()


def _code_number(code: Optional[str]) -> Optional[int]:
    if not code:
        return None
    m = re.fullmatch(r"\s*(?:BR|REQ)[-_]?(\d{1,5})\s*", code, re.IGNORECASE)
    return int(m.group(1)) if m else None


def _canonical_code(number: int) -> str:
    return f"BR-{number:03d}"


def extract_requirement_numbers(text: Optional[str]) -> list[int]:
    """Requirement numbers referenced as BR-### or REQ-### (REQ is an alias of the same BR number)."""
    seen: list[int] = []
    for m in REQ_REF_RE.finditer(text or ""):
        n = int(m.group(2))
        if n not in seen:
            seen.append(n)
    return seen


def extract_closing_issue_numbers(text: Optional[str], repo_full_name: str) -> list[int]:
    """Issue numbers closed via GitHub closing keywords that point at the SAME repository."""
    out: list[int] = []
    for m in CLOSING_RE.finditer(text or ""):
        repo_ref = m.group(1)
        if repo_ref and repo_ref.lower() != repo_full_name.lower():
            continue
        n = int(m.group(2))
        if n not in out:
            out.append(n)
    return out


def _normalize_dev_status(value: Optional[str]) -> str:
    if value == "pr_opened":
        return "in_review"
    return value if value in DEV_STATUSES else "not_started"


def _excerpt(text: Optional[str], limit: int = 500) -> str:
    t = re.sub(r"\s+", " ", str(text or "")).strip()
    return t if len(t) <= limit else t[: limit - 1].rstrip() + "…"


def _percent(num: int, den: int) -> int:
    return round(num * 100 / den) if den else 0


def _login(obj: Any) -> Optional[str]:
    if isinstance(obj, dict):
        v = obj.get("login") or obj.get("username") or obj.get("name")
        return str(v)[:160] if v else None
    return None


# ─────────────────────────────── errors ───────────────────────────────


class GitHubTokenRevokedError(BriefReadyError):
    def __init__(self) -> None:
        # 409 (not 401) so the BriefReady session itself is not treated as signed out by the web client.
        super().__init__(
            "GitHub rejected the stored access token (it was revoked or expired). Reconnect GitHub to continue.",
            status_code=409,
            code="github_token_revoked",
        )


class GitHubRateLimitedError(BriefReadyError):
    def __init__(self, reset_at: Optional[str] = None) -> None:
        msg = "GitHub API rate limit reached. Sync stopped safely"
        msg += f"; try again after {reset_at}." if reset_at else "; try again later."
        super().__init__(msg, status_code=429, code="github_rate_limited")
        self.reset_at = reset_at


class GitHubApiFailure(BriefReadyError):
    def __init__(self, message: str, http_status: Optional[int] = None, code: str = "github_api_error") -> None:
        super().__init__(redact_secrets(message), status_code=502, code=code)
        self.http_status = http_status


class GitHubPermissionError(GitHubApiFailure):
    """GitHub answered 403 (not a rate limit): the token / account lacks the permission for this operation
    (e.g. creating issues in a repository where the connected account only has read access)."""

    def __init__(self, message: str) -> None:
        super().__init__(message, http_status=403, code="github_insufficient_permission")
        self.status_code = 403


# Fallback back-off when GitHub signals a (secondary) rate limit without any reset / retry header.
RATE_LIMIT_FALLBACK_SECONDS = 60


# ─────────────────────────────── API client ───────────────────────────────


class GitHubApiClient:
    """Thin REST wrapper: auth header, one retry for 5xx/timeouts, rate-limit + revoked-token detection."""

    def __init__(self, token: str, timeout: float = 20.0) -> None:
        self._token = token
        self._timeout = timeout
        self._client: Any = None
        self.rate_limit_remaining: Optional[int] = None
        self.rate_limit_reset_at: Optional[str] = None
        self.calls = 0

    def __enter__(self) -> "GitHubApiClient":
        self._client = _http_client(self._timeout)
        enter = getattr(self._client, "__enter__", None)
        if enter is not None:
            self._client = enter() or self._client
        return self

    def __exit__(self, *exc: Any) -> None:
        exit_fn = getattr(self._client, "__exit__", None)
        if exit_fn is not None:
            exit_fn(*exc)

    @staticmethod
    def _headers_of(resp: Any) -> Any:
        return getattr(resp, "headers", None) or {}

    def _track(self, resp: Any) -> None:
        raw = self._headers_of(resp).get("X-RateLimit-Remaining")
        if raw is not None:
            try:
                self.rate_limit_remaining = int(raw)
            except (TypeError, ValueError):
                pass

    def _is_rate_limited(self, resp: Any) -> bool:
        headers = self._headers_of(resp)
        if resp.status_code == 429:
            return True
        if str(headers.get("X-RateLimit-Remaining", "")).strip() == "0":
            return True
        if headers.get("Retry-After"):
            return True
        text = str(getattr(resp, "text", "") or "").lower()
        return "rate limit" in text

    def _reset_at(self, resp: Any) -> str:
        """When GitHub allows the next call: Retry-After (secondary limits) wins, then X-RateLimit-Reset
        (primary limit), else a conservative fixed back-off. Never in the past."""
        headers = self._headers_of(resp)
        now = _now_dt()
        retry_after = headers.get("Retry-After")
        if retry_after is not None:
            try:
                return _iso(now + timedelta(seconds=max(1, int(str(retry_after).strip()))))
            except (TypeError, ValueError):
                pass
        raw = headers.get("X-RateLimit-Reset")
        try:
            if raw:
                reset = datetime.fromtimestamp(int(raw), tz=timezone.utc)
                return _iso(max(reset, now + timedelta(seconds=1)))
        except (TypeError, ValueError, OSError, OverflowError):
            pass
        return _iso(now + timedelta(seconds=RATE_LIMIT_FALLBACK_SECONDS))

    def request(self, method: str, path: str, *, params: Optional[dict] = None, json_body: Any = None) -> Any:
        url = path if path.startswith("http") else f"{GITHUB_API_BASE}{path}"
        headers = {
            "Authorization": f"Bearer {self._token}",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
        }
        kwargs: dict[str, Any] = {"headers": headers}
        if params:
            kwargs["params"] = params
        if json_body is not None:
            kwargs["json"] = json_body
        resp: Any = None
        for attempt in (0, 1):
            try:
                resp = getattr(self._client, method.lower())(url, **kwargs)
            except (httpx.TimeoutException, httpx.TransportError) as exc:
                if attempt == 0:
                    time.sleep(RETRY_BACKOFF_SECONDS)
                    continue
                raise GitHubApiFailure(f"GitHub did not respond ({type(exc).__name__}).") from None
            self.calls += 1
            self._track(resp)
            if resp.status_code >= 500 and attempt == 0:
                time.sleep(RETRY_BACKOFF_SECONDS)
                continue
            break
        if resp.status_code == 401:
            raise GitHubTokenRevokedError()
        if resp.status_code in (403, 429) and self._is_rate_limited(resp):
            self.rate_limit_reset_at = self._reset_at(resp)
            raise GitHubRateLimitedError(self.rate_limit_reset_at)
        return resp

    @staticmethod
    def raise_for_listing(resp: Any, what: str) -> None:
        """Coded errors for a failed read during sync: 403 = missing permission, anything else = API failure."""
        if resp.status_code == 403:
            raise GitHubPermissionError(
                f"GitHub denied access while reading {what} (HTTP 403). The connected account or token lacks "
                "permission for this repository (check repository access and organisation SSO authorisation)."
            )
        if resp.status_code >= 400:
            raise GitHubApiFailure(f"GitHub {what} failed (HTTP {resp.status_code}).", resp.status_code)

    def get_json(self, path: str, *, params: Optional[dict] = None, what: str = "request") -> Any:
        resp = self.request("GET", path, params=params)
        if resp.status_code >= 400:
            raise GitHubApiFailure(f"GitHub {what} failed (HTTP {resp.status_code}).", http_status=resp.status_code)
        return resp.json()

    def has_next_page(self, resp: Any) -> Optional[bool]:
        link = self._headers_of(resp).get("Link") or self._headers_of(resp).get("link")
        if link is None:
            return None
        return 'rel="next"' in str(link)


# ─────────────────────────────── service ───────────────────────────────


class GitHubService:
    def __init__(self, settings: Optional[Settings] = None):
        self.settings = settings or get_settings()

    # ------------------------------------------------------------------ connection

    @property
    def requested_scopes(self) -> str:
        configured = str(getattr(self.settings, "github_oauth_scopes", "") or "").strip()
        return configured if configured in ALLOWED_SCOPE_SETS else DEFAULT_GITHUB_SCOPES

    @property
    def webhook_url(self) -> str:
        return f"{self.settings.backend_url.rstrip('/')}/api/webhooks/github"

    def _connection(self, db: Session, freelancer_id: str) -> Optional[GitHubConnectionRecord]:
        return db.scalars(
            select(GitHubConnectionRecord).where(GitHubConnectionRecord.freelancer_id == freelancer_id)
        ).first()

    def get_status(self, db: Session, freelancer_id: str) -> GitHubConnectionStatusSchema:
        s = self.settings
        webhook_secret = bool(s.github_webhook_secret.strip())
        enc_key = (s.oauth_token_encryption_key or "").strip()
        config_items = [
            GitHubConfigItemSchema(name="GITHUB_CLIENT_ID", required=True, configured=bool(s.github_client_id.strip())),
            GitHubConfigItemSchema(
                name="GITHUB_CLIENT_SECRET", required=True, configured=bool(s.github_client_secret.strip())
            ),
            GitHubConfigItemSchema(
                name="GITHUB_CALLBACK_URL", required=True, configured=bool(s.github_callback_url.strip()),
                value_hint=s.github_callback_url,
            ),
            GitHubConfigItemSchema(
                name="GITHUB_WEBHOOK_SECRET", required=False, configured=webhook_secret, value_hint=self.webhook_url
            ),
            GitHubConfigItemSchema(
                name="OAUTH_TOKEN_ENCRYPTION_KEY", required=False,
                configured=bool(enc_key) and enc_key not in {"replace_with_generated_fernet_key", "placeholder"},
            ),
        ]
        base = dict(
            callback_url=s.github_callback_url,
            webhook_url=self.webhook_url,
            webhook_secret_configured=webhook_secret,
            requested_scopes=self.requested_scopes.split(),
            config_items=config_items,
        )
        if not s.is_github_oauth_configured:
            return GitHubConnectionStatusSchema(
                configured=False, connected=False, status="unconfigured",
                message="GitHub OAuth is not configured. Set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in backend/.env.",
                **base,
            )
        conn = self._connection(db, freelancer_id)
        if conn is None:
            return GitHubConnectionStatusSchema(
                configured=True, connected=False, status="disconnected", message="GitHub is ready to connect.", **base
            )
        common = dict(
            github_login=conn.github_login,
            github_name=conn.github_name,
            granted_scopes=[x for x in re.split(r"[,\s]+", conn.scopes or "") if x],
            last_validated_at=conn.last_validated_at,
            last_error_code=conn.last_error_code,
        )
        if conn.status == "revoked":
            return GitHubConnectionStatusSchema(
                configured=True, connected=False, status="revoked",
                message="GitHub rejected the stored token (revoked or expired). Reconnect GitHub.",
                **common, **base,
            )
        if conn.status != "connected":
            return GitHubConnectionStatusSchema(
                configured=True, connected=False, status="error", message="GitHub connection needs attention.",
                **common, **base,
            )
        return GitHubConnectionStatusSchema(
            configured=True, connected=True, status="connected",
            message=f"Connected to GitHub as @{conn.github_login or 'authorized-user'}.",
            **common, **base,
        )

    def create_auth_url(self, db: Session, *, freelancer_id: str, redirect_after: Optional[str] = None) -> tuple[str, str]:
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
            "scope": self.requested_scopes,
            "state": state_token,
            "allow_signup": "false",
        }
        return f"{GITHUB_AUTH_URL}?{urlencode(params)}", state_token

    def complete_oauth_callback(
        self, db: Session, *, code: str, state: str, ip_address: Optional[str] = None
    ) -> tuple[GitHubConnectionRecord, str]:
        if not self.settings.is_github_oauth_configured:
            raise BriefReadyError("GitHub OAuth is not configured.", status_code=503, code="github_oauth_not_configured")

        state_rec = db.scalars(select(GitHubOAuthStateRecord).where(GitHubOAuthStateRecord.state_token == state)).first()
        if state_rec is None or state_rec.used_at is not None:
            raise AuthorizationError("Invalid or already used GitHub OAuth state token.", code="github_oauth_state_invalid")
        now = _now_dt()
        # Single use: burn the state before anything else, even when it turns out to be expired.
        state_rec.used_at = _iso(now)
        db.commit()
        if _parse_iso(state_rec.expires_at) <= now:
            raise AuthorizationError("GitHub OAuth sign-in state expired. Please retry.", code="github_oauth_state_expired")

        try:
            with _http_client(15.0) as client:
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
                    raise BriefReadyError("GitHub refused the OAuth authorization code.", status_code=502, code="github_oauth_failed")
                token_data = token_resp.json() or {}
                access_token = token_data.get("access_token")
                if not access_token:
                    raise BriefReadyError(
                        "GitHub token response did not include an access token.", status_code=502, code="github_oauth_failed"
                    )
                user_resp = client.get(
                    f"{GITHUB_API_BASE}/user",
                    headers={"Authorization": f"Bearer {access_token}", "Accept": "application/vnd.github+json"},
                )
                gh_login = gh_name = None
                if user_resp.status_code == 200:
                    ujson = user_resp.json() or {}
                    gh_login = ujson.get("login")
                    gh_name = ujson.get("name")
        except (httpx.TimeoutException, httpx.TransportError):
            raise BriefReadyError("GitHub did not respond during sign-in.", status_code=502, code="github_oauth_failed") from None

        now_iso = _iso(now)
        enc_tok = encrypt_secret(access_token)
        scopes = str(token_data.get("scope") or self.requested_scopes)
        conn = self._connection(db, state_rec.freelancer_id)
        if conn is None:
            conn = GitHubConnectionRecord(
                id=_uid("ghc"),
                freelancer_id=state_rec.freelancer_id,
                github_login=gh_login,
                github_name=gh_name,
                encrypted_access_token=enc_tok,
                scopes=scopes,
                status="connected",
                last_validated_at=now_iso,
                last_error_code=None,
                created_at=now_iso,
                updated_at=now_iso,
            )
            db.add(conn)
        else:
            conn.github_login = gh_login or conn.github_login
            conn.github_name = gh_name or conn.github_name
            conn.encrypted_access_token = enc_tok
            conn.scopes = scopes
            conn.status = "connected"
            conn.last_validated_at = now_iso
            conn.last_error_code = None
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
        """Disconnect the GitHub ACCOUNT: delete the encrypted token. Repository mappings and history are kept."""
        conn = self._connection(db, freelancer_id)
        if conn is None:
            return
        try:
            token = decrypt_secret(conn.encrypted_access_token)
        except ValueError:
            token = ""
        if token and self.settings.is_github_oauth_configured:
            # Best effort: revoke this token at GitHub too (only this token, not other grants). Failures never block the local disconnect.
            try:
                with _http_client(10.0) as client:
                    client.request(
                        "DELETE",
                        f"{GITHUB_API_BASE}/applications/{self.settings.github_client_id.strip()}/token",
                        auth=(self.settings.github_client_id.strip(), self.settings.github_client_secret.strip()),
                        json={"access_token": token},
                        headers={"Accept": "application/vnd.github+json"},
                    )
            except Exception as exc:  # noqa: BLE001 - revocation is optional
                logger.info("GitHub grant revocation skipped: %s", redact_secrets(type(exc).__name__))
        log_security_event(
            db,
            event_type="github_oauth_disconnected",
            actor_type="freelancer",
            freelancer_id=freelancer_id,
            resource_type="github_oauth",
            resource_id=conn.id,
            detail="Disconnected GitHub account and deleted the encrypted token.",
            ip_address=ip_address,
        )
        db.delete(conn)
        db.commit()

    def _get_token(self, db: Session, freelancer_id: str) -> str:
        conn = self._connection(db, freelancer_id)
        if conn is None:
            raise BriefReadyError("Connect your GitHub account first.", status_code=400, code="github_not_connected")
        if conn.status == "revoked":
            raise GitHubTokenRevokedError()
        if conn.status != "connected":
            raise BriefReadyError("Connect your GitHub account first.", status_code=400, code="github_not_connected")
        try:
            return decrypt_secret(conn.encrypted_access_token)
        except ValueError:
            # Unusable token (e.g. the encryption key changed): report it like a revoked token so the status
            # endpoint and UI offer "Reconnect" instead of claiming the account is still connected.
            self._mark_revoked(db, freelancer_id,
                               detail="The stored GitHub token cannot be decrypted; connection marked revoked.")
            raise BriefReadyError(
                "The stored GitHub token cannot be decrypted. Reconnect GitHub.", status_code=409, code="github_token_revoked"
            ) from None

    def _mark_revoked(self, db: Session, freelancer_id: str, *, detail: Optional[str] = None) -> None:
        conn = self._connection(db, freelancer_id)
        if conn is None:
            return
        now = _now_iso()
        conn.status = "revoked"
        conn.last_error_code = "github_token_revoked"
        conn.updated_at = now
        log_security_event(
            db,
            event_type="github_token_revoked",
            actor_type="system",
            freelancer_id=freelancer_id,
            resource_type="github_oauth",
            resource_id=conn.id,
            detail=detail or "GitHub returned 401 for the stored token; connection marked revoked.",
        )
        db.commit()

    def _mark_validated(self, db: Session, freelancer_id: str) -> None:
        conn = self._connection(db, freelancer_id)
        if conn is not None:
            conn.last_validated_at = _now_iso()
            conn.last_error_code = None

    @contextmanager
    def _api(self, db: Session, freelancer_id: str) -> Iterator[GitHubApiClient]:
        token = self._get_token(db, freelancer_id)
        try:
            with GitHubApiClient(token) as api:
                yield api
        except GitHubTokenRevokedError:
            db.rollback()
            self._mark_revoked(db, freelancer_id)
            raise

    # ------------------------------------------------------------------ repositories

    def list_repositories(
        self, db: Session, freelancer_id: str, *, query: str = "", page: int = 1
    ) -> list[GitHubRepoSummarySchema]:
        q = (query or "").strip().lower()
        data: list = []
        with self._api(db, freelancer_id) as api:
            # A name search filters locally, so it must look past the first 100 (most recently updated)
            # repositories; listing without a query reads one page.
            first = max(1, page)
            for pg in range(first, first + (REPO_SEARCH_MAX_PAGES if q else 1)):
                resp = api.request(
                    "GET",
                    "/user/repos",
                    params={"per_page": REPO_PAGE_SIZE, "sort": "updated", "page": pg,
                            "affiliation": "owner,collaborator,organization_member"},
                )
                if resp.status_code >= 400:
                    raise GitHubApiFailure(f"GitHub repository lookup failed (HTTP {resp.status_code}).",
                                           resp.status_code, code="github_repos_failed")
                chunk = resp.json()
                chunk = chunk if isinstance(chunk, list) else []
                data.extend(chunk)
                if len(chunk) < REPO_PAGE_SIZE or api.has_next_page(resp) is False:
                    break
        self._mark_validated(db, freelancer_id)
        db.commit()
        repos: list[GitHubRepoSummarySchema] = []
        for item in data:
            if not isinstance(item, dict):
                continue
            full = str(item.get("full_name", ""))
            if q and q not in full.lower():
                continue
            repos.append(
                GitHubRepoSummarySchema(
                    id=str(item.get("id", "")),
                    name=str(item.get("name", "")),
                    full_name=full,
                    owner=str((item.get("owner") or {}).get("login", "")),
                    private=bool(item.get("private", False)),
                    default_branch=str(item.get("default_branch") or "main"),
                    html_url=str(item.get("html_url", "")),
                )
            )
        return repos

    @staticmethod
    def _repo_map(db: Session, brief_id: str) -> Optional[GitHubRepositoryMappingRecord]:
        return db.scalars(
            select(GitHubRepositoryMappingRecord).where(GitHubRepositoryMappingRecord.brief_id == brief_id)
        ).first()

    def _require_repo(self, db: Session, brief: BriefRecord) -> GitHubRepositoryMappingRecord:
        rm = self._repo_map(db, brief.id)
        if rm is None:
            raise BriefReadyError("Select a GitHub repository for this project first.", status_code=400,
                                  code="github_repo_not_selected")
        return rm

    @staticmethod
    def _repo_schema(rm: GitHubRepositoryMappingRecord) -> GitHubRepoMappingDetailSchema:
        return GitHubRepoMappingDetailSchema(
            id=rm.id,
            brief_id=rm.brief_id,
            repo_id=rm.repo_id,
            repo_owner=rm.repo_owner,
            repo_name=rm.repo_name,
            full_name=rm.full_name,
            default_branch=rm.default_branch,
            html_url=rm.html_url,
            is_private=bool(rm.is_private),
            webhook_configured=bool(rm.webhook_configured),
            last_synced_at=rm.last_synced_at,
            last_sync_status=rm.last_sync_status,
            last_sync_error=rm.last_sync_error,
            updated_at=rm.updated_at,
        )

    def select_repository(
        self,
        db: Session,
        *,
        brief: BriefRecord,
        freelancer_id: str,
        payload: SelectGitHubRepoRequest,
        actor: Optional[str] = None,
        ip_address: Optional[str] = None,
    ) -> GitHubRepoMappingDetailSchema:
        owner, name = payload.repo_owner.strip(), payload.repo_name.strip()
        if not re.fullmatch(r"[A-Za-z0-9_.-]+", owner) or not re.fullmatch(r"[A-Za-z0-9_.-]+", name):
            raise BriefReadyError("Invalid repository name.", status_code=422, code="validation_error")
        full_name = f"{owner}/{name}"
        with self._api(db, freelancer_id) as api:
            resp = api.request("GET", f"/repos/{full_name}")
        if resp.status_code >= 400:
            raise BriefReadyError(
                f"GitHub could not access repository '{full_name}' (HTTP {resp.status_code}). "
                "Check that the connected account can read it.",
                status_code=403 if resp.status_code == 403 else 404,
                code="github_repo_inaccessible",
            )
        repo_json = resp.json() or {}
        perms = repo_json.get("permissions")
        if isinstance(perms, dict) and not (perms.get("pull") or perms.get("push") or perms.get("admin")):
            raise BriefReadyError(
                f"The connected GitHub account has no read permission on '{full_name}'.",
                status_code=403,
                code="github_repo_inaccessible",
            )
        now = _now_iso()
        new_full = str(repo_json.get("full_name") or full_name)
        mapping = self._repo_map(db, brief.id)
        previous = mapping.full_name if mapping else None
        if mapping is None:
            mapping = GitHubRepositoryMappingRecord(
                id=_uid("ghrep"), brief_id=brief.id, freelancer_id=freelancer_id, created_at=now,
                repo_owner=owner, repo_name=name, full_name=new_full,
            )
            db.add(mapping)
        mapping.repo_id = str(repo_json.get("id") or payload.repo_id or mapping.repo_id or "")
        mapping.repo_owner = str((repo_json.get("owner") or {}).get("login") or owner)
        mapping.repo_name = str(repo_json.get("name") or name)
        mapping.full_name = new_full
        mapping.default_branch = str(repo_json.get("default_branch") or payload.default_branch or "main")
        mapping.html_url = str(repo_json.get("html_url") or f"https://github.com/{new_full}")
        mapping.is_private = bool(repo_json.get("private", False))
        mapping.webhook_configured = bool(self.settings.github_webhook_secret.strip())
        mapping.updated_at = now
        if previous is None or previous.lower() != new_full.lower():
            # Switching repositories keeps all history: mappings/links stay scoped to their repo_full_name.
            mapping.last_synced_at = None
            mapping.last_sync_status = None
            mapping.last_sync_error = None
            self._trace(db, brief.id, None, None, "repo_selected" if previous is None else "repo_switched",
                        previous, new_full, actor, None)
        self._mark_validated(db, freelancer_id)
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
        db.flush()
        self._refresh_dev_statuses(db, brief, mapping.full_name, actor="system")
        db.commit()
        db.refresh(mapping)
        return self._repo_schema(mapping)

    def disconnect_repository(
        self, db: Session, *, brief: BriefRecord, freelancer_id: str, actor: Optional[str] = None,
        ip_address: Optional[str] = None,
    ) -> None:
        """Unmap the repository from the brief. Issue mappings, links and history are kept (scoped by repo name)."""
        rm = self._repo_map(db, brief.id)
        if rm is None:
            return
        self._trace(db, brief.id, None, None, "repo_disconnected", rm.full_name, None, actor, None)
        log_security_event(
            db,
            event_type="github_repo_disconnected",
            actor_type="freelancer",
            freelancer_id=freelancer_id,
            resource_type="brief",
            resource_id=brief.id,
            detail=f"Disconnected repository {rm.full_name} from brief {brief.id} (history kept).",
            ip_address=ip_address,
        )
        db.delete(rm)
        db.commit()

    # ------------------------------------------------------------------ issues

    @staticmethod
    def _issue_summary(item: dict, linked: dict[int, tuple[str, str]]) -> GitHubIssueSummarySchema:
        number = int(item.get("number") or 0)
        link = linked.get(number)
        return GitHubIssueSummarySchema(
            id=str(item.get("id")) if item.get("id") is not None else None,
            number=number,
            title=str(item.get("title") or "")[:360],
            body_excerpt=_excerpt(item.get("body"), 300),
            labels=[str(lb.get("name")) for lb in item.get("labels") or [] if isinstance(lb, dict) and lb.get("name")],
            assignee=_login(item.get("assignee")),
            author=_login(item.get("user")),
            state=str(item.get("state") or "open"),
            created_at=item.get("created_at"),
            updated_at=item.get("updated_at"),
            url=str(item.get("html_url") or ""),
            linked_requirement_id=link[0] if link else None,
            linked_requirement_code=link[1] if link else None,
        )

    def _active_mappings(self, db: Session, brief_id: str, repo_full: str) -> list[GitHubIssueMappingRecord]:
        return list(
            db.scalars(
                select(GitHubIssueMappingRecord).where(
                    GitHubIssueMappingRecord.brief_id == brief_id,
                    func.lower(GitHubIssueMappingRecord.repo_full_name) == repo_full.lower(),
                    GitHubIssueMappingRecord.mapping_status == "active",
                )
            ).all()
        )

    def list_issues(
        self,
        db: Session,
        *,
        brief: BriefRecord,
        freelancer_id: str,
        state: str = "open",
        query: str = "",
        page: int = 1,
        per_page: int = 20,
    ) -> GitHubIssueListResponse:
        rm = self._require_repo(db, brief)
        state = state if state in {"open", "closed", "all"} else "open"
        page = max(1, min(page, 100))
        per_page = max(5, min(per_page, 50))
        q = re.sub(r"[\r\n\t]+", " ", (query or "")).strip()[:200]
        linked = {m.github_issue_number: (m.requirement_id, m.requirement_code) for m in self._active_mappings(db, brief.id, rm.full_name)}
        items: list[GitHubIssueSummarySchema] = []
        has_next = False
        total: Optional[int] = None
        with self._api(db, freelancer_id) as api:
            num_match = re.fullmatch(r"#?(\d{1,9})", q)
            if num_match:
                resp = api.request("GET", f"/repos/{rm.full_name}/issues/{int(num_match.group(1))}")
                if resp.status_code == 200:
                    data = resp.json() or {}
                    if isinstance(data, dict) and "pull_request" not in data:
                        if state == "all" or str(data.get("state")) == state:
                            items.append(self._issue_summary(data, linked))
                elif resp.status_code not in (404, 410):
                    raise GitHubApiFailure(f"GitHub issue lookup failed (HTTP {resp.status_code}).", resp.status_code)
                total = len(items)
            elif q:
                # Strip search qualifiers (e.g. "repo:other/repo") so the search stays inside the selected repository.
                terms = " ".join(t for t in q.split() if ":" not in t)
                state_q = "" if state == "all" else f" state:{state}"
                resp = api.request(
                    "GET",
                    "/search/issues",
                    params={"q": f"repo:{rm.full_name} is:issue{state_q} {terms}".strip(), "per_page": per_page,
                            "page": page, "sort": "updated", "order": "desc"},
                )
                if resp.status_code >= 400:
                    raise GitHubApiFailure(f"GitHub issue search failed (HTTP {resp.status_code}).", resp.status_code)
                data = resp.json() or {}
                total = int(data.get("total_count") or 0)
                for it in data.get("items") or []:
                    if isinstance(it, dict) and "pull_request" not in it:
                        items.append(self._issue_summary(it, linked))
                has_next = page * per_page < total
            else:
                resp = api.request(
                    "GET",
                    f"/repos/{rm.full_name}/issues",
                    params={"state": state, "per_page": per_page, "page": page, "sort": "updated", "direction": "desc"},
                )
                if resp.status_code >= 400:
                    raise GitHubApiFailure(f"GitHub issue listing failed (HTTP {resp.status_code}).", resp.status_code)
                data = resp.json() or []
                raw = [it for it in data if isinstance(it, dict)]
                # The /issues endpoint also returns pull requests; they are never shown as issues.
                items = [self._issue_summary(it, linked) for it in raw if "pull_request" not in it]
                nxt = api.has_next_page(resp)
                has_next = nxt if nxt is not None else len(raw) >= per_page
        return GitHubIssueListResponse(
            repo_full_name=rm.full_name, state=state, query=q, page=page, per_page=per_page,
            has_next=has_next, total_count=total, items=items,
        )

    @staticmethod
    def _apply_issue_fields(mapping: GitHubIssueMappingRecord, data: dict) -> None:
        if data.get("id") is not None:
            mapping.github_issue_id = str(data.get("id"))[:40]
        if data.get("title"):
            mapping.issue_title = str(data["title"])[:360]
        if data.get("html_url"):
            mapping.github_issue_url = str(data["html_url"])[:500]
        if data.get("state"):
            mapping.issue_state = str(data["state"])[:32]
        if "body" in data:
            mapping.issue_body_excerpt = _excerpt(data.get("body"), 500)
        if "labels" in data:
            mapping.issue_labels_json = [
                str(lb.get("name"))[:80] for lb in data.get("labels") or [] if isinstance(lb, dict) and lb.get("name")
            ]
        if "assignee" in data:
            mapping.issue_assignee = _login(data.get("assignee"))
        if data.get("created_at"):
            mapping.issue_created_at = str(data["created_at"])
        if data.get("updated_at"):
            mapping.issue_updated_at = str(data["updated_at"])

    def _approved_requirement(self, brief: BriefRecord, requirement_id: str) -> RequirementRecord:
        req = next((r for r in brief.requirements if r.id == requirement_id), None)
        if req is None:
            raise EntityNotFoundError("Requirement", requirement_id)
        if req.category != "confirmed":
            raise BriefReadyError(
                "Only approved (confirmed) requirements can be traced to GitHub.",
                status_code=409,
                code="github_requirement_not_approved",
            )
        return req

    @staticmethod
    def _approved(brief: BriefRecord) -> list[RequirementRecord]:
        return [r for r in brief.requirements if r.category == "confirmed"]

    def _carry_acceptance(self, db: Session, brief_id: str, requirement_id: str, mapping: GitHubIssueMappingRecord) -> None:
        """Acceptance belongs to the requirement: carry the latest recorded value onto a new mapping."""
        prev = db.scalars(
            select(GitHubIssueMappingRecord)
            .where(
                GitHubIssueMappingRecord.brief_id == brief_id,
                GitHubIssueMappingRecord.requirement_id == requirement_id,
                GitHubIssueMappingRecord.acceptance_updated_at.is_not(None),
            )
            .order_by(GitHubIssueMappingRecord.acceptance_updated_at.desc())
        ).first()
        if prev is not None:
            mapping.acceptance_status = prev.acceptance_status
            mapping.acceptance_note = prev.acceptance_note
            mapping.accepted_by = prev.accepted_by
            mapping.acceptance_updated_at = prev.acceptance_updated_at

    def _new_mapping(
        self, db: Session, *, brief: BriefRecord, req: RequirementRecord, repo_full: str, data: dict,
        link_source: str, actor: Optional[str],
    ) -> GitHubIssueMappingRecord:
        now = _now_iso()
        mapping = GitHubIssueMappingRecord(
            id=_uid("ghi"),
            brief_id=brief.id,
            requirement_id=req.id,
            requirement_code=_req_code(req),
            repo_full_name=repo_full,
            github_issue_number=int(data["number"]),
            github_issue_url=str(data.get("html_url") or f"https://github.com/{repo_full}/issues/{data['number']}"),
            issue_title=str(data.get("title") or f"{_req_code(req)}: {req.title}")[:360],
            issue_state=str(data.get("state") or "open"),
            dev_status="not_started",
            linked_commits_json=[],
            linked_prs_json=[],
            issue_labels_json=[],
            potential_out_of_scope=False,
            link_source=link_source,
            mapping_status="active",
            mapped_by=actor,
            acceptance_status="not_tested",
            last_synced_at=now,
            created_at=now,
            updated_at=now,
        )
        self._apply_issue_fields(mapping, data)
        self._carry_acceptance(db, brief.id, req.id, mapping)
        db.add(mapping)
        return mapping

    def _fetch_issue(self, api: GitHubApiClient, repo_full: str, number: int) -> dict:
        resp = api.request("GET", f"/repos/{repo_full}/issues/{number}")
        if resp.status_code in (404, 410):
            raise BriefReadyError(
                f"Issue #{number} was not found in {repo_full}.", status_code=404, code="github_issue_not_found"
            )
        if resp.status_code >= 400:
            raise GitHubApiFailure(f"GitHub issue lookup failed (HTTP {resp.status_code}).", resp.status_code)
        data = resp.json() or {}
        if "pull_request" in data:
            raise BriefReadyError(
                f"#{number} is a pull request, not an issue.", status_code=400, code="github_issue_is_pull_request"
            )
        data.setdefault("number", number)
        return data

    def link_issue(
        self, db: Session, *, brief: BriefRecord, freelancer_id: str, requirement_id: str,
        payload: LinkIssueRequest, actor: Optional[str],
    ) -> GitHubRequirementDetailSchema:
        req = self._approved_requirement(brief, requirement_id)
        rm = self._require_repo(db, brief)
        number = payload.issue_number
        with self._api(db, freelancer_id) as api:
            data = self._fetch_issue(api, rm.full_name, number)
        active = self._active_mappings(db, brief.id, rm.full_name)
        current = next((m for m in active if m.requirement_id == req.id), None)
        if current is not None and current.github_issue_number == number:
            self._apply_issue_fields(current, data)
            current.last_synced_at = current.updated_at = _now_iso()
            db.commit()
            return self.get_requirement_detail(db, brief, req.id)
        if current is not None and not payload.replace_existing:
            raise ConflictError(
                f"{_req_code(req)} is already mapped to issue #{current.github_issue_number}. Choose 'change mapping' to replace it.",
                code="github_requirement_already_mapped",
            )
        other = next((m for m in active if m.github_issue_number == number and m.requirement_id != req.id), None)
        if other is not None and not payload.replace_existing:
            raise ConflictError(
                f"Issue #{number} is already mapped to {other.requirement_code}. Choose 'change mapping' to move it.",
                code="github_issue_already_mapped",
            )
        now = _now_iso()
        if other is not None:
            other.mapping_status = "removed"
            other.updated_at = now
            self._trace(db, brief.id, other.requirement_id, other.id, "issue_unlinked", f"#{number}", None, actor,
                        f"Issue moved to {_req_code(req)}.")
        if current is not None:
            current.mapping_status = "removed"
            current.updated_at = now
        mapping = self._new_mapping(db, brief=brief, req=req, repo_full=rm.full_name, data=data, link_source="manual", actor=actor)
        if current is not None:
            self._trace(db, brief.id, req.id, mapping.id, "issue_changed", f"#{current.github_issue_number}", f"#{number}",
                        actor, payload.note)
        else:
            self._trace(db, brief.id, req.id, mapping.id, "issue_linked", None, f"#{number}", actor, payload.note)
        db.flush()
        self._refresh_dev_statuses(db, brief, rm.full_name, actor=actor or "freelancer")
        db.commit()
        return self.get_requirement_detail(db, brief, req.id)

    def unlink_issue(
        self, db: Session, *, brief: BriefRecord, requirement_id: str, actor: Optional[str], note: Optional[str] = None
    ) -> GitHubRequirementDetailSchema:
        req = self._approved_requirement(brief, requirement_id)
        rm = self._require_repo(db, brief)
        current = next((m for m in self._active_mappings(db, brief.id, rm.full_name) if m.requirement_id == req.id), None)
        if current is None:
            raise BriefReadyError(f"{_req_code(req)} has no linked issue in {rm.full_name}.", status_code=404,
                                  code="github_mapping_not_found")
        current.mapping_status = "removed"
        current.updated_at = _now_iso()
        self._trace(db, brief.id, req.id, current.id, "issue_unlinked", f"#{current.github_issue_number}", None, actor, note)
        db.flush()
        self._refresh_dev_statuses(db, brief, rm.full_name, actor=actor or "freelancer")
        db.commit()
        return self.get_requirement_detail(db, brief, req.id)

    def _acceptance_lines(self, db: Session, brief_id: str, requirement_id: str) -> list[str]:
        tests = db.scalars(
            select(AcceptanceTestRecord)
            .where(AcceptanceTestRecord.brief_id == brief_id, AcceptanceTestRecord.requirement_id == requirement_id)
            .order_by(AcceptanceTestRecord.created_at)
        ).all()
        return [
            f"- **Given** {t.given_clause}, **When** {t.when_clause}, **Then** {t.then_clause}"
            for t in tests
            if t.test_status != "needs_clarification"
        ]

    def build_issue_payload(self, db: Session, brief: BriefRecord, req: RequirementRecord) -> dict:
        code = _req_code(req)
        ac = self._acceptance_lines(db, brief.id, req.id)
        body = [
            "## Description",
            (req.explanation or req.title).strip(),
            "",
            "## BriefReady Requirement ID",
            f"`{code}`",
            "",
            "## Acceptance Criteria",
            *(ac or ["_No approved acceptance criteria recorded yet._"]),
            "",
            "## Project reference",
            f"{brief.name} (BriefReady project `{brief.id}`)",
            "",
            "---",
            f"_Reference `{code}` in pull request titles, descriptions, branch names or commit messages "
            f"(for example `Implements {code}`) so BriefReady can trace development. Merging code does not mark "
            "this requirement as accepted._",
        ]
        return {"title": f"{code}: {req.title}"[:256], "body": "\n".join(body)}

    @staticmethod
    def _lock_for(key: str) -> threading.Lock:
        with _create_locks_guard:
            return _create_locks.setdefault(key, threading.Lock())

    def _create_issue_for(
        self, db: Session, api: GitHubApiClient, brief: BriefRecord, req: RequirementRecord, repo_full: str,
        actor: Optional[str],
    ) -> tuple[GitHubIssueMappingRecord, bool]:
        existing = next((m for m in self._active_mappings(db, brief.id, repo_full) if m.requirement_id == req.id), None)
        if existing is not None:
            return existing, False  # idempotent: never create a second issue for an actively mapped requirement
        resp = api.request("POST", f"/repos/{repo_full}/issues", json_body=self.build_issue_payload(db, brief, req))
        if resp.status_code == 403:
            raise GitHubPermissionError(
                f"GitHub refused to create an issue for {_req_code(req)} in {repo_full} (HTTP 403): the connected "
                "account does not have write (triage) access to this repository's issues. Ask the repository owner "
                "for write access or link an existing issue instead."
            )
        if resp.status_code >= 400:
            hint = " Issues may be disabled for this repository." if resp.status_code == 410 else ""
            raise GitHubApiFailure(
                f"GitHub rejected issue creation for {_req_code(req)} (HTTP {resp.status_code}).{hint}",
                resp.status_code,
                code="github_issue_create_failed",
            )
        data = resp.json() or {}
        if not data.get("number"):
            raise GitHubApiFailure("GitHub did not return the created issue number.", code="github_issue_create_failed")
        mapping = self._new_mapping(db, brief=brief, req=req, repo_full=repo_full, data=data, link_source="created", actor=actor)
        self._trace(db, brief.id, req.id, mapping.id, "issue_created", None, f"#{mapping.github_issue_number}", actor, None)
        db.commit()  # persist immediately so a later failure can never cause a duplicate issue on retry
        return mapping, True

    def create_issue_for_requirement(
        self, db: Session, *, brief: BriefRecord, freelancer_id: str, requirement_id: str, actor: Optional[str]
    ) -> tuple[GitHubRequirementDetailSchema, bool]:
        req = self._approved_requirement(brief, requirement_id)
        rm = self._require_repo(db, brief)
        with self._lock_for(f"{brief.id}:{req.id}"):
            with self._api(db, freelancer_id) as api:
                _mapping, created = self._create_issue_for(db, api, brief, req, rm.full_name, actor)
        if created:
            self._refresh_dev_statuses(db, brief, rm.full_name, actor=actor or "freelancer")
            db.commit()
        return self.get_requirement_detail(db, brief, req.id), created

    def push_confirmed_requirements(
        self, db: Session, *, brief: BriefRecord, freelancer_id: str, actor: Optional[str] = None,
        ip_address: Optional[str] = None,
    ) -> GitHubTraceabilityDashboardSchema:
        rm = self._require_repo(db, brief)
        approved = self._approved(brief)
        if not approved:
            raise BriefReadyError("Approve or confirm at least one requirement before pushing to GitHub.",
                                  status_code=400, code="no_confirmed_requirements")
        created = 0
        failure: Optional[BriefReadyError] = None
        with self._lock_for(f"{brief.id}:bulk"):
            with self._api(db, freelancer_id) as api:
                for req in approved:
                    try:
                        with self._lock_for(f"{brief.id}:{req.id}"):
                            _m, was_created = self._create_issue_for(db, api, brief, req, rm.full_name, actor)
                    except (GitHubApiFailure, GitHubRateLimitedError) as exc:
                        failure = exc
                        break
                    created += int(was_created)
        log_security_event(
            db,
            event_type="github_issues_pushed",
            actor_type="freelancer",
            freelancer_id=freelancer_id,
            resource_type="brief",
            resource_id=brief.id,
            detail=f"Pushed {created} new GitHub issue(s) to {rm.full_name}.",
            ip_address=ip_address,
        )
        self._refresh_dev_statuses(db, brief, rm.full_name, actor=actor or "freelancer")
        db.commit()
        if failure is not None:
            failure.message = f"{failure.message} {created} issue(s) were created before the failure."
            raise failure
        return self.get_dashboard(db, brief)

    # ------------------------------------------------------------------ acceptance

    def update_acceptance(
        self, db: Session, *, brief: BriefRecord, requirement_id: str, payload: AcceptanceUpdateRequest,
        actor: Optional[str],
    ) -> GitHubRequirementDetailSchema:
        req = self._approved_requirement(brief, requirement_id)
        rm = self._require_repo(db, brief)
        mapping = next((m for m in self._active_mappings(db, brief.id, rm.full_name) if m.requirement_id == req.id), None)
        if mapping is None:
            raise BriefReadyError(
                f"Link an issue to {_req_code(req)} before recording acceptance.", status_code=409,
                code="github_mapping_required",
            )
        note = (payload.note or "").strip() or None
        if mapping.acceptance_status == payload.status and (mapping.acceptance_note or None) == note:
            return self.get_requirement_detail(db, brief, req.id)
        previous = mapping.acceptance_status
        now = _now_iso()
        mapping.acceptance_status = payload.status
        mapping.acceptance_note = note
        mapping.accepted_by = actor
        mapping.acceptance_updated_at = now
        mapping.updated_at = now
        self._trace(db, brief.id, req.id, mapping.id, "acceptance_changed", previous, payload.status, actor, note)
        db.commit()
        return self.get_requirement_detail(db, brief, req.id)

    # ------------------------------------------------------------------ work-item links

    @staticmethod
    def _pr_fields(pr: dict) -> dict:
        merged = bool(pr.get("merged") or pr.get("merged_at"))
        return {
            "title": str(pr.get("title") or "")[:400],
            "url": str(pr.get("html_url") or "")[:500],
            "state": "merged" if merged else str(pr.get("state") or "open")[:24],
            "is_draft": bool(pr.get("draft", False)),
            "merged": merged,
            "merged_at": pr.get("merged_at"),
            "author": _login(pr.get("user")),
            "head_branch": (str((pr.get("head") or {}).get("ref") or "")[:255] or None),
            "source_updated_at": pr.get("updated_at"),
        }

    @staticmethod
    def _commit_from_rest(cm: dict) -> dict:
        commit = cm.get("commit") or {}
        return {
            "sha": str(cm.get("sha") or ""),
            "message": str(commit.get("message") or ""),
            "url": str(cm.get("html_url") or ""),
            "author": _login(cm.get("author")) or _login(commit.get("author")),
            "date": (commit.get("committer") or {}).get("date") or (commit.get("author") or {}).get("date"),
            "branch": None,
        }

    @staticmethod
    def _commit_from_push(cm: dict, branch: Optional[str]) -> dict:
        return {
            "sha": str(cm.get("id") or ""),
            "message": str(cm.get("message") or ""),
            "url": str(cm.get("url") or ""),
            "author": _login(cm.get("author")),
            "date": cm.get("timestamp"),
            "branch": branch,
        }

    def _links_for(self, db: Session, brief_id: str, repo_full: str, kind: str, external_id: str) -> list[GitHubWorkItemLinkRecord]:
        return list(
            db.scalars(
                select(GitHubWorkItemLinkRecord).where(
                    GitHubWorkItemLinkRecord.brief_id == brief_id,
                    func.lower(GitHubWorkItemLinkRecord.repo_full_name) == repo_full.lower(),
                    GitHubWorkItemLinkRecord.kind == kind,
                    GitHubWorkItemLinkRecord.external_id == external_id,
                )
            ).all()
        )

    def _upsert_link(
        self, db: Session, *, brief_id: str, repo_full: str, kind: str, external_id: str,
        existing: list[GitHubWorkItemLinkRecord], requirement: Optional[RequirementRecord], code: Optional[str],
        source: str, fields: dict, actor: str, manual: bool = False,
    ) -> bool:
        """Create or refresh one (brief, requirement, kind, external_id) link. Returns True when a row was created."""
        rid = requirement.id if requirement is not None else None
        row = next((x for x in existing if x.requirement_id == rid), None)
        now = _now_iso()
        target_status = "linked" if requirement is not None else "needs_review"
        if row is None:
            row = GitHubWorkItemLinkRecord(
                id=_uid("ghl"), brief_id=brief_id, requirement_id=rid,
                requirement_code=(_req_code(requirement) if requirement is not None else code),
                repo_full_name=repo_full, kind=kind, external_id=external_id,
                link_source=source, link_status=target_status, linked_by=actor, created_at=now, updated_at=now,
            )
            for k, v in fields.items():
                setattr(row, k, v)
            db.add(row)
            existing.append(row)
            if requirement is not None:
                display = f"#{external_id}" if kind == "pull_request" else external_id[:7]
                self._trace(db, brief_id, rid, None, "pr_linked" if kind == "pull_request" else "commit_linked",
                            None, display, actor, "manual link" if manual else f"via {source}")
            return True
        for k, v in fields.items():
            setattr(row, k, v)
        if requirement is None and code:
            row.requirement_code = code
        system_dismissed = row.link_status == "dismissed" and (row.linked_by or "").startswith("system")
        if manual or system_dismissed:
            if row.link_status != target_status:
                row.link_status = target_status
                row.linked_by = actor
                if manual:
                    row.link_source = "manual"
                if requirement is not None:
                    display = f"#{external_id}" if kind == "pull_request" else external_id[:7]
                    self._trace(db, brief_id, rid, None, "pr_linked" if kind == "pull_request" else "commit_linked",
                                None, display, actor, "relinked")
        row.updated_at = now
        return False

    def _ingest_pr(
        self, db: Session, *, brief: BriefRecord, repo_full: str, pr: dict, by_num: dict[int, RequirementRecord],
        by_id: dict[str, RequirementRecord], issue_to_req: dict[int, str], actor: str,
    ) -> dict:
        """Associate one PR with requirements by explicit code or closing-keyword issue relationship."""
        result = {"created": 0, "matched_codes": [], "unknown_codes": [], "stale": False}
        number = pr.get("number")
        if not isinstance(number, int):
            return result
        ext = str(number)
        existing = self._links_for(db, brief.id, repo_full, "pull_request", ext)
        fields = self._pr_fields(pr)
        new_ts = _safe_parse(fields["source_updated_at"])
        for row in existing:
            old_ts = _safe_parse(row.source_updated_at)
            if new_ts is not None and old_ts is not None and new_ts < old_ts:
                result["stale"] = True  # out-of-order delivery: never overwrite newer state with older payloads
                return result
        title, body = str(pr.get("title") or ""), str(pr.get("body") or "")
        head = str((pr.get("head") or {}).get("ref") or "")
        targets: dict[str, tuple[RequirementRecord, str]] = {}
        unknown: list[str] = []
        for n in extract_requirement_numbers(f"{title}\n{body}\n{head}"):
            req = by_num.get(n)
            if req is not None:
                targets.setdefault(req.id, (req, "reference"))
            else:
                unknown.append(_canonical_code(n))
        for issue_no in extract_closing_issue_numbers(f"{title}\n{body}", repo_full):
            rid = issue_to_req.get(issue_no)
            if rid and rid in by_id:
                targets.setdefault(rid, (by_id[rid], "native_issue"))
        for _rid, (req, source) in targets.items():
            if self._upsert_link(db, brief_id=brief.id, repo_full=repo_full, kind="pull_request", external_id=ext,
                                 existing=existing, requirement=req, code=None, source=source, fields=fields, actor=actor):
                result["created"] += 1
            result["matched_codes"].append(_req_code(req))
        if unknown:
            if self._upsert_link(db, brief_id=brief.id, repo_full=repo_full, kind="pull_request", external_id=ext,
                                 existing=existing, requirement=None, code=", ".join(unknown)[:24], source="reference",
                                 fields=fields, actor=actor):
                result["created"] += 1
            result["unknown_codes"] = unknown
        now = _now_iso()
        for row in existing:
            in_targets = row.requirement_id in targets if row.requirement_id else bool(unknown)
            if not in_targets:
                for k, v in fields.items():
                    setattr(row, k, v)  # keep state of manual/dismissed rows fresh
                if row.link_source != "manual" and row.link_status in {"linked", "needs_review"}:
                    # The reference was removed from the PR: retire the automatic link (history kept).
                    row.link_status = "dismissed"
                    row.linked_by = "system:reference_removed"
                    row.updated_at = now
                    if row.requirement_id:
                        self._trace(db, brief.id, row.requirement_id, None, "link_dismissed", f"#{ext}", None, actor,
                                    "Requirement reference no longer present in the pull request.")
        db.flush()
        return result

    def _ingest_commit(
        self, db: Session, *, brief: BriefRecord, repo_full: str, commit: dict, by_num: dict[int, RequirementRecord],
        by_id: dict[str, RequirementRecord], issue_to_req: dict[int, str], actor: str,
    ) -> dict:
        result = {"created": 0, "matched_codes": [], "unknown_codes": []}
        sha = commit.get("sha") or ""
        if not SHA_RE.fullmatch(sha):
            return result
        message = commit.get("message") or ""
        branch = commit.get("branch") or ""
        targets: dict[str, tuple[RequirementRecord, str]] = {}
        unknown: list[str] = []
        for n in extract_requirement_numbers(f"{message}\n{branch}"):
            req = by_num.get(n)
            if req is not None:
                targets.setdefault(req.id, (req, "reference"))
            else:
                unknown.append(_canonical_code(n))
        for issue_no in extract_closing_issue_numbers(message, repo_full):
            rid = issue_to_req.get(issue_no)
            if rid and rid in by_id:
                targets.setdefault(rid, (by_id[rid], "native_issue"))
        if not targets and not unknown:
            return result
        fields = {
            "title": (message.splitlines()[0] if message else "")[:400],
            "url": str(commit.get("url") or "")[:500],
            "state": "committed",
            "is_draft": False,
            "merged": False,
            "merged_at": None,
            "author": commit.get("author"),
            "head_branch": (branch[:255] or None),
            "source_updated_at": commit.get("date"),
        }
        existing = self._links_for(db, brief.id, repo_full, "commit", sha)
        for _rid, (req, source) in targets.items():
            if self._upsert_link(db, brief_id=brief.id, repo_full=repo_full, kind="commit", external_id=sha,
                                 existing=existing, requirement=req, code=None, source=source, fields=fields, actor=actor):
                result["created"] += 1
            result["matched_codes"].append(_req_code(req))
        if unknown:
            if self._upsert_link(db, brief_id=brief.id, repo_full=repo_full, kind="commit", external_id=sha,
                                 existing=existing, requirement=None, code=", ".join(unknown)[:24], source="reference",
                                 fields=fields, actor=actor):
                result["created"] += 1
            result["unknown_codes"] = unknown
        db.flush()
        return result

    def _match_context(self, db: Session, brief: BriefRecord, repo_full: str) -> tuple[dict, dict, dict]:
        approved = self._approved(brief)
        by_num: dict[int, RequirementRecord] = {}
        for r in approved:
            n = _code_number(_req_code(r))
            if n is not None:
                by_num.setdefault(n, r)
        by_id = {r.id: r for r in approved}
        issue_to_req = {m.github_issue_number: m.requirement_id for m in self._active_mappings(db, brief.id, repo_full)}
        return by_num, by_id, issue_to_req

    @staticmethod
    def _review_state(reviews: list) -> str:
        latest: dict[str, tuple[str, str]] = {}
        commented = False
        for rv in reviews:
            if not isinstance(rv, dict):
                continue
            st = str(rv.get("state") or "").upper()
            user = _login(rv.get("user")) or "?"
            if st == "COMMENTED":
                commented = True
                continue
            if st in {"APPROVED", "CHANGES_REQUESTED", "DISMISSED"}:
                ts = str(rv.get("submitted_at") or "")
                if user not in latest or ts >= latest[user][1]:
                    latest[user] = (st, ts)
        states = {s for s, _ in latest.values()}
        if "CHANGES_REQUESTED" in states:
            return "changes_requested"
        if "APPROVED" in states:
            return "approved"
        return "commented" if commented else "review_required"

    def _set_review_state(self, db: Session, brief_id: str, repo_full: str, number: str, state: str) -> None:
        for row in self._links_for(db, brief_id, repo_full, "pull_request", number):
            row.review_state = state

    def link_work_item(
        self, db: Session, *, brief: BriefRecord, freelancer_id: str, requirement_id: str,
        payload: ManualWorkItemLinkRequest, actor: str,
    ) -> GitHubRequirementDetailSchema:
        req = self._approved_requirement(brief, requirement_id)
        rm = self._require_repo(db, brief)
        ref = payload.reference.strip()
        with self._api(db, freelancer_id) as api:
            if payload.kind == "pull_request":
                m = re.fullmatch(r"#?(\d{1,9})", ref)
                if not m:
                    raise BriefReadyError("Enter a pull request number such as 42.", status_code=422, code="validation_error")
                resp = api.request("GET", f"/repos/{rm.full_name}/pulls/{int(m.group(1))}")
                if resp.status_code == 404:
                    raise BriefReadyError(f"Pull request #{m.group(1)} was not found in {rm.full_name}.", status_code=404,
                                          code="github_work_item_not_found")
                if resp.status_code >= 400:
                    raise GitHubApiFailure(f"GitHub pull request lookup failed (HTTP {resp.status_code}).", resp.status_code)
                pr = resp.json() or {}
                ext = str(pr.get("number") or int(m.group(1)))
                fields = self._pr_fields(pr)
                review_state: Optional[str] = None
                if fields["state"] == "open":
                    rv = api.request("GET", f"/repos/{rm.full_name}/pulls/{ext}/reviews", params={"per_page": 100})
                    if rv.status_code == 200:
                        review_state = self._review_state(rv.json() or [])
                existing = self._links_for(db, brief.id, rm.full_name, "pull_request", ext)
                self._upsert_link(db, brief_id=brief.id, repo_full=rm.full_name, kind="pull_request", external_id=ext,
                                  existing=existing, requirement=req, code=None, source="manual", fields=fields,
                                  actor=actor, manual=True)
                if review_state:
                    self._set_review_state(db, brief.id, rm.full_name, ext, review_state)
            else:
                if not SHA_RE.fullmatch(ref):
                    raise BriefReadyError("Enter a commit SHA (7-40 hexadecimal characters).", status_code=422,
                                          code="validation_error")
                resp = api.request("GET", f"/repos/{rm.full_name}/commits/{ref}")
                if resp.status_code in (404, 422):
                    raise BriefReadyError(f"Commit {ref[:7]} was not found in {rm.full_name}.", status_code=404,
                                          code="github_work_item_not_found")
                if resp.status_code >= 400:
                    raise GitHubApiFailure(f"GitHub commit lookup failed (HTTP {resp.status_code}).", resp.status_code)
                c = self._commit_from_rest(resp.json() or {})
                fields = {
                    "title": (c["message"].splitlines()[0] if c["message"] else "")[:400],
                    "url": c["url"][:500], "state": "committed", "is_draft": False, "merged": False, "merged_at": None,
                    "author": c["author"], "head_branch": None, "source_updated_at": c["date"],
                }
                existing = self._links_for(db, brief.id, rm.full_name, "commit", c["sha"])
                self._upsert_link(db, brief_id=brief.id, repo_full=rm.full_name, kind="commit", external_id=c["sha"],
                                  existing=existing, requirement=req, code=None, source="manual", fields=fields,
                                  actor=actor, manual=True)
        db.flush()
        self._refresh_dev_statuses(db, brief, rm.full_name, actor=actor)
        db.commit()
        return self.get_requirement_detail(db, brief, req.id)

    def _owned_link(self, db: Session, brief: BriefRecord, link_id: str) -> GitHubWorkItemLinkRecord:
        row = db.get(GitHubWorkItemLinkRecord, link_id)
        if row is None or row.brief_id != brief.id:
            raise EntityNotFoundError("GitHub link", link_id)
        return row

    def assign_link(
        self, db: Session, *, brief: BriefRecord, link_id: str, requirement_id: str, actor: str
    ) -> GitHubTraceabilityDashboardSchema:
        row = self._owned_link(db, brief, link_id)
        req = self._approved_requirement(brief, requirement_id)
        if row.requirement_id == req.id and row.link_status == "linked":
            return self.get_dashboard(db, brief)
        fields = {k: getattr(row, k) for k in ("title", "url", "state", "is_draft", "merged", "merged_at",
                                               "review_state", "author", "head_branch", "source_updated_at")}
        existing = self._links_for(db, brief.id, row.repo_full_name, row.kind, row.external_id)
        self._upsert_link(db, brief_id=brief.id, repo_full=row.repo_full_name, kind=row.kind, external_id=row.external_id,
                          existing=existing, requirement=req, code=None, source="manual", fields=fields, actor=actor,
                          manual=True)
        if row.requirement_id != req.id:
            # The needs-review (or wrongly linked) row is resolved by the manual link; history is kept.
            previous_status = row.link_status
            row.link_status = "dismissed"
            row.linked_by = actor
            row.updated_at = _now_iso()
            if row.requirement_id and previous_status == "linked":
                display = f"#{row.external_id}" if row.kind == "pull_request" else row.external_id[:7]
                self._trace(db, brief.id, row.requirement_id, None, "link_dismissed", display, None, actor,
                            f"Re-assigned to {_req_code(req)}.")
        db.flush()
        self._refresh_dev_statuses(db, brief, row.repo_full_name, actor=actor)
        db.commit()
        return self.get_dashboard(db, brief)

    def dismiss_link(self, db: Session, *, brief: BriefRecord, link_id: str, actor: str) -> GitHubTraceabilityDashboardSchema:
        row = self._owned_link(db, brief, link_id)
        if row.link_status != "dismissed":
            row.link_status = "dismissed"
            row.linked_by = actor
            row.updated_at = _now_iso()
            display = f"#{row.external_id}" if row.kind == "pull_request" else row.external_id[:7]
            self._trace(db, brief.id, row.requirement_id, None, "link_dismissed", display, None, actor,
                        row.requirement_code if not row.requirement_id else None)
            db.flush()
            self._refresh_dev_statuses(db, brief, row.repo_full_name, actor=actor)
            db.commit()
        return self.get_dashboard(db, brief)

    # ------------------------------------------------------------------ status computation

    @staticmethod
    def compute_dev_status(links: list[GitHubWorkItemLinkRecord]) -> str:
        """Precedence merged > in_review > in_progress > not_started over linked (non-dismissed) PRs/commits."""
        active = [x for x in links if x.link_status == "linked"]
        prs = [x for x in active if x.kind == "pull_request"]
        if any(x.merged for x in prs):
            return "merged"
        if any(x.state == "open" and not x.is_draft for x in prs):
            return "in_review"
        if any(x.state == "open" and x.is_draft for x in prs) or any(x.kind == "commit" for x in active):
            return "in_progress"
        return "not_started"

    def _repo_links(self, db: Session, brief_id: str, repo_full: Optional[str]) -> list[GitHubWorkItemLinkRecord]:
        if not repo_full:
            return []
        return list(
            db.scalars(
                select(GitHubWorkItemLinkRecord).where(
                    GitHubWorkItemLinkRecord.brief_id == brief_id,
                    func.lower(GitHubWorkItemLinkRecord.repo_full_name) == repo_full.lower(),
                )
            ).all()
        )

    def _refresh_dev_statuses(self, db: Session, brief: BriefRecord, repo_full: str, *, actor: str) -> dict[str, str]:
        """Recompute development status per approved requirement and append history for every change."""
        db.flush()
        links = self._repo_links(db, brief.id, repo_full)
        by_req: dict[str, list[GitHubWorkItemLinkRecord]] = {}
        for x in links:
            if x.requirement_id:
                by_req.setdefault(x.requirement_id, []).append(x)
        last: dict[str, str] = {}
        for ev in db.scalars(
            select(GitHubTraceEventRecord)
            .where(GitHubTraceEventRecord.brief_id == brief.id, GitHubTraceEventRecord.event_type == "dev_status_changed")
            .order_by(GitHubTraceEventRecord.created_at)
        ).all():
            if ev.requirement_id and ev.to_value:
                last[ev.requirement_id] = ev.to_value
        mappings = {m.requirement_id: m for m in self._active_mappings(db, brief.id, repo_full)}
        out: dict[str, str] = {}
        for req in self._approved(brief):
            status = self.compute_dev_status(by_req.get(req.id, []))
            out[req.id] = status
            m = mappings.get(req.id)
            if m is not None and m.dev_status != status:
                m.dev_status = status
                m.updated_at = _now_iso()
            prev = last.get(req.id, "not_started")
            if prev != status:
                self._trace(db, brief.id, req.id, m.id if m else None, "dev_status_changed", prev, status, actor,
                            f"repository {repo_full}")
        return out

    # ------------------------------------------------------------------ trace

    @staticmethod
    def _trace(
        db: Session, brief_id: str, requirement_id: Optional[str], mapping_id: Optional[str], event_type: str,
        from_value: Optional[str], to_value: Optional[str], actor: Optional[str], note: Optional[str],
    ) -> None:
        db.add(
            GitHubTraceEventRecord(
                id=_uid("ght"),
                brief_id=brief_id,
                requirement_id=requirement_id,
                mapping_id=mapping_id,
                event_type=event_type[:40],
                from_value=(from_value or None) and str(from_value)[:200],
                to_value=(to_value or None) and str(to_value)[:200],
                actor=(actor or None) and str(actor)[:200],
                note=note,
                created_at=_now_iso(),
            )
        )

    # ------------------------------------------------------------------ sync

    def sync_repository_activity(
        self, db: Session, *, brief: BriefRecord, freelancer_id: str, trigger: str = "manual"
    ) -> GitHubTraceabilityDashboardSchema:
        rm = self._require_repo(db, brief)
        token = self._get_token(db, freelancer_id)
        now_dt = _now_dt()
        blocked_until = self._rate_limited_until(db, brief.id, now_dt)
        if blocked_until is not None:
            # Back off: GitHub told us when the limit resets; calling earlier only burns the (secondary) limit.
            raise GitHubRateLimitedError(blocked_until)
        for stale in db.scalars(
            select(GitHubSyncRunRecord).where(GitHubSyncRunRecord.brief_id == brief.id, GitHubSyncRunRecord.status == "running")
        ).all():
            started = _safe_parse(stale.started_at)
            if started is not None and now_dt - started < SYNC_STALE_AFTER:
                raise ConflictError("A GitHub sync is already running for this project.", code="github_sync_in_progress")
            stale.status = "failed"
            stale.error_code = "github_sync_abandoned"
            stale.error_message = "Sync did not finish."
            stale.finished_at = _iso(now_dt)
        run = GitHubSyncRunRecord(
            id=_uid("ghsync"), brief_id=brief.id, repo_full_name=rm.full_name, trigger=trigger, status="running",
            started_at=_iso(now_dt),
        )
        db.add(run)
        db.commit()

        repo_full = rm.full_name
        actor = "github-sync"
        error: Optional[BriefReadyError] = None
        api = GitHubApiClient(token)
        try:
            with api:
                self._sync_issues(db, api, brief, repo_full, run, actor)
                by_num, by_id, issue_to_req = self._match_context(db, brief, repo_full)
                self._sync_pulls(db, api, brief, repo_full, run, by_num, by_id, issue_to_req, actor)
                self._sync_commits(db, api, brief, rm, run, by_num, by_id, issue_to_req, actor)
                self._sync_reviews(db, api, brief, repo_full)
            status = "success"
        except BriefReadyError as exc:
            error = exc
            progressed = run.issues_seen + run.pulls_seen + run.commits_seen > 0
            status = "partial" if progressed and not isinstance(exc, GitHubTokenRevokedError) else "failed"
        except Exception as exc:  # noqa: BLE001 - recorded and surfaced as a coded error
            logger.exception("GitHub sync crashed: %s", redact_secrets(str(exc)))
            error = GitHubApiFailure("GitHub sync failed unexpectedly.", code="github_sync_failed")
            status = "failed"
            db.rollback()
            run = db.get(GitHubSyncRunRecord, run.id) or run
            rm = self._repo_map(db, brief.id) or rm

        self._refresh_dev_statuses(db, brief, repo_full, actor=actor)
        finished = _now_iso()
        run.status = status
        run.finished_at = finished
        run.rate_limit_remaining = api.rate_limit_remaining
        if isinstance(error, GitHubRateLimitedError):
            run.rate_limit_reset_at = error.reset_at or api.rate_limit_reset_at
        if error is not None:
            run.error_code = error.code
            run.error_message = redact_secrets(error.message)[:1000]
        rm.last_synced_at = finished
        rm.last_sync_status = status
        rm.last_sync_error = redact_secrets(error.message)[:1000] if error is not None else None
        if status == "success":
            self._mark_validated(db, freelancer_id)
        db.commit()
        if isinstance(error, GitHubTokenRevokedError):
            self._mark_revoked(db, freelancer_id)
        if error is not None:
            raise error
        return self.get_dashboard(db, brief)

    def _sync_issues(self, db: Session, api: GitHubApiClient, brief: BriefRecord, repo_full: str,
                     run: GitHubSyncRunRecord, actor: str) -> None:
        for m in self._active_mappings(db, brief.id, repo_full)[:ISSUE_REFRESH_CAP]:
            resp = api.request("GET", f"/repos/{repo_full}/issues/{m.github_issue_number}")
            if resp.status_code in (404, 410):
                if m.issue_state != "deleted":
                    self._trace(db, brief.id, m.requirement_id, m.id, "issue_changed", m.issue_state, "deleted", actor,
                                "Issue no longer available on GitHub.")
                    m.issue_state = "deleted"
                run.issues_seen += 1
                continue
            api.raise_for_listing(resp, f"issue #{m.github_issue_number}")
            data = resp.json() or {}
            before = m.issue_state
            self._apply_issue_fields(m, data)
            now = _now_iso()
            m.last_synced_at = now
            if before != m.issue_state:
                m.updated_at = now
                self._trace(db, brief.id, m.requirement_id, m.id, "issue_changed", before, m.issue_state, actor, None)
            run.issues_seen += 1
        db.flush()

    def _sync_pulls(self, db: Session, api: GitHubApiClient, brief: BriefRecord, repo_full: str,
                    run: GitHubSyncRunRecord, by_num: dict, by_id: dict, issue_to_req: dict, actor: str) -> None:
        for page in range(1, PR_MAX_PAGES + 1):
            resp = api.request(
                "GET", f"/repos/{repo_full}/pulls",
                params={"state": "all", "sort": "updated", "direction": "desc", "per_page": PR_PAGE_SIZE, "page": page},
            )
            api.raise_for_listing(resp, "pull requests")
            prs = [p for p in (resp.json() or []) if isinstance(p, dict)]
            for pr in prs:
                res = self._ingest_pr(db, brief=brief, repo_full=repo_full, pr=pr, by_num=by_num, by_id=by_id,
                                      issue_to_req=issue_to_req, actor=actor)
                run.pulls_seen += 1
                run.links_created += res["created"]
            nxt = api.has_next_page(resp)
            if len(prs) < PR_PAGE_SIZE or nxt is False:
                break

    def _sync_commits(self, db: Session, api: GitHubApiClient, brief: BriefRecord, rm: GitHubRepositoryMappingRecord,
                      run: GitHubSyncRunRecord, by_num: dict, by_id: dict, issue_to_req: dict, actor: str) -> None:
        resp = api.request(
            "GET", f"/repos/{rm.full_name}/commits", params={"sha": rm.default_branch, "per_page": COMMIT_PAGE_SIZE}
        )
        if resp.status_code == 409:  # empty repository
            return
        api.raise_for_listing(resp, "commits")
        for cm in resp.json() or []:
            if not isinstance(cm, dict):
                continue
            res = self._ingest_commit(db, brief=brief, repo_full=rm.full_name, commit=self._commit_from_rest(cm),
                                      by_num=by_num, by_id=by_id, issue_to_req=issue_to_req, actor=actor)
            run.commits_seen += 1
            run.links_created += res["created"]

    def _sync_reviews(self, db: Session, api: GitHubApiClient, brief: BriefRecord, repo_full: str) -> None:
        """Review status comes from GET /pulls/{n}/reviews: refreshed every sync for open (non-draft) linked PRs,
        fetched once for merged / closed linked PRs whose review status is still unknown."""
        linked = [x for x in self._repo_links(db, brief.id, repo_full)
                  if x.kind == "pull_request" and x.link_status == "linked" and x.requirement_id]
        newest_first = lambda s: -int(s) if s.isdigit() else 0  # noqa: E731
        open_prs = sorted({x.external_id for x in linked if x.state == "open" and not x.is_draft}, key=newest_first)
        settled = sorted({x.external_id for x in linked if x.state != "open" and not x.review_state} - set(open_prs),
                         key=newest_first)
        for number in (open_prs + settled)[:REVIEW_FETCH_CAP]:
            resp = api.request("GET", f"/repos/{repo_full}/pulls/{number}/reviews", params={"per_page": 100})
            if resp.status_code == 200:
                self._set_review_state(db, brief.id, repo_full, number, self._review_state(resp.json() or []))
        db.flush()

    @staticmethod
    def _rate_limited_until(db: Session, brief_id: str, now_dt: Optional[datetime] = None) -> Optional[str]:
        """Reset time recorded by the most recent sync run if it stopped on a rate limit that is still in force."""
        last = db.scalars(
            select(GitHubSyncRunRecord)
            .where(GitHubSyncRunRecord.brief_id == brief_id, GitHubSyncRunRecord.status != "running")
            .order_by(GitHubSyncRunRecord.started_at.desc())
        ).first()
        if last is None or last.error_code != "github_rate_limited" or not last.rate_limit_reset_at:
            return None
        reset = _safe_parse(last.rate_limit_reset_at)
        if reset is None or reset <= (now_dt or _now_dt()):
            return None
        return last.rate_limit_reset_at

    def list_sync_runs(self, db: Session, brief: BriefRecord, limit: int = 20) -> list[GitHubSyncRunSchema]:
        runs = db.scalars(
            select(GitHubSyncRunRecord)
            .where(GitHubSyncRunRecord.brief_id == brief.id)
            .order_by(GitHubSyncRunRecord.started_at.desc())
            .limit(max(1, min(limit, 100)))
        ).all()
        return [GitHubSyncRunSchema.model_validate(r) for r in runs]

    # ------------------------------------------------------------------ webhooks

    def verify_webhook_signature(self, raw_body: bytes, signature_header: Optional[str]) -> None:
        secret = self.settings.github_webhook_secret.strip()
        if not secret:
            raise BriefReadyError("GITHUB_WEBHOOK_SECRET is not configured on the server.", status_code=503,
                                  code="webhook_not_configured")
        if not signature_header or not signature_header.startswith("sha256="):
            raise AuthorizationError("Missing GitHub webhook SHA-256 signature.", code="github_webhook_signature_invalid")
        expected = "sha256=" + hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, signature_header.strip()):
            raise AuthorizationError("Invalid GitHub webhook signature.", code="github_webhook_signature_invalid")

    def handle_webhook(
        self, db: Session, *, raw_body: bytes, signature_header: Optional[str], delivery_id: str, event_type: str
    ) -> dict:
        # Nothing is read from or written to the database before the signature is verified.
        self.verify_webhook_signature(raw_body, signature_header)

        existing = db.scalars(
            select(GitHubWebhookEventRecord).where(GitHubWebhookEventRecord.delivery_id == delivery_id)
        ).first()
        if existing is not None:
            return {"processed": True, "duplicate": True, "eventId": existing.id}

        try:
            payload = json.loads(raw_body.decode("utf-8") or "{}")
            if not isinstance(payload, dict):
                raise ValueError("payload is not an object")
        except (ValueError, UnicodeDecodeError):
            raise BriefReadyError("Webhook payload is not valid JSON.", status_code=400, code="github_webhook_invalid") from None

        action = payload.get("action") if isinstance(payload.get("action"), str) else None
        repo_full = str((payload.get("repository") or {}).get("full_name") or "").strip()
        repo_maps = (
            list(db.scalars(select(GitHubRepositoryMappingRecord).where(
                func.lower(GitHubRepositoryMappingRecord.full_name) == repo_full.lower())).all())
            if repo_full else []
        )
        brief_id = repo_maps[0].brief_id if repo_maps else None
        summary = self._webhook_summary(event_type, payload, repo_full)
        texts: list[str] = []
        flagged_oos = False
        matched_code: Optional[str] = None
        processing_status = "processed"
        processing_error: Optional[str] = None

        if event_type not in {"issues", "pull_request", "pull_request_review", "push"} or not repo_maps:
            processing_status = "ignored"
        else:
            try:
                stale_all = True
                any_flag = False
                for rm in repo_maps:
                    brief = db.get(BriefRecord, rm.brief_id)
                    if brief is None:
                        continue
                    res = self._process_webhook_for_brief(db, brief, rm.full_name, event_type, payload)
                    texts = res["texts"] or texts
                    matched_code = matched_code or res["matched_code"]
                    stale_all = stale_all and res["stale"]
                    any_flag = any_flag or res["flagged"]
                flagged_oos = any_flag
                if stale_all:
                    processing_status = "ignored_stale"
            except BriefReadyError as exc:
                db.rollback()
                processing_status, processing_error = "failed", redact_secrets(exc.message)[:500]
            except Exception as exc:  # noqa: BLE001 - recorded on the event; GitHub must still get a response
                db.rollback()
                logger.warning("GitHub webhook processing failed: %s", redact_secrets(str(exc)))
                processing_status, processing_error = "failed", redact_secrets(f"{type(exc).__name__}: {exc}")[:500]

        evt_rec = GitHubWebhookEventRecord(
            id=_uid("ghw"),
            delivery_id=delivery_id[:160],
            brief_id=brief_id,
            event_type=event_type[:80],
            action=(action or None) and action[:48],
            repo_full_name=repo_full[:360],
            requirement_code=matched_code,
            payload_summary=summary[:500],
            signature_verified=True,
            flagged_out_of_scope=flagged_oos,
            processing_status=processing_status,
            processing_error=processing_error,
            created_at=_now_iso(),
        )
        db.add(evt_rec)
        if flagged_oos and brief_id and event_type in {"issues", "pull_request"} and processing_status == "processed":
            # Unlinked issue / PR: analyse it against the approved scope (deduplicated per issue/PR).
            from .scope_creep_service import ScopeCreepService

            brief_rec = db.get(BriefRecord, brief_id)
            key = ScopeCreepService._github_key(evt_rec)
            if brief_rec is not None and key:
                title_only = re.sub(r"^(PR|Issue) #\d+:\s*", "", summary).strip() or summary
                ScopeCreepService.analyze_work_item(
                    db,
                    brief=brief_rec,
                    title=f"GitHub: {title_only}"[:240],
                    text=" ".join(texts).strip() or title_only,
                    source="github",
                    source_ref=key.split(":", 1)[1],
                    dedupe_key=key,
                )
        try:
            db.commit()
        except IntegrityError:
            # The same X-GitHub-Delivery was stored concurrently (unique index): this copy is a duplicate and
            # none of its changes are kept.
            db.rollback()
            dup = db.scalars(
                select(GitHubWebhookEventRecord).where(GitHubWebhookEventRecord.delivery_id == delivery_id[:160])
            ).first()
            if dup is None:
                raise
            return {"processed": True, "duplicate": True, "eventId": dup.id}
        return {
            "processed": processing_status in {"processed", "ignored_stale"},
            "duplicate": False,
            "eventId": evt_rec.id,
            "status": processing_status,
            "flaggedOutOfScope": flagged_oos,
        }

    @staticmethod
    def _webhook_summary(event_type: str, payload: dict, repo_full: str) -> str:
        if event_type == "pull_request":
            pr = payload.get("pull_request") or {}
            return f"PR #{pr.get('number')}: {pr.get('title') or ''}"
        if event_type == "issues":
            iss = payload.get("issue") or {}
            return f"Issue #{iss.get('number')}: {iss.get('title') or ''}"
        if event_type == "pull_request_review":
            pr = payload.get("pull_request") or {}
            rv = payload.get("review") or {}
            return f"Review ({rv.get('state') or 'unknown'}) on PR #{pr.get('number')}"
        if event_type == "push":
            return f"Push with {len(payload.get('commits') or [])} commit(s) to {payload.get('ref') or 'unknown ref'}"
        return f"{event_type} on {repo_full or 'unknown repo'}"

    def _process_webhook_for_brief(self, db: Session, brief: BriefRecord, repo_full: str, event_type: str,
                                   payload: dict) -> dict:
        actor = "github-webhook"
        res = {"texts": [], "matched_code": None, "stale": False, "flagged": False}
        by_num, by_id, issue_to_req = self._match_context(db, brief, repo_full)
        if event_type == "issues":
            iss = payload.get("issue") or {}
            if "pull_request" in iss or not isinstance(iss.get("number"), int):
                return res
            res["texts"] = [f"{iss.get('title') or ''} {iss.get('body') or ''}"]
            mapping = next((m for m in self._active_mappings(db, brief.id, repo_full)
                            if m.github_issue_number == iss["number"]), None)
            if mapping is not None:
                res["matched_code"] = mapping.requirement_code
                new_ts, old_ts = _safe_parse(iss.get("updated_at")), _safe_parse(mapping.issue_updated_at)
                if new_ts is not None and old_ts is not None and new_ts < old_ts:
                    res["stale"] = True
                    return res
                before = mapping.issue_state
                self._apply_issue_fields(mapping, iss)
                now = _now_iso()
                mapping.last_synced_at = now
                if before != mapping.issue_state:
                    mapping.updated_at = now
                    self._trace(db, brief.id, mapping.requirement_id, mapping.id, "issue_changed", before,
                                mapping.issue_state, actor, None)
            else:
                nums = extract_requirement_numbers(f"{iss.get('title') or ''}\n{iss.get('body') or ''}")
                known = [by_num[n] for n in nums if n in by_num]
                if known:
                    res["matched_code"] = _req_code(known[0])  # referenced but not mapped: never auto-mapped
                else:
                    res["flagged"] = True
        elif event_type in {"pull_request", "pull_request_review"}:
            pr = payload.get("pull_request") or {}
            res["texts"] = [f"{pr.get('title') or ''} {pr.get('body') or ''}"]
            out = self._ingest_pr(db, brief=brief, repo_full=repo_full, pr=pr, by_num=by_num, by_id=by_id,
                                  issue_to_req=issue_to_req, actor=actor)
            if out["stale"]:
                res["stale"] = True
                return res
            res["matched_code"] = (out["matched_codes"] or out["unknown_codes"] or [None])[0]
            if event_type == "pull_request":
                res["flagged"] = not out["matched_codes"]
            else:
                review = payload.get("review") or {}
                state = {"approved": "approved", "changes_requested": "changes_requested", "commented": "commented",
                         "dismissed": "review_required"}.get(str(review.get("state") or "").lower())
                if state and isinstance(pr.get("number"), int):
                    rows = self._links_for(db, brief.id, repo_full, "pull_request", str(pr["number"]))
                    for row in rows:
                        # A COMMENTED review never overrides an approval / change request (full recount on sync).
                        if state != "commented" or row.review_state in (None, "review_required"):
                            row.review_state = state
        elif event_type == "push":
            ref = str(payload.get("ref") or "")
            if not ref.startswith("refs/heads/"):
                return res  # tag pushes are not development activity
            branch = ref[len("refs/heads/"):]
            any_match = False
            for cm in payload.get("commits") or []:
                if not isinstance(cm, dict):
                    continue
                res["texts"].append(str(cm.get("message") or ""))
                out = self._ingest_commit(db, brief=brief, repo_full=repo_full, commit=self._commit_from_push(cm, branch),
                                          by_num=by_num, by_id=by_id, issue_to_req=issue_to_req, actor=actor)
                if out["matched_codes"]:
                    any_match = True
                    res["matched_code"] = res["matched_code"] or out["matched_codes"][0]
                elif out["unknown_codes"]:
                    res["matched_code"] = res["matched_code"] or out["unknown_codes"][0]
            res["flagged"] = bool(res["texts"]) and not any_match
        db.flush()
        self._refresh_dev_statuses(db, brief, repo_full, actor=actor)
        return res

    # ------------------------------------------------------------------ read models

    @staticmethod
    def _mapping_schema(m: GitHubIssueMappingRecord) -> GitHubIssueMappingDetailSchema:
        return GitHubIssueMappingDetailSchema(
            id=m.id,
            requirement_id=m.requirement_id,
            requirement_code=m.requirement_code,
            repo_full_name=m.repo_full_name,
            issue_number=m.github_issue_number,
            issue_url=m.github_issue_url,
            issue_title=m.issue_title,
            issue_state=m.issue_state,
            issue_body_excerpt=m.issue_body_excerpt,
            labels=list(m.issue_labels_json or []),
            assignee=m.issue_assignee,
            issue_created_at=m.issue_created_at,
            issue_updated_at=m.issue_updated_at,
            link_source=m.link_source,
            mapping_status=m.mapping_status,
            mapped_by=m.mapped_by,
            last_synced_at=m.last_synced_at,
            created_at=m.created_at,
            updated_at=m.updated_at,
        )

    @staticmethod
    def _link_schema(x: GitHubWorkItemLinkRecord) -> GitHubWorkLinkSchema:
        return GitHubWorkLinkSchema(
            id=x.id,
            requirement_id=x.requirement_id,
            requirement_code=x.requirement_code,
            repo_full_name=x.repo_full_name,
            kind=x.kind,  # type: ignore[arg-type]
            external_id=x.external_id,
            display_id=f"#{x.external_id}" if x.kind == "pull_request" else x.external_id[:7],
            title=x.title,
            url=x.url,
            state=x.state,
            is_draft=bool(x.is_draft),
            merged=bool(x.merged),
            merged_at=x.merged_at,
            review_state=x.review_state,
            author=x.author,
            head_branch=x.head_branch,
            link_source=x.link_source,
            link_status=x.link_status,
            linked_by=x.linked_by,
            source_updated_at=x.source_updated_at,
            created_at=x.created_at,
            updated_at=x.updated_at,
        )

    def _build_row(self, req: RequirementRecord, mapping: Optional[GitHubIssueMappingRecord],
                   links: list[GitHubWorkItemLinkRecord]) -> GitHubTraceRowSchema:
        linked = [x for x in links if x.link_status == "linked"]
        prs = sorted([x for x in linked if x.kind == "pull_request"], key=lambda x: x.updated_at, reverse=True)
        stamps = [x.updated_at for x in linked] + ([mapping.updated_at] if mapping else [])
        if mapping and mapping.acceptance_updated_at:
            stamps.append(mapping.acceptance_updated_at)
        return GitHubTraceRowSchema(
            requirement_id=req.id,
            requirement_code=_req_code(req),
            title=req.title,
            impact_level=req.impact_level,
            scope_bucket=req.scope_bucket,
            issue=self._mapping_schema(mapping) if mapping else None,
            pull_requests=[self._link_schema(x) for x in prs],
            commit_count=sum(1 for x in linked if x.kind == "commit"),
            dev_status=self.compute_dev_status(links),  # type: ignore[arg-type]
            acceptance_status=(mapping.acceptance_status if mapping and mapping.acceptance_status in ACCEPTANCE_STATUSES
                               else "not_tested"),  # type: ignore[arg-type]
            acceptance_note=mapping.acceptance_note if mapping else None,
            accepted_by=mapping.accepted_by if mapping else None,
            acceptance_updated_at=mapping.acceptance_updated_at if mapping else None,
            is_unmapped=mapping is None,
            last_updated=max(stamps) if stamps else None,
        )

    def get_dashboard(
        self, db: Session, brief: BriefRecord, *, dev_status: Optional[str] = None,
        acceptance_status: Optional[str] = None, priority: Optional[str] = None, unmapped_only: bool = False,
    ) -> GitHubTraceabilityDashboardSchema:
        rm = self._repo_map(db, brief.id)
        repo_full = rm.full_name if rm else None
        approved = self._approved(brief)
        mappings = {m.requirement_id: m for m in self._active_mappings(db, brief.id, repo_full)} if repo_full else {}
        links = self._repo_links(db, brief.id, repo_full)
        by_req: dict[str, list[GitHubWorkItemLinkRecord]] = {}
        for x in links:
            if x.requirement_id:
                by_req.setdefault(x.requirement_id, []).append(x)
        rows = [self._build_row(r, mappings.get(r.id), by_req.get(r.id, [])) for r in approved]

        counts = {s: sum(1 for r in rows if r.dev_status == s) for s in DEV_STATUSES}
        total = len(rows)
        accepted = sum(1 for r in rows if r.acceptance_status == "accepted")
        mapped_count = sum(1 for r in rows if not r.is_unmapped)
        dev_active = counts["in_progress"] + counts["in_review"] + counts["merged"]

        events = db.scalars(
            select(GitHubWebhookEventRecord)
            .where(GitHubWebhookEventRecord.brief_id == brief.id)
            .order_by(GitHubWebhookEventRecord.created_at.desc())
            .limit(15)
        ).all()
        runs = self.list_sync_runs(db, brief, limit=10)
        last_ok = next((r.finished_at for r in runs if r.status == "success"), None)
        if last_ok is None:
            ok = db.scalars(
                select(GitHubSyncRunRecord)
                .where(GitHubSyncRunRecord.brief_id == brief.id, GitHubSyncRunRecord.status == "success")
                .order_by(GitHubSyncRunRecord.started_at.desc())
            ).first()
            last_ok = ok.finished_at if ok else None

        filtered = rows
        if dev_status:
            filtered = [r for r in filtered if r.dev_status == dev_status]
        if acceptance_status:
            filtered = [r for r in filtered if r.acceptance_status == acceptance_status]
        if priority:
            filtered = [r for r in filtered if priority in (r.impact_level, r.scope_bucket)]
        if unmapped_only:
            filtered = [r for r in filtered if r.is_unmapped]

        return GitHubTraceabilityDashboardSchema(
            brief_id=brief.id,
            brief_name=brief.name,
            repo_mapping=self._repo_schema(rm) if rm else None,
            total_approved=total,
            not_started=counts["not_started"],
            in_progress=counts["in_progress"],
            in_review=counts["in_review"],
            merged=counts["merged"],
            unmapped=sum(1 for r in rows if r.is_unmapped),
            awaiting_acceptance=sum(1 for r in rows if r.dev_status == "merged" and r.acceptance_status != "accepted"),
            accepted=accepted,
            development_coverage=CoverageMetricSchema(numerator=dev_active, denominator=total, percent=_percent(dev_active, total)),
            implementation_coverage=CoverageMetricSchema(numerator=counts["merged"], denominator=total,
                                                         percent=_percent(counts["merged"], total)),
            acceptance_coverage=CoverageMetricSchema(numerator=accepted, denominator=total, percent=_percent(accepted, total)),
            mapped=mapped_count,
            mapping_coverage=CoverageMetricSchema(numerator=mapped_count, denominator=total,
                                                  percent=_percent(mapped_count, total)),
            rate_limited_until=self._rate_limited_until(db, brief.id),
            rows=filtered,
            needs_review=[self._link_schema(x) for x in sorted(links, key=lambda x: x.updated_at, reverse=True)
                          if x.requirement_id is None and x.link_status == "needs_review"],
            recent_events=[GitHubWebhookEventSchema.model_validate(e) for e in events],
            sync_runs=runs,
            last_successful_sync_at=last_ok,
            webhook_secret_configured=bool(self.settings.github_webhook_secret.strip()),
            webhook_url=self.webhook_url,
            total_confirmed_requirements=total,
            issues_created=len(mappings),
        )

    # Backwards-compatible name used by earlier callers.
    def get_coverage_dashboard(self, db: Session, brief: BriefRecord) -> GitHubTraceabilityDashboardSchema:
        return self.get_dashboard(db, brief)

    def get_requirement_detail(self, db: Session, brief: BriefRecord, requirement_id: str) -> GitHubRequirementDetailSchema:
        req = next((r for r in brief.requirements if r.id == requirement_id and r.category == "confirmed"), None)
        if req is None:
            raise EntityNotFoundError("Requirement", requirement_id)
        rm = self._repo_map(db, brief.id)
        repo_full = rm.full_name if rm else None
        all_mappings = list(
            db.scalars(
                select(GitHubIssueMappingRecord)
                .where(GitHubIssueMappingRecord.brief_id == brief.id, GitHubIssueMappingRecord.requirement_id == req.id)
                .order_by(GitHubIssueMappingRecord.created_at.desc())
            ).all()
        )
        active = next((m for m in all_mappings if m.mapping_status == "active" and repo_full
                       and m.repo_full_name.lower() == repo_full.lower()), None)
        links = [x for x in self._repo_links(db, brief.id, repo_full) if x.requirement_id == req.id]
        history = db.scalars(
            select(GitHubTraceEventRecord)
            .where(GitHubTraceEventRecord.brief_id == brief.id, GitHubTraceEventRecord.requirement_id == req.id)
            .order_by(GitHubTraceEventRecord.created_at.desc())
            .limit(200)
        ).all()
        tests = db.scalars(
            select(AcceptanceTestRecord)
            .where(AcceptanceTestRecord.brief_id == brief.id, AcceptanceTestRecord.requirement_id == req.id)
            .order_by(AcceptanceTestRecord.created_at)
        ).all()
        by_recent = sorted(links, key=lambda x: x.updated_at, reverse=True)
        return GitHubRequirementDetailSchema(
            row=self._build_row(req, active, links),
            explanation=req.explanation,
            repo_full_name=repo_full,
            mapping_history=[self._mapping_schema(m) for m in all_mappings],
            pull_requests=[self._link_schema(x) for x in by_recent if x.kind == "pull_request" and x.link_status == "linked"],
            commits=[self._link_schema(x) for x in by_recent if x.kind == "commit" and x.link_status == "linked"],
            dismissed_links=[self._link_schema(x) for x in by_recent if x.link_status == "dismissed"],
            history=[GitHubTraceEventSchema.model_validate(h) for h in history],
            acceptance_criteria=[
                GitHubAcceptanceCriterionSchema(id=t.id, given_clause=t.given_clause, when_clause=t.when_clause,
                                                then_clause=t.then_clause, test_status=t.test_status)
                for t in tests
            ],
        )
