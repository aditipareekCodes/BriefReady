export type VerificationStatus =
  | 'confirmed'
  | 'unclear'
  | 'missing'
  | 'unverified'
  | 'needs_review';

export type ImpactLevel = 'high' | 'medium' | 'low';

export type BriefStatus = 'ready' | 'in_review' | 'needs_clarification' | 'draft';

export type ScopeBucket = 'must_have' | 'should_have' | 'could_have' | 'needs_clarification';

export type EvidenceSource = 'original_request' | 'client_questionnaire' | 'manual' | 'meeting';

export interface EvidenceSpan {
  id: string;
  requirementId: string;
  requirementTitle: string;
  quote: string;
  startIndex: number | null;
  endIndex: number | null;
  verificationStatus: 'verified' | 'partial' | 'unverified';
  evidenceSource?: EvidenceSource;
  note?: string;
}

export interface RequirementVerificationDetail {
  quoteVerified: boolean;
  semanticSupport: 'strong' | 'partial' | 'weak' | 'none';
  fabricatedSpecificsFlagged: string[];
  downgradedFromConfirmed: boolean;
  verificationNote?: string | null;
  originType: 'client_fact' | 'ai_suggestion' | 'manual';
}

export interface BriefVerificationSummary {
  totalRequirements: number;
  verifiedClientFacts: number;
  downgradedClaims: number;
  flaggedHallucinations: number;
  unverifiedRisks: number;
  note: string;
}

export interface RequirementItem {
  id: string;
  requirementCode?: string | null;
  title: string;
  explanation: string;
  category: 'confirmed' | 'unclear' | 'missing';
  sourceEvidence: string | null;
  evidenceSource?: EvidenceSource;
  verificationStatus: VerificationStatus;
  impactLevel: ImpactLevel;
  scopeBucket: ScopeBucket;
  dependencies: string[];
  origin: 'client_stated' | 'ai_inferred' | 'user_edited';
  verificationDetails?: RequirementVerificationDetail | null;
}

export interface RiskContradiction {
  id: string;
  title: string;
  description: string;
  kind: 'contradiction' | 'scope_risk' | 'technical_dependency';
  severity: ImpactLevel;
  sourceEvidenceA?: string;
  sourceEvidenceB?: string;
  affectedRequirements: string[];
  resolved: boolean;
}

export interface UnresolvedDecision {
  id: string;
  title: string;
  description: string;
  impactLevel: ImpactLevel;
  dependencyCount: number;
  urgency: 'immediate' | 'before_build' | 'later';
  status: 'open' | 'answered' | 'deferred';
  affectedComponent: string;
  recommendedAction: string;
  resolvedAnswer?: string;
}

export interface ClientQuestion {
  id: string;
  question: string;
  whyItMatters: string;
  affectedRequirement: string;
  priority: ImpactLevel;
  suggestedChoices: string[];
  status: 'pending' | 'sent' | 'answered';
  confirmedAnswer?: string;
  voiceTranscript?: string | null;
  sourceMode?: 'manual' | 'voice_approved';
}

export interface ScopeScenario {
  id: string;
  title: string;
  originalSummary: string;
  proposedChange: string;
  createdAt: string;
  status: 'proposed' | 'accepted' | 'rejected';
  addedRequirements: string[];
  removedRequirements: string[];
  modifiedRequirements: string[];
  affectedComponents: string[];
  dependencies: string[];
  newDecisionsRequired: string[];
  possibleRisks: string[];
  questionsForClient: string[];
  consequenceSummary: string;
  estimatedDebtDelta: number;
}

export interface FinalBriefContent {
  projectOverview: string;
  objectives: string[];
  deliverables: string[];
  outOfScope: string[];
  acceptanceCriteria: string[];
  assumptionsAndLimitations: string[];
  confirmedScreens?: string[];
  confirmedFunctionalities?: string[];
  modifiedRequirements?: string[];
  rejectedFeatures?: string[];
  newClientRequests?: string[];
  unresolvedDifferences?: string[];
  clientFeedbackSummary?: string | null;
  freelancerApprovalStatus?: string | null;
  blueprintVersion?: number | null;
  blueprintSignOffStatus?: string | null;
  appliedClientPreferences?: string[];
}

export interface ProjectBrief {
  id: string;
  name: string;
  clientId?: string | null;
  clientName: string;
  clientEmail?: string | null;
  createdAt: string;
  updatedAt: string;
  status: BriefStatus;
  isDemo: boolean;
  analysisMode: 'demo' | 'gemini';
  rawClientRequest: string;
  projectContext?: string;
  targetDeadline?: string;
  budgetRange?: string;
  requirements: RequirementItem[];
  risks: RiskContradiction[];
  evidence: EvidenceSpan[];
  decisions: UnresolvedDecision[];
  questions: ClientQuestion[];
  scenarios: ScopeScenario[];
  finalBrief: FinalBriefContent;
  verificationSummary?: BriefVerificationSummary | null;
}

export interface BackendHealth {
  connected: boolean;
  geminiConfigured: boolean;
  activeMode: 'gemini' | 'demo';
  modelName: string;
  lastCheckedAt: string;
  message?: string;
}

