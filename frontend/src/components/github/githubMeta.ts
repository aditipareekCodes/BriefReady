import type { TranslationKey } from '../../i18n';
import type { GitHubAcceptanceStatus, GitHubDevStatus, GitHubWorkLink } from '../../types/github';

export type BadgeTone = 'neutral' | 'success' | 'warning' | 'error' | 'dark' | 'lime';

export const DEV_STATUS_META: Record<GitHubDevStatus, { label: TranslationKey; rule: TranslationKey; tone: BadgeTone }> = {
  not_started: { label: 'github.devNotStarted', rule: 'github.devRuleNotStarted', tone: 'neutral' },
  in_progress: { label: 'github.devInProgress', rule: 'github.devRuleInProgress', tone: 'warning' },
  in_review: { label: 'github.devInReview', rule: 'github.devRuleInReview', tone: 'dark' },
  merged: { label: 'github.devMerged', rule: 'github.devRuleMerged', tone: 'success' },
};

export const ACCEPTANCE_META: Record<GitHubAcceptanceStatus, { label: TranslationKey; tone: BadgeTone }> = {
  not_tested: { label: 'github.accNotTested', tone: 'neutral' },
  pending_review: { label: 'github.accPendingReview', tone: 'warning' },
  accepted: { label: 'github.accAccepted', tone: 'success' },
  rejected: { label: 'github.accRejected', tone: 'error' },
  needs_rework: { label: 'github.accNeedsRework', tone: 'error' },
};

export const PRIORITY_LABELS: Record<string, TranslationKey> = {
  high: 'github.impactHigh',
  medium: 'github.impactMedium',
  low: 'github.impactLow',
  must_have: 'github.bucketMustHave',
  should_have: 'github.bucketShouldHave',
  could_have: 'github.bucketCouldHave',
  needs_clarification: 'github.bucketNeedsClarification',
};

export const REVIEW_LABELS: Record<string, TranslationKey> = {
  approved: 'github.reviewApproved',
  changes_requested: 'github.reviewChangesRequested',
  review_required: 'github.reviewRequired',
  commented: 'github.reviewCommented',
};

export const LINK_SOURCE_LABELS: Record<string, TranslationKey> = {
  reference: 'github.viaReference',
  native_issue: 'github.viaNativeIssue',
  manual: 'github.viaManual',
};

export const TRACE_EVENT_LABELS: Record<string, TranslationKey> = {
  issue_linked: 'github.evIssueLinked',
  issue_unlinked: 'github.evIssueUnlinked',
  issue_changed: 'github.evIssueChanged',
  issue_created: 'github.evIssueCreated',
  dev_status_changed: 'github.evDevStatusChanged',
  acceptance_changed: 'github.evAcceptanceChanged',
  pr_linked: 'github.evPrLinked',
  commit_linked: 'github.evCommitLinked',
  link_dismissed: 'github.evLinkDismissed',
  repo_selected: 'github.evRepoSelected',
  repo_switched: 'github.evRepoSwitched',
  repo_disconnected: 'github.evRepoDisconnected',
};

export const RUN_STATUS_META: Record<string, { label: TranslationKey; tone: BadgeTone }> = {
  success: { label: 'github.runSuccess', tone: 'success' },
  partial: { label: 'github.runPartial', tone: 'warning' },
  failed: { label: 'github.runFailed', tone: 'error' },
  running: { label: 'github.runRunning', tone: 'neutral' },
};

export const WEBHOOK_STATUS_META: Record<string, { label: TranslationKey; tone: BadgeTone }> = {
  processed: { label: 'github.evtProcessed', tone: 'success' },
  ignored: { label: 'github.evtIgnored', tone: 'neutral' },
  ignored_stale: { label: 'github.evtStale', tone: 'neutral' },
  failed: { label: 'github.evtFailed', tone: 'error' },
};

export function issueStateLabel(state: string): TranslationKey {
  if (state === 'closed') return 'github.issueClosed';
  if (state === 'deleted') return 'github.issueDeleted';
  return 'github.issueOpen';
}

export function prStateMeta(link: GitHubWorkLink): { label: TranslationKey; tone: BadgeTone } {
  if (link.merged) return { label: 'github.prMerged', tone: 'success' };
  if (link.state === 'open') return link.isDraft ? { label: 'github.draft', tone: 'neutral' } : { label: 'github.prOpen', tone: 'dark' };
  return { label: 'github.prClosed', tone: 'neutral' };
}

/**
 * GitHub-provided URLs are untrusted. Only https links to github.com are rendered as links, which rules out
 * javascript:/data: URLs injected through issue or webhook payloads.
 */
export function safeGitHubUrl(url?: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && (u.hostname === 'github.com' || u.hostname.endsWith('.github.com')) ? u.href : null;
  } catch {
    return null;
  }
}

export function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}
