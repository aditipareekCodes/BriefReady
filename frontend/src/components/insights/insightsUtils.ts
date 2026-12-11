import type {
  FeasibilityAssessment,
  ImpactLevel,
  ProjectBrief,
  RequirementItem,
  RiskContradiction,
  ScopeBucket,
} from '../../types/brief';

export interface BreakdownBarDatum {
  key: string;
  label: string;
  Confirmed: number;
  Unclear: number;
  Missing: number;
  total: number;
}

export interface PriorityAttentionItem {
  requirement: RequirementItem;
  dependentCount: number;
  suggestedAction: string;
  actionRoute: '/app/questions' | '/app/evidence';
  actionLabel: string;
  rankScore: number;
}

export interface DependencyOverviewSummary {
  totalDependencyLinks: number;
  linkedRequirementsCount: number;
  blockingDecisionsCount: number;
  topHubTitle: string | null;
  topHubConnections: number;
}

const IMPACT_WEIGHT: Record<ImpactLevel, number> = {
  high: 3,
  medium: 2,
  low: 1,
};

const SCOPE_WEIGHT: Record<ScopeBucket, number> = {
  must_have: 4,
  needs_clarification: 3,
  should_have: 2,
  could_have: 1,
};

export function buildImpactBreakdown(requirements: RequirementItem[]): BreakdownBarDatum[] {
  const groups: Array<{ key: ImpactLevel; label: string }> = [
    { key: 'high', label: 'High Impact' },
    { key: 'medium', label: 'Medium Impact' },
    { key: 'low', label: 'Low Impact' },
  ];

  return groups.map(({ key, label }) => {
    const items = requirements.filter((r) => r.impactLevel === key);
    return {
      key,
      label,
      Confirmed: items.filter((r) => r.category === 'confirmed').length,
      Unclear: items.filter((r) => r.category === 'unclear').length,
      Missing: items.filter((r) => r.category === 'missing').length,
      total: items.length,
    };
  });
}

export function buildScopeBreakdown(requirements: RequirementItem[]): BreakdownBarDatum[] {
  const groups: Array<{ key: ScopeBucket; label: string }> = [
    { key: 'must_have', label: 'Essential' },
    { key: 'should_have', label: 'Important' },
    { key: 'could_have', label: 'Nice to Have' },
    { key: 'needs_clarification', label: 'Needs Discussion' },
  ];

  return groups.map(({ key, label }) => {
    const items = requirements.filter((r) => r.scopeBucket === key);
    return {
      key,
      label,
      Confirmed: items.filter((r) => r.category === 'confirmed').length,
      Unclear: items.filter((r) => r.category === 'unclear').length,
      Missing: items.filter((r) => r.category === 'missing').length,
      total: items.length,
    };
  });
}

export function countRequirementConnections(brief: ProjectBrief, req: RequirementItem): number {
  const connected = new Set<string>(req.dependencies ?? []);
  for (const other of brief.requirements) {
    if (other.id !== req.id && other.dependencies?.includes(req.id)) {
      connected.add(other.id);
    }
  }
  return connected.size;
}

export function getDependencyOverview(brief: ProjectBrief): DependencyOverviewSummary {
  let totalDependencyLinks = 0;
  let linkedRequirementsCount = 0;
  let topHubTitle: string | null = null;
  let topHubConnections = 0;

  for (const req of brief.requirements) {
    const outgoing = req.dependencies?.length ?? 0;
    totalDependencyLinks += outgoing;
    const connections = countRequirementConnections(brief, req);
    if (connections > 0) {
      linkedRequirementsCount += 1;
    }
    if (connections > topHubConnections) {
      topHubConnections = connections;
      topHubTitle = req.title;
    }
  }

  const blockingDecisionsCount = brief.decisions.filter(
    (d) => d.status === 'open' && d.dependencyCount > 0
  ).length;

  return {
    totalDependencyLinks,
    linkedRequirementsCount,
    blockingDecisionsCount,
    topHubTitle,
    topHubConnections,
  };
}

