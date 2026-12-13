"""
GitHub Requirement Coverage Tracker routes.

Every /briefs/{brief_id}/github/* route is restricted to the freelancer who owns the brief; any other account
(or a missing brief) gets 404 so brief IDs cannot be probed. Client-portal sessions have no access here.
The webhook route is unauthenticated by design and trusts nothing until the HMAC signature verifies.
"""
import hashlib
from typing import Literal, Optional
from urllib.parse import urlencode

from fastapi import APIRouter, Depends, Header, Query, Request
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session

from ..auth_deps import get_current_freelancer
from ..config import get_settings
from ..database import get_db
from ..exceptions import AuthorizationError, BriefNotFoundError, BriefReadyError
from ..models import BriefRecord, FreelancerRecord
from ..rate_limit import SlidingWindowRateLimiter, get_client_ip, google_oauth_limiter
from ..schemas import GitHubAuthUrlResponse, GitHubRepoSummarySchema, SelectGitHubRepoRequest
from ..schemas_github import (
    AcceptanceUpdateRequest,
    AssignWorkLinkRequest,
    GitHubConnectionStatusSchema,
    GitHubIssueListResponse,
    GitHubRepoMappingDetailSchema,
    GitHubRequirementDetailSchema,
    GitHubSyncRunSchema,
    GitHubTraceabilityDashboardSchema,
    LinkIssueRequest,
    ManualWorkItemLinkRequest,
)
from ..services.github_service import GitHubService, redact_secrets

router = APIRouter(prefix="/api", tags=["github-integration"])

# Per-freelancer limits for calls that hit the GitHub API on the user's behalf.
github_read_limiter = SlidingWindowRateLimiter(max_requests=60, window_seconds=60)
github_mutation_limiter = SlidingWindowRateLimiter(max_requests=30, window_seconds=60)
github_sync_limiter = SlidingWindowRateLimiter(max_requests=6, window_seconds=60)


def _owned_brief(db: Session, brief_id: str, freelancer_id: str) -> BriefRecord:
    record = db.get(BriefRecord, brief_id)
    if record is None or record.freelancer_id != freelancer_id:
        raise BriefNotFoundError(brief_id)
    return record


def _actor(freelancer: FreelancerRecord) -> str:
    return (freelancer.full_name or freelancer.email or freelancer.id)[:200]


# ─────────────────────────── account connection ───────────────────────────