export interface WorkspaceSettings {
  userName: string;
  userRole: string;
  studioName: string;
  preferredAnalysisMode: 'auto' | 'demo' | 'gemini';
  strictEvidenceCheck: boolean;
}

// --- Client Clarification Portal Types ---
export type InvitationStatus = 'pending' | 'used' | 'revoked' | 'expired';
export type DeveloperReviewStatus = 'pending_review' | 'approved' | 'changes_requested';
export type QuestionnaireCategory =
  | 'objectives'
  | 'design'
  | 'functionality'
  | 'authentication'
  | 'payments'
  | 'integrations'
  | 'delivery'
  | 'content'
  | 'budget'
  | 'project_specific';
export type QuestionType = 'single_select' | 'multi_select' | 'text';
export type FeaturePriorityChoice =
  | 'must_have'
  | 'should_have'
  | 'could_have'
  | 'not_needed'
  | 'need_more_info';
export type BudgetFlexibility = 'strict' | 'somewhat_flexible' | 'flexible' | 'not_sure';
export type PhasingWillingness = 'yes' | 'open_to_it' | 'no' | 'not_sure';

export interface QuestionOption {
  id: string;
  label: string;
  value: string;
  isSpecial: boolean;
}

export interface QuestionnaireQuestion {
  id: string;
  category: QuestionnaireCategory;
  questionType: QuestionType;
  prompt: string;
  helperText?: string | null;
  required: boolean;
  linkedRequirementId?: string | null;
  options: QuestionOption[];
}

export interface FeaturePriorityItem {
  id: string;
  requirementId?: string | null;
  featureTitle: string;
  featureDescription: string;
  suggestedPriority: FeaturePriorityChoice;
  clientPriority?: FeaturePriorityChoice | null;
  clientNote?: string | null;
  origin: 'extracted' | 'ai_suggested' | 'client_added';
}

export type SupportedLanguage = 'en' | 'hi' | 'mr';
export type TranscriptConfidence = 'clear' | 'unclear';

export interface ClientQuestionResponse {
  questionId: string;
  selectedOptions: string[];
  otherText?: string | null;
  textAnswer?: string | null;
  answeredAt?: string | null;
  inputMode?: 'text' | 'voice' | 'mixed';
  detectedLanguage?: string | null;
  preferredLanguage?: string | null;
  originalTranscript?: string | null;
  englishTranslation?: string | null;
  transcriptConfidence?: TranscriptConfidence | null;
  voiceExtractedRequirement?: string | null;
  userEditedTranscript?: boolean;
}

export interface BudgetPreference {
  approximateBudget: string;
  budgetFlexibility: BudgetFlexibility;
  preferredTimeline: string;
  willingToPhase: PhasingWillingness;
  essentialOverOptional: PhasingWillingness;
  additionalNotes?: string | null;
  mismatchWarnings?: string[];
  updatedAt?: string | null;
}

export interface InvitationAuditLog {
  id: string;
  eventType: string;
  actor: string;
  detail: string;
  createdAt: string;
}

export interface ClientInvitationSummary {
  id: string;
  briefId: string;
  clientName: string;
  clientEmail?: string | null;
  tokenPrefix: string;
  requireEmailOtp: boolean;
  otpVerified: boolean;
  status: InvitationStatus;
  developerReviewStatus: DeveloperReviewStatus;
  createdAt: string;
  expiresAt: string;
  submittedAt?: string | null;
  revokedAt?: string | null;
  reviewedAt?: string | null;
  projectSummaryForClient: string;
  totalQuestions: number;
  answeredQuestions: number;
  completionPercent: number;
  questions: QuestionnaireQuestion[];
  responses: ClientQuestionResponse[];
  featurePriorities: FeaturePriorityItem[];
  budgetPreference?: BudgetPreference | null;
  auditLogs?: InvitationAuditLog[];
  includeBlueprint?: boolean;
  blueprintId?: string | null;
  preferredLanguage?: SupportedLanguage;
  conversationalMode?: boolean;
}

export interface CreateInvitationResponse {
  invitation: ClientInvitationSummary;
  invitationToken: string;
  accessCode: string;
  portalPath: string;
}

export interface ClientPortalMetadata {
  projectName: string;
  clientName: string;
  status: InvitationStatus;
  requireEmailOtp: boolean;
  otpVerified: boolean;
  maskedEmail?: string | null;
  expiresAt: string;
  projectSummaryForClient: string;
  includeBlueprint?: boolean;
}

export interface RequestOtpResponse {
  sent: boolean;
  /** 'email' = really emailed; 'simulated' = DEVELOPMENT-ONLY preview; 'none' = throttled, nothing sent. */
  deliveryMode: 'email' | 'simulated' | 'none';
  message: string;
  maskedEmail?: string | null;
  resendAvailableInSeconds: number;
  otpExpiresInSeconds: number;
  /** Only ever present in local development with DEV_OTP_PREVIEW=true and no SMTP. */
  simulatedOtpPreview?: string | null;
}

