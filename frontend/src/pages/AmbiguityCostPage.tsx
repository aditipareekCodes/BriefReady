import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  DollarSign,
  History,
  Info,
  Loader2,
  MessageSquareQuote,
  RefreshCw,
  TrendingDown,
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
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { HelpTip } from '../components/ui/HelpTip';
import { MetricCard } from '../components/ui/MetricCard';
import { ImpactBadge } from '../components/ui/StatusBadge';
import { useBriefStore } from '../hooks/briefContext';
import { useI18n } from '../i18n';
import { getAmbiguityApi, recalculateAmbiguityApi } from '../services/api';
import type { AmbiguityDashboard, AmbiguityEstimate } from '../types/brief';
import { formatShortDate } from '../utils/scoring';

type EstimateFilter = 'all' | 'unresolved' | 'clarified';

interface CostChartRow {
  name: string;
  title: string;
  minCost: number;
  maxCost: number;
  minHours: number;
  maxHours: number;
  sym: string;
}

function CostExposureTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload?: CostChartRow }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div className="rounded-xl bg-[#1a1f45]/95 backdrop-blur-md border border-[#8e82e9]/35 px-3.5 py-2.5 text-white shadow-[0_14px_32px_rgba(23,27,60,0.28)] min-w-[215px]">
      {/*<div className="text-[11px] font-semibold text-[#c8c4f5]">{row.name}</div>
      <div className="text-[12.5px] font-semibold leading-snug mb-2">{row.name}</div>*/}
      <div className="text-[12.5px] font-semibold leading-snug mb-2 text-[#c8c4f5]">
        Requirement {Number(row.name.replace("BR-", ""))} · {row.name}
      </div>
      <div className="space-y-1 text-[12px] tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="text-[#b4bce0]">Effort range</span>
          <span className="font-semibold text-white">
            {row.minHours}–{row.maxHours} hrs
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-[#c8c4f5]">
            <span className="h-2 w-2 rounded-full bg-[#9b92f0]" />
            Best-case
          </span>
          <span className="font-semibold">
            {row.sym}
            {row.minCost.toLocaleString()}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-[#eef1ff]">
            <span className="h-2 w-2 rounded-full bg-[#262c5e] border border-white/40" />
            Worst-case
          </span>
          <span className="font-semibold">
            {row.sym}
            {row.maxCost.toLocaleString()}
          </span>
        </div>
      </div>
    </div>
  );
}

function formatRequirementHeading(title: string, code: string): string {
  const colonIdx = title.indexOf(':');
  if (colonIdx > 0) {
    return title.slice(0, colonIdx).trim();
  }
  return code || title;
}

const SEVERITY_RANK: Record<AmbiguityEstimate['uncertaintyLevel'], number> = {
  high: 0,
  medium: 1,
  low: 2,
};

export function AmbiguityCostPage() {
  const navigate = useNavigate();
  const { activeBrief, showToast } = useBriefStore();
  const { t, tx } = useI18n();
  const [dashboard, setDashboard] = useState<AmbiguityDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [hourlyRate, setHourlyRate] = useState('1000');
  const [currencyCode, setCurrencyCode] = useState('INR');
  const [filter, setFilter] = useState<EstimateFilter>('all');

  const briefId = activeBrief?.id;

  const loadData = useCallback(async () => {
    if (!briefId) return;
    setLoading(true);
    try {
      const data = await getAmbiguityApi(briefId);
      setDashboard(data);
      setHourlyRate(String(data.hourlyRate));
      setCurrencyCode(data.currencyCode);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('ambiguity.loadError'), 'error');
    } finally {
      setLoading(false);
    }
  }, [briefId, showToast, t]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleRecalculate = async (mode: 'demo' | 'auto' = 'auto') => {
    if (!briefId) return;
    setBusy(true);
    try {
      const data = await recalculateAmbiguityApi(briefId, {
        hourlyRate: Math.max(1, Number(hourlyRate) || 1000),
        currencyCode: currencyCode.trim().toUpperCase() || 'INR',
        triggerReason: 'hourly_rate_or_scope_update',
        mode,
      });
      setDashboard(data);
      showToast(t('ambiguity.recalcSuccess'), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('ambiguity.recalcError'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const sym =
    (dashboard?.currencyCode || currencyCode) === 'INR'
      ? '₹'
      : (dashboard?.currencyCode || currencyCode) === 'USD'
        ? '$'
        : (dashboard?.currencyCode || currencyCode) === 'EUR'
          ? '€'
          : (dashboard?.currencyCode || currencyCode) === 'GBP'
            ? '£'
            : `${dashboard?.currencyCode || currencyCode} `;

  const sortedEstimates = useMemo(() => {
    const list = [...(dashboard?.estimates ?? [])];
    list.sort((a, b) => {
      if (a.resolvedUncertainty !== b.resolvedUncertainty) {
        return a.resolvedUncertainty ? 1 : -1;
      }
      const sevDiff = SEVERITY_RANK[a.uncertaintyLevel] - SEVERITY_RANK[b.uncertaintyLevel];
      if (sevDiff !== 0) return sevDiff;
      return b.maxCost - a.maxCost;
    });
    return list;
  }, [dashboard?.estimates]);

  const unresolvedEstimates = useMemo(
    () => sortedEstimates.filter((e) => !e.resolvedUncertainty),
    [sortedEstimates]
  );

  const highImpactUnresolved = useMemo(
    () => unresolvedEstimates.filter((e) => e.uncertaintyLevel === 'high'),
    [unresolvedEstimates]
  );

  const topCostDriverId = useMemo(() => {
    if (unresolvedEstimates.length === 0) return null;
    const top = [...unresolvedEstimates].sort((a, b) => b.maxCost - a.maxCost)[0];
    return top?.id ?? null;
  }, [unresolvedEstimates]);

  const filteredEstimates = useMemo(() => {
    if (filter === 'unresolved') return sortedEstimates.filter((e) => !e.resolvedUncertainty);
    if (filter === 'clarified') return sortedEstimates.filter((e) => e.resolvedUncertainty);
    return sortedEstimates;
  }, [sortedEstimates, filter]);

  const chartData: CostChartRow[] = useMemo(
    () =>
      unresolvedEstimates.slice(0, 8).map((e, idx) => ({
        name: e.requirementCode || `BR-${idx + 1}`,
        title: e.requirementTitle,
        minCost: e.minCost,
        maxCost: e.maxCost,
        minHours: e.bestCaseHours,
        maxHours: e.worstCaseHours,
        sym,
      })),
    [unresolvedEstimates, sym]
  );

  if (!activeBrief) {
    return (
      <EmptyState
        icon={<DollarSign className="h-6 w-6" />}
        title={t('common.noActiveProject')}
        description={t('ambiguity.emptyDescription')}
      />
    );
  }

  const clarifiedCount = sortedEstimates.length - unresolvedEstimates.length;

  return (
    <div className="space-y-6">
      {/* 1. Page Header */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="lime" dot>
            Ambiguity Cost Meter
          </Badge>
          <span className="text-[12.5px] font-medium text-[#66708f]">{activeBrief.name}</span>
        </div>
        <div className="flex items-center gap-2">
          <h1 className="text-[26px] sm:text-[30px] font-semibold tracking-tight text-[#171b3c]">
            Ambiguity Cost Meter
          </h1>
          <HelpTip
            term={t('ambiguity.helpTerm')}
            explanation={t('ambiguity.helpExplanation')}
          />
        </div>
        <p className="text-[14px] text-[#66708f] max-w-2xl">
          Understand how unclear project requirements can increase development effort, rework and
          potential project costs.
        </p>
      </div>

      {loading || !dashboard ? (
        <Card padding="lg" className="flex items-center justify-center gap-2 py-12 text-[#66708f]">
          <Loader2 className="h-5 w-5 animate-spin text-[#7769d8]" />
          <span>{t('ambiguity.loading')}</span>
        </Card>
      ) : (
        <>
          {/* 2. Cost Overview */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard
              label={t('ambiguity.unresolvedRequirements')}
              value={dashboard.totalUnresolved}
              subtitle={t('ambiguity.unresolvedSubtitle')}
              accent={dashboard.totalUnresolved > 0 ? 'warning' : 'success'}
              icon={<TrendingDown className="h-4 w-4" />}
            />
            <MetricCard
              label={t('ambiguity.effortRange')}
              value={t('ambiguity.hoursRange', {
                min: dashboard.totalMinHours,
                max: dashboard.totalMaxHours,
              })}
              subtitle={t('ambiguity.effortSubtitle')}
              accent="default"
              icon={<Clock className="h-4 w-4" />}
            />
            <MetricCard
              label={t('ambiguity.costExposure')}
              value={`${sym}${dashboard.totalMinCost.toLocaleString()} – ${sym}${dashboard.totalMaxCost.toLocaleString()}`}
              subtitle={t('ambiguity.atRate', {
                rate: `${sym}${dashboard.hourlyRate.toLocaleString()}`,
              })}
              accent="lime"
              icon={<DollarSign className="h-4 w-4" />}
            />
            <MetricCard
              label={t('ambiguity.confirmedBudget')}
              value={dashboard.confirmedBudget || t('ambiguity.unstated')}
              subtitle={t('ambiguity.budgetSubtitle')}
              accent="default"
              icon={<Info className="h-4 w-4" />}
            />
          </div>

          {/* 3. Cost Estimation Section */}
          <Card padding="md" className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#e6e9f7]">
              <div>
                <h2 className="text-[15.5px] font-semibold text-[#171b3c]">
                  Cost Estimation Controls
                </h2>
                <p className="text-[12px] text-[#66708f] mt-0.5">
                  Adjust the hourly development rate or currency to recalculate uncertainty exposure.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[12px] text-[#303653]">
                <span>
                  Additional effort:{' '}
                  <strong className="text-[#171b3c] tabular-nums">
                    {dashboard.totalMinHours}–{dashboard.totalMaxHours} hrs
                  </strong>
                </span>
                <span className="text-[#9ea6c9]">•</span>
                <span>
                  Exposure:{' '}
                  <strong className="text-[#5148a9] tabular-nums">
                    {sym}
                    {dashboard.totalMinCost.toLocaleString()} – {sym}
                    {dashboard.totalMaxCost.toLocaleString()}
                  </strong>
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4 items-end">
              <div className="lg:col-span-4">
                <label
                  htmlFor="ambiguity-hourly-rate"
                  className="block text-[11.5px] font-semibold uppercase tracking-wider text-[#66708f] mb-1"
                >
                  {t('ambiguity.hourlyRateLabel')}
                </label>
                <input
                  id="ambiguity-hourly-rate"
                  type="number"
                  min={1}
                  value={hourlyRate}
                  onChange={(e) => setHourlyRate(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl border border-[#d5daf0] bg-white text-[13px] text-[#171b3c] focus:outline-none focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                />
                <p className="text-[11px] text-[#66708f] mt-1">
                  Multiplies estimated rework hours into cost exposure.
                </p>
              </div>

              <div className="lg:col-span-4">
                <label
                  htmlFor="ambiguity-currency"
                  className="block text-[11.5px] font-semibold uppercase tracking-wider text-[#66708f] mb-1"
                >
                  {t('ambiguity.currencyLabel')}
                </label>
                <select
                  id="ambiguity-currency"
                  value={currencyCode}
                  onChange={(e) => setCurrencyCode(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl border border-[#d5daf0] bg-white text-[13px] text-[#171b3c] focus:outline-none focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)] cursor-pointer"
                >
                  <option value="INR">INR (₹)</option>
                  <option value="USD">USD ($)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="GBP">GBP (£)</option>
                </select>
                <p className="text-[11px] text-[#66708f] mt-1">
                  Currency used across cost cards, chart, and snapshots.
                </p>
              </div>

              <div className="sm:col-span-2 lg:col-span-4 flex items-center lg:pb-5">
                <Button
                  variant="primary"
                  size="md"
                  disabled={busy || loading}
                  leftIcon={<RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />}
                  onClick={() => void handleRecalculate('auto')}
                  className="w-full"
                >
                  {busy ? t('ambiguity.calculating') : t('ambiguity.recalculate')}
                </Button>
              </div>
            </div>

            {dashboard.assumptionsNote && (
              <div className="rounded-xl bg-[#f4f6ff]/80 border border-[#e6e9f7] px-3.5 py-2.5 text-[12px] text-[#303653] flex items-start gap-2">
                <Info className="h-4 w-4 text-[#5148a9] shrink-0 mt-0.5" />
                <span>{dashboard.assumptionsNote}</span>
              </div>
            )}
          </Card>

          {/* 4. Clarification Priority Callout */}
          {unresolvedEstimates.length > 0 && (
            <div className="br-glass-card rounded-2xl px-4 sm:px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-start sm:items-center gap-3 min-w-0">
                <span className="h-9 w-9 rounded-xl bg-[#FDF5E8] border border-[#F4D9AC] text-[#9E6814] flex items-center justify-center shrink-0">
                  <AlertTriangle className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-[13.5px] font-semibold text-[#171b3c]">
                    {highImpactUnresolved.length > 0
                      ? `${highImpactUnresolved.length} high-impact ambiguit${highImpactUnresolved.length === 1 ? 'y' : 'ies'} should be clarified first`
                      : `${unresolvedEstimates.length} unresolved requirement${unresolvedEstimates.length === 1 ? '' : 's'} contribute to cost uncertainty`}
                  </div>
                  <p className="text-[12.5px] text-[#66708f]">
                    Clarifying ambiguous terms or sending client questions lowers rework risk before
                    development starts.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => navigate('/app/vague-decoder')}
                >
                  Open Vague Word Decoder
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
                  onClick={() => navigate('/app/questions')}
                >
                  Clarify with Client
                </Button>
              </div>
            </div>
          )}

          {/* 5. Cost Impact Visualization + Snapshot History */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <Card padding="lg" className="lg:col-span-7 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[15.5px] font-semibold text-[#171b3c]">
                    {t('ambiguity.chartTitle', { currency: dashboard.currencyCode })}
                  </h2>
                  <p className="text-[12px] text-[#66708f] mt-0.5">
                    Compares best-case and worst-case cost exposure for unresolved items.
                  </p>
                </div>
                {chartData.length > 0 && (
                  <div className="flex items-center gap-3 text-[11.5px] text-[#515a7c]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm bg-[#9b92f0]" />
                      {t('ambiguity.bestCase')}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm bg-[#20254b]" />
                      {t('ambiguity.worstCase')}
                    </span>
                  </div>
                )}
              </div>

              {chartData.length === 0 ? (
                <div className="rounded-xl bg-[#e4f7ec]/75 border border-[#BCE6CE] py-10 px-4 text-center space-y-1.5">
                  <CheckCircle2 className="h-6 w-6 text-[#18A957] mx-auto" />
                  <p className="text-[13.5px] font-medium text-[#117A40]">
                    {t('ambiguity.allClarified')}
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={chartData}
                        margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
                        barGap={4}
                        barCategoryGap="24%"
                      >
                        <CartesianGrid strokeDasharray="3 4" vertical={false} stroke="#e6e9f7" />
                        <XAxis
                          dataKey="name"
                          interval={0}
                          tick={{ fontSize: 11.5, fill: '#515a7c', fontWeight: 600 }}
                          axisLine={{ stroke: '#d6dcf5' }}
                          tickLine={false}
                        />
                        <YAxis
                          tick={{ fontSize: 11, fill: '#66708f' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          cursor={{ fill: 'rgba(119, 105, 216, 0.08)', radius: 8 }}
                          content={<CostExposureTooltip />}
                        />
                        <Bar
                          dataKey="minCost"
                          name={t('ambiguity.bestCase')}
                          fill="#9b92f0"
                          radius={[6, 6, 0, 0]}
                          maxBarSize={26}
                        />
                        <Bar
                          dataKey="maxCost"
                          name={t('ambiguity.worstCase')}
                          fill="#20254b"
                          radius={[6, 6, 0, 0]}
                          maxBarSize={26}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  {/* Full, untruncated requirement labels 
                  <div className="pt-3 border-t border-[#e6e9f7] space-y-1.5">
                    {chartData.map((row) => (
                      <div
                        key={row.name}
                        className="flex items-start justify-between gap-3 text-[12px] py-1"
                      >
                        <div className="flex items-start gap-2 min-w-0">
                          <span className="px-1.5 py-0.5 rounded bg-[#eef1ff] border border-[#d5daf0] text-[#5148a9] text-[10.5px] font-semibold shrink-0">
                            {row.name}
                          </span>
                          <span className="text-[#171b3c] leading-snug">{row.title}</span>
                        </div>
                        <span className="text-[#66708f] font-medium tabular-nums shrink-0">
                          {row.sym}
                          {row.minCost.toLocaleString()}–{row.sym}
                          {row.maxCost.toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>  */}
                </div>
              )}
            </Card>

            <Card padding="lg" className="lg:col-span-5 space-y-3">
              <div>
                <h2 className="text-[15.5px] font-semibold text-[#171b3c] flex items-center gap-2">
                  <History className="h-4 w-4 text-[#7769d8]" />
                  {t('ambiguity.historyTitle')}
                </h2>
                <p className="text-[12px] text-[#66708f] mt-0.5">
                  Previous cost recalculations for this project.
                </p>
              </div>
              {dashboard.history.length === 0 ? (
                <div className="rounded-xl bg-[#f4f6ff]/70 border border-[#e6e9f7] py-10 px-4 text-center text-[12.5px] text-[#66708f]">
                  No calculation history recorded yet.
                </div>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {dashboard.history.map((snap) => (
                    <div
                      key={snap.id}
                      className="rounded-xl border border-[#e6e9f7] bg-white/80 px-3.5 py-2.5 text-[12px] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[#171b3c] tabular-nums">
                          {sym}
                          {snap.totalMinCost.toLocaleString()} – {sym}
                          {snap.totalMaxCost.toLocaleString()}
                        </p>
                        <p className="text-[11px] text-[#66708f] truncate">
                          {t('ambiguity.historyUnresolved', {
                            reason: tx(`ambiguity.trigger_${snap.triggerReason}`, snap.triggerReason),
                            count: snap.totalUnresolved,
                          })}
                        </p>
                      </div>
                      <span className="text-[11px] text-[#727b99] whitespace-nowrap tabular-nums">
                        {formatShortDate(snap.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          {/* 6. Ambiguity Breakdown (Main Focus) */}
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-[17.5px] font-semibold text-[#171b3c]">
                  {t('ambiguity.breakdownTitle')}
                </h2>
                <p className="text-[12.5px] text-[#66708f] mt-0.5">
                  Sorted by clarification priority and worst-case cost impact.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: `All (${sortedEstimates.length})` },
                    { id: 'unresolved', label: `Unresolved (${unresolvedEstimates.length})` },
                    { id: 'clarified', label: `Clarified (${clarifiedCount})` },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setFilter(item.id)}
                    className={`br-glass-btn px-3 py-1.5 rounded-xl text-[12px] font-medium cursor-pointer border ${filter === item.id
                      ? 'bg-gradient-to-r from-[#26264f] to-[#5148a9] text-white border-[#8e82e9]/45 shadow-[0_6px_16px_rgba(81,72,169,0.24)]'
                      : 'bg-white/75 border-[#d5daf0] text-[#303653] hover:bg-white hover:border-[#8e82e9] hover:text-[#171b3c]'
                      }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {sortedEstimates.length === 0 ? (
              <Card padding="lg" className="text-center py-10 space-y-2">
                <CheckCircle2 className="h-7 w-7 text-[#18A957] mx-auto" />
                <p className="text-[15px] font-semibold text-[#171b3c]">
                  No requirement ambiguities detected
                </p>
                <p className="text-[13px] text-[#66708f]">
                  All current requirements have clear scope and effort expectations.
                </p>
              </Card>
            ) : filteredEstimates.length === 0 ? (
              <Card padding="lg" className="text-center py-8 space-y-2">
                <p className="text-[14px] font-medium text-[#171b3c]">
                  No items match this filter
                </p>
                <button
                  type="button"
                  onClick={() => setFilter('all')}
                  className="text-[12.5px] font-semibold text-[#5148a9] hover:underline cursor-pointer"
                >
                  Show all requirements
                </button>
              </Card>
            ) : (
              <div className="space-y-3">
                {filteredEstimates.map((item) => {
                  const isTopDriver = item.id === topCostDriverId && !item.resolvedUncertainty;
                  const sharePct =
                    !item.resolvedUncertainty && dashboard.totalMaxCost > 0
                      ? Math.min(100, Math.round((item.maxCost / dashboard.totalMaxCost) * 100))
                      : 0;

                  return (
                    <Card
                      key={item.id}
                      padding="md"
                      className={`space-y-3 ${item.resolvedUncertainty
                        ? 'opacity-80'
                        : isTopDriver
                          ? '!border-[#7769d8]/55'
                          : ''
                        }`}
                    >
                      <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                        <div className="space-y-2 flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2 py-0.5 rounded-md bg-[#eef1ff] border border-[#d5daf0] text-[#5148a9] text-[11px] font-semibold">
                              {item.requirementCode}
                            </span>
                            <ImpactBadge level={item.uncertaintyLevel} />
                            <Badge tone={item.resolvedUncertainty ? 'success' : 'warning'} dot>
                              {item.resolvedUncertainty ? t('ambiguity.clarified') : 'Unresolved'}
                            </Badge>
                            {isTopDriver && <Badge tone="lime">Highest Cost Impact</Badge>}
                          </div>

                          <h3 className="text-[15px] font-semibold text-[#171b3c]">
                            {formatRequirementHeading(item.requirementTitle, item.requirementCode)}
                          </h3>

                          {(item.sourceEvidence || item.requirementTitle.includes(':')) && (
                            <div className="rounded-xl bg-[#f4f6ff]/80 border border-[#e6e9f7] px-3 py-2 text-[12px] text-[#303653] flex items-start gap-2">
                              <MessageSquareQuote className="h-3.5 w-3.5 text-[#7769d8] shrink-0 mt-0.5" />
                              <span className="italic">
                                “
                                {item.sourceEvidence ||
                                  item.requirementTitle.slice(item.requirementTitle.indexOf(':') + 1).trim()}
                                ”
                              </span>
                            </div>
                          )}

                          <p className="text-[13px] text-[#303653] leading-relaxed">
                            <strong className="text-[#171b3c]">{t('ambiguity.missingDetail')}</strong>{' '}
                            {item.missingInformation}
                          </p>
                          <p className="text-[12.5px] text-[#66708f] leading-relaxed">
                            <strong className="text-[#303653]">{t('ambiguity.whyAffects')}</strong>{' '}
                            {item.whyItAffectsDev}
                          </p>
                        </div>

                        {/* Right Effort & Cost Impact Box */}
                        <div className="md:w-64 shrink-0 rounded-xl bg-[#f4f6ff]/85 border border-[#e6e9f7] p-3.5 space-y-2">
                          <div>
                            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#66708f]">
                              Estimated Extra Effort
                            </div>
                            <div className="text-[15px] font-semibold text-[#171b3c] tabular-nums mt-0.5">
                              {item.bestCaseHours}–{item.worstCaseHours} hrs
                            </div>
                          </div>
                          <div className="pt-2 border-t border-[#e6e9f7]">
                            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#66708f]">
                              Potential Cost Impact
                            </div>
                            <div className="text-[15px] font-semibold text-[#5148a9] tabular-nums mt-0.5">
                              {sym}
                              {item.minCost.toLocaleString()} – {sym}
                              {item.maxCost.toLocaleString()}
                            </div>
                          </div>
                          {!item.resolvedUncertainty && sharePct > 0 && (
                            <div className="pt-1 space-y-1">
                              <div className="flex items-center justify-between text-[11px] text-[#66708f] tabular-nums">
                                <span>Share of max exposure</span>
                                <span className="font-semibold text-[#171b3c]">{sharePct}%</span>
                              </div>
                              <div className="h-1.5 w-full rounded-full bg-white overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-gradient-to-r from-[#7769d8] to-[#5148a9]"
                                  style={{ width: `${sharePct}%` }}
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
