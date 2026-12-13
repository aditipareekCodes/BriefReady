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
            <h1 className="text-[26px] font-semibold text-[#171b3c]">{t('assumptionDebt.title')}</h1>
            <HelpTip
              term={t('assumptionDebt.title')}
              explanation={t('assumptionDebt.helpExplanation')}
            />
          </div>
          <p className="text-[14px] text-[#66708f] mt-1">
            {withNode(
              t('assumptionDebt.subtitle'),
              'project',
              <strong className="text-[#171b3c]">{activeBrief.name}</strong>
            )}
          </p>
        </div>
        <Button
          variant="secondary"
          leftIcon={<HelpCircle className="h-4 w-4 text-[#171b3c]" />}
          onClick={() => navigate('/app/questions')}
        >
          {t('assumptionDebt.prepareQuestions')}
        </Button>
      </div>

      {/* Summary & Action Guidance */}
      <Card dark padding="lg" className="space-y-5">
        <div className="space-y-3">
          <div className="flex items-center gap-3 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 border border-white/15 text-[#c8c4f5] text-[11.5px] font-semibold uppercase tracking-wide">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
              {t('assumptionDebt.awaitingConfirmation')}
            </span>
            <Badge tone={debtBand.tone}>{debtBand.label}</Badge>
          </div>

          <p className="text-[13.5px] text-[#c7cde8] leading-relaxed max-w-3xl">
            {t('assumptionDebt.stillNeedsDescription')}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="rounded-xl bg-white/6 border border-white/12 p-4 space-y-1.5">
            <div className="text-[12.5px] font-medium text-[#c7cde8]">
              {t('assumptionDebt.awaitingConfirmation')}
            </div>
            <div className="text-[24px] font-semibold text-white tabular-nums leading-tight">
              {openDecisions.length}
            </div>
            <p className="text-[12px] text-[#98a2c7]">
              {t('assumptionDebt.awaitingExample')}
            </p>
          </div>

          <div className="rounded-xl bg-white/6 border border-white/12 p-4 space-y-1.5">
            <div className="text-[12.5px] font-medium text-[#c7cde8]">
              {t('assumptionDebt.unclearOrMissing')}
            </div>
            <div className="text-[24px] font-semibold text-[#F4C46D] tabular-nums leading-tight">
              {scores.unclearCount + scores.missingCount}
            </div>
            <p className="text-[12px] text-[#98a2c7]">
              {t('assumptionDebt.unclearExample')}
            </p>
          </div>

          <div className="rounded-xl bg-white/6 border border-white/12 p-4 space-y-1.5">
            <div className="text-[12.5px] font-medium text-[#c7cde8]">
              {t('assumptionDebt.openConcerns')}
            </div>
            <div
              className={`text-[24px] font-semibold tabular-nums leading-tight ${
                scores.unresolvedRisksCount === 0 ? 'text-[#34D399]' : 'text-[#F28B82]'
              }`}
            >
              {scores.unresolvedRisksCount}
            </div>
            <p className="text-[12px] text-[#98a2c7]">
              {t('assumptionDebt.concernsExample')}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          <div className="rounded-xl bg-white/6 border border-white/12 px-4 py-3 text-[12.5px] text-[#c7cde8] flex items-start gap-2.5">
            <Info className="h-4 w-4 text-[#c8c4f5] shrink-0 mt-0.5" />
            <span>{t('assumptionDebt.earlyResolutionNote')}</span>
          </div>

          <div className="rounded-xl bg-white/6 border border-white/12 px-4 py-3 text-[12.5px] text-[#c7cde8]">
            <strong className="text-white">{t('assumptionDebt.nextStep')} </strong>
            {withNode(
              t('assumptionDebt.nextStepBody', { client: activeBrief.clientName }),
              'link',
              <button
                type="button"
                onClick={() => navigate('/app/questions')}
                className="font-semibold text-white hover:underline cursor-pointer"
              >
                {t('assumptionDebt.questionsForClient')}
              </button>
            )}
          </div>
        </div>
      </Card>

      {/* Interactive Decisions Queue */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[17px] font-semibold text-[#171b3c] flex items-center gap-2">
            <Clock className="h-4 w-4 text-[#E6A23C]" />
            {t('assumptionDebt.queueTitle', { count: openDecisions.length })}
          </h2>
          <span className="text-[12.5px] text-[#66708f]">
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
                      <span className="text-[12px] text-[#66708f]">
                        {decision.affectedComponent}
                      </span>
                    </div>
                    <h3 className="text-[15.5px] font-semibold text-[#171b3c]">{decision.title}</h3>
                    <p className="text-[13px] text-[#303653]">{decision.description}</p>
                  </div>
                </div>

                <div className="rounded-lg bg-[#eef1ff]/75 border border-[#e6e9f7] px-3 py-2 text-[12.5px] text-[#303653]">
                  <strong className="text-[#171b3c]">{t('assumptionDebt.recommendedAction')} </strong>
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
                    className="flex-1 h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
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
          <h2 className="text-[16px] font-semibold text-[#171b3c]">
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
                      <span className="text-[12px] text-[#66708f]">
                        {decision.affectedComponent}
                      </span>
                    </div>
                    <h3 className="text-[14.5px] font-semibold text-[#171b3c]">{decision.title}</h3>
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
