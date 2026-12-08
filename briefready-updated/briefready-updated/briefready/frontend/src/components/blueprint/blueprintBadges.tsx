import { CheckCheck, Sparkles, UserCheck, UserPlus } from 'lucide-react';
import { Badge } from '../ui/Badge';
import type { BlueprintOrigin, ExpectationStatus } from '../../types/brief';

export const ORIGIN_META: Record<
  BlueprintOrigin,
  { label: string; clientLabel: string; tone: 'success' | 'neutral' | 'warning' | 'lime' }
> = {
  client_stated: {
    label: 'Client Request',
    clientLabel: 'From Your Request',
    tone: 'success',
  },
  freelancer_edited: {
    label: 'Freelancer Input',
    clientLabel: 'Studio Proposal',
    tone: 'neutral',
  },
  ai_suggested: {
    label: 'Suggested Improvement',
    clientLabel: 'Suggested Addition (Needs Confirmation)',
    tone: 'warning',
  },
  client_requested: {
    label: 'Client Requested',
    clientLabel: 'Requested by You',
    tone: 'lime',
  },
};

export const EXPECTATION_STATUS_META: Record<
  ExpectationStatus,
  { label: string; tone: 'success' | 'warning' | 'error' | 'neutral' | 'lime' | 'dark' }
> = {
  confirmed: { label: 'Agreed', tone: 'success' },
  suggested: { label: 'Suggested Improvement', tone: 'warning' },
  modified: { label: 'Changed', tone: 'lime' },
  rejected: { label: 'Rejected', tone: 'error' },
  unresolved: { label: 'Needs Review', tone: 'neutral' },
  requested_addition: { label: 'Requested Addition', tone: 'dark' },
};

export function OriginBadge({
  origin,
  viewerRole = 'freelancer',
}: {
  origin: BlueprintOrigin;
  viewerRole?: 'freelancer' | 'client';
}) {
  const meta = ORIGIN_META[origin];
  return (
    <Badge tone={meta.tone}>
      <span className="inline-flex items-center gap-1">
        {origin === 'ai_suggested' && <Sparkles className="h-3 w-3" />}
        {origin === 'client_requested' && <UserPlus className="h-3 w-3" />}
        {viewerRole === 'client' ? meta.clientLabel : meta.label}
      </span>
    </Badge>
  );
}

export function ExpectationStatusBadge({ status }: { status: ExpectationStatus }) {
  const meta = EXPECTATION_STATUS_META[status];
  return (
    <Badge tone={meta.tone} dot>
      {meta.label}
    </Badge>
  );
}

export function MutualAgreementBadge({
  clientConfirmed,
  freelancerApproved,
}: {
  clientConfirmed: boolean;
  freelancerApproved: boolean;
}) {
  if (clientConfirmed && freelancerApproved) {
    return (
      <Badge tone="success">
        <span className="inline-flex items-center gap-1">
          <CheckCheck className="h-3 w-3" />
          Agreed
        </span>
      </Badge>
    );
  }
  if (clientConfirmed && !freelancerApproved) {
    return (
      <Badge tone="warning">
        <span className="inline-flex items-center gap-1">
          <UserCheck className="h-3 w-3" />
          Client Confirmed · Awaiting Studio
        </span>
      </Badge>
    );
  }
  if (!clientConfirmed && freelancerApproved) {
    return (
      <Badge tone="neutral">Studio Proposed · Awaiting Client</Badge>
    );
  }
  return <Badge tone="neutral">Pending Both Parties</Badge>;
}
