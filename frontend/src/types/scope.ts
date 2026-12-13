/**
 * Scope governance (Scope Creep Radar, round 3) types. Mirrors backend/app/schemas_scope.py.
 * The detail types extend the original ChangeRequestItem / ClientChangeRequestItem shapes.
 */
import type {
  ChangeRequestEvent,
  ChangeRequestItem,
  ClientChangeRequestItem,
  ScopeClassification,
  ScopeRadarSummary,
} from './brief';

export type WorkflowState =
  | 'DRAFT'
  | 'UNDER_FREELANCER_REVIEW'
  | 'AWAITING_CLIENT_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | 'NEEDS_CLARIFICATION'
  | 'WITHDRAWN'
  | 'IN_SCOPE';

export type ScopeSource = 'manual' | 'client_portal' | 'meeting' | 'github' | 'jira' | 'email' | 'call';
export type ScopePriority = 'low' | 'medium' | 'high' | 'critical';
export type ScopeCategory =
  | 'feature'
  | 'integration'
  | 'platform'
  | 'workflow_change'
  | 'deliverable'
  | 'content'
  | 'design'
  | 'performance'
  | 'other';

export type EvidenceSourceKind =
  | 'requirement'
  | 'unresolved_requirement'
  | 'acceptance_criterion'
  | 'deliverable'
  | 'out_of_scope'
  | 'constraint'
  | 'approved_change'
  | 'decision'
  | 'no_match';

export type ScopeActionName =
  | 'review'
  | 'edit_proposal'
  | 'send_to_client'
  | 'request_clarification'
  | 'record_client_approval'
  | 'reject'
  | 'withdraw'
  | 'link_requirement'
  | 'mark_in_scope'
  | 'mark_out_of_scope'
  | 'reopen'
  | 'update_estimate'
  | 'reanalyze';

export interface BaselineRef {
  basis: 'approved_agreement' | 'no_approved_baseline' | 'pending_agreement' | 'current_brief';
  versionId?: string | null;
  versionNumber?: number | null;
  versionHash?: string | null;
  versionStatus?: string | null;
  approvedAt?: string | null;
  integrityValid?: boolean | null;
  approvedChangeIds: string[];
}

export interface EvidenceReference {
  sourceKind: EvidenceSourceKind;
  sourceId?: string | null;
  reference?: string | null;
  sourceLabel: string;
  excerpt?: string | null;
  polarity: 'supports' | 'excludes' | 'unconfirmed' | 'context' | 'none';
  overlapTerms: string[];
  matchScore: number;
}

export interface BriefClause {
  sourceKind: EvidenceSourceKind;
  sourceLabel: string;
  reference?: string | null;
  text: string;
}

export interface ScopeConflict {
  code: 'approved_vs_exclusion' | 'contradictory_requirements' | 'approved_vs_constraint';
  description: string;
  references: string[];
}

export interface InfoItem {
  code: string;
  text: string;
}

export interface ScopeAnalysis {
  classification: ScopeClassification;
  baseline: BaselineRef;
  matchingRequirementCodes: string[];
  matchingClauses: BriefClause[];
  acceptanceCriteriaRefs: BriefClause[];
  evidence: EvidenceReference[];
  conflicts: ScopeConflict[];
  explanation: string;
  confidence: 'high' | 'medium' | 'low';
  confidenceScore: number;
  confidenceBasis: string;
  missingInformation: InfoItem[];
  clarificationQuestions: { code: string; text: string; params: Record<string, string> }[];
  recommendedAction: 'link_to_requirement' | 'generate_change_proposal' | 'request_clarification' | 'create_approved_baseline';
  analysisMode: 'rules' | 'gemini';
  estimateCategory?: string | null;
  analysedAt: string;
  sourceExcerpt?: string | null;
  analysisRound: number;
  clarificationAnswer?: string | null;
}

export interface AnalysisHistoryEntry {
  analysisRound: number;
  analysis?: ScopeAnalysis | null;
  classification: ScopeClassification;
  replacedAt: string;
  replacedBy?: string | null;
  reason: string;
  revision: number;
}

export interface TechnicalImpactItem {
  area: 'architecture' | 'api' | 'database' | 'integration' | 'infrastructure';
  status: 'indicated' | 'to_be_assessed';
  signals: string[];
  note?: string | null;
}

export interface AcceptanceCriterionDraft {
  given: string;
  when: string;
  then: string;
}

export interface EffortEstimate {
  available: boolean;
  lowHours?: number | null;
  highHours?: number | null;
  basis?: 'rules' | 'gemini' | 'freelancer' | null;
  category?: string | null;
  assumptions: string[];
  unavailableReason?: string | null;
  missingDetails: string[];
}

