import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  GitCompareArrows,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { useBriefStore } from '../hooks/briefContext';
import type { ProjectBrief, ScopeScenario } from '../types/brief';
import { formatShortDate } from '../utils/scoring';

export function ScopeTimeMachinePage() {
  const { activeBrief } = useBriefStore();
  if (!activeBrief) return null;
  return <ScopeTimeMachineInner key={activeBrief.id} activeBrief={activeBrief} />;
}

function ScopeTimeMachineInner({ activeBrief }: { activeBrief: ProjectBrief }) {
  const navigate = useNavigate();
  const { compareScopeScenario, updateScenarioStatus } = useBriefStore();

  const defaultBaseline = useMemo(() => {
    const confirmed = activeBrief.requirements
      .filter((r) => r.category === 'confirmed')
      .map((r) => r.title);
    return confirmed.length > 0
      ? confirmed.join('. ') + '.'
      : activeBrief.finalBrief.projectOverview;
  }, [activeBrief]);

  const [title, setTitle] = useState('');
  const [originalSummary, setOriginalSummary] = useState(defaultBaseline);
  const [proposedChange, setProposedChange] = useState('');
  const [isComparing, setIsComparing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedScenarioId, setSelectedScenarioId] = useState<string | null>(
    activeBrief.scenarios[0]?.id ?? null
  );

  const selectedScenario: ScopeScenario | null =
    activeBrief.scenarios.find((s) => s.id === selectedScenarioId) ??
    activeBrief.scenarios[0] ??
    null;

  const handleCompare = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!title.trim() || !originalSummary.trim() || !proposedChange.trim()) {
      setErrorMsg('Please provide a scenario title, baseline version, and proposed scope version.');
      return;
    }
    setIsComparing(true);
    try {
      const created = await compareScopeScenario(activeBrief.id, {
        title,
        originalSummary,
        proposedChange,
      });
      setSelectedScenarioId(created.id);
      setTitle('');
      setProposedChange('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to compare scope versions.');
    } finally {
      setIsComparing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[26px] font-semibold text-[#171b3c]">Change Tracker</h1>
        <p className="text-[14px] text-[#66708f] mt-1">
          Compare two versions of {activeBrief.name} to track newly requested features, removed items, and changed requirements before agreeing on new work.
        </p>
      </div>

      {/* Compare Two Versions Form */}
      <Card padding="lg">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <h2 className="text-[16.5px] font-semibold text-[#171b3c] flex items-center gap-2">
            <GitCompareArrows className="h-4 w-4 text-[#7769d8]" />
            Compare Scope Versions
          </h2>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            onClick={() => setOriginalSummary(defaultBaseline)}
          >
            Reset Baseline to Current Scope
          </Button>
        </div>

        {errorMsg && (
          <div className="mb-4 rounded-xl bg-[#FBEEED] border border-[#F2C6C4] p-3 text-[13px] text-[#A83834] flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleCompare} className="space-y-4">
          <div>
            <label
              htmlFor="scenario-title"
              className="block text-[12.5px] font-semibold text-[#171b3c] mb-1.5"
            >
              Change / Version Label
            </label>
            <input
              id="scenario-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., v2 Client Addendum: Add Multi-Warehouse Fulfillment & Remove Live GPS"
              className="w-full h-10 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13.5px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
              required
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="baseline-summary"
                className="block text-[12.5px] font-semibold text-[#171b3c] mb-1.5"
              >
                Version A (Baseline Scope)
              </label>
              <textarea
                id="baseline-summary"
                rows={4}
                value={originalSummary}
                onChange={(e) => setOriginalSummary(e.target.value)}
                className="w-full p-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] leading-relaxed focus:outline-none focus:bg-white focus:border-[#7769d8]"
                required
              />
            </div>

            <div>
              <label
                htmlFor="proposed-summary"
                className="block text-[12.5px] font-semibold text-[#171b3c] mb-1.5"
              >
                Version B (Proposed / Updated Client Scope)
              </label>
              <textarea
                id="proposed-summary"
                rows={4}
                value={proposedChange}
                onChange={(e) => setProposedChange(e.target.value)}
                placeholder="Describe newly requested features, removed items, or updated timelines (e.g., 'Client wants to add Apple Pay and move launch two weeks earlier')..."
                className="w-full p-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] leading-relaxed focus:outline-none focus:bg-white focus:border-[#7769d8]"
                required
              />
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              type="submit"
              variant="lime"
              disabled={isComparing}
              leftIcon={
                isComparing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <GitCompareArrows className="h-4 w-4" />
                )
              }
              rightIcon={!isComparing ? <ArrowRight className="h-4 w-4" /> : undefined}
            >
              {isComparing ? 'Comparing Versions...' : 'Compare Versions'}
            </Button>
          </div>
        </form>
      </Card>

      {/* Scenarios List & Diff Inspector */}
      {activeBrief.scenarios.length === 0 ? (
        <EmptyState
          icon={<GitCompareArrows className="h-5 w-5" />}
          title="No scope comparisons recorded yet"
          description="Paste a proposed scope change above to inspect added, removed, and changed requirements before agreeing to client changes."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Scenario Selector */}
          <div className="lg:col-span-4 space-y-2.5">
            <h2 className="text-[15px] font-semibold text-[#171b3c]">
              Recorded Comparisons ({activeBrief.scenarios.length})
            </h2>
            {activeBrief.scenarios.map((sc) => {
              const active = selectedScenario?.id === sc.id;
              return (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => setSelectedScenarioId(sc.id)}
                  className={`br-glass-btn w-full text-left p-4 rounded-2xl border cursor-pointer ${
                    active
                      ? 'bg-gradient-to-r from-[#26264f] to-[#5148a9] text-white border-white/25 shadow-[0_10px_26px_rgba(81,72,169,0.24)]'
                      : 'bg-white/70 text-[#171b3c] border-white/95 hover:bg-white shadow-[0_4px_14px_rgba(76,91,150,0.06)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <Badge
                      tone={
                        sc.status === 'accepted'
                          ? 'success'
                          : sc.status === 'rejected'
                          ? 'error'
                          : 'warning'
                      }
                    >
                      {sc.status.toUpperCase()}
                    </Badge>
                    <span
                      className={`text-[12px] font-semibold tabular-nums ${
                        sc.estimatedDebtDelta <= 0 ? 'text-[#5ce096]' : 'text-[#F4C46D]'
                      }`}
                    >
                      {sc.estimatedDebtDelta > 0 ? `+${sc.estimatedDebtDelta}` : sc.estimatedDebtDelta}{' '}
                      debt pts
                    </span>
                  </div>
                  <div className="text-[14px] font-semibold leading-snug">{sc.title}</div>
                  <div
                    className={`text-[11.5px] mt-1 ${
                      active ? 'text-[#c3cae8]' : 'text-[#66708f]'
                    }`}
                  >
                    {formatShortDate(sc.createdAt)}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Diff Detail */}
          {selectedScenario && (
            <Card padding="lg" className="lg:col-span-8 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-[#e6e9f7]">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <Badge
                      tone={
                        selectedScenario.status === 'accepted'
                          ? 'success'
                          : selectedScenario.status === 'rejected'
                          ? 'error'
                          : 'warning'
                      }
                    >
                      {selectedScenario.status}
                    </Badge>
                    <span className="text-[12px] text-[#66708f]">
                      Complexity Change:{' '}
                      <strong className="text-[#171b3c] tabular-nums">
                        {selectedScenario.estimatedDebtDelta > 0
                          ? `+${selectedScenario.estimatedDebtDelta} (More open items)`
                          : selectedScenario.estimatedDebtDelta < 0
                          ? `${selectedScenario.estimatedDebtDelta} (Fewer open items)`
                          : 'No change'}
                      </strong>
                    </span>
                  </div>
                  <h3 className="text-[19px] font-semibold text-[#171b3c]">
                    {selectedScenario.title}
                  </h3>
                  <p className="text-[13.5px] text-[#414b70] mt-1">
                    {selectedScenario.consequenceSummary}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={<Calendar className="h-3.5 w-3.5 text-[#7769d8]" />}
                    onClick={() =>
                      navigate(`/app/meetings?scenarioId=${encodeURIComponent(selectedScenario.id)}`)
                    }
                  >
                    Discuss in Meet
                  </Button>
                  <Button
                    variant={selectedScenario.status === 'accepted' ? 'primary' : 'secondary'}
                    size="sm"
                    onClick={() =>
                      void updateScenarioStatus(activeBrief.id, selectedScenario.id, 'accepted')
                    }
                  >
                    Accept
                  </Button>
                  <Button
                    variant={selectedScenario.status === 'rejected' ? 'danger' : 'secondary'}
                    size="sm"
                    onClick={() =>
                      void updateScenarioStatus(activeBrief.id, selectedScenario.id, 'rejected')
                    }
                  >
                    Reject
                  </Button>
                </div>
              </div>

              {/* Side-by-side summaries */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl bg-[#f4f6ff]/80 border border-[#d6dbf3] p-3.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#66708f] mb-1">
                    Baseline (Version A)
                  </div>
                  <p className="text-[13px] text-[#171b3c] leading-relaxed">
                    {selectedScenario.originalSummary}
                  </p>
                </div>
                <div className="rounded-xl bg-[#ece9ff]/60 border border-[#cfc8fb] p-3.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5148a9] mb-1">
                    Proposed (Version B)
                  </div>
                  <p className="text-[13px] text-[#171b3c] leading-relaxed">
                    {selectedScenario.proposedChange}
                  </p>
                </div>
              </div>

              {/* Added / Removed / Changed */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="rounded-xl bg-[#EAF7F0] border border-[#BCE6CE] p-3.5">
                  <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#117A40] mb-2">
                    <Plus className="h-3.5 w-3.5" />
                    Added ({selectedScenario.addedRequirements.length})
                  </div>
                  {selectedScenario.addedRequirements.length === 0 ? (
                    <p className="text-[12px] text-[#66708f]">None</p>
                  ) : (
                    <ul className="space-y-1.5 text-[12.5px] text-[#171b3c] list-disc pl-4">
                      {selectedScenario.addedRequirements.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-xl bg-[#FBEEED] border border-[#F2C6C4] p-3.5">
                  <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#A83834] mb-2">
                    <Minus className="h-3.5 w-3.5" />
                    Removed ({selectedScenario.removedRequirements.length})
                  </div>
                  {selectedScenario.removedRequirements.length === 0 ? (
                    <p className="text-[12px] text-[#66708f]">None</p>
                  ) : (
                    <ul className="space-y-1.5 text-[12.5px] text-[#171b3c] list-disc pl-4">
                      {selectedScenario.removedRequirements.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-xl bg-[#FDF5E8] border border-[#F4D9AC] p-3.5">
                  <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#9E6814] mb-2">
                    <RefreshCw className="h-3.5 w-3.5" />
                    Changed / Impacted ({selectedScenario.modifiedRequirements.length})
                  </div>
                  {selectedScenario.modifiedRequirements.length === 0 ? (
                    <p className="text-[12px] text-[#66708f]">None</p>
                  ) : (
                    <ul className="space-y-1.5 text-[12.5px] text-[#171b3c] list-disc pl-4">
                      {selectedScenario.modifiedRequirements.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {/* Downstream Consequences */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#e6e9f7]">
                <div>
                  <div className="text-[12.5px] font-semibold text-[#171b3c] mb-1.5">
                    Affected Components & Dependencies
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedScenario.affectedComponents.map((c, i) => (
                      <Badge key={i} tone="neutral">
                        {c}
                      </Badge>
                    ))}
                    {selectedScenario.dependencies.map((d, i) => (
                      <Badge key={`dep-${i}`} tone="warning">
                        Dep: {d}
                      </Badge>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-[12.5px] font-semibold text-[#171b3c] mb-1.5">
                    New Decisions & Client Questions
                  </div>
                  <ul className="space-y-1 text-[12.5px] text-[#414b70] list-disc pl-4">
                    {selectedScenario.newDecisionsRequired.map((d, i) => (
                      <li key={i}>{d}</li>
                    ))}
                    {selectedScenario.questionsForClient.map((q, i) => (
                      <li key={`q-${i}`} className="text-[#171b3c]">
                        Ask: {q}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
