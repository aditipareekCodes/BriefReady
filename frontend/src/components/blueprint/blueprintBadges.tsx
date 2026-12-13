import { CheckCheck, Sparkles, UserCheck, UserPlus } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { useI18n, type TranslationKey } from '../../i18n';
import type { BlueprintOrigin, ExpectationStatus } from '../../types/brief';

export const ORIGIN_META: Record<
  BlueprintOrigin,
  {
    labelKey: TranslationKey;
    clientLabelKey: TranslationKey;
    tone: 'success' | 'neutral' | 'warning' | 'lime';
  }
> = {
  client_stated: {
    labelKey: 'blueprint.originClientStated',
    clientLabelKey: 'blueprint.originClientStatedClient',
    tone: 'success',
  },
  freelancer_edited: {
    labelKey: 'blueprint.originFreelancerEdited',
    clientLabelKey: 'blueprint.originFreelancerEditedClient',
    tone: 'neutral',
  },
  ai_suggested: {
    labelKey: 'blueprint.originAiSuggested',
    clientLabelKey: 'blueprint.originAiSuggestedClient',
    tone: 'warning',
  },
  client_requested: {
    labelKey: 'blueprint.originClientRequested',
    clientLabelKey: 'blueprint.originClientRequestedClient',
    tone: 'lime',
  },
};

export const EXPECTATION_STATUS_META: Record<
  ExpectationStatus,
  { labelKey: TranslationKey; tone: 'success' | 'warning' | 'error' | 'neutral' | 'lime' | 'dark' }
> = {
  confirmed: { labelKey: 'blueprint.statusAgreed', tone: 'success' },
  suggested: { labelKey: 'blueprint.statusSuggested', tone: 'warning' },
  modified: { labelKey: 'blueprint.statusChanged', tone: 'lime' },
  rejected: { labelKey: 'common.statusRejected', tone: 'error' },
  unresolved: { labelKey: 'blueprint.statusNeedsReview', tone: 'neutral' },
  requested_addition: { labelKey: 'blueprint.statusRequestedAddition', tone: 'dark' },
};

export function OriginBadge({
  origin,
  viewerRole = 'freelancer',
}: {
  origin: BlueprintOrigin;
  viewerRole?: 'freelancer' | 'client';
}) {
  const { t } = useI18n();
  const meta = ORIGIN_META[origin];
  return (
    <Badge tone={meta.tone}>
      <span className="inline-flex items-center gap-1">
        {origin === 'ai_suggested' && <Sparkles className="h-3 w-3" />}
        {origin === 'client_requested' && <UserPlus className="h-3 w-3" />}
        {t(viewerRole === 'client' ? meta.clientLabelKey : meta.labelKey)}
      </span>
    </Badge>
  );
}

export function ExpectationStatusBadge({ status }: { status: ExpectationStatus }) {
  const { t } = useI18n();
  const meta = EXPECTATION_STATUS_META[status];
  return (
    <Badge tone={meta.tone} dot>
      {t(meta.labelKey)}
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
  const { t } = useI18n();
  if (clientConfirmed && freelancerApproved) {
    return (
      <Badge tone="success">
        <span className="inline-flex items-center gap-1">
          <CheckCheck className="h-3 w-3" />
          {t('blueprint.statusAgreed')}
        </span>
      </Badge>
    );
  }
  if (clientConfirmed && !freelancerApproved) {
    return (
      <Badge tone="warning">
        <span className="inline-flex items-center gap-1">
          <UserCheck className="h-3 w-3" />
          {t('blueprint.agreementClientConfirmed')}
        </span>
      </Badge>
    );
  }
  if (!clientConfirmed && freelancerApproved) {
    return (
      <Badge tone="neutral">{t('blueprint.agreementStudioProposed')}</Badge>
    );
  }
  return <Badge tone="neutral">{t('blueprint.agreementPendingBoth')}</Badge>;
}