export interface TimelineImpact {
  available: boolean;
  lowWorkingDays?: number | null;
  highWorkingDays?: number | null;
  note: string;
}

export interface BudgetImpact {
  available: boolean;
  lowAmount?: number | null;
  highAmount?: number | null;
  currencyCode?: string | null;
  hourlyRate?: number | null;
  note: string;
}

export interface ImpactProposal {
  requestSummary: string;
  currentScopeClauses: BriefClause[];
  proposedScopeChange: string;
  functionalImpact: string[];
  technicalImpact: TechnicalImpactItem[];
  dependencies: string[];
  dependencyNotes: string[];
  testingImpact: AcceptanceCriterionDraft[];
  timelineImpact: TimelineImpact;
  effort: EffortEstimate;
  budget: BudgetImpact;
  risks: string[];
  assumptions: string[];
  generatedBy: 'rules' | 'gemini' | 'freelancer';
}

export interface ScopeEvent extends ChangeRequestEvent {
  changes?: Record<string, { before: unknown; after: unknown }> | null;
}

export interface ScopeRequest extends Omit<ChangeRequestItem, 'events'> {
  workflowState: WorkflowState;
  awaitingParty?: 'freelancer' | 'client' | null;
  allowedActions: ScopeActionName[];
  priority: ScopePriority | string;
  category: ScopeCategory | string;
  submittedByName?: string | null;
  submittedByRole: string;
  relatedRequirementId?: string | null;
  attachmentName?: string | null;
  attachmentText?: string | null;
  referenceVersionId?: string | null;
  referenceVersionHash?: string | null;
  confidenceScore?: number | null;
  analysis?: ScopeAnalysis | null;
  impact?: ImpactProposal | null;
  proposalEditedAt?: string | null;
  estimateLowHours?: number | null;
  estimateHighHours?: number | null;
  missingInformation: InfoItem[];
  sourceMeetingItemId?: string | null;
  analysisHistory: AnalysisHistoryEntry[];
  clientRespondedAt?: string | null;
  events: ScopeEvent[];
}

export interface BaselineRequirement {
  id?: string | null;
  code: string;
  title: string;
}

export interface ScopeDashboard extends ScopeRadarSummary {
  draft: number;
  underReview: number;
  pendingClarification: number;
  pendingApproval: number;
  withdrawn: number;
  pricingAvailable: boolean;
  baselineVersionId?: string | null;
  baselineVersionHash?: string | null;
  baselineRequirements: BaselineRequirement[];
}

export interface ScopeVersion {
  id: string;
  versionNumber: number;
  status: string;
  createdAt: string;
  changeSummary: string;
  sha256Hash: string;
  integrityValid: boolean;
  freelancerApprovedAt?: string | null;
  clientApprovedAt?: string | null;
  confirmedRequirementCount: number;
  createdByChangeRequestId?: string | null;
  createdByChangeRequestTitle?: string | null;
  isCurrentBaseline: boolean;
}

export interface AnalysisBaseline {
  changeRequestId: string;
  baseline: BaselineRef;
  version?: ScopeVersion | null;
  stillCurrentBaseline: boolean;
  integrityValidNow?: boolean | null;
  matchingClauses: BriefClause[];
  note: string;
}

export interface ScopeIntakeInput {
  title: string;
  description: string;
  priority: ScopePriority;
  category: ScopeCategory;
  relatedRequirementId?: string;
  source: ScopeSource;
  sourceRef?: string;
  submittedByName?: string;
  mode?: 'auto' | 'demo' | 'gemini';
  attachment?: File | null;
}

export interface ProposalEditInput {
  expectedRevision?: number;
  requestSummary?: string;
  proposedScopeChange?: string;
  functionalImpact?: string[];
  dependencyNotes?: string[];
  testingImpact?: AcceptanceCriterionDraft[];
  technicalNotes?: Partial<Record<TechnicalImpactItem['area'], string>>;
  lowHours?: number;
  highHours?: number;
  assumptions?: string[];
  risks?: string[];
  note?: string;
}

export interface ClientImpactView {
  requestSummary: string;
  currentScopeClauses: BriefClause[];
  proposedScopeChange: string;
  functionalImpact: string[];
  testingImpact: AcceptanceCriterionDraft[];
  timelineImpact: TimelineImpact;
  effort: EffortEstimate;
  budgetAvailable: boolean;
  budgetLow?: number | null;
  budgetHigh?: number | null;
  budgetCurrency?: string | null;
  budgetNote: string;
  risks: string[];
  assumptions: string[];
}

export interface ClientScopeRequest extends ClientChangeRequestItem {
  workflowState: WorkflowState;
  canDecide: boolean;
  canReply: boolean;
  referenceVersionNumber?: number | null;
  clientRespondedAt?: string | null;
  impact?: ClientImpactView | null;
}
