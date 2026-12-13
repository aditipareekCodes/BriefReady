import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  GitCompareArrows,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { useBriefStore } from '../hooks/briefContext';
import { useI18n, type TranslationKey } from '../i18n';
import type { ProjectBrief, ScopeScenario } from '../types/brief';

const SCENARIO_STATUS_KEYS: Record<ScopeScenario['status'], TranslationKey> = {
  proposed: 'timeMachine.statusProposed',
  accepted: 'timeMachine.statusAccepted',
  rejected: 'timeMachine.statusRejected',
};

export function ScopeTimeMachinePage() {
  const { activeBrief } = useBriefStore();
  if (!activeBrief) return null;
  return <ScopeTimeMachineInner key={activeBrief.id} activeBrief={activeBrief} />;
}

function ScopeTimeMachineInner({ activeBrief }: { activeBrief: ProjectBrief }) {
  const navigate = useNavigate();
  const { t, tx, formatDate } = useI18n();
  const { compareScopeScenario, updateScenarioStatus } = useBriefStore();

  const defaultBaseline = useMemo(() => {
    const confirmed = activeBrief.requirements
      .filter((r) => r.category === 'confirmed')
      .map((r) => r.title);
    return confirmed.length > 0
      ? confirmed.join('. ') + '.'
      : activeBrief.finalBrief.projectOverview;
  }, [activeBrief]);

  const [title, setTitle] = useState('');
  const [originalSummary, setOriginalSummary] = useState(defaultBaseline);
  const [proposedChange, setProposedChange] = useState('');
  const [isComparing, setIsComparing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedScenarioId, setSelectedScenarioId] = useState<string | null>(
    activeBrief.scenarios[0]?.id ?? null
  );

  const selectedScenario: ScopeScenario | null =
    activeBrief.scenarios.find((s) => s.id === selectedScenarioId) ??
    activeBrief.scenarios[0] ??
    null;

  const handleCompare = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!title.trim() || !originalSummary.trim() || !proposedChange.trim()) {
      setErrorMsg(t('timeMachine.errMissingFields'));
      return;
    }
    setIsComparing(true);
    try {
      const created = await compareScopeScenario(activeBrief.id, {
        title,
        originalSummary,
        proposedChange,
      });
      setSelectedScenarioId(created.id);
      setTitle('');
      setProposedChange('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('timeMachine.errCompareFailed'));
    } finally {
      setIsComparing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[26px] font-semibold text-[#0C0A08]">{t('timeMachine.title')}</h1>
        <p className="text-[14px] text-[#6D6C6B] mt-1">
          {t('timeMachine.subtitle', { name: activeBrief.name })}
        </p>
      </div>

      {/* Compare Two Versions Form */}
      <Card padding="lg">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <h2 className="text-[16.5px] font-semibold text-[#0C0A08] flex items-center gap-2">
            <GitCompareArrows className="h-4 w-4 text-[#0C0A08]" />
            {t('timeMachine.compareTitle')}
          </h2>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            onClick={() => setOriginalSummary(defaultBaseline)}
          >
            {t('timeMachine.resetBaseline')}
          </Button>
        </div>

        {errorMsg && (
          <div className="mb-4 rounded-lg bg-[#FBEEED] border border-[#F2C6C4] p-3 text-[13px] text-[#A83834] flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleCompare} className="space-y-4">
          <div>
            <label
              htmlFor="scenario-title"
              className="block text-[12.5px] font-semibold text-[#0C0A08] mb-1.5"
            >
              {t('timeMachine.versionLabel')}
            </label>
            <input
              id="scenario-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('timeMachine.versionLabelPlaceholder')}
              className="w-full h-10 px-3 rounded-lg bg-white border border-[#D2CECB] text-[13.5px] text-[#0C0A08] focus:outline-none focus:bg-white focus:border-[#1A1919]"
              required
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="baseline-summary"
                className="block text-[12.5px] font-semibold text-[#0C0A08] mb-1.5"
              >
                {t('timeMachine.versionA')}
              </label>
              <textarea
                id="baseline-summary"
                rows={4}
                value={originalSummary}
                onChange={(e) => setOriginalSummary(e.target.value)}
                className="w-full p-3 rounded-lg bg-white border border-[#D2CECB] text-[13px] text-[#0C0A08] leading-relaxed focus:outline-none focus:bg-white focus:border-[#1A1919]"
                required
              />
            </div>

            <div>
              <label
                htmlFor="proposed-summary"
                className="block text-[12.5px] font-semibold text-[#0C0A08] mb-1.5"
              >
                {t('timeMachine.versionB')}
              </label>
              <textarea
                id="proposed-summary"
                rows={4}
                value={proposedChange}
                onChange={(e) => setProposedChange(e.target.value)}
                placeholder={t('timeMachine.proposedPlaceholder')}
                className="w-full p-3 rounded-lg bg-white border border-[#D2CECB] text-[13px] text-[#0C0A08] leading-relaxed focus:outline-none focus:bg-white focus:border-[#1A1919]"
                required
              />
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              type="submit"
              variant="lime"
              disabled={isComparing}
              leftIcon={
                isComparing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <GitCompareArrows className="h-4 w-4" />
                )
              }
              rightIcon={!isComparing ? <ArrowRight className="h-4 w-4" /> : undefined}
            >
              {isComparing ? t('timeMachine.comparing') : t('timeMachine.compare')}
            </Button>
          </div>
        </form>
      </Card>

      {/* Scenarios List & Diff Inspector */}
      {activeBrief.scenarios.length === 0 ? (
        <EmptyState
          icon={<GitCompareArrows className="h-5 w-5" />}
          title={t('timeMachine.emptyTitle')}
          description={t('timeMachine.emptyDescription')}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Scenario Selector */}
          <div className="lg:col-span-4 space-y-2.5">
            <h2 className="text-[15px] font-semibold text-[#0C0A08]">
              {t('timeMachine.recordedComparisons', { count: activeBrief.scenarios.length })}
            </h2>
            {activeBrief.scenarios.map((sc) => {
              const active = selectedScenario?.id === sc.id;
              return (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => setSelectedScenarioId(sc.id)}
                  className={`br-glass-btn w-full text-left p-4 rounded-xl border cursor-pointer ${
                    active
                      ? 'bg-[#1A1919] text-white border-white/25'
                      : 'bg-white text-[#0C0A08] border-[#E5E2DF] hover:bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <Badge
                      tone={
                        sc.status === 'accepted'
                          ? 'success'
                          : sc.status === 'rejected'
                          ? 'error'
                          : 'warning'
                      }
                    >
                      {tx(SCENARIO_STATUS_KEYS[sc.status] ?? '', sc.status).toUpperCase()}
                    </Badge>
                    <span
                      className={`text-[12px] font-semibold tabular-nums ${
                        sc.estimatedDebtDelta <= 0 ? 'text-[#5ce096]' : 'text-[#F4C46D]'
                      }`}
                    >
                      {t('timeMachine.debtPoints', {
                        value: sc.estimatedDebtDelta > 0 ? `+${sc.estimatedDebtDelta}` : sc.estimatedDebtDelta,
                      })}
                    </span>
                  </div>
                  <div className="text-[14px] font-semibold leading-snug">{sc.title}</div>
                  <div
                    className={`text-[11.5px] mt-1 ${
                      active ? 'text-[#A8A4A0]' : 'text-[#6D6C6B]'
                    }`}
                  >
                    {formatDate(sc.createdAt)}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Diff Detail */}
          {selectedScenario && (
            <Card padding="lg" className="lg:col-span-8 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-[#E5E2DF]">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <Badge
                      tone={
                        selectedScenario.status === 'accepted'
                          ? 'success'
                          : selectedScenario.status === 'rejected'
                          ? 'error'
                          : 'warning'
                      }
                    >
                      {tx(SCENARIO_STATUS_KEYS[selectedScenario.status] ?? '', selectedScenario.status)}
                    </Badge>
                    <span className="text-[12px] text-[#6D6C6B]">
                      {t('timeMachine.complexityChange')}{' '}
                      <strong className="text-[#0C0A08] tabular-nums">
                        {selectedScenario.estimatedDebtDelta > 0
                          ? t('timeMachine.moreOpenItems', { value: `+${selectedScenario.estimatedDebtDelta}` })
                          : selectedScenario.estimatedDebtDelta < 0
                          ? t('timeMachine.fewerOpenItems', { value: selectedScenario.estimatedDebtDelta })
                          : t('timeMachine.noChange')}
                      </strong>
                    </span>
                  </div>
                  <h3 className="text-[19px] font-semibold text-[#0C0A08]">
                    {selectedScenario.title}
                  </h3>
                  <p className="text-[13.5px] text-[#4B4947] mt-1">
                    {selectedScenario.consequenceSummary}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={<Calendar className="h-3.5 w-3.5 text-[#0C0A08]" />}
                    onClick={() =>
                      navigate(`/app/meetings?scenarioId=${encodeURIComponent(selectedScenario.id)}`)
                    }
                  >
                    {t('timeMachine.discussInMeet')}
                  </Button>
                  <Button
                    variant={selectedScenario.status === 'accepted' ? 'primary' : 'secondary'}
                    size="sm"
                    onClick={() =>
                      void updateScenarioStatus(activeBrief.id, selectedScenario.id, 'accepted')
                    }
                  >
                    {t('timeMachine.accept')}
                  </Button>
                  <Button
                    variant={selectedScenario.status === 'rejected' ? 'danger' : 'secondary'}
                    size="sm"
                    onClick={() =>
                      void updateScenarioStatus(activeBrief.id, selectedScenario.id, 'rejected')
                    }
                  >
                    {t('common.reject')}
                  </Button>
                </div>
              </div>

              {/* Side-by-side summaries */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-lg bg-[#F4F2F0] border border-[#D2CECB] p-3.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6D6C6B] mb-1">
                    {t('timeMachine.baselineA')}
                  </div>
                  <p className="text-[13px] text-[#0C0A08] leading-relaxed">
                    {selectedScenario.originalSummary}
                  </p>
                </div>
                <div className="rounded-lg bg-[#EEECE8] border border-[#D2CECB] p-3.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#0C0A08] mb-1">
                    {t('timeMachine.proposedB')}
                  </div>
                  <p className="text-[13px] text-[#0C0A08] leading-relaxed">
                    {selectedScenario.proposedChange}
                  </p>
                </div>
              </div>

              {/* Added / Removed / Changed */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="rounded-lg bg-[#EAF7F0] border border-[#BCE6CE] p-3.5">
                  <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#117A40] mb-2">
                    <Plus className="h-3.5 w-3.5" />
                    {t('timeMachine.added', { count: selectedScenario.addedRequirements.length })}
                  </div>
                  {selectedScenario.addedRequirements.length === 0 ? (
                    <p className="text-[12px] text-[#6D6C6B]">{t('common.none')}</p>
                  ) : (
                    <ul className="space-y-1.5 text-[12.5px] text-[#0C0A08] list-disc pl-4">
                      {selectedScenario.addedRequirements.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-lg bg-[#FBEEED] border border-[#F2C6C4] p-3.5">
                  <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#A83834] mb-2">
                    <Minus className="h-3.5 w-3.5" />
                    {t('timeMachine.removed', { count: selectedScenario.removedRequirements.length })}
                  </div>
                  {selectedScenario.removedRequirements.length === 0 ? (
                    <p className="text-[12px] text-[#6D6C6B]">{t('common.none')}</p>
                  ) : (
                    <ul className="space-y-1.5 text-[12.5px] text-[#0C0A08] list-disc pl-4">
                      {selectedScenario.removedRequirements.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-lg bg-[#FDF5E8] border border-[#F4D9AC] p-3.5">
                  <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#9E6814] mb-2">
                    <RefreshCw className="h-3.5 w-3.5" />
                    {t('timeMachine.changed', { count: selectedScenario.modifiedRequirements.length })}
                  </div>
                  {selectedScenario.modifiedRequirements.length === 0 ? (
                    <p className="text-[12px] text-[#6D6C6B]">{t('common.none')}</p>
                  ) : (
                    <ul className="space-y-1.5 text-[12.5px] text-[#0C0A08] list-disc pl-4">
                      {selectedScenario.modifiedRequirements.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {/* Downstream Consequences */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#E5E2DF]">
                <div>
                  <div className="text-[12.5px] font-semibold text-[#0C0A08] mb-1.5">
                    {t('timeMachine.affectedComponents')}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedScenario.affectedComponents.map((c, i) => (
                      <Badge key={i} tone="neutral">
                        {c}
                      </Badge>
                    ))}
                    {selectedScenario.dependencies.map((d, i) => (
                      <Badge key={`dep-${i}`} tone="warning">
                        {t('timeMachine.dependency', { name: d })}
                      </Badge>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-[12.5px] font-semibold text-[#0C0A08] mb-1.5">
                    {t('timeMachine.newDecisions')}
                  </div>
                  <ul className="space-y-1 text-[12.5px] text-[#4B4947] list-disc pl-4">
                    {selectedScenario.newDecisionsRequired.map((d, i) => (
                      <li key={i}>{d}</li>
                    ))}
                    {selectedScenario.questionsForClient.map((q, i) => (
                      <li key={`q-${i}`} className="text-[#0C0A08]">
                        {t('timeMachine.ask', { question: q })}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
