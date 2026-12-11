import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Compass,
  FileCheck2,
  FolderKanban,
  GitCompareArrows,
  Inbox,
  Layers,
  Plus,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import type { AppShellOutletContext } from '../components/layout/AppShell';
import {
  ReadinessComparisonChart,
  RequirementDistributionDonut,
  RequirementVerificationChart,
  type ProjectChartRow,
} from '../components/dashboard/DashboardCharts';
import {
  buildRecentActivity,
  formatActivityDate,
  getNextAction,
  type ActivityItem,
} from '../components/dashboard/dashboardUtils';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { HelpTip } from '../components/ui/HelpTip';
import { ScoreBar } from '../components/ui/ScoreBar';
import { BriefStatusBadge, ImpactBadge } from '../components/ui/StatusBadge';
import { useBriefStore } from '../hooks/briefContext';
import { listAllInvitationsApi } from '../services/api';
import type { BriefStatus, ClientInvitationSummary } from '../types/brief';
import { formatShortDate } from '../utils/scoring';

type StatusFilter = 'all' | BriefStatus;

function truncateLabel(name: string, maxLen = 16): string {
  const trimmed = name.trim();
  if (trimmed.length <= maxLen) return trimmed;
  return `${trimmed.slice(0, maxLen - 1).trimEnd()}…`;
}

function ActivityIcon({ kind }: { kind: ActivityItem['kind'] }) {
  switch (kind) {
    case 'client_response':
      return <Inbox className="h-3.5 w-3.5 text-[#18A957]" />;
    case 'invitation':
      return <Send className="h-3.5 w-3.5 text-[#7769d8]" />;
    case 'scenario':
      return <GitCompareArrows className="h-3.5 w-3.5 text-[#C8841E]" />;
    case 'project_updated':
      return <CheckCircle2 className="h-3.5 w-3.5 text-[#5148a9]" />;
    default:
      return <FolderKanban className="h-3.5 w-3.5 text-[#66708f]" />;
  }
}

