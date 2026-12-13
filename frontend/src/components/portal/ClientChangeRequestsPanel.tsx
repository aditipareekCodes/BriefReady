import React, { useCallback, useEffect, useState } from 'react';
import { Check, GitPullRequestArrow, Loader2, MessageCircleQuestion, Send, X } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { ImpactProposalView } from '../scope/ImpactProposalView';
import { STATE_TONE, fieldClass } from '../scope/scopeUi';
import { useI18n } from '../../i18n';
import {
  decideClientScopeRequestApi,
  listClientScopeRequestsApi,
  submitClientScopeRequestApi,
} from '../../services/scopeApi';
import type { ClientScopeRequest } from '../../types/scope';

interface Props {
  token: string;
  accessCode: string;
  otpCode?: string;
}

type Decision = 'accept' | 'reject' | 'request_clarification';

/**
 * Client-side review of change requests the freelancer has shared: the client sees the full impact
 * proposal (effort / timeline / budget ranges, proposed scope change, acceptance criteria) and can
 * approve, decline with a reason, or ask for more information. Also lets the client submit a new request.
 */
export function ClientChangeRequestsPanel({ token, accessCode, otpCode }: Props) {
  const { t, tx } = useI18n();
  const [items, setItems] = useState<ClientScopeRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [newText, setNewText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const creds = { accessCode: accessCode.trim().toUpperCase(), otpCode: otpCode?.trim() || undefined };
  const credKey = `${creds.accessCode}|${creds.otpCode ?? ''}`;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [code, otp] = credKey.split('|');
      setItems(await listClientScopeRequestsApi(token, { accessCode: code, otpCode: otp || undefined }));
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t('scopeCreep.clientLoadFailed'));
    } finally {
      setLoading(false);
    }
  }, [token, credKey, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const decide = async (item: ClientScopeRequest, decision: Decision, note?: string) => {
    setError(null);
    setNotice(null);
    try {
      const updated = await decideClientScopeRequestApi(token, item.id, { ...creds, decision, note });
      setItems((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      setNotice(tx(`scopeCreep.clientDecided_${decision}`, t('scopeCreep.toastDone')));
      return true;
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t('common.somethingWentWrong'));
      return false;
    }
  };

  const submitNew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newText.trim().length < 5) {
      setError(t('scopeCreep.textTooShort'));
      return;
    }
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      await submitClientScopeRequestApi(token, {
        ...creds,
        title: newTitle.trim() || t('scopeCreep.defaultTitle'),
        requestText: newText.trim(),
      });
      setNewTitle('');
      setNewText('');
      setNotice(t('scopeCreep.clientSubmitted'));
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t('common.somethingWentWrong'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card padding="lg" className="space-y-4">
      <div>
        <h2 className="flex items-center gap-2 text-[18px] font-semibold text-[#171b3c]">
          <GitPullRequestArrow className="h-4 w-4 text-[#171b3c]" aria-hidden="true" />
          {t('scopeCreep.clientPanelTitle')}
        </h2>
        <p className="mt-1 text-[13px] text-[#66708f]">{t('scopeCreep.clientPanelDesc')}</p>
      </div>

      <div aria-live="polite" className="space-y-2">
        {notice && <p className="rounded-lg bg-[#EAF7F0] px-3 py-2 text-[13px] text-[#117A40]">{notice}</p>}
        {error && (
          <p role="alert" className="rounded-lg bg-[#FBEEED] px-3 py-2 text-[13px] text-[#A83834]">
            {error}
          </p>
        )}
      </div>

      {loading ? (
        <p className="flex items-center gap-2 text-[13px] text-[#66708f]" role="status">
          <Loader2 className="h-4 w-4 animate-spin text-[#171b3c]" aria-hidden="true" />
          {t('common.loading')}
        </p>
      ) : items.length === 0 ? (
        <p className="text-[13px] text-[#66708f]">{t('scopeCreep.clientEmpty')}</p>
      ) : (
        <ul className="space-y-3">
          {items.map((item) => (
            <ClientItem key={item.id} item={item} onDecide={decide} />
          ))}
        </ul>
      )}

      <form onSubmit={(e) => void submitNew(e)} className="space-y-2 border-t border-[#e6e9f7] pt-4" noValidate>
        <h3 className="text-[14px] font-semibold text-[#171b3c]">{t('scopeCreep.clientSubmitTitle')}</h3>
        <p className="text-[13px] text-[#66708f]">{t('scopeCreep.clientSubmitDesc')}</p>
        <label htmlFor="ccr-title" className="block text-[12px] font-medium text-[#303653]">
          {t('scopeCreep.clientSubmitTitleLabel')}
        </label>
        <input id="ccr-title" value={newTitle} maxLength={240} onChange={(e) => setNewTitle(e.target.value)} className={fieldClass} />
        <label htmlFor="ccr-text" className="block text-[12px] font-medium text-[#303653]">
          {t('scopeCreep.clientSubmitTextLabel')}
        </label>
        <textarea id="ccr-text" rows={3} value={newText} maxLength={8000} onChange={(e) => setNewText(e.target.value)} className={fieldClass} />
        <Button
          type="submit"
          size="sm"
          variant="primary"
          disabled={submitting || !newText.trim()}
          leftIcon={submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
        >
          {t('scopeCreep.clientSubmitButton')}
        </Button>
      </form>
    </Card>
  );
}

function ClientItem({
  item,
  onDecide,
}: {
  item: ClientScopeRequest;
  onDecide: (item: ClientScopeRequest, decision: Decision, note?: string) => Promise<boolean>;
}) {
  const { t, tx, formatDate } = useI18n();
  const [busy, setBusy] = useState<Decision | null>(null);
  const [mode, setMode] = useState<'reject' | 'request_clarification' | null>(null);
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(item.canDecide);

  const run = async (decision: Decision, text?: string) => {
    setBusy(decision);
    const ok = await onDecide(item, decision, text);
    setBusy(null);
    if (ok) {
      setMode(null);
      setNote('');
    }
  };

  const submitNote = () => {
    if (!mode) return;
    if (!note.trim()) {
      setNoteError(mode === 'reject' ? t('scopeCreep.clientReasonRequired') : t('scopeCreep.clientNoteRequired'));
      return;
    }
    setNoteError(null);
    void run(mode, note.trim());
  };

  const impact = item.impact;

  return (
    <li className="space-y-3 rounded-xl border border-[#d5daf0] bg-white p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={STATE_TONE[item.workflowState]}>{tx(`scopeCreep.clientState_${item.workflowState}`, item.workflowState)}</Badge>
        {item.referenceVersionNumber ? (
          <span className="text-[12px] text-[#66708f]">{t('scopeCreep.clientBaseline', { version: item.referenceVersionNumber })}</span>
        ) : null}
        {item.revision > 1 && <span className="text-[12px] text-[#66708f]">{t('scopeCreep.revision', { n: item.revision })}</span>}
        {item.relatedRequirementCodes.map((c) => (
          <span key={c} className="rounded-md bg-[#eef1ff]/75 px-2 py-0.5 text-[12px] font-semibold text-[#171b3c]">
            {c}
          </span>
        ))}
      </div>
      <p className="break-words text-[15px] font-semibold text-[#171b3c]">{item.title}</p>
      <p className="whitespace-pre-wrap break-words text-[13px] text-[#303653]">“{item.requestText}”</p>

      {item.clarificationQuestions.length > 0 && (
        <div className="rounded-lg border border-[#F4D9AC] bg-[#FDF5E8] px-3 py-2">
          <p className="text-[12px] font-semibold text-[#9E6814]">{t('scopeCreep.questionsTitle')}</p>
          <ul className="mt-1 list-disc pl-5 text-[13px] text-[#303653]">
            {item.clarificationQuestions.map((q, i) => (
              <li key={`${q.code}-${i}`}>{q.code === 'custom' ? q.text : tx(`scopeCreep.q_${q.code}`, q.text, q.params)}</li>
            ))}
          </ul>
        </div>
      )}
      {item.freelancerResponse && (
        <div className="rounded-lg bg-[#eef1ff]/75 px-3 py-2 text-[13px] text-[#303653]">
          <p className="text-[12px] font-semibold text-[#66708f]">{t('scopeCreep.clientFreelancerNote')}</p>
          <p className="whitespace-pre-wrap break-words">{item.freelancerResponse}</p>
        </div>
      )}

      {impact && (
        <div>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            className="rounded text-[13px] font-medium text-[#171b3c] underline-offset-2 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7769d8]/40"
          >
            {expanded ? t('scopeCreep.clientHideProposal') : t('scopeCreep.clientShowProposal')}
          </button>
          {expanded && (
            <div className="mt-3">
              <ImpactProposalView
                audience="client"
                model={{
                  requestSummary: impact.requestSummary,
                  proposedScopeChange: impact.proposedScopeChange,
                  currentScopeClauses: impact.currentScopeClauses,
                  functionalImpact: impact.functionalImpact,
                  testingImpact: impact.testingImpact,
                  timeline: impact.timelineImpact,
                  effort: impact.effort,
                  budget: { available: impact.budgetAvailable, low: impact.budgetLow, high: impact.budgetHigh, currency: impact.budgetCurrency },
                  risks: impact.risks,
                  assumptions: impact.assumptions,
                }}
              />
            </div>
          )}
        </div>
      )}

      {item.clientResponse && (
        <div className="rounded-lg bg-[#EAF7F0] px-3 py-2 text-[13px] text-[#117A40]">
          <p className="text-[12px] font-semibold">{t('scopeCreep.clientYourNote')}</p>
          <p className="whitespace-pre-wrap break-words">{item.clientResponse}</p>
          {item.clientRespondedAt && (
            <p className="mt-1 text-[12px]">
              {t('scopeCreep.clientRespondedAt', {
                date: formatDate(item.clientRespondedAt, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
              })}
            </p>
          )}
        </div>
      )}

      {(item.canDecide || item.canReply) && (
        <div className="flex flex-wrap gap-2 pt-1">
          {item.canDecide && (
            <>
              <Button
                size="sm"
                variant="primary"
                disabled={busy !== null}
                leftIcon={busy === 'accept' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                onClick={() => {
                  if (window.confirm(t('scopeCreep.clientConfirmAccept'))) void run('accept');
                }}
              >
                {t('scopeCreep.clientAccept')}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={busy !== null}
                aria-expanded={mode === 'reject'}
                leftIcon={<X className="h-3.5 w-3.5" />}
                onClick={() => {
                  setMode((m) => (m === 'reject' ? null : 'reject'));
                  setNoteError(null);
                }}
              >
                {t('scopeCreep.clientReject')}
              </Button>
            </>
          )}
          <Button
            size="sm"
            variant="ghost"
            disabled={busy !== null}
            aria-expanded={mode === 'request_clarification'}
            leftIcon={<MessageCircleQuestion className="h-3.5 w-3.5" />}
            onClick={() => {
              setMode((m) => (m === 'request_clarification' ? null : 'request_clarification'));
              setNoteError(null);
            }}
          >
            {item.canDecide ? t('scopeCreep.clientAskQuestion') : t('scopeCreep.clientReply')}
          </Button>
        </div>
      )}
      {mode && (
        <div className="space-y-2">
          <label htmlFor={`ccr-note-${item.id}`} className="block text-[12px] font-medium text-[#303653]">
            {mode === 'reject' ? t('scopeCreep.clientReasonLabel') : t('scopeCreep.clientNoteLabel')}
          </label>
          <textarea
            id={`ccr-note-${item.id}`}
            rows={2}
            maxLength={4000}
            value={note}
            aria-invalid={!!noteError}
            onChange={(e) => setNote(e.target.value)}
            className={fieldClass}
          />
          {noteError && (
            <p role="alert" className="text-[12px] text-[#A83834]">
              {noteError}
            </p>
          )}
          <Button
            size="sm"
            variant={mode === 'reject' ? 'danger' : 'primary'}
            disabled={busy !== null}
            leftIcon={busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            onClick={submitNote}
          >
            {mode === 'reject' ? t('scopeCreep.clientConfirmReject') : t('scopeCreep.clientSendQuestion')}
          </Button>
        </div>
      )}
    </li>
  );
}
