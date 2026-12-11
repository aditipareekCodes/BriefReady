import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Edit3,
  FileText,
  GitBranch,
  MessageSquareQuote,
  Plus,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  Wallet,
} from 'lucide-react';
import { ProjectInsightsHeroIllustration } from '../components/insights/ProjectInsightsHeroIllustration';
import {
  RequirementBreakdownBarChart,
  RequirementDistributionChart,
} from '../components/insights/InsightsCharts';
import {
  buildImpactBreakdown,
  buildScopeBreakdown,
  extractBudgetDeadlineRisks,
  getDependencyOverview,
  getPriorityAttentionItems,
  summarizeRisks,
} from '../components/insights/insightsUtils';
import { GenerateQuestionnaireModal } from '../components/portal/GenerateQuestionnaireModal';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { HelpTip } from '../components/ui/HelpTip';
import { ScoreBar } from '../components/ui/ScoreBar';
import { BriefStatusBadge, ImpactBadge, VerificationBadge } from '../components/ui/StatusBadge';
import { useBriefStore } from '../hooks/briefContext';
import { getFeasibilityApi } from '../services/api';
import type {
  FeasibilityAssessment,
  FeasibilityStatus,
  ImpactLevel,
  ProjectBrief,
  RequirementItem,
  ScopeBucket,
} from '../types/brief';

const SCOPE_BUCKET_LABELS: Record<ScopeBucket, string> = {
  must_have: 'Essential',
  should_have: 'Important',
  could_have: 'Nice to Have',
  needs_clarification: 'Needs Discussion',
};

const FEASIBILITY_BADGE: Record<
  FeasibilityStatus,
  { label: string; tone: 'success' | 'warning' | 'error' | 'neutral' }
> = {
  feasible: { label: 'Feasible Scope', tone: 'success' },
  caution: { label: 'Needs Clarification', tone: 'warning' },
  infeasible: { label: 'High Conflict Risk', tone: 'error' },
  insufficient_info: { label: 'Missing Budget / Deadline', tone: 'neutral' },
};

type FilterTab = 'all' | 'confirmed' | 'unclear' | 'missing' | 'risks';

export function AiAnalysisPage() {
  const { activeBrief } = useBriefStore();
  if (!activeBrief) return null;
  return <AiAnalysisInner key={activeBrief.id} activeBrief={activeBrief} />;
}