@router.get("/integrations/github/status", response_model=GitHubConnectionStatusSchema)
def get_github_status(
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> GitHubConnectionStatusSchema:
    return GitHubService().get_status(db, current_freelancer.id)


@router.get("/integrations/github/auth-url", response_model=GitHubAuthUrlResponse)
def get_github_auth_url(
    request: Request,
    redirect_after: Optional[str] = Query(default="/app/github"),
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> GitHubAuthUrlResponse:
    google_oauth_limiter.check(f"ghauth:{current_freelancer.id}:{get_client_ip(request)}")
    safe_redirect = redirect_after if (redirect_after or "").startswith("/app") and "//" not in (redirect_after or "") else "/app/github"
    auth_url, state = GitHubService().create_auth_url(db, freelancer_id=current_freelancer.id, redirect_after=safe_redirect)
    return GitHubAuthUrlResponse(auth_url=auth_url, state=state)


@router.get("/integrations/github/callback")
def github_oauth_callback(
    request: Request,
    code: Optional[str] = Query(default=None),
    state: Optional[str] = Query(default=None),
    error: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
) -> RedirectResponse:
    settings = get_settings()
    base_app = settings.frontend_app_url.rstrip("/")
    google_oauth_limiter.check(f"ghcb:{get_client_ip(request)}")

    if error or not code or not state:
        qs = urlencode({"github": "error", "reason": (error or "missing_code_or_state")[:120]})
        return RedirectResponse(url=f"{base_app}/app/github?{qs}", status_code=302)

    try:
        _conn, redirect_after = GitHubService().complete_oauth_callback(
            db, code=code, state=state, ip_address=get_client_ip(request)
        )
        safe_path = redirect_after if redirect_after.startswith("/app") and "//" not in redirect_after else "/app/github"
        sep = "&" if "?" in safe_path else "?"
        return RedirectResponse(url=f"{base_app}{safe_path}{sep}github=connected", status_code=302)
    except (AuthorizationError, BriefReadyError) as exc:
        qs = urlencode({"github": "error", "reason": exc.code[:60]})
        return RedirectResponse(url=f"{base_app}/app/github?{qs}", status_code=302)


@router.post("/integrations/github/disconnect")
def disconnect_github(
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    github_mutation_limiter.check(f"ghmut:{current_freelancer.id}")
    GitHubService().disconnect(db, freelancer_id=current_freelancer.id, ip_address=get_client_ip(request))
    return {"disconnected": True}


@router.get("/integrations/github/repos", response_model=list[GitHubRepoSummarySchema])
def list_github_repos(
    query: str = Query(default="", max_length=200),
    page: int = Query(default=1, ge=1, le=50),
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> list[GitHubRepoSummarySchema]:
    github_read_limiter.check(f"ghread:{current_freelancer.id}")
    return GitHubService().list_repositories(db, current_freelancer.id, query=query, page=page)


# ─────────────────────────── repository for a brief ───────────────────────────


@router.post("/briefs/{brief_id}/github/repository", response_model=GitHubRepoMappingDetailSchema)
def select_github_repo_for_brief(
    brief_id: str,
    payload: SelectGitHubRepoRequest,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> GitHubRepoMappingDetailSchema:
    brief = _owned_brief(db, brief_id, current_freelancer.id)
    github_mutation_limiter.check(f"ghmut:{current_freelancer.id}")
    return GitHubService().select_repository(
        db, brief=brief, freelancer_id=current_freelancer.id, payload=payload, actor=_actor(current_freelancer),
        ip_address=get_client_ip(request),
    )


@router.delete("/briefs/{brief_id}/github/repository")
def disconnect_github_repo_for_brief(
    brief_id: str,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    brief = _owned_brief(db, brief_id, current_freelancer.id)
    github_mutation_limiter.check(f"ghmut:{current_freelancer.id}")
    GitHubService().disconnect_repository(
        db, brief=brief, freelancer_id=current_freelancer.id, actor=_actor(current_freelancer),
        ip_address=get_client_ip(request),
    )
    return {"disconnected": True}


# ─────────────────────────── dashboard & detail ───────────────────────────


@router.get("/briefs/{brief_id}/github/coverage", response_model=GitHubTraceabilityDashboardSchema)
def get_github_coverage(
    brief_id: str,
    dev_status: Optional[Literal["not_started", "in_progress", "in_review", "merged"]] = Query(default=None),
    acceptance_status: Optional[Literal["not_tested", "pending_review", "accepted", "rejected", "needs_rework"]] = Query(default=None),
    priority: Optional[str] = Query(default=None, max_length=32),
    unmapped_only: bool = Query(default=False),
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> GitHubTraceabilityDashboardSchema:
    brief = _owned_brief(db, brief_id, current_freelancer.id)
    return GitHubService().get_dashboard(
        db, brief, dev_status=dev_status, acceptance_status=acceptance_status, priority=priority,
        unmapped_only=unmapped_only,
    )


@router.get("/briefs/{brief_id}/github/requirements/{requirement_id}", response_model=GitHubRequirementDetailSchema)
def get_github_requirement_detail(
    brief_id: str,
    requirement_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> GitHubRequirementDetailSchema:
    brief = _owned_brief(db, brief_id, current_freelancer.id)
    return GitHubService().get_requirement_detail(db, brief, requirement_id)


@router.get("/briefs/{brief_id}/github/issues", response_model=GitHubIssueListResponse)
def list_github_issues(
    brief_id: str,
    state: Literal["open", "closed", "all"] = Query(default="open"),
    q: str = Query(default="", max_length=200),
    page: int = Query(default=1, ge=1, le=100),
    per_page: int = Query(default=20, ge=5, le=50),
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> GitHubIssueListResponse:
    brief = _owned_brief(db, brief_id, current_freelancer.id)
    github_read_limiter.check(f"ghread:{current_freelancer.id}")
    return GitHubService().list_issues(
        db, brief=brief, freelancer_id=current_freelancer.id, state=state, query=q, page=page, per_page=per_page
    )


# ─────────────────────────── issue mapping ───────────────────────────


@router.post("/briefs/{brief_id}/github/requirements/{requirement_id}/issue-link", response_model=GitHubRequirementDetailSchema)
def link_github_issue(
    brief_id: str,
    requirement_id: str,
    payload: LinkIssueRequest,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> GitHubRequirementDetailSchema:
    brief = _owned_brief(db, brief_id, current_freelancer.id)
    github_mutation_limiter.check(f"ghmut:{current_freelancer.id}")
    return GitHubService().link_issue(
        db, brief=brief, freelancer_id=current_freelancer.id, requirement_id=requirement_id, payload=payload,
        actor=_actor(current_freelancer),
    )


@router.delete("/briefs/{brief_id}/github/requirements/{requirement_id}/issue-link", response_model=GitHubRequirementDetailSchema)
def unlink_github_issue(
    brief_id: str,
    requirement_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> GitHubRequirementDetailSchema:
    brief = _owned_brief(db, brief_id, current_freelancer.id)
    github_mutation_limiter.check(f"ghmut:{current_freelancer.id}")
    return GitHubService().unlink_issue(db, brief=brief, requirement_id=requirement_id, actor=_actor(current_freelancer))


@router.post("/briefs/{brief_id}/github/requirements/{requirement_id}/create-issue", response_model=GitHubRequirementDetailSchema)
def create_github_issue_for_requirement(
    brief_id: str,
    requirement_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> GitHubRequirementDetailSchema:
    brief = _owned_brief(db, brief_id, current_freelancer.id)
    github_mutation_limiter.check(f"ghmut:{current_freelancer.id}")
    detail, _created = GitHubService().create_issue_for_requirement(
        db, brief=brief, freelancer_id=current_freelancer.id, requirement_id=requirement_id,
        actor=_actor(current_freelancer),
    )
    return detail


@router.post("/briefs/{brief_id}/github/push-issues", response_model=GitHubTraceabilityDashboardSchema)
def push_github_issues(
    brief_id: str,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> GitHubTraceabilityDashboardSchema:
    brief = _owned_brief(db, brief_id, current_freelancer.id)
    github_sync_limiter.check(f"ghpush:{current_freelancer.id}")
    return GitHubService().push_confirmed_requirements(
        db, brief=brief, freelancer_id=current_freelancer.id, actor=_actor(current_freelancer),
        ip_address=get_client_ip(request),
    )


# ─────────────────────────── acceptance ───────────────────────────


@router.put("/briefs/{brief_id}/github/requirements/{requirement_id}/acceptance", response_model=GitHubRequirementDetailSchema)
def update_github_acceptance(
    brief_id: str,
    requirement_id: str,
    payload: AcceptanceUpdateRequest,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> GitHubRequirementDetailSchema:
    brief = _owned_brief(db, brief_id, current_freelancer.id)
    github_mutation_limiter.check(f"ghmut:{current_freelancer.id}")
    return GitHubService().update_acceptance(
        db, brief=brief, requirement_id=requirement_id, payload=payload, actor=_actor(current_freelancer)
    )


# ─────────────────────────── PR / commit links ───────────────────────────


@router.post("/briefs/{brief_id}/github/requirements/{requirement_id}/work-items", response_model=GitHubRequirementDetailSchema)
def link_github_work_item(
    brief_id: str,
    requirement_id: str,
    payload: ManualWorkItemLinkRequest,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> GitHubRequirementDetailSchema:
    brief = _owned_brief(db, brief_id, current_freelancer.id)
    github_mutation_limiter.check(f"ghmut:{current_freelancer.id}")
    return GitHubService().link_work_item(
        db, brief=brief, freelancer_id=current_freelancer.id, requirement_id=requirement_id, payload=payload,
        actor=_actor(current_freelancer),
    )


@router.post("/briefs/{brief_id}/github/work-links/{link_id}/link", response_model=GitHubTraceabilityDashboardSchema)
def assign_github_work_link(
    brief_id: str,
    link_id: str,
    payload: AssignWorkLinkRequest,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> GitHubTraceabilityDashboardSchema:
    brief = _owned_brief(db, brief_id, current_freelancer.id)
    github_mutation_limiter.check(f"ghmut:{current_freelancer.id}")
    return GitHubService().assign_link(
        db, brief=brief, link_id=link_id, requirement_id=payload.requirement_id, actor=_actor(current_freelancer)
    )


@router.post("/briefs/{brief_id}/github/work-links/{link_id}/dismiss", response_model=GitHubTraceabilityDashboardSchema)
def dismiss_github_work_link(
    brief_id: str,
    link_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> GitHubTraceabilityDashboardSchema:
    brief = _owned_brief(db, brief_id, current_freelancer.id)
    github_mutation_limiter.check(f"ghmut:{current_freelancer.id}")
    return GitHubService().dismiss_link(db, brief=brief, link_id=link_id, actor=_actor(current_freelancer))


# ─────────────────────────── sync ───────────────────────────


@router.post("/briefs/{brief_id}/github/sync", response_model=GitHubTraceabilityDashboardSchema)
def sync_github_activity(
    brief_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> GitHubTraceabilityDashboardSchema:
    brief = _owned_brief(db, brief_id, current_freelancer.id)
    github_sync_limiter.check(f"ghsync:{current_freelancer.id}")
    return GitHubService().sync_repository_activity(db, brief=brief, freelancer_id=current_freelancer.id)


@router.get("/briefs/{brief_id}/github/sync-runs", response_model=list[GitHubSyncRunSchema])
def list_github_sync_runs(
    brief_id: str,
    limit: int = Query(default=20, ge=1, le=100),
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> list[GitHubSyncRunSchema]:
    brief = _owned_brief(db, brief_id, current_freelancer.id)
    return GitHubService().list_sync_runs(db, brief, limit=limit)


# ─────────────────────────── webhook ───────────────────────────


@router.post("/webhooks/github")
async def github_webhook_receiver(
    request: Request,
    x_hub_signature_256: Optional[str] = Header(default=None),
    x_github_delivery: str = Header(default=""),
    x_github_event: str = Header(default="ping"),
    db: Session = Depends(get_db),
) -> dict:
    raw = await request.body()
    if len(raw) > 5 * 1024 * 1024:
        raise BriefReadyError("Webhook payload too large.", status_code=413, code="github_webhook_invalid")
    service = GitHubService()
    # Verify before touching the database; invalid signatures never alter data.
    service.verify_webhook_signature(raw, x_hub_signature_256)
    delivery = (x_github_delivery or "").strip()[:160] or f"ghdel-{hashlib.sha256(raw).hexdigest()[:32]}"
    try:
        return service.handle_webhook(
            db, raw_body=raw, signature_header=x_hub_signature_256, delivery_id=delivery,
            event_type=(x_github_event or "ping")[:80],
        )
    except BriefReadyError:
        raise
    except Exception as exc:  # pragma: no cover - defensive; never leak internals or secrets
        raise BriefReadyError(f"Webhook processing failed: {redact_secrets(type(exc).__name__)}", status_code=500,
                              code="github_webhook_failed") from None