export interface ClientPortalQuestionnairePayload {
  projectName: string;
  clientName: string;
  projectSummary: string;
  expiresAt: string;
  submittedAt?: string | null;
  status: InvitationStatus;
  questions: QuestionnaireQuestion[];
  featurePriorities: FeaturePriorityItem[];
  existingResponses: ClientQuestionResponse[];
  existingBudgetPreference?: BudgetPreference | null;
  preferredLanguage?: SupportedLanguage;
  conversationalMode?: boolean;
  returningClientMemories?: BriefMemoryApplication[];
  scheduledMeetings?: MeetingItem[];
}

export interface ClientPortalSubmitPayload {
  accessCode: string;
  otpCode?: string;
  responses: ClientQuestionResponse[];
  featurePriorities: Array<{
    id: string;
    clientPriority: FeaturePriorityChoice;
    clientNote?: string | null;
  }>;
  additionalFeatures: Array<{
    featureTitle: string;
    featureDescription: string;
    clientPriority: FeaturePriorityChoice;
    clientNote?: string | null;
  }>;
  budgetPreference: BudgetPreference;
  blueprintFeedback?: ClientBlueprintFeedbackItemInput[];
  memoryDecisions?: Array<{
    applicationId?: string;
    memoryId?: string;
    decision: 'applied' | 'declined';
    projectOverrideValue?: string | null;
  }>;
  preferredLanguage?: SupportedLanguage;
  conversationalMode?: boolean;
  mode?: 'auto' | 'demo' | 'gemini';
}

export interface ClientPortalSubmitResponse {
  submitted: boolean;
  submittedAt: string;
  projectName: string;
  answeredQuestions: number;
  mismatchWarnings: string[];
  message: string;
}

// --- Freelancer Authentication & Profile Types ---
export interface FreelancerAccount {
  id: string;
  email: string;
  fullName: string;
  isActive: boolean;
  createdAt: string;
  lastLoginAt?: string | null;
}

export interface FreelancerProfile {
  id: string;
  freelancerId: string;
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
  hourlyRate?: number;
  currencyCode?: string;
  onboardingCompleted: boolean;
  onboardingCompletedAt?: string | null;
  updatedAt: string;
}

export interface AuthStateResponse {
  authenticated: boolean;
  freelancer: FreelancerAccount;
  profile: FreelancerProfile;
  csrfToken: string;
  sessionExpiresAt: string;
}

export interface ForgotPasswordResponse {
  accepted: boolean;
  message: string;
  resendAvailableInSeconds: number;
  otpExpiresInSeconds: number;
  /** Only ever present in local development with DEV_OTP_PREVIEW=true and no SMTP. */
  devOtpPreview?: string | null;
}

export interface VerifyResetOtpResponse {
  verified: boolean;
  resetToken: string;
  expiresInSeconds: number;
}

export interface VoiceCapabilities {
  serverTranscriptionAvailable: boolean;
  provider: 'gemini' | 'whisper' | null;
  maxAudioBytes: number;
  maxRecordingSeconds: number;
  maxUploadSeconds: number;
  acceptedMimeTypes: string[];
  acceptedExtensions: string[];
  supportedLanguages: Record<string, string>;
}

export interface SessionSummary {
  id: string;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
  rememberMe: boolean;
  userAgent?: string | null;
  ipAddress?: string | null;
  isCurrent: boolean;
}

// --- Clarity Loop — Intelligent Requirement Resolution Types ---
export type ClarityStatus =
  | 'confirmed'
  | 'clarified'
  | 'partially_clarified'
  | 'still_unclear'
  | 'conflicting'
  | 'awaiting_response';

export type ClarityReviewStatus =
  | 'pending'
  | 'approved'
  | 'clarification_requested'
  | 'manually_resolved';

export interface ClarityEvidenceItem {
  sourceType: 'original_request' | 'client_response' | 'freelancer_resolution';
  quote: string;
  verified: boolean;
  recordedAt: string;
  note?: string | null;
}

export interface ClarityRevision {
  id: string;
  actor: string;
  action: string;
  fromStatus?: ClarityStatus | null;
  toStatus: ClarityStatus;
  clientQuestion?: string | null;
  clientAnswer?: string | null;
  explanation: string;
  followUpQuestion?: string | null;
  evidenceSnapshot: ClarityEvidenceItem[];
  createdAt: string;
}

export interface RequirementClarification {
  id: string;
  briefId: string;
  requirementId: string;
  requirementTitle: string;
  originalRequirementText: string;
  originalSource: string;
  currentStatus: ClarityStatus;
  previousStatus?: ClarityStatus | null;
  clientQuestion?: string | null;
  clientAnswer?: string | null;
  remainingInformationNeeded?: string | null;
  resolutionExplanation: string;
  supportingEvidence: ClarityEvidenceItem[];
  followUpQuestion?: string | null;
  followUpWhy?: string | null;
  followUpChoices: string[];
  askedQuestionsHistory: string[];
  manualReviewFlagged: boolean;
  freelancerReviewStatus: ClarityReviewStatus;
  freelancerReviewNote?: string | null;
  updatedAt: string;
  revisions: ClarityRevision[];
}

export interface ClarityLoopSummary {
  totalRequirements: number;
  resolvedRequirements: number;
  confirmedCount: number;
  clarifiedCount: number;
  partiallyClarifiedCount: number;
  stillUnclearCount: number;
  conflictingCount: number;
  awaitingResponseCount: number;
  manualReviewCount: number;
}

