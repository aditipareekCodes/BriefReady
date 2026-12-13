"""
Pydantic schemas for the GitHub Requirement Coverage Tracker (round 3).

All responses are camelCase (CamelModel). No schema in this module ever carries an OAuth token.
Issue / PR / commit text returned here is untrusted third-party content: clients must render it as text.
"""
from typing import Literal, Optional

from pydantic import Field

from .schemas import CamelModel

DevStatus = Literal["not_started", "in_progress", "in_review", "merged"]
AcceptanceStatus = Literal["not_tested", "pending_review", "accepted", "rejected", "needs_rework"]
ConnectionStatus = Literal["unconfigured", "disconnected", "connected", "revoked", "error"]
WorkItemKind = Literal["pull_request", "commit"]
IssueStateFilter = Literal["open", "closed", "all"]


class GitHubConfigItemSchema(CamelModel):
    name: str
    required: bool
    configured: bool
    value_hint: Optional[str] = None  # only non-secret values (e.g. callback URL) are ever echoed


class GitHubConnectionStatusSchema(CamelModel):
    configured: bool
    connected: bool
    status: ConnectionStatus
    github_login: Optional[str] = None
    github_name: Optional[str] = None
    callback_url: str
    webhook_url: str
    webhook_secret_configured: bool = False
    granted_scopes: list[str] = Field(default_factory=list)
    requested_scopes: list[str] = Field(default_factory=list)
    last_validated_at: Optional[str] = None
    last_error_code: Optional[str] = None
    config_items: list[GitHubConfigItemSchema] = Field(default_factory=list)
    message: str


class GitHubRepoMappingDetailSchema(CamelModel):
    id: str
    brief_id: str
    repo_id: Optional[str] = None
    repo_owner: str
    repo_name: str
    full_name: str
    default_branch: str
    html_url: Optional[str] = None
    is_private: bool = False
    webhook_configured: bool = False
    last_synced_at: Optional[str] = None
    last_sync_status: Optional[str] = None
    last_sync_error: Optional[str] = None
    updated_at: str


class GitHubIssueSummarySchema(CamelModel):
    id: Optional[str] = None
    number: int
    title: str
    body_excerpt: str = ""
    labels: list[str] = Field(default_factory=list)
    assignee: Optional[str] = None
    author: Optional[str] = None
    state: str
    created_at: Optional[str] = None
    updated_at: Optional[str] = None
    url: str
    linked_requirement_id: Optional[str] = None
    linked_requirement_code: Optional[str] = None


class GitHubIssueListResponse(CamelModel):
    repo_full_name: str
    state: IssueStateFilter
    query: str = ""
    page: int
    per_page: int
    has_next: bool = False
    total_count: Optional[int] = None
    items: list[GitHubIssueSummarySchema] = Field(default_factory=list)


class GitHubIssueMappingDetailSchema(CamelModel):
    id: str
    requirement_id: str
    requirement_code: str
    repo_full_name: str
    issue_number: int
    issue_url: str
    issue_title: str
    issue_state: str
    issue_body_excerpt: Optional[str] = None
    labels: list[str] = Field(default_factory=list)
    assignee: Optional[str] = None
    issue_created_at: Optional[str] = None
    issue_updated_at: Optional[str] = None
    link_source: str
    mapping_status: str
    mapped_by: Optional[str] = None
    last_synced_at: Optional[str] = None
    created_at: str
    updated_at: str


class GitHubWorkLinkSchema(CamelModel):
    id: str
    requirement_id: Optional[str] = None
    requirement_code: Optional[str] = None
    repo_full_name: str
    kind: WorkItemKind
    external_id: str
    display_id: str
    title: str
    url: str
    state: str
    is_draft: bool = False
    merged: bool = False
    merged_at: Optional[str] = None
    review_state: Optional[str] = None
    author: Optional[str] = None
    head_branch: Optional[str] = None
    link_source: str
    link_status: str
    linked_by: Optional[str] = None
    source_updated_at: Optional[str] = None
    created_at: str
    updated_at: str


class GitHubTraceEventSchema(CamelModel):
    id: str
    requirement_id: Optional[str] = None
    mapping_id: Optional[str] = None
    event_type: str
    from_value: Optional[str] = None
    to_value: Optional[str] = None
    actor: Optional[str] = None
    note: Optional[str] = None
    created_at: str


class GitHubSyncRunSchema(CamelModel):
    id: str
    repo_full_name: str
    trigger: str
    status: str
    issues_seen: int = 0
    pulls_seen: int = 0
    commits_seen: int = 0
    links_created: int = 0
    rate_limit_remaining: Optional[int] = None
    rate_limit_reset_at: Optional[str] = None
    error_code: Optional[str] = None
    error_message: Optional[str] = None
    started_at: str
    finished_at: Optional[str] = None


