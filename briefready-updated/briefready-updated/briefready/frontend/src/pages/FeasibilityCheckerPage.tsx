import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  GitBranch,
  IndianRupee,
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
import { useBriefStore } from '../hooks/briefContext';
import { getFeasibilityApi, runFeasibilityApi, selectTradeOffApi } from '../services/api';
import type { FeasibilityAssessment, FeasibilityConflict } from '../types/brief';

const STATUS_META = {
  feasible: { label: 'Feasible Scope', tone: 'success' as const },
  caution: { label: 'Needs Clarification', tone: 'warning' as const },
  infeasible: { label: 'High Conflict Risk', tone: 'error' as const },
  insufficient_info: { label: 'Missing Budget / Deadline', tone: 'neutral' as const },
};

const CATEGORY_LABELS: Record<string, string> = {
  BUDGET_CONFLICT: 'Budget Conflict',
  DEADLINE_CONFLICT: 'Deadline Conflict',
  REQUIREMENT_CONFLICT: 'Requirement Conflict',
  TECHNICAL_CONFLICT: 'Technical Conflict',
  DEPENDENCY_CONFLICT: 'Dependency Conflict',
  PERFORMANCE_CONFLICT: 'Performance Conflict',
};

export function FeasibilityCheckerPage() {
  const { activeBrief, showToast } = useBriefStore();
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
      showToast(err instanceof Error ? err.message : 'Unable to load feasibility check.', 'error');
    } finally {
      setLoading(false);
    }
  }, [briefId, showToast]);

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
      showToast('Feasibility and conflict analysis updated.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Feasibility check failed.', 'error');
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
      showToast('Trade-off option selected and conflict marked resolved.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not apply trade-off option.', 'error');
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

  if (!activeBrief) {
    return (
      <EmptyState
        icon={<ShieldAlert className="h-6 w-6" />}
        title="No active project selected"
        description="Select or analyze a project brief to run contradiction & feasibility intelligence."
      />
    );
  }

  const reqNodes = activeBrief.requirements.slice(0, 6);
  const conflictNodes = assessment?.conflicts ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-[26px] font-semibold text-[#171b3c]">
              Contradiction &amp; Feasibility Checker
            </h1>
            <HelpTip
              term="Feasibility Intelligence"
              explanation="Detects unrealistic budget/deadline pairs, mutually conflicting client expectations, and missing dependencies—and suggests actionable MVP trade-offs instead of rejecting projects."
            />
          </div>
          <p className="text-[14px] text-[#66708f] mt-1">
            Inspect conflicting constraints and explore realistic MVP trade-off paths for{' '}
            <strong className="text-[#171b3c]">{activeBrief.name}</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<RefreshCw className={`h-3.5 w-3.5 ${running ? 'animate-spin' : ''}`} />}
            disabled={running || loading}
            onClick={() => void handleRunCheck('demo')}
          >
            Recalculate Rules
          </Button>
          <Button
            variant="lime"
            size="sm"
            leftIcon={<Sparkles className="h-3.5 w-3.5" />}
            disabled={running || loading}
            onClick={() => void handleRunCheck('auto')}
          >
            {running ? 'Analyzing...' : 'Run Full Feasibility Check'}
          </Button>
        </div>
      </div>

      {/* Parameter Override Strip */}
      <Card padding="md">
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#66708f] mb-1">
              Hourly Rate ({assessment?.budgetCurrency || 'INR'})
            </label>
            <input
              type="number"
              min={1}
              value={hourlyRateInput}
              onChange={(e) => setHourlyRateInput(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#e6e9f7] bg-white/80 text-[13px] text-[#171b3c]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#66708f] mb-1">
              Test Budget Override (Optional)
            </label>
            <input
              type="number"
              min={0}
              placeholder="e.g. 20000"
              value={budgetOverride}
              onChange={(e) => setBudgetOverride(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#e6e9f7] bg-white/80 text-[13px] text-[#171b3c]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#66708f] mb-1">
              Test Deadline Days (Optional)
            </label>
            <input
              type="number"
              min={1}
              placeholder="e.g. 10"
              value={deadlineOverride}
              onChange={(e) => setDeadlineOverride(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#e6e9f7] bg-white/80 text-[13px] text-[#171b3c]"
            />
          </div>
          <Button
            variant="primary"
            size="sm"
            disabled={running}
            onClick={() => void handleRunCheck('auto')}
          >
            Apply &amp; Re-check
          </Button>
        </div>
      </Card>

      {loading ? (
        <Card padding="lg" className="flex items-center justify-center gap-2 py-12 text-[#66708f]">
          <Loader2 className="h-5 w-5 animate-spin text-[#7769d8]" />
          <span>Evaluating constraints and dependencies...</span>
        </Card>
      ) : assessment ? (
        <>
          {/* Summary Strip */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <Card padding="md" className="space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#66708f]">
                Feasibility Status
              </span>
              <div className="pt-1">
                <Badge tone={STATUS_META[assessment.status].tone} dot>
                  {STATUS_META[assessment.status].label}
                </Badge>
              </div>
              <p className="text-[12px] text-[#66708f] pt-1">{assessment.projectType}</p>
            </Card>

            <Card padding="md" className="space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#66708f]">
                Stated Client Budget
              </span>
              <p className="text-[20px] font-semibold text-[#171b3c] tabular-nums flex items-center gap-1">
                <IndianRupee className="h-4 w-4 text-[#7769d8]" />
                {assessment.budgetAmount !== null && assessment.budgetAmount !== undefined
                  ? `${assessment.budgetCurrency} ${assessment.budgetAmount.toLocaleString()}`
                  : 'Not Stated'}
              </p>
              <p className="text-[11px] text-[#727b99]">Never assumed unless stated</p>
            </Card>

            <Card padding="md" className="space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#66708f]">
                Stated Deadline &amp; Est. Effort
              </span>
              <p className="text-[20px] font-semibold text-[#171b3c] tabular-nums flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-[#7769d8]" />
                {assessment.deadlineDays ? `${assessment.deadlineDays} days` : 'Unstated'}
              </p>
              <p className="text-[11px] text-[#66708f]">
                Illustrative build: {assessment.estimatedMinHours}–{assessment.estimatedMaxHours} hrs
              </p>
            </Card>

            <Card padding="md" className="space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#66708f]">
                Platforms &amp; Conflicts
              </span>
              <p className="text-[20px] font-semibold text-[#171b3c] tabular-nums">
                {assessment.conflicts.length} conflict(s)
              </p>
              <p className="text-[11px] text-[#66708f]">
                {assessment.platforms.join(', ') || 'Web'}
              </p>
            </Card>
          </div>

          <Card padding="md" className="bg-[#f7f8fd]/80 border-[#dde2f5]">
            <p className="text-[13px] text-[#3c4568]">{assessment.summary}</p>
            {assessment.assumptions.length > 0 && (
              <p className="text-[11px] text-[#727b99] mt-1.5">
                Assumptions: {assessment.assumptions.join(' • ')}
              </p>
            )}
          </Card>

          {/* Interactive Visual Conflict Graph + Detail Panel */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <Card padding="md" className="xl:col-span-7 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[15px] font-semibold text-[#171b3c] flex items-center gap-2">
                  <GitBranch className="h-4 w-4 text-[#7769d8]" />
                  Interactive Constraint &amp; Conflict Graph
                </h2>
                <span className="text-[11px] text-[#727b99]">Click a conflict node to inspect</span>
              </div>

              <div className="rounded-xl border border-[#e6e9f7] bg-gradient-to-br from-[#f9faff] to-[#eef1fc] p-3 overflow-x-auto">
                <svg viewBox="0 0 680 340" className="w-full min-w-[540px] h-[320px]">
                  {/* Edges connecting Requirements -> Conflicts -> Budget/Deadline */}
                  {conflictNodes.map((c, idx) => {
                    const cy = 65 + idx * 78;
                    return (
                      <g key={`edges-${c.id}`}>
                        {reqNodes.slice(0, 4).map((r, rIdx) => {
                          const ry = 45 + rIdx * 68;
                          return (
                            <line
                              key={`${c.id}-${r.id}`}
                              x1={165}
                              y1={ry + 18}
                              x2={275}
                              y2={cy + 20}
                              stroke={c.id === activeConflict?.id ? '#7769d8' : '#cbd3ef'}
                              strokeWidth={c.id === activeConflict?.id ? 2 : 1.2}
                              strokeDasharray={c.resolved ? '4 4' : undefined}
                            />
                          );
                        })}
                        <line
                          x1={445}
                          y1={cy + 20}
                          x2={530}
                          y2={c.category === 'DEADLINE_CONFLICT' ? 190 : 95}
                          stroke={c.severity === 'high' && !c.resolved ? '#d9534f' : '#8b95b7'}
                          strokeWidth={2}
                        />
                      </g>
                    );
                  })}

                  {/* Requirement Nodes */}
                  {reqNodes.map((r, idx) => {
                    const y = 30 + idx * 50;
                    return (
                      <g key={r.id}>
                        <rect
                          x={14}
                          y={y}
                          width={150}
                          height={36}
                          rx={10}
                          fill="#ffffff"
                          stroke="#cfd6f0"
                        />
                        <text x={24} y={y + 15} fontSize="10" fontWeight="700" fill="#5148a9">
                          {r.requirementCode || `BR-${idx + 1}`}
                        </text>
                        <text x={24} y={y + 29} fontSize="10" fill="#171b3c">
                          {r.title.slice(0, 20)}
                          {r.title.length > 20 ? '…' : ''}
                        </text>
                      </g>
                    );
                  })}

                  {/* Conflict Center Nodes */}
                  {conflictNodes.length === 0 ? (
                    <g>
                      <rect x={255} y={140} width={180} height={48} rx={12} fill="#edf8f1" stroke="#8fd1a6" />
                      <text x={345} y={168} textAnchor="middle" fontSize="12" fontWeight="600" fill="#1f6f43">
                        No Active Conflicts
                      </text>
                    </g>
                  ) : (
                    conflictNodes.map((c, idx) => {
                      const y = 45 + idx * 78;
                      const isSel = c.id === activeConflict?.id;
                      const stroke = c.resolved ? '#56a678' : c.severity === 'high' ? '#d9534f' : '#d69e2e';
                      const fill = c.resolved ? '#f0faf4' : isSel ? '#f4f1ff' : '#ffffff';
                      return (
                        <g
                          key={c.id}
                          onClick={() => setSelectedConflictId(c.id)}
                          style={{ cursor: 'pointer' }}
                        >
                          <rect
                            x={275}
                            y={y}
                            width={170}
                            height={44}
                            rx={12}
                            fill={fill}
                            stroke={stroke}
                            strokeWidth={isSel ? 2.5 : 1.5}
                          />
                          <text x={286} y={y + 17} fontSize="10" fontWeight="700" fill={stroke}>
                            {CATEGORY_LABELS[c.category] || c.category}
                          </text>
                          <text x={286} y={y + 33} fontSize="10.5" fill="#171b3c">
                            {c.title.slice(0, 23)}
                            {c.title.length > 23 ? '…' : ''}
                          </text>
                        </g>
                      );
                    })
                  )}

                  {/* Constraint Target Nodes */}
                  <g>
                    <rect x={530} y={70} width={136} height={48} rx={12} fill="#26264f" />
                    <text x={598} y={90} textAnchor="middle" fontSize="10" fill="#dcd7ff">
                      BUDGET CAP
                    </text>
                    <text x={598} y={107} textAnchor="middle" fontSize="11.5" fontWeight="700" fill="#ffffff">
                      {assessment.budgetAmount !== null && assessment.budgetAmount !== undefined
                        ? `${assessment.budgetCurrency} ${assessment.budgetAmount.toLocaleString()}`
                        : 'Unstated'}
                    </text>

                    <rect x={530} y={165} width={136} height={48} rx={12} fill="#26264f" />
                    <text x={598} y={185} textAnchor="middle" fontSize="10" fill="#dcd7ff">
                      DEADLINE TARGET
                    </text>
                    <text x={598} y={202} textAnchor="middle" fontSize="11.5" fontWeight="700" fill="#ffffff">
                      {assessment.deadlineDays ? `${assessment.deadlineDays} days` : 'Unstated'}
                    </text>

                    <rect x={530} y={255} width={136} height={48} rx={12} fill="#ffffff" stroke="#cfd6f0" />
                    <text x={598} y={275} textAnchor="middle" fontSize="10" fill="#66708f">
                      PLATFORMS
                    </text>
                    <text x={598} y={292} textAnchor="middle" fontSize="11" fontWeight="600" fill="#171b3c">
                      {assessment.platforms.join(' + ') || 'Web'}
                    </text>
                  </g>
                </svg>
              </div>
            </Card>

            {/* Selected Conflict & Trade-off Inspector */}
            <Card padding="md" className="xl:col-span-5 space-y-4">
              {activeConflict ? (
                <motion.div
                  key={activeConflict.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="space-y-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <Badge
                        tone={
                          activeConflict.resolved
                            ? 'success'
                            : activeConflict.severity === 'high'
                              ? 'error'
                              : 'warning'
                        }
                      >
                        {CATEGORY_LABELS[activeConflict.category] || activeConflict.category}
                      </Badge>
                      <h3 className="text-[16px] font-semibold text-[#171b3c] mt-2">
                        {activeConflict.title}
                      </h3>
                    </div>
                    {activeConflict.resolved && (
                      <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[#2c7a4b]">
                        <CheckCircle2 className="h-4 w-4" /> Resolved
                      </span>
                    )}
                  </div>

                  <p className="text-[13px] text-[#3c4568] leading-relaxed">
                    {activeConflict.explanation}
                  </p>

                  {activeConflict.supportingEvidence && (
                    <div className="rounded-lg bg-[#f4f6fc] border border-[#e2e6f5] px-3 py-2 text-[12px] text-[#4c5577]">
                      <strong className="text-[#171b3c]">Evidence:</strong>{' '}
                      {activeConflict.supportingEvidence}
                    </div>
                  )}

                  <div className="space-y-2.5">
                    <h4 className="text-[12px] font-semibold uppercase tracking-wider text-[#66708f]">
                      Trade-Off Options ({activeConflict.tradeoffs.length})
                    </h4>
                    {activeConflict.tradeoffs.map((opt) => (
                      <div
                        key={opt.id}
                        className={`rounded-xl border p-3 space-y-2 transition ${
                          opt.isSelected
                            ? 'bg-[#edf8f1]/80 border-[#8fd1a6]'
                            : 'bg-white/75 border-[#e6e9f7]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[13px] font-semibold text-[#171b3c]">
                            Option {opt.optionLabel}: {opt.title}
                          </span>
                          <Button
                            size="sm"
                            variant={opt.isSelected ? 'secondary' : 'primary'}
                            disabled={selectingId === opt.id}
                            onClick={() => void handleSelectTradeOff(activeConflict.id, opt.id)}
                          >
                            {opt.isSelected ? 'Selected' : 'Choose'}
                          </Button>
                        </div>
                        <p className="text-[12px] text-[#4c5577]">{opt.whatChanges}</p>
                        <div className="grid grid-cols-2 gap-2 text-[11px] text-[#66708f]">
                          <div>
                            <strong className="text-[#171b3c]">Timeline:</strong> {opt.timelineImpact}
                          </div>
                          <div>
                            <strong className="text-[#171b3c]">Budget:</strong> {opt.budgetImpact}
                          </div>
                        </div>
                        {opt.removedOrPostponed.length > 0 && (
                          <p className="text-[11px] text-[#727b99]">
                            Deferred: {opt.removedOrPostponed.join(', ')}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </motion.div>
              ) : (
                <div className="flex flex-col items-center justify-center py-10 text-center space-y-2">
                  <AlertTriangle className="h-6 w-6 text-[#56a678]" />
                  <p className="text-[14px] font-medium text-[#171b3c]">
                    No active conflicts found
                  </p>
                  <p className="text-[12px] text-[#66708f]">
                    Try testing tighter budget or deadline overrides above to explore MVP trade-offs.
                  </p>
                </div>
              )}
            </Card>
          </div>
        </>
      ) : null}
    </div>
  );
}
