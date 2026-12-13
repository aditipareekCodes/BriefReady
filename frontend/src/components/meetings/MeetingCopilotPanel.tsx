import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Plus, Radio, RefreshCw, RotateCcw, ShieldCheck, Upload } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { useBriefStore } from '../../hooks/briefContext';
import { useI18n, type TranslationKey } from '../../i18n';
import {
  actOnMeetingItemApi,
  getCopilotCapabilitiesApi,
  getTranscriptDetailApi,
  getTranscriptStatusApi,
  listTranscriptsApi,
  reanalyzeTranscriptApi,
  retryTranscriptApi,
} from '../../services/meetingsApi';
import {
  ACTIVE_PROCESSING_STATES,
  type CopilotCapabilities,
  type MeetingIntelItem,
  type MeetingItemAction,
  type MeetingItemCategory,
  type TranscriptDetail,
  type TranscriptStatus,
} from '../../types/meetings';
import { LiveCapturePanel } from './LiveCapturePanel';
import { MeetingItemCard } from './MeetingItemCard';
import { MeetingUploadPanel } from './MeetingUploadPanel';
import { TranscriptViewer } from './TranscriptViewer';
import {
  CATEGORY_COUNT_KEY,
  CATEGORY_LABEL,
  CATEGORY_ORDER,
  PROVIDER_LABEL,
  SOURCE_LABEL,
  STATUS_LABEL,
  statusTone,
} from './meetingLabels';

interface MeetingCopilotPanelProps {
  briefId: string;
  meetingId: string;
  onChanged?: () => void;
}

const POLL_MS = 2500;
const isActive = (s: TranscriptStatus | null) => !!s && ACTIVE_PROCESSING_STATES.includes(s.processingStatus);

const PIPELINE_STEPS: Array<{ key: TranslationKey; activeAt: string[]; doneAt: string[] }> = [
  {
    key: 'meetings.wsStageProcessing',
    activeAt: ['uploaded', 'queued'],
    doneAt: ['transcribing', 'transcribed', 'analyzing', 'ready_for_review'],
  },
  {
    key: 'meetings.wsStageTranscribing',
    activeAt: ['transcribing'],
    doneAt: ['transcribed', 'analyzing', 'ready_for_review'],
  },
  {
    key: 'meetings.wsStageAnalyzing',
    activeAt: ['transcribed', 'analyzing'],
    doneAt: ['ready_for_review'],
  },
  {
    key: 'meetings.wsStageReady',
    activeAt: [],
    doneAt: ['ready_for_review'],
  },
];

/** Intelligence feed filter: everything, one category, or every item with an explicit date. */
type FeedFilter = 'all' | MeetingItemCategory | 'deadlines';
type ReviewFilter = 'all' | 'pending' | 'needs_clarification' | 'accepted' | 'sent_to_scope' | 'rejected';
const REVIEW_FILTERS: Array<{ value: ReviewFilter; key: TranslationKey }> = [
  { value: 'all', key: 'meetings.wsReviewFilterAll' },
  { value: 'pending', key: 'meetings.wsReviewPending' },
  { value: 'needs_clarification', key: 'meetings.wsReviewNeedsClarification' },
  { value: 'accepted', key: 'meetings.wsReviewAccepted' },
  { value: 'sent_to_scope', key: 'meetings.wsReviewSentToScope' },
  { value: 'rejected', key: 'meetings.wsReviewRejected' },
];

function matchesReview(item: MeetingIntelItem, filter: ReviewFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'accepted') return item.reviewStatus === 'accepted' || item.reviewStatus === 'approved' || item.reviewStatus === 'reviewed';
  return item.reviewStatus === filter;
}

