import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CloudOff,
  Headphones,
  Info,
  Loader2,
  Mic,
  MicOff,
  Pause,
  Play,
  Radio,
  RefreshCw,
  ShieldCheck,
  Square,
  Wifi,
} from 'lucide-react';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { useI18n } from '../../i18n';
import {
  appendLiveSegmentsApi,
  finishLiveSessionApi,
  getLiveSessionStateApi,
  startLiveSessionApi,
  type LiveSegmentPayload,
} from '../../services/meetingsApi';
import type { TranscriptDetail, TranscriptLanguage, TranscriptStatus } from '../../types/meetings';
import {
  claimVoiceSession,
  getSpeechRecognitionCtor,
  releaseVoiceSession,
  type SpeechRecognitionErrorEventLike,
  type SpeechRecognitionEventLike,
  type SpeechRecognitionLike,
} from '../voice/speech';

interface LiveCapturePanelProps {
  briefId: string;
  meetingId: string;
  /** The open live session (processingStatus === 'live'), or null to show the start form. */
  session: TranscriptDetail | null;
  onStarted: (detail: TranscriptDetail) => void;
  onUpdated: (detail: TranscriptDetail) => void;
  onFinished: (status: TranscriptStatus) => void;
  /** The server reports that this session is no longer open (finished in another tab, for example). */
  onClosed?: () => void;
  /** Words the recogniser is still working on (not yet a final phrase); shown under the live transcript. */
  onInterim?: (text: string) => void;
}

const LANGUAGE_KEYS = {
  en: 'meetings.wsLangEn',
  hi: 'meetings.wsLangHi',
  mr: 'meetings.wsLangMr',
  other: 'meetings.wsLangOther',
} as const;

/** Speech-recognition locale for the meeting language (Indian English / Hindi / Marathi). */
const RECOGNITION_LOCALE: Record<TranscriptLanguage, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  mr: 'mr-IN',
  other: typeof navigator !== 'undefined' && navigator.language ? navigator.language : 'en-IN',
};

/** Clock tick; queued phrases are sent on the next tick (at most ~1 request per second). */
const TICK_MS = 1000;
const FLUSH_BATCH = 10;
const MAX_BATCH = 50;
const MAX_BACKOFF_MS = 30_000;
const STORAGE_PREFIX = 'briefready.meetingLiveQueue.';

type Phase = 'idle' | 'listening' | 'reconnecting' | 'paused';
type MicCheck = 'ok' | 'denied' | 'missing' | 'busy';

interface ApiErrorLike {
  status?: number;
  code?: string;
  message?: string;
  isNetworkError?: boolean;
}

/** Next client sequence number after the ones already stored (segment ids are `tseg_<transcriptId>_<seq>`). */
function nextSequence(session: TranscriptDetail | null): number {
  if (!session) return 0;
  let max = -1;
  for (const seg of session.segments) {
    const match = /_(\d+)$/.exec(seg.id);
    if (match) max = Math.max(max, Number(match[1]));
  }
  return Math.max(max + 1, session.segments.length);
}

function lastStoredStart(session: TranscriptDetail | null): number {
  if (!session) return 0;
  return session.segments.reduce((m, s) => (typeof s.startSeconds === 'number' ? Math.max(m, s.startSeconds) : m), 0);
}

/** Only the pending phrase text queue is kept (per session, this browser tab only). Audio is never stored. */
function loadQueue(sessionId: string): LiveSegmentPayload[] {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_PREFIX + sessionId);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p): p is LiveSegmentPayload =>
        !!p &&
        typeof p === 'object' &&
        Number.isInteger((p as LiveSegmentPayload).seq) &&
        typeof (p as LiveSegmentPayload).text === 'string' &&
        typeof (p as LiveSegmentPayload).startSeconds === 'number'
    );
  } catch {
    return [];
  }
}