class GitHubWebhookEventSchema(CamelModel):
    id: str
    event_type: str
    action: Optional[str] = None
    repo_full_name: str
    requirement_code: Optional[str] = None
    payload_summary: str
    flagged_out_of_scope: bool = False
    processing_status: str = "processed"
    processing_error: Optional[str] = None
    created_at: str


class CoverageMetricSchema(CamelModel):
    numerator: int
    denominator: int
    percent: int


class GitHubTraceRowSchema(CamelModel):
    requirement_id: str
    requirement_code: str
    title: str
    impact_level: str
    scope_bucket: str
    issue: Optional[GitHubIssueMappingDetailSchema] = None
    pull_requests: list[GitHubWorkLinkSchema] = Field(default_factory=list)
    commit_count: int = 0
    dev_status: DevStatus
    acceptance_status: AcceptanceStatus = "not_tested"
    acceptance_note: Optional[str] = None
    accepted_by: Optional[str] = None
    acceptance_updated_at: Optional[str] = None
    is_unmapped: bool = True
    last_updated: Optional[str] = None


class GitHubTraceabilityDashboardSchema(CamelModel):
    brief_id: str
    brief_name: str
    repo_mapping: Optional[GitHubRepoMappingDetailSchema] = None
    total_approved: int
    not_started: int
    in_progress: int
    in_review: int
    merged: int
    unmapped: int
    awaiting_acceptance: int
    accepted: int
    development_coverage: CoverageMetricSchema
    implementation_coverage: CoverageMetricSchema
    acceptance_coverage: CoverageMetricSchema
    # Requirements with an active issue mapping in the selected repository (= total_approved - unmapped).
    mapped: int = 0
    mapping_coverage: Optional[CoverageMetricSchema] = None
    # Set while GitHub's rate limit (primary or secondary) is in force: no sync calls GitHub before this time.
    rate_limited_until: Optional[str] = None
    rows: list[GitHubTraceRowSchema] = Field(default_factory=list)
    needs_review: list[GitHubWorkLinkSchema] = Field(default_factory=list)
    recent_events: list[GitHubWebhookEventSchema] = Field(default_factory=list)
    sync_runs: list[GitHubSyncRunSchema] = Field(default_factory=list)
    last_successful_sync_at: Optional[str] = None
    webhook_secret_configured: bool = False
    webhook_url: str = ""
    # Backwards-compatible counters used by earlier clients/tests.
    total_confirmed_requirements: int = 0
    issues_created: int = 0
    verification_disclaimer: str = (
        "A merged pull request means code was integrated. It does not mean the requirement was accepted: "
        "acceptance is recorded separately after functional verification."
    )


class GitHubAcceptanceCriterionSchema(CamelModel):
    id: str
    given_clause: str
    when_clause: str
    then_clause: str
    test_status: str


class GitHubRequirementDetailSchema(CamelModel):
    row: GitHubTraceRowSchema
    explanation: str
    repo_full_name: Optional[str] = None
    mapping_history: list[GitHubIssueMappingDetailSchema] = Field(default_factory=list)
    pull_requests: list[GitHubWorkLinkSchema] = Field(default_factory=list)
    commits: list[GitHubWorkLinkSchema] = Field(default_factory=list)
    dismissed_links: list[GitHubWorkLinkSchema] = Field(default_factory=list)
    history: list[GitHubTraceEventSchema] = Field(default_factory=list)
    acceptance_criteria: list[GitHubAcceptanceCriterionSchema] = Field(default_factory=list)


class LinkIssueRequest(CamelModel):
    issue_number: int = Field(ge=1, le=10_000_000)
    replace_existing: bool = False
    note: Optional[str] = Field(default=None, max_length=1000)


class AcceptanceUpdateRequest(CamelModel):
    status: AcceptanceStatus
    note: Optional[str] = Field(default=None, max_length=2000)


class ManualWorkItemLinkRequest(CamelModel):
    kind: WorkItemKind
    # PR number (e.g. "42" or "#42") or commit SHA (7-40 hex chars)
    reference: str = Field(min_length=1, max_length=64)


class AssignWorkLinkRequest(CamelModel):
    requirement_id: str = Field(min_length=1, max_length=80)


class GitHubSyncResponse(CamelModel):
    run: GitHubSyncRunSchema
    dashboard: GitHubTraceabilityDashboardSchema
