import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  Clock,
  Edit3,
  ExternalLink,
  FileSearch,
  History,
  Link2,
  Loader2,
  MessageCircleQuestion,
  Radar,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { useI18n } from '../../i18n';
import { getMeetingItemHistoryApi } from '../../services/meetingsApi';
import type { RequirementItem } from '../../types/brief';
import type { MeetingIntelItem, MeetingItemAction, MeetingItemEvent } from '../../types/meetings';
import {
  ACTION_LABEL,
  CATEGORY_ITEM_LABEL,
  CONFIDENCE_LABEL,
  DECISION_LABEL,
  PRIORITY_LABEL,
  REVIEW_LABEL,
  reviewTone,
} from './meetingLabels';

interface MeetingItemCardProps {
  briefId: string;
  meetingId: string;
  item: MeetingIntelItem;
  requirements: RequirementItem[];
  onAction: (
    item: MeetingIntelItem,
    payload: { action: MeetingItemAction; editedText?: string; note?: string; requirementId?: string }
  ) => Promise<boolean>;
  onShowEvidence: (item: MeetingIntelItem) => void;
  /** Show the item's category (used in the combined "All" feed). */
  showCategory?: boolean;
}

const SCOPE_ELIGIBLE = new Set(['scope_change', 'new_requirement', 'decision']);

