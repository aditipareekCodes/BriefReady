import type {
  ClientQuestion,
  EvidenceSpan,
  FinalBriefContent,
  ProjectBrief,
  RequirementItem,
  RiskContradiction,
  ScopeScenario,
  UnresolvedDecision,
} from '../types/brief';
import type { AnalyzeBriefInput, CompareScopeInput } from '../hooks/briefContext';

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 8);
}

function findSpan(source: string, quote: string): { startIndex: number | null; endIndex: number | null } {
  const idx = source.toLowerCase().indexOf(quote.toLowerCase());
  if (idx === -1) return { startIndex: null, endIndex: null };
  return { startIndex: idx, endIndex: idx + quote.length };
}

const VAGUE_MARKERS = [
  'simple',
  'fast',
  'modern',
  'intuitive',
  'scalable',
  'something like',
  'maybe',
  'later',
  'etc',
  'asap',
  'some kind of',
  'flexible',
  'smart',
  'ai-powered',
  'seamless',
];

export function buildFinalBriefFromRequirements(
  name: string,
  clientName: string,
  context: string | undefined,
  reqs: RequirementItem[],
  decisions: UnresolvedDecision[]
): FinalBriefContent {
  const confirmed = reqs.filter((r) => r.category === 'confirmed');
  const unclear = reqs.filter((r) => r.category === 'unclear');
  const missing = reqs.filter((r) => r.category === 'missing');

  return {
    projectOverview:
      context?.trim() ||
      `${name} for ${clientName}, scoped around ${confirmed.length} verified client requirements and ${unclear.length + missing.length} items flagged for pre-build confirmation.`,
    objectives:
      confirmed.slice(0, 4).map((r) => `Deliver ${r.title}: ${r.explanation}`) || [
        `Deliver the core ${name} workflow for ${clientName}.`,
      ],
    deliverables:
      confirmed.length > 0
        ? confirmed.map((r) => `${r.title} (${r.scopeBucket.replace('_', ' ')})`)
        : ['Core Discovery & Requirement Alignment Package'],
    outOfScope: [
      'Unverified third-party integrations not explicitly listed in confirmed requirements',
      ...reqs
        .filter((r) => r.scopeBucket === 'could_have')
        .map((r) => `Deferred Phase 2 candidate: ${r.title}`),
    ],
    acceptanceCriteria: confirmed.map(
      (r) => `${r.title} matches client quote ("${(r.sourceEvidence ?? '').slice(0, 70)}")`
    ),
    assumptionsAndLimitations: [
      ...decisions
        .filter((d) => d.status === 'open')
        .map((d) => `Open decision: ${d.title} — ${d.recommendedAction}`),
      ...missing.map((m) => `Missing prerequisite: ${m.title}`),
    ],
  };
}

/**
 * Deterministic client-side Demo Mode fallback analyzer.
 * Never invents confirmed requirements without an exact quote in rawClientRequest.
 */
