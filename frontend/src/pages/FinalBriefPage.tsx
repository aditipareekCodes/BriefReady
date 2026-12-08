import { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Edit3,
  Printer,
  RefreshCw,
  Save,
} from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { useBriefStore } from '../hooks/briefContext';
import type { FinalBriefContent, ProjectBrief } from '../types/brief';
import { formatShortDate } from '../utils/scoring';

function linesToArray(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.replace(/^[-*•]\s*/, '').trim())
    .filter(Boolean);
}

export function FinalBriefPage() {
  const { activeBrief } = useBriefStore();
  if (!activeBrief) return null;
  return <FinalBriefInner key={`${activeBrief.id}-${activeBrief.updatedAt}`} activeBrief={activeBrief} />;
}

function FinalBriefInner({ activeBrief }: { activeBrief: ProjectBrief }) {
  const { getScores, updateFinalBrief, regenerateFinalBrief, showToast } =
    useBriefStore();
  const scores = getScores(activeBrief);

  const [isEditing, setIsEditing] = useState(false);
  const [copied, setCopied] = useState(false);

  const [overview, setOverview] = useState(activeBrief.finalBrief.projectOverview);
  const [objectivesText, setObjectivesText] = useState(activeBrief.finalBrief.objectives.join('\n'));
  const [deliverablesText, setDeliverablesText] = useState(
    activeBrief.finalBrief.deliverables.join('\n')
  );
  const [outOfScopeText, setOutOfScopeText] = useState(
    activeBrief.finalBrief.outOfScope.join('\n')
  );
  const [acceptanceText, setAcceptanceText] = useState(
    activeBrief.finalBrief.acceptanceCriteria.join('\n')
  );
  const [assumptionsText, setAssumptionsText] = useState(
    activeBrief.finalBrief.assumptionsAndLimitations.join('\n')
  );

  const handleSave = async () => {
    const next: FinalBriefContent = {
      projectOverview: overview.trim(),
      objectives: linesToArray(objectivesText),
      deliverables: linesToArray(deliverablesText),
      outOfScope: linesToArray(outOfScopeText),
      acceptanceCriteria: linesToArray(acceptanceText),
      assumptionsAndLimitations: linesToArray(assumptionsText),
    };
    await updateFinalBrief(activeBrief.id, next);
    setIsEditing(false);
  };

  const buildMarkdown = (): string => {
    const fb = activeBrief.finalBrief;
    const confirmed = activeBrief.requirements.filter((r) => r.category === 'confirmed');
    const pendingQuestions = activeBrief.questions.filter((q) => q.status !== 'answered');

    return [
      `# ${activeBrief.name} — Project Brief`,
      `**Client:** ${activeBrief.clientName}`,
      `**Updated:** ${formatShortDate(activeBrief.updatedAt)} | **Project Readiness:** ${scores.readinessScore}/100`,
      activeBrief.targetDeadline ? `**Target Deadline:** ${activeBrief.targetDeadline}` : '',
      activeBrief.budgetRange ? `**Budget Range:** ${activeBrief.budgetRange}` : '',
      ...(fb.appliedClientPreferences?.length
        ? [``, `## Applied Client Preferences`, ...fb.appliedClientPreferences.map((p) => `- ${p}`)]
        : []),
      ``,
      `## 1. Project Overview`,
      fb.projectOverview,
      ``,
      `## 2. Business Objectives`,
      ...fb.objectives.map((o) => `- ${o}`),
      ``,
      `## 3. Confirmed Requirements (Supported by Client Messages)`,
      ...confirmed.map(
        (r) => `- **${r.title}**: ${r.explanation} *(Source: "${r.sourceEvidence ?? 'N/A'}")*`
      ),
      ``,
      `## 4. Deliverables`,
      ...fb.deliverables.map((d) => `- ${d}`),
      ``,
      `## 5. Explicitly Out of Scope`,
      ...fb.outOfScope.map((o) => `- ${o}`),
      ``,
      `## 6. Acceptance Criteria`,
      ...fb.acceptanceCriteria.map((a) => `- [ ] ${a}`),
      ``,
      `## 7. Open Client Questions (${pendingQuestions.length})`,
      ...(pendingQuestions.length > 0
        ? pendingQuestions.map((q, i) => `${i + 1}. [${q.priority.toUpperCase()}] ${q.question}`)
        : ['- None']),
      ``,
      `## 8. Assumptions, Risks & Limitations`,
      ...fb.assumptionsAndLimitations.map((a) => `- ${a}`),
      ...(fb.blueprintVersion
        ? [
            ``,
            `## 9. Design Alignment Preview (v${fb.blueprintVersion} · ${fb.blueprintSignOffStatus ?? 'Pending'})`,
            fb.clientFeedbackSummary ? `**Client Feedback:** ${fb.clientFeedbackSummary}` : '',
            `**Agreed Screens (${fb.confirmedScreens?.length ?? 0}):**`,
            ...(fb.confirmedScreens?.length ? fb.confirmedScreens.map((s) => `- ${s}`) : ['- None agreed yet']),
            `**Confirmed Functionalities (${fb.confirmedFunctionalities?.length ?? 0}):**`,
            ...(fb.confirmedFunctionalities?.length ? fb.confirmedFunctionalities.map((s) => `- ${s}`) : ['- None']),
            `**Changed Requirements:**`,
            ...(fb.modifiedRequirements?.length ? fb.modifiedRequirements.map((s) => `- ${s}`) : ['- None']),
            `**Rejected Features:**`,
            ...(fb.rejectedFeatures?.length ? fb.rejectedFeatures.map((s) => `- ${s}`) : ['- None']),
            `**New Client Requests:**`,
            ...(fb.newClientRequests?.length ? fb.newClientRequests.map((s) => `- ${s}`) : ['- None']),
            `**Unresolved Differences:**`,
            ...(fb.unresolvedDifferences?.length ? fb.unresolvedDifferences.map((s) => `- ${s}`) : ['- None']),
          ]
        : []),
    ]
      .filter((line) => line !== undefined)
      .join('\n');
  };

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(buildMarkdown());
      setCopied(true);
      showToast('Project Brief copied to clipboard as Markdown.', 'success');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast('Clipboard permission denied. Use Download .md instead.', 'warning');
    }
  };

  const handleDownloadMarkdown = () => {
    const md = buildMarkdown();
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeBrief.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-brief.md`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Downloaded Markdown brief (.md).', 'success');
  };

  const confirmedReqs = activeBrief.requirements.filter((r) => r.category === 'confirmed');
  const openQuestions = activeBrief.questions.filter((q) => q.status !== 'answered');

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 no-print">
        <div>
          <h1 className="text-[26px] font-semibold text-[#171b3c]">Final Project Brief</h1>
          <p className="text-[14px] text-[#66708f] mt-1">
            Client-ready specification document for {activeBrief.name}. Edit inline, regenerate from requirements, or export.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            leftIcon={<RefreshCw className="h-4 w-4" />}
            onClick={() => void regenerateFinalBrief(activeBrief.id)}
          >
            Sync from Requirements
          </Button>
          {isEditing ? (
            <Button
              variant="lime"
              size="sm"
              leftIcon={<Save className="h-4 w-4" />}
              onClick={() => void handleSave()}
            >
              Save Brief
            </Button>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Edit3 className="h-4 w-4" />}
              onClick={() => setIsEditing(true)}
            >
              Edit Brief
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            leftIcon={copied ? <Check className="h-4 w-4 text-[#18A957]" /> : <Copy className="h-4 w-4" />}
            onClick={() => void handleCopyMarkdown()}
          >
            {copied ? 'Copied' : 'Copy Markdown'}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Download className="h-4 w-4" />}
            onClick={handleDownloadMarkdown}
          >
            Export .md
          </Button>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Printer className="h-4 w-4" />}
            onClick={() => window.print()}
          >
            Print / PDF
          </Button>
        </div>
      </div>

      {/* Document Surface */}
      <Card padding="lg" className="max-w-4xl mx-auto space-y-7 !bg-white/90">
        {/* Document Header */}
        <div className="pb-5 border-b border-[#d6dbf3] flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div>
            <div className="text-[11.5px] font-semibold uppercase tracking-wider text-[#7267c8]">
              BriefReady Specification Document
            </div>
            <h2 className="text-[24px] font-semibold text-[#171b3c] mt-1">{activeBrief.name}</h2>
            <div className="flex flex-wrap items-center gap-3 text-[13px] text-[#66708f] mt-1.5">
              <span>Client: <strong className="text-[#171b3c]">{activeBrief.clientName}</strong></span>
              {activeBrief.targetDeadline && (
                <span>· Target: <strong className="text-[#171b3c]">{activeBrief.targetDeadline}</strong></span>
              )}
              {activeBrief.budgetRange && (
                <span>· Budget: <strong className="text-[#171b3c]">{activeBrief.budgetRange}</strong></span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Badge tone={scores.readinessScore >= 80 ? 'success' : 'warning'}>
              Readiness {scores.readinessScore}/100
            </Badge>
            <Badge tone={scores.assumptionDebtScore <= 25 ? 'success' : 'neutral'}>
              Debt {scores.assumptionDebtScore} pts
            </Badge>
          </div>
        </div>

        {/* 1. Overview */}
        <section className="space-y-2">
          <h3 className="text-[15px] font-semibold text-[#171b3c]">1. Executive Overview</h3>
          {isEditing ? (
            <textarea
              rows={3}
              value={overview}
              onChange={(e) => setOverview(e.target.value)}
              className="w-full p-3 rounded-xl bg-[#f4f6ff] border border-[#d6dbf3] text-[13.5px] text-[#171b3c] focus:outline-none focus:border-[#7769d8]"
            />
          ) : (
            <p className="text-[14px] text-[#414b70] leading-relaxed">
              {activeBrief.finalBrief.projectOverview}
            </p>
          )}
        </section>

        {/* 2. Objectives & 3. Deliverables */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <section className="space-y-2">
            <h3 className="text-[15px] font-semibold text-[#171b3c]">2. Project Objectives</h3>
            {isEditing ? (
              <textarea
                rows={4}
                value={objectivesText}
                onChange={(e) => setObjectivesText(e.target.value)}
                placeholder="One objective per line..."
                className="w-full p-3 rounded-xl bg-[#f4f6ff] border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:border-[#7769d8]"
              />
            ) : (
              <ul className="space-y-1.5 text-[13.5px] text-[#414b70] list-disc pl-5">
                {activeBrief.finalBrief.objectives.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-2">
            <h3 className="text-[15px] font-semibold text-[#171b3c]">3. Key Deliverables</h3>
            {isEditing ? (
              <textarea
                rows={4}
                value={deliverablesText}
                onChange={(e) => setDeliverablesText(e.target.value)}
                placeholder="One deliverable per line..."
                className="w-full p-3 rounded-xl bg-[#f4f6ff] border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:border-[#7769d8]"
              />
            ) : (
              <ul className="space-y-1.5 text-[13.5px] text-[#414b70] list-disc pl-5">
                {activeBrief.finalBrief.deliverables.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* 4. Evidence-Verified Confirmed Requirements */}
        <section className="space-y-2.5">
          <h3 className="text-[15px] font-semibold text-[#171b3c]">
            4. Confirmed Requirements ({confirmedReqs.length})
          </h3>
          {confirmedReqs.length === 0 ? (
            <p className="text-[13px] text-[#66708f] italic">
              No confirmed requirements yet. Verify matching client quotes under Requirement Sources first.
            </p>
          ) : (
            <div className="divide-y divide-[#e6e9f7] border border-[#e6e9f7] rounded-xl overflow-hidden bg-white/60">
              {confirmedReqs.map((r) => (
                <div key={r.id} className="p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[14px] font-semibold text-[#171b3c]">{r.title}</span>
                    <Badge tone="neutral">{r.scopeBucket.replace('_', ' ')}</Badge>
                  </div>
                  <p className="text-[13px] text-[#414b70] mt-0.5">{r.explanation}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Applied Client Preferences (from Persistent Client Memory) */}
        {(activeBrief.finalBrief.appliedClientPreferences?.length ?? 0) > 0 && (
          <section className="space-y-2">
            <h3 className="text-[15px] font-semibold text-[#171b3c]">
              Applied Client Preferences ({activeBrief.finalBrief.appliedClientPreferences?.length ?? 0})
            </h3>
            <ul className="space-y-1.5 rounded-xl bg-[#eef1ff]/70 border border-[#d6dbf3] p-3.5 text-[13px] text-[#171b3c] list-disc pl-7">
              {activeBrief.finalBrief.appliedClientPreferences?.map((pref, i) => (
                <li key={i}>{pref}</li>
              ))}
            </ul>
          </section>
        )}

        {/* 5. Out of Scope & 6. Acceptance Criteria */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <section className="space-y-2">
            <h3 className="text-[15px] font-semibold text-[#171b3c]">5. Out of Scope</h3>
            {isEditing ? (
              <textarea
                rows={4}
                value={outOfScopeText}
                onChange={(e) => setOutOfScopeText(e.target.value)}
                placeholder="One exclusion per line..."
                className="w-full p-3 rounded-xl bg-[#f4f6ff] border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:border-[#7769d8]"
              />
            ) : (
              <ul className="space-y-1.5 text-[13.5px] text-[#414b70] list-disc pl-5">
                {activeBrief.finalBrief.outOfScope.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-2">
            <h3 className="text-[15px] font-semibold text-[#171b3c]">6. Acceptance Criteria</h3>
            {isEditing ? (
              <textarea
                rows={4}
                value={acceptanceText}
                onChange={(e) => setAcceptanceText(e.target.value)}
                placeholder="One criterion per line..."
                className="w-full p-3 rounded-xl bg-[#f4f6ff] border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:border-[#7769d8]"
              />
            ) : (
              <ul className="space-y-1.5 text-[13.5px] text-[#414b70] list-disc pl-5">
                {activeBrief.finalBrief.acceptanceCriteria.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* 7. Open Questions & 8. Assumptions */}
        <section className="space-y-2">
          <h3 className="text-[15px] font-semibold text-[#171b3c]">
            7. Open Questions Pending Client Confirmation ({openQuestions.length})
          </h3>
          {openQuestions.length === 0 ? (
            <p className="text-[13px] text-[#117A40]">All client questions have been answered.</p>
          ) : (
            <ol className="space-y-1.5 text-[13.5px] text-[#414b70] list-decimal pl-5">
              {openQuestions.map((q) => (
                <li key={q.id}>
                  <span className="font-medium text-[#171b3c]">[{q.priority.toUpperCase()}]</span>{' '}
                  {q.question}
                </li>
              ))}
            </ol>
          )}
        </section>

        <section className="space-y-2 pt-3 border-t border-[#e6e9f7]">
          <h3 className="text-[15px] font-semibold text-[#171b3c]">
            8. Assumptions & Limitations
          </h3>
          {isEditing ? (
            <textarea
              rows={3}
              value={assumptionsText}
              onChange={(e) => setAssumptionsText(e.target.value)}
              placeholder="One assumption or limitation per line..."
              className="w-full p-3 rounded-xl bg-[#f4f6ff] border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:border-[#7769d8]"
            />
          ) : (
            <ul className="space-y-1.5 text-[13.5px] text-[#414b70] list-disc pl-5">
              {activeBrief.finalBrief.assumptionsAndLimitations.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          )}
        </section>

        {activeBrief.finalBrief.blueprintVersion ? (
          <section className="space-y-4 pt-4 border-t border-[#d6dbf3]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[16px] font-semibold text-[#171b3c]">
                9. Design Alignment Summary (v{activeBrief.finalBrief.blueprintVersion})
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  tone={
                    activeBrief.finalBrief.blueprintSignOffStatus === 'Mutually Confirmed'
                      ? 'success'
                      : 'warning'
                  }
                  dot
                >
                  {activeBrief.finalBrief.blueprintSignOffStatus === 'Mutually Confirmed'
                    ? 'Agreed'
                    : activeBrief.finalBrief.blueprintSignOffStatus || 'Waiting for Agreement'}
                </Badge>
                {activeBrief.finalBrief.freelancerApprovalStatus && (
                  <Badge tone="neutral">
                    Status: {activeBrief.finalBrief.freelancerApprovalStatus.replace('_', ' ')}
                  </Badge>
                )}
              </div>
            </div>

            {activeBrief.finalBrief.clientFeedbackSummary && (
              <p className="text-[13px] text-[#414b70] bg-[#f4f6ff]/80 border border-[#e6e9f7] rounded-xl px-3.5 py-2.5">
                {activeBrief.finalBrief.clientFeedbackSummary}
              </p>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[13px]">
              <div className="rounded-xl bg-[#f4f6ff]/70 border border-[#e6e9f7] p-3.5 space-y-1.5">
                <div className="font-semibold text-[#171b3c]">
                  Agreed Screens ({activeBrief.finalBrief.confirmedScreens?.length ?? 0})
                </div>
                <ul className="list-disc pl-5 text-[#414b70] space-y-1">
                  {activeBrief.finalBrief.confirmedScreens?.length ? (
                    activeBrief.finalBrief.confirmedScreens.map((s, i) => <li key={i}>{s}</li>)
                  ) : (
                    <li className="text-[#66708f]">None agreed yet</li>
                  )}
                </ul>
              </div>

              <div className="rounded-xl bg-[#f4f6ff]/70 border border-[#e6e9f7] p-3.5 space-y-1.5">
                <div className="font-semibold text-[#171b3c]">
                  Agreed Functionalities ({activeBrief.finalBrief.confirmedFunctionalities?.length ?? 0})
                </div>
                <ul className="list-disc pl-5 text-[#414b70] space-y-1">
                  {activeBrief.finalBrief.confirmedFunctionalities?.length ? (
                    activeBrief.finalBrief.confirmedFunctionalities.map((s, i) => <li key={i}>{s}</li>)
                  ) : (
                    <li className="text-[#66708f]">None agreed yet</li>
                  )}
                </ul>
              </div>

              <div className="rounded-xl bg-[#f4f6ff]/70 border border-[#e6e9f7] p-3.5 space-y-1.5">
                <div className="font-semibold text-[#171b3c]">
                  Changed &amp; Newly Requested Items
                </div>
                <ul className="list-disc pl-5 text-[#414b70] space-y-1">
                  {[
                    ...(activeBrief.finalBrief.modifiedRequirements ?? []),
                    ...(activeBrief.finalBrief.newClientRequests ?? []),
                  ].length ? (
                    [
                      ...(activeBrief.finalBrief.modifiedRequirements ?? []),
                      ...(activeBrief.finalBrief.newClientRequests ?? []),
                    ].map((s, i) => <li key={i}>{s}</li>)
                  ) : (
                    <li className="text-[#66708f]">None</li>
                  )}
                </ul>
              </div>

              <div className="rounded-xl bg-[#f4f6ff]/70 border border-[#e6e9f7] p-3.5 space-y-1.5">
                <div className="font-semibold text-[#171b3c]">
                  Rejected &amp; Unresolved Differences
                </div>
                <ul className="list-disc pl-5 text-[#414b70] space-y-1">
                  {[
                    ...(activeBrief.finalBrief.rejectedFeatures ?? []),
                    ...(activeBrief.finalBrief.unresolvedDifferences ?? []),
                  ].length ? (
                    [
                      ...(activeBrief.finalBrief.rejectedFeatures ?? []),
                      ...(activeBrief.finalBrief.unresolvedDifferences ?? []),
                    ].map((s, i) => <li key={i}>{s}</li>)
                  ) : (
                    <li className="text-[#117A40]">No rejected or unresolved blueprint items</li>
                  )}
                </ul>
              </div>
            </div>
          </section>
        ) : null}
      </Card>
    </div>
  );
}
