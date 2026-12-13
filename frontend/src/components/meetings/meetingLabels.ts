import type { TranslationKey } from '../../i18n';
import type {
  CategoryCounts,
  MeetingIntelItem,
  MeetingItemCategory,
  MeetingItemReviewStatus,
  TranscriptProcessingStatus,
} from '../../types/meetings';

export type BadgeTone = 'neutral' | 'success' | 'warning' | 'error' | 'dark' | 'lime';

/** Order of the intelligence feed filters. */
export const CATEGORY_ORDER: MeetingItemCategory[] = [
  'new_requirement',
  'decision',
  'action_item',
  'scope_change',
  'risk',
  'dependency',
  'open_question',
];

export const CATEGORY_LABEL: Record<MeetingItemCategory, TranslationKey> = {
  new_requirement: 'meetings.wsCatNewRequirement',
  decision: 'meetings.wsCatDecision',
  open_question: 'meetings.wsCatOpenQuestion',
  scope_change: 'meetings.wsCatScopeChange',
  action_item: 'meetings.wsCatActionItem',
  risk: 'meetings.wsCatRisk',
  dependency: 'meetings.wsCatDependency',
};

/** Singular label shown on each item card in the combined feed. */
export const CATEGORY_ITEM_LABEL: Record<MeetingItemCategory, TranslationKey> = {
  new_requirement: 'meetings.wsItemNewRequirement',
  decision: 'meetings.wsItemDecision',
  open_question: 'meetings.wsItemOpenQuestion',
  scope_change: 'meetings.wsItemScopeChange',
  action_item: 'meetings.wsItemActionItem',
  risk: 'meetings.wsItemRisk',
  dependency: 'meetings.wsItemDependency',
};

export const CATEGORY_COUNT_KEY: Record<MeetingItemCategory, keyof CategoryCounts> = {
  new_requirement: 'newRequirement',
  decision: 'decision',
  open_question: 'openQuestion',
  scope_change: 'scopeChange',
  action_item: 'actionItem',
  risk: 'risk',
  dependency: 'dependency',
};

export const STATUS_LABEL: Record<TranscriptProcessingStatus, TranslationKey> = {
  live: 'meetings.wsStatusLive',
  uploaded: 'meetings.wsStatusUploaded',
  queued: 'meetings.wsStatusQueued',
  transcribing: 'meetings.wsStatusTranscribing',
  transcribed: 'meetings.wsStatusTranscribed',
  analyzing: 'meetings.wsStatusAnalyzing',
  ready_for_review: 'meetings.wsStatusReady',
  failed: 'meetings.wsStatusFailed',
};

export function statusTone(status: TranscriptProcessingStatus): BadgeTone {
  if (status === 'ready_for_review') return 'success';
  if (status === 'failed') return 'error';
  if (status === 'live') return 'lime';
  return 'warning';
}

export const REVIEW_LABEL: Record<MeetingItemReviewStatus, TranslationKey> = {
  pending: 'meetings.wsReviewPending',
  accepted: 'meetings.wsReviewAccepted',
  approved: 'meetings.wsReviewAccepted',
  rejected: 'meetings.wsReviewRejected',
  needs_clarification: 'meetings.wsReviewNeedsClarification',
  reviewed: 'meetings.wsReviewReviewed',
  sent_to_scope: 'meetings.wsReviewSentToScope',
};

export function reviewTone(status: MeetingItemReviewStatus): BadgeTone {
  switch (status) {
    case 'accepted':
    case 'approved':
    case 'reviewed':
      return 'success';
    case 'rejected':
      return 'error';
    case 'needs_clarification':
      return 'warning';
    case 'sent_to_scope':
      return 'dark';
    default:
      return 'neutral';
  }
}

export const CONFIDENCE_LABEL: Record<NonNullable<MeetingIntelItem['confidence']>, TranslationKey> = {
  high: 'meetings.wsConfidenceHigh',
  medium: 'meetings.wsConfidenceMedium',
  low: 'meetings.wsConfidenceLow',
};

export const DECISION_LABEL: Record<NonNullable<MeetingIntelItem['confirmationStatus']>, TranslationKey> = {
  confirmed: 'meetings.wsDecisionConfirmed',
  proposed: 'meetings.wsDecisionProposed',
  hypothetical: 'meetings.wsDecisionHypothetical',
  unclear: 'meetings.wsDecisionUnclear',
};

export const PRIORITY_LABEL: Record<NonNullable<MeetingIntelItem['priority']>, TranslationKey> = {
  high: 'meetings.wsPriorityHigh',
  medium: 'meetings.wsPriorityMedium',
  low: 'meetings.wsPriorityLow',
};

/** History entries store the action name; legacy endpoint actions are prefixed with "legacy_". */
export const ACTION_LABEL: Record<string, TranslationKey> = {
  edit: 'meetings.wsActEdit',
  accept: 'meetings.wsActAccept',
  reject: 'meetings.wsActReject',
  request_clarification: 'meetings.wsActClarify',
  link_requirement: 'meetings.wsActLink',
  unlink_requirement: 'meetings.wsActUnlink',
  create_proposed_requirement: 'meetings.wsActPropose',
  send_to_scope: 'meetings.wsActScope',
  mark_reviewed: 'meetings.wsActReviewed',
  reopen: 'meetings.wsActReopen',
};

/** Where a transcript came from (meeting history list). */
export const SOURCE_LABEL: Record<string, TranslationKey> = {
  live_capture: 'meetings.wsSourceLive',
  uploaded_transcript: 'meetings.wsSourceUploaded',
  pasted_transcript: 'meetings.wsSourcePasted',
  audio_upload: 'meetings.wsSourceAudio',
  whisper_audio: 'meetings.wsSourceAudio',
  gemini_audio: 'meetings.wsSourceAudio',
  google_meet_import: 'meetings.wsProviderGoogleMeet',
};

export const PROVIDER_LABEL: Record<string, TranslationKey> = {
  whisper: 'meetings.wsProviderWhisper',
  gemini: 'meetings.wsProviderGemini',
  none: 'meetings.wsProviderNone',
  rules: 'meetings.wsProviderRules',
  browser_speech: 'meetings.wsProviderBrowserSpeech',
  google_meet: 'meetings.wsProviderGoogleMeet',
};

export function formatBytes(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${Math.round(mb)} MB` : `${Math.round(bytes / 1024)} KB`;
}
