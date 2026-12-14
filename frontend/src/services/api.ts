import type {
  AnalyzeBriefInput,
  CompareScopeInput,
} from '../hooks/briefContext';
import type {
  AuthStateResponse,
  AcceptanceTestItem,
  AgreementVerifyResult,
  AmbiguityDashboard,
  ApprovedBriefVersion,
  BackendHealth,
  BlueprintElement,
  BlueprintLayoutType,
  BriefMemoryApplication,
  BriefMemoryContextResponse,
  ChangeRequestAction,
  ChangeRequestItem,
  ClientChangeRequestItem,
  ScopeIntegrationScanResult,
  ScopeRadarSummary,
  ClarityLoopDashboard,
  ClientBlueprintFeedbackItemInput,
  ClientBlueprintPayload,
  ClientInvitationSummary,
  ClientMemoryItem,
  ClientPortalMetadata,
  ClientPortalQuestionnairePayload,
  ClientPortalSubmitPayload,
  ClientPortalSubmitResponse,
  ClientProfileSummary,
  ClientQuestion,
  ClientQuestionResponse,
  ClientVoiceAnswerResponse,
  ConversationalNextResponse,
  CreateInvitationResponse,
  DeveloperReviewStatus,
  ExpectationStatus,
  FeasibilityAssessment,
  FeasibilityConflict,
  FinalBriefContent,
  ForgotPasswordResponse,
  FreelancerProfile,
  FreelancerVoiceQuestionsResponse,
  GitHubCoverageDashboard,
  GitHubIntegrationStatus,
  GitHubRepoMapping,
  GitHubRepoSummary,
  GoogleIntegrationStatus,
  JiraDashboard,
  JiraIntegrationStatus,
  JiraProjectMapping,
  JiraProjectSummary,
  JiraSite,
  MeetingAttendee,
  MeetingItem,
  MeetingSuggestionItem,
  MeetingTranscriptItem,
  MemoryCategory,
  MemoryStatus,
  ProductBlueprint,
  ProjectBrief,
  RequestOtpResponse,
  RequirementClarification,
  RequirementItem,
  ScopeScenario,
  SessionSummary,
  SupportedLanguage,
  TestIntegrityResult,
  VagueTermItem,
  VerifyResetOtpResponse,
  VoiceCapabilities,
} from '../types/brief';

import { getActiveLanguage, translateErrorCode } from '../i18n';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';

let inMemoryCsrfToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setInMemoryCsrfToken(token: string | null): void {
  inMemoryCsrfToken = token;
}

export function setOnUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

/**
 * Only a 401 that means "the workspace session is gone" may sign the user out locally. Other 401s
 * (wrong current password, rejected Jira API token, expired Jira authorization) are ordinary,
 * recoverable errors for the action and must not end a still-valid session.
 */
const SESSION_LOSS_CODES = new Set(['authentication_required', 'session_expired', 'account_inactive']);

function isSessionLoss(status: number, data: unknown): boolean {
  if (status !== 401) return false;
  const code = (data as { error?: unknown } | null)?.error;
  return typeof code !== 'string' || !code || SESSION_LOSS_CODES.has(code);
}

function readCsrfCookie(): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(/(?:^|;\s*)briefready_csrf=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

export class ApiError extends Error {
  status: number;
  code: string;
  isNetworkError: boolean;
  /** Original (English) server message, kept for debugging and as a fallback. */
  serverMessage = '';

  constructor(message: string, status = 0, code = 'api_error', isNetworkError = false) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.isNetworkError = isNetworkError;
  }
}

/**
 * Convert a FastAPI error body into an ApiError.
 * - BriefReady errors look like {"error": "<code>", "detail": "<English message>"}.
 * - FastAPI/Pydantic validation errors look like {"detail": [{"loc": [...], "msg": "..."}]}.
 * When the active language has a translation for the stable error code it is used; otherwise the
 * server's message is preserved as the fallback so no useful detail is lost.
 */
export function buildApiError(status: number, data: unknown): ApiError {
  const errObj = (data ?? {}) as { detail?: unknown; error?: string };
  let code = typeof errObj.error === 'string' && errObj.error ? errObj.error : '';
  let serverMessage = '';
  if (typeof errObj.detail === 'string') {
    serverMessage = errObj.detail;
  } else if (Array.isArray(errObj.detail)) {
    code = code || 'validation_error';
    serverMessage = errObj.detail
      .map((d) => {
        const item = d as { loc?: unknown[]; msg?: string };
        const field = Array.isArray(item.loc) ? String(item.loc[item.loc.length - 1] ?? '') : '';
        return field && item.msg ? `${field}: ${item.msg}` : item.msg ?? '';
      })
      .filter(Boolean)
      .join('; ');
  }
  if (!code) {
    code = status === 429 ? 'rate_limit_exceeded' : 'http_error';
  }
  const translated = translateErrorCode(code);
  const message =
    translated && (getActiveLanguage() !== 'en' || !serverMessage || code === 'validation_error')
      ? code === 'validation_error' && serverMessage && getActiveLanguage() === 'en'
        ? `${translated} (${serverMessage})`
        : translated
      : serverMessage || translated || `Request failed with status ${status}`;
  const err = new ApiError(message, status, code, false);
  err.serverMessage = serverMessage;
  return err;
}

