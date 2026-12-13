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
import { useI18n, type TranslationKey } from '../i18n';

type StatusFilter = 'all' | BriefStatus;

export function OverviewPage() {
  const navigate = useNavigate();
  const { t, formatDate } = useI18n();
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
    (profile?.fullName || freelancer?.fullName || '').trim().split(' ')[0] || t('dashboard.nameFallback');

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

  // Split the sentence around {page} so the page name can be emphasised in any word order.
  const [nextStepBefore = '', nextStepAfter = ''] = t('dashboard.nextStep').split('{page}');

  if (!activeBrief || !activeScores) {
    return (
      <div className="space-y-6">
        <section className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <span className="text-[12px] font-semibold uppercase tracking-wider text-[#0C0A08]">
                {t('nav.dashboard')}
              </span>
              <span className="text-[#A8A4A0]">•</span>
              <span className="text-[12px] font-medium text-[#6D6C6B]">{t('dashboard.taglineShort')}</span>
            </div>
            <h1 className="text-[28px] sm:text-[32px] font-semibold tracking-tight text-[#0C0A08] leading-tight">
              {t('dashboard.welcome', { name: firstName })}
            </h1>
            <p className="text-[14.5px] text-[#6D6C6B] mt-1 max-w-2xl">
              {t('dashboard.emptyIntro')}
            </p>
          </div>
        </section>

        <Card padding="lg" className="max-w-2xl space-y-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-[#1A1919] text-[#EEECE8] flex items-center justify-center">
              <FolderKanban className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-[17px] font-semibold text-[#0C0A08]">{t('dashboard.noProjectsTitle')}</h2>
              <p className="text-[13px] text-[#6D6C6B]">
                {t('dashboard.noProjectsDescription')}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              variant="lime"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={() => navigate('/app/new')}
            >
              {t('dashboard.createFirstProject')}
            </Button>
            <Button variant="secondary" onClick={() => void resetDemoData()}>
              {t('nav.loadSampleProjects')}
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
            <span className="text-[12px] font-semibold uppercase tracking-wider text-[#0C0A08]">
              {t('nav.dashboard')}
            </span>
            <span className="text-[#A8A4A0]">•</span>
            <span className="text-[12px] font-medium text-[#6D6C6B]">{t('dashboard.taglineShort')}</span>
          </div>
          <h1 className="text-[28px] sm:text-[32px] font-semibold tracking-tight text-[#0C0A08] leading-tight">
            {t('dashboard.welcomeBack', { name: firstName })}
          </h1>
          <p className="text-[14.5px] text-[#6D6C6B] mt-1 max-w-2xl">
            {t('dashboard.intro')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Button
            variant="secondary"
            size="md"
            leftIcon={<GitCompareArrows className="h-4 w-4 text-[#0C0A08]" />}
            onClick={() => navigate('/app/time-machine')}
          >
            {t('nav.changeTracker')}
          </Button>
          <Button
            variant="primary"
            size="md"
            leftIcon={<Plus className="h-4 w-4 text-[#E4F222]" />}
            onClick={() => navigate('/app/new')}
          >
            {t('nav.newProject')}
          </Button>
        </div>
      </section>

      {/* Gentle Freelancer Orientation Strip */}
      <div className="rounded-xl bg-white border border-[#E5E2DF] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-2.5">
          <Compass className="h-4 w-4 text-[#0C0A08] shrink-0 mt-0.5 sm:mt-0" />
          <p className="text-[13px] text-[#4B4947]">
            <span className="font-semibold text-[#0C0A08]">{t('dashboard.whatToDoNext')}</span>{' '}
            {nextStepBefore}
            <span className="font-medium text-[#0C0A08]">{t('nav.projectInsights')}</span>
            {nextStepAfter}
          </p>
        </div>
        <button
          type="button"
          onClick={startProductTour}
          className="text-[12.5px] font-semibold text-[#0C0A08] hover:text-[#0C0A08] hover:underline whitespace-nowrap self-start sm:self-center cursor-pointer"
        >
          {t('dashboard.replayTourLink')}
        </button>
      </div>

      {/* Top 4 Clean KPI Cards */}
      <section aria-label={t('dashboard.keyMetricsLabel')} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          label={t('dashboard.totalProjects')}
          value={portfolioMetrics.totalBriefs}
          subtitle={t('dashboard.totalProjectsSubtitle', {
            sample: portfolioMetrics.demoCount,
            custom: portfolioMetrics.userCount,
          })}
          icon={<FolderKanban className="h-4 w-4" />}
        />

        <MetricCard
          label={t('dashboard.readyToBuildProjects')}
          value={portfolioMetrics.readyCount}
          unit={`/ ${portfolioMetrics.totalBriefs}`}
          subtitle={t('dashboard.readyToBuildSubtitle')}
          accent="success"
          icon={<FileCheck2 className="h-4 w-4" />}
        />

        <MetricCard
          label={t('dashboard.decisionsAwaiting')}
          value={portfolioMetrics.totalOpenDecisions}
          subtitle={t('dashboard.highImpactToConfirm', { count: portfolioMetrics.highImpactOpen })}
          accent={portfolioMetrics.highImpactOpen > 0 ? 'warning' : 'success'}
          icon={<Clock className="h-4 w-4" />}
          badge={
            <HelpTip
              term={t('nav.openDecisions')}
              explanation={t('dashboard.openDecisionsHelp')}
            />
          }
        />

        <MetricCard
          label={t('nav.projectReadiness')}
          value={portfolioMetrics.avgReadiness}
          unit="/ 100"
          subtitle={t('dashboard.averageAcrossProjects')}
          accent="lime"
          icon={<Sparkles className="h-4 w-4" />}
          badge={
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#18A957] tabular-nums">
              {portfolioMetrics.avgReadiness >= 75 ? t('dashboard.healthy') : t('dashboard.needsReview')}
              <HelpTip
                term={t('nav.projectReadiness')}
                explanation={t('dashboard.readinessHelp')}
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
              <h2 className="text-[17px] font-semibold text-[#0C0A08]">
                {t('dashboard.chartTitle')}
              </h2>
              <p className="text-[13px] text-[#6D6C6B] mt-0.5">
                {t('dashboard.chartSubtitle')}
              </p>
            </div>
            <div className="flex items-center gap-3 text-[12px] text-[#6D6C6B]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#18A957]" />
                {t('common.statusConfirmed')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#E6A23C]" />
                {t('common.statusUnclear')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#D9534F]" />
                {t('common.statusMissing')}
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
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEECE8" />
                <XAxis
                  dataKey="name"
                  tick={{ fill: '#6D6C6B', fontSize: 12 }}
                  axisLine={{ stroke: '#d4daf2' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: '#6D6C6B', fontSize: 12 }}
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
                <Bar dataKey="Confirmed" name={t('common.statusConfirmed')} stackId="req" fill="#18A957" radius={[0, 0, 0, 0]} />
                <Bar dataKey="Unclear" name={t('common.statusUnclear')} stackId="req" fill="#E6A23C" radius={[0, 0, 0, 0]} />
                <Bar dataKey="Missing" name={t('common.statusMissing')} stackId="req" fill="#D9534F" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-4 pt-3.5 border-t border-[#E5E2DF] flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#6D6C6B]">
            <span>
              {t('dashboard.chartFooter')}
            </span>
            <button
              type="button"
              onClick={() => navigate('/app/evidence')}
              className="font-semibold text-[#0C0A08] hover:text-[#0C0A08] hover:underline cursor-pointer"
            >
              {t('dashboard.inspectSources')}
            </button>
          </div>
        </Card>

        {/* Active Focus Project Card (Deep Indigo Glass) */}
        <Card dark padding="lg" className="lg:col-span-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-4">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 border border-white/15 text-[#E4F222] text-[11.5px] font-semibold tracking-wide uppercase">
                {t('dashboard.activeFocusProject')}
              </span>
              <span className="text-[12px] text-[#A8A4A0]">{activeBrief.clientName}</span>
            </div>

            <h2 className="text-[20px] font-semibold text-white leading-snug">
              {activeBrief.name}
            </h2>
            <p className="text-[13px] text-[#A8A4A0] mt-1 line-clamp-2">
              {activeBrief.projectContext || activeBrief.finalBrief.projectOverview}
            </p>

            {/* Dual Readiness vs Open Decisions Readout */}
            <div className="grid grid-cols-2 gap-3 mt-5">
              <div className="rounded-lg bg-white/7 border border-white/12 p-3.5">
                <div className="text-[11.5px] text-[#A8A4A0] font-medium">{t('nav.projectReadiness')}</div>
                <div className="text-[26px] font-semibold text-white tabular-nums mt-1 leading-none">
                  {activeScores.readinessScore}
                  <span className="text-[13px] font-normal text-[#A8A4A0] ml-1">/ 100</span>
                </div>
                <div className="text-[11.5px] text-[#5ce096] mt-1.5">
                  {t('dashboard.supportedRequirements', { count: activeScores.confirmedCount })}
                </div>
              </div>

              <div className="rounded-lg bg-white/7 border border-white/12 p-3.5">
                <div className="text-[11.5px] text-[#A8A4A0] font-medium">{t('nav.openDecisions')}</div>
                <div className="text-[26px] font-semibold text-[#E4F222] tabular-nums mt-1 leading-none">
                  {activeScores.openDecisionsCount}
                  <span className="text-[13px] font-normal text-[#A8A4A0] ml-1">{t('dashboard.openSuffix')}</span>
                </div>
                <div className="text-[11.5px] text-[#F4C46D] mt-1.5">
                  {t('dashboard.unclearOrMissing', {
                    count: activeScores.unclearCount + activeScores.missingCount,
                  })}
                </div>
              </div>
            </div>

            {/* Top Detected Conflict */}
            <div className="mt-4 rounded-lg bg-white/7 border border-white/12 p-3.5">
              <div className="flex items-center gap-2 text-[12px] font-semibold text-white mb-1">
                <AlertTriangle className="h-3.5 w-3.5 text-[#F4C46D] shrink-0" />
                <span>
                  {topActiveRisk ? topActiveRisk.title : t('dashboard.noConflicts')}
                </span>
              </div>
              <p className="text-[12px] text-[#A8A4A0] leading-relaxed line-clamp-2">
                {topActiveRisk
                  ? topActiveRisk.description
                  : t('dashboard.noConflictsDescription')}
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
              {t('dashboard.openProjectInsights')}
            </Button>
            <Button
              variant="secondary"
              size="md"
              onClick={() => navigate('/app/final-brief')}
              className="!bg-white/12 !text-white !border-white/20 hover:!bg-white/20 !shadow-none"
            >
              {t('nav.finalProjectBrief')}
            </Button>
          </div>
        </Card>
      </section>

      {/* Operational Row: Recent Projects Table (7 cols) + Decision Inbox (5 cols) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Recent Projects */}
        <Card padding="none" className="lg:col-span-7 overflow-hidden">
          <div className="p-5 border-b border-[#E5E2DF] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-[17px] font-semibold text-[#0C0A08]">{t('dashboard.recentProjects')}</h2>
              <p className="text-[12.5px] text-[#6D6C6B]">
                {t('dashboard.recentProjectsSubtitle')}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', labelKey: 'common.all' },
                  { id: 'ready', labelKey: 'common.statusReady' },
                  { id: 'in_review', labelKey: 'ui.briefStatusInReview' },
                  { id: 'needs_clarification', labelKey: 'ui.briefStatusNeedsClarification' },
                ] as const satisfies readonly { id: StatusFilter; labelKey: TranslationKey }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`br-glass-btn px-2.5 py-1 rounded-lg text-[12px] font-medium cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-[#1A1919] text-white'
                      : 'bg-white border border-[#E5E2DF] text-[#4B4947] hover:bg-white hover:text-[#0C0A08]'
                  }`}
                >
                  {t(tab.labelKey)}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E5E2DF] bg-[#F4F2F0] text-[11.5px] font-semibold uppercase tracking-wider text-[#6D6C6B]">
                  <th className="py-2.5 px-5">{t('dashboard.columnProject')}</th>
                  <th className="py-2.5 px-3">{t('dashboard.columnStatus')}</th>
                  <th className="py-2.5 px-3 w-36">{t('dashboard.columnReadiness')}</th>
                  <th className="py-2.5 px-3 text-right">{t('dashboard.columnDebt')}</th>
                  <th className="py-2.5 px-5 text-right">{t('dashboard.columnAction')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E2DF] text-[13.5px]">
                {filteredBriefs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 px-5 text-center text-[#6D6C6B]">
                      {t('dashboard.noMatchingBriefs')}
                    </td>
                  </tr>
                ) : (
                  filteredBriefs.map(({ brief, scores }) => {
                    const isSelected = brief.id === activeBrief.id;
                    return (
                      <tr
                        key={brief.id}
                        className={`transition-colors ${
                          isSelected ? 'bg-[#F4F2F0]' : 'hover:bg-[#F4F2F0]'
                        }`}
                      >
                        <td className="py-3.5 px-5">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-[#0C0A08]">{brief.name}</span>
                            {brief.isDemo && (
                              <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-[#F4F2F0] text-[#0C0A08] border border-[#D2CECB]">
                                {t('dashboard.demoBadge')}
                              </span>
                            )}
                          </div>
                          <div className="text-[12px] text-[#6D6C6B] mt-0.5">
                            {brief.clientName} ·{' '}
                            {t('dashboard.updated', {
                              date: formatDate(brief.updatedAt, {
                                month: 'short',
                                day: 'numeric',
                                year: 'numeric',
                                numberingSystem: 'latn',
                              }),
                            })}
                          </div>
                        </td>
                        <td className="py-3.5 px-3">
                          <BriefStatusBadge status={brief.status} />
                        </td>
                        <td className="py-3.5 px-3">
                          <ScoreBar value={scores.readinessScore} showLabel />
                        </td>
                        <td className="py-3.5 px-3 text-right tabular-nums font-medium text-[#0C0A08]">
                          {t('dashboard.points', { count: scores.assumptionDebtScore })}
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
                            {isSelected ? t('common.statusActive') : t('common.open')}
                          </Button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="px-5 py-3 bg-[#F4F2F0] border-t border-[#E5E2DF] flex items-center justify-between text-[12.5px]">
            <span className="text-[#6D6C6B]">
              {t('dashboard.showingProjects', {
                shown: filteredBriefs.length,
                total: briefs.length,
              })}
            </span>
            <button
              type="button"
              onClick={() => navigate('/app/briefs')}
              className="font-semibold text-[#0C0A08] hover:text-[#0C0A08] hover:underline cursor-pointer"
            >
              {t('dashboard.viewAllProjects')}
            </button>
          </div>
        </Card>

        {/* Decision Inbox */}
        <Card padding="none" className="lg:col-span-5 flex flex-col overflow-hidden">
          <div className="p-5 border-b border-[#E5E2DF] flex items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-[17px] font-semibold text-[#0C0A08]">
                  {t('dashboard.decisionInbox')}
                </h2>
                <Badge tone={decisionInbox.length > 0 ? 'warning' : 'success'}>
                  {t('dashboard.openCount', { count: decisionInbox.length })}
                </Badge>
              </div>
              <p className="text-[12.5px] text-[#6D6C6B] mt-0.5">
                {t('dashboard.decisionInboxSubtitle')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/app/assumption-debt')}
              className="text-[12.5px] font-semibold text-[#0C0A08] hover:text-[#0C0A08] hover:underline cursor-pointer shrink-0"
            >
              {t('dashboard.openDecisionsLink')}
            </button>
          </div>

          <div className="divide-y divide-[#E5E2DF] flex-1 max-h-[420px] overflow-y-auto">
            {decisionInbox.length === 0 ? (
              <div className="p-8 text-center">
                <CheckCircle2 className="h-8 w-8 text-[#18A957] mx-auto mb-2" />
                <div className="text-[14px] font-semibold text-[#0C0A08]">
                  {t('dashboard.allDecisionsConfirmed')}
                </div>
                <p className="text-[12.5px] text-[#6D6C6B] mt-1">
                  {t('dashboard.noOpenBlockers')}
                </p>
              </div>
            ) : (
              decisionInbox.slice(0, 5).map(({ brief, decision }) => (
                <div key={decision.id} className="p-4 hover:bg-[#F4F2F0] transition-colors">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 mb-1">
                        <span className="text-[11.5px] font-medium text-[#6D6C6B] truncate max-w-[170px]">
                          {brief.name}
                        </span>
                        <span className="text-[#A8A4A0]">·</span>
                        <ImpactBadge level={decision.impactLevel} />
                      </div>
                      <h3 className="text-[13.5px] font-semibold text-[#0C0A08] leading-snug">
                        {decision.title}
                      </h3>
                    </div>
                  </div>

                  <p className="text-[12.5px] text-[#6D6C6B] mt-1 leading-relaxed">
                    {decision.recommendedAction}
                  </p>

                  <div className="flex items-center justify-between gap-2 mt-3">
                    <span className="text-[11.5px] text-[#6D6C6B] tabular-nums">
                      {t(
                        decision.dependencyCount === 1
                          ? 'dashboard.dependencyOne'
                          : 'dashboard.dependencyMany',
                        { count: decision.dependencyCount }
                      )}{' '}
                      ·{' '}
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
                        {t('dashboard.ask')}
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => resolveDecision(brief.id, decision.id)}
                      >
                        {t('dashboard.resolve')}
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
