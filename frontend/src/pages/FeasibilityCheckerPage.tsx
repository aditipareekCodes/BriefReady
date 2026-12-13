import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRightLeft,
  CheckCircle2,
  Clock,
  IndianRupee,
  Layers,
  Lightbulb,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { HelpTip } from '../components/ui/HelpTip';
import { ImpactBadge } from '../components/ui/StatusBadge';
import { useBriefStore } from '../hooks/briefContext';
import { useI18n, type TranslationKey } from '../i18n';
import { getFeasibilityApi, runFeasibilityApi, selectTradeOffApi } from '../services/api';
import type { FeasibilityAssessment, FeasibilityConflict } from '../types/brief';

const STATUS_META = {
  feasible: { labelKey: 'feasibility.statusFeasible' as TranslationKey, tone: 'success' as const },
  caution: { labelKey: 'feasibility.statusCaution' as TranslationKey, tone: 'warning' as const },
  infeasible: { labelKey: 'feasibility.statusInfeasible' as TranslationKey, tone: 'error' as const },
  insufficient_info: {
    labelKey: 'feasibility.statusInsufficientInfo' as TranslationKey,
    tone: 'neutral' as const,
  },
};

const CATEGORY_LABEL_KEYS: Record<string, TranslationKey> = {
  BUDGET_CONFLICT: 'feasibility.categoryBudget',
  DEADLINE_CONFLICT: 'feasibility.categoryDeadline',
  REQUIREMENT_CONFLICT: 'feasibility.categoryRequirement',
  TECHNICAL_CONFLICT: 'feasibility.categoryTechnical',
  DEPENDENCY_CONFLICT: 'feasibility.categoryDependency',
  PERFORMANCE_CONFLICT: 'feasibility.categoryPerformance',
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

export function FeasibilityCheckerPage() {
  const { activeBrief, showToast } = useBriefStore();
  const { t } = useI18n();
  const [assessment, setAssessment] = useState<FeasibilityAssessment | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [selectedConflictId, setSelectedConflictId] = useState<string | null>(null);
  const [hourlyRateInput, setHourlyRateInput] = useState('1000');
  const [budgetOverride, setBudgetOverride] = useState('');
  const [deadlineOverride, setDeadlineOverride] = useState('');
  const [selectingId, setSelectingId] = useState<string | null>(null);

  const briefId = activeBrief?.id;

  const loadFeasibility = useCallback(async () => {
    if (!briefId) return;
    setLoading(true);
    try {
      const data = await getFeasibilityApi(briefId);
      setAssessment(data);
      if (data.conflicts.length > 0) {
        setSelectedConflictId((prev) =>
          prev && data.conflicts.some((c) => c.id === prev) ? prev : data.conflicts[0].id
        );
      } else {
        setSelectedConflictId(null);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('feasibility.loadError'), 'error');
    } finally {
      setLoading(false);
    }
  }, [briefId, showToast, t]);

  useEffect(() => {
    void loadFeasibility();
  }, [loadFeasibility]);

  const handleRunCheck = async (mode: 'auto' | 'demo' | 'gemini' = 'auto') => {
    if (!briefId) return;
    setRunning(true);
    try {
      const data = await runFeasibilityApi(briefId, {
        hourlyRate: hourlyRateInput ? Number(hourlyRateInput) : undefined,
        budgetOverride: budgetOverride ? Number(budgetOverride) : undefined,
        deadlineDaysOverride: deadlineOverride ? Number(deadlineOverride) : undefined,
        mode,
      });
      setAssessment(data);
      setSelectedConflictId(data.conflicts[0]?.id ?? null);
      showToast(t('feasibility.runSuccess'), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('feasibility.runError'), 'error');
    } finally {
      setRunning(false);
    }
  };

  const handleSelectTradeOff = async (conflictId: string, tradeoffId: string) => {
    if (!briefId) return;
    setSelectingId(tradeoffId);
    try {
      const updated = await selectTradeOffApi(briefId, conflictId, {
        tradeoffId,
        resolveConflict: true,
      });
      setAssessment((prev) =>
        prev
          ? {
              ...prev,
              conflicts: prev.conflicts.map((c) => (c.id === updated.id ? updated : c)),
            }
          : prev
      );
      showToast(t('feasibility.tradeOffApplied'), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('feasibility.tradeOffError'), 'error');
    } finally {
      setSelectingId(null);
    }
  };

  const activeConflict: FeasibilityConflict | null = useMemo(() => {
    if (!assessment) return null;
    return (
      assessment.conflicts.find((c) => c.id === selectedConflictId) ??
      assessment.conflicts[0] ??
      null
    );
  }, [assessment, selectedConflictId]);

  const requirementMap = useMemo(() => {
    const map = new Map<string, { code: string; title: string }>();
    (activeBrief?.requirements ?? []).forEach((r, idx) => {
      map.set(r.id, {
        code: r.requirementCode || `BR-${idx + 1}`,
        title: r.title,
      });
    });
    return map;
  }, [activeBrief?.requirements]);

  const conflictBreakdown = useMemo(() => {
    const list = assessment?.conflicts ?? [];
    const contradictions = list.filter((c) => c.category === 'REQUIREMENT_CONFLICT');
    const feasibilityRisks = list.filter((c) => c.category !== 'REQUIREMENT_CONFLICT');
    const resolvedCount = list.filter((c) => c.resolved).length;
    return {
      total: list.length,
      contradictionsCount: contradictions.length,
      feasibilityRisksCount: feasibilityRisks.length,
      resolvedCount,
      openCount: list.length - resolvedCount,
    };
  }, [assessment?.conflicts]);

  if (!activeBrief) {
    return (
      <EmptyState
        icon={<ShieldAlert className="h-6 w-6" />}
        title={t('common.noActiveProject')}
        description={t('feasibility.emptyDescription')}
      />
    );
  }

  const conflictNodes = assessment?.conflicts ?? [];

  const activeRelatedReqs = (activeConflict?.relatedRequirementIds ?? [])
    .map((id) => requirementMap.get(id))
    .filter((v): v is { code: string; title: string } => Boolean(v));

  return (
    <div className="space-y-6">
      {/* 1. Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="lime" dot>
              Contradiction &amp; Feasibility Checker
            </Badge>
            {assessment && (
              <>
                <Badge tone={conflictBreakdown.contradictionsCount > 0 ? 'error' : 'neutral'}>
                  {conflictBreakdown.contradictionsCount} Contradiction
                  {conflictBreakdown.contradictionsCount === 1 ? '' : 's'}
                </Badge>
                <Badge tone={conflictBreakdown.feasibilityRisksCount > 0 ? 'warning' : 'neutral'}>
                  {conflictBreakdown.feasibilityRisksCount} Feasibility Risk
                  {conflictBreakdown.feasibilityRisksCount === 1 ? '' : 's'}
                </Badge>
              </>
            )}
          </div>
          <div className="flex items-center gap-2">
            <h1 className="text-[26px] sm:text-[30px] font-semibold tracking-tight text-[#171b3c]">
              Contradiction &amp; Feasibility Checker
            </h1>
            <HelpTip
              term={t('feasibility.helpTerm')}
              explanation={t('feasibility.helpExplanation')}
            />
          </div>
          <p className="text-[14px] text-[#66708f] max-w-2xl">
            {withNode(
              t('feasibility.subtitle'),
              'project',
              <strong className="text-[#171b3c]">{activeBrief.name}</strong>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<RefreshCw className={`h-3.5 w-3.5 ${running ? 'animate-spin' : ''}`} />}
            disabled={running || loading}
            onClick={() => void handleRunCheck('demo')}
          >
            {t('feasibility.recalculateRules')}
          </Button>
          <Button
            variant="lime"
            size="sm"
            leftIcon={<Sparkles className="h-3.5 w-3.5" />}
            disabled={running || loading}
            onClick={() => void handleRunCheck('auto')}
          >
            {running ? t('common.analyzing') : t('feasibility.runFullCheck')}
          </Button>
        </div>
      </div>

      {loading ? (
        <Card padding="lg" className="flex items-center justify-center gap-2 py-12 text-[#66708f]">
          <Loader2 className="h-5 w-5 animate-spin text-[#7769d8]" />
          <span>{t('feasibility.evaluating')}</span>
        </Card>
      ) : assessment ? (
        <>
          {/* 2. Summary Section */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card padding="md" className="space-y-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#66708f]">
                {t('feasibility.feasibilityStatus')}
              </span>
              <div className="pt-0.5">
                <Badge tone={STATUS_META[assessment.status].tone} dot>
                  {t(STATUS_META[assessment.status].labelKey)}
                </Badge>
              </div>
              <p className="text-[12px] text-[#66708f]">{assessment.projectType}</p>
            </Card>

            <Card padding="md" className="space-y-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#66708f]">
                {t('feasibility.statedBudget')}
              </span>
              <p className="text-[20px] font-semibold text-[#171b3c] tabular-nums flex items-center gap-1">
                <IndianRupee className="h-4 w-4 text-[#5148a9]" />
                {assessment.budgetAmount !== null && assessment.budgetAmount !== undefined
                  ? `${assessment.budgetCurrency} ${assessment.budgetAmount.toLocaleString()}`
                  : t('feasibility.notStated')}
              </p>
              <p className="text-[11.5px] text-[#66708f]">{t('feasibility.neverAssumed')}</p>
            </Card>

            <Card padding="md" className="space-y-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#66708f]">
                {t('feasibility.statedDeadline')}
              </span>
              <p className="text-[20px] font-semibold text-[#171b3c] tabular-nums flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-[#5148a9]" />
                {assessment.deadlineDays
                  ? t('common.days', { count: assessment.deadlineDays })
                  : t('feasibility.unstated')}
              </p>
              <p className="text-[11.5px] text-[#66708f]">
                {t('feasibility.illustrativeBuild', {
                  min: assessment.estimatedMinHours,
                  max: assessment.estimatedMaxHours,
                })}
              </p>
            </Card>

            <Card padding="md" className="space-y-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#66708f]">
                {t('feasibility.platformsConflicts')}
              </span>
              <div className="flex items-baseline gap-2">
                <span className="text-[20px] font-semibold text-[#171b3c] tabular-nums">
                  {t('feasibility.conflictCount', { count: assessment.conflicts.length })}
                </span>
                {conflictBreakdown.resolvedCount > 0 && (
                  <span className="text-[11.5px] font-medium text-[#117A40]">
                    ({conflictBreakdown.resolvedCount} {t('feasibility.resolved').toLowerCase()})
                  </span>
                )}
              </div>
              <p className="text-[11.5px] text-[#66708f] truncate">
                {assessment.platforms.join(', ') || t('feasibility.defaultPlatform')}
              </p>
            </Card>
          </div>

          {/* Assessment Summary & Assumptions */}
          <Card padding="md" className="!bg-[#f4f6ff]/80 !border-[#d5daf0] space-y-2">
            <p className="text-[13.5px] text-[#171b3c] leading-relaxed">{assessment.summary}</p>
            {assessment.assumptions.length > 0 && (
              <p className="text-[12px] text-[#66708f]">
                {t('feasibility.assumptions', { list: assessment.assumptions.join(' • ') })}
              </p>
            )}
          </Card>

          {/* 3. Project Constraints & What-If Overrides */}
          <Card padding="md" className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#e6e9f7]">
              <div>
                <h2 className="text-[15.5px] font-semibold text-[#171b3c] flex items-center gap-2">
                  <Layers className="h-4 w-4 text-[#7769d8]" />
                  Project Constraints &amp; Scenario Inputs
                </h2>
                <p className="text-[12px] text-[#66708f] mt-0.5">
                  Adjust hourly rate, budget, or deadline below to test feasibility under new limits.
                </p>
              </div>
              {assessment.platforms.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {assessment.platforms.map((platform) => (
                    <Badge key={platform} tone="neutral">
                      {platform}
                    </Badge>
                  ))}
                </div>
              )}
            </div>

            {(assessment.constraints.length > 0 || assessment.performanceExpectations.length > 0) && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[12.5px]">
                {assessment.constraints.length > 0 && (
                  <div className="rounded-xl bg-[#f4f6ff]/70 border border-[#e6e9f7] px-3.5 py-2.5 space-y-1">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[#66708f]">
                      Captured Constraints
                    </div>
                    <ul className="list-disc list-inside text-[#303653] space-y-0.5">
                      {assessment.constraints.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {assessment.performanceExpectations.length > 0 && (
                  <div className="rounded-xl bg-[#f4f6ff]/70 border border-[#e6e9f7] px-3.5 py-2.5 space-y-1">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[#66708f]">
                      Performance Expectations
                    </div>
                    <ul className="list-disc list-inside text-[#303653] space-y-0.5">
                      {assessment.performanceExpectations.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#66708f] mb-1">
                  {t('feasibility.hourlyRate', { currency: assessment.budgetCurrency || 'INR' })}
                </label>
                <input
                  type="number"
                  min={1}
                  value={hourlyRateInput}
                  onChange={(e) => setHourlyRateInput(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl border border-[#d5daf0] bg-white text-[13px] text-[#171b3c] focus:outline-none focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#66708f] mb-1">
                  {t('feasibility.budgetOverride')}
                </label>
                <input
                  type="number"
                  min={0}
                  placeholder={t('feasibility.budgetOverridePlaceholder')}
                  value={budgetOverride}
                  onChange={(e) => setBudgetOverride(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl border border-[#d5daf0] bg-white text-[13px] text-[#171b3c] placeholder:text-[#8a91aa] focus:outline-none focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#66708f] mb-1">
                  {t('feasibility.deadlineOverride')}
                </label>
                <input
                  type="number"
                  min={1}
                  placeholder={t('feasibility.deadlineOverridePlaceholder')}
                  value={deadlineOverride}
                  onChange={(e) => setDeadlineOverride(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl border border-[#d5daf0] bg-white text-[13px] text-[#171b3c] placeholder:text-[#8a91aa] focus:outline-none focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                />
              </div>
              <Button
                variant="primary"
                size="md"
                disabled={running}
                onClick={() => void handleRunCheck('auto')}
                className="w-full"
              >
                {t('feasibility.applyRecheck')}
              </Button>
            </div>
          </Card>

          {/* 4. Conflict Detection & Interactive Decision Workspace */}
          {conflictNodes.length === 0 ? (
            <Card padding="lg" className="text-center py-10 space-y-2.5">
              <div className="h-11 w-11 rounded-xl bg-[#e4f7ec] border border-[#BCE6CE] text-[#18A957] flex items-center justify-center mx-auto">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <h2 className="text-[16px] font-semibold text-[#171b3c]">
                {t('feasibility.noConflictsTitle')}
              </h2>
              <p className="text-[13px] text-[#66708f] max-w-md mx-auto">
                {t('feasibility.noConflictsHint')}
              </p>
            </Card>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                {/* Conflict Detection List */}
                <Card padding="md" className="xl:col-span-4 space-y-3">
                  <div>
                    <h2 className="text-[15.5px] font-semibold text-[#171b3c]">
                      Detected Conflicts ({conflictNodes.length})
                    </h2>
                    <p className="text-[12px] text-[#66708f] mt-0.5">
                      Select an issue to inspect its cause and trade-off options.
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    {conflictNodes.map((c) => {
                      const isSelected = c.id === activeConflict?.id;
                      const isContradiction = c.category === 'REQUIREMENT_CONFLICT';
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setSelectedConflictId(c.id)}
                          className={`br-glass-btn w-full text-left rounded-xl border p-3.5 space-y-2 cursor-pointer ${
                            isSelected
                              ? 'bg-white border-[#7769d8] shadow-[0_8px_22px_rgba(119,105,216,0.15)] ring-1 ring-[#7769d8]/30'
                              : 'bg-white/75 border-[#e6e9f7] hover:bg-white hover:border-[#c8c4f5]'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <Badge tone={isContradiction ? 'error' : 'warning'}>
                              {isContradiction ? 'Contradiction' : 'Feasibility Risk'}
                            </Badge>
                            {c.resolved ? (
                              <Badge tone="success" dot>
                                {t('feasibility.resolved')}
                              </Badge>
                            ) : (
                              <ImpactBadge level={c.severity} />
                            )}
                          </div>
                          <div className="text-[13.5px] font-semibold text-[#171b3c] leading-snug">
                            {c.title}
                          </div>
                          <div className="flex items-center justify-between text-[11.5px] text-[#66708f]">
                            <span>
                              {CATEGORY_LABEL_KEYS[c.category]
                                ? t(CATEGORY_LABEL_KEYS[c.category])
                                : c.category}
                            </span>
                            <span className="tabular-nums">
                              {c.tradeoffs.length} option{c.tradeoffs.length === 1 ? '' : 's'}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </Card>

                {/* Active Conflict Inspector + Trade-off Options + Scenario Comparison */}
                <Card padding="lg" className="xl:col-span-8 space-y-5">
                  {activeConflict ? (
                    <motion.div
                      key={activeConflict.id}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="space-y-5"
                    >
                      {/* Conflict Header */}
                      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#e6e9f7]">
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge
                              tone={
                                activeConflict.category === 'REQUIREMENT_CONFLICT'
                                  ? 'error'
                                  : 'warning'
                              }
                            >
                              {activeConflict.category === 'REQUIREMENT_CONFLICT'
                                ? 'Requirement Contradiction'
                                : 'Feasibility Risk'}
                            </Badge>
                            <Badge tone="neutral">
                              {CATEGORY_LABEL_KEYS[activeConflict.category]
                                ? t(CATEGORY_LABEL_KEYS[activeConflict.category])
                                : activeConflict.category}
                            </Badge>
                            <ImpactBadge level={activeConflict.severity} />
                            <Badge tone="neutral">Confidence: {activeConflict.confidence}</Badge>
                          </div>
                          <h3 className="text-[18px] font-semibold text-[#171b3c]">
                            {activeConflict.title}
                          </h3>
                        </div>

                        {activeConflict.resolved && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#e4f7ec] border border-[#BCE6CE] text-[12px] font-semibold text-[#117A40]">
                            <CheckCircle2 className="h-3.5 w-3.5" /> {t('feasibility.resolved')}
                          </span>
                        )}
                      </div>

                      {/* Related Requirements & Explanation */}
                      <div className="space-y-3">
                        {activeRelatedReqs.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
                            <span className="font-semibold text-[#66708f] mr-1">
                              Related requirements:
                            </span>
                            {activeRelatedReqs.map((r) => (
                              <span
                                key={`${r.code}-${r.title}`}
                                className="px-2 py-0.5 rounded-lg bg-[#eef1ff] border border-[#d5daf0] text-[#171b3c] font-medium"
                              >
                                <strong className="text-[#5148a9]">{r.code}</strong> · {r.title}
                              </span>
                            ))}
                          </div>
                        )}

                        <p className="text-[13.5px] text-[#303653] leading-relaxed">
                          {activeConflict.explanation}
                        </p>

                        {activeConflict.supportingEvidence && (
                          <div className="rounded-xl bg-[#f4f6ff]/80 border border-[#e6e9f7] px-3.5 py-2.5 text-[12.5px] text-[#303653]">
                            <strong className="text-[#171b3c]">{t('feasibility.evidence')}</strong>{' '}
                            {activeConflict.supportingEvidence}
                          </div>
                        )}

                        {activeConflict.recommendedResolution && (
                          <div className="rounded-xl bg-[#ece9ff]/65 border border-[#c8c4f5] px-3.5 py-2.5 text-[12.5px] text-[#171b3c] flex items-start gap-2">
                            <Lightbulb className="h-4 w-4 text-[#5148a9] shrink-0 mt-0.5" />
                            <div>
                              <strong className="text-[#5148a9]">Suggested Resolution: </strong>
                              <span>{activeConflict.recommendedResolution}</span>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* 5. Trade-off Options Comparison */}
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="text-[12.5px] font-semibold uppercase tracking-wider text-[#66708f]">
                            {t('feasibility.tradeOffOptions', {
                              count: activeConflict.tradeoffs.length,
                            })}
                          </h4>
                          <span className="text-[12px] text-[#66708f]">
                            Choose an option to resolve this conflict
                          </span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                          {activeConflict.tradeoffs.map((opt) => (
                            <div
                              key={opt.id}
                              className={`rounded-xl border p-4 flex flex-col justify-between gap-3 transition-all ${
                                opt.isSelected
                                  ? 'bg-[#e4f7ec]/65 border-[#8fd1a6] shadow-[0_6px_18px_rgba(24,169,87,0.12)]'
                                  : 'bg-white/85 border-[#e6e9f7] hover:border-[#8e82e9]'
                              }`}
                            >
                              <div className="space-y-2.5">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="space-y-1">
                                    <span className="text-[14px] font-semibold text-[#171b3c] block leading-snug">
                                      {t('feasibility.optionTitle', {
                                        label: opt.optionLabel,
                                        title: opt.title,
                                      })}
                                    </span>
                                  </div>
                                  {opt.isSelected && (
                                    <Badge tone="success" dot>
                                      {t('feasibility.selected')}
                                    </Badge>
                                  )}
                                </div>

                                <p className="text-[12.5px] text-[#303653] leading-relaxed">
                                  {opt.whatChanges}
                                </p>

                                <div className="grid grid-cols-2 gap-2 rounded-lg bg-[#f4f6ff]/80 border border-[#e6e9f7] p-2.5 text-[11.5px]">
                                  <div>
                                    <div className="text-[#66708f] font-medium">
                                      {t('feasibility.timeline')}
                                    </div>
                                    <div className="font-semibold text-[#171b3c] mt-0.5">
                                      {opt.timelineImpact}
                                    </div>
                                  </div>
                                  <div>
                                    <div className="text-[#66708f] font-medium">
                                      {t('feasibility.budget')}
                                    </div>
                                    <div className="font-semibold text-[#171b3c] mt-0.5">
                                      {opt.budgetImpact}
                                    </div>
                                  </div>
                                </div>

                                {opt.retainedFeatures.length > 0 && (
                                  <div className="text-[11.5px] text-[#117A40]">
                                    <strong>Kept:</strong> {opt.retainedFeatures.join(', ')}
                                  </div>
                                )}

                                {opt.removedOrPostponed.length > 0 && (
                                  <div className="text-[11.5px] text-[#9E6814]">
                                    {t('feasibility.deferred', {
                                      items: opt.removedOrPostponed.join(', '),
                                    })}
                                  </div>
                                )}

                                {opt.risksAndAssumptions && (
                                  <p className="text-[11px] text-[#66708f]">
                                    Note: {opt.risksAndAssumptions}
                                  </p>
                                )}
                              </div>

                              <Button
                                size="sm"
                                variant={opt.isSelected ? 'secondary' : 'primary'}
                                disabled={selectingId === opt.id}
                                onClick={() => void handleSelectTradeOff(activeConflict.id, opt.id)}
                                className="w-full"
                              >
                                {opt.isSelected ? t('feasibility.selected') : t('feasibility.choose')}
                              </Button>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* 6. Scenario Comparison Table */}
                      {activeConflict.tradeoffs.length > 0 && (
                        <div className="space-y-2.5 pt-2 border-t border-[#e6e9f7]">
                          <h4 className="text-[12.5px] font-semibold uppercase tracking-wider text-[#66708f] flex items-center gap-1.5">
                            <ArrowRightLeft className="h-3.5 w-3.5 text-[#7769d8]" />
                            Scenario Comparison
                          </h4>
                          <div className="overflow-x-auto rounded-xl border border-[#e6e9f7]">
                            <table className="w-full text-left border-collapse text-[12.5px]">
                              <thead>
                                <tr className="bg-[#eef1ff]/75 border-b border-[#e6e9f7] text-[11px] font-semibold uppercase tracking-wider text-[#66708f]">
                                  <th className="py-2.5 px-3.5">Scenario</th>
                                  <th className="py-2.5 px-3.5">Timeline</th>
                                  <th className="py-2.5 px-3.5">Budget</th>
                                  <th className="py-2.5 px-3.5 text-right">Status</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[#e6e9f7] bg-white/75">
                                <tr>
                                  <td className="py-2.5 px-3.5 font-semibold text-[#171b3c]">
                                    Current Stated Scope
                                  </td>
                                  <td className="py-2.5 px-3.5 text-[#303653]">
                                    {assessment.deadlineDays
                                      ? t('common.days', { count: assessment.deadlineDays })
                                      : t('feasibility.unstated')}{' '}
                                    ({assessment.estimatedMinHours}–{assessment.estimatedMaxHours} hrs)
                                  </td>
                                  <td className="py-2.5 px-3.5 text-[#303653]">
                                    {assessment.budgetAmount !== null &&
                                    assessment.budgetAmount !== undefined
                                      ? `${assessment.budgetCurrency} ${assessment.budgetAmount.toLocaleString()}`
                                      : t('feasibility.notStated')}
                                  </td>
                                  <td className="py-2.5 px-3.5 text-right">
                                    <Badge tone={STATUS_META[assessment.status].tone}>
                                      {t(STATUS_META[assessment.status].labelKey)}
                                    </Badge>
                                  </td>
                                </tr>
                                {activeConflict.tradeoffs.map((opt) => (
                                  <tr
                                    key={`cmp-${opt.id}`}
                                    className={opt.isSelected ? 'bg-[#e4f7ec]/55' : ''}
                                  >
                                    <td className="py-2.5 px-3.5 font-medium text-[#171b3c]">
                                      {t('feasibility.optionTitle', {
                                        label: opt.optionLabel,
                                        title: opt.title,
                                      })}
                                    </td>
                                    <td className="py-2.5 px-3.5 text-[#303653]">
                                      {opt.timelineImpact}
                                    </td>
                                    <td className="py-2.5 px-3.5 text-[#303653]">
                                      {opt.budgetImpact}
                                    </td>
                                    <td className="py-2.5 px-3.5 text-right">
                                      {opt.isSelected ? (
                                        <Badge tone="success" dot>
                                          {t('feasibility.selected')}
                                        </Badge>
                                      ) : (
                                        <span className="text-[11.5px] text-[#66708f]">
                                          Available
                                        </span>
                                      )}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </motion.div>
                  ) : null}
                </Card>
              </div>
          )}
        </>
      ) : null}
    </div>
  );
}
