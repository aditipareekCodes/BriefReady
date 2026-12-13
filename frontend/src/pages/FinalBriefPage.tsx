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
import type { FinalBriefContent, ImpactLevel, ProjectBrief } from '../types/brief';
import { useI18n, type TranslationKey } from '../i18n';

const SHORT_DATE: Intl.DateTimeFormatOptions = {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  numberingSystem: 'latn',
};

const PRIORITY_LABEL_KEYS: Record<ImpactLevel, TranslationKey> = {
  high: 'common.levelHigh',
  medium: 'common.levelMedium',
  low: 'common.levelLow',
};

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
  const { t, tx, formatDate } = useI18n();
  const scores = getScores(activeBrief);

  const priorityLabel = (priority: ImpactLevel) =>
    (PRIORITY_LABEL_KEYS[priority] ? t(PRIORITY_LABEL_KEYS[priority]) : priority).toUpperCase();

  // Backend sends English sign-off phrases; show them localized and fall back to the raw value.
  const signOffLabel = (status: string | null | undefined): string | null | undefined => {
    if (status === 'Mutually Confirmed') return t('finalBrief.signOffMutuallyConfirmed');
    if (status === 'Awaiting Mutual Confirmation') return t('finalBrief.signOffAwaiting');
    return status;
  };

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
      `# ${t('finalBrief.mdTitle', { name: activeBrief.name })}`,
      `**${t('finalBrief.labelClient')}:** ${activeBrief.clientName}`,
      `**${t('finalBrief.mdUpdated')}:** ${formatDate(activeBrief.updatedAt, SHORT_DATE)} | **${t('finalBrief.mdReadiness')}:** ${scores.readinessScore}/100`,
      activeBrief.targetDeadline ? `**${t('finalBrief.mdTargetDeadline')}:** ${activeBrief.targetDeadline}` : '',
      activeBrief.budgetRange ? `**${t('finalBrief.mdBudgetRange')}:** ${activeBrief.budgetRange}` : '',
      ...(fb.appliedClientPreferences?.length
        ? [
            ``,
            `## ${t('finalBrief.mdAppliedPreferences')}`,
            ...fb.appliedClientPreferences.map((p) => `- ${p}`),
          ]
        : []),
      ``,
      `## 1. ${t('finalBrief.mdOverview')}`,
      fb.projectOverview,
      ``,
      `## 2. ${t('finalBrief.mdObjectives')}`,
      ...fb.objectives.map((o) => `- ${o}`),
      ``,
      `## 3. ${t('finalBrief.mdConfirmed')}`,
      ...confirmed.map(
        (r) =>
          `- **${r.title}**: ${r.explanation} *(${t('finalBrief.mdSource')}: "${r.sourceEvidence ?? t('finalBrief.mdNotAvailable')}")*`
      ),
      ``,
      `## 4. ${t('finalBrief.mdDeliverables')}`,
      ...fb.deliverables.map((d) => `- ${d}`),
      ``,
      `## 5. ${t('finalBrief.mdOutOfScope')}`,
      ...fb.outOfScope.map((o) => `- ${o}`),
      ``,
      `## 6. ${t('finalBrief.mdAcceptance')}`,
      ...fb.acceptanceCriteria.map((a) => `- [ ] ${a}`),
      ``,
      `## 7. ${t('finalBrief.mdOpenQuestions', { count: pendingQuestions.length })}`,
      ...(pendingQuestions.length > 0
        ? pendingQuestions.map((q, i) => `${i + 1}. [${priorityLabel(q.priority)}] ${q.question}`)
        : [`- ${t('common.none')}`]),
      ``,
      `## 8. ${t('finalBrief.mdAssumptions')}`,
      ...fb.assumptionsAndLimitations.map((a) => `- ${a}`),
      ...(fb.blueprintVersion
        ? [
            ``,
            `## 9. ${t('finalBrief.mdDesignAlignment', {
              version: fb.blueprintVersion,
              status: signOffLabel(fb.blueprintSignOffStatus) ?? t('common.statusPending'),
            })}`,
            fb.clientFeedbackSummary ? `**${t('finalBrief.mdClientFeedback')}:** ${fb.clientFeedbackSummary}` : '',
            `**${t('finalBrief.mdAgreedScreens', { count: fb.confirmedScreens?.length ?? 0 })}:**`,
            ...(fb.confirmedScreens?.length
              ? fb.confirmedScreens.map((s) => `- ${s}`)
              : [`- ${t('finalBrief.noneAgreedYet')}`]),
            `**${t('finalBrief.mdConfirmedFunctionalities', { count: fb.confirmedFunctionalities?.length ?? 0 })}:**`,
            ...(fb.confirmedFunctionalities?.length
              ? fb.confirmedFunctionalities.map((s) => `- ${s}`)
              : [`- ${t('common.none')}`]),
            `**${t('finalBrief.mdChangedRequirements')}:**`,
            ...(fb.modifiedRequirements?.length
              ? fb.modifiedRequirements.map((s) => `- ${s}`)
              : [`- ${t('common.none')}`]),
            `**${t('finalBrief.mdRejectedFeatures')}:**`,
            ...(fb.rejectedFeatures?.length ? fb.rejectedFeatures.map((s) => `- ${s}`) : [`- ${t('common.none')}`]),
            `**${t('finalBrief.mdNewClientRequests')}:**`,
            ...(fb.newClientRequests?.length
              ? fb.newClientRequests.map((s) => `- ${s}`)
              : [`- ${t('common.none')}`]),
            `**${t('finalBrief.mdUnresolvedDifferences')}:**`,
            ...(fb.unresolvedDifferences?.length
              ? fb.unresolvedDifferences.map((s) => `- ${s}`)
              : [`- ${t('common.none')}`]),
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
      showToast(t('finalBrief.copiedToast'), 'success');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast(t('finalBrief.clipboardDenied'), 'warning');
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
    showToast(t('finalBrief.downloadedToast'), 'success');
  };

  const confirmedReqs = activeBrief.requirements.filter((r) => r.category === 'confirmed');
  const openQuestions = activeBrief.questions.filter((q) => q.status !== 'answered');

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 no-print">
        <div>
          <h1 className="text-[26px] font-semibold text-[#171b3c]">{t('finalBrief.pageTitle')}</h1>
          <p className="text-[14px] text-[#66708f] mt-1">
            {t('finalBrief.pageSubtitle', { name: activeBrief.name })}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            leftIcon={<RefreshCw className="h-4 w-4" />}
            onClick={() => void regenerateFinalBrief(activeBrief.id)}
          >
            {t('finalBrief.syncFromRequirements')}
          </Button>
          {isEditing ? (
            <Button
              variant="lime"
              size="sm"
              leftIcon={<Save className="h-4 w-4" />}
              onClick={() => void handleSave()}
            >
              {t('finalBrief.saveBrief')}
            </Button>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Edit3 className="h-4 w-4" />}
              onClick={() => setIsEditing(true)}
            >
              {t('finalBrief.editBrief')}
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            leftIcon={copied ? <Check className="h-4 w-4 text-[#18A957]" /> : <Copy className="h-4 w-4" />}
            onClick={() => void handleCopyMarkdown()}
          >
            {copied ? t('common.copied') : t('finalBrief.copyMarkdown')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Download className="h-4 w-4" />}
            onClick={handleDownloadMarkdown}
          >
            {t('finalBrief.exportMd')}
          </Button>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Printer className="h-4 w-4" />}
            onClick={() => window.print()}
          >
            {t('finalBrief.printPdf')}
          </Button>
        </div>
      </div>

      {/* Document Surface */}
      <Card padding="lg" className="max-w-4xl mx-auto space-y-7 !bg-white">
        {/* Document Header */}
        <div className="pb-5 border-b border-[#d5daf0] flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div>
            <div className="text-[11.5px] font-semibold uppercase tracking-wider text-[#171b3c]">
              {t('finalBrief.docEyebrow')}
            </div>
            <h2 className="text-[24px] font-semibold text-[#171b3c] mt-1">{activeBrief.name}</h2>
            <div className="flex flex-wrap items-center gap-3 text-[13px] text-[#66708f] mt-1.5">
              <span>
                {t('finalBrief.labelClient')}: <strong className="text-[#171b3c]">{activeBrief.clientName}</strong>
              </span>
              {activeBrief.targetDeadline && (
                <span>
                  · {t('finalBrief.labelTarget')}:{' '}
                  <strong className="text-[#171b3c]">{activeBrief.targetDeadline}</strong>
                </span>
              )}
              {activeBrief.budgetRange && (
                <span>
                  · {t('finalBrief.labelBudget')}:{' '}
                  <strong className="text-[#171b3c]">{activeBrief.budgetRange}</strong>
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Badge tone={scores.readinessScore >= 80 ? 'success' : 'warning'}>
              {t('finalBrief.readinessBadge', { score: scores.readinessScore })}
            </Badge>
            <Badge tone={scores.assumptionDebtScore <= 25 ? 'success' : 'neutral'}>
              {t('finalBrief.debtBadge', { score: scores.assumptionDebtScore })}
            </Badge>
          </div>
        </div>

        {/* 1. Overview */}
        <section className="space-y-2">
          <h3 className="text-[15px] font-semibold text-[#171b3c]">1. {t('finalBrief.sectionOverview')}</h3>
          {isEditing ? (
            <textarea
              rows={3}
              value={overview}
              onChange={(e) => setOverview(e.target.value)}
              className="w-full p-3 rounded-lg bg-[#eef1ff]/75 border border-[#d5daf0] text-[13.5px] text-[#171b3c] focus:outline-none focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
            />
          ) : (
            <p className="text-[14px] text-[#303653] leading-relaxed">
              {activeBrief.finalBrief.projectOverview}
            </p>
          )}
        </section>

        {/* 2. Objectives & 3. Deliverables */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <section className="space-y-2">
            <h3 className="text-[15px] font-semibold text-[#171b3c]">2. {t('finalBrief.sectionObjectives')}</h3>
            {isEditing ? (
              <textarea
                rows={4}
                value={objectivesText}
                onChange={(e) => setObjectivesText(e.target.value)}
                placeholder={t('finalBrief.objectivesPlaceholder')}
                className="w-full p-3 rounded-lg bg-[#eef1ff]/75 border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
              />
            ) : (
              <ul className="space-y-1.5 text-[13.5px] text-[#303653] list-disc pl-5">
                {activeBrief.finalBrief.objectives.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-2">
            <h3 className="text-[15px] font-semibold text-[#171b3c]">3. {t('finalBrief.sectionDeliverables')}</h3>
            {isEditing ? (
              <textarea
                rows={4}
                value={deliverablesText}
                onChange={(e) => setDeliverablesText(e.target.value)}
                placeholder={t('finalBrief.deliverablesPlaceholder')}
                className="w-full p-3 rounded-lg bg-[#eef1ff]/75 border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
              />
            ) : (
              <ul className="space-y-1.5 text-[13.5px] text-[#303653] list-disc pl-5">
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
            4. {t('finalBrief.sectionConfirmed', { count: confirmedReqs.length })}
          </h3>
          {confirmedReqs.length === 0 ? (
            <p className="text-[13px] text-[#66708f] italic">
              {t('finalBrief.noConfirmed')}
            </p>
          ) : (
            <div className="divide-y divide-[#e6e9f7] border border-[#e6e9f7] rounded-lg overflow-hidden bg-white">
              {confirmedReqs.map((r) => (
                <div key={r.id} className="p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[14px] font-semibold text-[#171b3c]">{r.title}</span>
                    <Badge tone="neutral">
                      {tx(`finalBrief.scopeBucket_${r.scopeBucket}`, r.scopeBucket.replace('_', ' '))}
                    </Badge>
                  </div>
                  <p className="text-[13px] text-[#303653] mt-0.5">{r.explanation}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Applied Client Preferences (from Persistent Client Memory) */}
        {(activeBrief.finalBrief.appliedClientPreferences?.length ?? 0) > 0 && (
          <section className="space-y-2">
            <h3 className="text-[15px] font-semibold text-[#171b3c]">
              {t('finalBrief.sectionAppliedPreferences', {
                count: activeBrief.finalBrief.appliedClientPreferences?.length ?? 0,
              })}
            </h3>
            <ul className="space-y-1.5 rounded-lg bg-[#eef1ff]/75 border border-[#d5daf0] p-3.5 text-[13px] text-[#171b3c] list-disc pl-7">
              {activeBrief.finalBrief.appliedClientPreferences?.map((pref, i) => (
                <li key={i}>{pref}</li>
              ))}
            </ul>
          </section>
        )}

        {/* 5. Out of Scope & 6. Acceptance Criteria */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <section className="space-y-2">
            <h3 className="text-[15px] font-semibold text-[#171b3c]">5. {t('finalBrief.sectionOutOfScope')}</h3>
            {isEditing ? (
              <textarea
                rows={4}
                value={outOfScopeText}
                onChange={(e) => setOutOfScopeText(e.target.value)}
                placeholder={t('finalBrief.outOfScopePlaceholder')}
                className="w-full p-3 rounded-lg bg-[#eef1ff]/75 border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
              />
            ) : (
              <ul className="space-y-1.5 text-[13.5px] text-[#303653] list-disc pl-5">
                {activeBrief.finalBrief.outOfScope.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-2">
            <h3 className="text-[15px] font-semibold text-[#171b3c]">6. {t('finalBrief.sectionAcceptance')}</h3>
            {isEditing ? (
              <textarea
                rows={4}
                value={acceptanceText}
                onChange={(e) => setAcceptanceText(e.target.value)}
                placeholder={t('finalBrief.acceptancePlaceholder')}
                className="w-full p-3 rounded-lg bg-[#eef1ff]/75 border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
              />
            ) : (
              <ul className="space-y-1.5 text-[13.5px] text-[#303653] list-disc pl-5">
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
            7. {t('finalBrief.sectionOpenQuestions', { count: openQuestions.length })}
          </h3>
          {openQuestions.length === 0 ? (
            <p className="text-[13px] text-[#117A40]">{t('finalBrief.allAnswered')}</p>
          ) : (
            <ol className="space-y-1.5 text-[13.5px] text-[#303653] list-decimal pl-5">
              {openQuestions.map((q) => (
                <li key={q.id}>
                  <span className="font-medium text-[#171b3c]">[{priorityLabel(q.priority)}]</span>{' '}
                  {q.question}
                </li>
              ))}
            </ol>
          )}
        </section>

        <section className="space-y-2 pt-3 border-t border-[#e6e9f7]">
          <h3 className="text-[15px] font-semibold text-[#171b3c]">
            8. {t('finalBrief.sectionAssumptions')}
          </h3>
          {isEditing ? (
            <textarea
              rows={3}
              value={assumptionsText}
              onChange={(e) => setAssumptionsText(e.target.value)}
              placeholder={t('finalBrief.assumptionsPlaceholder')}
              className="w-full p-3 rounded-lg bg-[#eef1ff]/75 border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
            />
          ) : (
            <ul className="space-y-1.5 text-[13.5px] text-[#303653] list-disc pl-5">
              {activeBrief.finalBrief.assumptionsAndLimitations.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          )}
        </section>

        {activeBrief.finalBrief.blueprintVersion ? (
          <section className="space-y-4 pt-4 border-t border-[#d5daf0]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[16px] font-semibold text-[#171b3c]">
                9. {t('finalBrief.sectionDesignAlignment', { version: activeBrief.finalBrief.blueprintVersion })}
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
                    ? t('finalBrief.agreed')
                    : signOffLabel(activeBrief.finalBrief.blueprintSignOffStatus) ||
                      t('finalBrief.waitingForAgreement')}
                </Badge>
                {activeBrief.finalBrief.freelancerApprovalStatus && (
                  <Badge tone="neutral">
                    {t('finalBrief.statusLabel', {
                      status: tx(
                        `finalBrief.blueprintStatus_${activeBrief.finalBrief.freelancerApprovalStatus}`,
                        activeBrief.finalBrief.freelancerApprovalStatus.replace('_', ' ')
                      ),
                    })}
                  </Badge>
                )}
              </div>
            </div>

            {activeBrief.finalBrief.clientFeedbackSummary && (
              <p className="text-[13px] text-[#303653] bg-[#eef1ff]/75 border border-[#e6e9f7] rounded-lg px-3.5 py-2.5">
                {activeBrief.finalBrief.clientFeedbackSummary}
              </p>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[13px]">
              <div className="rounded-lg bg-[#eef1ff]/75 border border-[#e6e9f7] p-3.5 space-y-1.5">
                <div className="font-semibold text-[#171b3c]">
                  {t('finalBrief.agreedScreens', {
                    count: activeBrief.finalBrief.confirmedScreens?.length ?? 0,
                  })}
                </div>
                <ul className="list-disc pl-5 text-[#303653] space-y-1">
                  {activeBrief.finalBrief.confirmedScreens?.length ? (
                    activeBrief.finalBrief.confirmedScreens.map((s, i) => <li key={i}>{s}</li>)
                  ) : (
                    <li className="text-[#66708f]">{t('finalBrief.noneAgreedYet')}</li>
                  )}
                </ul>
              </div>

              <div className="rounded-lg bg-[#eef1ff]/75 border border-[#e6e9f7] p-3.5 space-y-1.5">
                <div className="font-semibold text-[#171b3c]">
                  {t('finalBrief.agreedFunctionalities', {
                    count: activeBrief.finalBrief.confirmedFunctionalities?.length ?? 0,
                  })}
                </div>
                <ul className="list-disc pl-5 text-[#303653] space-y-1">
                  {activeBrief.finalBrief.confirmedFunctionalities?.length ? (
                    activeBrief.finalBrief.confirmedFunctionalities.map((s, i) => <li key={i}>{s}</li>)
                  ) : (
                    <li className="text-[#66708f]">{t('finalBrief.noneAgreedYet')}</li>
                  )}
                </ul>
              </div>

              <div className="rounded-lg bg-[#eef1ff]/75 border border-[#e6e9f7] p-3.5 space-y-1.5">
                <div className="font-semibold text-[#171b3c]">
                  {t('finalBrief.changedAndNew')}
                </div>
                <ul className="list-disc pl-5 text-[#303653] space-y-1">
                  {[
                    ...(activeBrief.finalBrief.modifiedRequirements ?? []),
                    ...(activeBrief.finalBrief.newClientRequests ?? []),
                  ].length ? (
                    [
                      ...(activeBrief.finalBrief.modifiedRequirements ?? []),
                      ...(activeBrief.finalBrief.newClientRequests ?? []),
                    ].map((s, i) => <li key={i}>{s}</li>)
                  ) : (
                    <li className="text-[#66708f]">{t('common.none')}</li>
                  )}
                </ul>
              </div>

              <div className="rounded-lg bg-[#eef1ff]/75 border border-[#e6e9f7] p-3.5 space-y-1.5">
                <div className="font-semibold text-[#171b3c]">
                  {t('finalBrief.rejectedUnresolved')}
                </div>
                <ul className="list-disc pl-5 text-[#303653] space-y-1">
                  {[
                    ...(activeBrief.finalBrief.rejectedFeatures ?? []),
                    ...(activeBrief.finalBrief.unresolvedDifferences ?? []),
                  ].length ? (
                    [
                      ...(activeBrief.finalBrief.rejectedFeatures ?? []),
                      ...(activeBrief.finalBrief.unresolvedDifferences ?? []),
                    ].map((s, i) => <li key={i}>{s}</li>)
                  ) : (
                    <li className="text-[#117A40]">{t('finalBrief.noRejected')}</li>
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
