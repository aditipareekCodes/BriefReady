import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  DollarSign,
  Edit3,
  GitBranch,
  Plus,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { CombinedRequirementChart } from '../components/insights/InsightsCharts';
import { ProjectInsightsHeroIllustration } from '../components/insights/ProjectInsightsHeroIllustration';
import {
  buildImpactBreakdown,
  buildScopeBreakdown,
  extractBudgetDeadlineRisks,
  getDependencyOverview,
  getPriorityAttentionItems,
  summarizeRisks,
} from '../components/insights/insightsUtils';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { HelpTip } from '../components/ui/HelpTip';
import { ScoreBar } from '../components/ui/ScoreBar';
import { ImpactBadge, VerificationBadge } from '../components/ui/StatusBadge';
import { useBriefStore } from '../hooks/briefContext';
import { formatRequirementHeading } from '../utils/requirementHeading';
import { useI18n, type TranslationKey } from '../i18n';
import { getFeasibilityApi } from '../services/api';
import type {
  FeasibilityAssessment,
  ImpactLevel,
  ProjectBrief,
  RequirementItem,
  ScopeBucket,
} from '../types/brief';

const SCOPE_BUCKET_LABEL_KEYS: Record<ScopeBucket, TranslationKey> = {
  must_have: 'analysis.scopeEssential',
  should_have: 'analysis.scopeImportant',
  could_have: 'analysis.scopeNiceToHave',
  needs_clarification: 'analysis.scopeNeedsDiscussion',
};

const CATEGORY_LABEL_KEYS: Record<RequirementItem['category'], TranslationKey> = {
  confirmed: 'common.statusConfirmed',
  unclear: 'common.statusUnclear',
  missing: 'common.statusMissing',
};

type FilterTab = 'all' | 'confirmed' | 'unclear' | 'missing' | 'risks';

export function AiAnalysisPage() {
  const { activeBrief } = useBriefStore();
  if (!activeBrief) return null;
  return <AiAnalysisInner activeBrief={activeBrief} />;
}