export interface ClarityLoopDashboard {
  briefId: string;
  briefName: string;
  clientName: string;
  summary: ClarityLoopSummary;
  requirements: RequirementClarification[];
}

// --- Visual Product Blueprint & Expectation Match Types ---
export type BlueprintOrigin =
  | 'client_stated'
  | 'freelancer_edited'
  | 'ai_suggested'
  | 'client_requested';

export type ExpectationStatus =
  | 'confirmed'
  | 'suggested'
  | 'modified'
  | 'rejected'
  | 'unresolved'
  | 'requested_addition';

export type BlueprintLayoutType =
  | 'landing'
  | 'catalog'
  | 'detail'
  | 'form'
  | 'booking'
  | 'checkout'
  | 'dashboard'
  | 'workflow'
  | 'settings';

export type BlueprintElementType =
  | 'navigation'
  | 'hero_banner'
  | 'search_filter'
  | 'metric_card'
  | 'data_card'
  | 'data_table'
  | 'form_field'
  | 'action_button'
  | 'tab_group'
  | 'workflow_step'
  | 'status_banner';

export type BlueprintFeedbackAction =
  | 'confirm'
  | 'modify'
  | 'reject'
  | 'remove_element'
  | 'request_new_screen'
  | 'request_new_element';

export type FreelancerFeedbackResolution =
  | 'pending'
  | 'accepted'
  | 'counter_proposed'
  | 'kept_original'
  | 'mutually_confirmed';

export interface BlueprintRole {
  id: string;
  name: string;
  description: string;
  entryScreenId: string;
}

export interface BlueprintJourneyStep {
  screenId: string;
  screenTitle: string;
  actionLabel: string;
}

export interface BlueprintJourney {
  id: string;
  roleId: string;
  title: string;
  summary: string;
  steps: BlueprintJourneyStep[];
}

export interface BlueprintElement {
  id: string;
  elementType: BlueprintElementType;
  label: string;
  description: string;
  valuePreview?: string | null;
  options: string[];
  targetScreenId?: string | null;
  origin: BlueprintOrigin;
  linkedRequirementId?: string | null;
  sourceQuote?: string | null;
  confidenceNote?: string | null;
  expectationStatus: ExpectationStatus;
  freelancerApproved: boolean;
  clientConfirmed: boolean;
}

export interface BlueprintScreen {
  id: string;
  position: number;
  title: string;
  slug: string;
  roleIds: string[];
  layoutType: BlueprintLayoutType;
  purpose: string;
  origin: BlueprintOrigin;
  linkedRequirementId?: string | null;
  sourceQuote?: string | null;
  confidenceNote?: string | null;
  expectationStatus: ExpectationStatus;
  freelancerApproved: boolean;
  clientConfirmed: boolean;
  elements: BlueprintElement[];
  sampleData: {
    isSimulated?: boolean;
    headline?: string;
    metrics?: Array<{ label: string; value: string }>;
    steps?: string[];
    items?: Array<Record<string, string>>;
  };
}

export interface BlueprintFeedbackItem {
  id: string;
  blueprintId: string;
  invitationId?: string | null;
  targetType: 'screen' | 'element' | 'new_screen' | 'new_element';
  targetId?: string | null;
  screenId?: string | null;
  targetTitle: string;
  freelancerInterpretation: string;
  clientAction: BlueprintFeedbackAction;
  clientExplanation?: string | null;
  proposedChange?: string | null;
  requestedRoleId?: string | null;
  requestedLayoutType?: string | null;
  isDraft: boolean;
  freelancerResolution: FreelancerFeedbackResolution;
  freelancerNote?: string | null;
  mutuallyConfirmed: boolean;
  createdAt: string;
  resolvedAt?: string | null;
}

export interface BlueprintRevision {
  id: string;
  actor: string;
  action: string;
  detail: string;
  version: number;
  snapshot: Record<string, unknown>;
  createdAt: string;
}

export interface ExpectationMatchSummary {
  totalScreens: number;
  totalElements: number;
  mutuallyConfirmedCount: number;
  clientConfirmedOnlyCount: number;
  freelancerApprovedOnlyCount: number;
  aiSuggestedCount: number;
  modifiedCount: number;
  rejectedCount: number;
  requestedAdditionsCount: number;
  unresolvedDifferencesCount: number;
}

export interface ProductBlueprint {
  id: string;
  briefId: string;
  version: number;
  generationMode: 'gemini' | 'deterministic';
  status: 'draft' | 'in_review' | 'client_reviewed' | 'mutually_confirmed' | 'generation_failed';
  productTypeLabel: string;
  summary: string;
  disclaimer: string;
  userRoles: BlueprintRole[];
  userJourneys: BlueprintJourney[];
  screens: BlueprintScreen[];
  feedbackItems: BlueprintFeedbackItem[];
  revisions: BlueprintRevision[];
  matchSummary: ExpectationMatchSummary;
  lastError?: string | null;
  createdAt: string;
  updatedAt: string;
  approvedAt?: string | null;
}

