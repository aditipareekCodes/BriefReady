from typing import Optional
from urllib.parse import urlencode

from fastapi import APIRouter, Depends, Header, Query, Request
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session

from ..auth_deps import get_current_freelancer, get_owned_brief_or_404
from ..config import get_settings
from ..database import get_db
from ..exceptions import AuthorizationError, BriefReadyError
from ..models import FreelancerRecord
from ..rate_limit import get_client_ip, google_oauth_limiter
from ..schemas import (
    GitHubAuthUrlResponse,
    GitHubCoverageDashboardSchema,
    GitHubIntegrationStatusSchema,
    GitHubRepoMappingSchema,
    GitHubRepoSummarySchema,
    SelectGitHubRepoRequest,
)
from ..services.github_service import GitHubService

router = APIRouter(prefix="/api", tags=["github-integration"])


@router.get("/integrations/github/status", response_model=GitHubIntegrationStatusSchema)
def get_github_status(
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> GitHubIntegrationStatusSchema:
    return GitHubService().get_status(db, current_freelancer.id)


@router.get("/integrations/github/auth-url", response_model=GitHubAuthUrlResponse)
def get_github_auth_url(
    request: Request,
    redirect_after: Optional[str] = Query(default="/app/github"),
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> GitHubAuthUrlResponse:
    google_oauth_limiter.check(f"ghauth:{current_freelancer.id}:{get_client_ip(request)}")
    safe_redirect = redirect_after if (redirect_after or "").startswith("/app") else "/app/github"
    auth_url, state = GitHubService().create_auth_url(
        db,
        freelancer_id=current_freelancer.id,
        redirect_after=safe_redirect,
    )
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

    if error or not code or not state:
        qs = urlencode({"github": "error", "reason": (error or "missing_code_or_state")[:120]})
        return RedirectResponse(url=f"{base_app}/app/github?{qs}", status_code=302)

    try:
        _conn, redirect_after = GitHubService().complete_oauth_callback(
            db,
            code=code,
            state=state,
            ip_address=get_client_ip(request),
        )
        safe_path = redirect_after if redirect_after.startswith("/app") else "/app/github"
        return RedirectResponse(url=f"{base_app}{safe_path}?github=connected", status_code=302)
    except (AuthorizationError, BriefReadyError) as exc:
        qs = urlencode({"github": "error", "reason": exc.message[:140]})
        return RedirectResponse(url=f"{base_app}/app/github?{qs}", status_code=302)


@router.post("/integrations/github/disconnect")
def disconnect_github(
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    GitHubService().disconnect(
        db,
        freelancer_id=current_freelancer.id,
        ip_address=get_client_ip(request),
    )
    return {"disconnected": True}


@router.get("/integrations/github/repos", response_model=list[GitHubRepoSummarySchema])
def list_github_repos(
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> list[GitHubRepoSummarySchema]:
    return GitHubService().list_repositories(db, current_freelancer.id)


@router.post("/briefs/{brief_id}/github/repository", response_model=GitHubRepoMappingSchema)
def select_github_repo_for_brief(
    brief_id: str,
    payload: SelectGitHubRepoRequest,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> GitHubRepoMappingSchema:
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    return GitHubService().select_repository(
        db,
        brief=brief,
        freelancer_id=current_freelancer.id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.get("/briefs/{brief_id}/github/coverage", response_model=GitHubCoverageDashboardSchema)
def get_github_coverage(
    brief_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> GitHubCoverageDashboardSchema:
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    return GitHubService().get_coverage_dashboard(db, brief)


@router.post("/briefs/{brief_id}/github/push-issues", response_model=GitHubCoverageDashboardSchema)
def push_github_issues(
    brief_id: str,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> GitHubCoverageDashboardSchema:
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    return GitHubService().push_confirmed_requirements(
        db,
        brief=brief,
        freelancer_id=current_freelancer.id,
        ip_address=get_client_ip(request),
    )


@router.post("/briefs/{brief_id}/github/sync", response_model=GitHubCoverageDashboardSchema)
def sync_github_activity(
    brief_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> GitHubCoverageDashboardSchema:
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    return GitHubService().sync_repository_activity(
        db,
        brief=brief,
        freelancer_id=current_freelancer.id,
    )


@router.post("/webhooks/github")
async def github_webhook_receiver(
    request: Request,
    x_hub_signature_256: Optional[str] = Header(default=None),
    x_github_delivery: str = Header(default=""),
    x_github_event: str = Header(default="ping"),
    db: Session = Depends(get_db),
) -> dict:
    raw = await request.body()
    delivery = x_github_delivery or f"ghdel-{abs(hash(raw))}"
    return GitHubService().handle_webhook(
        db,
        raw_body=raw,
        signature_header=x_hub_signature_256,
        delivery_id=delivery,
        event_type=x_github_event,
    )