/** Meeting intelligence workspace for one meeting: upload → processing → transcript + extracted items → review. */
export function MeetingCopilotPanel({ briefId, meetingId, onChanged }: MeetingCopilotPanelProps) {
  const { activeBrief, refreshBriefs, showToast } = useBriefStore();
  const { t, tx, formatDate } = useI18n();
  const [capabilities, setCapabilities] = useState<CopilotCapabilities | null>(null);
  const [transcripts, setTranscripts] = useState<TranscriptStatus[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [status, setStatus] = useState<TranscriptStatus | null>(null);
  const [detail, setDetail] = useState<TranscriptDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showUpload, setShowUpload] = useState(false);
  const [showLiveSetup, setShowLiveSetup] = useState(false);
  const [category, setCategory] = useState<FeedFilter>('all');
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>('all');
  const [interim, setInterim] = useState('');
  const [focus, setFocus] = useState<{ segmentId: string | null; quote: string | null; nonce: number }>({
    segmentId: null,
    quote: null,
    nonce: 0,
  });
  const [retryFile, setRetryFile] = useState<File | null>(null);
  const [retryConsent, setRetryConsent] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const retryInputRef = useRef<HTMLInputElement | null>(null);

  const loadDetail = useCallback(
    async (transcriptId: string) => {
      const d = await getTranscriptDetailApi(briefId, meetingId, transcriptId);
      setDetail(d);
      setStatus(d);
      setTranscripts((prev) => prev.map((x) => (x.id === d.id ? { ...x, ...d } : x)));
    },
    [briefId, meetingId]
  );

  const loadAll = useCallback(async () => {
    try {
      const [caps, list] = await Promise.all([
        getCopilotCapabilitiesApi(briefId).catch(() => null),
        listTranscriptsApi(briefId, meetingId),
      ]);
      setCapabilities(caps);
      setTranscripts(list);
      // An open live session (e.g. after a page reload) is shown first so capture can be resumed or finished.
      const first = list.find((x) => x.processingStatus === 'live') ?? list[0] ?? null;
      setSelectedId(first?.id ?? null);
      setStatus(first);
      setShowUpload(list.length === 0);
      setLoadError(null);
      if (first && !isActive(first)) await loadDetail(first.id);
      else setDetail(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : t('meetings.wsLoadError'));
    } finally {
      setLoading(false);
    }
  }, [briefId, meetingId, loadDetail, t]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Poll the processing status while the selected transcript is still being processed.
  const pollingActive = isActive(status);
  useEffect(() => {
    if (!selectedId || !pollingActive) return;
    let cancelled = false;
    const handle = window.setInterval(async () => {
      try {
        const next = await getTranscriptStatusApi(briefId, meetingId, selectedId);
        if (cancelled) return;
        setStatus(next);
        setTranscripts((prev) => prev.map((x) => (x.id === next.id ? next : x)));
        if (!isActive(next)) {
          if (next.processingStatus === 'ready_for_review') await loadDetail(next.id);
          onChanged?.();
        }
      } catch {
        // transient polling failure: keep polling
      }
    }, POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(handle);
    };
  }, [briefId, meetingId, selectedId, pollingActive, loadDetail, onChanged]);

  const selectTranscript = async (tr: TranscriptStatus) => {
    if (tr.processingStatus === 'live' && detail?.id === tr.id) {
      // Already showing this live session: reloading it would remount the capture panel and stop the microphone.
      setShowUpload(false);
      setShowLiveSetup(false);
      return;
    }
    setSelectedId(tr.id);
    setStatus(tr);
    setDetail(null);
    setShowUpload(false);
    setShowLiveSetup(false);
    setRetryFile(null);
    if (!isActive(tr)) {
      try {
        await loadDetail(tr.id);
      } catch (err) {
        showToast(err instanceof Error ? err.message : t('meetings.wsLoadError'), 'error');
      }
    }
  };

  const handleUploaded = (st: TranscriptStatus) => {
    setTranscripts((prev) => [st, ...prev]);
    setSelectedId(st.id);
    setStatus(st);
    setDetail(null);
    setShowUpload(false);
    // e.g. a recording sent while no transcription provider is configured is stored as failed right away.
    if (st.processingStatus === 'failed') showToast(t('meetings.wsStatusFailed'), 'error');
    else showToast(t('meetings.wsUploadStarted'), 'success');
    if (!isActive(st) && st.processingStatus === 'ready_for_review') void loadDetail(st.id);
    onChanged?.();
  };

  const handleLiveStarted = (d: TranscriptDetail) => {
    setTranscripts((prev) => [d, ...prev.filter((x) => x.id !== d.id)]);
    setSelectedId(d.id);
    setStatus(d);
    setDetail(d);
    setShowLiveSetup(false);
    setShowUpload(false);
    onChanged?.();
  };

  const handleLiveUpdated = useCallback((d: TranscriptDetail) => {
    setDetail((prev) => (prev && prev.id !== d.id ? prev : d));
    setStatus((prev) => (prev && prev.id !== d.id ? prev : d));
    setTranscripts((prev) => prev.map((x) => (x.id === d.id ? { ...x, ...d } : x)));
  }, []);

  const handleLiveClosed = useCallback(() => {
    setInterim('');
    // Show whichever session the reload finds open (the start form would otherwise hide its transcript).
    setShowLiveSetup(false);
    void loadAll();
  }, [loadAll]);

  const handleLiveFinished = (st: TranscriptStatus) => {
    setInterim('');
    setTranscripts((prev) => prev.map((x) => (x.id === st.id ? st : x)));
    setStatus(st);
    setDetail(null);
    showToast(st.processingStatus === 'failed' ? t('meetings.wsStatusFailed') : t('meetings.liveFinished'), st.processingStatus === 'failed' ? 'error' : 'success');
    onChanged?.();
  };

  const handleGoLive = () => {
    const open = transcripts.find((x) => x.processingStatus === 'live');
    if (open) {
      void selectTranscript(open);
      return;
    }
    setShowUpload(false);
    setShowLiveSetup((v) => !v);
  };

  const handleRetry = async () => {
    if (!status) return;
    setRetrying(true);
    try {
      const next = await retryTranscriptApi(briefId, meetingId, status.id, retryFile, retryConsent);
      setStatus(next);
      setTranscripts((prev) => prev.map((x) => (x.id === next.id ? next : x)));
      setRetryFile(null);
      if (retryInputRef.current) retryInputRef.current.value = '';
      // Without a transcription provider the server answers "failed" again immediately instead of queueing.
      if (next.processingStatus === 'failed') showToast(t('meetings.wsStatusFailed'), 'error');
      else showToast(t('meetings.wsRetryStarted'), 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('meetings.wsRetryError'), 'error');
    } finally {
      setRetrying(false);
    }
  };

  const handleReanalyze = async () => {
    if (!status) return;
    try {
      const next = await reanalyzeTranscriptApi(briefId, meetingId, status.id);
      setStatus(next);
      showToast(t('meetings.wsReanalyzeStarted'), 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('meetings.wsActionError'), 'error');
    }
  };

  const handleAction = async (
    item: MeetingIntelItem,
    payload: { action: MeetingItemAction; editedText?: string; note?: string; requirementId?: string }
  ): Promise<boolean> => {
    try {
      const res = await actOnMeetingItemApi(briefId, meetingId, item.id, {
        ...payload,
        expectedVersion: item.version,
      });
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((x) => (x.id === res.item.id ? res.item : x)),
              pendingReviewCount: prev.items
                .map((x) => (x.id === res.item.id ? res.item : x))
                .filter((x) => x.reviewStatus === 'pending').length,
            }
          : prev
      );
      if (['accept', 'request_clarification', 'create_proposed_requirement', 'link_requirement'].includes(payload.action)) {
        await refreshBriefs();
      }
      showToast(payload.action === 'accept' ? t('meetings.wsEvidenceCreated') : t('meetings.wsActionDone'), 'success');
      onChanged?.();
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('meetings.wsActionError'), 'error');
      const code = (err as { code?: string }).code;
      if (code === 'meeting_item_version_conflict' && detail) await loadDetail(detail.id);
      return false;
    }
  };

  const showEvidence = (item: MeetingIntelItem) => {
    setFocus((prev) => ({ segmentId: item.segmentId ?? null, quote: item.transcriptQuote, nonce: prev.nonce + 1 }));
  };

  const itemsInCategory = useMemo(() => {
    if (!detail) return [];
    const filtered = detail.items.filter(
      (i) =>
        (category === 'all' || (category === 'deadlines' ? !!i.dueDateText : i.category === category)) &&
        matchesReview(i, reviewFilter)
    );
    // While live, the newest statements are on top so new items are seen as they appear.
    return detail.processingStatus === 'live'
      ? [...filtered].sort((a, b) => (b.segmentPosition ?? -1) - (a.segmentPosition ?? -1))
      : filtered;
  }, [detail, category, reviewFilter]);
  const deadlineCount = detail ? detail.items.filter((i) => !!i.dueDateText).length : 0;

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-[13px] text-[#66708f] py-4">
        <Loader2 className="h-4 w-4 animate-spin" />
        {t('meetings.wsLoading')}
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="rounded-lg bg-[#FBEEED] border border-[#F2C6C4] px-4 py-3 text-[13px] text-[#A83834] flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 shrink-0" />
        <span>{loadError}</span>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            setLoading(true);
            setLoadError(null);
            void loadAll();
          }}
        >
          {t('meetings.wsRetry')}
        </Button>
      </div>
    );
  }

  const providerName = (p?: string | null) => (p ? (PROVIDER_LABEL[p] ? t(PROVIDER_LABEL[p]) : p) : '');
  const liveDetail = detail && detail.processingStatus === 'live' ? detail : null;
  const showLivePanel = !showUpload && (showLiveSetup || liveDetail !== null);

  return (
    <div className="mt-2 rounded-xl bg-[#eef1ff]/75 border border-[#d5daf0] p-4 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-[16px] font-semibold text-[#171b3c]">{t('meetings.wsTitle')}</h3>
          <p className="text-[13px] text-[#303653] mt-0.5">{t('meetings.wsSubtitle')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={showLivePanel ? 'primary' : 'secondary'}
            leftIcon={<Radio className="h-3.5 w-3.5" />}
            onClick={handleGoLive}
          >
            {t('meetings.wsGoLive')}
          </Button>
          <Button
            size="sm"
            variant={showUpload ? 'primary' : 'secondary'}
            leftIcon={<Plus className="h-3.5 w-3.5" />}
            onClick={() => {
              setShowLiveSetup(false);
              setShowUpload((v) => !v);
            }}
          >
            {t('meetings.wsNewUpload')}
          </Button>
        </div>
      </div>

      {transcripts.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[12px] font-semibold text-[#171b3c]">{t('meetings.wsTranscripts')}</span>
          {transcripts.map((tr) => (
            <button
              key={tr.id}
              type="button"
              onClick={() => void selectTranscript(tr)}
              className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1 text-[12px] cursor-pointer transition-colors ${
                tr.id === selectedId ? 'bg-white border-[#7769d8] text-[#171b3c]' : 'bg-white/60 border-[#d5daf0] text-[#303653]'
              }`}
            >
              <span className="truncate max-w-[180px]">{tr.originalFilename || formatDate(tr.createdAt, { dateStyle: 'medium', timeStyle: 'short' })}</span>
              <span className="text-[#66708f]">
                {SOURCE_LABEL[tr.sourceType] ? t(SOURCE_LABEL[tr.sourceType]) : tr.sourceType}
                {' · '}
                {t('meetings.wsHistoryCounts', { segments: tr.segmentCount, items: tr.itemCount })}
              </span>
              <Badge tone={statusTone(tr.processingStatus)}>{t(STATUS_LABEL[tr.processingStatus])}</Badge>
            </button>
          ))}
        </div>
      )}

      {showUpload && (
        <MeetingUploadPanel
          briefId={briefId}
          meetingId={meetingId}
          capabilities={capabilities}
          initialMode="audio"
          onUploaded={handleUploaded}
          onError={(msg) => showToast(msg, 'error')}
        />
      )}

      {showLivePanel && (
        <LiveCapturePanel
          briefId={briefId}
          meetingId={meetingId}
          session={liveDetail}
          onStarted={handleLiveStarted}
          onUpdated={handleLiveUpdated}
          onFinished={handleLiveFinished}
          onClosed={handleLiveClosed}
          onInterim={setInterim}
        />
      )}

      {!showUpload && !showLivePanel && transcripts.length === 0 && (
        <p className="text-[13px] text-[#66708f]">{t('meetings.wsNoTranscripts')}</p>
      )}

      {/* Processing status */}
      {status && !showUpload && !showLiveSetup && status.processingStatus !== 'ready_for_review' && status.processingStatus !== 'live' && (
        <div
          className={`rounded-xl border p-4 space-y-3 ${
            status.processingStatus === 'failed' ? 'bg-[#FBEEED] border-[#F2C6C4]' : 'bg-white border-[#d5daf0]'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2">
            {isActive(status) && <Loader2 className="h-4 w-4 animate-spin text-[#9E6814]" />}
            <Badge tone={statusTone(status.processingStatus)} dot>
              {t(STATUS_LABEL[status.processingStatus])}
            </Badge>
            {status.attemptCount > 0 && (
              <span className="text-[12px] text-[#66708f]">{t('meetings.wsAttempts', { count: status.attemptCount })}</span>
            )}
            {status.transcriptionProvider && (
              <span className="text-[12px] text-[#66708f]">
                {t('meetings.wsProviderLabel', { provider: providerName(status.transcriptionProvider) })}
              </span>
            )}
          </div>
          {isActive(status) && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {PIPELINE_STEPS.map((step) => {
                  const done = step.doneAt.includes(status.processingStatus);
                  const current = step.activeAt.includes(status.processingStatus);
                  return (
                    <div
                      key={step.key}
                      className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-[12px] ${
                        done
                          ? 'bg-[#EAF7F0] border-[#BBE5CE] text-[#117A40]'
                          : current
                          ? 'bg-[#EEF1FF] border-[#7769d8] text-[#171b3c] font-semibold'
                          : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#66708f]'
                      }`}
                    >
                      {done ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#117A40]" />
                      ) : current ? (
                        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#7769d8]" />
                      ) : (
                        <span className="h-2 w-2 rounded-full bg-[#CBD5E1] shrink-0 mx-0.5" />
                      )}
                      <span className="truncate">{t(step.key)}</span>
                    </div>
                  );
                })}
              </div>
              <p className="text-[12.5px] text-[#303653]">{t('meetings.wsProcessingHint')}</p>
            </div>
          )}
          {status.processingStatus === 'failed' && (
            <>
              <p className="text-[13px] text-[#A83834] flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  {status.errorCode
                    ? tx(`errors.${status.errorCode}`, status.errorMessage ?? t('meetings.wsStatusFailed'))
                    : status.errorMessage}
                </span>
              </p>
              {status.canRetry && (
                <div className="flex flex-wrap items-center gap-2">
                  {status.retryRequiresFile && (
                    <>
                      <input
                        ref={retryInputRef}
                        type="file"
                        accept={(capabilities?.acceptedAudioExtensions ?? []).join(',')}
                        className="hidden"
                        onChange={(e) => setRetryFile(e.target.files?.[0] ?? null)}
                      />
                      <Button
                        size="sm"
                        variant="secondary"
                        leftIcon={<Upload className="h-3.5 w-3.5" />}
                        onClick={() => retryInputRef.current?.click()}
                      >
                        {retryFile ? retryFile.name : t('meetings.wsChooseFile')}
                      </Button>
                      <label className="flex items-center gap-2 text-[12.5px] text-[#171b3c] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={retryConsent}
                          onChange={(e) => setRetryConsent(e.target.checked)}
                          className="accent-[#7769d8]"
                        />
                        <span>{t('meetings.wsConsentLabel')}</span>
                      </label>
                      <span className="w-full text-[12px] text-[#66708f]">{t('meetings.wsRetryNeedsFile')}</span>
                    </>
                  )}
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={retrying || (status.retryRequiresFile && (!retryFile || !retryConsent))}
                    leftIcon={retrying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
                    onClick={() => void handleRetry()}
                  >
                    {retrying ? t('meetings.wsRetrying') : t('meetings.wsRetry')}
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Ready: summary + items + transcript */}
      {detail && !showUpload && !showLiveSetup && (detail.processingStatus === 'ready_for_review' || detail.processingStatus === 'live') && (
        <div className="space-y-4">
          <div className="rounded-xl bg-white border border-[#d5daf0] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[15px] font-semibold text-[#171b3c]">{t('meetings.wsSummaryTitle')}</h3>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[12px] text-[#66708f]">
                  {t('meetings.wsProviderLabel', { provider: providerName(detail.transcriptionProvider) })}
                  {' · '}
                  {t('meetings.wsAnalysisLabel', { provider: providerName(detail.analysisProvider) })}
                </span>
                {detail.processingStatus !== 'live' && (
                  <Button size="sm" variant="ghost" leftIcon={<RefreshCw className="h-3.5 w-3.5" />} onClick={() => void handleReanalyze()}>
                    {t('meetings.wsReanalyze')}
                  </Button>
                )}
              </div>
            </div>
            <p className="text-[13px] text-[#303653]">
              {t('meetings.wsSummaryCounts', {
                segments: detail.segments.length,
                items: detail.items.length,
                pending: detail.pendingReviewCount,
              })}
            </p>
            {detail.summary && (
              <p className="text-[13px] text-[#171b3c]">
                <span className="font-semibold">
                  {detail.analysisProvider === 'gemini' ? t('meetings.wsAiSummary') : t('meetings.wsSummaryGeneral')}:{' '}
                </span>
                {detail.summary}
              </p>
            )}
            <p className="text-[12px] text-[#66708f] flex items-start gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[#117A40]" />
              <span>{t('meetings.wsSafetyNote')}</span>
            </p>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-[15px] font-semibold text-[#171b3c]">{t('meetings.wsFeedTitle')}</h3>
                <label className="flex items-center gap-2 text-[12px] text-[#303653]">
                  {t('meetings.wsReviewFilterLabel')}
                  <select
                    value={reviewFilter}
                    onChange={(e) => setReviewFilter(e.target.value as ReviewFilter)}
                    className="h-8 px-2 rounded-lg bg-white border border-[#d5daf0] text-[12.5px] text-[#171b3c]"
                  >
                    {REVIEW_FILTERS.map((f) => (
                      <option key={f.value} value={f.value}>
                        {t(f.key)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="flex flex-wrap gap-1.5" role="tablist">
                {(['all', ...CATEGORY_ORDER, 'deadlines'] as FeedFilter[]).map((cat) => {
                  const count =
                    cat === 'all' ? detail.items.length : cat === 'deadlines' ? deadlineCount : detail.counts[CATEGORY_COUNT_KEY[cat]];
                  const label =
                    cat === 'all' ? t('meetings.wsCatAll') : cat === 'deadlines' ? t('meetings.wsCatDeadlines') : t(CATEGORY_LABEL[cat]);
                  const active = cat === category;
                  return (
                    <button
                      key={cat}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setCategory(cat)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[12.5px] font-medium cursor-pointer transition-colors ${
                        active ? 'bg-[#20254b] border-[#7769d8] text-white' : 'bg-white border-[#d5daf0] text-[#303653] hover:text-[#171b3c]'
                      }`}
                    >
                      {label}
                      <span
                        className={`rounded-md px-1.5 text-[11px] tabular-nums ${
                          active ? 'bg-gradient-to-r from-[#7769d8] to-[#5148a9] text-white shadow-[0_4px_12px_rgba(119,105,216,0.3)]' : 'bg-[#eef1ff] text-[#171b3c]'
                        }`}
                      >
                        {count ?? 0}
                      </span>
                    </button>
                  );
                })}
              </div>
              {itemsInCategory.length === 0 ? (
                <p className="rounded-xl bg-white border border-[#d5daf0] p-4 text-[13px] text-[#66708f]">
                  {detail.processingStatus === 'live' ? t('meetings.liveNoItemsYet') : t('meetings.wsEmptyCategory')}
                </p>
              ) : (
                itemsInCategory.map((item) => (
                  <MeetingItemCard
                    key={`${item.id}-${item.version}`}
                    briefId={briefId}
                    meetingId={meetingId}
                    item={item}
                    requirements={activeBrief?.requirements ?? []}
                    onAction={handleAction}
                    onShowEvidence={showEvidence}
                    showCategory={category === 'all' || category === 'deadlines'}
                  />
                ))
              )}
            </div>
            <div className="xl:sticky xl:top-4">
              <TranscriptViewer
                segments={detail.segments}
                rawTranscript={detail.rawTranscript}
                // Every live phrase is timestamped; before the first one arrives there is nothing to warn about.
                hasTimestamps={detail.hasTimestamps || detail.processingStatus === 'live'}
                focusSegmentId={focus.segmentId}
                focusQuote={focus.quote}
                focusNonce={focus.nonce}
                live={detail.processingStatus === 'live'}
                interim={detail.processingStatus === 'live' ? interim : ''}
                showGaps={detail.sourceType === 'live_capture'}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