function AiAnalysisInner({ activeBrief }: { activeBrief: ProjectBrief }) {
  const navigate = useNavigate();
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
  const [explorerSearch, setExplorerSearch] = useState('');
  const [showRawText, setShowRawText] = useState(false);
  const [expandedQuoteId, setExpandedQuoteId] = useState<string | null>(null);
  const [feasibility, setFeasibility] = useState<FeasibilityAssessment | null>(null);

  // Inline editing state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<Partial<RequirementItem>>({});

  // Add requirement form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [showPortalModal, setShowPortalModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newExplanation, setNewExplanation] = useState('');
  const [newCategory, setNewCategory] = useState<RequirementItem['category']>('unclear');
  const [newEvidence, setNewEvidence] = useState('');
  const [newImpact, setNewImpact] = useState<ImpactLevel>('medium');
  const [newBucket, setNewBucket] = useState<ScopeBucket>('must_have');

  useEffect(() => {
    let active = true;
    getFeasibilityApi(activeBrief.id)
      .then((data) => {
        if (active) setFeasibility(data);
      })
      .catch(() => {
        // Offline or unconfigured fallback: Project Health continues using brief data
      });
    return () => {
      active = false;
    };
  }, [activeBrief.id]);

  const impactBreakdown = useMemo(
    () => buildImpactBreakdown(activeBrief.requirements),
    [activeBrief.requirements]
  );

  const scopeBreakdown = useMemo(
    () => buildScopeBreakdown(activeBrief.requirements),
    [activeBrief.requirements]
  );

  const dependencyOverview = useMemo(
    () => getDependencyOverview(activeBrief),
    [activeBrief]
  );

  const priorityAttention = useMemo(
    () => getPriorityAttentionItems(activeBrief, 5),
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

  const highImpactUnresolved = useMemo(
    () =>
      activeBrief.requirements.filter(
        (r) => r.impactLevel === 'high' && r.category !== 'confirmed'
      ),
    [activeBrief.requirements]
  );

  const filteredReqs = useMemo(() => {
    if (tab === 'risks') return [];
    const q = explorerSearch.trim().toLowerCase();
    return activeBrief.requirements.filter((r) => {
      if (tab !== 'all' && r.category !== tab) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.explanation.toLowerCase().includes(q) ||
        (r.sourceEvidence ?? '').toLowerCase().includes(q)
      );
    });
  }, [activeBrief.requirements, tab, explorerSearch]);

  const totalReqs = Math.max(1, activeBrief.requirements.length);
  const confirmedPct = Math.round((scores.confirmedCount / totalReqs) * 100);
  const unclearPct = Math.round((scores.unclearCount / totalReqs) * 100);
  const missingPct = Math.round((scores.missingCount / totalReqs) * 100);

  const jumpToExplorer = (targetTab: FilterTab, editReq?: RequirementItem) => {
    setTab(targetTab);
    if (editReq) {
      startEdit(editReq);
    }
    const el = document.getElementById('requirement-explorer');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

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
      showToast('Requirement title cannot be empty.', 'error');
      return;
    }
    if (editDraft.category === 'confirmed' && !editDraft.sourceEvidence?.trim()) {
      showToast(
        'Confirmed requirements require a supporting quote. Auto-classified as Unclear.',
        'warning'
      );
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
      showToast('Please provide a title and explanation.', 'error');
      return;
    }
    if (newCategory === 'confirmed' && !newEvidence.trim()) {
      showToast(
        'No quote provided — added as Unclear per evidence verification rule.',
        'warning'
      );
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

  return (
    <div className="space-y-6">
      {/* Hero Header */}
      <header className="rounded-3xl border border-white/80 bg-gradient-to-br from-white/65 via-[#f7f7ff]/48 to-[#eef0ff]/35 backdrop-blur-md shadow-[0_8px_30px_rgba(76,91,150,0.04)] px-6 py-5 sm:px-8 sm:py-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* Left Section: Project Status, Name, Client Name & Short Description */}
          <div className="lg:col-span-7 min-w-0 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="lime" dot>
                Project Insights
              </Badge>
              <BriefStatusBadge status={activeBrief.status} />
            </div>

            <div className="space-y-1.5">
              <h1 className="text-[26px] sm:text-[32px] font-semibold text-[#171b3c] tracking-tight leading-[1.15] break-words">
                {activeBrief.name}
              </h1>
              <div className="text-[13.5px] font-medium text-[#5148a9]">
                Client: <span className="text-[#414b70]">{activeBrief.clientName}</span>
              </div>
            </div>

            <p className="text-[14px] text-[#66708f] leading-relaxed max-w-xl">
              {activeBrief.projectContext?.trim()
                ? activeBrief.projectContext
                : 'Project intelligence, requirement clarity analytics, risk checks, and priority actions before build begins.'}
            </p>
          </div>

          {/* Right Section: Human-Centric Illustration + Bottom-Right Add Request CTA */}
          <div className="lg:col-span-5 flex flex-col items-center lg:items-end justify-between gap-3">
            <ProjectInsightsHeroIllustration />
            <Button
              variant="lime"
              size="md"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={() => {
                const opening = !showAddForm;
                setShowAddForm(opening);
                if (opening) {
                  window.setTimeout(() => {
                    document
                      .getElementById('add-request-drawer')
                      ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                  }, 60);
                }
              }}
              className="self-end"
            >
              Add Request
            </Button>
          </div>
        </div>
      </header>

      {/* A. Project Overview */}
      <section aria-label="Project overview">
        <Card
          padding="lg"
          className="bg-gradient-to-r from-white/92 via-[#f8f7ff]/90 to-[#f0eeff]/85 border border-[#dfe2fa] space-y-4"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
            {/* Readiness Score & Progress */}
            <div className="lg:col-span-5 space-y-2.5 lg:pr-5 lg:border-r lg:border-[#e3e6f8]">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wider text-[#6254c8]">
                  <Sparkles className="h-3.5 w-3.5 text-[#7769d8]" />
                  Project Readiness
                  <HelpTip
                    term="Project Readiness"
                    explanation="Measures how much of this project is clearly supported by client messages with open questions settled before development."
                  />
                </span>
                <span className="text-[26px] font-semibold text-[#171b3c] tabular-nums leading-none">
                  {scores.readinessScore}
                  <span className="text-[13px] font-medium text-[#66708f] ml-0.5">/100</span>
                </span>
              </div>

              <ScoreBar value={scores.readinessScore} height="md" />

              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#515a7c]">
                <span>
                  {scores.openDecisionsCount} open{' '}
                  {scores.openDecisionsCount === 1 ? 'decision' : 'decisions'} ·{' '}
                  {riskSummary.unresolved} active{' '}
                  {riskSummary.unresolved === 1 ? 'conflict' : 'conflicts'}
                </span>
                {activeBrief.requirements.length > 0 && (
                  <span className="font-medium text-[#171b3c] tabular-nums">
                    {activeBrief.requirements.length} requirements tracked
                  </span>
                )}
              </div>
            </div>

            {/* Confirmed / Unclear / Missing Progress Indicators */}
            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="rounded-xl bg-white/80 border border-[#d6eedf] px-3.5 py-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-[#117A40]">Confirmed</span>
                  <span className="text-[11.5px] font-semibold text-[#117A40] tabular-nums">
                    {activeBrief.requirements.length > 0 ? `${confirmedPct}%` : '0%'}
                  </span>
                </div>
                <div className="text-[22px] font-semibold text-[#171b3c] tabular-nums leading-none">
                  {scores.confirmedCount}
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#e4f3ea] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#18A957] transition-all duration-300"
                    style={{ width: `${activeBrief.requirements.length > 0 ? confirmedPct : 0}%` }}
                  />
                </div>
              </div>

              <div className="rounded-xl bg-white/80 border border-[#f4dfb7] px-3.5 py-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-[#9E6814]">Unclear</span>
                  <span className="text-[11.5px] font-semibold text-[#9E6814] tabular-nums">
                    {activeBrief.requirements.length > 0 ? `${unclearPct}%` : '0%'}
                  </span>
                </div>
                <div className="text-[22px] font-semibold text-[#171b3c] tabular-nums leading-none">
                  {scores.unclearCount}
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#faecd2] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#E6A23C] transition-all duration-300"
                    style={{ width: `${activeBrief.requirements.length > 0 ? unclearPct : 0}%` }}
                  />
                </div>
              </div>

              <div className="rounded-xl bg-white/80 border border-[#f2cbc8] px-3.5 py-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-[#A83834]">Missing</span>
                  <span className="text-[11.5px] font-semibold text-[#A83834] tabular-nums">
                    {activeBrief.requirements.length > 0 ? `${missingPct}%` : '0%'}
                  </span>
                </div>
                <div className="text-[22px] font-semibold text-[#171b3c] tabular-nums leading-none">
                  {scores.missingCount}
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#f8dfdd] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#D9534F] transition-all duration-300"
                    style={{ width: `${activeBrief.requirements.length > 0 ? missingPct : 0}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Compact Original Request Toggle & Project Constraints Bar */}
          <div className="pt-3 border-t border-[#e3e6f8] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3 text-[12px] text-[#515a7c]">
              {activeBrief.budgetRange && (
                <span className="inline-flex items-center gap-1.5">
                  <Wallet className="h-3.5 w-3.5 text-[#7769d8]" />
                  Budget: <strong className="text-[#171b3c]">{activeBrief.budgetRange}</strong>
                </span>
              )}
              {activeBrief.targetDeadline && (
                <span className="inline-flex items-center gap-1.5">
                  <CalendarClock className="h-3.5 w-3.5 text-[#7769d8]" />
                  Target: <strong className="text-[#171b3c]">{activeBrief.targetDeadline}</strong>
                </span>
              )}
              {!activeBrief.budgetRange && !activeBrief.targetDeadline && (
                <span>Review original client message or explore requirement breakdown below.</span>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowRawText((v) => !v)}
              className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#5148a9] hover:text-[#7769d8] cursor-pointer self-start sm:self-center"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>
                {showRawText
                  ? 'Hide Original Client Request'
                  : `View Original Client Request (${activeBrief.rawClientRequest.length} chars)`}
              </span>
              {showRawText ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          {showRawText && (
            <div className="rounded-xl bg-white/85 border border-[#dfe3f7] p-3.5 text-[13px] text-[#414b70] leading-relaxed whitespace-pre-wrap font-mono">
              {activeBrief.rawClientRequest}
            </div>
          )}
        </Card>
      </section>

      {/* B. Requirement Analytics (Donut + Grouped Bar Chart) */}
      <section aria-label="Requirement analytics" className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card padding="lg" className="lg:col-span-5 flex flex-col justify-between gap-4">
          <div>
            <h2 className="text-[17px] font-semibold text-[#171b3c]">Requirement Distribution</h2>
            <p className="text-[12.5px] text-[#66708f] mt-0.5">
              Share of confirmed, unclear, and missing requirements
            </p>
          </div>

          <RequirementDistributionChart
            confirmed={scores.confirmedCount}
            unclear={scores.unclearCount}
            missing={scores.missingCount}
            selectedCategory={tab}
            onSelectCategory={(cat) => setTab(cat)}
          />
        </Card>

        <Card padding="lg" className="lg:col-span-7 flex flex-col justify-between gap-4">
          <div>
            <h2 className="text-[17px] font-semibold text-[#171b3c]">
              Clarity by Impact &amp; Priority
            </h2>
            <p className="text-[12.5px] text-[#66708f] mt-0.5">
              Compare Confirmed vs. Unclear vs. Missing across impact levels or priority tiers
            </p>
          </div>

          <RequirementBreakdownBarChart
            impactData={impactBreakdown}
            scopeData={scopeBreakdown}
          />
        </Card>
      </section>

      {/* C. Project Health & D. Priority Attention */}
      <section
        aria-label="Project health and priority attention"
        className="grid grid-cols-1 lg:grid-cols-12 gap-5"
      >
        {/* C. Project Health */}
        <Card padding="lg" className="lg:col-span-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-[17px] font-semibold text-[#171b3c]">Project Health</h2>
                <p className="text-[12.5px] text-[#66708f] mt-0.5">
                  Feasibility, conflicts, dependencies, and high-impact gaps
                </p>
              </div>
              {feasibility && (
                <Badge tone={FEASIBILITY_BADGE[feasibility.status].tone} dot>
                  {FEASIBILITY_BADGE[feasibility.status].label}
                </Badge>
              )}
            </div>

            <div className="space-y-2.5">
              {/* 1. Feasibility & Contradiction Summary */}
              <div className="rounded-xl bg-white/75 border border-[#e3e7fa] p-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#171b3c]">
                    <ShieldAlert className="h-3.5 w-3.5 text-[#7769d8]" />
                    Feasibility &amp; Contradictions
                  </span>
                  <button
                    type="button"
                    onClick={() => jumpToExplorer('risks')}
                    className="text-[11.5px] font-semibold text-[#5148a9] hover:underline cursor-pointer"
                  >
                    {riskSummary.unresolved > 0
                      ? `Review ${riskSummary.unresolved} active`
                      : 'View log'}
                  </button>
                </div>
                <p className="text-[12.5px] text-[#515a7c] leading-relaxed">
                  {feasibility?.summary
                    ? feasibility.summary
                    : riskSummary.unresolved > 0
                    ? `${riskSummary.contradictions} contradiction(s) and ${riskSummary.scopeOrDependency} scope or dependency risk(s) need resolution.`
                    : 'No unresolved contradictions or scope conflicts detected in client notes.'}
                </p>
              </div>

              {/* 2. Budget & Deadline Risks */}
              <div className="rounded-xl bg-white/75 border border-[#e3e7fa] p-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#171b3c]">
                    <CalendarClock className="h-3.5 w-3.5 text-[#C8841E]" />
                    Budget &amp; Deadline Risks
                  </span>
                  <button
                    type="button"
                    onClick={() => navigate('/app/feasibility')}
                    className="text-[11.5px] font-semibold text-[#5148a9] hover:underline cursor-pointer"
                  >
                    Feasibility Checker →
                  </button>
                </div>

                {!budgetDeadlineSummary.hasBudgetOrDeadlineData ? (
                  <p className="text-[12.5px] text-[#66708f]">
                    No budget range or target deadline recorded for this project yet.
                  </p>
                ) : budgetDeadlineSummary.flaggedRisks.length > 0 ? (
                  <div className="space-y-1.5">
                    {budgetDeadlineSummary.flaggedRisks.slice(0, 2).map((item) => (
                      <div key={item.id} className="text-[12px] text-[#414b70]">
                        <span className="font-semibold text-[#A83834]">
                          {item.kind === 'budget' ? 'Budget' : 'Deadline'}:
                        </span>{' '}
                        {item.title}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[12.5px] text-[#515a7c]">
                    {[
                      budgetDeadlineSummary.budgetText
                        ? `Budget ${budgetDeadlineSummary.budgetText}`
                        : null,
                      budgetDeadlineSummary.deadlineText
                        ? `Deadline ${budgetDeadlineSummary.deadlineText}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}{' '}
                    — no budget or timeline conflicts flagged.
                  </p>
                )}
              </div>

              {/* 3. Dependency Overview */}
              <div className="rounded-xl bg-white/75 border border-[#e3e7fa] p-3.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#171b3c]">
                    <GitBranch className="h-3.5 w-3.5 text-[#5148a9]" />
                    Dependency Overview
                  </span>
                  <span className="text-[11.5px] font-medium text-[#66708f] tabular-nums">
                    {dependencyOverview.totalDependencyLinks}{' '}
                    {dependencyOverview.totalDependencyLinks === 1 ? 'link' : 'links'}
                  </span>
                </div>
                <p className="text-[12.5px] text-[#515a7c] leading-relaxed">
                  {dependencyOverview.linkedRequirementsCount > 0 ? (
                    <>
                      {dependencyOverview.linkedRequirementsCount} requirements share dependencies
                      {dependencyOverview.topHubTitle
                        ? ` (most connected: ${dependencyOverview.topHubTitle})`
                        : ''}
                      {dependencyOverview.blockingDecisionsCount > 0
                        ? ` · ${dependencyOverview.blockingDecisionsCount} open decisions block downstream items.`
                        : '.'}
                    </>
                  ) : (
                    'No cross-requirement dependencies recorded yet.'
                  )}
                </p>
              </div>

              {/* 4. High-Impact Unresolved Requirements */}
              <div className="rounded-xl bg-white/75 border border-[#e3e7fa] p-3.5 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[12.5px] font-semibold text-[#171b3c]">
                    High-Impact Unresolved
                  </div>
                  <div className="text-[12px] text-[#515a7c] mt-0.5">
                    {highImpactUnresolved.length === 0
                      ? 'All high-impact requirements are confirmed.'
                      : `${highImpactUnresolved.length} high-impact ${
                          highImpactUnresolved.length === 1 ? 'requirement needs' : 'requirements need'
                        } confirmation.`}
                  </div>
                </div>
                <Badge tone={highImpactUnresolved.length > 0 ? 'error' : 'success'}>
                  {highImpactUnresolved.length}
                </Badge>
              </div>
            </div>
          </div>
        </Card>

        {/* D. Priority Attention */}
        <Card padding="lg" className="lg:col-span-7 flex flex-col justify-between gap-4">
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[17px] font-semibold text-[#171b3c]">Priority Attention</h2>
                <p className="text-[12.5px] text-[#66708f] mt-0.5">
                  Top requirements to clarify or verify first based on impact and dependencies
                </p>
              </div>
              <Badge tone={priorityAttention.length > 0 ? 'warning' : 'success'}>
                {priorityAttention.length > 0
                  ? `${priorityAttention.length} prioritized`
                  : 'All settled'}
              </Badge>
            </div>

            {priorityAttention.length === 0 ? (
              <div className="rounded-xl bg-[#edf9f2]/85 border border-[#cdebd9] p-6 text-center space-y-2">
                <CheckCircle2 className="h-7 w-7 text-[#18A957] mx-auto" />
                <div className="text-[14px] font-semibold text-[#171b3c]">
                  All requirements are confirmed and verified
                </div>
                <p className="text-[12.5px] text-[#515a7c] max-w-md mx-auto">
                  No unclear or missing requirements remain for {activeBrief.name}. You can proceed to final review or client sign-off.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#e6e9f7] rounded-xl border border-[#e3e7fa] bg-white/75">
                {priorityAttention.map((item) => {
                  const req = item.requirement;
                  return (
                    <div
                      key={req.id}
                      className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-white/95 transition-colors first:rounded-t-xl last:rounded-b-xl"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge
                            tone={
                              req.category === 'missing'
                                ? 'error'
                                : req.category === 'unclear'
                                ? 'warning'
                                : 'neutral'
                            }
                            dot
                          >
                            {req.category.charAt(0).toUpperCase() + req.category.slice(1)}
                          </Badge>
                          <ImpactBadge level={req.impactLevel} />
                          {item.dependentCount > 0 && (
                            <span className="text-[11px] font-medium text-[#5148a9] bg-[#eef1ff] border border-[#dce1f7] px-1.5 py-0.5 rounded-md tabular-nums">
                              {item.dependentCount}{' '}
                              {item.dependentCount === 1 ? 'dependency' : 'dependencies'}
                            </span>
                          )}
                        </div>
                        <div className="text-[13.5px] font-semibold text-[#171b3c] leading-snug">
                          {req.title}
                        </div>
                        <p className="text-[12px] text-[#66708f] leading-relaxed">
                          {item.suggestedAction}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => jumpToExplorer(req.category, req)}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
                          onClick={() => navigate(item.actionRoute)}
                        >
                          {item.actionLabel}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-[#e6e9f7] flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#66708f]">
            <span>Need client input on multiple items at once?</span>
            <button
              type="button"
              onClick={() => setShowPortalModal(true)}
              className="font-semibold text-[#5148a9] hover:text-[#7769d8] hover:underline cursor-pointer"
            >
              Send Clarification Link →
            </button>
          </div>
        </Card>
      </section>

      {/* Add Requirement Drawer */}
      {showAddForm && (
        <div id="add-request-drawer">
          <Card padding="lg" className="!border-[#7769d8]/45">
          <h2 className="text-[16px] font-semibold text-[#171b3c] mb-3">Add Requirement Manually</h2>
          <form onSubmit={handleAddSubmit} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Requirement title"
                className="h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                required
              />
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as RequirementItem['category'])}
                className="h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
              >
                <option value="confirmed">Confirmed (Supported by Client Message)</option>
                <option value="unclear">Unclear</option>
                <option value="missing">Missing Information</option>
              </select>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={newImpact}
                  onChange={(e) => setNewImpact(e.target.value as ImpactLevel)}
                  className="h-9 px-2.5 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                >
                  <option value="high">High Impact</option>
                  <option value="medium">Medium Impact</option>
                  <option value="low">Low Impact</option>
                </select>
                <select
                  value={newBucket}
                  onChange={(e) => setNewBucket(e.target.value as ScopeBucket)}
                  className="h-9 px-2.5 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                >
                  <option value="must_have">Essential</option>
                  <option value="should_have">Important</option>
                  <option value="could_have">Nice to Have</option>
                  <option value="needs_clarification">Needs Discussion</option>
                </select>
              </div>
            </div>
            <textarea
              rows={2}
              value={newExplanation}
              onChange={(e) => setNewExplanation(e.target.value)}
              placeholder="Detailed explanation of what needs to be built or clarified..."
              className="w-full p-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
              required
            />
            <input
              type="text"
              value={newEvidence}
              onChange={(e) => setNewEvidence(e.target.value)}
              placeholder="Exact supporting quote from client text (required if Confirmed)"
              className="w-full h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setShowAddForm(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm">
                Save Requirement
              </Button>
            </div>
          </form>
        </Card>
        </div>
      )}

      {/* E. Requirement Explorer */}
      <section id="requirement-explorer" aria-label="Requirement explorer" className="space-y-4">
        <Card padding="none" className="overflow-hidden">
          <div className="p-5 border-b border-[#e6e9f7] space-y-3.5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="text-[17px] font-semibold text-[#171b3c]">Requirement Explorer</h2>
                <p className="text-[12.5px] text-[#66708f] mt-0.5">
                  Filter, edit, add, or resolve project requirements and contradictions
                </p>
              </div>

              {tab !== 'risks' && (
                <div className="relative w-full md:w-64">
                  <Search className="h-3.5 w-3.5 text-[#727b99] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={explorerSearch}
                    onChange={(e) => setExplorerSearch(e.target.value)}
                    placeholder="Filter requirements..."
                    className="w-full h-9 pl-8 pr-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[12.5px] text-[#171b3c] placeholder:text-[#727b99] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                  />
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'all', label: `All Requirements (${activeBrief.requirements.length})` },
                  { id: 'confirmed', label: `Confirmed (${scores.confirmedCount})` },
                  { id: 'unclear', label: `Unclear (${scores.unclearCount})` },
                  { id: 'missing', label: `Missing (${scores.missingCount})` },
                  { id: 'risks', label: `Contradictions & Risks (${activeBrief.risks.length})` },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`br-glass-btn px-3 py-1.5 rounded-xl text-[12.5px] font-medium cursor-pointer ${
                    tab === item.id
                      ? 'bg-gradient-to-r from-[#26264f] to-[#5148a9] text-white shadow-[0_6px_16px_rgba(81,72,169,0.22)]'
                      : 'bg-white/70 border border-white/90 text-[#414b70] hover:bg-white hover:text-[#171b3c]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {tab === 'risks' ? (
            <div className="p-5">
              {activeBrief.risks.length === 0 ? (
                <div className="rounded-xl bg-[#EAF7F0]/90 border border-[#BCE6CE] p-4 flex items-center gap-2.5 text-[13.5px] font-medium text-[#117A40]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  No contradictions or scope conflicts detected in this client request.
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {activeBrief.risks.map((risk) => (
                    <div
                      key={risk.id}
                      className={`rounded-2xl bg-white/80 border p-4 space-y-2.5 ${
                        risk.resolved ? 'border-[#e3e7fa] opacity-75' : 'border-[#F2C6C4]'
                      }`}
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
                              ? 'Resolved'
                              : risk.kind === 'contradiction'
                              ? 'Contradiction'
                              : risk.kind === 'scope_risk'
                              ? 'Scope Risk'
                              : 'Dependency'}
                          </Badge>
                          <ImpactBadge level={risk.severity} />
                        </div>
                        <Button
                          variant={risk.resolved ? 'secondary' : 'primary'}
                          size="sm"
                          onClick={() => void toggleRiskResolved(activeBrief.id, risk.id)}
                        >
                          {risk.resolved ? 'Reopen' : 'Mark Resolved'}
                        </Button>
                      </div>

                      <h3 className="text-[14.5px] font-semibold text-[#171b3c]">{risk.title}</h3>
                      <p className="text-[12.5px] text-[#414b70] leading-relaxed">
                        {risk.description}
                      </p>

                      {(risk.sourceEvidenceA || risk.sourceEvidenceB) && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2.5 border-t border-[#e6e9f7]">
                          {risk.sourceEvidenceA && (
                            <div className="rounded-xl bg-[#FBEEED] border border-[#F2C6C4] p-2.5">
                              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#A83834] mb-1">
                                Statement A
                              </div>
                              <p className="text-[12px] text-[#171b3c] italic">
                                &ldquo;{risk.sourceEvidenceA}&rdquo;
                              </p>
                            </div>
                          )}
                          {risk.sourceEvidenceB && (
                            <div className="rounded-xl bg-[#FDF5E8] border border-[#F4D9AC] p-2.5">
                              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#9E6814] mb-1">
                                Statement B (Conflict)
                              </div>
                              <p className="text-[12px] text-[#171b3c] italic">
                                &ldquo;{risk.sourceEvidenceB}&rdquo;
                              </p>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : filteredReqs.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<AlertTriangle className="h-5 w-5" />}
                title="No requirements match this view"
                description="Try switching filter tabs, clearing your search, or adding a requirement manually."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#e6e9f7] bg-[#f4f6ff]/75 text-[11px] font-semibold uppercase tracking-wider text-[#66708f]">
                    <th className="py-2.5 px-5">Requirement</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Impact</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Priority</th>
                    <th className="py-2.5 px-5 text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e6e9f7] text-[13px]">
                  {filteredReqs.map((req) => {
                    const isEditing = editingId === req.id;
                    const isQuoteOpen = expandedQuoteId === req.id;

                    if (isEditing) {
                      return (
                        <tr key={req.id} className="bg-[#f4f6ff]/90">
                          <td colSpan={5} className="p-4">
                            <div className="space-y-3">
                              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                <input
                                  type="text"
                                  value={editDraft.title ?? ''}
                                  onChange={(e) =>
                                    setEditDraft((prev) => ({ ...prev, title: e.target.value }))
                                  }
                                  className="h-9 px-3 rounded-xl bg-white border border-[#d6dbf3] text-[13.5px] font-medium text-[#171b3c] focus:outline-none focus:border-[#7769d8]"
                                />
                                <select
                                  value={editDraft.category ?? req.category}
                                  onChange={(e) =>
                                    setEditDraft((prev) => ({
                                      ...prev,
                                      category: e.target.value as RequirementItem['category'],
                                    }))
                                  }
                                  className="h-9 px-3 rounded-xl bg-white border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:border-[#7769d8]"
                                >
                                  <option value="confirmed">Confirmed</option>
                                  <option value="unclear">Unclear</option>
                                  <option value="missing">Missing</option>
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
                                    className="h-9 px-2.5 rounded-xl bg-white border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:border-[#7769d8]"
                                  >
                                    <option value="high">High</option>
                                    <option value="medium">Medium</option>
                                    <option value="low">Low</option>
                                  </select>
                                  <select
                                    value={editDraft.scopeBucket ?? req.scopeBucket}
                                    onChange={(e) =>
                                      setEditDraft((prev) => ({
                                        ...prev,
                                        scopeBucket: e.target.value as ScopeBucket,
                                      }))
                                    }
                                    className="h-9 px-2.5 rounded-xl bg-white border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:border-[#7769d8]"
                                  >
                                    <option value="must_have">Essential</option>
                                    <option value="should_have">Important</option>
                                    <option value="could_have">Nice to Have</option>
                                    <option value="needs_clarification">Needs Discussion</option>
                                  </select>
                                </div>
                              </div>

                              <textarea
                                rows={2}
                                value={editDraft.explanation ?? ''}
                                onChange={(e) =>
                                  setEditDraft((prev) => ({
                                    ...prev,
                                    explanation: e.target.value,
                                  }))
                                }
                                className="w-full p-2.5 rounded-xl bg-white border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:border-[#7769d8]"
                              />

                              <div>
                                <label className="block text-[11.5px] font-semibold text-[#66708f] mb-1">
                                  Original Client Message Quote (Required to Mark Confirmed)
                                </label>
                                <input
                                  type="text"
                                  value={editDraft.sourceEvidence ?? ''}
                                  onChange={(e) =>
                                    setEditDraft((prev) => ({
                                      ...prev,
                                      sourceEvidence: e.target.value,
                                    }))
                                  }
                                  placeholder="Exact phrase from client request..."
                                  className="w-full h-9 px-3 rounded-xl bg-white border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:border-[#7769d8]"
                                />
                              </div>

                              <div className="flex justify-end gap-2">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setEditingId(null)}
                                >
                                  Cancel
                                </Button>
                                <Button
                                  variant="primary"
                                  size="sm"
                                  onClick={() => void saveEdit(req.id)}
                                >
                                  Save Changes
                                </Button>
                              </div>
                            </div>
                          </td>
                        </tr>
                      );
                    }

                    return (
                      <React.Fragment key={req.id}>
                        <tr className="hover:bg-white/60 transition-colors align-top">
                          <td className="py-3.5 px-5 min-w-[260px]">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-[#171b3c]">{req.title}</span>
                              {req.evidenceSource === 'client_questionnaire' && (
                                <Badge tone="lime">Client Questionnaire</Badge>
                              )}
                            </div>
                            <p className="text-[12.5px] text-[#515a7c] mt-0.5 line-clamp-2 max-w-xl">
                              {req.explanation}
                            </p>
                          </td>

                          <td className="py-3.5 px-3 whitespace-nowrap">
                            <div className="flex flex-col items-start gap-1">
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
                                {req.category.charAt(0).toUpperCase() + req.category.slice(1)}
                              </Badge>
                              <VerificationBadge status={req.verificationStatus} />
                            </div>
                          </td>

                          <td className="py-3.5 px-3 whitespace-nowrap">
                            <ImpactBadge level={req.impactLevel} />
                          </td>

                          <td className="py-3.5 px-3 whitespace-nowrap">
                            <Badge tone="neutral">{SCOPE_BUCKET_LABELS[req.scopeBucket]}</Badge>
                          </td>

                          <td className="py-3.5 px-5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedQuoteId(isQuoteOpen ? null : req.id)
                                }
                                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                                  isQuoteOpen
                                    ? 'bg-[#eef1ff] text-[#5148a9]'
                                    : 'text-[#66708f] hover:text-[#171b3c] hover:bg-[#eef1ff]/70'
                                }`}
                                title={
                                  req.sourceEvidence
                                    ? 'Show client message quote'
                                    : 'View quote status'
                                }
                                aria-label="Toggle source quote"
                              >
                                <MessageSquareQuote className="h-4 w-4" />
                              </button>
                              <Button
                                variant="secondary"
                                size="sm"
                                leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                                onClick={() => startEdit(req)}
                              >
                                Edit
                              </Button>
                              <button
                                type="button"
                                onClick={() => void deleteRequirement(activeBrief.id, req.id)}
                                className="p-1.5 rounded-lg text-[#66708f] hover:text-[#D9534F] hover:bg-[#FBEEED] transition-colors cursor-pointer"
                                title="Delete requirement"
                                aria-label="Delete requirement"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>

                        {isQuoteOpen && (
                          <tr className="bg-[#f8f9ff]/90">
                            <td colSpan={5} className="px-5 py-2.5">
                              {req.sourceEvidence ? (
                                <div className="rounded-lg bg-white border-l-4 border-[#18A957] px-3 py-2 text-[12.5px] text-[#414b70]">
                                  <span className="font-semibold text-[#171b3c]">
                                    Original Client Message:{' '}
                                  </span>
                                  &ldquo;{req.sourceEvidence}&rdquo;
                                </div>
                              ) : (
                                <div className="rounded-lg bg-[#FBEEED] border-l-4 border-[#D9534F] px-3 py-2 text-[12.5px] text-[#A83834]">
                                  No matching quote found in client messages yet — needs client confirmation.
                                </div>
                              )}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </section>

      <GenerateQuestionnaireModal
        brief={activeBrief}
        isOpen={showPortalModal}
        onClose={() => setShowPortalModal(false)}
      />
    </div>
  );
}