function AiAnalysisInner({ activeBrief }: { activeBrief: ProjectBrief }) {
  const navigate = useNavigate();
  const { t } = useI18n();
  const {
    getScores,
    addRequirement,
    updateRequirement,
    deleteRequirement,
    toggleRiskResolved,
    showToast,
  } = useBriefStore();

  const scores = getScores(activeBrief);
  const [tab, setTab] = useState<FilterTab>('all');
  const [showRawText, setShowRawText] = useState(false);
  const [showHealthDetails, setShowHealthDetails] = useState(false);
  const [feasibility, setFeasibility] = useState<FeasibilityAssessment | null>(null);

  // Inline editing state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<Partial<RequirementItem>>({});

  // Add requirement form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newExplanation, setNewExplanation] = useState('');
  const [newCategory, setNewCategory] = useState<RequirementItem['category']>('unclear');
  const [newEvidence, setNewEvidence] = useState('');
  const [newImpact, setNewImpact] = useState<ImpactLevel>('medium');
  const [newBucket, setNewBucket] = useState<ScopeBucket>('must_have');

  useEffect(() => {
    let cancelled = false;
    getFeasibilityApi(activeBrief.id)
      .then((res) => {
        if (!cancelled) setFeasibility(res);
      })
      .catch(() => {
        if (!cancelled) setFeasibility(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeBrief.id]);

  const filteredReqs = useMemo(() => {
    if (tab === 'risks') return [];
    if (tab === 'all') return activeBrief.requirements;
    return activeBrief.requirements.filter((r) => r.category === tab);
  }, [activeBrief.requirements, tab]);

  const impactData = useMemo(
    () => buildImpactBreakdown(activeBrief.requirements),
    [activeBrief.requirements]
  );
  const scopeData = useMemo(
    () => buildScopeBreakdown(activeBrief.requirements),
    [activeBrief.requirements]
  );
  const dependencyOverview = useMemo(
    () => getDependencyOverview(activeBrief),
    [activeBrief]
  );
  const priorityItems = useMemo(
    () => getPriorityAttentionItems(activeBrief, 50),
    [activeBrief]
  );
  const budgetDeadlineSummary = useMemo(
    () => extractBudgetDeadlineRisks(activeBrief, feasibility),
    [activeBrief, feasibility]
  );
  const riskSummary = useMemo(
    () => summarizeRisks(activeBrief.risks),
    [activeBrief.risks]
  );

  const highImpactUnresolvedCount = useMemo(
    () =>
      activeBrief.requirements.filter(
        (r) => r.impactLevel === 'high' && r.category !== 'confirmed'
      ).length,
    [activeBrief.requirements]
  );

  const startEdit = (req: RequirementItem) => {
    setEditingId(req.id);
    setEditDraft({
      title: req.title,
      explanation: req.explanation,
      category: req.category,
      sourceEvidence: req.sourceEvidence ?? '',
      impactLevel: req.impactLevel,
      scopeBucket: req.scopeBucket,
    });
  };

  const saveEdit = async (reqId: string) => {
    if (!editDraft.title?.trim()) {
      showToast(t('analysis.errTitleEmpty'), 'error');
      return;
    }
    if (editDraft.category === 'confirmed' && !editDraft.sourceEvidence?.trim()) {
      showToast(t('analysis.warnConfirmedNeedsQuote'), 'warning');
    }
    await updateRequirement(activeBrief.id, reqId, {
      ...editDraft,
      sourceEvidence: editDraft.sourceEvidence?.trim() || null,
      origin: 'user_edited',
    });
    setEditingId(null);
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newExplanation.trim()) {
      showToast(t('analysis.errTitleAndExplanation'), 'error');
      return;
    }
    if (newCategory === 'confirmed' && !newEvidence.trim()) {
      showToast(t('analysis.warnNoQuoteAddedUnclear'), 'warning');
    }
    await addRequirement(activeBrief.id, {
      title: newTitle.trim(),
      explanation: newExplanation.trim(),
      category: newCategory,
      sourceEvidence: newEvidence.trim() || null,
      verificationStatus:
        newCategory === 'confirmed' && newEvidence.trim() ? 'confirmed' : 'needs_review',
      impactLevel: newImpact,
      scopeBucket: newBucket,
      dependencies: [],
      origin: 'user_edited',
    });
    setNewTitle('');
    setNewExplanation('');
    setNewEvidence('');
    setShowAddForm(false);
  };

  const handleReviewAttentionItems = () => {
    const targetTab: FilterTab =
      scores.unclearCount > 0 ? 'unclear' : scores.missingCount > 0 ? 'missing' : 'all';
    setTab(targetTab);
    document.getElementById('requirement-explorer')?.scrollIntoView({ behavior: 'smooth' });
  };

  const feasibilityTone =
    feasibility?.status === 'feasible'
      ? 'success'
      : feasibility?.status === 'caution'
        ? 'warning'
        : feasibility?.status === 'infeasible'
          ? 'error'
          : 'neutral';

  const feasibilityLabel =
    feasibility?.status === 'feasible'
      ? 'Feasible'
      : feasibility?.status === 'caution'
        ? 'Needs Review'
        : feasibility?.status === 'infeasible'
          ? 'At Risk'
          : feasibility?.status === 'insufficient_info'
            ? 'Needs Info'
            : 'Not Checked';

  const attentionCount = priorityItems.length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <Badge tone="lime" dot>
              {t('analysis.projectInsights')}
            </Badge>
            <span className="text-[12.5px] font-medium text-[#66708f]">{activeBrief.clientName}</span>
          </div>
          <h1 className="text-[26px] sm:text-[30px] font-semibold tracking-tight text-[#171b3c]">
            {activeBrief.name}
          </h1>
          <p className="text-[14px] text-[#66708f] mt-1">{t('analysis.subtitle')}</p>
        </div>

        <div className="flex items-center shrink-0">
          <Button
            variant="lime"
            size="md"
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={() => setShowAddForm((v) => !v)}
          >
            Add Request
          </Button>
        </div>
      </div>

      {/* 1. Compact Project Overview (with Hero Illustration) */}
      <Card padding="lg" className="overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-[12px] font-semibold uppercase tracking-wider text-[#5148a9] inline-flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-[#7769d8]" />
                  {t('analysis.projectReadiness')}
                  <HelpTip
                    term={t('analysis.projectReadiness')}
                    explanation={t('analysis.projectReadinessHelp')}
                  />
                </div>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="text-[36px] font-bold tracking-tight text-[#171b3c] tabular-nums leading-none">
                    {scores.readinessScore}
                  </span>
                  <span className="text-[14px] font-medium text-[#66708f]">/ 100</span>
                </div>
              </div>

              <Badge
                tone={
                  scores.readinessScore >= 80
                    ? 'success'
                    : scores.readinessScore >= 60
                      ? 'warning'
                      : 'error'
                }
                dot
              >
                {scores.readinessScore >= 80 ? t('dashboard.healthy') : t('dashboard.needsReview')}
              </Badge>
            </div>

            <ScoreBar value={scores.readinessScore} height="md" />

            {/* Compact Counts */}
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-1 text-[13.5px]">
              <div className="inline-flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-[#18A957]" />
                <span className="text-[#66708f]">{t('common.statusConfirmed')}:</span>
                <span className="font-semibold text-[#171b3c] tabular-nums">
                  {scores.confirmedCount}
                </span>
              </div>
              <div className="inline-flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-[#E6A23C]" />
                <span className="text-[#66708f]">{t('common.statusUnclear')}:</span>
                <span className="font-semibold text-[#171b3c] tabular-nums">
                  {scores.unclearCount}
                </span>
              </div>
              <div className="inline-flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-[#D9534F]" />
                <span className="text-[#66708f]">{t('common.statusMissing')}:</span>
                <span className="font-semibold text-[#171b3c] tabular-nums">
                  {scores.missingCount}
                </span>
              </div>
            </div>

            {/* Collapsible Original Client Request */}
            <div className="pt-2 border-t border-[#e6e9f7]">
              <button
                type="button"
                onClick={() => setShowRawText((v) => !v)}
                className="w-full flex items-center justify-between gap-3 py-1 text-left cursor-pointer group"
              >
                <div>
                  <span className="text-[13px] font-semibold text-[#171b3c] group-hover:text-[#5148a9] transition-colors">
                    {t('analysis.originalRequest')}
                  </span>
                  <span className="ml-2 text-[12px] text-[#66708f]">
                    {t('analysis.characterCount', { count: activeBrief.rawClientRequest.length })}
                  </span>
                </div>
                {showRawText ? (
                  <ChevronUp className="h-4 w-4 text-[#66708f]" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-[#66708f]" />
                )}
              </button>
              {showRawText && (
                <p className="mt-2.5 rounded-xl bg-[#f4f6ff]/80 border border-[#e6e9f7] p-3.5 text-[13px] text-[#303653] leading-relaxed whitespace-pre-wrap font-mono max-h-48 overflow-y-auto">
                  {activeBrief.rawClientRequest}
                </p>
              )}
            </div>
          </div>

          <div className="lg:col-span-5 flex items-center justify-center">
            <ProjectInsightsHeroIllustration />
          </div>
        </div>
      </Card>

      {/* 2. Requirement Analytics (Single Combined Chart) + 3. Compact Project Health */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card padding="lg" className="lg:col-span-7">
          <CombinedRequirementChart
            confirmed={scores.confirmedCount}
            unclear={scores.unclearCount}
            missing={scores.missingCount}
            impactData={impactData}
            scopeData={scopeData}
            selectedCategory={tab}
            onSelectCategory={(cat) => setTab(cat)}
          />
        </Card>

        <Card padding="lg" className="lg:col-span-5 flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-[16.5px] font-semibold text-[#171b3c]">Project Health</h2>
                <p className="text-[12.5px] text-[#66708f] mt-0.5">
                  Key risks, constraints &amp; pending decisions
                </p>
              </div>
              <Badge tone={feasibilityTone} dot>
                {feasibilityLabel}
              </Badge>
            </div>

            {/* Compact Status & Key Numbers */}
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-white/75 border border-[#e6e9f7] px-3.5 py-2.5">
                <div className="text-[11.5px] text-[#66708f]">Important Items Pending</div>
                <div className="text-[20px] font-semibold text-[#171b3c] tabular-nums mt-0.5">
                  {highImpactUnresolvedCount}
                </div>
              </div>
              <div className="rounded-xl bg-white/75 border border-[#e6e9f7] px-3.5 py-2.5">
                <div className="text-[11.5px] text-[#66708f]">Decisions Pending</div>
                <div className="text-[20px] font-semibold text-[#171b3c] tabular-nums mt-0.5">
                  {dependencyOverview.blockingDecisionsCount}
                </div>
              </div>
            </div>

            {/* Zero-conflict vs active conflict compact indicator */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#f4f6ff]/75 border border-[#e6e9f7] px-3.5 py-2.5">
              {riskSummary.unresolved === 0 ? (
                <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#117A40]">
                  <CheckCircle2 className="h-4 w-4 text-[#18A957] shrink-0" />
                  No conflicts found
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#A83834]">
                  <ShieldAlert className="h-4 w-4 text-[#D9534F] shrink-0" />
                  {riskSummary.unresolved} conflict{riskSummary.unresolved === 1 ? '' : 's'} to review
                </span>
              )}

              <button
                type="button"
                onClick={() => setShowHealthDetails((v) => !v)}
                className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#5148a9] hover:text-[#7769d8] cursor-pointer"
              >
                <span>{showHealthDetails ? 'Hide Details' : 'View Details'}</span>
                {showHealthDetails ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
            </div>

            {/* Budget & Deadline compact pills when available */}
            {(budgetDeadlineSummary.budgetText || budgetDeadlineSummary.deadlineText) && (
              <div className="flex flex-wrap items-center gap-3 text-[12px] text-[#303653]">
                {budgetDeadlineSummary.budgetText && (
                  <span className="inline-flex items-center gap-1">
                    <DollarSign className="h-3.5 w-3.5 text-[#5148a9]" />
                    <strong>Budget:</strong> {budgetDeadlineSummary.budgetText}
                  </span>
                )}
                {budgetDeadlineSummary.deadlineText && (
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5 text-[#5148a9]" />
                    <strong>Deadline:</strong> {budgetDeadlineSummary.deadlineText}
                  </span>
                )}
              </div>
            )}

            {/* Expandable Details */}
            {showHealthDetails && (
              <div className="space-y-3 pt-2 border-t border-[#e6e9f7] text-[12.5px]">
                {feasibility?.summary && (
                  <p className="text-[#303653] leading-relaxed">{feasibility.summary}</p>
                )}

                {budgetDeadlineSummary.flaggedRisks.length > 0 && (
                  <div className="space-y-1.5">
                    {budgetDeadlineSummary.flaggedRisks.slice(0, 2).map((item) => (
                      <div
                        key={item.id}
                        className="rounded-lg bg-[#FDF5E8]/80 border border-[#F4D9AC] px-3 py-2"
                      >
                        <div className="font-semibold text-[#9E6814]">{item.title}</div>
                        <div className="text-[#515a7c] mt-0.5">{item.detail}</div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="rounded-xl bg-white/75 border border-[#e6e9f7] p-3 space-y-1.5">
                  <div className="font-semibold text-[#171b3c] inline-flex items-center gap-1.5">
                    <GitBranch className="h-3.5 w-3.5 text-[#7769d8]" />
                    What Depends on What
                  </div>
                  <p className="text-[#66708f]">
                    {dependencyOverview.totalDependencyLinks} connection
                    {dependencyOverview.totalDependencyLinks === 1 ? '' : 's'} across{' '}
                    {dependencyOverview.linkedRequirementsCount} requirement
                    {dependencyOverview.linkedRequirementsCount === 1 ? '' : 's'}.
                    {dependencyOverview.topHubTitle && (
                      <>
                        {' '}
                        Most connected:{' '}
                        <strong className="text-[#171b3c]">{dependencyOverview.topHubTitle}</strong>.
                      </>
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => navigate('/app/feasibility')}
                    className="font-semibold text-[#5148a9] hover:text-[#7769d8] hover:underline cursor-pointer"
                  >
                    Open Feasibility →
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/app/assumption-debt')}
                    className="font-semibold text-[#5148a9] hover:text-[#7769d8] hover:underline cursor-pointer"
                  >
                    Review Decisions →
                  </button>
                </div>
              </div>
            )}
          </div>
        </Card>
      </section>

      {/* 4. Compact Needs Your Attention Summary (No Duplicate Cards) */}
      <div className="br-glass-card rounded-2xl px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {attentionCount > 0 ? (
          <>
            <div className="flex items-center gap-3 min-w-0">
              <span className="h-8 w-8 rounded-xl bg-[#FDF5E8] border border-[#F4D9AC] text-[#9E6814] flex items-center justify-center shrink-0">
                <AlertTriangle className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <div className="text-[13.5px] font-semibold text-[#171b3c]">
                  Needs Your Attention: {attentionCount} requirement
                  {attentionCount === 1 ? '' : 's'} need{attentionCount === 1 ? 's' : ''} clarity
                </div>
                <p className="text-[12.5px] text-[#66708f] truncate">
                  Review unclear or missing items below, or send follow-up questions to your client.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => navigate('/app/questions')}
              >
                {t('analysis.questionsForClient', { count: activeBrief.questions.length })}
              </Button>
              <Button
                variant="primary"
                size="sm"
                rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
                onClick={handleReviewAttentionItems}
              >
                Review Items
              </Button>
            </div>
          </>
        ) : (
          <div className="flex items-center gap-2.5 text-[13.5px] font-medium text-[#117A40]">
            <CheckCircle2 className="h-4 w-4 text-[#18A957] shrink-0" />
            <span>Needs Your Attention: All requirements are confirmed and ready.</span>
          </div>
        )}
      </div>

      {/* Add Request Drawer */}
      {showAddForm && (
        <Card padding="lg" className="!border-[#7769d8]/45">
          <h2 className="text-[16px] font-semibold text-[#171b3c] mb-3">{t('analysis.addManuallyTitle')}</h2>
          <form onSubmit={handleAddSubmit} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder={t('analysis.titlePlaceholder')}
                className="h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                required
              />
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as RequirementItem['category'])}
                className="h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
              >
                <option value="confirmed">{t('analysis.categoryConfirmedSupported')}</option>
                <option value="unclear">{t('common.statusUnclear')}</option>
                <option value="missing">{t('analysis.categoryMissingInfo')}</option>
              </select>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={newImpact}
                  onChange={(e) => setNewImpact(e.target.value as ImpactLevel)}
                  className="h-9 px-2.5 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                >
                  <option value="high">{t('analysis.impactHigh')}</option>
                  <option value="medium">{t('analysis.impactMedium')}</option>
                  <option value="low">{t('analysis.impactLow')}</option>
                </select>
                <select
                  value={newBucket}
                  onChange={(e) => setNewBucket(e.target.value as ScopeBucket)}
                  className="h-9 px-2.5 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                >
                  <option value="must_have">{t('analysis.scopeEssential')}</option>
                  <option value="should_have">{t('analysis.scopeImportant')}</option>
                  <option value="could_have">{t('analysis.scopeNiceToHave')}</option>
                  <option value="needs_clarification">{t('analysis.scopeNeedsDiscussion')}</option>
                </select>
              </div>
            </div>
            <textarea
              rows={2}
              value={newExplanation}
              onChange={(e) => setNewExplanation(e.target.value)}
              placeholder={t('analysis.explanationPlaceholder')}
              className="w-full p-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
              required
            />
            <input
              type="text"
              value={newEvidence}
              onChange={(e) => setNewEvidence(e.target.value)}
              placeholder={t('analysis.evidencePlaceholder')}
              className="w-full h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setShowAddForm(false)}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" variant="primary" size="sm">
                {t('analysis.saveRequirement')}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* 5. Central Requirement Explorer */}
      <section id="requirement-explorer" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-[18px] font-semibold text-[#171b3c]">Requirement Explorer</h2>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: t('analysis.tabAll', { count: activeBrief.requirements.length }) },
                { id: 'confirmed', label: t('analysis.tabConfirmed', { count: scores.confirmedCount }) },
                { id: 'unclear', label: t('analysis.tabUnclear', { count: scores.unclearCount }) },
                { id: 'missing', label: t('analysis.tabMissing', { count: scores.missingCount }) },
                { id: 'risks', label: t('analysis.tabRisks', { count: activeBrief.risks.length }) },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`br-glass-btn px-3.5 py-1.5 rounded-xl text-[13px] font-medium cursor-pointer border ${tab === item.id
                  ? 'bg-gradient-to-r from-[#26264f] to-[#5148a9] text-white border-[#8e82e9]/45 shadow-[0_6px_16px_rgba(81,72,169,0.24)]'
                  : 'bg-white/75 border-[#d5daf0] text-[#303653] hover:bg-white hover:border-[#8e82e9] hover:text-[#171b3c]'
                  }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Contradictions & Risks (shown on 'all' when risks exist, or on 'risks' tab) */}
        {(tab === 'risks' || (tab === 'all' && activeBrief.risks.length > 0)) && (
          <div className="space-y-3">
            {activeBrief.risks.length === 0 ? (
              <div className="inline-flex items-center gap-2 rounded-xl bg-[#e4f7ec]/85 border border-[#BCE6CE] px-3.5 py-2 text-[13px] font-medium text-[#117A40]">
                <CheckCircle2 className="h-4 w-4 text-[#18A957] shrink-0" />
                {t('analysis.noContradictions')}
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {activeBrief.risks.map((risk) => (
                  <Card
                    key={risk.id}
                    padding="md"
                    className={risk.resolved ? 'opacity-75' : '!border-[#F2C6C4]'}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge
                          tone={
                            risk.resolved
                              ? 'success'
                              : risk.kind === 'contradiction'
                                ? 'error'
                                : 'warning'
                          }
                        >
                          {risk.resolved
                            ? t('analysis.riskResolved')
                            : risk.kind === 'contradiction'
                              ? t('analysis.riskContradiction')
                              : risk.kind === 'scope_risk'
                                ? t('analysis.riskScopeRisk')
                                : t('analysis.riskDependency')}
                        </Badge>
                        <ImpactBadge level={risk.severity} />
                      </div>
                      <Button
                        variant={risk.resolved ? 'secondary' : 'primary'}
                        size="sm"
                        onClick={() => void toggleRiskResolved(activeBrief.id, risk.id)}
                      >
                        {risk.resolved ? t('analysis.reopen') : t('analysis.markResolved')}
                      </Button>
                    </div>

                    <h3 className="text-[15px] font-semibold text-[#171b3c] mt-2.5">{risk.title}</h3>
                    <p className="text-[13px] text-[#303653] mt-1 leading-relaxed">
                      {risk.description}
                    </p>

                    {(risk.sourceEvidenceA || risk.sourceEvidenceB) && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-3 pt-3 border-t border-[#e6e9f7]">
                        {risk.sourceEvidenceA && (
                          <div className="rounded-lg bg-[#FBEEED] border border-[#F2C6C4] p-2.5">
                            <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#A83834] mb-1">
                              {t('analysis.statementA')}
                            </div>
                            <p className="text-[12px] text-[#171b3c] italic">
                              "{risk.sourceEvidenceA}"
                            </p>
                          </div>
                        )}
                        {risk.sourceEvidenceB && (
                          <div className="rounded-lg bg-[#FDF5E8] border border-[#F4D9AC] p-2.5">
                            <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#9E6814] mb-1">
                              {t('analysis.statementB')}
                            </div>
                            <p className="text-[12px] text-[#171b3c] italic">
                              "{risk.sourceEvidenceB}"
                            </p>
                          </div>
                        )}
                      </div>
                    )}
                  </Card>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Requirements Table */}
        {tab !== 'risks' &&
          (filteredReqs.length === 0 ? (
            <EmptyState
              icon={<AlertTriangle className="h-5 w-5" />}
              title={t('analysis.emptyTitle')}
              description={t('analysis.emptyDescription')}
            />
          ) : (
            <Card padding="none" className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#e6e9f7] bg-[#eef1ff]/75 text-[11.5px] font-semibold uppercase tracking-wider text-[#66708f]">
                      <th className="py-3 px-5">Requirement &amp; Source</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-3">Importance &amp; Priority</th>
                      <th className="py-3 px-5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e6e9f7] text-[13px]">
                    {filteredReqs.map((req) => {
                      const isEditing = editingId === req.id;
                      if (isEditing) {
                        return (
                          <tr key={req.id} className="bg-[#f4f6ff]/90">
                            <td colSpan={4} className="p-4">
                              <div className="space-y-3">
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                  <input
                                    type="text"
                                    value={editDraft.title ?? ''}
                                    onChange={(e) =>
                                      setEditDraft((prev) => ({ ...prev, title: e.target.value }))
                                    }
                                    className="h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13.5px] font-medium text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                                  />
                                  <select
                                    value={editDraft.category ?? req.category}
                                    onChange={(e) =>
                                      setEditDraft((prev) => ({
                                        ...prev,
                                        category: e.target.value as RequirementItem['category'],
                                      }))
                                    }
                                    className="h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                                  >
                                    <option value="confirmed">{t('common.statusConfirmed')}</option>
                                    <option value="unclear">{t('common.statusUnclear')}</option>
                                    <option value="missing">{t('common.statusMissing')}</option>
                                  </select>
                                  <div className="grid grid-cols-2 gap-2">
                                    <select
                                      value={editDraft.impactLevel ?? req.impactLevel}
                                      onChange={(e) =>
                                        setEditDraft((prev) => ({
                                          ...prev,
                                          impactLevel: e.target.value as ImpactLevel,
                                        }))
                                      }
                                      className="h-9 px-2.5 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                                    >
                                      <option value="high">{t('common.levelHigh')}</option>
                                      <option value="medium">{t('common.levelMedium')}</option>
                                      <option value="low">{t('common.levelLow')}</option>
                                    </select>
                                    <select
                                      value={editDraft.scopeBucket ?? req.scopeBucket}
                                      onChange={(e) =>
                                        setEditDraft((prev) => ({
                                          ...prev,
                                          scopeBucket: e.target.value as ScopeBucket,
                                        }))
                                      }
                                      className="h-9 px-2.5 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                                    >
                                      <option value="must_have">{t('analysis.scopeEssential')}</option>
                                      <option value="should_have">{t('analysis.scopeImportant')}</option>
                                      <option value="could_have">{t('analysis.scopeNiceToHave')}</option>
                                      <option value="needs_clarification">{t('analysis.scopeNeedsDiscussion')}</option>
                                    </select>
                                  </div>
                                </div>

                                <textarea
                                  rows={2}
                                  value={editDraft.explanation ?? ''}
                                  onChange={(e) =>
                                    setEditDraft((prev) => ({ ...prev, explanation: e.target.value }))
                                  }
                                  className="w-full p-2.5 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                                />

                                <div>
                                  <label className="block text-[11.5px] font-semibold text-[#66708f] mb-1">
                                    {t('analysis.quoteLabel')}
                                  </label>
                                  <input
                                    type="text"
                                    value={editDraft.sourceEvidence ?? ''}
                                    onChange={(e) =>
                                      setEditDraft((prev) => ({ ...prev, sourceEvidence: e.target.value }))
                                    }
                                    placeholder={t('analysis.quotePlaceholder')}
                                    className="w-full h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                                  />
                                </div>

                                <div className="flex justify-end gap-2">
                                  <Button variant="ghost" size="sm" onClick={() => setEditingId(null)}>
                                    {t('common.cancel')}
                                  </Button>
                                  <Button variant="primary" size="sm" onClick={() => void saveEdit(req.id)}>
                                    {t('common.saveChanges')}
                                  </Button>
                                </div>
                              </div>
                            </td>
                          </tr>
                        );
                      }

                      return (
                        <tr key={req.id} className="hover:bg-[#f4f6ff]/75 transition-colors align-top">
                          <td className="py-3.5 px-5 max-w-xl">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-[#171b3c] text-[13.5px]">
                                {formatRequirementHeading(req.title, req.requirementCode)}
                              </span>
                              {req.evidenceSource === 'client_questionnaire' && (
                                <Badge tone="lime">{t('analysis.clientQuestionnaire')}</Badge>
                              )}
                            </div>

                            <p className="text-[12.5px] text-[#303653] mt-0.5 leading-relaxed">
                              {req.explanation}
                            </p>

                            {req.sourceEvidence &&
                              req.sourceEvidence.trim() !== req.explanation.trim() && (
                                <div className="mt-1.5 text-[11.5px] text-[#515a7c] italic border-l-2 border-[#18A957] pl-2">
                                  "{req.sourceEvidence}"
                                </div>
                              )}

                            {!req.sourceEvidence && (
                              <div className="mt-1.5 text-[11.5px] text-[#A83834] border-l-2 border-[#D9534F] pl-2">
                                {t('analysis.noQuoteYet')}
                              </div>
                            )}
                          </td>

                          <td className="py-3.5 px-3 whitespace-nowrap">
                            <div className="flex flex-col items-start gap-1.5">
                              <Badge
                                tone={
                                  req.category === 'confirmed'
                                    ? 'success'
                                    : req.category === 'unclear'
                                      ? 'warning'
                                      : 'error'
                                }
                                dot
                              >
                                {t(CATEGORY_LABEL_KEYS[req.category])}
                              </Badge>
                              <VerificationBadge status={req.verificationStatus} />
                            </div>
                          </td>

                          <td className="py-3.5 px-3 whitespace-nowrap">
                            <div className="flex flex-col items-start gap-1.5">
                              <ImpactBadge level={req.impactLevel} />
                              <span className="text-[12px] text-[#66708f]">
                                {t(SCOPE_BUCKET_LABEL_KEYS[req.scopeBucket])}
                              </span>
                            </div>
                          </td>

                          <td className="py-3.5 px-5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <Button
                                variant="secondary"
                                size="sm"
                                leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                                onClick={() => startEdit(req)}
                              >
                                {t('common.edit')}
                              </Button>
                              <button
                                type="button"
                                onClick={() => void deleteRequirement(activeBrief.id, req.id)}
                                className="br-glass-btn p-2 rounded-lg text-[#66708f] hover:text-[#D9534F] hover:bg-[#FBEEED] cursor-pointer"
                                title={t('analysis.deleteRequirement')}
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          ))}
      </section>
    </div>
  );
}
