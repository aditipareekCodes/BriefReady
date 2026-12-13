import { Badge } from './Badge';
import type { BriefStatus, ImpactLevel, VerificationStatus } from '../../types/brief';
import { useI18n, type TranslationKey } from '../../i18n';

const BRIEF_STATUS_MAP: Record<BriefStatus, { labelKey: TranslationKey; tone: 'success' | 'warning' | 'error' | 'neutral' }> = {
  ready: { labelKey: 'ui.briefStatusReady', tone: 'success' },
  in_review: { labelKey: 'ui.briefStatusInReview', tone: 'warning' },
  needs_clarification: { labelKey: 'ui.briefStatusNeedsClarification', tone: 'error' },
  draft: { labelKey: 'common.statusDraft', tone: 'neutral' },
};

export function BriefStatusBadge({ status }: { status: BriefStatus }) {
  const { t } = useI18n();
  const cfg = BRIEF_STATUS_MAP[status];
  return (
    <Badge tone={cfg.tone} dot>
      {t(cfg.labelKey)}
    </Badge>
  );
}

const IMPACT_MAP: Record<ImpactLevel, { labelKey: TranslationKey; tone: 'error' | 'warning' | 'neutral' }> = {
  high: { labelKey: 'ui.impactHigh', tone: 'error' },
  medium: { labelKey: 'common.levelMedium', tone: 'warning' },
  low: { labelKey: 'common.levelLow', tone: 'neutral' },
};

export function ImpactBadge({ level }: { level: ImpactLevel }) {
  const { t } = useI18n();
  const cfg = IMPACT_MAP[level];
  return <Badge tone={cfg.tone}>{t(cfg.labelKey)}</Badge>;
}

const VERIFICATION_MAP: Record<
  VerificationStatus,
  { labelKey: TranslationKey; tone: 'success' | 'warning' | 'error' | 'neutral' }
> = {
  confirmed: { labelKey: 'ui.verificationConfirmed', tone: 'success' },
  unclear: { labelKey: 'common.statusUnclear', tone: 'warning' },
  missing: { labelKey: 'common.statusMissing', tone: 'error' },
  unverified: { labelKey: 'ui.verificationUnverified', tone: 'error' },
  needs_review: { labelKey: 'ui.verificationNeedsReview', tone: 'warning' },
};

export function VerificationBadge({ status }: { status: VerificationStatus }) {
  const { t } = useI18n();
  const cfg = VERIFICATION_MAP[status];
  return (
    <Badge tone={cfg.tone} dot>
      {t(cfg.labelKey)}
    </Badge>
  );
}