export interface ClientBlueprintPayload {
  blueprintId: string;
  projectName: string;
  clientName: string;
  version: number;
  generationMode: 'gemini' | 'deterministic';
  productTypeLabel: string;
  summary: string;
  disclaimer: string;
  userRoles: BlueprintRole[];
  userJourneys: BlueprintJourney[];
  screens: BlueprintScreen[];
  feedbackItems: BlueprintFeedbackItem[];
}

export interface ClientBlueprintFeedbackItemInput {
  targetType: 'screen' | 'element' | 'new_screen' | 'new_element';
  targetId?: string | null;
  screenId?: string | null;
  targetTitle: string;
  clientAction: BlueprintFeedbackAction;
  clientExplanation?: string | null;
  proposedChange?: string | null;
  requestedRoleId?: string | null;
  requestedLayoutType?: string | null;
}

// --- Voice-First & Multilingual Types ---
export interface VoiceQuestionSuggestion {
  id: string;
  question: string;
  whyItMatters: string;
  affectedRequirement: string;
  priority: ImpactLevel;
  suggestedChoices: string[];
  approved: boolean;
}

export interface FreelancerVoiceQuestionsResponse {
  originalTranscript: string;
  englishTranslation: string;
  detectedLanguage: string;
  transcriptConfidence: TranscriptConfidence;
  confidenceReason?: string | null;
  analysisMode: 'demo' | 'gemini';
  proposedQuestions: VoiceQuestionSuggestion[];
}

export interface ClientVoiceAnswerResponse {
  questionId: string;
  originalTranscript: string;
  englishTranslation: string;
  detectedLanguage: string;
  transcriptConfidence: TranscriptConfidence;
  confidenceReason?: string | null;
  needsRetry: boolean;
  extractedRequirement?: string | null;
  matchedOptions: string[];
  analysisMode: 'demo' | 'gemini';
}

export interface ConversationalNextResponse {
  needsFollowUp: boolean;
  followUpQuestion?: string | null;
  followUpWhy?: string | null;
  followUpChoices: string[];
  resolutionStatus: 'resolved' | 'needs_follow_up' | 'unclear_speech' | 'skipped';
  summaryForClient: string;
}

// --- Persistent Client Memory & Google Calendar / Meet Types ---
export type MemoryStatus = 'suggested' | 'confirmed' | 'outdated' | 'rejected';
export type MemoryCategory =
  | 'technology'
  | 'design'
  | 'workflow'
  | 'payments'
  | 'security'
  | 'timeline'
  | 'communication'
  | 'other';

export interface ClientMemoryItem {
  id: string;
  clientId: string;
  sourceBriefId?: string | null;
  sourceBriefName?: string | null;
  memoryKey: string;
  category: MemoryCategory;
  title: string;
  preferenceValue: string;
  summary: string;
  sourceEvidence: string;
  status: MemoryStatus;
  conflictsWithMemoryId?: string | null;
  createdAt: string;
  updatedAt: string;
  confirmedAt?: string | null;
}

export interface ClientProfileSummary {
  id: string;
  canonicalName: string;
  email?: string | null;
  companyName?: string | null;
  notes?: string | null;
  projectCount: number;
  confirmedMemoryCount: number;
  suggestedMemoryCount: number;
  createdAt: string;
  updatedAt: string;
  memories: ClientMemoryItem[];
}

export interface BriefMemoryApplication {
  id: string;
  briefId: string;
  clientId: string;
  memoryId: string;
  decision: 'pending' | 'applied' | 'declined';
  decidedBy?: string | null;
  conflictNote?: string | null;
  projectOverrideValue?: string | null;
  createdAt: string;
  updatedAt: string;
  memory: ClientMemoryItem;
}

export interface BriefMemoryContextResponse {
  client: ClientProfileSummary;
  projectCandidates: ClientMemoryItem[];
  returningSuggestions: BriefMemoryApplication[];
}

export interface GoogleIntegrationStatus {
  configured: boolean;
  connected: boolean;
  googleEmail?: string | null;
  status: 'unconfigured' | 'disconnected' | 'connected' | 'error';
  redirectUri: string;
  message: string;
}

export interface MeetingAttendee {
  email: string;
  name?: string | null;
}

export interface MeetingItem {
  id: string;
  briefId: string;
  clientId?: string | null;
  title: string;
  agenda: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  timezone: string;
  attendees: MeetingAttendee[];
  linkedQuestionIds: string[];
  linkedScenarioIds: string[];
  linkedRequirementIds: string[];
  googleEventId?: string | null;
  googleCalendarHtmlLink?: string | null;
  meetUrl?: string | null;
  conferenceRequestId?: string | null;
  conferenceStatus: 'pending' | 'success' | 'failure' | 'unknown';
  status: 'scheduled' | 'rescheduled' | 'cancelled';
  /** calendar = Google Calendar event; upload = holds an uploaded recording/transcript only. */
  sourceKind?: 'calendar' | 'upload';
  autoApprovedChanges: boolean;
  createdAt: string;
  updatedAt: string;
  cancelledAt?: string | null;
}

// --- Phase 1 Frontend Types: Feasibility, Ambiguity Cost Meter, Vague-Word Decoder ---

