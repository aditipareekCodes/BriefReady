import type { ScopeClassification } from '../../types/brief';
import type { ScopeActionName, ScopeCategory, ScopePriority, ScopeSource, WorkflowState } from '../../types/scope';

export type BadgeTone = 'neutral' | 'success' | 'warning' | 'error' | 'dark' | 'lime';

export const CLASS_TONE: Record<ScopeClassification, BadgeTone> = {
  IN_SCOPE: 'success',
  OUT_OF_SCOPE: 'error',
  AMBIGUOUS: 'warning',
};

export const STATE_TONE: Record<WorkflowState, BadgeTone> = {
  DRAFT: 'neutral',
  UNDER_FREELANCER_REVIEW: 'warning',
  AWAITING_CLIENT_APPROVAL: 'dark',
  APPROVED: 'success',
  REJECTED: 'error',
  NEEDS_CLARIFICATION: 'warning',
  WITHDRAWN: 'neutral',
  IN_SCOPE: 'success',
};

export const WORKFLOW_STATES: WorkflowState[] = [
  'DRAFT',
  'UNDER_FREELANCER_REVIEW',
  'NEEDS_CLARIFICATION',
  'AWAITING_CLIENT_APPROVAL',
  'APPROVED',
  'REJECTED',
  'WITHDRAWN',
  'IN_SCOPE',
];

export const SOURCES: ScopeSource[] = ['manual', 'client_portal', 'meeting', 'github', 'jira', 'email', 'call'];
export const PRIORITIES: ScopePriority[] = ['low', 'medium', 'high', 'critical'];
export const CATEGORIES: ScopeCategory[] = [
  'feature',
  'integration',
  'platform',
  'workflow_change',
  'deliverable',
  'content',
  'design',
  'performance',
  'other',
];

export const PRIORITY_RANK: Record<string, number> = { low: 0, medium: 1, high: 2, critical: 3 };

/** Actions that need a written note / reason before the request is sent to the server. */
export const NOTE_REQUIRED: Partial<Record<ScopeActionName, boolean>> = {
  reject: true,
  record_client_approval: true,
};

/** Actions where a note is optional but offered. */
export const NOTE_OPTIONAL: Partial<Record<ScopeActionName, boolean>> = {
  send_to_client: true,
  request_clarification: true,
  withdraw: true,
};

export const fieldClass =
  'w-full rounded-lg border border-[#D2CECB] bg-white px-3 py-2 text-[13px] text-[#0C0A08] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1919]/40';

export const labelClass = 'mb-1 block text-[12px] font-medium text-[#4B4947]';

export const sectionTitleClass = 'text-[12px] font-semibold uppercase tracking-wide text-[#6D6C6B]';

export const ATTACHMENT_MAX_BYTES = 64 * 1024;
export const ATTACHMENT_EXTENSIONS = ['.txt', '.md', '.markdown'];

export function formatMoney(
  formatNumber: (n: number, options?: Intl.NumberFormatOptions) => string,
  amount: number,
  currency: string
): string {
  try {
    return formatNumber(amount, { style: 'currency', currency, maximumFractionDigits: 0 });
  } catch {
    return `${currency} ${formatNumber(amount, { maximumFractionDigits: 0 })}`;
  }
}

export function splitLines(value: string): string[] {
  return value
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
}
