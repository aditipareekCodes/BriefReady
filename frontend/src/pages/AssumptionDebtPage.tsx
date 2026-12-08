import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  HelpCircle,
  Info,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ImpactBadge } from '../components/ui/StatusBadge';
import { HelpTip } from '../components/ui/HelpTip';
import { useBriefStore } from '../hooks/briefContext';

export function AssumptionDebtPage() {
  const navigate = useNavigate();
  const { activeBrief, getScores, resolveDecision, reopenDecision, deferDecision } =
    useBriefStore();
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({});

  if (!activeBrief) return null;
  const scores = getScores(activeBrief);

  const openDecisions = activeBrief.decisions.filter((d) => d.status === 'open');
  const resolvedDecisions = activeBrief.decisions.filter((d) => d.status !== 'open');

  const debtBand =
    scores.openDecisionsCount === 0
      ? { label: 'All Decisions Confirmed', tone: 'success' as const }
      : scores.highImpactOpenCount > 0
      ? { label: 'Needs Client Confirmation First', tone: 'error' as const }
      : { label: 'A Few Details to Confirm', tone: 'warning' as const };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-[26px] font-semibold text-[#171b3c]">Open Decisions</h1>
            <HelpTip
              term="Open Decisions"
              explanation="Questions or missing details that should be confirmed with your client before design or development begins."
            />
          </div>
          <p className="text-[14px] text-[#66708f] mt-1">
            Confirm unresolved details with your client before starting work on{' '}
            <strong className="text-[#171b3c]">{activeBrief.name}</strong>.
          </p>
        </div>
        <Button
          variant="secondary"
          leftIcon={<HelpCircle className="h-4 w-4 text-[#7769d8]" />}
          onClick={() => navigate('/app/questions')}
        >
          Prepare Questions for Client
        </Button>
      </div>

      {/* Summary & Action Guidance */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card dark padding="lg" className="lg:col-span-5 flex flex-col justify-between space-y-5">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 border border-white/15 text-[#c8c4f5] text-[11.5px] font-semibold uppercase tracking-wide">
                <ShieldAlert className="h-3.5 w-3.5" />
                Decisions Awaiting Confirmation
              </span>
              <Badge tone={debtBand.tone}>{debtBand.label}</Badge>
            </div>

            <div className="flex items-baseline gap-2 mt-2">
              <span className="text-[48px] font-semibold text-white tabular-nums leading-none">
                {openDecisions.length}
              </span>
              <span className="text-[15px] text-[#b4bce0]">
                {openDecisions.length === 1 ? 'decision to confirm' : 'decisions to confirm'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2.5 mt-5">
              <div className="rounded-xl bg-white/7 border border-white/12 p-3">
                <div className="text-[11px] text-[#b4bce0]">High Impact</div>
                <div className="text-[18px] font-semibold text-white tabular-nums mt-0.5">
                  {scores.highImpactOpenCount}
                </div>
              </div>
              <div className="rounded-xl bg-white/7 border border-white/12 p-3">
                <div className="text-[11px] text-[#b4bce0]">Unclear or Missing</div>
                <div className="text-[18px] font-semibold text-[#F4C46D] tabular-nums mt-0.5">
                  {scores.unclearCount + scores.missingCount}
                </div>
              </div>
              <div className="rounded-xl bg-white/7 border border-white/12 p-3">
                <div className="text-[11px] text-[#b4bce0]">Open Concerns</div>
                <div className="text-[18px] font-semibold text-[#F28B82] tabular-nums mt-0.5">
                  {scores.unresolvedRisksCount}
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-white/7 border border-white/12 p-3 text-[12px] text-[#c3cae8] flex items-start gap-2">
            <Info className="h-4 w-4 text-[#b5aeff] shrink-0 mt-0.5" />
            <span>
              Resolving decisions early prevents unexpected scope changes, rework, and awkward conversations later.
            </span>
          </div>
        </Card>

        {/* Freelancer-friendly Breakdown & Next Steps */}
        <Card padding="lg" className="lg:col-span-7 flex flex-col justify-between space-y-4">
          <div className="space-y-2">
            <h2 className="text-[16.5px] font-semibold text-[#171b3c]">
              What Still Needs Confirmation
            </h2>
            <p className="text-[13px] text-[#66708f]">
              Every item below is something mentioned briefly or left out of the client&apos;s notes. Confirm these yourself or send a quick questionnaire to your client.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[13px]">
            <div className="rounded-xl border border-[#e6e9f7] bg-white/60 p-3.5 space-y-1">
              <div className="text-[12px] text-[#66708f]">Decisions Awaiting Confirmation</div>
              <div className="text-[20px] font-semibold text-[#171b3c] tabular-nums">
                {openDecisions.length}
              </div>
              <p className="text-[11.5px] text-[#66708f]">
                E.g. payment providers, user roles, or launch dates.
              </p>
            </div>

            <div className="rounded-xl border border-[#e6e9f7] bg-white/60 p-3.5 space-y-1">
              <div className="text-[12px] text-[#66708f]">Unclear or Missing</div>
              <div className="text-[20px] font-semibold text-[#E6A23C] tabular-nums">
                {scores.unclearCount + scores.missingCount}
              </div>
              <p className="text-[11.5px] text-[#66708f]">
                Features that need more detail from your client.
              </p>
            </div>

            <div className="rounded-xl border border-[#e6e9f7] bg-white/60 p-3.5 space-y-1">
              <div className="text-[12px] text-[#66708f]">Open Concerns</div>
              <div className="text-[20px] font-semibold text-[#D9534F] tabular-nums">
                {scores.unresolvedRisksCount}
              </div>
              <p className="text-[11.5px] text-[#66708f]">
                Conflicting statements or timeline risks.
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-[#f4f6ff]/80 border border-[#e6e9f7] px-3.5 py-2.5 text-[12.5px] text-[#414b70]">
            <strong className="text-[#171b3c]">Next step: </strong>
            Confirm any decisions you already discussed below, or open{' '}
            <button
              type="button"
              onClick={() => navigate('/app/questions')}
              className="font-semibold text-[#5148a9] hover:underline cursor-pointer"
            >
              Questions for Client
            </button>{' '}
            to send everything to {activeBrief.clientName}.
          </div>
        </Card>
      </div>

      {/* Interactive Decisions Queue */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[17px] font-semibold text-[#171b3c] flex items-center gap-2">
            <Clock className="h-4 w-4 text-[#E6A23C]" />
            Decisions to Confirm ({openDecisions.length})
          </h2>
          <span className="text-[12.5px] text-[#66708f]">
            Confirm decisions below as soon as you align with your client
          </span>
        </div>

        {openDecisions.length === 0 ? (
          <Card padding="lg" className="!bg-[#EAF7F0]/90 !border-[#BCE6CE] text-center">
            <CheckCircle2 className="h-7 w-7 text-[#18A957] mx-auto mb-2" />
            <div className="text-[15px] font-semibold text-[#117A40]">
              Zero Open Decisions Remaining
            </div>
            <p className="text-[13px] text-[#117A40]/90 mt-1">
              All architectural and scope decisions for {activeBrief.name} have been addressed.
            </p>
          </Card>
        ) : (
          <div className="space-y-3">
            {openDecisions.map((decision) => (
              <Card key={decision.id} padding="md" className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <ImpactBadge level={decision.impactLevel} />
                      <Badge tone="neutral">{decision.urgency.replace('_', ' ')}</Badge>
                      <span className="text-[12px] text-[#66708f]">
                        {decision.affectedComponent}
                      </span>
                    </div>
                    <h3 className="text-[15.5px] font-semibold text-[#171b3c]">{decision.title}</h3>
                    <p className="text-[13px] text-[#414b70]">{decision.description}</p>
                  </div>
                </div>

                <div className="rounded-xl bg-[#f4f6ff]/80 border border-[#e6e9f7] px-3 py-2 text-[12.5px] text-[#414b70]">
                  <strong className="text-[#171b3c]">Recommended Action: </strong>
                  {decision.recommendedAction}
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={answerDrafts[decision.id] ?? ''}
                    onChange={(e) =>
                      setAnswerDrafts((prev) => ({ ...prev, [decision.id]: e.target.value }))
                    }
                    placeholder="Record decision or leave blank to accept recommended action..."
                    className="flex-1 h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                  />
                  <div className="flex items-center gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void deferDecision(activeBrief.id, decision.id)}
                    >
                      Defer
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        void resolveDecision(
                          activeBrief.id,
                          decision.id,
                          answerDrafts[decision.id]?.trim() || undefined
                        );
                      }}
                    >
                      Resolve Decision
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Resolved / Deferred History */}
      {resolvedDecisions.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-[16px] font-semibold text-[#171b3c]">
            Resolved & Deferred Decisions ({resolvedDecisions.length})
          </h2>
          <div className="space-y-2.5">
            {resolvedDecisions.map((decision) => (
              <Card key={decision.id} padding="md">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <Badge tone={decision.status === 'answered' ? 'success' : 'neutral'}>
                        {decision.status === 'answered' ? 'Resolved' : 'Deferred'}
                      </Badge>
                      <span className="text-[12px] text-[#66708f]">
                        {decision.affectedComponent}
                      </span>
                    </div>
                    <h3 className="text-[14.5px] font-semibold text-[#171b3c]">{decision.title}</h3>
                    {decision.resolvedAnswer && (
                      <p className="text-[13px] text-[#117A40] mt-1">
                        Decision: {decision.resolvedAnswer}
                      </p>
                    )}
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                    onClick={() => void reopenDecision(activeBrief.id, decision.id)}
                  >
                    Reopen
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