export type ConflictCategory =
  | 'BUDGET_CONFLICT'
  | 'DEADLINE_CONFLICT'
  | 'REQUIREMENT_CONFLICT'
  | 'TECHNICAL_CONFLICT'
  | 'DEPENDENCY_CONFLICT'
  | 'PERFORMANCE_CONFLICT';

export type FeasibilityStatus = 'feasible' | 'caution' | 'infeasible' | 'insufficient_info';

export interface TradeOffOption {
  id: string;
  conflictId: string;
  optionLabel: string;
  title: string;
  whatChanges: string;
  retainedFeatures: string[];
  removedOrPostponed: string[];
  timelineImpact: string;
  budgetImpact: string;
  risksAndAssumptions: string;
  isSelected: boolean;
}

export interface FeasibilityConflict {
  id: string;
  assessmentId: string;
  briefId: string;
  category: ConflictCategory;
  title: string;
  explanation: string;
  severity: ImpactLevel;
  confidence: 'high' | 'medium' | 'low';
  relatedRequirementIds: string[];
  supportingEvidence: string;
  recommendedResolution: string;
  selectedTradeoffId?: string | null;
  resolved: boolean;
  tradeoffs: TradeOffOption[];
  createdAt: string;
  updatedAt: string;
}

export interface FeasibilityAssessment {
  id: string;
  briefId: string;
  projectType: string;
  budgetAmount?: number | null;
  budgetCurrency: string;
  deadlineDays?: number | null;
  platforms: string[];
  constraints: string[];
  performanceExpectations: string[];
  status: FeasibilityStatus;
  summary: string;
  estimatedMinHours: number;
  estimatedMaxHours: number;
  assumptions: string[];
  analysisMode: 'demo' | 'gemini';
  conflicts: FeasibilityConflict[];
  createdAt: string;
  updatedAt: string;
}

