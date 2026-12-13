import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { BriefStatus } from '../../types/brief';

export interface ProjectChartRow {
  id: string;
  shortName: string;
  fullName: string;
  clientName: string;
  status: BriefStatus;
  Confirmed: number;
  Unclear: number;
  Missing: number;
  totalRequirements: number;
  readiness: number;
  openDecisions: number;
}

interface VerificationTooltipPayloadItem {
  name?: string;
  value?: number;
  color?: string;
  payload?: ProjectChartRow;
}

function VerificationCustomTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: VerificationTooltipPayloadItem[];
}) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div className="rounded-xl bg-[#1a1f45]/95 backdrop-blur-md border border-[#8e82e9]/35 px-3.5 py-2.5 text-white shadow-[0_14px_32px_rgba(23,27,60,0.28)] min-w-[205px]">
      <div className="text-[12.5px] font-semibold leading-snug">{row.fullName}</div>
      <div className="text-[11px] text-[#b4bce0] mb-2">{row.clientName}</div>
      <div className="space-y-1 text-[12px] tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-[#d4f7e2]">
            <span className="h-2 w-2 rounded-full bg-[#18A957]" />
            Confirmed
          </span>
          <span className="font-semibold">{row.Confirmed}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-[#fce7c3]">
            <span className="h-2 w-2 rounded-full bg-[#E6A23C]" />
            Unclear
          </span>
          <span className="font-semibold">{row.Unclear}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-[#fad2d0]">
            <span className="h-2 w-2 rounded-full bg-[#D9534F]" />
            Missing
          </span>
          <span className="font-semibold">{row.Missing}</span>
        </div>
        <div className="pt-1 mt-1 border-t border-white/15 flex items-center justify-between text-[11.5px] text-[#c7ceec]">
          <span>Total tracked</span>
          <span className="font-semibold text-white">{row.totalRequirements}</span>
        </div>
      </div>
    </div>
  );
}

