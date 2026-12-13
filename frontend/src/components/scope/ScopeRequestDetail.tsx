import { useState } from 'react';
import { AlertTriangle, FileText, History, Loader2, Pencil, ShieldCheck, ShieldAlert } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { useI18n } from '../../i18n';
import { ApiError } from '../../services/api';
import { fetchAnalysisBaselineApi, getScopeRequestApi, reanalyzeScopeRequestApi, scopeActionApi } from '../../services/scopeApi';
import type { AnalysisBaseline, BaselineRequirement, ScopeActionName, ScopeRequest } from '../../types/scope';
import { ImpactProposalEditor } from './ImpactProposalEditor';
import { ImpactProposalView } from './ImpactProposalView';
import { CLASS_TONE, NOTE_OPTIONAL, NOTE_REQUIRED, STATE_TONE, fieldClass, labelClass, sectionTitleClass } from './scopeUi';

type ToastTone = 'success' | 'error' | 'info' | 'warning';

interface Props {
  briefId: string;
  request: ScopeRequest;
  baselineRequirements: BaselineRequirement[];
  onUpdated: (updated: ScopeRequest) => void;
  showToast: (message: string, tone?: ToastTone) => void;
}

const LEVEL_KEY = { high: 'common.levelHigh', medium: 'common.levelMedium', low: 'common.levelLow' } as const;
const PRIMARY_ACTIONS: ScopeActionName[] = ['send_to_client', 'record_client_approval', 'link_requirement', 'reanalyze'];
const DATE_TIME = { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' } as const;

export function ScopeRequestDetail({ briefId, request: cr, baselineRequirements, onUpdated, showToast }: Props) {
  const { t, tx, formatDate } = useI18n();
  const [pending, setPending] = useState<ScopeActionName | null>(null);
  const [composing, setComposing] = useState<ScopeActionName | null>(null);
  const [note, setNote] = useState('');
  const [requirementId, setRequirementId] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [baseline, setBaseline] = useState<AnalysisBaseline | null>(null);
  const [baselineLoading, setBaselineLoading] = useState(false);
  const [baselineError, setBaselineError] = useState<string | null>(null);
  const [showAttachment, setShowAttachment] = useState(false);

  const a = cr.analysis;
  const errText = (err: unknown) => (err instanceof Error && err.message ? err.message : t('scopeCreep.actionFailed'));

  /**
   * A 409 means the request changed elsewhere (client decided in the portal, another tab, stale revision):
   * reload it so the state, revision and allowed actions shown are current instead of the stale copy.
   */
  const reloadAfterConflict = async () => {
    try {
      const fresh = await getScopeRequestApi(briefId, cr.id);
      onUpdated(fresh);
      if (!fresh.allowedActions.includes('edit_proposal')) setEditing(false);
      setComposing((c) => (c && !fresh.allowedActions.includes(c) ? null : c));
    } catch {
      /* keep the current view; the conflict message is already shown */
    }
  };

  const run = async (action: Exclude<ScopeActionName, 'edit_proposal'>) => {
    setFormError(null);
    if (NOTE_REQUIRED[action] && !note.trim()) {
      setFormError(action === 'reject' ? t('scopeCreep.reasonRequired') : t('scopeCreep.approvalNoteRequired'));
      return;
    }
    if (action === 'link_requirement' && !requirementId) {
      setFormError(t('scopeCreep.linkRequired'));
      return;
    }
    if (action === 'record_client_approval' && !window.confirm(t('scopeCreep.confirmRecordApproval'))) return;
    setPending(action);
    try {
      const updated =
        action === 'reanalyze'
          ? await reanalyzeScopeRequestApi(briefId, cr.id, { expectedRevision: cr.revision })
          : await scopeActionApi(briefId, cr.id, {
              action,
              note: note.trim() || undefined,
              requirementId: action === 'link_requirement' ? requirementId : undefined,
            });
      onUpdated(updated);
      setComposing(null);
      setNote('');
      setRequirementId('');
      showToast(tx(`scopeCreep.toast_${action}`, t('scopeCreep.toastDone')), action === 'reject' || action === 'withdraw' ? 'info' : 'success');
    } catch (err) {
      const msg = errText(err);
      setFormError(msg);
      showToast(msg, 'error');
      if (err instanceof ApiError && err.status === 409) void reloadAfterConflict();
    } finally {
      setPending(null);
    }
  };

  const start = (action: ScopeActionName) => {
    setFormError(null);
    if (action === 'edit_proposal') {
      setEditing(true);
      return;
    }
    if (NOTE_REQUIRED[action] || NOTE_OPTIONAL[action] || action === 'link_requirement') {
      setComposing(action);
      setNote(action === 'send_to_client' ? cr.freelancerResponse ?? '' : '');
      setRequirementId(cr.relatedRequirementId ?? '');
      return;
    }
    void run(action);
  };

  const loadBaseline = async () => {
    setBaselineLoading(true);
    setBaselineError(null);
    try {
      setBaseline(await fetchAnalysisBaselineApi(briefId, cr.id));
    } catch (err) {
      setBaselineError(errText(err));
    } finally {
      setBaselineLoading(false);
    }
  };

  const evidenceLabel = (kind: string, reference?: string | null) =>
    `${tx(`scopeCreep.evidence_${kind}`, kind)}${reference && kind !== 'approved_change' ? ` ${reference}` : ''}`;

  return (
    <Card padding="lg" className="space-y-5">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={CLASS_TONE[cr.classification]} dot>
            {tx(`scopeCreep.class_${cr.classification}`, cr.classification)}
          </Badge>
          <Badge tone={STATE_TONE[cr.workflowState]}>{tx(`scopeCreep.state_${cr.workflowState}`, cr.workflowState)}</Badge>
          <Badge tone="neutral">{tx(`scopeCreep.priority_${cr.priority}`, cr.priority)}</Badge>
          <Badge tone="neutral">{tx(`scopeCreep.category_${cr.category}`, cr.category)}</Badge>
          <Badge tone="neutral">{t('scopeCreep.revision', { n: cr.revision })}</Badge>
        </div>
        <h2 className="break-words text-[20px] font-semibold text-[#171b3c]">{cr.title}</h2>
        <p className="text-[12px] text-[#66708f]">
          {t('scopeCreep.detailMeta', {
            id: cr.id,
            source: tx(`scopeCreep.source_${cr.source}`, cr.source),
            by: cr.submittedByName || tx(`scopeCreep.actor_${cr.submittedByRole}`, cr.submittedByRole),
            date: formatDate(cr.createdAt, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
          })}
          {cr.sourceRef ? ` · ${cr.sourceRef}` : ''}
        </p>
        {cr.awaitingParty && (
          <p className="text-[13px] text-[#303653]">{tx(`scopeCreep.awaiting_${cr.awaitingParty}`, cr.awaitingParty)}</p>
        )}
      </div>

      <section aria-labelledby={`req-${cr.id}`} className="rounded-lg border border-[#e6e9f7] bg-white p-3">
        <p id={`req-${cr.id}`} className={sectionTitleClass}>
          {t('scopeCreep.originalRequest')}
        </p>
        <p className="mt-1 whitespace-pre-wrap break-words text-[13px] text-[#171b3c]">{cr.requestText}</p>
        {cr.attachmentName && (
          <div className="mt-2">
            <button
              type="button"
              onClick={() => setShowAttachment((v) => !v)}
              aria-expanded={showAttachment}
              className="inline-flex items-center gap-1 rounded text-[12px] font-medium text-[#171b3c] underline-offset-2 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7769d8]/40"
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              {t('scopeCreep.attachmentShow', { name: cr.attachmentName })}
            </button>
            {showAttachment && (
              <div className="mt-1">
                <p className="text-[12px] text-[#9E6814]">{t('scopeCreep.attachmentUntrusted')}</p>
                <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-[#eef1ff]/75 p-2 text-[12px] text-[#303653]">
                  {cr.attachmentText}
                </pre>
              </div>
            )}
          </div>
        )}
        {a?.sourceExcerpt && (
          <div className="mt-2 rounded-lg bg-[#eef1ff]/75 px-3 py-2">
            <p className="text-[12px] font-semibold text-[#303653]">{t('scopeCreep.sourceExcerpt')}</p>
            <blockquote className="whitespace-pre-wrap break-words text-[13px] text-[#171b3c]">“{a.sourceExcerpt}”</blockquote>
          </div>
        )}
      </section>

      <section className="space-y-2">
        <p className={sectionTitleClass}>{t('scopeCreep.analysisTitle')}</p>
        <p className="text-[13px] text-[#171b3c]">{cr.explanation}</p>
        <p className="text-[12px] text-[#66708f]">
          {t('scopeCreep.confidence', { level: t(LEVEL_KEY[cr.confidence]) })}
          {a && ` · ${t('scopeCreep.confidenceScore', { score: Math.round(a.confidenceScore * 100) })}`}
          {' · '}
          {cr.analysisMode === 'gemini' ? t('scopeCreep.analysisGemini') : cr.analysisMode === 'rules' ? t('scopeCreep.analysisRules') : t('scopeCreep.analysisLegacy')}
        </p>
        {a?.confidenceBasis && <p className="text-[12px] text-[#66708f]">{t('scopeCreep.confidenceBasis', { basis: a.confidenceBasis })}</p>}
        {a && a.analysisRound > 1 && (
          <div className="rounded-lg border border-[#e6e9f7] bg-[#f4f6ff]/80 px-3 py-2 text-[13px] text-[#303653]">
            <p className="font-medium text-[#171b3c]">
              {t('scopeCreep.analysisRoundNote', {
                round: a.analysisRound,
                date: formatDate(a.analysedAt, DATE_TIME),
              })}
            </p>
            {a.clarificationAnswer && (
              <>
                <p className="mt-1 text-[12px] font-semibold text-[#66708f]">{t('scopeCreep.answerUsed')}</p>
                <blockquote className="whitespace-pre-wrap break-words text-[#171b3c]">“{a.clarificationAnswer}”</blockquote>
              </>
            )}
          </div>
        )}
        {a && a.conflicts.length > 0 && (
          <div className="rounded-lg border border-[#F4D9AC] bg-[#FDF5E8] px-3 py-2">
            <p className="flex items-center gap-1.5 text-[13px] font-semibold text-[#9E6814]">
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              {t('scopeCreep.conflictsTitle')}
            </p>
            <ul className="mt-1 space-y-1 text-[13px] text-[#303653]">
              {a.conflicts.map((c, i) => (
                <li key={`${c.code}-${i}`}>
                  <span className="font-medium">{tx(`scopeCreep.conflict_${c.code}`, c.code)}</span>
                  {c.references.length > 0 ? ` (${c.references.join(', ')})` : ''}
                </li>
              ))}
            </ul>
          </div>
        )}
        {cr.relatedRequirementCodes.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[12px] text-[#66708f]">{t('scopeCreep.relatedRequirements')}:</span>
            {cr.relatedRequirementCodes.map((code) => (
              <span key={code} className="rounded-md bg-[#eef1ff]/75 px-2 py-0.5 text-[12px] font-semibold text-[#171b3c]">
                {code}
              </span>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-2">
        <p className={sectionTitleClass}>{t('scopeCreep.evidenceTitle')}</p>
        {(a?.evidence ?? []).length === 0 && cr.evidence.length === 0 ? (
          <p className="text-[13px] text-[#66708f]">{t('scopeCreep.evidenceNone')}</p>
        ) : (
          <ul className="space-y-2">
            {(a
              ? a.evidence.map((e) => ({ kind: e.sourceKind, reference: e.reference, excerpt: e.excerpt, polarity: e.polarity, terms: e.overlapTerms, score: e.matchScore, id: e.sourceId }))
              : cr.evidence.map((e) => ({ kind: e.kind, reference: e.reference, excerpt: e.quote, polarity: e.polarity ?? 'context', terms: e.overlapTerms, score: 0, id: e.sourceId }))
            ).map((e, i) => (
              <li
                key={`${e.kind}-${e.id ?? i}-${i}`}
                className={`rounded-lg border px-3 py-2 text-[13px] ${
                  e.polarity === 'excludes'
                    ? 'border-[#F2C6C4] bg-[#FBEEED]'
                    : e.polarity === 'supports'
                      ? 'border-[#BCE6CE] bg-[#EAF7F0]'
                      : 'border-[#e6e9f7] bg-[#f4f6ff]/80'
                }`}
              >
                <div className="flex flex-wrap items-center gap-x-2 text-[12px]">
                  <span className="font-semibold text-[#171b3c]">{evidenceLabel(e.kind, e.reference)}</span>
                  {a?.baseline.versionNumber && e.kind !== 'no_match' && e.kind !== 'approved_change' && (
                    <span className="text-[#66708f]">{t('scopeCreep.versionShort', { version: a.baseline.versionNumber })}</span>
                  )}
                  <span className="text-[#66708f]">{tx(`scopeCreep.polarity_${e.polarity}`, e.polarity ?? '')}</span>
                  {e.score > 0 && <span className="text-[#66708f]">{t('scopeCreep.matchPercent', { pct: Math.round(e.score * 100) })}</span>}
                </div>
                {e.excerpt && <blockquote className="mt-1 whitespace-pre-wrap break-words text-[#171b3c]">“{e.excerpt}”</blockquote>}
                {e.terms.length > 0 && <p className="mt-0.5 text-[12px] text-[#66708f]">{t('scopeCreep.matchedTerms', { terms: e.terms.join(', ') })}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className={sectionTitleClass}>{t('scopeCreep.baselineUsed')}</p>
          <Button size="sm" variant="secondary" onClick={() => void loadBaseline()} disabled={baselineLoading}>
            {baselineLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : t('scopeCreep.baselineCheck')}
          </Button>
        </div>
        <p className="text-[13px] text-[#303653]">
          {cr.referenceVersionNumber
            ? t('scopeCreep.baselineSummary', {
                version: cr.referenceVersionNumber,
                hash: (cr.referenceVersionHash ?? '').slice(0, 12) || '—',
              })
            : t('scopeCreep.baselineNone')}
        </p>
        {baselineError && <p role="alert" className="text-[12px] text-[#A83834]">{baselineError}</p>}
        {baseline && (
          <div className="flex items-start gap-2 rounded-lg border border-[#e6e9f7] bg-white px-3 py-2 text-[13px]">
            {baseline.integrityValidNow === false ? (
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#D9534F]" aria-hidden="true" />
            ) : (
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#18A957]" aria-hidden="true" />
            )}
            <div>
              <p className="text-[#171b3c]">
                {baseline.baseline.basis !== 'approved_agreement'
                  ? t('scopeCreep.baselineNoneDetail')
                  : baseline.version == null
                    ? t('scopeCreep.baselineMissing')
                    : baseline.integrityValidNow === false
                      ? t('scopeCreep.baselineTampered')
                      : baseline.stillCurrentBaseline
                        ? t('scopeCreep.baselineCurrent')
                        : t('scopeCreep.baselineOutdated')}
              </p>
              {baseline.version && (
                <p className="text-[12px] text-[#66708f] break-all">
                  {t('scopeCreep.baselineHashFull', { hash: baseline.version.sha256Hash })}
                </p>
              )}
            </div>
          </div>
        )}
      </section>

      {cr.missingInformation.length > 0 && (
        <section className="space-y-1">
          <p className={sectionTitleClass}>{t('scopeCreep.missingTitle')}</p>
          <ul className="list-disc space-y-0.5 pl-5 text-[13px] text-[#303653]">
            {cr.missingInformation.map((m) => (
              <li key={m.code}>{tx(`scopeCreep.missing_${m.code}`, m.text)}</li>
            ))}
          </ul>
        </section>
      )}

      {cr.clarificationQuestions.length > 0 && (
        <section className="rounded-lg border border-[#F4D9AC] bg-[#FDF5E8] px-3 py-2">
          <p className="text-[12px] font-semibold uppercase tracking-wide text-[#9E6814]">{t('scopeCreep.questionsTitle')}</p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-[13px] text-[#303653]">
            {cr.clarificationQuestions.map((q, i) => (
              <li key={`${q.code}-${i}`}>{q.code === 'custom' ? q.text : tx(`scopeCreep.q_${q.code}`, q.text, q.params)}</li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className={sectionTitleClass}>{t('scopeCreep.impactTitle')}</p>
          {cr.impact && cr.allowedActions.includes('edit_proposal') && !editing && (
            <Button size="sm" variant="secondary" leftIcon={<Pencil className="h-3.5 w-3.5" />} onClick={() => start('edit_proposal')}>
              {t('scopeCreep.action_edit_proposal')}
            </Button>
          )}
        </div>
        {!cr.impact ? (
          <p className="text-[13px] text-[#66708f]">
            {cr.classification === 'IN_SCOPE' ? t('scopeCreep.impactNoneInScope') : t('scopeCreep.impactNoneAmbiguous')}
          </p>
        ) : editing ? (
          <ImpactProposalEditor
            briefId={briefId}
            request={cr}
            onCancel={() => setEditing(false)}
            onError={(m) => showToast(m, 'error')}
            onConflict={() => void reloadAfterConflict()}
            onSaved={(u) => {
              onUpdated(u);
              setEditing(false);
              showToast(t('scopeCreep.toast_edit_proposal'), 'success');
            }}
          />
        ) : (
          <>
            {cr.proposalEditedAt && (
              <p className="text-[12px] text-[#66708f]">
                {t('scopeCreep.proposalEdited', { date: formatDate(cr.proposalEditedAt, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) })}
              </p>
            )}
            <ImpactProposalView
              audience="freelancer"
              model={{
                requestSummary: cr.impact.requestSummary,
                proposedScopeChange: cr.impact.proposedScopeChange,
                currentScopeClauses: cr.impact.currentScopeClauses,
                functionalImpact: cr.impact.functionalImpact,
                technicalImpact: cr.impact.technicalImpact,
                dependencies: cr.impact.dependencies,
                dependencyNotes: cr.impact.dependencyNotes,
                testingImpact: cr.impact.testingImpact,
                timeline: cr.impact.timelineImpact,
                effort: cr.impact.effort,
                budget: {
                  available: cr.impact.budget.available,
                  low: cr.impact.budget.lowAmount,
                  high: cr.impact.budget.highAmount,
                  currency: cr.impact.budget.currencyCode,
                },
                risks: cr.impact.risks,
                assumptions: cr.impact.assumptions,
              }}
            />
          </>
        )}
      </section>

      {(cr.freelancerResponse || cr.clientResponse) && (
        <div className="grid gap-2 sm:grid-cols-2">
          {cr.freelancerResponse && (
            <div className="rounded-lg bg-[#eef1ff]/75 px-3 py-2 text-[13px] text-[#303653]">
              <p className="text-[12px] font-semibold text-[#66708f]">{t('scopeCreep.freelancerResponse')}</p>
              <p className="whitespace-pre-wrap break-words">{cr.freelancerResponse}</p>
            </div>
          )}
          {cr.clientResponse && (
            <div className="rounded-lg bg-[#EAF7F0] px-3 py-2 text-[13px] text-[#117A40]">
              <p className="text-[12px] font-semibold">{t('scopeCreep.clientResponse')}</p>
              <p className="whitespace-pre-wrap break-words">{cr.clientResponse}</p>
              {cr.clientRespondedAt && (
                <p className="mt-1 text-[12px]">
                  {t('scopeCreep.clientRespondedAt', { date: formatDate(cr.clientRespondedAt, DATE_TIME) })}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      <div className="rounded-lg bg-[#f4f6ff]/80 px-3 py-2 text-[13px] text-[#171b3c]">
        <strong>{t('scopeCreep.recommendedTitle')}:</strong> {tx(`scopeCreep.rec_${cr.recommendedAction}`, t('scopeCreep.rec_review'))}
      </div>
      {cr.resultingVersionNumber && (
        <p className="text-[13px] font-medium text-[#117A40]">{t('scopeCreep.resultingVersion', { version: cr.resultingVersionNumber })}</p>
      )}

      {composing && (
        <div className="space-y-2 rounded-lg border border-[#d5daf0] p-3">
          <p className="text-[13px] font-medium text-[#171b3c]">{tx(`scopeCreep.compose_${composing}`, tx(`scopeCreep.action_${composing}`, composing))}</p>
          {composing === 'link_requirement' && (
            <div>
              <label htmlFor={`link-${cr.id}`} className={labelClass}>
                {t('scopeCreep.linkLabel')}
              </label>
              <select id={`link-${cr.id}`} value={requirementId} onChange={(e) => setRequirementId(e.target.value)} className={fieldClass}>
                <option value="">{t('scopeCreep.formRelatedNone')}</option>
                {baselineRequirements.map((r) => (
                  <option key={r.code} value={r.id ?? r.code}>
                    {r.code} · {r.title}
                  </option>
                ))}
              </select>
            </div>
          )}
          <label htmlFor={`note-${cr.id}`} className={labelClass}>
            {NOTE_REQUIRED[composing] ? tx(`scopeCreep.noteRequiredLabel_${composing}`, t('scopeCreep.noteLabel')) : t('scopeCreep.noteLabel')}
          </label>
          <textarea
            id={`note-${cr.id}`}
            rows={3}
            maxLength={4000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            aria-invalid={!!formError}
            className={fieldClass}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant={composing === 'reject' ? 'danger' : 'primary'}
              disabled={pending !== null}
              leftIcon={pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : undefined}
              onClick={() => void run(composing as Exclude<ScopeActionName, 'edit_proposal'>)}
            >
              {tx(`scopeCreep.action_${composing}`, composing)}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setComposing(null)} disabled={pending !== null}>
              {t('common.cancel')}
            </Button>
          </div>
        </div>
      )}
      {formError && (
        <p role="alert" className="rounded-lg bg-[#FBEEED] px-3 py-2 text-[13px] text-[#A83834]">
          {formError}
        </p>
      )}

      {cr.allowedActions.filter((x) => x !== 'edit_proposal').length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-[#e6e9f7] pt-3" role="group" aria-label={t('scopeCreep.actionsLabel')}>
          {cr.allowedActions
            .filter((x) => x !== 'edit_proposal')
            .map((action) => (
              <Button
                key={action}
                size="sm"
                variant={PRIMARY_ACTIONS.includes(action) ? 'primary' : action === 'reject' ? 'secondary' : 'ghost'}
                disabled={pending !== null || editing}
                leftIcon={pending === action ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : undefined}
                onClick={() => start(action)}
              >
                {tx(`scopeCreep.action_${action}`, action)}
              </Button>
            ))}
        </div>
      ) : (
        <p className="border-t border-[#e6e9f7] pt-3 text-[13px] text-[#66708f]">{t('scopeCreep.noActions')}</p>
      )}
      {cr.classification === 'OUT_OF_SCOPE' && !cr.estimateAvailable && cr.allowedActions.includes('edit_proposal') && (
        <p className="text-[12px] text-[#9E6814]">{t('scopeCreep.sendNeedsEstimate')}</p>
      )}

      {cr.analysisHistory.length > 0 && (
        <section className="space-y-2" aria-labelledby={`ah-${cr.id}`}>
          <p id={`ah-${cr.id}`} className={`${sectionTitleClass} flex items-center gap-1.5`}>
            <History className="h-3.5 w-3.5" aria-hidden="true" />
            {t('scopeCreep.analysisHistoryTitle')}
          </p>
          <ul className="space-y-2">
            {[...cr.analysisHistory].reverse().map((h) => (
              <li key={`${h.analysisRound}-${h.replacedAt}`} className="rounded-lg border border-[#e6e9f7] bg-white px-3 py-2 text-[13px]">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-[#171b3c]">{t('scopeCreep.analysisRoundLabel', { round: h.analysisRound })}</span>
                  <Badge tone={CLASS_TONE[h.classification]}>{tx(`scopeCreep.class_${h.classification}`, h.classification)}</Badge>
                  {h.analysis?.baseline.versionNumber && (
                    <span className="text-[12px] text-[#66708f]">{t('scopeCreep.versionShort', { version: h.analysis.baseline.versionNumber })}</span>
                  )}
                  {h.analysis && (
                    <span className="text-[12px] text-[#66708f]">{t('scopeCreep.confidence', { level: t(LEVEL_KEY[h.analysis.confidence]) })}</span>
                  )}
                </div>
                {h.analysis && <p className="mt-1 text-[#303653]">{h.analysis.explanation}</p>}
                {h.analysis?.clarificationAnswer && (
                  <p className="mt-1 text-[12px] text-[#66708f]">{t('scopeCreep.answerUsedInline', { answer: h.analysis.clarificationAnswer })}</p>
                )}
                <p className="mt-1 text-[12px] text-[#66708f]">
                  {t('scopeCreep.analysisReplaced', {
                    date: formatDate(h.replacedAt, DATE_TIME),
                    by: h.replacedBy || tx('scopeCreep.actor_freelancer', 'freelancer'),
                  })}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-2">
        <p className={sectionTitleClass}>{t('scopeCreep.historyTitle')}</p>
        <ol className="space-y-2 border-l-2 border-[#e6e9f7] pl-4">
          {cr.events.map((ev) => (
            <li key={ev.id} className="text-[13px] text-[#303653]">
              <span className="font-medium text-[#171b3c]">{tx(`scopeCreep.event_${ev.eventType}`, ev.eventType)}</span>
              {' · '}
              {ev.actorName ? `${ev.actorName} (${tx(`scopeCreep.actor_${ev.actorRole}`, ev.actorRole)})` : tx(`scopeCreep.actor_${ev.actorRole}`, ev.actorRole)}
              {' · '}
              {t('scopeCreep.revision', { n: ev.revision })}
              {' · '}
              <time dateTime={ev.createdAt} className="text-[12px] text-[#66708f]">
                {formatDate(ev.createdAt, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
              </time>
              {ev.fromStatus && ev.toStatus && ev.fromStatus !== ev.toStatus && (
                <span className="block text-[12px] text-[#66708f]">
                  {t('scopeCreep.historyTransition', {
                    from: tx(`scopeCreep.status_${ev.fromStatus}`, ev.fromStatus),
                    to: tx(`scopeCreep.status_${ev.toStatus}`, ev.toStatus),
                  })}
                </span>
              )}
              {ev.note && <span className="block whitespace-pre-wrap break-words text-[12px] text-[#303653]">{ev.note}</span>}
              {ev.changes && Object.keys(ev.changes).length > 0 && (
                <span className="block text-[12px] text-[#66708f]">
                  {t('scopeCreep.historyChanged', { fields: Object.keys(ev.changes).join(', ') })}
                </span>
              )}
            </li>
          ))}
        </ol>
      </section>
    </Card>
  );
}