export interface AmbiguityEstimate {
  id: string;
  briefId: string;
  requirementId: string;
  requirementCode: string;
  requirementTitle: string;
  sourceEvidence?: string | null;
  missingInformation: string;
  whyItAffectsDev: string;
  bestCaseHours: number;
  worstCaseHours: number;
  hourlyRate: number;
  currencyCode: string;
  minCost: number;
  maxCost: number;
  assumptions: string[];
  uncertaintyLevel: ImpactLevel;
  resolvedUncertainty: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AmbiguitySnapshot {
  id: string;
  briefId: string;
  totalUnresolved: number;
  totalMinHours: number;
  totalMaxHours: number;
  totalMinCost: number;
  totalMaxCost: number;
  hourlyRate: number;
  currencyCode: string;
  triggerReason: string;
  createdAt: string;
}

export interface AmbiguityDashboard {
  briefId: string;
  hourlyRate: number;
  currencyCode: string;
  confirmedBudget?: string | null;
  totalUnresolved: number;
  totalMinHours: number;
  totalMaxHours: number;
  totalMinCost: number;
  totalMaxCost: number;
  assumptionsNote: string;
  estimates: AmbiguityEstimate[];
  history: AmbiguitySnapshot[];
}

export interface VagueTermOption {
  id: string;
  label: string;
  explanation: string;
  measurableTarget: string;
}

export interface VagueTermItem {
  id: string;
  briefId: string;
  requirementId?: string | null;
  requirementCode?: string | null;
  vagueTerm: string;
  category: string;
  originalSentence: string;
  whyAmbiguous: string;
  clarificationQuestion: string;
  options: VagueTermOption[];
  selectedOptionId?: string | null;
  customAnswer?: string | null;
  clarifiedRequirement?: string | null;
  status: 'detected' | 'clarified' | 'needs_follow_up';
  approvedBy?: string | null;
  approvedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

// --- Phase 2: GitHub Integration & Coverage ---

export interface GitHubIntegrationStatus {
  configured: boolean;
  connected: boolean;
  githubLogin?: string | null;
  githubName?: string | null;
  status: 'unconfigured' | 'disconnected' | 'connected' | 'error';
  callbackUrl: string;
  message: string;
}

export interface GitHubRepoSummary {
  id: string;
  name: string;
  fullName: string;
  owner: string;
  private: boolean;
  defaultBranch: string;
  htmlUrl: string;
}

export interface GitHubRepoMapping {
  id: string;
  briefId: string;
  repoId?: string | null;
  repoOwner: string;
  repoName: string;
  fullName: string;
  defaultBranch: string;
  webhookConfigured: boolean;
  updatedAt: string;
}

export interface GitHubIssueMapping {
  id: string;
  briefId: string;
  requirementId: string;
  requirementCode: string;
  repoFullName: string;
  githubIssueNumber: number;
  githubIssueUrl: string;
  issueTitle: string;
  issueState: string;
  devStatus: 'not_started' | 'in_progress' | 'pr_opened' | 'merged';
  linkedCommits: Array<{ sha: string; message: string; url?: string }>;
  linkedPrs: Array<{ number: number; title: string; state: string; merged?: boolean; url?: string }>;
  potentialOutOfScope: boolean;
  updatedAt: string;
}

export interface GitHubWebhookAlert {
  id: string;
  eventType: string;
  repoFullName: string;
  requirementCode?: string | null;
  payloadSummary: string;
  flaggedOutOfScope: boolean;
  createdAt: string;
}

export interface GitHubCoverageDashboard {
  briefId: string;
  repoMapping?: GitHubRepoMapping | null;
  totalConfirmedRequirements: number;
  issuesCreated: number;
  notStarted: number;
  inProgress: number;
  prOpened: number;
  merged: number;
  unlinkedRequirements: string[];
  coveragePercent: number;
  issueMappings: GitHubIssueMapping[];
  recentEvents: GitHubWebhookAlert[];
  verificationDisclaimer: string;
}

// --- Phase 3: Verifiable Agreement, Acceptance Tests, Scope Creep Radar ---

export interface AgreementApprovalItem {
  id: string;
  versionId: string;
  userId: string;
  userRole: 'freelancer' | 'client';
  actorName: string;
  approvalStatus: string;
  documentHash: string;
  approvedAt: string;
}

export interface ApprovedBriefVersion {
  id: string;
  briefId: string;
  versionNumber: number;
  sha256Hash: string;
  status: 'pending_signatures' | 'approved' | 'superseded';
  freelancerApprovedAt?: string | null;
  clientApprovedAt?: string | null;
  changeSummary: string;
  canonicalSnapshot: Record<string, unknown>;
  approvals: AgreementApprovalItem[];
  lastVerifiedAt?: string | null;
  createdAt: string;
}

export interface AgreementVerifyResult {
  versionId: string;
  versionNumber: number;
  storedHash: string;
  computedHash: string;
  integrityValid: boolean;
  checkedAt: string;
  note: string;
  projectName?: string | null;
  agreementStatus?: 'pending_signatures' | 'approved' | 'superseded' | null;
  freelancerApprovedAt?: string | null;
  clientApprovedAt?: string | null;
  lastVerifiedAt?: string | null;
  changeSummary?: string | null;
  approvals?: AgreementApprovalItem[];
}

export interface TestIntegrityResult {
  versionId: string;
  versionNumber: number;
  originalHash: string;
  modifiedHash: string;
  integrityValid: boolean;
  isDemoTest: boolean;
  modifiedFields: string[];
  explanation: string;
  checkedAt: string;
}

export interface AcceptanceTestItem {
  id: string;
  briefId: string;
  requirementId: string;
  requirementCode: string;
  requirementTitle: string;
  givenClause: string;
  whenClause: string;
  thenClause: string;
  testStatus: 'ready' | 'needs_clarification' | 'verified_by_human';
  clarificationNote?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type ChangeRequestStatus =
  | 'in_scope'
  | 'needs_clarification'
  | 'proposed'
  | 'under_review'
  | 'awaiting_client'
  | 'clarification_requested'
  | 'approved'
  | 'rejected'
  | 'withdrawn';

export type ScopeClassification = 'IN_SCOPE' | 'OUT_OF_SCOPE' | 'AMBIGUOUS';

export interface ScopeEvidenceItem {
  kind:
    | 'requirement'
    | 'unresolved_requirement'
    | 'acceptance_criterion'
    | 'deliverable'
    | 'out_of_scope'
    | 'constraint'
    | 'approved_change'
    | 'decision'
    | 'no_match';
  reference?: string | null;
  title: string;
  quote?: string | null;
  overlapTerms: string[];
  sourceId?: string | null;
  sourceLabel?: string | null;
  polarity?: string | null;
}

export interface ClarificationQuestion {
  code: string;
  text: string;
  params: Record<string, string>;
}

export interface ChangeRequestEvent {
  id: string;
  revision: number;
  eventType: string;
  actorRole: string;
  actorName?: string | null;
  fromStatus?: string | null;
  toStatus?: string | null;
  note?: string | null;
  createdAt: string;
}

export interface ChangeRequestItem {
  id: string;
  briefId: string;
  title: string;
  requestText: string;
  classification: ScopeClassification;
  matchedRequirementId?: string | null;
  matchedRequirementCode?: string | null;
  relatedRequirementCodes: string[];
  agreementEvidence?: string | null;
  evidence: ScopeEvidenceItem[];
  explanation: string;
  analysisMode: 'rules' | 'gemini' | 'legacy';
  confidence: 'high' | 'medium' | 'low';
  estimateAvailable: boolean;
  estimateCategory?: string | null;
  estimatedAdditionalHours: number;
  estimatedAdditionalCost: number;
  estimatedDaysMin?: number | null;
  estimatedDaysMax?: number | null;
  currencyCode: string;
  deadlineImpact: string;
  dependencies: string[];
  risks: string[];
  assumptions: string[];
  clarificationQuestions: ClarificationQuestion[];
  status: ChangeRequestStatus;
  recommendedAction: string;
  freelancerDecision: string;
  clientDecision: string;
  freelancerResponse?: string | null;
  clientResponse?: string | null;
  resultingVersionNumber?: number | null;
  referenceBasis?: string | null;
  referenceVersionNumber?: number | null;
  source: string;
  sourceRef?: string | null;
  revision: number;
  events: ChangeRequestEvent[];
  createdAt: string;
  updatedAt: string;
}

export type ChangeRequestAction =
  | 'send_to_client'
  | 'record_client_approval'
  | 'reject'
  | 'withdraw'
  | 'mark_in_scope'
  | 'mark_out_of_scope'
  | 'reopen'
  | 'update_estimate'
  | 'review'
  | 'request_clarification'
  | 'link_requirement';

export interface ScopeRadarSummary {
  reference: {
    basis: 'approved_agreement' | 'no_approved_baseline' | 'pending_agreement' | 'current_brief';
    versionNumber?: number | null;
    versionStatus?: string | null;
    approvedAt?: string | null;
    confirmedRequirementCount: number;
    acceptanceCriteriaCount: number;
    outOfScopeCount: number;
    approvedChangeCount: number;
    budgetRange?: string | null;
    targetDeadline?: string | null;
    requirementCodes: string[];
  };
  total: number;
  inScope: number;
  outOfScope: number;
  ambiguous: number;
  pendingChangeRequests: number;
  awaitingClient: number;
  approved: number;
  rejected: number;
  pendingHours: number;
  pendingCost: number;
  approvedHours: number;
  approvedCost: number;
  currencyCode: string;
  hourlyRate: number;
  integrations: {
    githubRepo?: string | null;
    githubUnlinkedEvents: number;
    jiraProject?: string | null;
    jiraUnlinkedEvents: number;
    unanalysedItems: number;
  };
}

export interface ScopeIntegrationScanResult {
  created: ChangeRequestItem[];
  skippedDuplicates: number;
  scanned: number;
  githubConnected: boolean;
  jiraConnected: boolean;
}

export interface ClientChangeRequestItem {
  id: string;
  title: string;
  requestText: string;
  classification: ScopeClassification;
  explanation: string;
  relatedRequirementCodes: string[];
  clarificationQuestions: ClarificationQuestion[];
  estimateAvailable: boolean;
  estimatedAdditionalHours: number;
  estimatedAdditionalCost: number;
  estimatedDaysMin?: number | null;
  estimatedDaysMax?: number | null;
  currencyCode: string;
  status: ChangeRequestStatus;
  freelancerResponse?: string | null;
  clientResponse?: string | null;
  revision: number;
  updatedAt: string;
}

// --- Phase 4: Meeting Copilot & Jira Integration ---

export interface TranscriptSegmentItem {
  id: string;
  position: number;
  timestampLabel: string;
  speaker?: string | null;
  text: string;
}

export interface MeetingSuggestionItem {
  id: string;
  transcriptId: string;
  meetingId: string;
  briefId: string;
  suggestionType: string;
  classification: 'mentioned' | 'suggested' | 'discussed' | 'agreed' | 'unclear';
  title: string;
  detail: string;
  timestampLabel: string;
  speaker?: string | null;
  transcriptQuote: string;
  linkedRequirementId?: string | null;
  linkedRequirementCode?: string | null;
  reviewStatus:
    | 'pending'
    | 'approved'
    | 'rejected'
    | 'accepted'
    | 'needs_clarification'
    | 'reviewed'
    | 'sent_to_scope';
  editedDetail?: string | null;
  reviewedAt?: string | null;
}

export interface MeetingTranscriptItem {
  id: string;
  meetingId: string;
  briefId: string;
  sourceType: string;
  consentObtained: boolean;
  consentNote: string;
  rawTranscript: string;
  summary: string;
  clarifiedQuestionIds: string[];
  unresolvedQuestionIds: string[];
  newQuestions: string[];
  actionItems: string[];
  segments: TranscriptSegmentItem[];
  suggestions: MeetingSuggestionItem[];
  createdAt: string;
}

export interface JiraIntegrationStatus {
  configured: boolean;
  oauthConfigured?: boolean;
  connected: boolean;
  authMode?: 'oauth' | 'api_token' | null;
  accountEmail?: string | null;
  siteName?: string | null;
  siteUrl?: string | null;
  status: 'unconfigured' | 'disconnected' | 'connected' | 'error';
  callbackUrl: string;
  message: string;
}

export interface JiraSite {
  id: string;
  name: string;
  url: string;
}

export interface JiraProjectSummary {
  id: string;
  key: string;
  name: string;
  cloudId: string;
}

export interface JiraProjectMapping {
  id: string;
  briefId: string;
  cloudId: string;
  projectId: string;
  projectKey: string;
  projectName: string;
  epicIssueKey?: string | null;
  epicIssueUrl?: string | null;
  updatedAt: string;
}

export interface JiraIssueMapping {
  id: string;
  briefId: string;
  requirementId?: string | null;
  requirementCode: string;
  jiraIssueId: string;
  jiraIssueKey: string;
  jiraIssueUrl: string;
  issueType: 'Epic' | 'Story';
  summary: string;
  statusName: string;
  estimatedHours?: number | null;
  potentialOutOfScope: boolean;
  lastSyncedAt: string;
}

export interface JiraDashboard {
  briefId: string;
  projectMapping?: JiraProjectMapping | null;
  issues: JiraIssueMapping[];
  epicPreviewTitle: string;
  storyPreviewCount: number;
}