export function RequirementVerificationChart({
  data,
  activeBriefId,
  onSelectProject,
}: {
  data: ProjectChartRow[];
  activeBriefId?: string;
  onSelectProject: (briefId: string) => void;
}) {
  const [chartMode, setChartMode] = useState<'stacked' | 'grouped'>('stacked');

  if (data.length === 0) {
    return (
      <div className="h-[250px] rounded-xl bg-[#f4f6ff]/70 border border-[#e6e9f7] flex flex-col items-center justify-center text-center px-6">
        <div className="text-[13.5px] font-semibold text-[#171b3c]">
          No projects match the selected filter
        </div>
        <p className="text-[12px] text-[#66708f] mt-1 max-w-xs">
          Switch back to &ldquo;All&rdquo; or clear the search query to compare requirement clarity across projects.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3.5 text-[12px] text-[#515a7c]">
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

        <div
          className="inline-flex items-center rounded-lg bg-[#eef1ff]/90 border border-[#dce1f7] p-0.5 text-[11.5px]"
          role="group"
          aria-label="Chart layout mode"
        >
          <button
            type="button"
            onClick={() => setChartMode('stacked')}
            className={`br-glass-btn px-2.5 py-1 rounded-md font-medium cursor-pointer ${
              chartMode === 'stacked'
                ? 'bg-white text-[#171b3c] shadow-[0_2px_8px_rgba(76,91,150,0.14)]'
                : 'text-[#66708f] hover:text-[#171b3c]'
            }`}
          >
            Stacked
          </button>
          <button
            type="button"
            onClick={() => setChartMode('grouped')}
            className={`br-glass-btn px-2.5 py-1 rounded-md font-medium cursor-pointer ${
              chartMode === 'grouped'
                ? 'bg-white text-[#171b3c] shadow-[0_2px_8px_rgba(76,91,150,0.14)]'
                : 'text-[#66708f] hover:text-[#171b3c]'
            }`}
          >
            Grouped
          </button>
        </div>
      </div>

      <div className="h-[245px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
            barCategoryGap={chartMode === 'stacked' ? '26%' : '18%'}
            onClick={(state) => {
              const idx = typeof state?.activeTooltipIndex === 'number' ? state.activeTooltipIndex : -1;
              const clicked = idx >= 0 ? data[idx] : undefined;
              if (clicked) onSelectProject(clicked.id);
            }}
          >
            <defs>
              <linearGradient id="brConfirmedGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#26C26D" />
                <stop offset="100%" stopColor="#18A957" />
              </linearGradient>
              <linearGradient id="brUnclearGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#F0B556" />
                <stop offset="100%" stopColor="#E6A23C" />
              </linearGradient>
              <linearGradient id="brMissingGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#E86A66" />
                <stop offset="100%" stopColor="#D9534F" />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 4" vertical={false} stroke="#e6e9f7" />
            <XAxis
              dataKey="shortName"
              tick={{ fill: '#515a7c', fontSize: 11.5, fontWeight: 500 }}
              axisLine={{ stroke: '#d6dcf5' }}
              tickLine={false}
              interval={0}
            />
            <YAxis
              allowDecimals={false}
              tick={{ fill: '#727b99', fontSize: 11.5 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              cursor={{ fill: 'rgba(119, 105, 216, 0.08)', radius: 8 }}
              content={<VerificationCustomTooltip />}
            />
            <Bar
              dataKey="Confirmed"
              stackId={chartMode === 'stacked' ? 'req' : undefined}
              fill="url(#brConfirmedGrad)"
              radius={chartMode === 'stacked' ? [0, 0, 0, 0] : [5, 5, 0, 0]}
              animationDuration={450}
              className="cursor-pointer"
            >
              {data.map((row) => (
                <Cell
                  key={row.id}
                  fillOpacity={!activeBriefId || row.id === activeBriefId ? 1 : 0.78}
                />
              ))}
            </Bar>
            <Bar
              dataKey="Unclear"
              stackId={chartMode === 'stacked' ? 'req' : undefined}
              fill="url(#brUnclearGrad)"
              radius={chartMode === 'stacked' ? [0, 0, 0, 0] : [5, 5, 0, 0]}
              animationDuration={450}
              className="cursor-pointer"
            >
              {data.map((row) => (
                <Cell
                  key={row.id}
                  fillOpacity={!activeBriefId || row.id === activeBriefId ? 1 : 0.78}
                />
              ))}
            </Bar>
            <Bar
              dataKey="Missing"
              stackId={chartMode === 'stacked' ? 'req' : undefined}
              fill="url(#brMissingGrad)"
              radius={[5, 5, 0, 0]}
              animationDuration={450}
              className="cursor-pointer"
            >
              {data.map((row) => (
                <Cell
                  key={row.id}
                  fillOpacity={!activeBriefId || row.id === activeBriefId ? 1 : 0.78}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function ReadinessCustomTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload?: ProjectChartRow }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  const bandLabel =
    row.readiness >= 80
      ? 'Ready to build'
      : row.readiness >= 60
      ? 'Needs review'
      : 'Needs clarification';

  return (
    <div className="rounded-xl bg-[#1a1f45]/95 backdrop-blur-md border border-[#8e82e9]/35 px-3.5 py-2.5 text-white shadow-[0_14px_32px_rgba(23,27,60,0.28)] min-w-[215px]">
      <div className="text-[12.5px] font-semibold leading-snug">{row.fullName}</div>
      <div className="text-[11px] text-[#b4bce0] mb-2">{row.clientName}</div>
      <div className="flex items-center justify-between gap-4 text-[12px] tabular-nums">
        <span className="text-[#c8c4f5]">Project Readiness</span>
        <span className="font-semibold text-white">{row.readiness} / 100</span>
      </div>
      <div className="flex items-center justify-between gap-4 text-[11.5px] mt-1 tabular-nums">
        <span className="text-[#b4bce0]">Open decisions</span>
        <span className="font-medium text-white">{row.openDecisions}</span>
      </div>
      <div className="pt-1.5 mt-1.5 border-t border-white/15 text-[10.5px] text-[#b4bce0]">
        {bandLabel} · Scope clarity score, not dev %
      </div>
    </div>
  );
}

export function ReadinessComparisonChart({
  data,
  activeBriefId,
  onSelectProject,
}: {
  data: ProjectChartRow[];
  activeBriefId?: string;
  onSelectProject: (briefId: string) => void;
}) {
  if (data.length === 0) {
    return (
      <div className="h-[220px] rounded-xl bg-[#f4f6ff]/70 border border-[#e6e9f7] flex flex-col items-center justify-center text-center px-6">
        <div className="text-[13.5px] font-semibold text-[#171b3c]">No projects to compare</div>
        <p className="text-[12px] text-[#66708f] mt-1">
          Adjust your filter or search query to compare readiness across projects.
        </p>
      </div>
    );
  }

  const sorted = [...data].sort((a, b) => b.readiness - a.readiness).slice(0, 6);
  const chartHeight = Math.max(210, Math.min(275, sorted.length * 44));

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#515a7c]">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#18A957]" />
            80+ Ready
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#7769d8]" />
            60–79 Review
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#E6A23C]" />
            &lt;60 Unclear
          </span>
        </div>
        <span className="text-[11px] text-[#727b99] tabular-nums">0–100 scale</span>
      </div>

      <div style={{ height: `${chartHeight}px` }} className="w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={sorted}
            layout="vertical"
            margin={{ top: 6, right: 16, left: 4, bottom: 0 }}
            onClick={(state) => {
              const idx = typeof state?.activeTooltipIndex === 'number' ? state.activeTooltipIndex : -1;
              const clicked = idx >= 0 ? sorted[idx] : undefined;
              if (clicked) onSelectProject(clicked.id);
            }}
          >
            <defs>
              <linearGradient id="brReadinessHigh" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#18A957" />
                <stop offset="100%" stopColor="#26C26D" />
              </linearGradient>
              <linearGradient id="brReadinessMid" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#6557c4" />
                <stop offset="100%" stopColor="#8e82e9" />
              </linearGradient>
              <linearGradient id="brReadinessLow" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#E6A23C" />
                <stop offset="100%" stopColor="#F0B556" />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 4" horizontal={false} stroke="#e6e9f7" />
            <XAxis
              type="number"
              domain={[0, 100]}
              ticks={[0, 25, 50, 75, 100]}
              tick={{ fill: '#727b99', fontSize: 11 }}
              axisLine={{ stroke: '#d6dcf5' }}
              tickLine={false}
            />
            <YAxis
              type="category"
              dataKey="shortName"
              width={110}
              tick={{ fill: '#171b3c', fontSize: 11.5, fontWeight: 500 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              cursor={{ fill: 'rgba(119, 105, 216, 0.08)' }}
              content={<ReadinessCustomTooltip />}
            />
            <ReferenceLine
              x={80}
              stroke="#7769d8"
              strokeDasharray="4 4"
              strokeOpacity={0.6}
            />
            <Bar
              dataKey="readiness"
              barSize={14}
              radius={[0, 7, 7, 0]}
              background={{ fill: '#eef1ff', radius: 7 }}
              animationDuration={450}
              className="cursor-pointer"
            >
              {sorted.map((entry) => {
                const fill =
                  entry.readiness >= 80
                    ? 'url(#brReadinessHigh)'
                    : entry.readiness >= 60
                    ? 'url(#brReadinessMid)'
                    : 'url(#brReadinessLow)';
                return (
                  <Cell
                    key={entry.id}
                    fill={fill}
                    fillOpacity={!activeBriefId || entry.id === activeBriefId ? 1 : 0.72}
                  />
                );
              })}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

interface DonutSlice {
  name: string;
  value: number;
  color: string;
  pct: number;
}

function DonutCustomTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload?: DonutSlice }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const slice = payload[0]?.payload;
  if (!slice) return null;

  return (
    <div className="rounded-xl bg-[#1a1f45]/95 backdrop-blur-md border border-[#8e82e9]/35 px-3 py-2 text-white shadow-[0_12px_28px_rgba(23,27,60,0.26)] text-[12px]">
      <div className="flex items-center gap-2 font-semibold">
        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: slice.color }} />
        <span>{slice.name}</span>
      </div>
      <div className="text-[#c8c4f5] tabular-nums mt-0.5">
        {slice.value} {slice.value === 1 ? 'requirement' : 'requirements'} ({slice.pct}%)
      </div>
    </div>
  );
}

export function RequirementDistributionDonut({
  confirmed,
  unclear,
  missing,
}: {
  confirmed: number;
  unclear: number;
  missing: number;
}) {
  const total = confirmed + unclear + missing;
  const confirmedPct = total > 0 ? Math.round((confirmed / total) * 100) : 0;
  const unclearPct = total > 0 ? Math.round((unclear / total) * 100) : 0;
  const missingPct = total > 0 ? Math.max(0, 100 - confirmedPct - unclearPct) : 0;

  const slices: DonutSlice[] = [
    { name: 'Confirmed', value: confirmed, color: '#18A957', pct: confirmedPct },
    { name: 'Unclear', value: unclear, color: '#E6A23C', pct: unclearPct },
    { name: 'Missing', value: missing, color: '#D9534F', pct: missingPct },
  ].filter((s) => s.value > 0);

  return (
    <div className="relative h-[170px] w-[170px] mx-auto shrink-0">
      {total === 0 ? (
        <div className="h-full w-full rounded-full border-[14px] border-dashed border-[#e1e5f7] flex flex-col items-center justify-center text-center">
          <span className="text-[22px] font-semibold text-[#171b3c] tabular-nums leading-none">
            0
          </span>
          <span className="text-[11px] font-medium text-[#66708f] mt-1">Requirements</span>
        </div>
      ) : (
        <>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={slices}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius={54}
                outerRadius={76}
                paddingAngle={slices.length > 1 ? 3 : 0}
                cornerRadius={6}
                stroke="none"
                animationDuration={450}
              >
                {slices.map((slice) => (
                  <Cell key={slice.name} fill={slice.color} />
                ))}
              </Pie>
              <Tooltip content={<DonutCustomTooltip />} />
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-[24px] font-semibold text-[#171b3c] tabular-nums leading-none">
              {total}
            </span>
            <span className="text-[11px] font-medium text-[#66708f] mt-1">
              {total === 1 ? 'Requirement' : 'Requirements'}
            </span>
          </div>
        </>
      )}
    </div>
  );
}
