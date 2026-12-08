import { useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ScoreBar } from '../components/ui/ScoreBar';
import { useBriefStore } from '../hooks/briefContext';

interface HealthDimension {
  id: string;
  title: string;
  score: number;
  status: 'pass' | 'warning' | 'fail';
  summary: string;
  actionLabel: string;
  actionRoute: string;
}

export function HealthCheckPage() {
  const navigate = useNavigate();
  const { activeBrief, getScores } = useBriefStore();
  if (!activeBrief) return null;
  const scores = getScores(activeBrief);

  const totalReqs = Math.max(1, activeBrief.requirements.length);
  const verifiedReqs = activeBrief.requirements.filter(
    (r) => r.category === 'confirmed' && r.verificationStatus === 'confirmed' && Boolean(r.sourceEvidence)
  ).length;
  const confirmedReqs = activeBrief.requirements.filter((r) => r.category === 'confirmed').length;

  // 1. Completeness
  const completenessScore = Math.round(
    Math.max(
      10,
      Math.min(
        100,
        (confirmedReqs / totalReqs) * 80 +
          (activeBrief.finalBrief.acceptanceCriteria.length >= 2 ? 20 : 5) -
          scores.missingCount * 12
      )
    )
  );

  // 2. Clarity
  const clarityScore = Math.round(
    Math.max(
      10,
      Math.min(100, 100 - scores.unclearCount * 18 - scores.unresolvedRisksCount * 20)
    )
  );

  // 3. Unresolved Decisions
  const totalDecs = activeBrief.decisions.length;
  const answeredDecs = activeBrief.decisions.filter((d) => d.status === 'answered').length;
  const decisionScore =
    totalDecs === 0
      ? 100
      : Math.round((answeredDecs / totalDecs) * 100);

  // 4. Evidence Coverage
  const evidenceScore =
    confirmedReqs === 0
      ? 0
      : Math.round((verifiedReqs / Math.max(1, confirmedReqs)) * 100);

  const toStatus = (score: number): 'pass' | 'warning' | 'fail' =>
    score >= 80 ? 'pass' : score >= 55 ? 'warning' : 'fail';

  const dimensions: HealthDimension[] = [
    {
      id: 'completeness',
      title: '1. Scope Completeness',
      score: completenessScore,
      status: toStatus(completenessScore),
      summary:
        scores.missingCount === 0
          ? `${confirmedReqs} confirmed requirements and ${activeBrief.finalBrief.acceptanceCriteria.length} acceptance criteria documented.`
          : `${scores.missingCount} missing prerequisite(s) detected that must be clarified before engineering kickoff.`,
      actionLabel: 'Review Missing Items',
      actionRoute: '/app/analysis',
    },
    {
      id: 'clarity',
      title: '2. Requirement Clarity & Contradictions',
      score: clarityScore,
      status: toStatus(clarityScore),
      summary:
        scores.unclearCount === 0 && scores.unresolvedRisksCount === 0
          ? 'No ambiguous clauses or contradictory statements remain unresolved.'
          : `${scores.unclearCount} unclear requirement(s) and ${scores.unresolvedRisksCount} open contradiction/risk(s).`,
      actionLabel: 'Inspect Contradictions',
      actionRoute: '/app/analysis',
    },
    {
      id: 'decisions',
      title: '3. Decision Resolution',
      score: decisionScore,
      status: toStatus(decisionScore),
      summary:
        scores.openDecisionsCount === 0
          ? 'All architecture and scope decisions have confirmed resolutions.'
          : `${scores.openDecisionsCount} open decision(s) (${scores.highImpactOpenCount} high impact) still blocking build.`,
      actionLabel: 'Resolve Decisions',
      actionRoute: '/app/assumption-debt',
    },
      {
        id: 'evidence',
        title: '4. Source Coverage',
        score: evidenceScore,
        status: toStatus(evidenceScore),
        summary: `${verifiedReqs} of ${confirmedReqs} confirmed requirements are matched to exact quotes in the original client message.`,
        actionLabel: 'Check Requirement Sources',
        actionRoute: '/app/evidence',
      },
  ];

  const overallHealth = Math.round(
    (completenessScore + clarityScore + decisionScore + evidenceScore) / 4
  );

  const verdict =
    overallHealth >= 80 && scores.highImpactOpenCount === 0 && scores.unresolvedRisksCount === 0
      ? {
          label: 'Go — Ready for Engineering',
          tone: 'success' as const,
          detail: 'Requirements are verified, contradictions are cleared, and key decisions are resolved.',
        }
      : overallHealth >= 55
      ? {
          label: 'Almost Ready — Clarify Before Starting',
          tone: 'warning' as const,
          detail: 'Core requirements are clear, though a few open questions should be confirmed with the client.',
        }
      : {
          label: 'Wait — Confirm Key Details First',
          tone: 'error' as const,
          detail: 'Several open decisions, missing details, or conflicting statements should be settled before work begins.',
        };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold text-[#171b3c]">Project Readiness</h1>
          <p className="text-[14px] text-[#66708f] mt-1">
            Pre-project check across completeness, clarity, open decisions, and source coverage for{' '}
            <strong className="text-[#171b3c]">{activeBrief.name}</strong>.
          </p>
        </div>
        <Button
          variant="lime"
          rightIcon={<ArrowRight className="h-4 w-4" />}
          onClick={() => navigate('/app/final-brief')}
        >
          View Final Project Brief
        </Button>
      </div>

      {/* Verdict Banner */}
      <Card dark padding="lg" className="flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 border border-white/15 text-[#c8c4f5] text-[11.5px] font-semibold uppercase">
              <Activity className="h-3.5 w-3.5" />
              Pre-Build Gate
            </span>
            <Badge tone={verdict.tone} dot>
              {verdict.label}
            </Badge>
          </div>
          <h2 className="text-[22px] font-semibold text-white">{activeBrief.name}</h2>
          <p className="text-[13.5px] text-[#c3cae8] max-w-2xl">{verdict.detail}</p>
        </div>

        <div className="rounded-2xl bg-white/8 border border-white/14 px-6 py-4 text-center shrink-0">
          <div className="text-[11.5px] text-[#b4bce0] uppercase tracking-wider font-semibold">
            Composite Health
          </div>
          <div className="text-[36px] font-semibold text-[#c5beff] tabular-nums leading-tight mt-1">
            {overallHealth}%
          </div>
        </div>
      </Card>

      {/* 4 Dimension Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {dimensions.map((dim) => (
          <Card key={dim.id} padding="lg" className="flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[16px] font-semibold text-[#171b3c] flex items-center gap-2">
                  {dim.status === 'pass' ? (
                    <CheckCircle2 className="h-4 w-4 text-[#18A957]" />
                  ) : dim.status === 'warning' ? (
                    <AlertTriangle className="h-4 w-4 text-[#E6A23C]" />
                  ) : (
                    <XCircle className="h-4 w-4 text-[#D9534F]" />
                  )}
                  {dim.title}
                </h3>
                <span className="text-[18px] font-semibold text-[#171b3c] tabular-nums">
                  {dim.score}%
                </span>
              </div>

              <ScoreBar value={dim.score} height="md" />

              <p className="text-[13.5px] text-[#414b70] leading-relaxed">{dim.summary}</p>
            </div>

            <div className="pt-3 border-t border-[#e6e9f7] flex justify-end">
              <Button
                variant="secondary"
                size="sm"
                rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
                onClick={() => navigate(dim.actionRoute)}
              >
                {dim.actionLabel}
              </Button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
