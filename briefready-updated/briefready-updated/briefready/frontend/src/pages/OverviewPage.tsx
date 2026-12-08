import { useMemo, useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Compass,
  FileCheck2,
  FolderKanban,
  GitCompareArrows,
  HelpCircle,
  Plus,
  Sparkles,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AppShellOutletContext } from '../components/layout/AppShell';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { MetricCard } from '../components/ui/MetricCard';
import { ScoreBar } from '../components/ui/ScoreBar';
import { BriefStatusBadge, ImpactBadge } from '../components/ui/StatusBadge';
import { HelpTip } from '../components/ui/HelpTip';
import { useAuth } from '../hooks/authContext';
import { useBriefStore } from '../hooks/briefContext';
import type { BriefStatus } from '../types/brief';
import { formatShortDate } from '../utils/scoring';

type StatusFilter = 'all' | BriefStatus;

export function OverviewPage() {
  const navigate = useNavigate();
  const { searchQuery, startProductTour } = useOutletContext<AppShellOutletContext>();
  const { freelancer, profile } = useAuth();
  const {
    briefs,
    activeBrief,
    setActiveBriefId,
    getScores,
    resolveDecision,
    resetDemoData,
  } = useBriefStore();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const firstName =
    (profile?.fullName || freelancer?.fullName || '').trim().split(' ')[0] || 'there';

  const portfolioMetrics = useMemo(() => {
    const scored = briefs.map((b) => ({ brief: b, scores: getScores(b) }));
    const totalBriefs = briefs.length;
    const readyCount = scored.filter(
      ({ brief, scores }) => brief.status === 'ready' || scores.readinessScore >= 80
    ).length;
    const totalOpenDecisions = scored.reduce((sum, s) => sum + s.scores.openDecisionsCount, 0);
    const highImpactOpen = scored.reduce((sum, s) => sum + s.scores.highImpactOpenCount, 0);
    const avgReadiness = Math.round(
      scored.reduce((sum, s) => sum + s.scores.readinessScore, 0) / Math.max(1, scored.length)
    );
    const avgDebt = Math.round(
      scored.reduce((sum, s) => sum + s.scores.assumptionDebtScore, 0) / Math.max(1, scored.length)
    );
    const demoCount = briefs.filter((b) => b.isDemo).length;
    const userCount = totalBriefs - demoCount;

    return {
      scored,
      totalBriefs,
      readyCount,
      totalOpenDecisions,
      highImpactOpen,
      avgReadiness,
      avgDebt,
      demoCount,
      userCount,
    };
  }, [briefs, getScores]);

  const chartData = useMemo(() => {
    return portfolioMetrics.scored.map(({ brief, scores }) => ({
      id: brief.id,
      name: brief.name.split(' ').slice(0, 2).join(' '),
      fullName: brief.name,
      Confirmed: scores.confirmedCount,
      Unclear: scores.unclearCount,
      Missing: scores.missingCount,
      readiness: scores.readinessScore,
    }));
  }, [portfolioMetrics.scored]);

  const filteredBriefs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return portfolioMetrics.scored.filter(({ brief }) => {
      const matchesStatus = statusFilter === 'all' || brief.status === statusFilter;
      const matchesQuery =
        !q ||
        brief.name.toLowerCase().includes(q) ||
        brief.clientName.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [portfolioMetrics.scored, statusFilter, searchQuery]);

  const decisionInbox = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const impactRank = { high: 0, medium: 1, low: 2 } as const;
    return briefs
      .flatMap((brief) =>
        brief.decisions
          .filter((d) => d.status === 'open')
          .map((decision) => ({ brief, decision }))
      )
      .filter(({ brief, decision }) => {
        if (!q) return true;
        return (
          decision.title.toLowerCase().includes(q) ||
          brief.name.toLowerCase().includes(q) ||
          decision.affectedComponent.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const diff = impactRank[a.decision.impactLevel] - impactRank[b.decision.impactLevel];
        if (diff !== 0) return diff;
        return b.decision.dependencyCount - a.decision.dependencyCount;
      });
  }, [briefs, searchQuery]);

  const activeScores = activeBrief ? getScores(activeBrief) : null;
  const topActiveRisk = activeBrief
    ? activeBrief.risks.find((r) => !r.resolved) ?? activeBrief.risks[0]
    : undefined;

  if (!activeBrief || !activeScores) {
    return (
      <div className="space-y-6">
        <section className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <span className="text-[12px] font-semibold uppercase tracking-wider text-[#7267c8]">
                Dashboard
              </span>
              <span className="text-[#c4cbed]">•</span>
              <span className="text-[12px] font-medium text-[#66708f]">Clarity Before Code</span>
            </div>
            <h1 className="text-[28px] sm:text-[32px] font-semibold tracking-tight text-[#171b3c] leading-tight">
              Welcome, {firstName}
            </h1>
            <p className="text-[14.5px] text-[#66708f] mt-1 max-w-2xl">
              Your freelancer workspace is ready. Start a project from client notes or load sample projects to explore.
            </p>
          </div>
        </section>

        <Card padding="lg" className="max-w-2xl space-y-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-[#26264f] to-[#5148a9] text-[#dcd7ff] flex items-center justify-center shadow-[0_6px_16px_rgba(81,72,169,0.22)]">
              <FolderKanban className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-[17px] font-semibold text-[#171b3c]">No projects yet</h2>
              <p className="text-[13px] text-[#66708f]">
                Start by pasting client emails, messages, or call notes, or load sample projects to explore BriefReady.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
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

  return (
    <div className="space-y-6">
      {/* Welcome Header */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1.5">
            <span className="text-[12px] font-semibold uppercase tracking-wider text-[#7267c8]">
              Dashboard
            </span>
            <span className="text-[#c4cbed]">•</span>
            <span className="text-[12px] font-medium text-[#66708f]">Clarity Before Code</span>
          </div>
          <h1 className="text-[28px] sm:text-[32px] font-semibold tracking-tight text-[#171b3c] leading-tight">
            Welcome back, {firstName}
          </h1>
          <p className="text-[14.5px] text-[#66708f] mt-1 max-w-2xl">
            Review requirements supported by client messages, resolve open decisions, and prepare a clear project plan before work begins.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Button
            variant="secondary"
            size="md"
            leftIcon={<GitCompareArrows className="h-4 w-4 text-[#7769d8]" />}
            onClick={() => navigate('/app/time-machine')}
          >
            Change Tracker
          </Button>
          <Button
            variant="primary"
            size="md"
            leftIcon={<Plus className="h-4 w-4 text-[#b5aeff]" />}
            onClick={() => navigate('/app/new')}
          >
            New Project
          </Button>
        </div>
      </section>

      {/* Gentle Freelancer Orientation Strip */}
      <div className="rounded-2xl bg-white/55 backdrop-blur-md border border-white/85 shadow-[0_6px_20px_rgba(76,91,150,0.05)] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-2.5">
          <Compass className="h-4 w-4 text-[#7769d8] shrink-0 mt-0.5 sm:mt-0" />
          <p className="text-[13px] text-[#414b70]">
            <span className="font-semibold text-[#171b3c]">What to do next:</span>{' '}
            Confirm unclear requirements under <span className="font-medium text-[#171b3c]">Project Insights</span> and resolve open questions with your client before sharing the Final Project Brief.
          </p>
        </div>
        <button
          type="button"
          onClick={startProductTour}
          className="text-[12.5px] font-semibold text-[#5148a9] hover:text-[#7769d8] hover:underline whitespace-nowrap self-start sm:self-center cursor-pointer"
        >
          Replay Product Tour →
        </button>
      </div>

      {/* Top 4 Clean KPI Cards */}
      <section aria-label="Key project metrics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          label="Total Projects"
          value={portfolioMetrics.totalBriefs}
          subtitle={`${portfolioMetrics.demoCount} sample · ${portfolioMetrics.userCount} custom`}
          icon={<FolderKanban className="h-4 w-4" />}
        />

        <MetricCard
          label="Ready-to-Build Projects"
          value={portfolioMetrics.readyCount}
          unit={`/ ${portfolioMetrics.totalBriefs}`}
          subtitle="Readiness 80%+ & open items cleared"
          accent="success"
          icon={<FileCheck2 className="h-4 w-4" />}
        />

        <MetricCard
          label="Decisions Awaiting Confirmation"
          value={portfolioMetrics.totalOpenDecisions}
          subtitle={`${portfolioMetrics.highImpactOpen} high-impact items to confirm`}
          accent={portfolioMetrics.highImpactOpen > 0 ? 'warning' : 'success'}
          icon={<Clock className="h-4 w-4" />}
          badge={
            <HelpTip
              term="Open Decisions"
              explanation="Choices that still need your client's confirmation before work begins, such as payment methods or delivery dates."
            />
          }
        />

        <MetricCard
          label="Project Readiness"
          value={portfolioMetrics.avgReadiness}
          unit="/ 100"
          subtitle="Average across active projects"
          accent="lime"
          icon={<Sparkles className="h-4 w-4" />}
          badge={
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#18A957] tabular-nums">
              {portfolioMetrics.avgReadiness >= 75 ? 'Healthy' : 'Needs Review'}
              <HelpTip
                term="Project Readiness"
                explanation="Shows how much of your project is clearly backed by client messages with open questions answered."
                align="right"
              />
            </span>
          }
        />
      </section>

      {/* Main Analytical Row: Chart (7 cols) + Active Brief Dark Surface Card (5 cols) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card padding="lg" className="lg:col-span-7 flex flex-col justify-between">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
            <div>
              <h2 className="text-[17px] font-semibold text-[#171b3c]">
                Requirement Verification Across Projects
              </h2>
              <p className="text-[13px] text-[#66708f] mt-0.5">
                Confirmed client statements vs. unclear clauses and missing prerequisites
              </p>
            </div>
            <div className="flex items-center gap-3 text-[12px] text-[#66708f]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#18A957]" />
                Confirmed
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#E6A23C]" />
                Unclear
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#D9534F]" />
                Missing
              </span>
            </div>
          </div>

          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
                barCategoryGap="26%"
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e6e9f7" />
                <XAxis
                  dataKey="name"
                  tick={{ fill: '#66708f', fontSize: 12 }}
                  axisLine={{ stroke: '#d4daf2' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: '#66708f', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(232, 236, 255, 0.65)' }}
                  contentStyle={{
                    backgroundColor: '#1a1e42',
                    border: '1px solid rgba(142, 130, 233, 0.35)',
                    borderRadius: '12px',
                    color: '#FFFFFF',
                    fontSize: '12.5px',
                  }}
                  labelFormatter={(_, payload) => payload?.[0]?.payload?.fullName ?? ''}
                />
                <Bar dataKey="Confirmed" stackId="req" fill="#18A957" radius={[0, 0, 0, 0]} />
                <Bar dataKey="Unclear" stackId="req" fill="#E6A23C" radius={[0, 0, 0, 0]} />
                <Bar dataKey="Missing" stackId="req" fill="#D9534F" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-4 pt-3.5 border-t border-[#e6e9f7] flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#66708f]">
            <span>
              Confirmed items stay linked to exact original client messages so nothing gets assumed.
            </span>
            <button
              type="button"
              onClick={() => navigate('/app/evidence')}
              className="font-semibold text-[#5148a9] hover:text-[#7769d8] hover:underline cursor-pointer"
            >
              Inspect Requirement Sources →
            </button>
          </div>
        </Card>

        {/* Active Focus Project Card (Deep Indigo Glass) */}
        <Card dark padding="lg" className="lg:col-span-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-4">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 border border-white/15 text-[#c8c4f5] text-[11.5px] font-semibold tracking-wide uppercase">
                Active Focus Project
              </span>
              <span className="text-[12px] text-[#b4bce0]">{activeBrief.clientName}</span>
            </div>

            <h2 className="text-[20px] font-semibold text-white leading-snug">
              {activeBrief.name}
            </h2>
            <p className="text-[13px] text-[#c3cae8] mt-1 line-clamp-2">
              {activeBrief.projectContext || activeBrief.finalBrief.projectOverview}
            </p>

            {/* Dual Readiness vs Open Decisions Readout */}
            <div className="grid grid-cols-2 gap-3 mt-5">
              <div className="rounded-xl bg-white/7 border border-white/12 p-3.5">
                <div className="text-[11.5px] text-[#b4bce0] font-medium">Project Readiness</div>
                <div className="text-[26px] font-semibold text-white tabular-nums mt-1 leading-none">
                  {activeScores.readinessScore}
                  <span className="text-[13px] font-normal text-[#b4bce0] ml-1">/ 100</span>
                </div>
                <div className="text-[11.5px] text-[#5ce096] mt-1.5">
                  {activeScores.confirmedCount} supported requirements
                </div>
              </div>

              <div className="rounded-xl bg-white/7 border border-white/12 p-3.5">
                <div className="text-[11.5px] text-[#b4bce0] font-medium">Open Decisions</div>
                <div className="text-[26px] font-semibold text-[#c5beff] tabular-nums mt-1 leading-none">
                  {activeScores.openDecisionsCount}
                  <span className="text-[13px] font-normal text-[#b4bce0] ml-1">open</span>
                </div>
                <div className="text-[11.5px] text-[#F4C46D] mt-1.5">
                  {activeScores.unclearCount + activeScores.missingCount} unclear or missing
                </div>
              </div>
            </div>

            {/* Top Detected Conflict */}
            <div className="mt-4 rounded-xl bg-white/7 border border-white/12 p-3.5">
              <div className="flex items-center gap-2 text-[12px] font-semibold text-white mb-1">
                <AlertTriangle className="h-3.5 w-3.5 text-[#F4C46D] shrink-0" />
                <span>
                  {topActiveRisk ? topActiveRisk.title : 'No conflicting information'}
                </span>
              </div>
              <p className="text-[12px] text-[#c3cae8] leading-relaxed line-clamp-2">
                {topActiveRisk
                  ? topActiveRisk.description
                  : 'All client statements are consistent and supported by client messages.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 mt-5 pt-4 border-t border-white/12">
            <Button
              variant="lime"
              size="md"
              rightIcon={<ArrowRight className="h-4 w-4" />}
              onClick={() => navigate('/app/analysis')}
              className="flex-1"
            >
              Open Project Insights
            </Button>
            <Button
              variant="secondary"
              size="md"
              onClick={() => navigate('/app/final-brief')}
              className="!bg-white/12 !text-white !border-white/20 hover:!bg-white/20 !shadow-none"
            >
              Final Project Brief
            </Button>
          </div>
        </Card>
      </section>

      {/* Operational Row: Recent Projects Table (7 cols) + Decision Inbox (5 cols) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Recent Projects */}
        <Card padding="none" className="lg:col-span-7 overflow-hidden">
          <div className="p-5 border-b border-[#e6e9f7] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-[17px] font-semibold text-[#171b3c]">Recent Projects</h2>
              <p className="text-[12.5px] text-[#66708f]">
                Select any project to view its insights and open questions
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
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
                  className={`br-glass-btn px-2.5 py-1 rounded-lg text-[12px] font-medium cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-gradient-to-r from-[#26264f] to-[#5148a9] text-white shadow-[0_4px_12px_rgba(81,72,169,0.22)]'
                      : 'bg-white/65 border border-white/90 text-[#515a7c] hover:bg-white hover:text-[#171b3c]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#e6e9f7] bg-[#f4f6ff]/70 text-[11.5px] font-semibold uppercase tracking-wider text-[#66708f]">
                  <th className="py-2.5 px-5">Project</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 w-36">Readiness</th>
                  <th className="py-2.5 px-3 text-right">Debt</th>
                  <th className="py-2.5 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6e9f7] text-[13.5px]">
                {filteredBriefs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 px-5 text-center text-[#66708f]">
                      No briefs match the current filter.
                    </td>
                  </tr>
                ) : (
                  filteredBriefs.map(({ brief, scores }) => {
                    const isSelected = brief.id === activeBrief.id;
                    return (
                      <tr
                        key={brief.id}
                        className={`transition-colors ${
                          isSelected ? 'bg-[#eef1ff]/75' : 'hover:bg-white/55'
                        }`}
                      >
                        <td className="py-3.5 px-5">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-[#171b3c]">{brief.name}</span>
                            {brief.isDemo && (
                              <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-[#eef1ff] text-[#5148a9] border border-[#d6dbf3]">
                                DEMO
                              </span>
                            )}
                          </div>
                          <div className="text-[12px] text-[#66708f] mt-0.5">
                            {brief.clientName} · Updated {formatShortDate(brief.updatedAt)}
                          </div>
                        </td>
                        <td className="py-3.5 px-3">
                          <BriefStatusBadge status={brief.status} />
                        </td>
                        <td className="py-3.5 px-3">
                          <ScoreBar value={scores.readinessScore} showLabel />
                        </td>
                        <td className="py-3.5 px-3 text-right tabular-nums font-medium text-[#171b3c]">
                          {scores.assumptionDebtScore} pts
                        </td>
                        <td className="py-3.5 px-5 text-right">
                          <Button
                            variant={isSelected ? 'primary' : 'secondary'}
                            size="sm"
                            onClick={() => {
                              setActiveBriefId(brief.id);
                              navigate('/app/analysis');
                            }}
                          >
                            {isSelected ? 'Active' : 'Open'}
                          </Button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="px-5 py-3 bg-[#f4f6ff]/65 border-t border-[#e6e9f7] flex items-center justify-between text-[12.5px]">
            <span className="text-[#66708f]">
              Showing {filteredBriefs.length} of {briefs.length} projects
            </span>
            <button
              type="button"
              onClick={() => navigate('/app/briefs')}
              className="font-semibold text-[#5148a9] hover:text-[#7769d8] hover:underline cursor-pointer"
            >
              View All Projects →
            </button>
          </div>
        </Card>

        {/* Decision Inbox */}
        <Card padding="none" className="lg:col-span-5 flex flex-col overflow-hidden">
          <div className="p-5 border-b border-[#e6e9f7] flex items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-[17px] font-semibold text-[#171b3c]">Open Decisions Inbox</h2>
                <Badge tone={decisionInbox.length > 0 ? 'warning' : 'success'}>
                  {decisionInbox.length} open
                </Badge>
              </div>
              <p className="text-[12.5px] text-[#66708f] mt-0.5">
                Confirming these items increases Project Readiness right away
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/app/assumption-debt')}
              className="text-[12.5px] font-semibold text-[#5148a9] hover:text-[#7769d8] hover:underline cursor-pointer shrink-0"
            >
              Open Decisions →
            </button>
          </div>

          <div className="divide-y divide-[#e6e9f7] flex-1 max-h-[420px] overflow-y-auto">
            {decisionInbox.length === 0 ? (
              <div className="p-8 text-center">
                <CheckCircle2 className="h-8 w-8 text-[#18A957] mx-auto mb-2" />
                <div className="text-[14px] font-semibold text-[#171b3c]">
                  All Decisions Confirmed
                </div>
                <p className="text-[12.5px] text-[#66708f] mt-1">
                  No open blockers remain across your active projects.
                </p>
              </div>
            ) : (
              decisionInbox.slice(0, 5).map(({ brief, decision }) => (
                <div key={decision.id} className="p-4 hover:bg-white/55 transition-colors">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 mb-1">
                        <span className="text-[11.5px] font-medium text-[#66708f] truncate max-w-[170px]">
                          {brief.name}
                        </span>
                        <span className="text-[#c4cbed]">·</span>
                        <ImpactBadge level={decision.impactLevel} />
                      </div>
                      <h3 className="text-[13.5px] font-semibold text-[#171b3c] leading-snug">
                        {decision.title}
                      </h3>
                    </div>
                  </div>

                  <p className="text-[12.5px] text-[#66708f] mt-1 leading-relaxed">
                    {decision.recommendedAction}
                  </p>

                  <div className="flex items-center justify-between gap-2 mt-3">
                    <span className="text-[11.5px] text-[#66708f] tabular-nums">
                      {decision.dependencyCount}{' '}
                      {decision.dependencyCount === 1 ? 'dependency' : 'dependencies'} ·{' '}
                      {decision.affectedComponent}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        variant="ghost"
                        size="sm"
                        leftIcon={<HelpCircle className="h-3.5 w-3.5" />}
                        onClick={() => {
                          setActiveBriefId(brief.id);
                          navigate('/app/questions');
                        }}
                      >
                        Ask
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => resolveDecision(brief.id, decision.id)}
                      >
                        Resolve
                      </Button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>
      </section>
    </div>
  );
}