/** Shared JSON request helper (cookies + CSRF + translated errors). Feature API modules reuse it. */
export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const url = `${API_BASE}${path}`;
  const method = (init?.method ?? 'GET').toUpperCase();
  const isPublicPortal = path.startsWith('/api/client-portal/');
  const isAuthBootstrap =
    path.startsWith('/api/auth/login') ||
    path.startsWith('/api/auth/register') ||
    path.startsWith('/api/auth/forgot-password') ||
    path.startsWith('/api/auth/reset-password') ||
    path === '/api/auth/me';

  const csrfToken = inMemoryCsrfToken ?? readCsrfCookie();
  const csrfHeader: Record<string, string> =
    !isPublicPortal &&
    csrfToken &&
    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)
      ? { 'X-CSRF-Token': csrfToken }
      : {};

  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...csrfHeader,
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new ApiError(
      translateErrorCode('network_error') ??
        'Unable to reach BriefReady backend server. Make sure FastAPI is running on port 8000.',
      0,
      'network_error',
      true
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    if (isSessionLoss(response.status, data) && !isPublicPortal && !isAuthBootstrap && unauthorizedHandler) {
      unauthorizedHandler();
    }
    throw buildApiError(response.status, data);
  }

  return data as T;
}

/**
 * Authenticated multipart upload for freelancer workspace routes (cookie session + CSRF header),
 * with upload progress and abort support. Feature API modules reuse it.
 */
export function apiUpload<T>(
  path: string,
  form: FormData,
  options: { onProgress?: (fraction: number) => void; signal?: AbortSignal } = {}
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE}${path}`);
    xhr.withCredentials = true;
    xhr.responseType = 'json';
    const csrfToken = inMemoryCsrfToken ?? readCsrfCookie();
    if (csrfToken) xhr.setRequestHeader('X-CSRF-Token', csrfToken);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && options.onProgress) options.onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(xhr.response as T);
      } else {
        if (isSessionLoss(xhr.status, xhr.response) && unauthorizedHandler) unauthorizedHandler();
        reject(buildApiError(xhr.status, xhr.response));
      }
    };
    xhr.onerror = () =>
      reject(new ApiError(translateErrorCode('network_error') ?? 'Network error', 0, 'network_error', true));
    xhr.onabort = () => reject(new ApiError('Upload cancelled', 0, 'aborted', false));
    if (options.signal) {
      if (options.signal.aborted) {
        reject(new ApiError('Upload cancelled', 0, 'aborted', false));
        return;
      }
      options.signal.addEventListener('abort', () => xhr.abort(), { once: true });
    }
    xhr.send(form);
  });
}

export function fetchBackendHealth(): Promise<BackendHealth> {
  return apiRequest<BackendHealth>('/api/health');
}

export function fetchBriefs(): Promise<ProjectBrief[]> {
  return apiRequest<ProjectBrief[]>('/api/briefs');
}

export function analyzeBriefApi(input: AnalyzeBriefInput): Promise<ProjectBrief> {
  return apiRequest<ProjectBrief>('/api/briefs/analyze', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateBriefMetaApi(
  briefId: string,
  patch: Partial<
    Pick<
      ProjectBrief,
      'name' | 'clientName' | 'status' | 'projectContext' | 'targetDeadline' | 'budgetRange'
    >
  >
): Promise<ProjectBrief> {
  return apiRequest<ProjectBrief>(`/api/briefs/${briefId}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function deleteBriefApi(briefId: string): Promise<void> {
  return apiRequest<void>(`/api/briefs/${briefId}`, {
    method: 'DELETE',
  });
}

export function addRequirementApi(
  briefId: string,
  req: Omit<RequirementItem, 'id'>
): Promise<ProjectBrief> {
  return apiRequest<ProjectBrief>(`/api/briefs/${briefId}/requirements`, {
    method: 'POST',
    body: JSON.stringify(req),
  });
}