function saveQueue(sessionId: string, queue: LiveSegmentPayload[]): void {
  try {
    if (queue.length === 0) window.sessionStorage.removeItem(STORAGE_PREFIX + sessionId);
    else window.sessionStorage.setItem(STORAGE_PREFIX + sessionId, JSON.stringify(queue));
  } catch {
    // storage full or disabled: the in-memory queue still retries
  }
}

function formatDuration(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Ask for the microphone once before starting, then release it immediately (the recogniser opens its own). */
async function checkMicrophone(): Promise<MicCheck> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return 'ok';
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => track.stop());
    return 'ok';
  } catch (err) {
    const name = (err as { name?: string }).name ?? '';
    if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') return 'denied';
    if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'DevicesNotFoundError') return 'missing';
    return 'busy';
  }
}

/**
 * Genuinely live meeting capture: the browser's speech recognition transcribes this device's microphone while the
 * meeting runs. Final phrases are queued locally (memory + sessionStorage, text only) and streamed to the backend
 * with their real elapsed-time offsets; failed sends are retried with backoff and are idempotent per sequence number.
 * Offsets are measured on a monotonic clock anchored to the session start, so a pause shows up as a gap.
 */
export function LiveCapturePanel({
  briefId,
  meetingId,
  session,
  onStarted,
  onUpdated,
  onFinished,
  onClosed,
  onInterim,
}: LiveCapturePanelProps) {
  const { t } = useI18n();
  const supported = getSpeechRecognitionCtor() !== null;

  const [consent, setConsent] = useState(false);
  const [ack, setAck] = useState(false);
  const [language, setLanguage] = useState<TranscriptLanguage>('en');
  const [starting, setStarting] = useState<'idle' | 'mic' | 'server'>('idle');
  const [stopping, setStopping] = useState(false);
  // Pause pressed: the recogniser is still delivering its last phrase (Resume waits for it).
  const [pausing, setPausing] = useState(false);
  const [stopBlocked, setStopBlocked] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const [interim, setInterim] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));
  const [sending, setSending] = useState(false);
  const [failures, setFailures] = useState(0);
  const [queued, setQueued] = useState(0);
  const [dropped, setDropped] = useState<{ count: number; reason: string } | null>(null);
  const [clock, setClock] = useState({ elapsed: 0, retryIn: 0 });

  const sessionRef = useRef<TranscriptDetail | null>(session);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const wantListeningRef = useRef(false);
  const queueRef = useRef<LiveSegmentPayload[]>([]);
  const sendingRef = useRef<Promise<void> | null>(null);
  const failuresRef = useRef(0);
  const nextAttemptRef = useRef(0);
  const seqRef = useRef(nextSequence(session));
  const anchorRef = useRef<{ perf: number; elapsed: number } | null>(null);
  const utteranceStartRef = useRef<number | null>(null);
  const endWaitersRef = useRef<Array<() => void>>([]);
  const restartCountRef = useRef(0);
  const resumeWhenOnlineRef = useRef(false);
  const autoStartRef = useRef(false);
  const closedRef = useRef(false);
  const voiceId = `meeting-live-${meetingId}`;

  const sessionId = session?.id ?? null;
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);
  const onClosedRef = useRef(onClosed);
  useEffect(() => {
    onClosedRef.current = onClosed;
  }, [onClosed]);

  const setInterimText = useCallback(
    (text: string) => {
      setInterim(text);
      onInterim?.(text);
    },
    [onInterim]
  );

  /** Seconds since the session started (wall clock, pauses included), on a monotonic clock. */
  const elapsedNow = useCallback((): number => {
    const anchor = anchorRef.current;
    if (anchor) return anchor.elapsed + (performance.now() - anchor.perf) / 1000;
    const started = Date.parse(sessionRef.current?.createdAt ?? '');
    return Number.isFinite(started) ? Math.max(0, (Date.now() - started) / 1000) : 0;
  }, []);

  const syncQueueState = useCallback(() => {
    setQueued(queueRef.current.length);
    const id = sessionRef.current?.id;
    if (id) saveQueue(id, queueRef.current);
  }, []);

  const removeFromQueue = useCallback(
    (batch: LiveSegmentPayload[]) => {
      const sent = new Set(batch.map((b) => b.seq));
      queueRef.current = queueRef.current.filter((p) => !sent.has(p.seq));
      syncQueueState();
    },
    [syncQueueState]
  );

  const abortRecognition = useCallback(() => {
    wantListeningRef.current = false;
    try {
      recognitionRef.current?.abort();
    } catch {
      // already stopped
    }
    recognitionRef.current = null;
    releaseVoiceSession(voiceId);
  }, [voiceId]);

  const handleClosed = useCallback(() => {
    if (closedRef.current) return;
    closedRef.current = true;
    abortRecognition();
    const id = sessionRef.current?.id;
    queueRef.current = [];
    if (id) saveQueue(id, []);
    setQueued(0);
    setPhase('idle');
    setError(t('meetings.liveClosedRemotely'));
    onClosedRef.current?.();
  }, [abortRecognition, t]);
  const handleClosedRef = useRef(handleClosed);
  useEffect(() => {
    handleClosedRef.current = handleClosed;
  }, [handleClosed]);

  const flush = useCallback(
    async (force = false): Promise<void> => {
      if (sendingRef.current) {
        await sendingRef.current;
        if (!force) return;
      }
      const current = sessionRef.current;
      if (!current || closedRef.current || queueRef.current.length === 0) return;
      if (!force && Date.now() < nextAttemptRef.current) return;
      if (!force && typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const batch = queueRef.current.slice(0, MAX_BATCH);
      const run = (async () => {
        setSending(true);
        try {
          const detail = await appendLiveSegmentsApi(briefId, meetingId, current.id, batch);
          removeFromQueue(batch);
          failuresRef.current = 0;
          nextAttemptRef.current = 0;
          setFailures(0);
          onUpdated(detail);
        } catch (err) {
          const e = err as ApiErrorLike;
          if (e.code === 'meeting_live_session_closed' || e.status === 404) {
            handleClosed();
          } else if (e.status === 422 || e.status === 413) {
            // These phrases can never be stored (invalid or over the session limit): drop them and say so.
            removeFromQueue(batch);
            setDropped((prev) => ({
              count: (prev?.count ?? 0) + batch.length,
              reason: e.message || t('meetings.wsActionError'),
            }));
            if (e.status === 413) {
              wantListeningRef.current = false;
              try {
                recognitionRef.current?.stop();
              } catch {
                // already stopped
              }
            }
          } else {
            // Network / server / rate-limit failure: keep the phrases queued and retry with backoff (same seq).
            failuresRef.current += 1;
            setFailures(failuresRef.current);
            nextAttemptRef.current = Date.now() + Math.min(MAX_BACKOFF_MS, 1000 * 2 ** (failuresRef.current - 1));
          }
        } finally {
          setSending(false);
        }
      })();
      sendingRef.current = run;
      try {
        await run;
      } finally {
        sendingRef.current = null;
      }
    },
    [briefId, meetingId, onUpdated, removeFromQueue, handleClosed, t]
  );

  // A different session (new, or resumed after a reload) restores its unsent phrases and its clock.
  useEffect(() => {
    closedRef.current = false;
    failuresRef.current = 0;
    nextAttemptRef.current = 0;
    setFailures(0);
    setDropped(null);
    setStopBlocked(false);
    const current = sessionRef.current;
    if (!current) {
      queueRef.current = [];
      anchorRef.current = null;
      setQueued(0);
      return;
    }
    const restored = loadQueue(current.id);
    queueRef.current = restored;
    setQueued(restored.length);
    seqRef.current = Math.max(nextSequence(current), ...restored.map((p) => p.seq + 1), 0);
    if (autoStartRef.current) {
      // Created by this panel a moment ago: the session clock starts now.
      anchorRef.current = { perf: performance.now(), elapsed: 0 };
      return;
    }
    // Resumed (page reload): provisional clock from the start time, then the server's own elapsed time.
    const started = Date.parse(current.createdAt);
    anchorRef.current = {
      perf: performance.now(),
      elapsed: Math.max(lastStoredStart(current), Number.isFinite(started) ? (Date.now() - started) / 1000 : 0),
    };
    let cancelled = false;
    const requestedAt = performance.now();
    getLiveSessionStateApi(briefId, meetingId)
      .then((state) => {
        if (cancelled) return;
        if (!state.session || state.session.id !== current.id) {
          handleClosedRef.current();
          return;
        }
        if (typeof state.elapsedSeconds === 'number') {
          const roundTrip = (performance.now() - requestedAt) / 1000;
          anchorRef.current = { perf: performance.now(), elapsed: state.elapsedSeconds + roundTrip / 2 };
        }
        seqRef.current = Math.max(seqRef.current, state.nextSeq);
      })
      .catch(() => {
        // keep the provisional clock; sending retries on its own
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId, briefId, meetingId]);

  // Clock + periodic flush while a session is open.
  useEffect(() => {
    if (!sessionId) return;
    const tick = () => {
      setClock({
        elapsed: elapsedNow(),
        retryIn: Math.max(0, Math.ceil((nextAttemptRef.current - Date.now()) / 1000)),
      });
      if (queueRef.current.length > 0) void flush();
    };
    const first = window.setTimeout(tick, 0);
    const handle = window.setInterval(tick, TICK_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(handle);
    };
  }, [sessionId, flush, elapsedNow]);

  const stopRecognition = useCallback(() => {
    wantListeningRef.current = false;
    try {
      recognitionRef.current?.stop();
    } catch {
      // already stopped
    }
  }, []);

  const startRecognition = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    const current = sessionRef.current;
    if (!Ctor || !current || closedRef.current) return;
    setError(null);
    resumeWhenOnlineRef.current = false;
    restartCountRef.current = 0;
    // Never run two recognisers: detach and abort one that has not finished ending yet.
    const previous = recognitionRef.current;
    if (previous) {
      recognitionRef.current = null;
      try {
        previous.abort();
      } catch {
        // already stopped
      }
      const pending = endWaitersRef.current;
      endWaitersRef.current = [];
      pending.forEach((resolve) => resolve());
    }
    const rec = new Ctor();
    rec.lang = RECOGNITION_LOCALE[current.language as TranscriptLanguage] ?? 'en-IN';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onstart = () => {
      if (recognitionRef.current !== rec) return;
      setPhase('listening');
    };
    rec.onresult = (ev: SpeechRecognitionEventLike) => {
      if (recognitionRef.current !== rec) return;
      restartCountRef.current = 0;
      let pending = '';
      for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
        const result = ev.results[i];
        const text = (result[0]?.transcript ?? '').trim();
        if (!text) continue;
        if (utteranceStartRef.current === null) utteranceStartRef.current = elapsedNow();
        if (result.isFinal) {
          queueRef.current.push({
            seq: seqRef.current,
            text,
            startSeconds: Math.round(utteranceStartRef.current * 10) / 10,
          });
          seqRef.current += 1;
          utteranceStartRef.current = null;
        } else {
          pending = pending ? `${pending} ${text}` : text;
        }
      }
      setInterimText(pending);
      syncQueueState();
      if (queueRef.current.length >= FLUSH_BATCH) void flush();
    };
    rec.onerror = (ev: SpeechRecognitionErrorEventLike) => {
      if (recognitionRef.current !== rec) return;
      switch (ev.error) {
        case 'no-speech':
        case 'aborted':
          return; // onend restarts while capture is wanted
        case 'not-allowed':
        case 'service-not-allowed':
          setError(t('meetings.liveMicDenied'));
          break;
        case 'audio-capture':
          setError(t('meetings.liveNoMic'));
          break;
        case 'language-not-supported':
          setError(t('meetings.liveLangUnsupported'));
          break;
        case 'network':
          setError(t('meetings.liveSpeechNetwork'));
          resumeWhenOnlineRef.current = true;
          break;
        default:
          setError(t('meetings.liveRecognitionError', { error: ev.error }));
      }
      wantListeningRef.current = false;
    };
    rec.onend = () => {
      if (recognitionRef.current !== rec) return;
      setInterimText('');
      utteranceStartRef.current = null;
      const waiters = endWaitersRef.current;
      endWaitersRef.current = [];
      waiters.forEach((resolve) => resolve());
      if (wantListeningRef.current) {
        // Browsers end continuous recognition after silence or about a minute: restart to keep covering the meeting.
        setPhase('reconnecting');
        const delay = Math.min(1000, 250 * 2 ** restartCountRef.current);
        restartCountRef.current += 1;
        window.setTimeout(() => {
          if (recognitionRef.current !== rec) return;
          if (!wantListeningRef.current) {
            // Paused or stopped while waiting to restart: this recogniser has already ended, so release it now
            // (otherwise a later pause/stop waits for an end event that never comes).
            recognitionRef.current = null;
            const pending = endWaitersRef.current;
            endWaitersRef.current = [];
            pending.forEach((resolve) => resolve());
            setPhase((prev) => (prev === 'paused' ? 'paused' : 'idle'));
            releaseVoiceSession(voiceId);
            return;
          }
          try {
            rec.start();
          } catch {
            wantListeningRef.current = false;
            setPhase('idle');
            releaseVoiceSession(voiceId);
          }
        }, delay);
        return;
      }
      setPhase((prev) => (prev === 'paused' ? 'paused' : 'idle'));
      recognitionRef.current = null;
      releaseVoiceSession(voiceId);
    };
    recognitionRef.current = rec;
    wantListeningRef.current = true;
    claimVoiceSession(voiceId, () => {
      // Another microphone control on the page took over.
      stopRecognition();
      setPhase('paused');
      setError(t('meetings.liveTakenOver'));
    });
    setPhase('reconnecting');
    try {
      rec.start();
    } catch {
      wantListeningRef.current = false;
      recognitionRef.current = null;
      setPhase('idle');
      releaseVoiceSession(voiceId);
      setError(t('meetings.liveRecognitionError', { error: 'start' }));
    }
  }, [elapsedNow, flush, setInterimText, stopRecognition, syncQueueState, t, voiceId]);

  // Network status: retry immediately when the connection returns (and restart speech if it failed offline).
  useEffect(() => {
    const goOnline = () => {
      setOnline(true);
      nextAttemptRef.current = 0;
      if (queueRef.current.length > 0) void flush(true);
      if (resumeWhenOnlineRef.current && sessionRef.current && !closedRef.current && !wantListeningRef.current) {
        startRecognition();
      }
    };
    const goOffline = () => setOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, [flush, startRecognition]);

  // Start listening right after a new session was created from this panel.
  useEffect(() => {
    if (sessionId && autoStartRef.current) {
      autoStartRef.current = false;
      startRecognition();
    }
  }, [sessionId, startRecognition]);

  // Leaving the page: release the microphone. Unsent phrases stay in sessionStorage and are sent on return.
  const flushRef = useRef(flush);
  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);
  useEffect(
    () => () => {
      wantListeningRef.current = false;
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
      releaseVoiceSession(voiceId);
      if (queueRef.current.length > 0) void flushRef.current(true);
    },
    [voiceId]
  );

  const handleStart = async () => {
    if (!consent || !ack) {
      setError(t('meetings.wsConsentFirst'));
      return;
    }
    setError(null);
    setStarting('mic');
    const mic = await checkMicrophone();
    if (mic !== 'ok') {
      setStarting('idle');
      setError(
        mic === 'denied' ? t('meetings.liveMicDenied') : mic === 'missing' ? t('meetings.liveNoMic') : t('meetings.liveMicBusy')
      );
      return;
    }
    setStarting('server');
    try {
      const detail = await startLiveSessionApi(briefId, meetingId, {
        consentObtained: consent,
        confidentialityAcknowledged: ack,
        language,
      });
      autoStartRef.current = supported;
      onStarted(detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('meetings.wsActionError'));
      // A session is already open (another tab, or a start whose response was lost): reload so it can be resumed.
      if ((err as ApiErrorLike).code === 'meeting_live_session_active') onClosedRef.current?.();
    } finally {
      setStarting('idle');
    }
  };

  const waitForRecogniserEnd = async () => {
    if (!recognitionRef.current) return;
    // Let the recogniser deliver its last final phrase before continuing.
    const ended = new Promise<void>((resolve) => {
      endWaitersRef.current.push(resolve);
      window.setTimeout(resolve, 2000);
    });
    stopRecognition();
    await ended;
  };

  const handlePause = async () => {
    setPhase('paused');
    setPausing(true);
    try {
      await waitForRecogniserEnd();
    } finally {
      setPausing(false);
    }
    // Capture may have been resumed meanwhile: never label an active recogniser as paused.
    if (!wantListeningRef.current) setPhase('paused');
    if (queueRef.current.length > 0) void flush(true);
  };

  const handleStop = async (discardUnsent = false) => {
    const current = sessionRef.current;
    if (!current) return;
    setStopping(true);
    setError(null);
    try {
      await waitForRecogniserEnd();
      wantListeningRef.current = false;
      for (let i = 0; i < 3 && queueRef.current.length > 0; i += 1) await flush(true);
      if (closedRef.current) return;
      if (queueRef.current.length > 0 && !discardUnsent) {
        // Finishing would lose these phrases (a finished session accepts no more text).
        setStopBlocked(true);
        setPhase('paused');
        return;
      }
      const status = await finishLiveSessionApi(briefId, meetingId, current.id);
      queueRef.current = [];
      saveQueue(current.id, []);
      setQueued(0);
      setStopBlocked(false);
      onFinished(status);
    } catch (err) {
      const e = err as ApiErrorLike;
      if (e.code === 'meeting_live_session_closed') handleClosed();
      else setError(e.message || t('meetings.wsActionError'));
    } finally {
      setStopping(false);
    }
  };

  const honestNotes = (
    <div className="space-y-1.5 text-[12.5px] text-[#303653]">
      <p className="flex items-start gap-2">
        <Mic className="h-4 w-4 shrink-0 mt-0.5" />
        <span>{t('meetings.liveHonestNote')}</span>
      </p>
      <p className="flex items-start gap-2">
        <Headphones className="h-4 w-4 shrink-0 mt-0.5" />
        <span>{t('meetings.liveMeetNote')}</span>
      </p>
      <p className="flex items-start gap-2">
        <Info className="h-4 w-4 shrink-0 mt-0.5" />
        <span>{t('meetings.liveProviderNote')}</span>
      </p>
    </div>
  );

  if (!session) {
    const busy = starting !== 'idle';
    return (
      <div className="rounded-xl bg-white border border-[#d5daf0] p-4 space-y-4">
        <div>
          <h4 className="text-[15px] font-semibold text-[#171b3c] flex items-center gap-2">
            <Radio className="h-4 w-4 text-[#A83834]" />
            {t('meetings.liveTitle')}
          </h4>
          <p className="text-[13px] text-[#303653] mt-1">{t('meetings.liveSubtitle')}</p>
        </div>

        {!supported && (
          <div className="rounded-lg bg-[#FBEEED] border border-[#F2C6C4] px-3 py-2 text-[12.5px] text-[#A83834] flex items-start gap-2">
            <MicOff className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{t('meetings.liveUnsupported')}</span>
          </div>
        )}

        <div>
          <label htmlFor={`live-lang-${meetingId}`} className="block text-[12px] font-semibold text-[#171b3c] mb-1">
            {t('meetings.wsLanguage')}
          </label>
          <select
            id={`live-lang-${meetingId}`}
            value={language}
            onChange={(e) => setLanguage(e.target.value as TranscriptLanguage)}
            className="h-9 px-2.5 rounded-lg bg-white border border-[#d5daf0] text-[13px]"
            disabled={busy}
          >
            {(Object.keys(LANGUAGE_KEYS) as TranscriptLanguage[]).map((lang) => (
              <option key={lang} value={lang}>
                {t(LANGUAGE_KEYS[lang])}
              </option>
            ))}
          </select>
        </div>

        {honestNotes}

        <div className="rounded-lg bg-[#eef1ff]/75 border border-[#e6e9f7] p-3 space-y-2">
          <p className="text-[12.5px] text-[#303653] flex items-start gap-2">
            <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-[#171b3c]" />
            <span>
              {t('meetings.liveConsentEveryone')} {t('meetings.wsConfidentialityNotice')}
            </span>
          </p>
          <label className="flex items-start gap-2 text-[13px] text-[#171b3c] cursor-pointer">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-0.5 accent-[#7769d8]"
              disabled={busy}
            />
            <span>{t('meetings.wsConsentLabel')}</span>
          </label>
          <label className="flex items-start gap-2 text-[13px] text-[#171b3c] cursor-pointer">
            <input
              type="checkbox"
              checked={ack}
              onChange={(e) => setAck(e.target.checked)}
              className="mt-0.5 accent-[#7769d8]"
              disabled={busy}
            />
            <span>{t('meetings.wsConfidentialityAck')}</span>
          </label>
        </div>

        {error && (
          <div className="rounded-lg bg-[#FBEEED] border border-[#F2C6C4] px-3 py-2 text-[12.5px] text-[#A83834] flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex justify-end">
          <Button
            variant="primary"
            disabled={!supported || busy || !consent || !ack}
            leftIcon={busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mic className="h-4 w-4" />}
            onClick={() => void handleStart()}
          >
            {starting === 'mic' ? t('meetings.liveCheckingMic') : starting === 'server' ? t('meetings.liveStarting') : t('meetings.liveStart')}
          </Button>
        </div>
      </div>
    );
  }

  const capturing = phase === 'listening' || phase === 'reconnecting';
  const connection = !online
    ? { tone: 'error' as const, icon: <CloudOff className="h-3.5 w-3.5" />, label: t('meetings.liveConnOffline') }
    : sending
    ? { tone: 'neutral' as const, icon: <Loader2 className="h-3.5 w-3.5 animate-spin" />, label: t('meetings.liveConnSending') }
    : failures > 0 && queued > 0
    ? { tone: 'warning' as const, icon: <RefreshCw className="h-3.5 w-3.5" />, label: t('meetings.liveConnRetrying', { seconds: clock.retryIn }) }
    : { tone: 'success' as const, icon: <Wifi className="h-3.5 w-3.5" />, label: t('meetings.liveConnOnline') };
  const connectionClasses = {
    success: 'bg-[#EAF7F0] text-[#117A40] border-[#BCE6CE]',
    warning: 'bg-[#FDF5E8] text-[#9E6814] border-[#F4D9AC]',
    error: 'bg-[#FBEEED] text-[#A83834] border-[#F2C6C4]',
    neutral: 'bg-[#eef1ff]/75 text-[#303653] border-[#e6e9f7]',
  }[connection.tone];
  const languageKey = LANGUAGE_KEYS[(session.language as TranscriptLanguage) ?? 'en'] ?? LANGUAGE_KEYS.en;

  return (
    <div className="rounded-xl bg-white border border-[#d5daf0] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {phase === 'listening' ? (
            <span className="inline-flex items-center gap-2 rounded-lg bg-[#FBEEED] border border-[#F2C6C4] px-2.5 py-1 text-[12.5px] font-semibold text-[#A83834]">
              <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#D0453F] opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#D0453F]" />
              </span>
              {t('meetings.liveRecording')}
            </span>
          ) : phase === 'reconnecting' ? (
            <span className="inline-flex items-center gap-2 rounded-lg bg-[#FDF5E8] border border-[#F4D9AC] px-2.5 py-1 text-[12.5px] font-semibold text-[#9E6814]">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {t('meetings.liveReconnecting')}
            </span>
          ) : phase === 'paused' ? (
            <span className="inline-flex items-center gap-2 rounded-lg bg-[#FDF5E8] border border-[#F4D9AC] px-2.5 py-1 text-[12.5px] font-semibold text-[#9E6814]">
              <Pause className="h-3.5 w-3.5" />
              {t('meetings.livePaused')}
            </span>
          ) : (
            <span className="inline-flex items-center gap-2 rounded-lg bg-[#eef1ff]/75 border border-[#e6e9f7] px-2.5 py-1 text-[12.5px] font-semibold text-[#303653]">
              <MicOff className="h-3.5 w-3.5" />
              {t('meetings.liveNotCapturing')}
            </span>
          )}
          <span className="text-[13px] font-semibold text-[#171b3c] tabular-nums" aria-live="off">
            {t('meetings.liveElapsed', { time: formatDuration(clock.elapsed) })}
          </span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 text-[12px] font-medium ${connectionClasses}`}
            role="status"
          >
            {connection.icon}
            {connection.label}
          </span>
          <Badge tone="neutral">{t('meetings.liveLanguageLabel', { language: t(languageKey) })}</Badge>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {capturing ? (
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<Pause className="h-3.5 w-3.5" />}
              onClick={() => void handlePause()}
              disabled={stopping}
            >
              {t('meetings.livePause')}
            </Button>
          ) : (
            supported && (
              <Button
                size="sm"
                variant="secondary"
                leftIcon={<Play className="h-3.5 w-3.5" />}
                onClick={startRecognition}
                disabled={stopping || pausing}
              >
                {t('meetings.liveResume')}
              </Button>
            )
          )}
          <Button
            size="sm"
            variant="primary"
            disabled={stopping}
            leftIcon={stopping ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Square className="h-3.5 w-3.5" />}
            onClick={() => void handleStop()}
          >
            {stopping ? t('meetings.liveStopping') : t('meetings.liveStop')}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[#66708f]">
        <span>{t('meetings.liveCaptured', { count: session.segments.length })}</span>
        {queued > 0 && <span className="text-[#9E6814] font-medium">{t('meetings.liveQueued', { count: queued })}</span>}
      </div>

      {phase === 'idle' && !stopping && !error && (
        <p className="text-[12.5px] text-[#303653]">{supported ? t('meetings.liveOpenSession') : t('meetings.liveUnsupported')}</p>
      )}

      {interim && (
        <p className="text-[13px] text-[#66708f] italic" aria-live="polite">
          {t('meetings.liveHearing', { text: interim })}
        </p>
      )}

      {error && (
        <div className="rounded-lg bg-[#FBEEED] border border-[#F2C6C4] px-3 py-2 text-[12.5px] text-[#A83834] flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {dropped && (
        <p className="text-[12px] text-[#A83834] flex items-start gap-1.5">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
          {t('meetings.liveDropped', { count: dropped.count, reason: dropped.reason })}
        </p>
      )}
      {stopBlocked && queued > 0 && (
        <div className="rounded-lg bg-[#FDF5E8] border border-[#F4D9AC] px-3 py-2 text-[12.5px] text-[#9E6814] flex flex-wrap items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span className="flex-1 min-w-[200px]">{t('meetings.liveStopBlocked', { count: queued })}</span>
          <Button size="sm" variant="ghost" disabled={stopping} onClick={() => void handleStop(true)}>
            {t('meetings.liveFinishAnyway')}
          </Button>
        </div>
      )}
      {failures > 0 && queued > 0 && online && !stopBlocked && (
        <p className="text-[12px] text-[#9E6814] flex items-center gap-1.5">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          {t('meetings.liveSendError')}
        </p>
      )}

      <details className="text-[12px] text-[#66708f]">
        <summary className="cursor-pointer select-none">{t('meetings.liveHowItWorks')}</summary>
        <div className="mt-2 space-y-1.5">
          {honestNotes}
          <p className="flex items-start gap-2 text-[12.5px] text-[#303653]">
            <Info className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{t('meetings.liveRulesNote')}</span>
          </p>
        </div>
      </details>
    </div>
  );
}
