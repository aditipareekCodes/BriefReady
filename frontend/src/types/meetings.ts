/** Meeting Intelligence workspace (Live Meeting Copilot) types — mirror backend/app/schemas_meetings.py. */

export type TranscriptProcessingStatus =
  /** A live capture session is open: phrases are still streaming in from the browser. */
  | 'live'
  | 'uploaded'
  | 'queued'
  | 'transcribing'
  | 'transcribed'
  | 'analyzing'
  | 'ready_for_review'
  | 'failed';

export type TranscriptLanguage = 'en' | 'hi' | 'mr' | 'other';

export type MeetingItemCategory =
  | 'new_requirement'
  | 'decision'
  | 'open_question'
  | 'scope_change'
  | 'action_item'
  /** Explicitly stated risk ("the main risk is…", "जोखिम है", "धोका आहे"). */
  | 'risk'
  /** Work that waits on someone or something else ("depends on…", "पर निर्भर", "वर अवलंबून"). */
  | 'dependency';

export type MeetingItemReviewStatus =
  | 'pending'
  | 'accepted'
  | 'rejected'
  | 'needs_clarification'
  | 'reviewed'
  | 'sent_to_scope'
  | 'approved';

export type MeetingItemAction =
  | 'edit'
  | 'accept'
  | 'reject'
  | 'request_clarification'
  | 'link_requirement'
  | 'unlink_requirement'
  | 'create_proposed_requirement'
  | 'send_to_scope'
  | 'mark_reviewed'
  | 'reopen';

export interface CopilotCapabilities {
  transcriptionAvailable: boolean;
  transcriptionProvider: 'whisper' | 'gemini' | 'none';
  whisperConfigured: boolean;
  geminiConfigured: boolean;
  aiAnalysisAvailable: boolean;
  providerTimestamps: boolean;
  acceptedTranscriptExtensions: string[];
  acceptedAudioExtensions: string[];
  maxTranscriptBytes: number;
  maxDocxBytes: number;
  maxAudioBytes: number;
  maxAudioSeconds: number;
  languages: TranscriptLanguage[];
  audioRetention: string;
  message: string;
}

export interface TranscriptSegment {
  id: string;
  position: number;
  timestampLabel: string;
  hasTimestamp: boolean;
  startSeconds?: number | null;
  speaker?: string | null;
  text: string;
}

export interface MeetingIntelItem {
  id: string;
  transcriptId: string;
  meetingId: string;
  briefId: string;
  category: MeetingItemCategory;
  suggestionType: string;
  legacyType: boolean;
  classification: string;
  title: string;
  detail: string;
  editedDetail?: string | null;
  currentText: string;
  timestampLabel: string;
  hasTimestamp: boolean;
  speaker?: string | null;
  transcriptQuote: string;
  segmentId?: string | null;
  segmentPosition?: number | null;
  confidence?: 'high' | 'medium' | 'low' | null;
  extractionReason?: string | null;
  extractionSource?: 'rules' | 'gemini' | null;
  itemOwner?: string | null;
  dueDateText?: string | null;
  priority?: 'high' | 'medium' | 'low' | null;
  requirementCategory?: 'functional' | 'non_functional' | null;
  confirmationStatus?: 'confirmed' | 'proposed' | 'hypothetical' | 'unclear' | null;
  actionStatus?: 'open' | 'dismissed' | null;
  linkedRequirementId?: string | null;
  linkedRequirementCode?: string | null;
  reviewStatus: MeetingItemReviewStatus;
  reviewNote?: string | null;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  evidenceId?: string | null;
  changeRequestId?: string | null;
  changeRequestClassification?: string | null;
  changeRequestStatus?: string | null;
  proposedScenarioId?: string | null;
  clarificationQuestionId?: string | null;
  /** Question text drafted when clarification was requested. */
  clarificationQuestion?: string | null;
  /** Open question raised because the meeting contained contradictory figures. */
  isConflict?: boolean;
  version: number;
}

export interface MeetingItemEvent {
  id: string;
  suggestionId: string;
  action: string;
  actor?: string | null;
  fromStatus?: string | null;
  toStatus?: string | null;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
  note?: string | null;
  version: number;
  createdAt: string;
}

export interface TranscriptStatus {
  id: string;
  meetingId: string;
  briefId: string;
  processingStatus: TranscriptProcessingStatus;
  sourceType: string;
  language?: string | null;
  originalFilename?: string | null;
  fileMime?: string | null;
  fileSizeBytes?: number | null;
  transcriptionProvider?: string | null;
  analysisProvider?: string | null;
  hasTimestamps: boolean;
  hasSpeakers: boolean;
  errorCode?: string | null;
  errorMessage?: string | null;
  attemptCount: number;
  canRetry: boolean;
  retryRequiresFile: boolean;
  segmentCount: number;
  itemCount: number;
  createdAt: string;
  updatedAt?: string | null;
}

export interface CategoryCounts {
  newRequirement: number;
  decision: number;
  openQuestion: number;
  scopeChange: number;
  actionItem: number;
  risk: number;
  dependency: number;
}

export interface TranscriptDetail extends TranscriptStatus {
  consentObtained: boolean;
  consentNote: string;
  rawTranscript: string;
  summary: string;
  segments: TranscriptSegment[];
  items: MeetingIntelItem[];
  counts: CategoryCounts;
  pendingReviewCount: number;
  unresolvedQuestionIds: string[];
  clarifiedQuestionIds: string[];
}

/** GET …/copilot/live: the open live session (if any) and the server clock, used to resume after a reload. */
export interface LiveSessionState {
  session: TranscriptDetail | null;
  serverTime: string;
  /** Seconds since the session started, measured on the server (wall clock, pauses included). */
  elapsedSeconds?: number | null;
  nextSeq: number;
  lastStartSeconds?: number | null;
}

export interface MeetingCopilotOverview {
  meetingId: string;
  sourceKind: 'calendar' | 'upload';
  transcriptCount: number;
  latest?: TranscriptStatus | null;
  pendingReviewCount: number;
  itemCount: number;
}

export interface MeetingItemActionResult {
  item: MeetingIntelItem;
  events: MeetingItemEvent[];
}

export const ACTIVE_PROCESSING_STATES: TranscriptProcessingStatus[] = [
  'uploaded',
  'queued',
  'transcribing',
  'transcribed',
  'analyzing',
];