export function updateRequirementApi(
  briefId: string,
  reqId: string,
  patch: Partial<RequirementItem>
): Promise<ProjectBrief> {
  return apiRequest<ProjectBrief>(`/api/briefs/${briefId}/requirements/${reqId}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function deleteRequirementApi(briefId: string, reqId: string): Promise<ProjectBrief> {
  return apiRequest<ProjectBrief>(`/api/briefs/${briefId}/requirements/${reqId}`, {
    method: 'DELETE',
  });
}

export function toggleRiskApi(briefId: string, riskId: string): Promise<ProjectBrief> {
  return apiRequest<ProjectBrief>(`/api/briefs/${briefId}/risks/${riskId}/toggle`, {
    method: 'POST',
  });
}

export function resolveDecisionApi(
  briefId: string,
  decisionId: string,
  answer?: string
): Promise<ProjectBrief> {
  return apiRequest<ProjectBrief>(`/api/briefs/${briefId}/decisions/${decisionId}/resolve`, {
    method: 'POST',
    body: JSON.stringify({ answer: answer || null }),
  });
}

export function reopenDecisionApi(briefId: string, decisionId: string): Promise<ProjectBrief> {
  return apiRequest<ProjectBrief>(`/api/briefs/${briefId}/decisions/${decisionId}/reopen`, {
    method: 'POST',
  });
}

export function deferDecisionApi(briefId: string, decisionId: string): Promise<ProjectBrief> {
  return apiRequest<ProjectBrief>(`/api/briefs/${briefId}/decisions/${decisionId}/defer`, {
    method: 'POST',
  });
}

export function addQuestionApi(
  briefId: string,
  question: Omit<ClientQuestion, 'id'>
): Promise<ProjectBrief> {
  return apiRequest<ProjectBrief>(`/api/briefs/${briefId}/questions`, {
    method: 'POST',
    body: JSON.stringify(question),
  });
}

export function answerQuestionApi(
  briefId: string,
  questionId: string,
  answer: string
): Promise<ProjectBrief> {
  return apiRequest<ProjectBrief>(`/api/briefs/${briefId}/questions/${questionId}/answer`, {
    method: 'POST',
    body: JSON.stringify({ answer }),
  });
}

export function markQuestionSentApi(briefId: string, questionId: string): Promise<ProjectBrief> {
  return apiRequest<ProjectBrief>(`/api/briefs/${briefId}/questions/${questionId}/sent`, {
    method: 'POST',
  });
}

export function compareScopeApi(
  briefId: string,
  input: CompareScopeInput & { mode?: 'auto' | 'demo' | 'gemini' }
): Promise<ScopeScenario> {
  return apiRequest<ScopeScenario>(`/api/briefs/${briefId}/scenarios/compare`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateScenarioStatusApi(
  briefId: string,
  scenarioId: string,
  status: ScopeScenario['status']
): Promise<ProjectBrief> {
  return apiRequest<ProjectBrief>(`/api/briefs/${briefId}/scenarios/${scenarioId}`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}

export function updateFinalBriefApi(
  briefId: string,
  finalBrief: FinalBriefContent
): Promise<ProjectBrief> {
  return apiRequest<ProjectBrief>(`/api/briefs/${briefId}/final-brief`, {
    method: 'PUT',
    body: JSON.stringify(finalBrief),
  });
}

export function regenerateFinalBriefApi(briefId: string): Promise<ProjectBrief> {
  return apiRequest<ProjectBrief>(`/api/briefs/${briefId}/final-brief/regenerate`, {
    method: 'POST',
  });
}

export function resetDemoApi(): Promise<ProjectBrief[]> {
  return apiRequest<ProjectBrief[]>('/api/demo/reset', {
    method: 'POST',
  });
}

// --- Client Clarification Portal APIs ---
export function listAllInvitationsApi(): Promise<ClientInvitationSummary[]> {
  return apiRequest<ClientInvitationSummary[]>('/api/invitations');
}

export function listInvitationsApi(briefId: string): Promise<ClientInvitationSummary[]> {
  return apiRequest<ClientInvitationSummary[]>(`/api/briefs/${briefId}/invitations`);
}

export function createInvitationApi(
  briefId: string,
  payload: {
    clientEmail?: string;
    expiresInDays?: number;
    requireEmailOtp?: boolean;
    includeBlueprint?: boolean;
    mode?: 'auto' | 'demo' | 'gemini';
  }
): Promise<CreateInvitationResponse> {
  return apiRequest<CreateInvitationResponse>(`/api/briefs/${briefId}/invitations`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function revokeInvitationApi(
  briefId: string,
  invitationId: string
): Promise<ClientInvitationSummary> {
  return apiRequest<ClientInvitationSummary>(
    `/api/briefs/${briefId}/invitations/${invitationId}/revoke`,
    { method: 'POST' }
  );
}

export function regenerateInvitationApi(
  briefId: string,
  invitationId: string
): Promise<CreateInvitationResponse> {
  return apiRequest<CreateInvitationResponse>(
    `/api/briefs/${briefId}/invitations/${invitationId}/regenerate`,
    { method: 'POST' }
  );
}

export function reviewInvitationApi(
  briefId: string,
  invitationId: string,
  payload: { reviewStatus: DeveloperReviewStatus; approveUpdates?: boolean }
): Promise<ClientInvitationSummary> {
  return apiRequest<ClientInvitationSummary>(
    `/api/briefs/${briefId}/invitations/${invitationId}/review`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export function getClientPortalMetadataApi(token: string): Promise<ClientPortalMetadata> {
  return apiRequest<ClientPortalMetadata>(`/api/client-portal/${encodeURIComponent(token)}`);
}

export function requestPortalOtpApi(token: string): Promise<RequestOtpResponse> {
  return apiRequest<RequestOtpResponse>(
    `/api/client-portal/${encodeURIComponent(token)}/request-otp`,
    { method: 'POST' }
  );
}

export function verifyClientPortalApi(
  token: string,
  payload: { accessCode: string; otpCode?: string }
): Promise<ClientPortalQuestionnairePayload> {
  return apiRequest<ClientPortalQuestionnairePayload>(
    `/api/client-portal/${encodeURIComponent(token)}/verify`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export function submitClientPortalApi(
  token: string,
  payload: ClientPortalSubmitPayload
): Promise<ClientPortalSubmitResponse> {
  return apiRequest<ClientPortalSubmitResponse>(
    `/api/client-portal/${encodeURIComponent(token)}/submit`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export function saveClientPortalDraftApi(
  token: string,
  payload: {
    accessCode: string;
    otpCode?: string;
    responses: ClientPortalSubmitPayload['responses'];
    featurePriorities: ClientPortalSubmitPayload['featurePriorities'];
    budgetPreference?: ClientPortalSubmitPayload['budgetPreference'];
    preferredLanguage?: SupportedLanguage;
    conversationalMode?: boolean;
  }
): Promise<{ saved: boolean; savedAt: string; answeredQuestions: number }> {
  return apiRequest<{ saved: boolean; savedAt: string; answeredQuestions: number }>(
    `/api/client-portal/${encodeURIComponent(token)}/save-draft`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

// --- Freelancer Authentication & Profile APIs ---
export function registerApi(payload: {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
  studioName?: string;
}): Promise<AuthStateResponse> {
  return apiRequest<AuthStateResponse>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function loginApi(payload: {
  email: string;
  password: string;
  rememberMe: boolean;
}): Promise<AuthStateResponse> {
  return apiRequest<AuthStateResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function logoutApi(): Promise<{ loggedOut: boolean }> {
  return apiRequest<{ loggedOut: boolean }>('/api/auth/logout', {
    method: 'POST',
  });
}

export function fetchAuthMeApi(): Promise<AuthStateResponse> {
  return apiRequest<AuthStateResponse>('/api/auth/me');
}

export function forgotPasswordApi(email: string): Promise<ForgotPasswordResponse> {
  return apiRequest<ForgotPasswordResponse>('/api/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export function verifyResetOtpApi(email: string, otp: string): Promise<VerifyResetOtpResponse> {
  return apiRequest<VerifyResetOtpResponse>('/api/auth/forgot-password/verify-otp', {
    method: 'POST',
    body: JSON.stringify({ email, otp }),
  });
}

export function resetPasswordApi(payload: {
  token: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<{ reset: boolean; message: string }> {
  return apiRequest<{ reset: boolean; message: string }>('/api/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchProfileApi(): Promise<FreelancerProfile> {
  return apiRequest<FreelancerProfile>('/api/profile');
}

export function updateProfileApi(payload: {
  fullName: string;
  photoUrl?: string | null;
  professionalTitle: string;
  bio: string;
  skills: string[];
  studioName: string;
  portfolioUrl?: string | null;
  contactInfo?: string | null;
  preferredAnalysisMode: 'auto' | 'demo' | 'gemini';
  strictEvidenceCheck: boolean;
}): Promise<AuthStateResponse> {
  return apiRequest<AuthStateResponse>('/api/profile', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function changePasswordApi(payload: {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<{ changed: boolean; message: string }> {
  return apiRequest<{ changed: boolean; message: string }>('/api/profile/change-password', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateOnboardingStatusApi(completed: boolean): Promise<AuthStateResponse> {
  return apiRequest<AuthStateResponse>('/api/profile/onboarding', {
    method: 'POST',
    body: JSON.stringify({ completed }),
  });
}

export function listSessionsApi(): Promise<SessionSummary[]> {
  return apiRequest<SessionSummary[]>('/api/auth/sessions');
}

export function revokeOtherSessionsApi(): Promise<{ revokedCount: number }> {
  return apiRequest<{ revokedCount: number }>('/api/auth/sessions/revoke-others', {
    method: 'POST',
  });
}

// --- Clarity Loop APIs ---
export function getClarityLoopApi(briefId: string): Promise<ClarityLoopDashboard> {
  return apiRequest<ClarityLoopDashboard>(`/api/briefs/${briefId}/clarity-loop`);
}

export function evaluateClarityLoopApi(
  briefId: string,
  mode: 'auto' | 'demo' | 'gemini' = 'auto'
): Promise<ClarityLoopDashboard> {
  return apiRequest<ClarityLoopDashboard>(`/api/briefs/${briefId}/clarity-loop/evaluate`, {
    method: 'POST',
    body: JSON.stringify({ mode }),
  });
}

export function reviewClarityRequirementApi(
  briefId: string,
  clarificationId: string,
  payload: {
    action: 'approve' | 'request_clarification' | 'mark_resolved';
    reason?: string;
    followUpQuestion?: string;
    followUpChoices?: string[];
  }
): Promise<RequirementClarification> {
  return apiRequest<RequirementClarification>(
    `/api/briefs/${briefId}/clarity-loop/${clarificationId}/review`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

// --- Visual Product Blueprint & Expectation Match APIs ---
export function getBlueprintApi(briefId: string): Promise<ProductBlueprint | null> {
  return apiRequest<ProductBlueprint | null>(`/api/briefs/${briefId}/blueprint`);
}

export function generateBlueprintApi(
  briefId: string,
  payload: { mode?: 'auto' | 'demo' | 'gemini'; strategy?: 'incremental' | 'fresh_unlocked' }
): Promise<ProductBlueprint> {
  return apiRequest<ProductBlueprint>(`/api/briefs/${briefId}/blueprint/generate`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateBlueprintScreenApi(
  briefId: string,
  screenId: string,
  payload: {
    title?: string;
    purpose?: string;
    layoutType?: BlueprintLayoutType;
    expectationStatus?: ExpectationStatus;
    freelancerApproved?: boolean;
    elements?: BlueprintElement[];
    editNote?: string;
  }
): Promise<ProductBlueprint> {
  return apiRequest<ProductBlueprint>(`/api/briefs/${briefId}/blueprint/screens/${screenId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function resolveBlueprintFeedbackApi(
  briefId: string,
  feedbackId: string,
  payload: {
    resolution:
      | 'accept_client_change'
      | 'keep_original'
      | 'counter_propose'
      | 'mark_mutually_confirmed';
    note?: string;
  }
): Promise<ProductBlueprint> {
  return apiRequest<ProductBlueprint>(
    `/api/briefs/${briefId}/blueprint/feedback/${feedbackId}/resolve`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export function syncBlueprintToFinalBriefApi(briefId: string): Promise<ProductBlueprint> {
  return apiRequest<ProductBlueprint>(`/api/briefs/${briefId}/blueprint/sync-final-brief`, {
    method: 'POST',
  });
}

export function fetchClientPortalBlueprintApi(
  token: string,
  payload: { accessCode: string; otpCode?: string }
): Promise<ClientBlueprintPayload> {
  return apiRequest<ClientBlueprintPayload>(
    `/api/client-portal/${encodeURIComponent(token)}/blueprint`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export function saveClientPortalBlueprintDraftApi(
  token: string,
  payload: {
    accessCode: string;
    otpCode?: string;
    feedbackItems: ClientBlueprintFeedbackItemInput[];
  }
): Promise<{ saved: boolean; savedAt: string; itemCount: number }> {
  return apiRequest<{ saved: boolean; savedAt: string; itemCount: number }>(
    `/api/client-portal/${encodeURIComponent(token)}/blueprint/save-draft`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

// --- Voice-First & Multilingual APIs ---
export function extractFreelancerVoiceQuestionsApi(
  briefId: string,
  payload: {
    audioBase64?: string;
    mimeType?: string;
    durationSeconds?: number;
    transcriptOverride?: string;
    preferredLanguage?: 'en' | 'hi' | 'mr' | 'auto';
    mode?: 'auto' | 'demo' | 'gemini';
  }
): Promise<FreelancerVoiceQuestionsResponse> {
  return apiRequest<FreelancerVoiceQuestionsResponse>(`/api/briefs/${briefId}/voice/questions`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function approveFreelancerVoiceQuestionsApi(
  briefId: string,
  payload: {
    voiceTranscript: string;
    questions: Array<{
      question: string;
      whyItMatters: string;
      affectedRequirement: string;
      priority: 'high' | 'medium' | 'low';
      suggestedChoices: string[];
      voiceTranscript?: string;
      sourceMode?: 'manual' | 'voice_approved';
    }>;
  }
): Promise<ProjectBrief> {
  return apiRequest<ProjectBrief>(`/api/briefs/${briefId}/voice/questions/approve`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function transcribeClientVoiceAnswerApi(
  token: string,
  payload: {
    accessCode: string;
    otpCode?: string;
    questionId: string;
    questionText?: string;
    questionOptions?: string[];
    audioBase64?: string;
    mimeType?: string;
    durationSeconds?: number;
    transcriptOverride?: string;
    englishTranslationOverride?: string;
    preferredLanguage: SupportedLanguage | 'auto';
    mode?: 'auto' | 'demo' | 'gemini';
  }
): Promise<ClientVoiceAnswerResponse> {
  return apiRequest<ClientVoiceAnswerResponse>(
    `/api/client-portal/${encodeURIComponent(token)}/voice-answer`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

let voiceCapabilitiesPromise: Promise<VoiceCapabilities> | null = null;

/** What the server can do with voice (cached per page load; cleared on failure so it can be retried). */
export function fetchVoiceCapabilitiesApi(): Promise<VoiceCapabilities> {
  if (!voiceCapabilitiesPromise) {
    voiceCapabilitiesPromise = apiRequest<VoiceCapabilities>('/api/voice/capabilities').catch((err) => {
      voiceCapabilitiesPromise = null;
      throw err;
    });
  }
  return voiceCapabilitiesPromise;
}

/**
 * Multipart audio-answer upload with progress. The file is sent as-is (no base64 inflation).
 * Resolves with the transcription result; rejects with an ApiError (codes: audio_unsupported_type,
 * audio_too_large, audio_too_long, audio_empty, transcription_unavailable, transcription_failed, ...).
 */
export function uploadClientVoiceAnswerApi(
  token: string,
  payload: {
    file: Blob;
    filename: string;
    accessCode: string;
    otpCode?: string;
    questionId: string;
    questionText?: string;
    preferredLanguage: SupportedLanguage | 'auto';
    durationSeconds?: number;
    mode?: 'auto' | 'demo' | 'gemini';
  },
  options: { onProgress?: (fraction: number) => void; signal?: AbortSignal } = {}
): Promise<ClientVoiceAnswerResponse> {
  const form = new FormData();
  form.append('file', payload.file, payload.filename);
  form.append('access_code', payload.accessCode);
  if (payload.otpCode) form.append('otp_code', payload.otpCode);
  form.append('question_id', payload.questionId);
  form.append('question_text', payload.questionText ?? '');
  form.append('preferred_language', payload.preferredLanguage);
  form.append('mode', payload.mode ?? 'auto');
  if (payload.durationSeconds && Number.isFinite(payload.durationSeconds)) {
    form.append('duration_seconds', String(Math.round(payload.durationSeconds * 10) / 10));
  }
  return new Promise<ClientVoiceAnswerResponse>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE}/api/client-portal/${encodeURIComponent(token)}/voice-answer/upload`);
    xhr.withCredentials = true;
    xhr.responseType = 'json';
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && options.onProgress) options.onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(xhr.response as ClientVoiceAnswerResponse);
      } else {
        reject(buildApiError(xhr.status, xhr.response));
      }
    };
    xhr.onerror = () =>
      reject(new ApiError(translateErrorCode('network_error') ?? 'Network error', 0, 'network_error', true));
    xhr.onabort = () => reject(new ApiError('Upload cancelled', 0, 'aborted', false));
    if (options.signal) {
      if (options.signal.aborted) {
        reject(new ApiError('Upload cancelled', 0, 'aborted', false));
        return;
      }
      options.signal.addEventListener('abort', () => xhr.abort(), { once: true });
    }
    xhr.send(form);
  });
}

export function evaluateConversationalNextApi(
  token: string,
  payload: {
    accessCode: string;
    otpCode?: string;
    currentQuestionId: string;
    response: ClientQuestionResponse;
    preferredLanguage: SupportedLanguage;
    followUpCountForQuestion: number;
    mode?: 'auto' | 'demo' | 'gemini';
  }
): Promise<ConversationalNextResponse> {
  return apiRequest<ConversationalNextResponse>(
    `/api/client-portal/${encodeURIComponent(token)}/conversational/next`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

// --- Persistent Client Memory APIs ---
export function listClientsApi(): Promise<ClientProfileSummary[]> {
  return apiRequest<ClientProfileSummary[]>('/api/clients');
}

export function createClientApi(payload: {
  canonicalName: string;
  email?: string | null;
  companyName?: string | null;
  notes?: string | null;
}): Promise<ClientProfileSummary> {
  return apiRequest<ClientProfileSummary>('/api/clients', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function getBriefMemoryContextApi(briefId: string): Promise<BriefMemoryContextResponse> {
  return apiRequest<BriefMemoryContextResponse>(`/api/briefs/${briefId}/memories`);
}

export function extractBriefMemoriesApi(briefId: string): Promise<{
  extractedCount: number;
  client: ClientProfileSummary;
  returningSuggestions: BriefMemoryApplication[];
}> {
  return apiRequest(`/api/briefs/${briefId}/memories/extract`, {
    method: 'POST',
  });
}

export function createClientMemoryApi(
  clientId: string,
  payload: {
    clientId: string;
    sourceBriefId?: string | null;
    memoryKey: string;
    category: MemoryCategory;
    title: string;
    preferenceValue: string;
    summary: string;
    sourceEvidence: string;
    status: MemoryStatus;
  }
): Promise<ClientMemoryItem> {
  return apiRequest<ClientMemoryItem>(`/api/clients/${clientId}/memories`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateMemoryApi(
  memoryId: string,
  payload: {
    title?: string;
    preferenceValue?: string;
    summary?: string;
    category?: MemoryCategory;
    status?: MemoryStatus;
    sourceEvidence?: string;
  }
): Promise<ClientMemoryItem> {
  return apiRequest<ClientMemoryItem>(`/api/memories/${memoryId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function deleteMemoryApi(memoryId: string): Promise<void> {
  return apiRequest<void>(`/api/memories/${memoryId}`, {
    method: 'DELETE',
  });
}

export function decideBriefMemoryApplicationApi(
  briefId: string,
  payload: {
    applicationId?: string;
    memoryId?: string;
    decision: 'applied' | 'declined';
    projectOverrideValue?: string | null;
  }
): Promise<BriefMemoryApplication> {
  return apiRequest<BriefMemoryApplication>(`/api/briefs/${briefId}/memories/applications`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// --- Google Calendar + Google Meet Integration APIs ---
export function getGoogleIntegrationStatusApi(): Promise<GoogleIntegrationStatus> {
  return apiRequest<GoogleIntegrationStatus>('/api/integrations/google/status');
}

export function getGoogleAuthUrlApi(redirectAfter = '/app/meetings'): Promise<{ authUrl: string; state: string }> {
  return apiRequest<{ authUrl: string; state: string }>(
    `/api/integrations/google/auth-url?redirect_after=${encodeURIComponent(redirectAfter)}`
  );
}

export function disconnectGoogleApi(): Promise<{ disconnected: boolean }> {
  return apiRequest<{ disconnected: boolean }>('/api/integrations/google/disconnect', {
    method: 'POST',
  });
}

export function listBriefMeetingsApi(briefId: string): Promise<MeetingItem[]> {
  return apiRequest<MeetingItem[]>(`/api/briefs/${briefId}/meetings`);
}

export function createBriefMeetingApi(
  briefId: string,
  payload: {
    title: string;
    agenda: string;
    startTime: string;
    durationMinutes: number;
    timezone: string;
    attendees: MeetingAttendee[];
    linkedQuestionIds?: string[];
    linkedScenarioIds?: string[];
    linkedRequirementIds?: string[];
  }
): Promise<MeetingItem> {
  return apiRequest<MeetingItem>(`/api/briefs/${briefId}/meetings`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function syncBriefMeetingApi(briefId: string, meetingId: string): Promise<MeetingItem> {
  return apiRequest<MeetingItem>(`/api/briefs/${briefId}/meetings/${meetingId}/sync`, {
    method: 'POST',
  });
}

export function rescheduleBriefMeetingApi(
  briefId: string,
  meetingId: string,
  payload: {
    title?: string;
    agenda?: string;
    startTime: string;
    durationMinutes: number;
    timezone: string;
    attendees?: MeetingAttendee[];
  }
): Promise<MeetingItem> {
  return apiRequest<MeetingItem>(`/api/briefs/${briefId}/meetings/${meetingId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function cancelBriefMeetingApi(briefId: string, meetingId: string): Promise<MeetingItem> {
  return apiRequest<MeetingItem>(`/api/briefs/${briefId}/meetings/${meetingId}/cancel`, {
    method: 'POST',
  });
}

// --- Phase 1 APIs: Feasibility, Ambiguity Cost Meter, Vague-Word Decoder ---

export function getFeasibilityApi(briefId: string): Promise<FeasibilityAssessment> {
  return apiRequest<FeasibilityAssessment>(`/api/briefs/${briefId}/feasibility`);
}

export function runFeasibilityApi(
  briefId: string,
  payload: {
    hourlyRate?: number;
    currencyCode?: string;
    budgetOverride?: number;
    deadlineDaysOverride?: number;
    mode?: 'auto' | 'demo' | 'gemini';
  }
): Promise<FeasibilityAssessment> {
  return apiRequest<FeasibilityAssessment>(`/api/briefs/${briefId}/feasibility`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function selectTradeOffApi(
  briefId: string,
  conflictId: string,
  payload: { tradeoffId: string; resolveConflict?: boolean }
): Promise<FeasibilityConflict> {
  return apiRequest<FeasibilityConflict>(
    `/api/briefs/${briefId}/feasibility/conflicts/${conflictId}/tradeoff`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export function getAmbiguityApi(briefId: string): Promise<AmbiguityDashboard> {
  return apiRequest<AmbiguityDashboard>(`/api/briefs/${briefId}/ambiguity`);
}

export function recalculateAmbiguityApi(
  briefId: string,
  payload: {
    hourlyRate?: number;
    currencyCode?: string;
    triggerReason?: string;
    mode?: 'auto' | 'demo' | 'gemini';
  }
): Promise<AmbiguityDashboard> {
  return apiRequest<AmbiguityDashboard>(`/api/briefs/${briefId}/ambiguity/recalculate`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function listVagueTermsApi(briefId: string): Promise<VagueTermItem[]> {
  return apiRequest<VagueTermItem[]>(`/api/briefs/${briefId}/vague-terms`);
}

export function scanVagueTermsApi(
  briefId: string,
  mode: 'auto' | 'demo' | 'gemini' = 'auto'
): Promise<VagueTermItem[]> {
  return apiRequest<VagueTermItem[]>(`/api/briefs/${briefId}/vague-terms/scan`, {
    method: 'POST',
    body: JSON.stringify({ mode }),
  });
}

export function resolveVagueTermApi(
  briefId: string,
  termId: string,
  payload: {
    selectedOptionId?: string;
    customAnswer?: string;
    requestFurtherClarification?: boolean;
    approveClarification?: boolean;
  }
): Promise<VagueTermItem> {
  return apiRequest<VagueTermItem>(`/api/briefs/${briefId}/vague-terms/${termId}/resolve`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// --- Phase 2: GitHub Integration & Coverage APIs ---

export function getGitHubStatusApi(): Promise<GitHubIntegrationStatus> {
  return apiRequest<GitHubIntegrationStatus>('/api/integrations/github/status');
}

export function getGitHubAuthUrlApi(redirectAfter = '/app/github'): Promise<{ authUrl: string; state: string }> {
  return apiRequest<{ authUrl: string; state: string }>(
    `/api/integrations/github/auth-url?redirect_after=${encodeURIComponent(redirectAfter)}`
  );
}

export function disconnectGitHubApi(): Promise<{ disconnected: boolean }> {
  return apiRequest<{ disconnected: boolean }>('/api/integrations/github/disconnect', { method: 'POST' });
}

export function listGitHubReposApi(): Promise<GitHubRepoSummary[]> {
  return apiRequest<GitHubRepoSummary[]>('/api/integrations/github/repos');
}

export function selectGitHubRepoApi(
  briefId: string,
  payload: { repoOwner: string; repoName: string; repoId?: string; defaultBranch?: string }
): Promise<GitHubRepoMapping> {
  return apiRequest<GitHubRepoMapping>(`/api/briefs/${briefId}/github/repository`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function getGitHubCoverageApi(briefId: string): Promise<GitHubCoverageDashboard> {
  return apiRequest<GitHubCoverageDashboard>(`/api/briefs/${briefId}/github/coverage`);
}

export function pushGitHubIssuesApi(briefId: string): Promise<GitHubCoverageDashboard> {
  return apiRequest<GitHubCoverageDashboard>(`/api/briefs/${briefId}/github/push-issues`, { method: 'POST' });
}

export function syncGitHubActivityApi(briefId: string): Promise<GitHubCoverageDashboard> {
  return apiRequest<GitHubCoverageDashboard>(`/api/briefs/${briefId}/github/sync`, { method: 'POST' });
}

// --- Phase 3: Verifiable Agreement, Acceptance Tests & Scope Creep Radar APIs ---

export function listAgreementVersionsApi(briefId: string): Promise<ApprovedBriefVersion[]> {
  return apiRequest<ApprovedBriefVersion[]>(`/api/briefs/${briefId}/agreements`);
}

export function createAgreementVersionApi(
  briefId: string,
  changeSummary = 'Snapshot created for sign-off'
): Promise<ApprovedBriefVersion> {
  return apiRequest<ApprovedBriefVersion>(`/api/briefs/${briefId}/agreements/versions`, {
    method: 'POST',
    body: JSON.stringify({ changeSummary }),
  });
}

export function approveAgreementApi(
  briefId: string,
  versionId?: string
): Promise<ApprovedBriefVersion> {
  return apiRequest<ApprovedBriefVersion>(`/api/briefs/${briefId}/agreements/approve`, {
    method: 'POST',
    body: JSON.stringify({ versionId }),
  });
}

export function verifyAgreementHashApi(
  briefId: string,
  versionId: string
): Promise<AgreementVerifyResult> {
  return apiRequest<AgreementVerifyResult>(
    `/api/briefs/${briefId}/agreements/${versionId}/verify`,
    { method: 'POST' }
  );
}

export function testAgreementIntegrityApi(
  briefId: string,
  versionId: string,
  payload: {
    budgetRange?: string;
    targetDeadline?: string;
    deliverable?: string;
    requirementTitle?: string;
  }
): Promise<TestIntegrityResult> {
  return apiRequest<TestIntegrityResult>(
    `/api/briefs/${briefId}/agreements/${versionId}/test-integrity`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export function listAcceptanceTestsApi(briefId: string): Promise<AcceptanceTestItem[]> {
  return apiRequest<AcceptanceTestItem[]>(`/api/briefs/${briefId}/acceptance-tests`);
}

export function generateAcceptanceTestsApi(
  briefId: string,
  mode: 'auto' | 'demo' | 'gemini' = 'auto'
): Promise<AcceptanceTestItem[]> {
  return apiRequest<AcceptanceTestItem[]>(
    `/api/briefs/${briefId}/acceptance-tests/generate?mode=${mode}`,
    { method: 'POST' }
  );
}

export function toggleAcceptanceTestHumanVerifiedApi(
  briefId: string,
  testId: string
): Promise<AcceptanceTestItem> {
  return apiRequest<AcceptanceTestItem>(
    `/api/briefs/${briefId}/acceptance-tests/${testId}/verify-human`,
    { method: 'POST' }
  );
}

export function listChangeRequestsApi(briefId: string): Promise<ChangeRequestItem[]> {
  return apiRequest<ChangeRequestItem[]>(`/api/briefs/${briefId}/scope-creep`);
}

export function analyzeScopeCreepApi(
  briefId: string,
  payload: {
    title: string;
    requestText: string;
    hourlyRate?: number;
    currencyCode?: string;
    mode?: 'auto' | 'demo' | 'gemini';
    source?: 'manual' | 'client_message' | 'developer_task';
    sourceRef?: string;
  }
): Promise<ChangeRequestItem> {
  return apiRequest<ChangeRequestItem>(`/api/briefs/${briefId}/scope-creep/analyze`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function decideChangeRequestApi(
  briefId: string,
  changeId: string,
  payload: { decision: 'approved' | 'rejected'; actorRole?: 'freelancer' | 'client' }
): Promise<ChangeRequestItem> {
  return apiRequest<ChangeRequestItem>(`/api/briefs/${briefId}/scope-creep/${changeId}/decide`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchScopeRadarSummaryApi(briefId: string): Promise<ScopeRadarSummary> {
  return apiRequest<ScopeRadarSummary>(`/api/briefs/${briefId}/scope-creep/summary`);
}

export function changeRequestActionApi(
  briefId: string,
  changeId: string,
  payload: {
    action: ChangeRequestAction;
    note?: string;
    estimatedAdditionalHours?: number;
    deadlineImpact?: string;
  }
): Promise<ChangeRequestItem> {
  return apiRequest<ChangeRequestItem>(`/api/briefs/${briefId}/scope-creep/${changeId}/action`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function scanScopeIntegrationsApi(briefId: string): Promise<ScopeIntegrationScanResult> {
  return apiRequest<ScopeIntegrationScanResult>(`/api/briefs/${briefId}/scope-creep/scan-integrations`, {
    method: 'POST',
  });
}

export function listClientChangeRequestsApi(
  token: string,
  payload: { accessCode: string; otpCode?: string }
): Promise<ClientChangeRequestItem[]> {
  return apiRequest<ClientChangeRequestItem[]>(
    `/api/client-portal/${encodeURIComponent(token)}/change-requests`,
    { method: 'POST', body: JSON.stringify(payload) }
  );
}

export function decideClientChangeRequestApi(
  token: string,
  changeId: string,
  payload: {
    accessCode: string;
    otpCode?: string;
    decision: 'accept' | 'reject' | 'request_clarification';
    note?: string;
  }
): Promise<ClientChangeRequestItem> {
  return apiRequest<ClientChangeRequestItem>(
    `/api/client-portal/${encodeURIComponent(token)}/change-requests/${encodeURIComponent(changeId)}/decision`,
    { method: 'POST', body: JSON.stringify(payload) }
  );
}

export function submitClientChangeRequestApi(
  token: string,
  payload: { accessCode: string; otpCode?: string; title: string; requestText: string }
): Promise<ClientChangeRequestItem> {
  return apiRequest<ClientChangeRequestItem>(
    `/api/client-portal/${encodeURIComponent(token)}/change-requests/submit`,
    { method: 'POST', body: JSON.stringify(payload) }
  );
}

// --- Phase 4: Meeting Copilot & Jira Integration APIs ---

export function getMeetingCopilotApi(
  briefId: string,
  meetingId: string
): Promise<MeetingTranscriptItem | null> {
  return apiRequest<MeetingTranscriptItem | null>(
    `/api/briefs/${briefId}/meetings/${meetingId}/copilot`
  );
}

export function analyzeMeetingCopilotApi(
  briefId: string,
  meetingId: string,
  payload: {
    consentObtained: boolean;
    consentNote?: string;
    sourceType: 'uploaded_transcript' | 'imported_transcript' | 'whisper_audio' | 'gemini_audio';
    transcriptText?: string;
    audioBase64?: string;
    mimeType?: string;
    mode?: 'auto' | 'demo' | 'gemini';
  }
): Promise<MeetingTranscriptItem> {
  return apiRequest<MeetingTranscriptItem>(
    `/api/briefs/${briefId}/meetings/${meetingId}/copilot/analyze`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export function reviewMeetingSuggestionApi(
  briefId: string,
  meetingId: string,
  suggestionId: string,
  payload: { action: 'approve' | 'reject' | 'edit_and_approve'; editedDetail?: string }
): Promise<MeetingSuggestionItem> {
  return apiRequest<MeetingSuggestionItem>(
    `/api/briefs/${briefId}/meetings/${meetingId}/copilot/suggestions/${suggestionId}/review`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export function getJiraStatusApi(): Promise<JiraIntegrationStatus> {
  return apiRequest<JiraIntegrationStatus>('/api/integrations/jira/status');
}

export function connectJiraApiTokenApi(payload: {
  siteUrl: string;
  accountEmail: string;
  apiToken: string;
}): Promise<JiraIntegrationStatus> {
  return apiRequest<JiraIntegrationStatus>('/api/integrations/jira/connect-token', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function getJiraAuthUrlApi(redirectAfter = '/app/jira'): Promise<{ authUrl: string; state: string }> {
  return apiRequest<{ authUrl: string; state: string }>(
    `/api/integrations/jira/auth-url?redirect_after=${encodeURIComponent(redirectAfter)}`
  );
}

export function disconnectJiraApi(): Promise<{ disconnected: boolean }> {
  return apiRequest<{ disconnected: boolean }>('/api/integrations/jira/disconnect', { method: 'POST' });
}

export function listJiraSitesApi(): Promise<JiraSite[]> {
  return apiRequest<JiraSite[]>('/api/integrations/jira/sites');
}

export function selectJiraSiteApi(payload: {
  cloudId: string;
  siteName?: string;
  siteUrl?: string;
}): Promise<JiraIntegrationStatus> {
  return apiRequest<JiraIntegrationStatus>('/api/integrations/jira/site', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function listJiraProjectsApi(): Promise<JiraProjectSummary[]> {
  return apiRequest<JiraProjectSummary[]>('/api/integrations/jira/projects');
}

export function selectJiraProjectApi(
  briefId: string,
  payload: { cloudId: string; projectId: string; projectKey: string; projectName: string }
): Promise<JiraProjectMapping> {
  return apiRequest<JiraProjectMapping>(`/api/briefs/${briefId}/jira/project`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function getJiraDashboardApi(briefId: string): Promise<JiraDashboard> {
  return apiRequest<JiraDashboard>(`/api/briefs/${briefId}/jira`);
}

export function pushJiraBacklogApi(briefId: string): Promise<JiraDashboard> {
  return apiRequest<JiraDashboard>(`/api/briefs/${briefId}/jira/push-backlog`, { method: 'POST' });
}