export function runLocalDemoAnalysis(input: AnalyzeBriefInput): ProjectBrief {
  const raw = input.rawClientRequest.trim();
  const sentences = splitSentences(raw);
  const requirements: RequirementItem[] = [];
  const evidence: EvidenceSpan[] = [];
  const risks: RiskContradiction[] = [];
  const decisions: UnresolvedDecision[] = [];
  const questions: ClientQuestion[] = [];

  sentences.forEach((sentence, idx) => {
    const lower = sentence.toLowerCase();
    const isVague = VAGUE_MARKERS.some((m) => lower.includes(m));
    const reqId = uid('req');
    const cleanTitle =
      sentence.length > 54 ? `${sentence.slice(0, 51).replace(/[,:;]+$/, '')}...` : sentence;
    const span = findSpan(raw, sentence);
    const verified = span.startIndex !== null;

    const category: RequirementItem['category'] = !verified
      ? 'unclear'
      : isVague
      ? 'unclear'
      : 'confirmed';

    const req: RequirementItem = {
      id: reqId,
      title: `Requirement ${idx + 1}: ${cleanTitle}`,
      explanation: sentence,
      category,
      sourceEvidence: verified ? sentence : null,
      verificationStatus:
        category === 'confirmed' ? 'confirmed' : verified ? 'needs_review' : 'unverified',
      impactLevel: idx < 2 ? 'high' : 'medium',
      scopeBucket: category === 'confirmed' ? 'must_have' : 'needs_clarification',
      dependencies: [],
      origin: 'client_stated',
    };
    requirements.push(req);

    evidence.push({
      id: uid('ev'),
      requirementId: reqId,
      requirementTitle: req.title,
      quote: verified ? sentence : 'No direct quote found in original request',
      startIndex: span.startIndex,
      endIndex: span.endIndex,
      verificationStatus:
        category === 'confirmed' ? 'verified' : verified ? 'partial' : 'unverified',
      note: isVague
        ? 'Contains subjective or unspecified scope terms requiring measurable acceptance criteria.'
        : undefined,
    });
  });

  const lowerRaw = raw.toLowerCase();

  // Check common missing project decisions
  const checkMissing = (
    keywords: string[],
    title: string,
    desc: string,
    questionText: string,
    choices: string[],
    component: string
  ) => {
    if (!keywords.some((k) => lowerRaw.includes(k))) {
      const reqId = uid('req');
      requirements.push({
        id: reqId,
        title,
        explanation: desc,
        category: 'missing',
        sourceEvidence: null,
        verificationStatus: 'unverified',
        impactLevel: 'high',
        scopeBucket: 'needs_clarification',
        dependencies: [],
        origin: 'ai_inferred',
      });
      evidence.push({
        id: uid('ev'),
        requirementId: reqId,
        requirementTitle: title,
        quote: 'No direct quote found in original request',
        startIndex: null,
        endIndex: null,
        verificationStatus: 'unverified',
        note: 'Missing prerequisite identified by deterministic rule checks.',
      });
      decisions.push({
        id: uid('dec'),
        title: `Clarify ${title}`,
        description: desc,
        impactLevel: 'high',
        dependencyCount: 2,
        urgency: 'immediate',
        status: 'open',
        affectedComponent: component,
        recommendedAction: `Confirm with ${input.clientName} before sprint planning.`,
      });
      questions.push({
        id: uid('q'),
        question: questionText,
        whyItMatters: desc,
        affectedRequirement: title,
        priority: 'high',
        suggestedChoices: choices,
        status: 'pending',
      });
    }
  };

  checkMissing(
    ['login', 'auth', 'sso', 'password', 'role', 'admin', 'permission', 'account'],
    'Authentication & User Role Permissions',
    'No login method, user roles, or access boundaries were stated in the request.',
    'Who needs to log in, and what distinct roles or permissions (e.g., admin vs. standard user) are required?',
    ['Email/password + Admin & User roles', 'Google/Microsoft SSO', 'Public read + Admin portal'],
    'Auth & Access Control'
  );

  checkMissing(
    ['deadline', 'launch', 'week', 'month', 'date', 'february', 'january', 'q1', 'q2', 'asap'],
    'Target Launch Timeline & Milestones',
    'No target release date or milestone cadence was specified.',
    'What is your target launch date for v1, and are there hard external deadlines?',
    ['4-6 weeks MVP', '8-12 weeks full v1', 'Flexible based on scope'],
    'Delivery Schedule'
  );

  // Contradiction heuristic checks
  if (
    (lowerRaw.includes('simple') || lowerRaw.includes('lean') || lowerRaw.includes('mvp')) &&
    (lowerRaw.includes('real-time') ||
      lowerRaw.includes('live') ||
      lowerRaw.includes('custom erp') ||
      lowerRaw.includes('ai'))
  ) {
    risks.push({
      id: uid('risk'),
      title: 'Lean MVP Scope vs. High-Complexity Capability',
      description:
        'The request asks for a simple/lean delivery while simultaneously requesting high-complexity real-time or custom automation capabilities.',
      kind: 'contradiction',
      severity: 'high',
      sourceEvidenceA: sentences.find((s) => /simple|lean|mvp/i.test(s)),
      sourceEvidenceB: sentences.find((s) => /real-time|live|erp|ai/i.test(s)),
      affectedRequirements: requirements.slice(0, 2).map((r) => r.id),
      resolved: false,
    });
  }

  if (
    (lowerRaw.includes('no login') || lowerRaw.includes('public') || lowerRaw.includes('anonymous')) &&
    (lowerRaw.includes('saved') || lowerRaw.includes('dashboard') || lowerRaw.includes('personal'))
  ) {
    risks.push({
      id: uid('risk'),
      title: 'Public / No-Login Access vs. Personalized Saved State',
      description:
        'Client mentions no login/public access alongside personalized or saved account workflows.',
      kind: 'contradiction',
      severity: 'high',
      sourceEvidenceA: sentences.find((s) => /no login|public|anonymous/i.test(s)),
      sourceEvidenceB: sentences.find((s) => /saved|dashboard|personal/i.test(s)),
      affectedRequirements: requirements.slice(0, 2).map((r) => r.id),
      resolved: false,
    });
  }

  const now = new Date().toISOString();
  const status: ProjectBrief['status'] =
    decisions.length > 0 || risks.length > 0 ? 'needs_clarification' : 'in_review';

  return {
    id: uid('brief'),
    name: input.name.trim(),
    clientName: input.clientName.trim(),
    createdAt: now,
    updatedAt: now,
    status,
    isDemo: true,
    analysisMode: 'demo',
    rawClientRequest: raw,
    projectContext: input.projectContext?.trim() || undefined,
    targetDeadline: input.targetDeadline?.trim() || undefined,
    budgetRange: input.budgetRange?.trim() || undefined,
    requirements,
    risks,
    evidence,
    decisions,
    questions,
    scenarios: [],
    finalBrief: buildFinalBriefFromRequirements(
      input.name,
      input.clientName,
      input.projectContext,
      requirements,
      decisions
    ),
  };
}

