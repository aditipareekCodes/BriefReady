import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Compass,
  FileCheck2,
  FolderKanban,
  GitCompareArrows,
  Inbox,
  Plus,
  Send,
  ShieldAlert,
  Sparkles,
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
import { DemoVideoCard } from '../components/dashboard/DemoVideoCard';
import { HelpTip } from '../components/ui/HelpTip';
import { MetricCard } from '../components/ui/MetricCard';
import { ScoreBar } from '../components/ui/ScoreBar';
import { BriefStatusBadge, ImpactBadge } from '../components/ui/StatusBadge';
import { useAuth } from '../hooks/authContext';
import { useBriefStore } from '../hooks/briefContext';
import { useI18n, type TranslationKey } from '../i18n';
import { listAllInvitationsApi } from '../services/api';
import type { BriefStatus, ClientInvitationSummary } from '../types/brief';

type StatusFilter = 'all' | BriefStatus;
type HealthScope = 'active' | 'portfolio';

function ActivityKindIcon({ kind }: { kind: ActivityItem['kind'] }) {
  switch (kind) {
    case 'client_response':
      return <Inbox className="h-3.5 w-3.5 text-[#18A957]" />;
    case 'invitation':
      return <Send className="h-3.5 w-3.5 text-[#7769d8]" />;
    case 'scenario':
      return <GitCompareArrows className="h-3.5 w-3.5 text-[#E6A23C]" />;
    case 'decision':
      return <ShieldAlert className="h-3.5 w-3.5 text-[#D9534F]" />;
    case 'project_updated':
      return <Sparkles className="h-3.5 w-3.5 text-[#5148a9]" />;
    case 'project_created':
    default:
      return <FolderKanban className="h-3.5 w-3.5 text-[#5148a9]" />;
  }
}