export function getPriorityAttentionItems(
  brief: ProjectBrief,
  limit = 5
): PriorityAttentionItem[] {
  const candidates: PriorityAttentionItem[] = [];

  for (const req of brief.requirements) {
    const needsAttention =
      req.category !== 'confirmed' ||
      req.verificationStatus === 'unverified' ||
      req.verificationStatus === 'needs_review';

    if (!needsAttention) continue;

    const dependentCount = countRequirementConnections(brief, req);
    const categoryWeight = req.category === 'missing' ? 30 : req.category === 'unclear' ? 20 : 10;
    const rankScore =
      IMPACT_WEIGHT[req.impactLevel] * 100 +
      categoryWeight +
      SCOPE_WEIGHT[req.scopeBucket] * 6 +
      Math.min(dependentCount, 8) * 5;

    let suggestedAction = 'Confirm exact scope details with your client before starting build.';
    let actionRoute: '/app/questions' | '/app/evidence' = '/app/questions';
    let actionLabel = 'Clarify with Client';

    if (req.category === 'missing') {
      suggestedAction =
        'Missing prerequisite — request specifications or constraints from the client.';
    } else if (req.category === 'confirmed' && req.verificationStatus !== 'confirmed') {
      suggestedAction =
        'Needs quote verification — check the supporting statement in Requirement Sources.';
      actionRoute = '/app/evidence';
      actionLabel = 'Verify Source';
    }

    candidates.push({
      requirement: req,
      dependentCount,
      suggestedAction,
      actionRoute,
      actionLabel,
      rankScore,
    });
  }

  candidates.sort((a, b) => b.rankScore - a.rankScore);
  return candidates.slice(0, limit);
}

export interface BudgetDeadlineRiskSummary {
  hasBudgetOrDeadlineData: boolean;
  budgetText: string | null;
  deadlineText: string | null;
  flaggedRisks: Array<{
    id: string;
    kind: 'budget' | 'deadline';
    title: string;
    detail: string;
    severity: ImpactLevel;
  }>;
}

export function extractBudgetDeadlineRisks(
  brief: ProjectBrief,
  feasibility: FeasibilityAssessment | null
): BudgetDeadlineRiskSummary {
  const flaggedRisks: BudgetDeadlineRiskSummary['flaggedRisks'] = [];

  if (feasibility) {
    for (const conflict of feasibility.conflicts) {
      if (conflict.resolved) continue;
      if (conflict.category === 'BUDGET_CONFLICT') {
        flaggedRisks.push({
          id: `fc-${conflict.id}`,
          kind: 'budget',
          title: conflict.title,
          detail: conflict.explanation,
          severity: conflict.severity,
        });
      } else if (conflict.category === 'DEADLINE_CONFLICT') {
        flaggedRisks.push({
          id: `fc-${conflict.id}`,
          kind: 'deadline',
          title: conflict.title,
          detail: conflict.explanation,
          severity: conflict.severity,
        });
      }
    }
  }

  if (flaggedRisks.length === 0) {
    for (const risk of brief.risks) {
      if (risk.resolved) continue;
      const text = `${risk.title} ${risk.description}`.toLowerCase();
      if (text.includes('budget') || text.includes('cost') || text.includes('price')) {
        flaggedRisks.push({
          id: `rk-${risk.id}`,
          kind: 'budget',
          title: risk.title,
          detail: risk.description,
          severity: risk.severity,
        });
      } else if (
        text.includes('deadline') ||
        text.includes('timeline') ||
        text.includes('schedule') ||
        text.includes('launch')
      ) {
        flaggedRisks.push({
          id: `rk-${risk.id}`,
          kind: 'deadline',
          title: risk.title,
          detail: risk.description,
          severity: risk.severity,
        });
      }
    }
  }

  const budgetText = brief.budgetRange?.trim() || null;
  const deadlineText = brief.targetDeadline?.trim() || null;

  return {
    hasBudgetOrDeadlineData: Boolean(budgetText || deadlineText || flaggedRisks.length > 0),
    budgetText,
    deadlineText,
    flaggedRisks,
  };
}

export function summarizeRisks(risks: RiskContradiction[]): {
  total: number;
  unresolved: number;
  contradictions: number;
  scopeOrDependency: number;
} {
  const unresolvedList = risks.filter((r) => !r.resolved);
  return {
    total: risks.length,
    unresolved: unresolvedList.length,
    contradictions: unresolvedList.filter((r) => r.kind === 'contradiction').length,
    scopeOrDependency: unresolvedList.filter((r) => r.kind !== 'contradiction').length,
  };
}