export function OverviewPage() {
  const navigate = useNavigate();
  const { searchQuery, startProductTour } = useOutletContext<AppShellOutletContext>();
  const {
    briefs,
    activeBrief,
    setActiveBriefId,
    getScores,
    isLoading,
    resetDemoData,
  } = useBriefStore();

  const [invitations, setInvitations] = useState<ClientInvitationSummary[]>([]);
  const [activityModalOpen, setActivityModalOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [healthScope, setHealthScope] = useState<'active' | 'all'>('active');

  useEffect(() => {
    if (briefs.length === 0) return;
    let active = true;
    listAllInvitationsApi()
      .then((data) => {
        if (active) setInvitations(data);
      })
      .catch(() => {
        // Offline/fallback mode: activity feed still reflects project updates & scenarios
      });
    return () => {
      active = false;
    };
  }, [briefs.length]);

  useEffect(() => {
    if (!activityModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActivityModalOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [activityModalOpen]);

  const portfolioMetrics = useMemo(() => {
    const scored = briefs.map((b) => ({ brief: b, scores: getScores(b) }));
    const totalBriefs = briefs.length;
    const readyCount = scored.filter(
      ({ brief, scores }) => brief.status === 'ready' || scores.readinessScore >= 80
    ).length;
    const needClarificationCount = briefs.filter(
      (b) => b.status === 'needs_clarification'
    ).length;
    const inReviewCount = briefs.filter((b) => b.status === 'in_review').length;
    const totalOpenDecisions = scored.reduce((sum, s) => sum + s.scores.openDecisionsCount, 0);
    const highImpactOpen = scored.reduce((sum, s) => sum + s.scores.highImpactOpenCount, 0);
    const totalConfirmed = scored.reduce((sum, s) => sum + s.scores.confirmedCount, 0);
    const totalUnclear = scored.reduce((sum, s) => sum + s.scores.unclearCount, 0);
    const totalMissing = scored.reduce((sum, s) => sum + s.scores.missingCount, 0);
    const demoCount = briefs.filter((b) => b.isDemo).length;
    const userCount = totalBriefs - demoCount;

    return {
      scored,
      totalBriefs,
      readyCount,
      needClarificationCount,
      inReviewCount,
      totalOpenDecisions,
      highImpactOpen,
      totalConfirmed,
      totalUnclear,
      totalMissing,
      demoCount,
      userCount,
    };
  }, [briefs, getScores]);

  const chartRows = useMemo<ProjectChartRow[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    return portfolioMetrics.scored
      .filter(({ brief }) => {
        const matchesStatus = statusFilter === 'all' || brief.status === statusFilter;
        const matchesQuery =
          !q ||
          brief.name.toLowerCase().includes(q) ||
          brief.clientName.toLowerCase().includes(q);
        return matchesStatus && matchesQuery;
      })
      .map(({ brief, scores }) => ({
        id: brief.id,
        shortName: truncateLabel(brief.name, 15),
        fullName: brief.name,
        clientName: brief.clientName,
        status: brief.status,
        Confirmed: scores.confirmedCount,
        Unclear: scores.unclearCount,
        Missing: scores.missingCount,
        totalRequirements: scores.confirmedCount + scores.unclearCount + scores.missingCount,
        readiness: scores.readinessScore,
        openDecisions: scores.openDecisionsCount,
      }));
  }, [portfolioMetrics.scored, statusFilter, searchQuery]);

  const nextAction = useMemo(
    () => getNextAction(briefs, activeBrief?.id, searchQuery),
    [briefs, activeBrief?.id, searchQuery]
  );

  const allActivity = useMemo(
    () => buildRecentActivity(briefs, invitations, searchQuery),
    [briefs, invitations, searchQuery]
  );

  const activeScores = activeBrief ? getScores(activeBrief) : null;

  // Loading state while initial briefs are being fetched
  if (isLoading && briefs.length === 0) {
    return (
      <div className="space-y-5">
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-[24px] sm:text-[26px] font-semibold tracking-tight text-[#171b3c] leading-tight">
              Your workspace
            </h1>
            <p className="text-[13.5px] text-[#66708f] mt-0.5">
              Here&apos;s what needs your attention today.
            </p>
          </div>
        </section>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((idx) => (
            <Card key={idx} padding="md" className="h-28 animate-pulse bg-white/60">
              <div className="h-3 w-24 rounded bg-[#e3e7fa]" />
              <div className="h-7 w-12 rounded bg-[#dce1f7] mt-4" />
            </Card>
          ))}
        </div>
      </div>
    );
  }

  // Empty state when user has no projects yet
  if (!activeBrief || !activeScores) {
    return (
      <div className="space-y-5">
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-[24px] sm:text-[26px] font-semibold tracking-tight text-[#171b3c] leading-tight">
              Your workspace
            </h1>
            <p className="text-[13.5px] text-[#66708f] mt-0.5">
              Here&apos;s what needs your attention today.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="secondary"
              size="md"
              leftIcon={<Compass className="h-4 w-4 text-[#7769d8]" />}
              onClick={startProductTour}
            >
              Tour
            </Button>
            <Button
              variant="lime"
              size="md"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={() => navigate('/app/new')}
            >
              New Project
            </Button>
          </div>
        </section>

        <Card padding="lg" className="max-w-2xl space-y-4">
          <div className="flex items-center gap-3.5">
            <div className="h-11 w-11 rounded-xl bg-gradient-to-br from-[#ece9ff] to-[#dce2ff] border border-[#d6dbf5] text-[#5148a9] flex items-center justify-center shrink-0">
              <FolderKanban className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-[17px] font-semibold text-[#171b3c]">No projects yet</h2>
              <p className="text-[13px] text-[#66708f] mt-0.5">
                Start by pasting client emails, messages, or call notes, or load sample projects to explore BriefReady.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <Button
              variant="lime"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={() => navigate('/app/new')}
            >
              Create Your First Project
            </Button>
            <Button variant="secondary" onClick={() => void resetDemoData()}>
              Load Sample Projects
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  const healthCounts =
    healthScope === 'active'
      ? {
          confirmed: activeScores.confirmedCount,
          unclear: activeScores.unclearCount,
          missing: activeScores.missingCount,
        }
      : {
          confirmed: portfolioMetrics.totalConfirmed,
          unclear: portfolioMetrics.totalUnclear,
          missing: portfolioMetrics.totalMissing,
        };

  const totalHealthReqs = healthCounts.confirmed + healthCounts.unclear + healthCounts.missing;
  const confirmedPct =
    totalHealthReqs > 0 ? Math.round((healthCounts.confirmed / totalHealthReqs) * 100) : 0;
  const unclearPct =
    totalHealthReqs > 0 ? Math.round((healthCounts.unclear / totalHealthReqs) * 100) : 0;
  const missingPct =
    totalHealthReqs > 0 ? Math.max(0, 100 - confirmedPct - unclearPct) : 0;

  const attentionItemsCount =
    activeScores.openDecisionsCount +
    activeScores.unclearCount +
    activeScores.missingCount +
    activeScores.unresolvedRisksCount;

  const requirementSummaryText =
    totalHealthReqs === 0
      ? 'No requirements have been extracted yet.'
      : healthCounts.unclear + healthCounts.missing === 0
      ? `All ${healthCounts.confirmed} requirements are backed by clear client statements.`
      : `${healthCounts.unclear + healthCounts.missing} of ${totalHealthReqs} requirements need clarification or missing details before build.`;

  const recentPreview = allActivity.slice(0, 4);

  return (
    <div className="space-y-5">
      {/* A. Welcome Section */}
      <section className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-[24px] sm:text-[26px] font-semibold tracking-tight text-[#171b3c] leading-tight">
            Your workspace
          </h1>
          <p className="text-[13.5px] text-[#66708f] mt-0.5">
            Here&apos;s what needs your attention today.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="relative">
            <label htmlFor="dashboard-project-select" className="sr-only">
              Active project
            </label>
            <select
              id="dashboard-project-select"
              aria-label="Select active project"
              value={activeBrief.id}
              onChange={(e) => setActiveBriefId(e.target.value)}
              className="appearance-none h-9 pl-3 pr-8 rounded-xl bg-white/75 hover:bg-white border border-white/95 text-[13px] font-medium text-[#171b3c] shadow-[0_3px_12px_rgba(76,91,150,0.06)] focus:outline-none focus:border-[#7769d8] cursor-pointer max-w-[220px] truncate transition-colors"
            >
              {briefs.map((brief) => (
                <option key={brief.id} value={brief.id}>
                  {brief.name}
                </option>
              ))}
            </select>
            <ChevronDown className="h-3.5 w-3.5 text-[#66708f] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>

          <Button
            variant="secondary"
            size="md"
            leftIcon={<Compass className="h-4 w-4 text-[#7769d8]" />}
            onClick={startProductTour}
          >
            Tour
          </Button>

          <Button
            variant="lime"
            size="md"
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={() => navigate('/app/new')}
          >
            New Project
          </Button>
        </div>
      </section>

      {/* B. Your Next Action Banner */}
      <section aria-label="Your next action">
        {nextAction ? (
          <Card
            padding="md"
            className="border border-[#dad6fb]/95 bg-gradient-to-r from-white/92 via-[#f7f6ff]/90 to-[#eeecff]/88 shadow-[0_12px_32px_rgba(95,84,189,0.09)]"
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-wider text-[#6254c8]">
                    <Sparkles className="h-3.5 w-3.5 text-[#7769d8]" />
                    Your Next Action
                  </span>
                  <span className="text-[#c9cff0]">•</span>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-white/85 border border-[#dfe3f7] text-[11.5px] font-medium text-[#414b70] truncate max-w-[220px]">
                    {nextAction.briefName}
                  </span>
                  <ImpactBadge level={nextAction.impactLevel} />
                  {nextAction.dependentCount > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#eef1ff]/90 border border-[#d9dff7] text-[11.5px] font-medium text-[#414b70] tabular-nums">
                      <Layers className="h-3 w-3 text-[#7769d8]" />
                      {nextAction.dependentCount}{' '}
                      {nextAction.dependentCount === 1
                        ? 'dependent requirement'
                        : 'dependent requirements'}
                    </span>
                  )}
                </div>

                <h2 className="text-[17px] sm:text-[18px] font-semibold text-[#171b3c] leading-snug">
                  {nextAction.title}
                </h2>
                <p className="text-[13.5px] text-[#515a7c] leading-relaxed line-clamp-2 max-w-3xl">
                  {nextAction.explanation}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {nextAction.secondaryLabel && nextAction.secondaryRoute && (
                  <Button
                    variant="secondary"
                    size="md"
                    onClick={() => {
                      setActiveBriefId(nextAction.briefId);
                      navigate(nextAction.secondaryRoute!);
                    }}
                  >
                    {nextAction.secondaryLabel}
                  </Button>
                )}
                <Button
                  variant="lime"
                  size="md"
                  rightIcon={<ArrowRight className="h-4 w-4" />}
                  onClick={() => {
                    setActiveBriefId(nextAction.briefId);
                    navigate(nextAction.ctaRoute);
                  }}
                >
                  {nextAction.ctaLabel}
                </Button>
              </div>
            </div>
          </Card>
        ) : searchQuery.trim() ? (
          <Card padding="md">
            <div>
              <div className="text-[11.5px] font-semibold uppercase tracking-wider text-[#6254c8] mb-1">
                Your Next Action
              </div>
              <h2 className="text-[16px] font-semibold text-[#171b3c]">
                No pending actions match &ldquo;{searchQuery.trim()}&rdquo;
              </h2>
              <p className="text-[13px] text-[#66708f] mt-0.5">
                Clear the search filter to see your highest-priority project decisions.
              </p>
            </div>
          </Card>
        ) : (
          <Card
            padding="md"
            className="border border-[#cdebd9] bg-gradient-to-r from-white/92 via-[#f4fbf7]/90 to-[#ebf8f1]/88"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-wider text-[#117A40]">
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#18A957]" />
                    Your Next Action
                  </span>
                  <Badge tone="success" dot>
                    All clear
                  </Badge>
                </div>
                <h2 className="text-[17px] font-semibold text-[#171b3c]">
                  Everything is settled across your active projects
                </h2>
                <p className="text-[13.5px] text-[#515a7c]">
                  No open decisions or unclear requirements remain. Review your final project brief when you&apos;re ready to share.
                </p>
              </div>
              <Button
                variant="lime"
                size="md"
                rightIcon={<ArrowRight className="h-4 w-4" />}
                onClick={() => navigate('/app/final-brief')}
                className="shrink-0"
              >
                Review Final Brief
              </Button>
            </div>
          </Card>
        )}
      </section>

      {/* C. Four Overview Statistics Cards */}
      <section
        aria-label="Project overview statistics"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
      >
        <Card
          padding="md"
          className="bg-gradient-to-br from-white/92 to-[#eff1ff]/82 border border-white/95 flex flex-col justify-between gap-2.5 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_rgba(76,91,150,0.1)]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12.5px] font-medium text-[#515a7c]">Total Projects</span>
            <div className="h-8 w-8 rounded-xl bg-[#e9ecff] border border-[#d6dcfa] text-[#5148a9] flex items-center justify-center shrink-0">
              <FolderKanban className="h-4 w-4" />
            </div>
          </div>
          <div className="text-[26px] font-semibold tracking-tight leading-none text-[#171b3c] tabular-nums">
            {portfolioMetrics.totalBriefs}
          </div>
          <div className="text-[12px] text-[#66708f] pt-1.5 border-t border-[#e7eaf8]/90 truncate">
            {portfolioMetrics.demoCount > 0
              ? `${portfolioMetrics.userCount} custom · ${portfolioMetrics.demoCount} sample`
              : 'Active in your workspace'}
          </div>
        </Card>

        <Card
          padding="md"
          className="bg-gradient-to-br from-white/92 to-[#edf9f2]/82 border border-white/95 flex flex-col justify-between gap-2.5 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_rgba(76,91,150,0.1)]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12.5px] font-medium text-[#515a7c]">Ready to Build</span>
            <div className="h-8 w-8 rounded-xl bg-[#e4f5eb] border border-[#c3e9d3] text-[#18A957] flex items-center justify-center shrink-0">
              <FileCheck2 className="h-4 w-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-[26px] font-semibold tracking-tight leading-none text-[#171b3c] tabular-nums">
              {portfolioMetrics.readyCount}
            </span>
            <span className="text-[12.5px] font-medium text-[#66708f] tabular-nums">
              / {portfolioMetrics.totalBriefs}
            </span>
          </div>
          <div className="text-[12px] text-[#66708f] pt-1.5 border-t border-[#e1efe7] truncate">
            Clear scope &amp; high readiness
          </div>
        </Card>

        <Card
          padding="md"
          className="bg-gradient-to-br from-white/92 to-[#fef6ea]/82 border border-white/95 flex flex-col justify-between gap-2.5 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_rgba(76,91,150,0.1)]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12.5px] font-medium text-[#515a7c]">Need Clarification</span>
            <div className="h-8 w-8 rounded-xl bg-[#fdf2df] border border-[#f5d8a8] text-[#C8841E] flex items-center justify-center shrink-0">
              <AlertCircle className="h-4 w-4" />
            </div>
          </div>
          <div className="text-[26px] font-semibold tracking-tight leading-none text-[#171b3c] tabular-nums">
            {portfolioMetrics.needClarificationCount}
          </div>
          <div className="text-[12px] text-[#66708f] pt-1.5 border-t border-[#f3ead9] truncate">
            {portfolioMetrics.inReviewCount > 0
              ? `${portfolioMetrics.inReviewCount} additional in review`
              : 'Waiting on client details'}
          </div>
        </Card>

        <Card
          padding="md"
          className="bg-gradient-to-br from-white/92 to-[#f4f0ff]/84 border border-white/95 flex flex-col justify-between gap-2.5 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_rgba(76,91,150,0.1)]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[#515a7c]">
              <span>Open Decisions</span>
              <HelpTip
                term="Open Decisions"
                explanation="Choices that still need your client's confirmation before work begins, such as payment methods or delivery timelines."
                align="right"
              />
            </span>
            <div className="h-8 w-8 rounded-xl bg-[#efeaff] border border-[#d7ccfb] text-[#6857d3] flex items-center justify-center shrink-0">
              <Clock className="h-4 w-4" />
            </div>
          </div>
          <div className="text-[26px] font-semibold tracking-tight leading-none text-[#171b3c] tabular-nums">
            {portfolioMetrics.totalOpenDecisions}
          </div>
          <div className="text-[12px] text-[#66708f] pt-1.5 border-t border-[#e9e4fa] truncate">
            {portfolioMetrics.highImpactOpen > 0
              ? `${portfolioMetrics.highImpactOpen} high-impact to confirm`
              : 'No high-impact blockers'}
          </div>
        </Card>
      </section>

      {/* D. Main Analytical Section: Requirement Verification + Project Readiness Comparison */}
      <section aria-label="Portfolio analytics" className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* A. Requirement Verification Across Projects */}
        <Card padding="lg" className="lg:col-span-7 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div>
                <h2 className="text-[17px] font-semibold text-[#171b3c]">
                  Requirement Verification Across Projects
                </h2>
                <p className="text-[12.5px] text-[#66708f] mt-0.5">
                  Confirmed client statements compared with unclear notes and missing details
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1 shrink-0">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'ready', label: 'Ready' },
                    { id: 'in_review', label: 'In Review' },
                    { id: 'needs_clarification', label: 'Needs Discussion' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11.5px] font-medium transition-all cursor-pointer ${
                      statusFilter === tab.id
                        ? 'bg-gradient-to-r from-[#26264f] to-[#5148a9] text-white shadow-[0_4px_12px_rgba(81,72,169,0.22)]'
                        : 'bg-white/70 border border-[#dfe3f7] text-[#515a7c] hover:bg-white hover:text-[#171b3c]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <RequirementVerificationChart
              data={chartRows}
              activeBriefId={activeBrief.id}
              onSelectProject={setActiveBriefId}
            />
          </div>

          <div className="pt-3 border-t border-[#e6e9f7] flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#66708f]">
            <span>Click any project bar to focus it across the dashboard.</span>
            <button
              type="button"
              onClick={() => navigate('/app/evidence')}
              className="font-semibold text-[#5148a9] hover:text-[#7769d8] hover:underline cursor-pointer"
            >
              Inspect Requirement Sources →
            </button>
          </div>
        </Card>

        {/* B. Project Readiness Comparison */}
        <Card padding="lg" className="lg:col-span-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5">
                  <h2 className="text-[17px] font-semibold text-[#171b3c]">
                    Project Readiness Comparison
                  </h2>
                  <HelpTip
                    term="Project Readiness vs. Build Progress"
                    explanation="Measures how clearly scoped and agreed the brief is before work begins (0–100). It is not a coding or delivery completion percentage."
                    align="right"
                  />
                </span>
              </div>
              <p className="text-[12.5px] text-[#66708f] mt-0.5">
                Pre-build brief clarity score (0–100) — distinct from development completion
              </p>
            </div>

            <ReadinessComparisonChart
              data={chartRows}
              activeBriefId={activeBrief.id}
              onSelectProject={setActiveBriefId}
            />
          </div>

          <div className="pt-3 border-t border-[#e6e9f7] flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#66708f]">
            <span className="truncate">
              Focused: <strong className="font-medium text-[#171b3c]">{activeBrief.name}</strong>
            </span>
            <button
              type="button"
              onClick={() => navigate('/app/health-check')}
              className="font-semibold text-[#5148a9] hover:text-[#7769d8] hover:underline cursor-pointer shrink-0"
            >
              Readiness Check →
            </button>
          </div>
        </Card>
      </section>

      {/* E. Active Project & Requirement Health + Distribution */}
      <section aria-label="Active project and requirement health" className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Active Project Card */}
        <Card padding="lg" className="lg:col-span-5 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-semibold uppercase tracking-wider text-[#7267c8]">
                Active Project
              </span>
              <BriefStatusBadge status={activeBrief.status} />
            </div>

            <div>
              <h2 className="text-[18px] font-semibold text-[#171b3c] leading-snug">
                {activeBrief.name}
              </h2>
              <p className="text-[12.5px] text-[#66708f] mt-1">
                {activeBrief.clientName} · Updated {formatShortDate(activeBrief.updatedAt)}
              </p>
            </div>

            <div className="rounded-xl bg-[#f4f6ff]/90 border border-[#e3e7fa] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#414b70]">
                  <span>Project Readiness</span>
                  <HelpTip
                    term="Project Readiness"
                    explanation="Shows how much of this project is clearly supported by client messages with open questions answered."
                  />
                </span>
                <span className="text-[20px] font-semibold text-[#171b3c] tabular-nums leading-none">
                  {activeScores.readinessScore}%
                </span>
              </div>
              <ScoreBar value={activeScores.readinessScore} height="md" />
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl bg-white/70 border border-[#e6e9f7] px-3.5 py-2.5">
              <div className="min-w-0">
                <div className="text-[13px] font-semibold text-[#171b3c] tabular-nums">
                  {attentionItemsCount} {attentionItemsCount === 1 ? 'item' : 'items'} requiring attention
                </div>
                <div className="text-[11.5px] text-[#66708f] truncate">
                  {attentionItemsCount === 0
                    ? 'Ready for final review'
                    : `${activeScores.openDecisionsCount} open decisions · ${
                        activeScores.unclearCount + activeScores.missingCount
                      } unclear or missing`}
                </div>
              </div>
              {attentionItemsCount > 0 ? (
                <Badge tone="warning">Action needed</Badge>
              ) : (
                <Badge tone="success">Clear</Badge>
              )}
            </div>
          </div>

          <Button
            variant="lime"
            size="md"
            rightIcon={<ArrowRight className="h-4 w-4" />}
            onClick={() => navigate('/app/analysis')}
            className="w-full"
          >
            Open Project Workspace
          </Button>
        </Card>

        {/* Requirement Health & Distribution Card */}
        <Card padding="lg" className="lg:col-span-7 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5">
                <span className="text-[12px] font-semibold uppercase tracking-wider text-[#7267c8]">
                  Requirement Health
                </span>
                <HelpTip
                  term="Requirement Health"
                  explanation="Breaks down how many requirements are confirmed by client quotes versus unclear or missing details."
                />
              </span>

              <div
                className="inline-flex items-center rounded-lg bg-[#eef1ff]/90 border border-[#dce1f7] p-0.5 text-[11.5px]"
                role="group"
                aria-label="Requirement distribution scope"
              >
                <button
                  type="button"
                  onClick={() => setHealthScope('active')}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                    healthScope === 'active'
                      ? 'bg-white text-[#171b3c] shadow-[0_1px_4px_rgba(76,91,150,0.12)]'
                      : 'text-[#66708f] hover:text-[#171b3c]'
                  }`}
                >
                  Active Project
                </button>
                <button
                  type="button"
                  onClick={() => setHealthScope('all')}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                    healthScope === 'all'
                      ? 'bg-white text-[#171b3c] shadow-[0_1px_4px_rgba(76,91,150,0.12)]'
                      : 'text-[#66708f] hover:text-[#171b3c]'
                  }`}
                >
                  All Projects
                </button>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-6">
              {/* C. Requirement Distribution Donut Chart */}
              <RequirementDistributionDonut
                confirmed={healthCounts.confirmed}
                unclear={healthCounts.unclear}
                missing={healthCounts.missing}
              />

              {/* Legend, Percentages & Segmented Status Bar */}
              <div className="flex-1 w-full space-y-3.5">
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-xl bg-[#edf9f2]/88 border border-[#cdebd9] px-3 py-2">
                    <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-[#117A40]">
                      <span className="h-2 w-2 rounded-full bg-[#18A957] shrink-0" />
                      <span>Confirmed</span>
                    </div>
                    <div className="flex items-baseline justify-between gap-1 mt-1">
                      <span className="text-[20px] font-semibold text-[#171b3c] tabular-nums leading-none">
                        {healthCounts.confirmed}
                      </span>
                      <span className="text-[11px] font-medium text-[#117A40] tabular-nums">
                        {confirmedPct}%
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#fef6ea]/88 border border-[#f5dfb8] px-3 py-2">
                    <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-[#9E6814]">
                      <span className="h-2 w-2 rounded-full bg-[#E6A23C] shrink-0" />
                      <span>Unclear</span>
                    </div>
                    <div className="flex items-baseline justify-between gap-1 mt-1">
                      <span className="text-[20px] font-semibold text-[#171b3c] tabular-nums leading-none">
                        {healthCounts.unclear}
                      </span>
                      <span className="text-[11px] font-medium text-[#9E6814] tabular-nums">
                        {unclearPct}%
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#fdf0ef]/88 border border-[#f5ccc9] px-3 py-2">
                    <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-[#A83834]">
                      <span className="h-2 w-2 rounded-full bg-[#D9534F] shrink-0" />
                      <span>Missing</span>
                    </div>
                    <div className="flex items-baseline justify-between gap-1 mt-1">
                      <span className="text-[20px] font-semibold text-[#171b3c] tabular-nums leading-none">
                        {healthCounts.missing}
                      </span>
                      <span className="text-[11px] font-medium text-[#A83834] tabular-nums">
                        {missingPct}%
                      </span>
                    </div>
                  </div>
                </div>

                {/* Compact Horizontal Segmented Status Bar */}
                <div
                  className="h-2.5 w-full rounded-full bg-[#e6e9f8] overflow-hidden flex gap-0.5 p-0.5"
                  role="img"
                  aria-label={`Confirmed ${confirmedPct}%, Unclear ${unclearPct}%, Missing ${missingPct}%`}
                >
                  {totalHealthReqs > 0 ? (
                    <>
                      {healthCounts.confirmed > 0 && (
                        <div
                          className="h-full rounded-full bg-[#18A957] transition-all duration-300"
                          style={{ width: `${(healthCounts.confirmed / totalHealthReqs) * 100}%` }}
                          title={`Confirmed: ${healthCounts.confirmed} (${confirmedPct}%)`}
                        />
                      )}
                      {healthCounts.unclear > 0 && (
                        <div
                          className="h-full rounded-full bg-[#E6A23C] transition-all duration-300"
                          style={{ width: `${(healthCounts.unclear / totalHealthReqs) * 100}%` }}
                          title={`Unclear: ${healthCounts.unclear} (${unclearPct}%)`}
                        />
                      )}
                      {healthCounts.missing > 0 && (
                        <div
                          className="h-full rounded-full bg-[#D9534F] transition-all duration-300"
                          style={{ width: `${(healthCounts.missing / totalHealthReqs) * 100}%` }}
                          title={`Missing: ${healthCounts.missing} (${missingPct}%)`}
                        />
                      )}
                    </>
                  ) : null}
                </div>

                <p className="text-[12.5px] text-[#515a7c] leading-relaxed">
                  {requirementSummaryText}
                </p>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-[#e6e9f7] flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12px] text-[#66708f]">
              {healthScope === 'active' ? `Scope: ${activeBrief.name}` : `Scope: All ${briefs.length} projects`}
            </span>
            <Button
              variant="secondary"
              size="sm"
              rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
              onClick={() => navigate('/app/analysis')}
            >
              View Requirement Breakdown
            </Button>
          </div>
        </Card>
      </section>

      {/* F. Recent Activity Compact Timeline */}
      <section aria-label="Recent activity">
        <Card padding="lg" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="text-[12px] font-semibold uppercase tracking-wider text-[#7267c8]">
                Recent Activity
              </span>
              {allActivity.length > 0 && (
                <Badge tone="neutral">{allActivity.length} updates</Badge>
              )}
            </div>
            <div className="flex items-center gap-4 text-[12.5px]">
              {allActivity.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActivityModalOpen(true)}
                  className="font-semibold text-[#5148a9] hover:text-[#7769d8] hover:underline cursor-pointer"
                >
                  View All
                </button>
              )}
              <button
                type="button"
                onClick={() => navigate('/app/briefs')}
                className="font-medium text-[#66708f] hover:text-[#171b3c] cursor-pointer"
              >
                All Projects →
              </button>
            </div>
          </div>

          {recentPreview.length === 0 ? (
            <div className="rounded-xl bg-[#f4f6ff]/70 border border-[#e6e9f7] px-4 py-6 text-center">
              <div className="h-9 w-9 rounded-xl bg-white border border-[#dfe3f7] text-[#7769d8] flex items-center justify-center mx-auto mb-2">
                <Activity className="h-4 w-4" />
              </div>
              <div className="text-[13.5px] font-semibold text-[#171b3c]">
                {searchQuery.trim() ? 'No matching activity' : 'No recent activity yet'}
              </div>
              <p className="text-[12px] text-[#66708f] mt-1">
                {searchQuery.trim()
                  ? 'Try clearing your search query to see project updates.'
                  : 'Project updates, scope changes, and client responses will appear here.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {recentPreview.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveBriefId(item.briefId);
                    navigate(item.route);
                  }}
                  className="flex items-center justify-between gap-3 rounded-xl bg-white/65 hover:bg-white border border-[#e6e9f7] hover:border-[#cfc9f9] px-3.5 py-2.5 text-left group shadow-[0_2px_8px_rgba(76,91,150,0.03)] hover:shadow-[0_6px_18px_rgba(95,84,189,0.09)] transition-all cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-8 w-8 rounded-lg bg-[#f2f4ff] border border-[#e1e5f7] flex items-center justify-center shrink-0">
                      <ActivityIcon kind={item.kind} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-[#171b3c] group-hover:text-[#5148a9] truncate transition-colors">
                        {item.title}
                      </div>
                      <div className="text-[11.5px] text-[#66708f] truncate">
                        <span className="font-medium text-[#414b70]">{item.briefName}</span> · {item.detail}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[11px] text-[#727b99] whitespace-nowrap">
                      {formatActivityDate(item.timestamp)}
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 text-[#9ba3c4] group-hover:text-[#5148a9] transition-colors" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </Card>
      </section>

      {/* Full Activity Modal */}
      {activityModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#171b3c]/35 backdrop-blur-xs"
          onClick={() => setActivityModalOpen(false)}
        >
          <div className="w-full max-w-xl" onClick={(e) => e.stopPropagation()}>
            <Card
              padding="none"
              className="w-full max-h-[80vh] flex flex-col overflow-hidden bg-white/95"
            >
              <div className="px-5 py-4 border-b border-[#e6e9f7] flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-[16px] font-semibold text-[#171b3c]">Recent Activity</h2>
                  <p className="text-[12px] text-[#66708f]">
                    Latest updates across your projects and client invitations
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActivityModalOpen(false)}
                  aria-label="Close activity list"
                  className="p-1.5 rounded-lg text-[#66708f] hover:text-[#171b3c] hover:bg-[#eef1ff] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="overflow-y-auto divide-y divide-[#e8ebf8] p-2">
                {allActivity.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActivityModalOpen(false);
                      setActiveBriefId(item.briefId);
                      navigate(item.route);
                    }}
                    className="w-full px-3 py-3 flex items-start justify-between gap-3 text-left rounded-xl hover:bg-[#f4f6ff] transition-colors cursor-pointer"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="h-8 w-8 rounded-lg bg-[#f2f4ff] border border-[#e1e5f7] flex items-center justify-center shrink-0 mt-0.5">
                        <ActivityIcon kind={item.kind} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-medium text-[#171b3c]">
                          {item.title}
                        </div>
                        <div className="text-[12px] text-[#66708f] mt-0.5">
                          <span className="font-medium text-[#414b70]">{item.briefName}</span> ·{' '}
                          {item.detail}
                        </div>
                      </div>
                    </div>
                    <span className="text-[11.5px] text-[#727b99] whitespace-nowrap shrink-0 mt-0.5">
                      {formatActivityDate(item.timestamp)}
                    </span>
                  </button>
                ))}
              </div>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