export function MeetingItemCard({
  briefId,
  meetingId,
  item,
  requirements,
  onAction,
  onShowEvidence,
  showCategory = false,
}: MeetingItemCardProps) {
  const { t, tx, formatDate } = useI18n();
  const [busy, setBusy] = useState<MeetingItemAction | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(item.currentText);
  const [rejecting, setRejecting] = useState(false);
  const [rejectNote, setRejectNote] = useState('');
  const [linking, setLinking] = useState(false);
  const [reqId, setReqId] = useState('');
  const [history, setHistory] = useState<MeetingItemEvent[] | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [clarifying, setClarifying] = useState(false);
  const [question, setQuestion] = useState('');
  // Meeting items link only to confirmed requirements (the backend enforces the same rule).
  const linkable = requirements.filter((r) => r.category === 'confirmed');

  const isRejected = item.reviewStatus === 'rejected';
  const run = async (payload: { action: MeetingItemAction; editedText?: string; note?: string; requirementId?: string }) => {
    setBusy(payload.action);
    const ok = await onAction(item, payload);
    setBusy(null);
    if (ok) {
      setEditing(false);
      setRejecting(false);
      setLinking(false);
      setClarifying(false);
      if (historyOpen) {
        try {
          setHistory(await getMeetingItemHistoryApi(briefId, meetingId, item.id));
        } catch {
          setHistory(null);
        }
      }
    }
    return ok;
  };

  const toggleHistory = async () => {
    if (historyOpen) {
      setHistoryOpen(false);
      return;
    }
    setHistoryOpen(true);
    try {
      setHistory(await getMeetingItemHistoryApi(briefId, meetingId, item.id));
    } catch {
      setHistory([]);
    }
  };

  const spinner = (action: MeetingItemAction, icon: ReactNode) =>
    busy === action ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : icon;

  return (
    <div className={`rounded-xl bg-white border p-4 space-y-3 ${isRejected ? 'border-[#E5E2DF] opacity-75' : 'border-[#D2CECB]'}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {showCategory && <Badge tone="dark">{t(CATEGORY_ITEM_LABEL[item.category])}</Badge>}
            {item.isConflict && (
              <Badge tone="error">
                <AlertTriangle className="h-3 w-3" />
                {t('meetings.wsConflict')}
              </Badge>
            )}
            <Badge tone={reviewTone(item.reviewStatus)} dot>
              {t(REVIEW_LABEL[item.reviewStatus] ?? 'meetings.wsReviewPending')}
            </Badge>
            {item.confidence && (
              <Badge tone={item.confidence === 'high' ? 'success' : item.confidence === 'medium' ? 'neutral' : 'warning'}>
                {t(CONFIDENCE_LABEL[item.confidence])}
              </Badge>
            )}
            {item.confirmationStatus && (
              <Badge tone={item.confirmationStatus === 'confirmed' ? 'success' : 'warning'}>
                {t(DECISION_LABEL[item.confirmationStatus])}
              </Badge>
            )}
            {item.requirementCategory && (
              <Badge tone="neutral">
                {item.requirementCategory === 'non_functional' ? t('meetings.wsNonFunctional') : t('meetings.wsFunctional')}
              </Badge>
            )}
            {item.priority && (
              <Badge tone={item.priority === 'high' ? 'error' : 'neutral'}>
                {t('meetings.wsPriority', { priority: t(PRIORITY_LABEL[item.priority]) })}
              </Badge>
            )}
            {item.linkedRequirementCode && (
              <Badge tone="dark">{t('meetings.wsLinkedReq', { code: item.linkedRequirementCode })}</Badge>
            )}
            <Badge tone={item.extractionSource === 'gemini' ? 'lime' : 'neutral'}>
              {item.extractionSource === 'gemini' ? t('meetings.wsSourceGemini') : t('meetings.wsSourceRules')}
            </Badge>
            {item.legacyType && <Badge tone="neutral">{t('meetings.wsLegacyItem')}</Badge>}
          </div>
          <h4 className="text-[14.5px] font-semibold text-[#0C0A08] break-words">{item.title}</h4>
        </div>
      </div>

      {editing ? (
        <div className="space-y-2">
          <textarea
            rows={3}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            className="w-full rounded-lg bg-white border border-[#D2CECB] p-2.5 text-[13px] focus:outline-none focus:border-[#1A1919]"
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={!draft.trim() || busy !== null}
              leftIcon={spinner('edit', <Check className="h-3.5 w-3.5" />)}
              onClick={() => void run({ action: 'edit', editedText: draft.trim() })}
            >
              {t('meetings.wsActSave')}
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-1.5">
          <p className="text-[13.5px] text-[#0C0A08] whitespace-pre-wrap">{item.currentText}</p>
          {item.editedDetail && (
            <p className="text-[12px] text-[#6D6C6B]">
              <span className="font-semibold">{t('meetings.wsOriginalExtraction')}:</span> {item.detail}
            </p>
          )}
        </div>
      )}

      {item.category === 'action_item' && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-[#4B4947]">
          <span>{item.itemOwner ? t('meetings.wsOwner', { owner: item.itemOwner }) : t('meetings.wsOwnerUnknown')}</span>
          <span>{item.dueDateText ? t('meetings.wsDue', { due: item.dueDateText }) : t('meetings.wsDueUnknown')}</span>
          {item.actionStatus && (
            <span>{item.actionStatus === 'open' ? t('meetings.wsActionOpen') : t('meetings.wsActionDismissed')}</span>
          )}
        </div>
      )}
      {item.category === 'decision' && item.itemOwner && (
        <div className="text-[12.5px] text-[#4B4947]">{t('meetings.wsOwner', { owner: item.itemOwner })}</div>
      )}
      {item.category !== 'action_item' && item.dueDateText && (
        <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#FDF5E8] border border-[#F4D9AC] px-2.5 py-1 text-[12.5px] font-medium text-[#9E6814]">
          <CalendarClock className="h-3.5 w-3.5" />
          {t('meetings.wsDeadline', { due: item.dueDateText })}
        </div>
      )}
      {item.isConflict && (
        <p className="text-[12.5px] text-[#A83834]">{t('meetings.wsConflictHint')}</p>
      )}
      {item.clarificationQuestion && (
        <div className="rounded-lg bg-[#FDF5E8] border border-[#F4D9AC] px-3 py-2 text-[12.5px] text-[#9E6814]">
          <span className="font-semibold">{t('meetings.wsClarificationAsked')}:</span> {item.clarificationQuestion}
        </div>
      )}

      {/* Source evidence */}
      <button
        type="button"
        onClick={() => onShowEvidence(item)}
        className="w-full text-left rounded-lg bg-[#F4F2F0] border border-[#E5E2DF] px-3 py-2 hover:border-[#1A1919] transition-colors cursor-pointer"
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#6D6C6B]">
          <span className="font-semibold text-[#0C0A08]">{t('meetings.wsEvidence')}</span>
          <span className="inline-flex items-center gap-1 tabular-nums">
            <Clock className="h-3 w-3" />
            {item.hasTimestamp ? item.timestampLabel : t('meetings.wsTimestampUnavailable')}
          </span>
          <span>{item.speaker || t('meetings.wsSpeakerUnknown')}</span>
          <span className="inline-flex items-center gap-1 text-[#0C0A08] font-medium">
            <FileSearch className="h-3 w-3" />
            {t('meetings.wsViewInTranscript')}
          </span>
        </div>
        <p className="mt-1 text-[13px] text-[#0C0A08] italic">“{item.transcriptQuote}”</p>
      </button>

      {item.extractionReason && (
        <p className="text-[12px] text-[#6D6C6B]">{t('meetings.wsWhy', { reason: item.extractionReason })}</p>
      )}

      {/* Outcomes */}
      {(item.evidenceId || item.changeRequestId || item.proposedScenarioId || item.clarificationQuestionId) && (
        <div className="flex flex-wrap gap-2 text-[12.5px]">
          {item.evidenceId && (
            <Link to="/app/evidence" className="inline-flex items-center gap-1 rounded-lg bg-[#EAF7F0] border border-[#BCE6CE] px-2.5 py-1 text-[#117A40] font-medium">
              <Check className="h-3.5 w-3.5" />
              {t('meetings.wsOpenLedger')}
            </Link>
          )}
          {item.changeRequestId && (
            <Link to="/app/scope-creep" className="inline-flex items-center gap-1 rounded-lg bg-[#1A1919] px-2.5 py-1 text-white font-medium">
              <Radar className="h-3.5 w-3.5 text-[#E4F222]" />
              {item.changeRequestClassification
                ? t('meetings.wsScopeResult', {
                    classification: item.changeRequestClassification,
                    status: item.changeRequestStatus ?? '',
                  })
                : t('meetings.wsOpenScopeRadar')}
              <ExternalLink className="h-3 w-3" />
            </Link>
          )}
          {item.proposedScenarioId && (
            <Link to="/app/time-machine" className="inline-flex items-center gap-1 rounded-lg bg-[#F4F2F0] border border-[#D2CECB] px-2.5 py-1 text-[#0C0A08] font-medium">
              <Sparkles className="h-3.5 w-3.5" />
              {t('meetings.wsScenarioCreated')}
            </Link>
          )}
          {item.clarificationQuestionId && (
            <Link to="/app/questions" className="inline-flex items-center gap-1 rounded-lg bg-[#FDF5E8] border border-[#F4D9AC] px-2.5 py-1 text-[#9E6814] font-medium">
              <MessageCircleQuestion className="h-3.5 w-3.5" />
              {t('meetings.wsQuestionCreated')}
            </Link>
          )}
        </div>
      )}

      {item.reviewedBy && item.reviewedAt && (
        <p className="text-[12px] text-[#6D6C6B]">
          {t('meetings.wsReviewedBy', {
            name: item.reviewedBy,
            date: formatDate(item.reviewedAt, { dateStyle: 'medium', timeStyle: 'short' }),
          })}
          {item.reviewNote ? ` · ${t('meetings.wsReviewNote', { note: item.reviewNote })}` : ''}
        </p>
      )}

      {rejecting && (
        <div className="rounded-lg bg-[#FBEEED] border border-[#F2C6C4] p-3 space-y-2">
          <input
            type="text"
            value={rejectNote}
            onChange={(e) => setRejectNote(e.target.value)}
            placeholder={t('meetings.wsRejectNote')}
            className="w-full h-9 px-3 rounded-lg bg-white border border-[#D2CECB] text-[13px]"
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setRejecting(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              size="sm"
              variant="danger"
              disabled={busy !== null}
              leftIcon={spinner('reject', <X className="h-3.5 w-3.5" />)}
              onClick={() => void run({ action: 'reject', note: rejectNote.trim() || undefined })}
            >
              {t('meetings.wsConfirmReject')}
            </Button>
          </div>
        </div>
      )}

      {clarifying && (
        <div className="rounded-lg bg-[#FDF5E8] border border-[#F4D9AC] p-3 space-y-2">
          <label htmlFor={`clarify-${item.id}`} className="block text-[12px] font-semibold text-[#0C0A08]">
            {t('meetings.wsClarifyLabel')}
          </label>
          <textarea
            id={`clarify-${item.id}`}
            rows={2}
            value={question}
            maxLength={2000}
            onChange={(e) => setQuestion(e.target.value)}
            className="w-full rounded-lg bg-white border border-[#D2CECB] p-2.5 text-[13px] focus:outline-none focus:border-[#1A1919]"
          />
          <p className="text-[12px] text-[#6D6C6B]">{t('meetings.wsClarifyHint')}</p>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setClarifying(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={!question.trim() || busy !== null}
              leftIcon={spinner('request_clarification', <MessageCircleQuestion className="h-3.5 w-3.5" />)}
              onClick={() => void run({ action: 'request_clarification', editedText: question.trim() })}
            >
              {t('meetings.wsClarifySend')}
            </Button>
          </div>
        </div>
      )}

      {linking && (
        <div className="rounded-lg bg-[#F4F2F0] border border-[#E5E2DF] p-3 flex flex-wrap items-center gap-2">
          {linkable.length === 0 ? (
            <span className="text-[12.5px] text-[#6D6C6B]">{t('meetings.wsNoConfirmedRequirements')}</span>
          ) : (
            <select
              value={reqId}
              onChange={(e) => setReqId(e.target.value)}
              aria-label={t('meetings.wsSelectRequirement')}
              className="h-9 flex-1 min-w-[200px] px-2.5 rounded-lg bg-white border border-[#D2CECB] text-[13px]"
            >
              <option value="">{t('meetings.wsSelectRequirement')}</option>
              {linkable.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.requirementCode ? `${r.requirementCode} · ${r.title}` : r.title}
                </option>
              ))}
            </select>
          )}
          <Button size="sm" variant="ghost" onClick={() => setLinking(false)}>
            {t('common.cancel')}
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={!reqId || busy !== null}
            leftIcon={spinner('link_requirement', <Link2 className="h-3.5 w-3.5" />)}
            onClick={() => void run({ action: 'link_requirement', requirementId: reqId })}
          >
            {t('meetings.wsActLink')}
          </Button>
        </div>
      )}

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#E5E2DF]">
        {isRejected ? (
          <Button
            size="sm"
            variant="secondary"
            disabled={busy !== null}
            leftIcon={spinner('reopen', <RotateCcw className="h-3.5 w-3.5" />)}
            onClick={() => void run({ action: 'reopen' })}
          >
            {t('meetings.wsActReopen')}
          </Button>
        ) : (
          <>
            {!item.evidenceId && (
              <Button
                size="sm"
                variant="primary"
                disabled={busy !== null}
                leftIcon={spinner('accept', <Check className="h-3.5 w-3.5" />)}
                onClick={() => void run({ action: 'accept' })}
              >
                {t('meetings.wsActAccept')}
              </Button>
            )}
            <Button
              size="sm"
              variant="secondary"
              disabled={busy !== null}
              leftIcon={<Edit3 className="h-3.5 w-3.5" />}
              onClick={() => {
                setDraft(item.currentText);
                setEditing(true);
              }}
            >
              {t('meetings.wsActEdit')}
            </Button>
            {!item.clarificationQuestionId && (
              <Button
                size="sm"
                variant="secondary"
                disabled={busy !== null}
                leftIcon={<MessageCircleQuestion className="h-3.5 w-3.5" />}
                onClick={() => {
                  setQuestion(
                    item.category === 'open_question'
                      ? item.currentText
                      : t('meetings.wsClarifyDefault', { text: item.currentText })
                  );
                  setClarifying(true);
                }}
              >
                {t('meetings.wsActClarify')}
              </Button>
            )}
            {item.linkedRequirementId ? (
              <Button
                size="sm"
                variant="ghost"
                disabled={busy !== null}
                leftIcon={spinner('unlink_requirement', <Link2 className="h-3.5 w-3.5" />)}
                onClick={() => void run({ action: 'unlink_requirement' })}
              >
                {t('meetings.wsActUnlink')}
              </Button>
            ) : (
              <Button size="sm" variant="ghost" disabled={busy !== null} leftIcon={<Link2 className="h-3.5 w-3.5" />} onClick={() => setLinking(true)}>
                {t('meetings.wsActLink')}
              </Button>
            )}
            {SCOPE_ELIGIBLE.has(item.category) && !item.proposedScenarioId && (
              <Button
                size="sm"
                variant="ghost"
                disabled={busy !== null}
                leftIcon={spinner('create_proposed_requirement', <Sparkles className="h-3.5 w-3.5" />)}
                onClick={() => void run({ action: 'create_proposed_requirement' })}
              >
                {t('meetings.wsActPropose')}
              </Button>
            )}
            {SCOPE_ELIGIBLE.has(item.category) && !item.changeRequestId && (
              <Button
                size="sm"
                variant="ghost"
                disabled={busy !== null}
                leftIcon={spinner('send_to_scope', <Radar className="h-3.5 w-3.5" />)}
                onClick={() => void run({ action: 'send_to_scope' })}
              >
                {t('meetings.wsActScope')}
              </Button>
            )}
            {item.reviewStatus !== 'reviewed' && (
              <Button
                size="sm"
                variant="ghost"
                disabled={busy !== null}
                leftIcon={spinner('mark_reviewed', <Check className="h-3.5 w-3.5" />)}
                onClick={() => void run({ action: 'mark_reviewed' })}
              >
                {t('meetings.wsActReviewed')}
              </Button>
            )}
            <Button size="sm" variant="ghost" disabled={busy !== null} leftIcon={<X className="h-3.5 w-3.5 text-[#D9534F]" />} onClick={() => setRejecting(true)}>
              {t('meetings.wsActReject')}
            </Button>
          </>
        )}
        <Button size="sm" variant="ghost" leftIcon={<History className="h-3.5 w-3.5" />} onClick={() => void toggleHistory()}>
          {historyOpen ? t('meetings.wsActHideHistory') : t('meetings.wsActHistory')}
        </Button>
      </div>

      {historyOpen && (
        <div className="rounded-lg bg-[#F4F2F0] border border-[#E5E2DF] p-3 space-y-1.5">
          {history === null ? (
            <Loader2 className="h-4 w-4 animate-spin text-[#6D6C6B]" />
          ) : history.length === 0 ? (
            <p className="text-[12.5px] text-[#6D6C6B]">{t('meetings.wsHistoryEmpty')}</p>
          ) : (
            history.map((ev) => {
              const base = ev.action.replace(/^legacy_/, '');
              const label = ACTION_LABEL[base] ? t(ACTION_LABEL[base]) : tx(`meetings.${base}`, base);
              return (
                <div key={ev.id} className="text-[12.5px] text-[#4B4947] flex flex-wrap gap-x-2">
                  <span className="font-semibold text-[#0C0A08]">{t('meetings.wsHistoryEntry', { action: label, version: ev.version })}</span>
                  {ev.fromStatus !== ev.toStatus && ev.fromStatus && ev.toStatus && (
                    <span>{t('meetings.wsHistoryStatus', { from: ev.fromStatus, to: ev.toStatus })}</span>
                  )}
                  {ev.actor && <span>{t('meetings.wsHistoryBy', { actor: ev.actor })}</span>}
                  <span className="text-[#6D6C6B]">{formatDate(ev.createdAt, { dateStyle: 'medium', timeStyle: 'short' })}</span>
                  {ev.note && <span className="w-full text-[#6D6C6B]">{t('meetings.wsReviewNote', { note: ev.note })}</span>}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
