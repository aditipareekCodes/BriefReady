/**
 * Scope governance API (Scope Creep Radar round 3). Reuses the shared request helpers from ./api so
 * cookies, CSRF and translated error codes behave exactly like every other feature module.
 */
import { apiRequest, apiUpload } from './api';
import type { ScopeIntegrationScanResult } from '../types/brief';
import type {
  AnalysisBaseline,
  ClientScopeRequest,
  ProposalEditInput,
  ScopeActionName,
  ScopeDashboard,
  ScopeIntakeInput,
  ScopeRequest,
  ScopeVersion,
} from '../types/scope';

const base = (briefId: string) => `/api/briefs/${encodeURIComponent(briefId)}/scope-creep`;

export function listScopeRequestsApi(briefId: string): Promise<ScopeRequest[]> {
  return apiRequest<ScopeRequest[]>(base(briefId));
}

export function getScopeRequestApi(briefId: string, changeId: string): Promise<ScopeRequest> {
  return apiRequest<ScopeRequest>(`${base(briefId)}/${encodeURIComponent(changeId)}`);
}

export function fetchScopeDashboardApi(briefId: string): Promise<ScopeDashboard> {
  return apiRequest<ScopeDashboard>(`${base(briefId)}/summary`);
}

export function fetchScopeVersionsApi(briefId: string): Promise<ScopeVersion[]> {
  return apiRequest<ScopeVersion[]>(`/api/briefs/${encodeURIComponent(briefId)}/scope-versions`);
}

export function fetchAnalysisBaselineApi(briefId: string, changeId: string): Promise<AnalysisBaseline> {
  return apiRequest<AnalysisBaseline>(`${base(briefId)}/${encodeURIComponent(changeId)}/baseline`);
}

export function submitScopeRequestApi(
  briefId: string,
  input: ScopeIntakeInput,
  options: { onProgress?: (fraction: number) => void; signal?: AbortSignal } = {}
): Promise<ScopeRequest> {
  const form = new FormData();
  form.append('title', input.title);
  form.append('description', input.description);
  form.append('priority', input.priority);
  form.append('category', input.category);
  form.append('source', input.source);
  form.append('mode', input.mode ?? 'auto');
  if (input.relatedRequirementId) form.append('relatedRequirementId', input.relatedRequirementId);
  if (input.sourceRef) form.append('sourceRef', input.sourceRef);
  if (input.submittedByName) form.append('submittedByName', input.submittedByName);
  if (input.attachment) form.append('attachment', input.attachment, input.attachment.name);
  return apiUpload<ScopeRequest>(`${base(briefId)}/requests`, form, options);
}

export function editScopeProposalApi(briefId: string, changeId: string, payload: ProposalEditInput): Promise<ScopeRequest> {
  return apiRequest<ScopeRequest>(`${base(briefId)}/${encodeURIComponent(changeId)}/proposal`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function scopeActionApi(
  briefId: string,
  changeId: string,
  payload: { action: Exclude<ScopeActionName, 'edit_proposal' | 'reanalyze'>; note?: string; requirementId?: string }
): Promise<ScopeRequest> {
  return apiRequest<ScopeRequest>(`${base(briefId)}/${encodeURIComponent(changeId)}/action`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/** Clarification loop: re-classify the request with the client's answer (the earlier analysis is kept). */
export function reanalyzeScopeRequestApi(
  briefId: string,
  changeId: string,
  payload: { note?: string; expectedRevision?: number } = {}
): Promise<ScopeRequest> {
  return apiRequest<ScopeRequest>(`${base(briefId)}/${encodeURIComponent(changeId)}/reanalyze`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function scanScopeIntegrationsV3Api(briefId: string): Promise<ScopeIntegrationScanResult> {
  return apiRequest<ScopeIntegrationScanResult>(`${base(briefId)}/scan-integrations`, { method: 'POST' });
}

// --- client portal (access code / OTP always travel in the body) ---

const portal = (token: string) => `/api/client-portal/${encodeURIComponent(token)}/change-requests`;

export function listClientScopeRequestsApi(
  token: string,
  creds: { accessCode: string; otpCode?: string }
): Promise<ClientScopeRequest[]> {
  return apiRequest<ClientScopeRequest[]>(portal(token), { method: 'POST', body: JSON.stringify(creds) });
}

export function decideClientScopeRequestApi(
  token: string,
  changeId: string,
  payload: {
    accessCode: string;
    otpCode?: string;
    decision: 'accept' | 'reject' | 'request_clarification';
    note?: string;
  }
): Promise<ClientScopeRequest> {
  return apiRequest<ClientScopeRequest>(`${portal(token)}/${encodeURIComponent(changeId)}/decision`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function submitClientScopeRequestApi(
  token: string,
  payload: { accessCode: string; otpCode?: string; title: string; requestText: string }
): Promise<ClientScopeRequest> {
  return apiRequest<ClientScopeRequest>(`${portal(token)}/submit`, { method: 'POST', body: JSON.stringify(payload) });
}

// --- Scope baseline (Option 1 for BUG-004): freelancer locks, client approves in the portal ---

export interface ClientScopeBaseline {
  versionId: string;
  versionNumber: number;
  status: 'pending_signatures' | 'approved' | 'superseded';
  freelancerApprovedAt?: string | null;
  clientApprovedAt?: string | null;
  hashPrefix: string;
  budgetRange?: string | null;
  targetDeadline?: string | null;
  requirements: string[];
}

export function getClientScopeBaselineApi(
  token: string,
  payload: { accessCode: string; otpCode?: string }
): Promise<{ baseline: ClientScopeBaseline | null }> {
  return apiRequest<{ baseline: ClientScopeBaseline | null }>(
    `/api/client-portal/${encodeURIComponent(token)}/scope-baseline`,
    { method: 'POST', body: JSON.stringify(payload) }
  );
}

export function approveClientScopeBaselineApi(
  token: string,
  payload: { accessCode: string; otpCode?: string; versionId: string }
): Promise<unknown> {
  return apiRequest<unknown>(`/api/client-portal/${encodeURIComponent(token)}/agreement/approve`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
