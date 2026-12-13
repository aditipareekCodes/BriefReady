import { useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, Info } from 'lucide-react';
import { Card } from '../ui/Card';
import { ScoreBar } from '../ui/ScoreBar';
import { useI18n, type TranslationKey } from '../../i18n';
import type { GitHubCoverageMetric, GitHubTraceabilityDashboard } from '../../types/github';
import { DEV_STATUS_META } from './githubMeta';

function CoverageCard({ label, definition, metric }: { label: string; definition: string; metric: GitHubCoverageMetric }) {
  const { t } = useI18n();
  return (
    <Card padding="md" className="space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <span className="text-[13px] font-semibold text-[#0C0A08] leading-snug">{label}</span>
        <span className="text-[24px] font-semibold tabular-nums leading-none text-[#0C0A08]">{metric.percent}%</span>
      </div>
      <ScoreBar value={metric.numerator} max={Math.max(1, metric.denominator)} tone="dark" height="md" />
      <p className="text-[12px] font-medium text-[#4B4947] tabular-nums">
        {t('github.ratio', { num: metric.numerator, den: metric.denominator })}
      </p>
      <p className="text-[12px] text-[#6D6C6B] leading-relaxed">{definition}</p>
    </Card>
  );
}

export function GitHubCoverageMetrics({ dashboard }: { dashboard: GitHubTraceabilityDashboard }) {
  const { t } = useI18n();
  const [showRules, setShowRules] = useState(false);
  const counts: Array<{ label: TranslationKey; value: number; accent?: string }> = [
    { label: 'github.totalApproved', value: dashboard.totalApproved },
    { label: 'github.mapped', value: dashboard.mapped ?? dashboard.totalApproved - dashboard.unmapped },
    { label: 'github.devNotStarted', value: dashboard.notStarted },
    { label: 'github.devInProgress', value: dashboard.inProgress },
    { label: 'github.devInReview', value: dashboard.inReview },
    { label: 'github.devMerged', value: dashboard.merged },
    { label: 'github.unmapped', value: dashboard.unmapped, accent: dashboard.unmapped ? 'text-[#9E6814]' : '' },
    {
      label: 'github.awaitingAcceptance',
      value: dashboard.awaitingAcceptance,
      accent: dashboard.awaitingAcceptance ? 'text-[#9E6814]' : '',
    },
    { label: 'github.accepted', value: dashboard.accepted, accent: dashboard.accepted ? 'text-[#117A40]' : '' },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <CoverageCard
          label={t('github.devCoverage')}
          definition={t('github.devCoverageDef')}
          metric={dashboard.developmentCoverage}
        />
        <CoverageCard
          label={t('github.implCoverage')}
          definition={t('github.implCoverageDef')}
          metric={dashboard.implementationCoverage}
        />
        <CoverageCard
          label={t('github.accCoverage')}
          definition={t('github.accCoverageDef')}
          metric={dashboard.acceptanceCoverage}
        />
      </div>

      <Card padding="none" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-9 divide-x divide-y lg:divide-y-0 divide-[#EEECE8]">
        {counts.map((c) => (
          <div key={c.label} className="px-4 py-3">
            <p className="text-[11.5px] text-[#6D6C6B] leading-snug">{t(c.label)}</p>
            <p className={`text-[20px] font-semibold tabular-nums mt-0.5 ${c.accent || 'text-[#0C0A08]'}`}>{c.value}</p>
          </div>
        ))}
      </Card>

      <Card padding="sm" className="space-y-2 bg-[#FAF9F7]">
        <div className="flex items-start gap-2 text-[12.5px] text-[#4B4947]">
          <CheckCircle2 className="h-4 w-4 text-[#0C0A08] shrink-0 mt-0.5" />
          <span>{t('github.disclaimer')}</span>
        </div>
        <button
          type="button"
          onClick={() => setShowRules((v) => !v)}
          className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[#0C0A08] hover:underline cursor-pointer"
          aria-expanded={showRules}
        >
          <Info className="h-3.5 w-3.5" />
          {t('github.statusRulesTitle')}
          {showRules ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
        {showRules && (
          <ul className="space-y-1 pl-5 text-[12.5px] text-[#4B4947] list-disc">
            {(['merged', 'in_review', 'in_progress', 'not_started'] as const).map((s) => (
              <li key={s}>
                <strong className="text-[#0C0A08]">{t(DEV_STATUS_META[s].label)}:</strong> {t(DEV_STATUS_META[s].rule)}
              </li>
            ))}
            <li>{t('github.devRulePrecedence')}</li>
          </ul>
        )}
      </Card>
    </div>
  );
}