function activityKindTone(kind: ActivityItem['kind']): string {
  switch (kind) {
    case 'client_response':
      return 'bg-[#e4f7ec] border-[#BCE6CE]';
    case 'invitation':
      return 'bg-[#ece9ff] border-[#c8c4f5]';
    case 'scenario':
      return 'bg-[#FDF5E8] border-[#F4D9AC]';
    case 'decision':
      return 'bg-[#FBEEED] border-[#F2C6C4]';
    default:
      return 'bg-[#eef1ff] border-[#d5daf0]';
  }
}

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
    resetDemoData,
  } = useBriefStore();

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [healthScope, setHealthScope] = useState<HealthScope>('active');
  const [invitations, setInvitations] = useState<ClientInvitationSummary[]>([]);

  useEffect(() => {
    let cancelled = false;
    listAllInvitationsApi()
      .then((list) => {
        if (!cancelled) setInvitations(list);
      })
      .catch(() => {
        if (!cancelled) setInvitations([]);
      });
    return () => {
      cancelled = true;
    };
  }, [briefs.length]);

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
    const totalConfirmed = scored.reduce((sum, s) => sum + s.scores.confirmedCount, 0);
    const totalUnclear = scored.reduce((sum, s) => sum + s.scores.unclearCount, 0);
    const totalMissing = scored.reduce((sum, s) => sum + s.scores.missingCount, 0);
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
      totalConfirmed,
      totalUnclear,
      totalMissing,
      demoCount,
      userCount,
    };
  }, [briefs, getScores]);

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

  const chartData: ProjectChartRow[] = useMemo(() => {
    return filteredBriefs.map(({ brief, scores }) => ({
      id: brief.id,
      shortName: brief.name.split(' ').slice(0, 2).join(' '),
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
  }, [filteredBriefs]);

  const readinessChartData: ProjectChartRow[] = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return portfolioMetrics.scored
      .filter(({ brief }) => {
        if (!q) return true;
        return (
          brief.name.toLowerCase().includes(q) ||
          brief.clientName.toLowerCase().includes(q)
        );
      })
      .map(({ brief, scores }) => ({
        id: brief.id,
        shortName: brief.name.split(' ').slice(0, 2).join(' '),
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
  }, [portfolioMetrics.scored, searchQuery]);

  const nextAction = useMemo(
    () => getNextAction(briefs, activeBrief?.id, searchQuery),
    [briefs, activeBrief?.id, searchQuery]
  );

  const recentActivity = useMemo(
    () => buildRecentActivity(briefs, invitations, searchQuery).slice(0, 6),
    [briefs, invitations, searchQuery]
  );

  const activeScores = activeBrief ? getScores(activeBrief) : null;
  const topActiveRisk = activeBrief
    ? activeBrief.risks.find((r) => !r.resolved) ?? activeBrief.risks[0]
    : undefined;

  const [nextStepBefore = '', nextStepAfter = ''] = t('dashboard.nextStep').split('{page}');

  const healthCounts = useMemo(() => {
    if (healthScope === 'portfolio' || !activeScores) {
      return {
        confirmed: portfolioMetrics.totalConfirmed,
        unclear: portfolioMetrics.totalUnclear,
        missing: portfolioMetrics.totalMissing,
      };
    }
    return {
      confirmed: activeScores.confirmedCount,
      unclear: activeScores.unclearCount,
      missing: activeScores.missingCount,
    };
  }, [healthScope, activeScores, portfolioMetrics]);

  const healthTotal = healthCounts.confirmed + healthCounts.unclear + healthCounts.missing;
  const healthRows = [
    {
      label: t('common.statusConfirmed'),
      count: healthCounts.confirmed,
      pct: healthTotal > 0 ? Math.round((healthCounts.confirmed / healthTotal) * 100) : 0,
      color: 'bg-[#18A957]',
      dot: 'bg-[#18A957]',
      pill: 'bg-[#e4f7ec] text-[#117A40] border-[#BCE6CE]',
    },
    {
      label: t('common.statusUnclear'),
      count: healthCounts.unclear,
      pct: healthTotal > 0 ? Math.round((healthCounts.unclear / healthTotal) * 100) : 0,
      color: 'bg-[#E6A23C]',
      dot: 'bg-[#E6A23C]',
      pill: 'bg-[#FDF5E8] text-[#9E6814] border-[#F4D9AC]',
    },
    {
      label: t('common.statusMissing'),
      count: healthCounts.missing,
      pct: healthTotal > 0 ? Math.max(0, 100 - Math.round((healthCounts.confirmed / healthTotal) * 100) - Math.round((healthCounts.unclear / healthTotal) * 100)) : 0,
      color: 'bg-[#D9534F]',
      dot: 'bg-[#D9534F]',
      pill: 'bg-[#FBEEED] text-[#A83834] border-[#F2C6C4]',
    },
  ];

  if (!activeBrief || !activeScores) {
    return (
      <div className="space-y-6">
        <section className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <span className="text-[12px] font-semibold uppercase tracking-wider text-[#5148a9]">
                {t('nav.dashboard')}
              </span>
              <span className="text-[#9ea6c9]">•</span>
              <span className="text-[12px] font-medium text-[#66708f]">{t('dashboard.taglineShort')}</span>
            </div>
            <h1 className="text-[28px] sm:text-[32px] font-semibold tracking-tight text-[#171b3c] leading-tight">
              {t('dashboard.welcome', { name: firstName })}
            </h1>
            <p className="text-[14.5px] text-[#66708f] mt-1 max-w-2xl">
              {t('dashboard.emptyIntro')}
            </p>
          </div>
        </section>

        <Card padding="lg" className="max-w-2xl space-y-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-[#26264f] to-[#5148a9] text-[#d5d0ff] flex items-center justify-center shadow-sm">
              <FolderKanban className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-[17px] font-semibold text-[#171b3c]">{t('dashboard.noProjectsTitle')}</h2>
              <p className="text-[13px] text-[#66708f]">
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

        <DemoVideoCard className="max-w-2xl" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 1. Your Workspace Welcome Header */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1.5">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/75 border border-[#d5daf0] text-[11px] font-semibold uppercase tracking-wider text-[#5148a9]">
              <Sparkles className="h-3 w-3 text-[#7769d8]" />
              {t('nav.dashboard')}
            </span>
            <span className="text-[#9ea6c9]">•</span>
            <span className="text-[12px] font-medium text-[#66708f]">{t('dashboard.taglineShort')}</span>
          </div>
          <h1 className="text-[28px] sm:text-[32px] font-semibold tracking-tight text-[#171b3c] leading-tight">
            {t('dashboard.welcomeBack', { name: firstName })}
          </h1>
          <p className="text-[14.5px] text-[#66708f] mt-1 max-w-2xl">
            {t('dashboard.intro')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Button
            variant="primary"
            size="md"
            leftIcon={<Plus className="h-4 w-4 text-[#c8c4f5]" />}
            onClick={() => navigate('/app/new')}
          >
            {t('nav.newProject')}
          </Button>
        </div>
      </section>

      {/* 2. Your Next Action Banner */}
      {nextAction ? (
        <div className="br-glass-card rounded-2xl px-4 sm:px-5 py-3.5 border border-white/95 bg-gradient-to-r from-white/90 via-[#f4f6ff]/85 to-[#ece9ff]/75 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
          <div className="flex items-start gap-3 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-[#7769d8] to-[#5148a9] text-white flex items-center justify-center shrink-0 shadow-[0_6px_14px_rgba(119,105,216,0.28)] mt-0.5">
              <Compass className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-0.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#5148a9]">
                  {t('dashboard.whatToDoNext')}
                </span>
                <ImpactBadge level={nextAction.impactLevel} />
                <span className="text-[12px] font-medium text-[#66708f] truncate">
                  {nextAction.briefName} · {nextAction.clientName}
                </span>
              </div>
              <div className="text-[14px] font-semibold text-[#171b3c] leading-snug">
                {nextAction.title}
              </div>
              <p className="text-[12.5px] text-[#515a7c] mt-0.5 line-clamp-1">
                {nextAction.explanation}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 pl-12 lg:pl-0">
            {nextAction.secondaryLabel && nextAction.secondaryRoute && (
              <Button
                variant="secondary"
                size="sm"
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
              size="sm"
              rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
              onClick={() => {
                setActiveBriefId(nextAction.briefId);
                navigate(nextAction.ctaRoute);
              }}
            >
              {nextAction.ctaLabel}
            </Button>
          </div>
        </div>
      ) : (
        <div className="br-glass-card rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-2.5">
            <Compass className="h-4 w-4 text-[#7769d8] shrink-0 mt-0.5 sm:mt-0" />
            <p className="text-[13px] text-[#303653]">
              <span className="font-semibold text-[#171b3c]">{t('dashboard.whatToDoNext')}</span>{' '}
              {nextStepBefore}
              <span className="font-medium text-[#5148a9]">{t('nav.projectInsights')}</span>
              {nextStepAfter}
            </p>
          </div>
          <button
            type="button"
            onClick={startProductTour}
            className="text-[12.5px] font-semibold text-[#5148a9] hover:text-[#7769d8] hover:underline whitespace-nowrap self-start sm:self-center cursor-pointer transition-colors"
          >
            {t('dashboard.replayTourLink')}
          </button>
        </div>
      )}

      {/* 3. Four Overview Statistics Cards */}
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

      {/* 4. Main Analytical Visualizations Row */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* A. Requirement Verification Across Projects */}
        <Card padding="lg" className="lg:col-span-7 flex flex-col justify-between">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-[17px] font-semibold text-[#171b3c]">
                {t('dashboard.chartTitle')}
              </h2>
              <p className="text-[12.5px] text-[#66708f] mt-0.5">
                {t('dashboard.chartSubtitle')}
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
                  className={`br-glass-btn px-2.5 py-1 rounded-xl text-[11.5px] font-medium cursor-pointer border ${
                    statusFilter === tab.id
                      ? 'bg-gradient-to-r from-[#26264f] to-[#5148a9] text-white border-[#8e82e9]/45 shadow-[0_6px_16px_rgba(81,72,169,0.24)]'
                      : 'bg-white/75 border-[#d5daf0] text-[#303653] hover:bg-white hover:border-[#8e82e9] hover:text-[#171b3c]'
                  }`}
                >
                  {t(tab.labelKey)}
                </button>
              ))}
            </div>
          </div>

          <RequirementVerificationChart
            data={chartData}
            activeBriefId={activeBrief.id}
            onSelectProject={(id) => setActiveBriefId(id)}
          />

          <div className="mt-4 pt-3.5 border-t border-[#e6e9f7] flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#66708f]">
            <span>{t('dashboard.chartFooter')}</span>
            <button
              type="button"
              onClick={() => navigate('/app/evidence')}
              className="font-semibold text-[#5148a9] hover:text-[#7769d8] hover:underline cursor-pointer transition-colors"
            >
              {t('dashboard.inspectSources')}
            </button>
          </div>
        </Card>

        {/* B. Project Readiness Comparison */}
        <Card padding="lg" className="lg:col-span-5 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-2 mb-4">
              <div>
                <h2 className="text-[17px] font-semibold text-[#171b3c]">
                  {t('nav.projectReadiness')}
                </h2>
                <p className="text-[12.5px] text-[#66708f] mt-0.5">
                  Scope clarity score across projects (not dev %)
                </p>
              </div>
              <Badge tone="lime">0–100</Badge>
            </div>

            <ReadinessComparisonChart
              data={readinessChartData}
              activeBriefId={activeBrief.id}
              onSelectProject={(id) => setActiveBriefId(id)}
            />
          </div>

          <div className="mt-4 pt-3.5 border-t border-[#e6e9f7] flex items-center justify-between gap-2 text-[12px] text-[#66708f]">
            <span>{t('dashboard.targetThreshold')}</span>
            <button
              type="button"
              onClick={() => navigate('/app/health-check')}
              className="font-semibold text-[#5148a9] hover:text-[#7769d8] hover:underline cursor-pointer transition-colors"
            >
              {t('nav.projectReadiness')} →
            </button>
          </div>
        </Card>
      </section>

      {/* 5. Active Project & Requirement Health Side by Side */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Active Project Card (Deep Indigo Glass) */}
        <Card dark padding="lg" className="lg:col-span-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-4">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 border border-white/15 text-[#c8c4f5] text-[11.5px] font-semibold tracking-wide uppercase">
                {t('dashboard.activeFocusProject')}
              </span>
              <span className="text-[12px] text-[#b4bce0]">{activeBrief.clientName}</span>
            </div>

            <h2 className="text-[20px] font-semibold text-white leading-snug">
              {activeBrief.name}
            </h2>
            <p className="text-[13px] text-[#b4bce0] mt-1 line-clamp-2">
              {activeBrief.projectContext || activeBrief.finalBrief.projectOverview}
            </p>

            <div className="grid grid-cols-2 gap-3 mt-5">
              <div className="rounded-xl bg-white/8 border border-white/12 p-3.5">
                <div className="text-[11.5px] text-[#b4bce0] font-medium">{t('nav.projectReadiness')}</div>
                <div className="text-[26px] font-semibold text-white tabular-nums mt-1 leading-none">
                  {activeScores.readinessScore}
                  <span className="text-[13px] font-normal text-[#b4bce0] ml-1">/ 100</span>
                </div>
                <div className="text-[11.5px] text-[#5ce096] mt-1.5">
                  {t('dashboard.supportedRequirements', { count: activeScores.confirmedCount })}
                </div>
              </div>

              <div className="rounded-xl bg-white/8 border border-white/12 p-3.5">
                <div className="text-[11.5px] text-[#b4bce0] font-medium">{t('nav.openDecisions')}</div>
                <div className="text-[26px] font-semibold text-[#c8c4f5] tabular-nums mt-1 leading-none">
                  {activeScores.openDecisionsCount}
                  <span className="text-[13px] font-normal text-[#b4bce0] ml-1">{t('dashboard.openSuffix')}</span>
                </div>
                <div className="text-[11.5px] text-[#F4C46D] mt-1.5">
                  {t('dashboard.unclearOrMissing', {
                    count: activeScores.unclearCount + activeScores.missingCount,
                  })}
                </div>
              </div>
            </div>

            <div className="mt-4 rounded-xl bg-white/8 border border-white/12 p-3.5">
              <div className="flex items-center gap-2 text-[12px] font-semibold text-white mb-1">
                <AlertTriangle className="h-3.5 w-3.5 text-[#F4C46D] shrink-0" />
                <span>
                  {topActiveRisk ? topActiveRisk.title : t('dashboard.noConflicts')}
                </span>
              </div>
              <p className="text-[12px] text-[#b4bce0] leading-relaxed line-clamp-2">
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
              className="!bg-white/12 !text-white !border-white/20 hover:!bg-white/22 hover:!border-[#c8c4f5]/50"
            >
              {t('nav.finalProjectBrief')}
            </Button>
          </div>
        </Card>

        {/* C. Requirement Health Card with Donut Chart */}
        <Card padding="lg" className="lg:col-span-6 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-start justify-between gap-2 mb-5">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-[17px] font-semibold text-[#171b3c]">
                    {t('dashboard.requirementHealth')}
                  </h2>
                  <Badge tone="neutral">{healthTotal} total</Badge>
                </div>
                <p className="text-[12.5px] text-[#66708f] mt-0.5">
                  {healthScope === 'active' ? activeBrief.name : 'All workspace projects'}
                </p>
              </div>

              <div
                className="inline-flex items-center rounded-xl bg-[#eef1ff]/90 border border-[#dce1f7] p-0.5 text-[11.5px]"
                role="group"
                aria-label={t('dashboard.requirementHealthScope')}
              >
                <button
                  type="button"
                  onClick={() => setHealthScope('active')}
                  className={`br-glass-btn px-2.5 py-1 rounded-lg font-medium cursor-pointer ${
                    healthScope === 'active'
                      ? 'bg-white text-[#171b3c] shadow-[0_2px_8px_rgba(76,91,150,0.14)]'
                      : 'text-[#66708f] hover:text-[#171b3c]'
                  }`}
                >
                  Active
                </button>
                <button
                  type="button"
                  onClick={() => setHealthScope('portfolio')}
                  className={`br-glass-btn px-2.5 py-1 rounded-lg font-medium cursor-pointer ${
                    healthScope === 'portfolio'
                      ? 'bg-white text-[#171b3c] shadow-[0_2px_8px_rgba(76,91,150,0.14)]'
                      : 'text-[#66708f] hover:text-[#171b3c]'
                  }`}
                >
                  All
                </button>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-6 py-1">
              <RequirementDistributionDonut
                confirmed={healthCounts.confirmed}
                unclear={healthCounts.unclear}
                missing={healthCounts.missing}
              />

              <div className="flex-1 w-full space-y-3">
                {healthRows.map((row) => (
                  <div
                    key={row.label}
                    className="rounded-xl bg-white/70 border border-[#e6e9f7] px-3.5 py-2.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-[13px] font-medium text-[#171b3c]">
                        <span className={`h-2.5 w-2.5 rounded-full ${row.dot}`} />
                        {row.label}
                      </span>
                      <div className="flex items-center gap-2 tabular-nums">
                        <span className="text-[14px] font-semibold text-[#171b3c]">
                          {row.count}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded-md border text-[11px] font-semibold ${row.pill}`}
                        >
                          {row.pct}%
                        </span>
                      </div>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[#eef1ff] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${row.color}`}
                        style={{ width: `${row.pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-5 pt-3.5 border-t border-[#e6e9f7] flex items-center justify-between gap-2 text-[12px] text-[#66708f]">
            <button
              type="button"
              onClick={() => navigate('/app/evidence')}
              className="font-medium text-[#5148a9] hover:text-[#7769d8] hover:underline cursor-pointer transition-colors"
            >
              {t('dashboard.inspectSources')}
            </button>
            <button
              type="button"
              onClick={() => navigate('/app/analysis')}
              className="font-semibold text-[#5148a9] hover:text-[#7769d8] hover:underline cursor-pointer transition-colors"
            >
              {t('dashboard.openProjectInsights')} →
            </button>
          </div>
        </Card>
      </section>

      {/* 6. Operational Row: Recent Projects (7 cols) + Recent Activity Compact Timeline (5 cols) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Recent Projects */}
        <Card padding="none" className="lg:col-span-7 overflow-hidden flex flex-col justify-between">
          <div>
            <div className="p-5 border-b border-[#e6e9f7] flex items-center justify-between gap-3">
              <div>
                <h2 className="text-[17px] font-semibold text-[#171b3c]">{t('dashboard.recentProjects')}</h2>
                <p className="text-[12.5px] text-[#66708f]">
                  {t('dashboard.recentProjectsSubtitle')}
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => navigate('/app/briefs')}
              >
                {t('dashboard.viewAllProjects')}
              </Button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#e6e9f7] bg-[#eef1ff]/70 text-[11.5px] font-semibold uppercase tracking-wider text-[#66708f]">
                    <th className="py-2.5 px-5">{t('dashboard.columnProject')}</th>
                    <th className="py-2.5 px-3">{t('dashboard.columnStatus')}</th>
                    <th className="py-2.5 px-3 w-36">{t('dashboard.columnReadiness')}</th>
                    <th className="py-2.5 px-3 text-right">{t('dashboard.columnDebt')}</th>
                    <th className="py-2.5 px-5 text-right">{t('dashboard.columnAction')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e6e9f7] text-[13.5px]">
                  {filteredBriefs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 px-5 text-center text-[#66708f]">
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
                            isSelected ? 'bg-[#eef1ff]/80' : 'hover:bg-[#f4f6ff]/75'
                          }`}
                        >
                          <td className="py-3.5 px-5">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-[#171b3c]">{brief.name}</span>
                              {brief.isDemo && (
                                <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-[#eef1ff] text-[#5148a9] border border-[#d5daf0]">
                                  {t('dashboard.demoBadge')}
                                </span>
                              )}
                            </div>
                            <div className="text-[12px] text-[#66708f] mt-0.5">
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
                          <td className="py-3.5 px-3 text-right tabular-nums font-medium text-[#171b3c]">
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
          </div>

          <div className="px-5 py-3 bg-[#eef1ff]/65 border-t border-[#e6e9f7] flex items-center justify-between text-[12.5px]">
            <span className="text-[#66708f]">
              {t('dashboard.showingProjects', {
                shown: filteredBriefs.length,
                total: briefs.length,
              })}
            </span>
            <button
              type="button"
              onClick={() => navigate('/app/briefs')}
              className="font-semibold text-[#5148a9] hover:text-[#7769d8] hover:underline cursor-pointer transition-colors"
            >
              {t('dashboard.viewAllProjects')}
            </button>
          </div>
        </Card>

        {/* Recent Activity Compact Timeline */}
        <Card padding="none" className="lg:col-span-5 flex flex-col overflow-hidden">
          <div className="p-5 border-b border-[#e6e9f7] flex items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-[17px] font-semibold text-[#171b3c]">
                  {t('dashboard.recentActivity')}
                </h2>
                <Badge tone="neutral">{recentActivity.length}</Badge>
              </div>
              <p className="text-[12.5px] text-[#66708f] mt-0.5">
                Latest project updates, scope changes &amp; client events
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/app/assumption-debt')}
              className="text-[12.5px] font-semibold text-[#5148a9] hover:text-[#7769d8] hover:underline cursor-pointer shrink-0 transition-colors"
            >
              {t('dashboard.openDecisionsLink')}
            </button>
          </div>

          <div className="p-4 flex-1">
            {recentActivity.length === 0 ? (
              <div className="py-10 px-4 text-center">
                <div className="h-10 w-10 rounded-xl bg-[#eef1ff] border border-[#d5daf0] text-[#5148a9] flex items-center justify-center mx-auto mb-2.5">
                  <Activity className="h-5 w-5" />
                </div>
                <div className="text-[14px] font-semibold text-[#171b3c]">
                  {t('dashboard.noRecentActivity')}
                </div>
                <p className="text-[12.5px] text-[#66708f] mt-1">
                  {t('dashboard.recentActivityEmpty')}
                </p>
              </div>
            ) : (
              <div className="relative pl-5 space-y-3.5 before:content-[''] before:absolute before:left-[15px] before:top-2 before:bottom-2 before:w-px before:bg-[#dce1f7]">
                {recentActivity.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveBriefId(item.briefId);
                      navigate(item.route);
                    }}
                    className="br-glass-btn relative w-full text-left flex items-start gap-3 p-2.5 -ml-2 rounded-xl border border-transparent hover:bg-white/85 hover:border-[#d5daf0] cursor-pointer group"
                  >
                    <span
                      className={`relative z-10 h-7 w-7 rounded-lg border flex items-center justify-center shrink-0 ${activityKindTone(item.kind)}`}
                    >
                      <ActivityKindIcon kind={item.kind} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-semibold text-[#171b3c] group-hover:text-[#5148a9] truncate transition-colors">
                          {item.title}
                        </span>
                        <span className="text-[11px] font-medium text-[#727b99] tabular-nums shrink-0">
                          {formatActivityDate(item.timestamp)}
                        </span>
                      </div>
                      <div className="text-[12px] text-[#66708f] truncate mt-0.5">
                        <span className="font-medium text-[#303653]">{item.briefName}</span> · {item.detail}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="px-5 py-3 bg-[#eef1ff]/65 border-t border-[#e6e9f7] flex items-center justify-between text-[12px] text-[#66708f]">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#18A957]" />
              {portfolioMetrics.totalOpenDecisions === 0
                ? t('dashboard.allDecisionsConfirmed')
                : `${portfolioMetrics.totalOpenDecisions} open decisions across projects`}
            </span>
            <button
              type="button"
              onClick={startProductTour}
              className="font-semibold text-[#5148a9] hover:text-[#7769d8] hover:underline cursor-pointer transition-colors"
            >
              {t('dashboard.replayTourLink')}
            </button>
          </div>
        </Card>
      </section>

      {/* 7. Product demo video (lazy: nothing is downloaded until the viewer presses play) */}
      <DemoVideoCard />
    </div>
  );
}
