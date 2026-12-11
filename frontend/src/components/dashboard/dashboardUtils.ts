import type {
  ClientInvitationSummary,
  ImpactLevel,
  ProjectBrief,
  RequirementItem,
  UnresolvedDecision,
} from '../../types/brief';
import { formatShortDate } from '../../utils/scoring';

export interface NextActionItem {
  kind: 'decision' | 'requirement';
  id: string;
  briefId: string;
  briefName: string;
  clientName: string;
  title: string;
  explanation: string;
  impactLevel: ImpactLevel;
  dependentCount: number;
  ctaLabel: string;
  ctaRoute: string;
  secondaryLabel?: string;
  secondaryRoute?: string;
  priorityScore: number;
}

export interface ActivityItem {
  id: string;
  briefId: string;
  briefName: string;
  kind: 'decision' | 'scenario' | 'client_response' | 'invitation' | 'project_updated' | 'project_created';
  title: string;
  detail: string;
  timestamp: string;
  route: string;
}

const IMPACT_SCORE: Record<ImpactLevel, number> = {
  high: 3,
  medium: 2,
  low: 1,
};

const URGENCY_SCORE: Record<UnresolvedDecision['urgency'], number> = {
  immediate: 3,
  before_build: 2,
  later: 1,
};

function countRequirementDependents(brief: ProjectBrief, req: RequirementItem): number {
  const related = new Set<string>(req.dependencies ?? []);
  for (const other of brief.requirements) {
    if (other.id !== req.id && other.dependencies?.includes(req.id)) {
      related.add(other.id);
    }
  }
  return related.size;
}

/**
 * Dynamically identifies the highest-priority pending decision or requirement
 * across the user's projects using real project data.
 */
export function getNextAction(
  briefs: ProjectBrief[],
  activeBriefId: string | undefined,
  searchQuery = ''
): NextActionItem | null {
  const q = searchQuery.trim().toLowerCase();
  const candidates: NextActionItem[] = [];

  for (const brief of briefs) {
    const isActiveBoost = brief.id === activeBriefId ? 2 : 0;

    for (const decision of brief.decisions) {
      if (decision.status !== 'open') continue;

      if (q) {
        const hay = `${brief.name} ${brief.clientName} ${decision.title} ${decision.description} ${decision.recommendedAction} ${decision.affectedComponent}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }

      const priorityScore =
        IMPACT_SCORE[decision.impactLevel] * 100 +
        URGENCY_SCORE[decision.urgency] * 20 +
        Math.min(decision.dependencyCount, 10) * 5 +
        10 +
        isActiveBoost;

      const hasPendingQuestions = brief.questions.some((question) => question.status !== 'answered');

      candidates.push({
        kind: 'decision',
        id: decision.id,
        briefId: brief.id,
        briefName: brief.name,
        clientName: brief.clientName,
        title: decision.title,
        explanation: decision.recommendedAction || decision.description,
        impactLevel: decision.impactLevel,
        dependentCount: decision.dependencyCount,
        ctaLabel: 'Review & ask client',
        ctaRoute: hasPendingQuestions ? '/app/questions' : '/app/assumption-debt',
        secondaryLabel: 'View decisions',
        secondaryRoute: '/app/assumption-debt',
        priorityScore,
      });
    }

    for (const req of brief.requirements) {
      if (req.category !== 'unclear' && req.category !== 'missing') continue;

      if (q) {
        const hay = `${brief.name} ${brief.clientName} ${req.title} ${req.explanation}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }

      const dependentCount = countRequirementDependents(brief, req);
      const categoryWeight = req.category === 'missing' ? 25 : 15;
      const priorityScore =
        IMPACT_SCORE[req.impactLevel] * 100 +
        categoryWeight +
        Math.min(dependentCount, 10) * 5 +
        isActiveBoost;

      candidates.push({
        kind: 'requirement',
        id: req.id,
        briefId: brief.id,
        briefName: brief.name,
        clientName: brief.clientName,
        title: req.title,
        explanation: req.explanation,
        impactLevel: req.impactLevel,
        dependentCount,
        ctaLabel: 'Review & ask client',
        ctaRoute: '/app/questions',
        secondaryLabel: 'View requirement',
        secondaryRoute: '/app/analysis',
        priorityScore,
      });
    }
  }

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => b.priorityScore - a.priorityScore);
  return candidates[0];
}

function describeScenarioStatus(status: ProjectBrief['scenarios'][number]['status']): string {
  if (status === 'accepted') return 'Scope change accepted';
  if (status === 'rejected') return 'Scope change declined';
  return 'Scope change proposed';
}

