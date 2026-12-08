import type { ImpactLevel, ProjectBrief, UnresolvedDecision } from '../types/brief';

export interface ScoreBreakdown {
  readinessScore: number;
  assumptionDebtScore: number;
  confirmedCount: number;
  unclearCount: number;
  missingCount: number;
  openDecisionsCount: number;
  highImpactOpenCount: number;
  unverifiedCount: number;
  unresolvedRisksCount: number;
  formulaNotes: string[];
}

const IMPACT_WEIGHT: Record<ImpactLevel, number> = {
  high: 8,
  medium: 4,
  low: 2,
};

const URGENCY_MULTIPLIER: Record<UnresolvedDecision['urgency'], number> = {
  immediate: 1.4,
  before_build: 1.15,
  later: 0.85,
};

/**
 * Transparent heuristic scoring engine (mirrors backend scoring_service.py).
 * Heuristic scores measure documented requirement clarity and unresolved decision burden,
 * not statistical delivery-accuracy probabilities.
 */
export function calculateBriefScores(brief: ProjectBrief): ScoreBreakdown {
  const confirmedCount = brief.requirements.filter((r) => r.category === 'confirmed').length;
  const unclearCount = brief.requirements.filter((r) => r.category === 'unclear').length;
  const missingCount = brief.requirements.filter((r) => r.category === 'missing').length;
  const totalReqs = Math.max(1, brief.requirements.length);

  const verifiedConfirmed = brief.requirements.filter(
    (r) => r.category === 'confirmed' && r.verificationStatus === 'confirmed' && Boolean(r.sourceEvidence)
  ).length;

  const unverifiedCount = brief.requirements.filter(
    (r) => r.verificationStatus === 'unverified' || r.verificationStatus === 'needs_review'
  ).length;

  const openDecisions = brief.decisions.filter((d) => d.status === 'open');
  const openDecisionsCount = openDecisions.length;
  const highImpactOpenCount = openDecisions.filter((d) => d.impactLevel === 'high').length;
  const unresolvedRisksCount = brief.risks.filter((r) => !r.resolved).length;

  // Assumption Debt: sum of weighted unresolved decisions + unclear/missing penalties + unresolved risks
  const decisionDebt = openDecisions.reduce((sum, d) => {
    const base = IMPACT_WEIGHT[d.impactLevel];
    const depFactor = 1 + Math.min(d.dependencyCount, 5) * 0.2;
    const urgFactor = URGENCY_MULTIPLIER[d.urgency];
    return sum + base * depFactor * urgFactor;
  }, 0);

  const requirementDebt = unclearCount * 3.5 + missingCount * 5 + unresolvedRisksCount * 4;
  const rawDebt = Math.round(Math.min(100, decisionDebt * 0.75 + requirementDebt));

  // Readiness Score: ratio of evidence-verified confirmed requirements minus ambiguity/risk drag
  const confirmedRatio = (verifiedConfirmed / totalReqs) * 100;
  const answeredDecisions = brief.decisions.filter((d) => d.status === 'answered').length;
  const totalDecisions = Math.max(1, brief.decisions.length);
  const decisionResolutionBonus = (answeredDecisions / totalDecisions) * 18;
  const riskPenalty = unresolvedRisksCount * 5 + missingCount * 4 + unverifiedCount * 3;

  const readinessScore = Math.round(
    Math.max(8, Math.min(98, confirmedRatio * 0.85 + decisionResolutionBonus + 18 - riskPenalty * 0.45))
  );

  return {
    readinessScore,
    assumptionDebtScore: rawDebt,
    confirmedCount,
    unclearCount,
    missingCount,
    openDecisionsCount,
    highImpactOpenCount,
    unverifiedCount,
    unresolvedRisksCount,
    formulaNotes: [
      'Open Decisions counts unresolved choices, unclear or missing requirements, and pending risks that should be settled before work begins.',
      'Project Readiness reflects how many requirements are supported by clear client messages and have open questions answered.',
      'Your scores update automatically whenever you resolve a decision or refine requirements.',
    ],
  };
}

export function formatShortDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}
