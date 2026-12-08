import { Badge } from './Badge';
import type { BriefStatus, ImpactLevel, VerificationStatus } from '../../types/brief';

const BRIEF_STATUS_MAP: Record<BriefStatus, { label: string; tone: 'success' | 'warning' | 'error' | 'neutral' }> = {
  ready: { label: 'Ready to Build', tone: 'success' },
  in_review: { label: 'In Review', tone: 'warning' },
  needs_clarification: { label: 'Needs Discussion', tone: 'error' },
  draft: { label: 'Draft', tone: 'neutral' },
};

export function BriefStatusBadge({ status }: { status: BriefStatus }) {
  const cfg = BRIEF_STATUS_MAP[status];
  return (
    <Badge tone={cfg.tone} dot>
      {cfg.label}
    </Badge>
  );
}

const IMPACT_MAP: Record<ImpactLevel, { label: string; tone: 'error' | 'warning' | 'neutral' }> = {
  high: { label: 'High Impact', tone: 'error' },
  medium: { label: 'Medium', tone: 'warning' },
  low: { label: 'Low', tone: 'neutral' },
};

export function ImpactBadge({ level }: { level: ImpactLevel }) {
  const cfg = IMPACT_MAP[level];
  return <Badge tone={cfg.tone}>{cfg.label}</Badge>;
}

const VERIFICATION_MAP: Record<
  VerificationStatus,
  { label: string; tone: 'success' | 'warning' | 'error' | 'neutral' }
> = {
  confirmed: { label: 'Verified Quote', tone: 'success' },
  unclear: { label: 'Unclear', tone: 'warning' },
  missing: { label: 'Missing', tone: 'error' },
  unverified: { label: 'Unverified', tone: 'error' },
  needs_review: { label: 'Needs Review', tone: 'warning' },
};

export function VerificationBadge({ status }: { status: VerificationStatus }) {
  const cfg = VERIFICATION_MAP[status];
  return (
    <Badge tone={cfg.tone} dot>
      {cfg.label}
    </Badge>
  );
}
