import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { RequirementItem } from '../../types/brief';
import type { BreakdownBarDatum } from './insightsUtils';

interface DonutSlice {
  key: RequirementItem['category'];
  name: string;
  value: number;
  color: string;
  pct: number;
}

function DonutTooltip({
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

export function RequirementDistributionChart({
  confirmed,
  unclear,
  missing,
  selectedCategory,
  onSelectCategory,
}: {
  confirmed: number;
  unclear: number;
  missing: number;
  selectedCategory: 'all' | RequirementItem['category'] | 'risks';
  onSelectCategory: (category: 'all' | RequirementItem['category']) => void;
}) {
  const total = confirmed + unclear + missing;
  const confirmedPct = total > 0 ? Math.round((confirmed / total) * 100) : 0;
  const unclearPct = total > 0 ? Math.round((unclear / total) * 100) : 0;
  const missingPct = total > 0 ? Math.max(0, 100 - confirmedPct - unclearPct) : 0;

  const allSlices: DonutSlice[] = [
    { key: 'confirmed', name: 'Confirmed', value: confirmed, color: '#18A957', pct: confirmedPct },
    { key: 'unclear', name: 'Unclear', value: unclear, color: '#E6A23C', pct: unclearPct },
    { key: 'missing', name: 'Missing', value: missing, color: '#D9534F', pct: missingPct },
  ];

  const visibleSlices = allSlices.filter((s) => s.value > 0);

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      <div className="relative h-[185px] w-[185px] shrink-0">
        {total === 0 ? (
          <div className="h-full w-full rounded-full border-[14px] border-dashed border-[#e1e5f7] flex flex-col items-center justify-center text-center">
            <span className="text-[24px] font-semibold text-[#171b3c] tabular-nums leading-none">
              0
            </span>
            <span className="text-[11px] font-medium text-[#66708f] mt-1">Requirements</span>
          </div>
        ) : (
          <>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={visibleSlices}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={58}
                  outerRadius={82}
                  paddingAngle={visibleSlices.length > 1 ? 3 : 0}
                  cornerRadius={6}
                  stroke="none"
                  animationDuration={450}
                  onClick={(_data, index) => {
                    const entry = visibleSlices[index];
                    if (entry) {
                      onSelectCategory(selectedCategory === entry.key ? 'all' : entry.key);
                    }
                  }}
                  className="cursor-pointer focus:outline-none"
                >
                  {visibleSlices.map((slice) => (
                    <Cell
                      key={slice.key}
                      fill={slice.color}
                      fillOpacity={
                        selectedCategory === 'all' ||
                        selectedCategory === 'risks' ||
                        selectedCategory === slice.key
                          ? 1
                          : 0.32
                      }
                    />
                  ))}
                </Pie>
                <Tooltip content={<DonutTooltip />} />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-[26px] font-semibold text-[#171b3c] tabular-nums leading-none">
                {total}
              </span>
              <span className="text-[11px] font-medium text-[#66708f] mt-1">
                {total === 1 ? 'Requirement' : 'Requirements'}
              </span>
            </div>
          </>
        )}
      </div>

      <div className="flex-1 w-full space-y-2">
        {allSlices.map((item) => {
          const isSelected = selectedCategory === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onSelectCategory(isSelected ? 'all' : item.key)}
              className={`br-glass-btn w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border text-left cursor-pointer ${
                isSelected
                  ? 'bg-white border-[#7769d8] shadow-[0_6px_16px_rgba(119,105,216,0.14)]'
                  : 'bg-white/65 border-[#e6e9f7] hover:bg-white hover:border-[#cfc9f9]'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="h-2.5 w-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: item.color }}
                />
                <span className="text-[13px] font-medium text-[#171b3c]">{item.name}</span>
              </div>
              <div className="flex items-center gap-2.5 tabular-nums shrink-0">
                <span className="text-[14px] font-semibold text-[#171b3c]">{item.value}</span>
                <span className="text-[11.5px] font-medium text-[#66708f] w-9 text-right">
                  {item.pct}%
                </span>
              </div>
            </button>
          );
        })}
        <p className="text-[11.5px] text-[#66708f] pt-1">
          Click a segment or row to filter the Requirement Explorer below.
        </p>
      </div>
    </div>
  );
}

function GroupedBreakdownTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload?: BreakdownBarDatum }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div className="rounded-xl bg-[#1a1f45]/95 backdrop-blur-md border border-[#8e82e9]/35 px-3.5 py-2.5 text-white shadow-[0_14px_32px_rgba(23,27,60,0.28)] min-w-[185px]">
      <div className="text-[12.5px] font-semibold mb-2">{row.label}</div>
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
          <span>Group total</span>
          <span className="font-semibold text-white">{row.total}</span>
        </div>
      </div>
    </div>
  );
}

export function RequirementBreakdownBarChart({
  impactData,
  scopeData,
}: {
  impactData: BreakdownBarDatum[];
  scopeData: BreakdownBarDatum[];
}) {
  const [groupBy, setGroupBy] = useState<'impact' | 'scope'>('impact');
  const activeData = groupBy === 'impact' ? impactData : scopeData;
  const hasAnyRequirements = activeData.some((d) => d.total > 0);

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
          aria-label="Group requirements by"
        >
          <button
            type="button"
            onClick={() => setGroupBy('impact')}
            className={`br-glass-btn px-2.5 py-1 rounded-md font-medium cursor-pointer ${
              groupBy === 'impact'
                ? 'bg-white text-[#171b3c] shadow-[0_1px_4px_rgba(76,91,150,0.12)]'
                : 'text-[#66708f] hover:text-[#171b3c]'
            }`}
          >
            By Impact
          </button>
          <button
            type="button"
            onClick={() => setGroupBy('scope')}
            className={`br-glass-btn px-2.5 py-1 rounded-md font-medium cursor-pointer ${
              groupBy === 'scope'
                ? 'bg-white text-[#171b3c] shadow-[0_1px_4px_rgba(76,91,150,0.12)]'
                : 'text-[#66708f] hover:text-[#171b3c]'
            }`}
          >
            By Priority
          </button>
        </div>
      </div>

      {!hasAnyRequirements ? (
        <div className="h-[215px] rounded-xl bg-[#f4f6ff]/70 border border-[#e6e9f7] flex items-center justify-center text-[13px] text-[#66708f]">
          No requirements extracted yet for this project.
        </div>
      ) : (
        <div className="h-[215px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={activeData}
              margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
              barGap={4}
              barCategoryGap="24%"
            >
              <defs>
                <linearGradient id="insConfirmedGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#26C26D" />
                  <stop offset="100%" stopColor="#18A957" />
                </linearGradient>
                <linearGradient id="insUnclearGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#F0B556" />
                  <stop offset="100%" stopColor="#E6A23C" />
                </linearGradient>
                <linearGradient id="insMissingGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#E86A66" />
                  <stop offset="100%" stopColor="#D9534F" />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 4" vertical={false} stroke="#e6e9f7" />
              <XAxis
                dataKey="label"
                tick={{ fill: '#515a7c', fontSize: 11.5, fontWeight: 500 }}
                axisLine={{ stroke: '#d6dcf5' }}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fill: '#727b99', fontSize: 11.5 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                cursor={{ fill: 'rgba(119, 105, 216, 0.08)', radius: 8 }}
                content={<GroupedBreakdownTooltip />}
              />
              <Bar
                dataKey="Confirmed"
                fill="url(#insConfirmedGrad)"
                radius={[5, 5, 0, 0]}
                maxBarSize={26}
                animationDuration={450}
              />
              <Bar
                dataKey="Unclear"
                fill="url(#insUnclearGrad)"
                radius={[5, 5, 0, 0]}
                maxBarSize={26}
                animationDuration={450}
              />
              <Bar
                dataKey="Missing"
                fill="url(#insMissingGrad)"
                radius={[5, 5, 0, 0]}
                maxBarSize={26}
                animationDuration={450}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

export type CombinedChartView = 'status' | 'impact' | 'priority';

export function CombinedRequirementChart({
  confirmed,
  unclear,
  missing,
  impactData,
  scopeData,
  selectedCategory,
  onSelectCategory,
}: {
  confirmed: number;
  unclear: number;
  missing: number;
  impactData: BreakdownBarDatum[];
  scopeData: BreakdownBarDatum[];
  selectedCategory: 'all' | RequirementItem['category'] | 'risks';
  onSelectCategory: (category: 'all' | RequirementItem['category']) => void;
}) {
  const [view, setView] = useState<CombinedChartView>('status');
  const activeBarData = view === 'impact' ? impactData : scopeData;
  const hasAnyBarData = activeBarData.some((d) => d.total > 0);

  const total = confirmed + unclear + missing;
  const confirmedPct = total > 0 ? Math.round((confirmed / total) * 100) : 0;
  const unclearPct = total > 0 ? Math.round((unclear / total) * 100) : 0;
  const missingPct = total > 0 ? Math.max(0, 100 - confirmedPct - unclearPct) : 0;

  const allSlices: DonutSlice[] = [
    { key: 'confirmed', name: 'Confirmed', value: confirmed, color: '#18A957', pct: confirmedPct },
    { key: 'unclear', name: 'Unclear', value: unclear, color: '#E6A23C', pct: unclearPct },
    { key: 'missing', name: 'Missing', value: missing, color: '#D9534F', pct: missingPct },
  ];
  const visibleSlices = allSlices.filter((s) => s.value > 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-[16.5px] font-semibold text-[#171b3c]">Requirement Breakdown</h2>
          <p className="text-[12.5px] text-[#66708f] mt-0.5">
            {view === 'status'
              ? 'Click any status to filter the Requirement Explorer below.'
              : view === 'impact'
              ? 'How clear your requirements are across business impact levels.'
              : 'How clear your requirements are across project priority groups.'}
          </p>
        </div>

        <div
          className="inline-flex items-center rounded-xl bg-[#eef1ff]/90 border border-[#dce1f7] p-0.5 text-[12px] self-start sm:self-auto"
          role="group"
          aria-label="Requirement analytics view"
        >
          {(
            [
              { id: 'status', label: 'By Status' },
              { id: 'impact', label: 'By Impact' },
              { id: 'priority', label: 'By Priority' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
              className={`br-glass-btn px-3 py-1 rounded-lg font-medium cursor-pointer ${
                view === item.id
                  ? 'bg-white text-[#171b3c] shadow-[0_2px_8px_rgba(76,91,150,0.14)]'
                  : 'text-[#66708f] hover:text-[#171b3c]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {view === 'status' ? (
        <div className="flex flex-col sm:flex-row items-center gap-6 py-1">
          <div className="relative h-[180px] w-[180px] shrink-0">
            {total === 0 ? (
              <div className="h-full w-full rounded-full border-[14px] border-dashed border-[#e1e5f7] flex flex-col items-center justify-center text-center">
                <span className="text-[22px] font-semibold text-[#171b3c] tabular-nums leading-none">
                  0
                </span>
                <span className="text-[11px] font-medium text-[#66708f] mt-1">Items</span>
              </div>
            ) : (
              <>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={visibleSlices}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={56}
                      outerRadius={80}
                      paddingAngle={visibleSlices.length > 1 ? 3 : 0}
                      cornerRadius={6}
                      stroke="none"
                      animationDuration={450}
                      onClick={(_data, index) => {
                        const entry = visibleSlices[index];
                        if (entry) {
                          onSelectCategory(selectedCategory === entry.key ? 'all' : entry.key);
                        }
                      }}
                      className="cursor-pointer focus:outline-none"
                    >
                      {visibleSlices.map((slice) => (
                        <Cell
                          key={slice.name}
                          fill={slice.color}
                          fillOpacity={
                            selectedCategory === 'all' ||
                            selectedCategory === 'risks' ||
                            selectedCategory === slice.key
                              ? 1
                              : 0.3
                          }
                        />
                      ))}
                    </Pie>
                    <Tooltip content={<DonutTooltip />} />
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

          <div className="flex-1 w-full space-y-2">
            {allSlices.map((item) => {
              const isSelected = selectedCategory === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onSelectCategory(isSelected ? 'all' : item.key)}
                  className={`br-glass-btn w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border text-left cursor-pointer ${
                    isSelected
                      ? 'bg-white border-[#7769d8] shadow-[0_6px_16px_rgba(119,105,216,0.14)]'
                      : 'bg-white/65 border-[#e6e9f7] hover:bg-white hover:border-[#cfc9f9]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="text-[13px] font-medium text-[#171b3c]">{item.name}</span>
                  </div>
                  <div className="flex items-center gap-2.5 tabular-nums shrink-0">
                    <span className="text-[14px] font-semibold text-[#171b3c]">{item.value}</span>
                    <span className="text-[11.5px] font-medium text-[#66708f] w-9 text-right">
                      {item.pct}%
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : !hasAnyBarData ? (
        <div className="h-[205px] rounded-xl bg-[#f4f6ff]/70 border border-[#e6e9f7] flex items-center justify-center text-[13px] text-[#66708f]">
          No requirements extracted yet for this project.
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="flex items-center gap-4 text-[12px] text-[#515a7c]">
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
          <div className="h-[195px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={activeBarData}
                margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
                barGap={4}
                barCategoryGap="24%"
              >
                <defs>
                  <linearGradient id="combConfirmedGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#26C26D" />
                    <stop offset="100%" stopColor="#18A957" />
                  </linearGradient>
                  <linearGradient id="combUnclearGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#F0B556" />
                    <stop offset="100%" stopColor="#E6A23C" />
                  </linearGradient>
                  <linearGradient id="combMissingGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#E86A66" />
                    <stop offset="100%" stopColor="#D9534F" />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 4" vertical={false} stroke="#e6e9f7" />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#515a7c', fontSize: 11.5, fontWeight: 500 }}
                  axisLine={{ stroke: '#d6dcf5' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: '#727b99', fontSize: 11.5 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(119, 105, 216, 0.08)', radius: 8 }}
                  content={<GroupedBreakdownTooltip />}
                />
                <Bar
                  dataKey="Confirmed"
                  fill="url(#combConfirmedGrad)"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={26}
                  animationDuration={450}
                />
                <Bar
                  dataKey="Unclear"
                  fill="url(#combUnclearGrad)"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={26}
                  animationDuration={450}
                />
                <Bar
                  dataKey="Missing"
                  fill="url(#combMissingGrad)"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={26}
                  animationDuration={450}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}
