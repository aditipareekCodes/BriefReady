/**
 * GitHub Requirement Coverage Tracker types (mirror backend/app/schemas_github.py).
 * Issue / PR / commit titles, bodies, branch names and logins are untrusted third-party text: render as text only.
 */

export type GitHubDevStatus = 'not_started' | 'in_progress' | 'in_review' | 'merged';
export type GitHubAcceptanceStatus = 'not_tested' | 'pending_review' | 'accepted' | 'rejected' | 'needs_rework';
export type GitHubConnectionState = 'unconfigured' | 'disconnected' | 'connected' | 'revoked' | 'error';
export type GitHubWorkItemKind = 'pull_request' | 'commit';
export type GitHubIssueStateFilter = 'open' | 'closed' | 'all';

export const GITHUB_DEV_STATUSES: readonly GitHubDevStatus[] = ['not_started', 'in_progress', 'in_review', 'merged'];
export const GITHUB_ACCEPTANCE_STATUSES: readonly GitHubAcceptanceStatus[] = [
  'not_tested',
  'pending_review',
  'accepted',
  'rejected',
  'needs_rework',
];

export interface GitHubConfigItem {
  name: string;
  required: boolean;
  configured: boolean;
  valueHint?: string | null;
}

export interface GitHubConnectionStatus {
  configured: boolean;
  connected: boolean;
  status: GitHubConnectionState;
  githubLogin?: string | null;
  githubName?: string | null;
  callbackUrl: string;
  webhookUrl: string;
  webhookSecretConfigured: boolean;
  grantedScopes: string[];
  requestedScopes: string[];
  lastValidatedAt?: string | null;
  lastErrorCode?: string | null;
  configItems: GitHubConfigItem[];
  message: string;
}

export interface GitHubRepoOption {
  id: string;
  name: string;
  fullName: string;
  owner: string;
  private: boolean;
  defaultBranch: string;
  htmlUrl: string;
}

export interface GitHubRepoMappingDetail {
  id: string;
  briefId: string;
  repoId?: string | null;
  repoOwner: string;
  repoName: string;
  fullName: string;
  defaultBranch: string;
  htmlUrl?: string | null;
  isPrivate: boolean;
  webhookConfigured: boolean;
  lastSyncedAt?: string | null;
  lastSyncStatus?: string | null;
  lastSyncError?: string | null;
  updatedAt: string;
}

export interface GitHubIssueSummary {
  id?: string | null;
  number: number;
  title: string;
  bodyExcerpt: string;
  labels: string[];
  assignee?: string | null;
  author?: string | null;
  state: string;
  createdAt?: string | null;
  updatedAt?: string | null;
  url: string;
  linkedRequirementId?: string | null;
  linkedRequirementCode?: string | null;
}

export interface GitHubIssueList {
  repoFullName: string;
  state: GitHubIssueStateFilter;
  query: string;
  page: number;
  perPage: number;
  hasNext: boolean;
  totalCount?: number | null;
  items: GitHubIssueSummary[];
}

export interface GitHubIssueMappingDetail {
  id: string;
  requirementId: string;
  requirementCode: string;
  repoFullName: string;
  issueNumber: number;
  issueUrl: string;
  issueTitle: string;
  issueState: string;
  issueBodyExcerpt?: string | null;
  labels: string[];
  assignee?: string | null;
  issueCreatedAt?: string | null;
  issueUpdatedAt?: string | null;
  linkSource: string;
  mappingStatus: string;
  mappedBy?: string | null;
  lastSyncedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GitHubWorkLink {
  id: string;
  requirementId?: string | null;
  requirementCode?: string | null;
  repoFullName: string;
  kind: GitHubWorkItemKind;
  externalId: string;
  displayId: string;
  title: string;
  url: string;
  state: string;
  isDraft: boolean;
  merged: boolean;
  mergedAt?: string | null;
  reviewState?: string | null;
  author?: string | null;
  headBranch?: string | null;
  linkSource: string;
  linkStatus: string;
  linkedBy?: string | null;
  sourceUpdatedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GitHubTraceEvent {
  id: string;
  requirementId?: string | null;
  mappingId?: string | null;
  eventType: string;
  fromValue?: string | null;
  toValue?: string | null;
  actor?: string | null;
  note?: string | null;
  createdAt: string;
}

export interface GitHubSyncRun {
  id: string;
  repoFullName: string;
  trigger: string;
  status: string;
  issuesSeen: number;
  pullsSeen: number;
  commitsSeen: number;
  linksCreated: number;
  rateLimitRemaining?: number | null;
  rateLimitResetAt?: string | null;
  errorCode?: string | null;
  errorMessage?: string | null;
  startedAt: string;
  finishedAt?: string | null;
}

export interface GitHubWebhookEvent {
  id: string;
  eventType: string;
  action?: string | null;
  repoFullName: string;
  requirementCode?: string | null;
  payloadSummary: string;
  flaggedOutOfScope: boolean;
  processingStatus: string;
  processingError?: string | null;
  createdAt: string;
}

export interface GitHubCoverageMetric {
  numerator: number;
  denominator: number;
  percent: number;
}

export interface GitHubTraceRow {
  requirementId: string;
  requirementCode: string;
  title: string;
  impactLevel: string;
  scopeBucket: string;
  issue?: GitHubIssueMappingDetail | null;
  pullRequests: GitHubWorkLink[];
  commitCount: number;
  devStatus: GitHubDevStatus;
  acceptanceStatus: GitHubAcceptanceStatus;
  acceptanceNote?: string | null;
  acceptedBy?: string | null;
  acceptanceUpdatedAt?: string | null;
  isUnmapped: boolean;
  lastUpdated?: string | null;
}

export interface GitHubTraceabilityDashboard {
  briefId: string;
  briefName: string;
  repoMapping?: GitHubRepoMappingDetail | null;
  totalApproved: number;
  notStarted: number;
  inProgress: number;
  inReview: number;
  merged: number;
  unmapped: number;
  awaitingAcceptance: number;
  accepted: number;
  developmentCoverage: GitHubCoverageMetric;
  implementationCoverage: GitHubCoverageMetric;
  acceptanceCoverage: GitHubCoverageMetric;
  /** Approved requirements with an active issue mapping in the selected repository. */
  mapped: number;
  mappingCoverage?: GitHubCoverageMetric | null;
  /** While set (and in the future) GitHub's rate limit is in force: syncing is paused until then. */
  rateLimitedUntil?: string | null;
  rows: GitHubTraceRow[];
  needsReview: GitHubWorkLink[];
  recentEvents: GitHubWebhookEvent[];
  syncRuns: GitHubSyncRun[];
  lastSuccessfulSyncAt?: string | null;
  webhookSecretConfigured: boolean;
  webhookUrl: string;
  totalConfirmedRequirements: number;
  issuesCreated: number;
  verificationDisclaimer: string;
}

export interface GitHubAcceptanceCriterion {
  id: string;
  givenClause: string;
  whenClause: string;
  thenClause: string;
  testStatus: string;
}

export interface GitHubRequirementDetail {
  row: GitHubTraceRow;
  explanation: string;
  repoFullName?: string | null;
  mappingHistory: GitHubIssueMappingDetail[];
  pullRequests: GitHubWorkLink[];
  commits: GitHubWorkLink[];
  dismissedLinks: GitHubWorkLink[];
  history: GitHubTraceEvent[];
  acceptanceCriteria: GitHubAcceptanceCriterion[];
}
