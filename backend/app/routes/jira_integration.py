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
    JiraApiTokenConnectRequest,
    JiraAuthUrlResponse,
    JiraDashboardSchema,
    JiraIntegrationStatusSchema,
    JiraProjectMappingSchema,
    JiraProjectSummarySchema,
    JiraSiteSchema,
    SelectJiraProjectRequest,
    SelectJiraSiteRequest,
)
from ..services.jira_service import JiraService

router = APIRouter(prefix="/api", tags=["jira-integration"])


@router.get("/integrations/jira/status", response_model=JiraIntegrationStatusSchema)
def get_jira_status(
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> JiraIntegrationStatusSchema:
    return JiraService().get_status(db, current_freelancer.id)


@router.post("/integrations/jira/connect-token", response_model=JiraIntegrationStatusSchema)
def connect_jira_with_api_token(
    payload: JiraApiTokenConnectRequest,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> JiraIntegrationStatusSchema:
    google_oauth_limiter.check(f"jrtok:{current_freelancer.id}:{get_client_ip(request)}")
    return JiraService().connect_api_token(
        db,
        freelancer_id=current_freelancer.id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.get("/integrations/jira/auth-url", response_model=JiraAuthUrlResponse)
def get_jira_auth_url(
    request: Request,
    redirect_after: Optional[str] = Query(default="/app/jira"),
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> JiraAuthUrlResponse:
    google_oauth_limiter.check(f"jrauth:{current_freelancer.id}:{get_client_ip(request)}")
    safe_redirect = redirect_after if (redirect_after or "").startswith("/app") else "/app/jira"
    auth_url, state = JiraService().create_auth_url(
        db,
        freelancer_id=current_freelancer.id,
        redirect_after=safe_redirect,
    )
    return JiraAuthUrlResponse(auth_url=auth_url, state=state)


@router.get("/integrations/jira/callback")
def jira_oauth_callback(
    request: Request,
    code: Optional[str] = Query(default=None),
    state: Optional[str] = Query(default=None),
    error: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
) -> RedirectResponse:
    settings = get_settings()
    base_app = settings.frontend_app_url.rstrip("/")

    if error or not code or not state:
        qs = urlencode({"jira": "error", "reason": (error or "missing_code_or_state")[:120]})
        return RedirectResponse(url=f"{base_app}/app/jira?{qs}", status_code=302)

    try:
        _conn, redirect_after = JiraService().complete_oauth_callback(
            db,
            code=code,
            state=state,
            ip_address=get_client_ip(request),
        )
        safe_path = redirect_after if redirect_after.startswith("/app") else "/app/jira"
        return RedirectResponse(url=f"{base_app}{safe_path}?jira=connected", status_code=302)
    except (AuthorizationError, BriefReadyError) as exc:
        qs = urlencode({"jira": "error", "reason": exc.message[:140]})
        return RedirectResponse(url=f"{base_app}/app/jira?{qs}", status_code=302)


@router.post("/integrations/jira/disconnect")
def disconnect_jira(
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    JiraService().disconnect(
        db,
        freelancer_id=current_freelancer.id,
        ip_address=get_client_ip(request),
    )
    return {"disconnected": True}


@router.get("/integrations/jira/sites", response_model=list[JiraSiteSchema])
def list_jira_sites(
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> list[JiraSiteSchema]:
    return JiraService().list_sites(db, current_freelancer.id)


@router.post("/integrations/jira/site", response_model=JiraIntegrationStatusSchema)
def select_jira_site(
    payload: SelectJiraSiteRequest,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> JiraIntegrationStatusSchema:
    return JiraService().select_site(
        db,
        freelancer_id=current_freelancer.id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.get("/integrations/jira/projects", response_model=list[JiraProjectSummarySchema])
def list_jira_projects(
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> list[JiraProjectSummarySchema]:
    return JiraService().list_projects(db, current_freelancer.id)


@router.post("/briefs/{brief_id}/jira/project", response_model=JiraProjectMappingSchema)
def select_jira_project_for_brief(
    brief_id: str,
    payload: SelectJiraProjectRequest,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> JiraProjectMappingSchema:
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    return JiraService().select_project(
        db,
        brief=brief,
        freelancer_id=current_freelancer.id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.get("/briefs/{brief_id}/jira", response_model=JiraDashboardSchema)
def get_jira_dashboard(
    brief_id: str,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> JiraDashboardSchema:
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    return JiraService().get_dashboard(db, brief)


@router.post("/briefs/{brief_id}/jira/push-backlog", response_model=JiraDashboardSchema)
def push_jira_backlog(
    brief_id: str,
    request: Request,
    current_freelancer: FreelancerRecord = Depends(get_current_freelancer),
    db: Session = Depends(get_db),
) -> JiraDashboardSchema:
    brief = get_owned_brief_or_404(db, brief_id, current_freelancer.id)
    return JiraService().push_backlog(
        db,
        brief=brief,
        freelancer_id=current_freelancer.id,
        ip_address=get_client_ip(request),
    )


@router.post("/webhooks/jira")
async def jira_webhook_receiver(
    request: Request,
    x_briefready_webhook_secret: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> dict:
    raw = await request.body()
    return JiraService().handle_webhook(
        db,
        raw_body=raw,
        secret_header=x_briefready_webhook_secret,
    )