export function runLocalScopeComparison(
  brief: ProjectBrief,
  input: CompareScopeInput
): ScopeScenario {
  const existingTitles = brief.requirements.map((r) => r.title);
  const origLines = splitSentences(input.originalSummary);
  const propLines = splitSentences(input.proposedChange);

  const origSet = new Set(origLines.map((l) => l.toLowerCase()));
  const propSet = new Set(propLines.map((l) => l.toLowerCase()));

  const added = propLines.filter((l) => !origSet.has(l.toLowerCase()));
  const removed = origLines.filter((l) => !propSet.has(l.toLowerCase()));

  return {
    id: uid('sc'),
    title: input.title.trim(),
    originalSummary: input.originalSummary.trim(),
    proposedChange: input.proposedChange.trim(),
    createdAt: new Date().toISOString(),
    status: 'proposed',
    addedRequirements: added.length > 0 ? added : [input.proposedChange.trim()],
    removedRequirements: removed,
    modifiedRequirements: existingTitles.slice(0, 2),
    affectedComponents: ['Core Workflow', 'API & Data Schema', 'QA Acceptance Criteria'],
    dependencies: brief.requirements.slice(0, 2).map((r) => r.title),
    newDecisionsRequired: [
      `Confirm budget and deadline impact of "${input.title.trim()}" with ${brief.clientName}`,
    ],
    possibleRisks: [
      'Proposed scope change may alter acceptance criteria or shift target milestone dates.',
    ],
    questionsForClient: [
      `Should "${input.title.trim()}" replace existing scope in v1 or be scheduled for Phase 2?`,
    ],
    consequenceSummary: `Comparison detected ${added.length || 1} added item(s) and ${removed.length} removed item(s) against the baseline summary.`,
    estimatedDebtDelta: added.length > removed.length ? 8 : -6,
  };
}
