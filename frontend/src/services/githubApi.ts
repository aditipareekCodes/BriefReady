import { apiRequest } from './api';
import type {
  GitHubAcceptanceStatus,
  GitHubConnectionStatus,
  GitHubIssueList,
  GitHubIssueStateFilter,
  GitHubRepoMappingDetail,
  GitHubRepoOption,
  GitHubRequirementDetail,
  GitHubSyncRun,
  GitHubTraceabilityDashboard,
  GitHubWorkItemKind,
} from '../types/github';

const enc = encodeURIComponent;
const base = (briefId: string) => `/api/briefs/${enc(briefId)}/github`;

// ── Account connection ──

export function getGitHubConnectionStatus(): Promise<GitHubConnectionStatus> {
  return apiRequest<GitHubConnectionStatus>('/api/integrations/github/status');
}

export function getGitHubAuthUrl(redirectAfter = '/app/github'): Promise<{ authUrl: string; state: string }> {
  return apiRequest(`/api/integrations/github/auth-url?redirect_after=${enc(redirectAfter)}`);
}

export function disconnectGitHubAccount(): Promise<{ disconnected: boolean }> {
  return apiRequest('/api/integrations/github/disconnect', { method: 'POST' });
}

export function listGitHubRepositories(query = ''): Promise<GitHubRepoOption[]> {
  const qs = query ? `?query=${enc(query)}` : '';
  return apiRequest<GitHubRepoOption[]>(`/api/integrations/github/repos${qs}`);
}

// ── Repository for a brief ──

export function selectGitHubRepository(briefId: string, repo: GitHubRepoOption): Promise<GitHubRepoMappingDetail> {
  return apiRequest<GitHubRepoMappingDetail>(`${base(briefId)}/repository`, {
    method: 'POST',
    body: JSON.stringify({
      repoOwner: repo.owner || repo.fullName.split('/')[0],
      repoName: repo.name || repo.fullName.split('/')[1],
      repoId: repo.id,
      defaultBranch: repo.defaultBranch || 'main',
    }),
  });
}

export function disconnectGitHubRepository(briefId: string): Promise<{ disconnected: boolean }> {
  return apiRequest(`${base(briefId)}/repository`, { method: 'DELETE' });
}

// ── Dashboard & detail ──

export function getGitHubTraceability(briefId: string): Promise<GitHubTraceabilityDashboard> {
  return apiRequest<GitHubTraceabilityDashboard>(`${base(briefId)}/coverage`);
}

export function getGitHubRequirementDetail(briefId: string, requirementId: string): Promise<GitHubRequirementDetail> {
  return apiRequest<GitHubRequirementDetail>(`${base(briefId)}/requirements/${enc(requirementId)}`);
}

export function listGitHubIssues(
  briefId: string,
  params: { state: GitHubIssueStateFilter; q?: string; page?: number; perPage?: number }
): Promise<GitHubIssueList> {
  const qs = new URLSearchParams({
    state: params.state,
    q: params.q ?? '',
    page: String(params.page ?? 1),
    per_page: String(params.perPage ?? 10),
  });
  return apiRequest<GitHubIssueList>(`${base(briefId)}/issues?${qs.toString()}`);
}

// ── Issue mapping ──

export function linkGitHubIssue(
  briefId: string,
  requirementId: string,
  issueNumber: number,
  replaceExisting = false
): Promise<GitHubRequirementDetail> {
  return apiRequest<GitHubRequirementDetail>(`${base(briefId)}/requirements/${enc(requirementId)}/issue-link`, {
    method: 'POST',
    body: JSON.stringify({ issueNumber, replaceExisting }),
  });
}

export function unlinkGitHubIssue(briefId: string, requirementId: string): Promise<GitHubRequirementDetail> {
  return apiRequest<GitHubRequirementDetail>(`${base(briefId)}/requirements/${enc(requirementId)}/issue-link`, {
    method: 'DELETE',
  });
}

export function createGitHubIssueForRequirement(briefId: string, requirementId: string): Promise<GitHubRequirementDetail> {
  return apiRequest<GitHubRequirementDetail>(`${base(briefId)}/requirements/${enc(requirementId)}/create-issue`, {
    method: 'POST',
  });
}

export function pushApprovedRequirementsToGitHub(briefId: string): Promise<GitHubTraceabilityDashboard> {
  return apiRequest<GitHubTraceabilityDashboard>(`${base(briefId)}/push-issues`, { method: 'POST' });
}

// ── Acceptance ──

export function updateGitHubAcceptance(
  briefId: string,
  requirementId: string,
  status: GitHubAcceptanceStatus,
  note?: string
): Promise<GitHubRequirementDetail> {
  return apiRequest<GitHubRequirementDetail>(`${base(briefId)}/requirements/${enc(requirementId)}/acceptance`, {
    method: 'PUT',
    body: JSON.stringify({ status, note: note?.trim() ? note.trim() : null }),
  });
}

// ── PR / commit links ──

export function linkGitHubWorkItem(
  briefId: string,
  requirementId: string,
  kind: GitHubWorkItemKind,
  reference: string
): Promise<GitHubRequirementDetail> {
  return apiRequest<GitHubRequirementDetail>(`${base(briefId)}/requirements/${enc(requirementId)}/work-items`, {
    method: 'POST',
    body: JSON.stringify({ kind, reference }),
  });
}

export function assignGitHubWorkLink(
  briefId: string,
  linkId: string,
  requirementId: string
): Promise<GitHubTraceabilityDashboard> {
  return apiRequest<GitHubTraceabilityDashboard>(`${base(briefId)}/work-links/${enc(linkId)}/link`, {
    method: 'POST',
    body: JSON.stringify({ requirementId }),
  });
}

export function dismissGitHubWorkLink(briefId: string, linkId: string): Promise<GitHubTraceabilityDashboard> {
  return apiRequest<GitHubTraceabilityDashboard>(`${base(briefId)}/work-links/${enc(linkId)}/dismiss`, {
    method: 'POST',
  });
}

// ── Sync ──

export function syncGitHubRepository(briefId: string): Promise<GitHubTraceabilityDashboard> {
  return apiRequest<GitHubTraceabilityDashboard>(`${base(briefId)}/sync`, { method: 'POST' });
}

export function listGitHubSyncRuns(briefId: string, limit = 20): Promise<GitHubSyncRun[]> {
  return apiRequest<GitHubSyncRun[]>(`${base(briefId)}/sync-runs?limit=${limit}`);
}
