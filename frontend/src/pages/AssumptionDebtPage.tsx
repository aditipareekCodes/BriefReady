import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  HelpCircle,
  Info,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ImpactBadge } from '../components/ui/StatusBadge';
import { HelpTip } from '../components/ui/HelpTip';
import { useBriefStore } from '../hooks/briefContext';
import { useI18n, type TranslationKey } from '../i18n';

const URGENCY_LABEL_KEYS: Record<string, TranslationKey> = {
  immediate: 'assumptionDebt.urgencyImmediate',
  before_build: 'assumptionDebt.urgencyBeforeBuild',
  later: 'assumptionDebt.urgencyLater',
};

/** Render a translated sentence with a React node substituted for one `{token}` placeholder. */
function withNode(template: string, token: string, node: ReactNode): ReactNode {
  const [before, after = ''] = template.split(`{${token}}`);
  return (
    <>
      {before}
      {node}
      {after}
    </>
  );
}

export function AssumptionDebtPage() {
  const navigate = useNavigate();
  const { t } = useI18n();
  const { activeBrief, getScores, resolveDecision, reopenDecision, deferDecision } =
    useBriefStore();
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({});

  if (!activeBrief) return null;
  const scores = getScores(activeBrief);

  const openDecisions = activeBrief.decisions.filter((d) => d.status === 'open');
  const resolvedDecisions = activeBrief.decisions.filter((d) => d.status !== 'open');

  const debtBand =
    scores.openDecisionsCount === 0
      ? { label: t('assumptionDebt.bandAllConfirmed'), tone: 'success' as const }
      : scores.highImpactOpenCount > 0
      ? { label: t('assumptionDebt.bandHighImpact'), tone: 'error' as const }
      : { label: t('assumptionDebt.bandFew'), tone: 'warning' as const };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-[26px] font-semibold text-[#0C0A08]">{t('assumptionDebt.title')}</h1>
            <HelpTip
              term={t('assumptionDebt.title')}
              explanation={t('assumptionDebt.helpExplanation')}
            />
          </div>
          <p className="text-[14px] text-[#6D6C6B] mt-1">
            {withNode(
              t('assumptionDebt.subtitle'),
              'project',
              <strong className="text-[#0C0A08]">{activeBrief.name}</strong>
            )}
          </p>
        </div>
        <Button
          variant="secondary"
          leftIcon={<HelpCircle className="h-4 w-4 text-[#0C0A08]" />}
          onClick={() => navigate('/app/questions')}
        >
          {t('assumptionDebt.prepareQuestions')}
        </Button>
      </div>

      {/* Summary & Action Guidance */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card dark padding="lg" className="lg:col-span-5 flex flex-col justify-between space-y-5">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 border border-white/15 text-[#E4F222] text-[11.5px] font-semibold uppercase tracking-wide">
                <ShieldAlert className="h-3.5 w-3.5" />
                {t('assumptionDebt.awaitingConfirmation')}
              </span>
              <Badge tone={debtBand.tone}>{debtBand.label}</Badge>
            </div>

            <div className="flex items-baseline gap-2 mt-2">
              <span className="text-[48px] font-semibold text-white tabular-nums leading-none">
                {openDecisions.length}
              </span>
              <span className="text-[15px] text-[#A8A4A0]">
                {openDecisions.length === 1
                  ? t('assumptionDebt.decisionToConfirm')
                  : t('assumptionDebt.decisionsToConfirm')}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2.5 mt-5">
              <div className="rounded-lg bg-white/7 border border-white/12 p-3">
                <div className="text-[11px] text-[#A8A4A0]">{t('assumptionDebt.highImpact')}</div>
                <div className="text-[18px] font-semibold text-white tabular-nums mt-0.5">
                  {scores.highImpactOpenCount}
                </div>
              </div>
              <div className="rounded-lg bg-white/7 border border-white/12 p-3">
                <div className="text-[11px] text-[#A8A4A0]">{t('assumptionDebt.unclearOrMissing')}</div>
                <div className="text-[18px] font-semibold text-[#F4C46D] tabular-nums mt-0.5">
                  {scores.unclearCount + scores.missingCount}
                </div>
              </div>
              <div className="rounded-lg bg-white/7 border border-white/12 p-3">
                <div className="text-[11px] text-[#A8A4A0]">{t('assumptionDebt.openConcerns')}</div>
                <div className="text-[18px] font-semibold text-[#F28B82] tabular-nums mt-0.5">
                  {scores.unresolvedRisksCount}
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-lg bg-white/7 border border-white/12 p-3 text-[12px] text-[#A8A4A0] flex items-start gap-2">
            <Info className="h-4 w-4 text-[#E4F222] shrink-0 mt-0.5" />
            <span>
              {t('assumptionDebt.earlyResolutionNote')}
            </span>
          </div>
        </Card>

        {/* Freelancer-friendly Breakdown & Next Steps */}
        <Card padding="lg" className="lg:col-span-7 flex flex-col justify-between space-y-4">
          <div className="space-y-2">
            <h2 className="text-[16.5px] font-semibold text-[#0C0A08]">
              {t('assumptionDebt.stillNeedsTitle')}
            </h2>
            <p className="text-[13px] text-[#6D6C6B]">
              {t('assumptionDebt.stillNeedsDescription')}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[13px]">
            <div className="rounded-lg border border-[#E5E2DF] bg-white p-3.5 space-y-1">
              <div className="text-[12px] text-[#6D6C6B]">{t('assumptionDebt.awaitingConfirmation')}</div>
              <div className="text-[20px] font-semibold text-[#0C0A08] tabular-nums">
                {openDecisions.length}
              </div>
              <p className="text-[11.5px] text-[#6D6C6B]">
                {t('assumptionDebt.awaitingExample')}
              </p>
            </div>

            <div className="rounded-lg border border-[#E5E2DF] bg-white p-3.5 space-y-1">
              <div className="text-[12px] text-[#6D6C6B]">{t('assumptionDebt.unclearOrMissing')}</div>
              <div className="text-[20px] font-semibold text-[#E6A23C] tabular-nums">
                {scores.unclearCount + scores.missingCount}
              </div>
              <p className="text-[11.5px] text-[#6D6C6B]">
                {t('assumptionDebt.unclearExample')}
              </p>
            </div>

            <div className="rounded-lg border border-[#E5E2DF] bg-white p-3.5 space-y-1">
              <div className="text-[12px] text-[#6D6C6B]">{t('assumptionDebt.openConcerns')}</div>
              <div className="text-[20px] font-semibold text-[#D9534F] tabular-nums">
                {scores.unresolvedRisksCount}
              </div>
              <p className="text-[11.5px] text-[#6D6C6B]">
                {t('assumptionDebt.concernsExample')}
              </p>
            </div>
          </div>

          <div className="rounded-lg bg-[#F4F2F0] border border-[#E5E2DF] px-3.5 py-2.5 text-[12.5px] text-[#4B4947]">
            <strong className="text-[#0C0A08]">{t('assumptionDebt.nextStep')} </strong>
            {withNode(
              t('assumptionDebt.nextStepBody', { client: activeBrief.clientName }),
              'link',
              <button
                type="button"
                onClick={() => navigate('/app/questions')}
                className="font-semibold text-[#0C0A08] hover:underline cursor-pointer"
              >
                {t('assumptionDebt.questionsForClient')}
              </button>
            )}
          </div>
        </Card>
      </div>

      {/* Interactive Decisions Queue */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[17px] font-semibold text-[#0C0A08] flex items-center gap-2">
            <Clock className="h-4 w-4 text-[#E6A23C]" />
            {t('assumptionDebt.queueTitle', { count: openDecisions.length })}
          </h2>
          <span className="text-[12.5px] text-[#6D6C6B]">
            {t('assumptionDebt.queueHint')}
          </span>
        </div>

        {openDecisions.length === 0 ? (
          <Card padding="lg" className="!bg-[#EAF7F0]/90 !border-[#BCE6CE] text-center">
            <CheckCircle2 className="h-7 w-7 text-[#18A957] mx-auto mb-2" />
            <div className="text-[15px] font-semibold text-[#117A40]">
              {t('assumptionDebt.zeroOpenTitle')}
            </div>
            <p className="text-[13px] text-[#117A40]/90 mt-1">
              {t('assumptionDebt.zeroOpenDescription', { project: activeBrief.name })}
            </p>
          </Card>
        ) : (
          <div className="space-y-3">
            {openDecisions.map((decision) => (
              <Card key={decision.id} padding="md" className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <ImpactBadge level={decision.impactLevel} />
                      <Badge tone="neutral">
                        {URGENCY_LABEL_KEYS[decision.urgency]
                          ? t(URGENCY_LABEL_KEYS[decision.urgency])
                          : decision.urgency.replace('_', ' ')}
                      </Badge>
                      <span className="text-[12px] text-[#6D6C6B]">
                        {decision.affectedComponent}
                      </span>
                    </div>
                    <h3 className="text-[15.5px] font-semibold text-[#0C0A08]">{decision.title}</h3>
                    <p className="text-[13px] text-[#4B4947]">{decision.description}</p>
                  </div>
                </div>

                <div className="rounded-lg bg-[#F4F2F0] border border-[#E5E2DF] px-3 py-2 text-[12.5px] text-[#4B4947]">
                  <strong className="text-[#0C0A08]">{t('assumptionDebt.recommendedAction')} </strong>
                  {decision.recommendedAction}
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={answerDrafts[decision.id] ?? ''}
                    onChange={(e) =>
                      setAnswerDrafts((prev) => ({ ...prev, [decision.id]: e.target.value }))
                    }
                    placeholder={t('assumptionDebt.answerPlaceholder')}
                    className="flex-1 h-9 px-3 rounded-lg bg-white border border-[#D2CECB] text-[13px] text-[#0C0A08] focus:outline-none focus:bg-white focus:border-[#1A1919]"
                  />
                  <div className="flex items-center gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void deferDecision(activeBrief.id, decision.id)}
                    >
                      {t('assumptionDebt.defer')}
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        void resolveDecision(
                          activeBrief.id,
                          decision.id,
                          answerDrafts[decision.id]?.trim() || undefined
                        );
                      }}
                    >
                      {t('assumptionDebt.resolveDecision')}
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Resolved / Deferred History */}
      {resolvedDecisions.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-[16px] font-semibold text-[#0C0A08]">
            {t('assumptionDebt.historyTitle', { count: resolvedDecisions.length })}
          </h2>
          <div className="space-y-2.5">
            {resolvedDecisions.map((decision) => (
              <Card key={decision.id} padding="md">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <Badge tone={decision.status === 'answered' ? 'success' : 'neutral'}>
                        {decision.status === 'answered'
                          ? t('assumptionDebt.statusResolved')
                          : t('assumptionDebt.statusDeferred')}
                      </Badge>
                      <span className="text-[12px] text-[#6D6C6B]">
                        {decision.affectedComponent}
                      </span>
                    </div>
                    <h3 className="text-[14.5px] font-semibold text-[#0C0A08]">{decision.title}</h3>
                    {decision.resolvedAnswer && (
                      <p className="text-[13px] text-[#117A40] mt-1">
                        {t('assumptionDebt.decisionLabel', { answer: decision.resolvedAnswer })}
                      </p>
                    )}
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                    onClick={() => void reopenDecision(activeBrief.id, decision.id)}
                  >
                    {t('assumptionDebt.reopen')}
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