function describeAuditEvent(eventType: string): {
  title: string;
  kind: ActivityItem['kind'];
  route: string;
} {
  const normalized = eventType.toLowerCase();
  if (normalized.includes('submit')) {
    return {
      title: 'Client submitted responses',
      kind: 'client_response',
      route: '/app/client-responses',
    };
  }
  if (normalized.includes('review')) {
    return {
      title: 'Client responses reviewed',
      kind: 'client_response',
      route: '/app/client-responses',
    };
  }
  if (normalized.includes('revok')) {
    return {
      title: 'Client invitation revoked',
      kind: 'invitation',
      route: '/app/client-portal',
    };
  }
  return {
    title: 'Client invitation updated',
    kind: 'invitation',
    route: '/app/client-portal',
  };
}

/**
 * Builds a chronological recent activity feed strictly from existing briefs,
 * scope scenarios, and client portal invitations/audit logs.
 */
export function buildRecentActivity(
  briefs: ProjectBrief[],
  invitations: ClientInvitationSummary[],
  searchQuery = ''
): ActivityItem[] {
  const q = searchQuery.trim().toLowerCase();
  const briefMap = new Map(briefs.map((b) => [b.id, b]));
  const items: ActivityItem[] = [];
  const seenIds = new Set<string>();

  const pushItem = (item: ActivityItem) => {
    if (seenIds.has(item.id)) return;
    const ts = new Date(item.timestamp).getTime();
    if (Number.isNaN(ts)) return;
    if (q) {
      const hay = `${item.briefName} ${item.title} ${item.detail}`.toLowerCase();
      if (!hay.includes(q)) return;
    }
    seenIds.add(item.id);
    items.push(item);
  };

  for (const inv of invitations) {
    const brief = briefMap.get(inv.briefId);
    const briefName = brief?.name ?? inv.clientName;

    if (inv.auditLogs && inv.auditLogs.length > 0) {
      for (const log of inv.auditLogs) {
        const meta = describeAuditEvent(log.eventType);
        pushItem({
          id: `aud-${log.id}`,
          briefId: inv.briefId,
          briefName,
          kind: meta.kind,
          title: meta.title,
          detail: log.detail || `${inv.clientName}`,
          timestamp: log.createdAt,
          route: meta.route,
        });
      }
    } else {
      if (inv.submittedAt) {
        pushItem({
          id: `inv-sub-${inv.id}`,
          briefId: inv.briefId,
          briefName,
          kind: 'client_response',
          title: 'Client submitted responses',
          detail: `${inv.clientName} completed ${inv.answeredQuestions} of ${inv.totalQuestions} questions`,
          timestamp: inv.submittedAt,
          route: '/app/client-responses',
        });
      }
      pushItem({
        id: `inv-crt-${inv.id}`,
        briefId: inv.briefId,
        briefName,
        kind: 'invitation',
        title: 'Client invitation created',
        detail: `Shared portal link with ${inv.clientName}`,
        timestamp: inv.createdAt,
        route: '/app/client-portal',
      });
    }
  }

  for (const brief of briefs) {
    for (const scenario of brief.scenarios) {
      pushItem({
        id: `sc-${brief.id}-${scenario.id}`,
        briefId: brief.id,
        briefName: brief.name,
        kind: 'scenario',
        title: describeScenarioStatus(scenario.status),
        detail: scenario.title,
        timestamp: scenario.createdAt,
        route: '/app/time-machine',
      });
    }

    const updatedMs = new Date(brief.updatedAt).getTime();
    const createdMs = new Date(brief.createdAt).getTime();

    if (!Number.isNaN(updatedMs) && Math.abs(updatedMs - createdMs) > 60_000) {
      pushItem({
        id: `brief-upd-${brief.id}`,
        briefId: brief.id,
        briefName: brief.name,
        kind: 'project_updated',
        title:
          brief.status === 'ready'
            ? 'Project marked ready to build'
            : 'Project requirements updated',
        detail: `${brief.clientName} · ${brief.requirements.length} requirements tracked`,
        timestamp: brief.updatedAt,
        route: '/app/analysis',
      });
    }

    pushItem({
      id: `brief-crt-${brief.id}`,
      briefId: brief.id,
      briefName: brief.name,
      kind: 'project_created',
      title: brief.isDemo ? 'Sample project loaded' : 'Project brief created',
      detail: `${brief.clientName} · ${brief.requirements.length} requirements`,
      timestamp: brief.createdAt,
      route: '/app/analysis',
    });
  }

  items.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  return items;
}

export function formatActivityDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  const now = Date.now();
  const diffMs = now - date.getTime();
  if (diffMs >= 0 && diffMs < 60 * 60 * 1000) {
    const mins = Math.max(1, Math.floor(diffMs / 60_000));
    return `${mins}m ago`;
  }
  if (diffMs >= 0 && diffMs < 24 * 60 * 60 * 1000) {
    const hrs = Math.floor(diffMs / (60 * 60 * 1000));
    return `${hrs}h ago`;
  }
  if (diffMs >= 0 && diffMs < 7 * 24 * 60 * 60 * 1000) {
    const days = Math.floor(diffMs / (24 * 60 * 60 * 1000));
    return days === 1 ? 'Yesterday' : `${days}d ago`;
  }
  return formatShortDate(isoDate);
}
