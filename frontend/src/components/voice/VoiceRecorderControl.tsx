import React, { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileAudio,
  Info,
  Languages,
  Loader2,
  Mic,
  Pause,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { Button } from '../ui/Button';
import { useI18n, type TranslationKey } from '../../i18n';
import { ApiError, fetchVoiceCapabilitiesApi } from '../../services/api';
import type { SupportedLanguage, TranscriptConfidence, VoiceCapabilities } from '../../types/brief';
import {
  AUDIO_FILE_ACCEPT,
  DEFAULT_AUDIO_EXTENSIONS,
  DEFAULT_AUDIO_MIME_TYPES,
  DEFAULT_MAX_AUDIO_BYTES,
  DEFAULT_MAX_RECORDING_SECONDS,
  DEFAULT_MAX_UPLOAD_SECONDS,
  blobToBase64,
  cancelSpeech,
  claimVoiceSession,
  fileExtension,
  formatClock,
  getSpeakingOwner,
  getSpeechRecognitionCtor,
  guessAudioMimeType,
  isAcceptedAudioFile,
  isMediaRecordingSupported,
  isSpeechSynthesisSupported,
  joinTranscript,
  pickVoice,
  readAudioDuration,
  releaseVoiceSession,
  speakText,
  subscribeSpeech,
  type SpeechRecognitionLike,
} from './speech';

export interface VoiceTranscriptionResult {
  originalTranscript: string;
  englishTranslation: string;
  detectedLanguage: string;
  transcriptConfidence: TranscriptConfidence;
  confidenceReason?: string | null;
  extractedSummary?: string | null;
  matchedOptions?: string[];
  userEditedTranscript: boolean;
}

interface VoiceRecorderControlProps {
  /**
   * Interface / default language preference. Clients can additionally pick a spoken audio hint
   * (`auto` / `en` / `hi` / `mr`) for transcription.
   */
  preferredLanguage: SupportedLanguage;
  spokenLanguage?: SupportedLanguage | 'auto';
  onSpokenLanguageChange?: (lang: SupportedLanguage | 'auto') => void;
  originalTranscript: string;
  englishTranslation: string;
  detectedLanguage?: string | null;
  transcriptConfidence?: TranscriptConfidence | null;
  confidenceReason?: string | null;
  extractedSummary?: string | null;
  placeholder?: string;
  compact?: boolean;
  /** Text read aloud by the speaker button (e.g. the question prompt). The button is hidden without it. */
  readAloudText?: string;
  onTranscribeAudio: (payload: {
    audioBase64: string;
    mimeType: string;
    durationSeconds: number;
    spokenLanguage?: SupportedLanguage | 'auto';
  }) => Promise<VoiceTranscriptionResult>;
  /**
   * Optional multipart upload for chosen audio files (progress + cancel). When omitted, uploaded files
   * are read as base64 and sent through `onTranscribeAudio`.
   */
  onUploadAudioFile?: (
    file: File,
    meta: { durationSeconds?: number; spokenLanguage?: SupportedLanguage | 'auto' },
    opts: { onProgress: (fraction: number) => void; signal: AbortSignal }
  ) => Promise<VoiceTranscriptionResult>;
  /**
   * When provided, `VoiceRecorderControl` asks before overwriting non-empty manually typed answers,
   * calling `onApplyVoiceResult(res, 'replace' | 'append')` once confirmed (or immediately when empty).
   */
  onApplyVoiceResult?: (res: VoiceTranscriptionResult, mode: 'replace' | 'append') => void;
  onAnalyzeText: (
    transcriptOverride: string,
    englishTranslationOverride?: string
  ) => Promise<VoiceTranscriptionResult>;
  onChangeTranscript: (fields: {
    originalTranscript: string;
    englishTranslation: string;
    userEditedTranscript: boolean;
  }) => void;
}

type NoticeTone = 'error' | 'info' | 'success';
type NoticeValues = Record<string, string | number>;
type Notice =
  | { tone: NoticeTone; key: TranslationKey; values?: NoticeValues }
  | { tone: NoticeTone; text: string };

type CapsState = { status: 'loading' } | { status: 'ready'; caps: VoiceCapabilities } | { status: 'error' };
type BusyState = 'idle' | 'transcribing' | 'uploading' | 'analysing';

interface SelectedAudio {
  id: number;
  file: File;
  previewUrl: string;
  source: 'recorded' | 'uploaded';
  formatLabel: string;
  durationSeconds?: number;
  durationLoading: boolean;
  transcribed: boolean;
}

function audioFormatTag(file: File): string {
  const ext = fileExtension(file.name).replace('.', '').toUpperCase();
  if (ext) return ext;
  const sub = (file.type || '').split('/').pop()?.split(';')[0]?.trim().toUpperCase();
  return sub || 'AUDIO';
}

const LANGUAGE_TAG_KEYS: Record<string, TranslationKey> = {
  en: 'voice.langEn',
  hi: 'voice.langHi',
  mr: 'voice.langMr',
  'hi-en': 'voice.langHiEn',
  'mr-en': 'voice.langMrEn',
  unknown: 'voice.langUnknown',
};

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7769d8]/60 focus-visible:ring-offset-1 focus-visible:ring-offset-white';

const NOTICE_STYLES: Record<NoticeTone, string> = {
  error: 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]',
  info: 'border-[#d5daf0] bg-[#eef1ff]/75 text-[#303653]',
  success: 'border-[#D1FAE5] bg-[#ECFDF5] text-[#065F46]',
};

function dictationErrorNotice(code: string): Notice | null {
  switch (code) {
    case 'aborted':
      return null;
    case 'not-allowed':
      return { tone: 'error', key: 'voice.errorPermission' };
    case 'service-not-allowed':
      return { tone: 'error', key: 'voice.errorServiceNotAllowed' };
    case 'no-speech':
      return { tone: 'error', key: 'voice.errorNoSpeech' };
    case 'network':
      return { tone: 'error', key: 'voice.errorNetwork' };
    case 'audio-capture':
      return { tone: 'error', key: 'voice.errorAudioCapture' };
    case 'language-not-supported':
      return { tone: 'error', key: 'voice.errorLanguageNotSupported' };
    default:
      return { tone: 'error', key: 'voice.errorDictationGeneric' };
  }
}

function microphoneErrorNotice(err: unknown): Notice {
  const name = err instanceof DOMException || err instanceof Error ? err.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return { tone: 'error', key: 'voice.errorPermission' };
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return { tone: 'error', key: 'voice.errorAudioCapture' };
  if (name === 'NotReadableError' || name === 'AbortError') return { tone: 'error', key: 'voice.errorMicInUse' };
  return { tone: 'error', key: 'voice.recordingUnsupported' };
}

export const VoiceRecorderControl: React.FC<VoiceRecorderControlProps> = ({
  preferredLanguage,
  spokenLanguage: spokenLanguageProp,
  onSpokenLanguageChange,
  originalTranscript,
  englishTranslation,
  detectedLanguage,
  transcriptConfidence,
  confidenceReason,
  extractedSummary,
  placeholder,
  compact = false,
  readAloudText,
  onTranscribeAudio,
  onUploadAudioFile,
  onApplyVoiceResult,
  onAnalyzeText,
  onChangeTranscript,
}) => {
  const { t, language, locale, formatNumber } = useI18n();
  const instanceId = useId();
  const dictationSessionId = `${instanceId}:dictation`;
  const recordingSessionId = `${instanceId}:recording`;
  const ttsOwnerId = `${instanceId}:tts`;
  const statusId = `${instanceId}-server-status`;

  // Browser capabilities (stable for the page lifetime).
  const [dictationSupported] = useState(() => getSpeechRecognitionCtor() !== null);
  const [recordingSupported] = useState(() => isMediaRecordingSupported());
  const [ttsSupported] = useState(() => isSpeechSynthesisSupported());

  const [capsState, setCapsState] = useState<CapsState>({ status: 'loading' });
  const [dictating, setDictating] = useState(false);
  const [interim, setInterim] = useState('');
  const [recording, setRecording] = useState(false);
  const [paused, setPaused] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [busy, setBusy] = useState<BusyState>('idle');
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [userEdited, setUserEdited] = useState(false);
  const [selected, setSelected] = useState<SelectedAudio | null>(null);
  const [dragging, setDragging] = useState(false);
  const [localSpokenLang, setLocalSpokenLang] = useState<SupportedLanguage | 'auto'>(
    spokenLanguageProp ?? preferredLanguage ?? 'auto'
  );
  const spokenLang = spokenLanguageProp ?? localSpokenLang;
  const [pendingConflict, setPendingConflict] = useState<VoiceTranscriptionResult | null>(null);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voicesChecked, setVoicesChecked] = useState(false);

  const speakingOwner = useSyncExternalStore(subscribeSpeech, getSpeakingOwner, () => null);
  const speaking = speakingOwner === ttsOwnerId;

  const showTranslationBox =
    Boolean(englishTranslation.trim() && englishTranslation.trim() !== originalTranscript.trim()) ||
    Boolean(detectedLanguage && detectedLanguage !== 'en' && originalTranscript.trim());

  // Latest props for async callbacks (speech events fire outside React's render cycle).
  const latestRef = useRef({ originalTranscript, englishTranslation, showTranslationBox, onChangeTranscript });
  useEffect(() => {
    latestRef.current = { originalTranscript, englishTranslation, showTranslationBox, onChangeTranscript };
  });

  const mountedRef = useRef(true);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const dictationBaseRef = useRef('');
  const dictationFinalRef = useRef('');
  const processedFinalRef = useRef<Set<number>>(new Set());
  const dictationErroredRef = useRef(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const startMsRef = useRef(0);
  const accumulatedMsRef = useRef(0);
  const discardRecordingRef = useRef<Notice | null>(null);
  const limitReachedRef = useRef(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const selectedRef = useRef<SelectedAudio | null>(null);
  const fileSeqRef = useRef(0);
  const uploadAbortRef = useRef<AbortController | null>(null);

  const caps = capsState.status === 'ready' ? capsState.caps : null;
  const serverAvailable = Boolean(caps?.serverTranscriptionAvailable);
  const maxAudioBytes = caps?.maxAudioBytes || DEFAULT_MAX_AUDIO_BYTES;
  const maxRecordingSeconds = caps?.maxRecordingSeconds || DEFAULT_MAX_RECORDING_SECONDS;
  // The base64 fallback goes through the JSON endpoint, which is limited to the recording length.
  const maxFileSeconds = onUploadAudioFile
    ? caps?.maxUploadSeconds || DEFAULT_MAX_UPLOAD_SECONDS
    : maxRecordingSeconds;
  const maxAudioMb = Math.round(maxAudioBytes / (1024 * 1024));

  const languageNameFor = (code: string) => {
    const key = LANGUAGE_TAG_KEYS[code.toLowerCase()];
    return key ? t(key) : code;
  };
  const currentLanguageName = languageNameFor(language);

  const formatSize = (bytes: number) =>
    bytes < 1024 * 1024
      ? t('voice.sizeKb', { size: formatNumber(Math.max(1, Math.round(bytes / 1024))) })
      : t('voice.sizeMb', {
          size: formatNumber(Math.round((bytes / (1024 * 1024)) * 10) / 10, { maximumFractionDigits: 1 }),
        });

  const renderNotice = (n: Notice) =>
    'text' in n ? n.text : t(n.key, { language: currentLanguageName, ...n.values });

  // ---------------------------------------------------------------------------------------------
  // Server capabilities
  // ---------------------------------------------------------------------------------------------
  const checkCapabilities = () => {
    setCapsState({ status: 'loading' });
    fetchVoiceCapabilitiesApi()
      .then((c) => {
        if (mountedRef.current) setCapsState({ status: 'ready', caps: c });
      })
      .catch(() => {
        // Without a capability answer we never claim server transcription is available.
        if (mountedRef.current) setCapsState({ status: 'error' });
      });
  };

  useEffect(() => {
    let active = true;
    fetchVoiceCapabilitiesApi()
      .then((c) => {
        if (active) setCapsState({ status: 'ready', caps: c });
      })
      .catch(() => {
        if (active) setCapsState({ status: 'error' });
      });
    return () => {
      active = false;
    };
  }, []);

  // ---------------------------------------------------------------------------------------------
  // Teardown helpers
  // ---------------------------------------------------------------------------------------------
  const stopTracks = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  };

  const abortDictation = (detach: boolean) => {
    const rec = recognitionRef.current;
    if (!rec) return;
    if (detach) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      rec.onstart = null;
      recognitionRef.current = null;
    }
    try {
      rec.abort();
    } catch {
      // Already stopped.
    }
    releaseVoiceSession(dictationSessionId);
  };

  /** Stop the recorder without sending anything; `reason` is shown to the user (null = silent). */
  const discardRecording = (reason: Notice | null) => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      discardRecordingRef.current = reason ?? { tone: 'info', text: '' };
      try {
        recorder.stop();
      } catch {
        stopTracks();
      }
    } else {
      stopTracks();
    }
    releaseVoiceSession(recordingSessionId);
  };

  const teardownRef = useRef<(reason: 'hidden' | 'unmount') => void>(() => undefined);
  useEffect(() => {
    teardownRef.current = (reason) => {
      if (reason === 'unmount') {
        abortDictation(true);
        const recorder = mediaRecorderRef.current;
        if (recorder) {
          recorder.ondataavailable = null;
          recorder.onstop = null;
          if (recorder.state !== 'inactive') {
            try {
              recorder.stop();
            } catch {
              // Ignore: tracks are stopped below.
            }
          }
          mediaRecorderRef.current = null;
        }
        stopTracks();
        releaseVoiceSession(recordingSessionId);
        uploadAbortRef.current?.abort();
        cancelSpeech(ttsOwnerId);
        if (selectedRef.current) URL.revokeObjectURL(selectedRef.current.previewUrl);
        return;
      }
      abortDictation(false);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        discardRecording({ tone: 'info', key: 'voice.recordingDiscarded' });
      }
      cancelSpeech(ttsOwnerId);
    };
  });

  useEffect(() => {
    mountedRef.current = true;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') teardownRef.current('hidden');
    };
    const onPageHide = () => teardownRef.current('hidden');
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      mountedRef.current = false;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      teardownRef.current('unmount');
    };
  }, []);

  // ---------------------------------------------------------------------------------------------
  // Transcript updates
  // ---------------------------------------------------------------------------------------------
  const emitTranscript = (nextOriginal: string) => {
    const latest = latestRef.current;
    const nextEnglish =
      latest.englishTranslation === latest.originalTranscript || !latest.showTranslationBox
        ? nextOriginal
        : latest.englishTranslation;
    latestRef.current = { ...latest, originalTranscript: nextOriginal, englishTranslation: nextEnglish };
    setUserEdited(true);
    latest.onChangeTranscript({
      originalTranscript: nextOriginal,
      englishTranslation: nextEnglish,
      userEditedTranscript: true,
    });
  };

  // ---------------------------------------------------------------------------------------------
  // Live dictation (Web Speech API)
  // ---------------------------------------------------------------------------------------------
  const startDictation = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor || recognitionRef.current) return;
    setNotice(null);
    claimVoiceSession(dictationSessionId, () => abortDictation(false));

    const rec = new Ctor();
    rec.lang = locale;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    dictationBaseRef.current = latestRef.current.originalTranscript;
    dictationFinalRef.current = '';
    processedFinalRef.current = new Set();
    dictationErroredRef.current = false;

    rec.onresult = (ev) => {
      let interimText = '';
      let finalAdded = '';
      for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
        const result = ev.results[i];
        const text = result?.[0]?.transcript ?? '';
        if (result?.isFinal) {
          if (!processedFinalRef.current.has(i)) {
            processedFinalRef.current.add(i);
            finalAdded = joinTranscript(finalAdded, text);
          }
        } else {
          interimText = joinTranscript(interimText, text);
        }
      }
      if (finalAdded) {
        dictationFinalRef.current = joinTranscript(dictationFinalRef.current, finalAdded);
        emitTranscript(joinTranscript(dictationBaseRef.current, dictationFinalRef.current));
      }
      setInterim(interimText);
    };
    rec.onerror = (ev) => {
      const next = dictationErrorNotice(ev.error);
      if (next) {
        dictationErroredRef.current = true;
        setNotice(next);
      }
    };
    rec.onend = () => {
      if (recognitionRef.current !== rec) return;
      recognitionRef.current = null;
      releaseVoiceSession(dictationSessionId);
      setDictating(false);
      setInterim('');
      if (!dictationErroredRef.current && dictationFinalRef.current) {
        setNotice({ tone: 'info', key: 'voice.dictationStopped' });
      }
    };

    recognitionRef.current = rec;
    try {
      rec.start();
      setDictating(true);
    } catch {
      recognitionRef.current = null;
      releaseVoiceSession(dictationSessionId);
      setDictating(false);
      setNotice({ tone: 'error', key: 'voice.errorDictationGeneric' });
    }
  };

  const stopDictation = () => {
    const rec = recognitionRef.current;
    if (!rec) {
      setDictating(false);
      return;
    }
    try {
      rec.stop(); // Graceful: pending speech is finalised, then `end` fires.
    } catch {
      abortDictation(false);
    }
  };

  const applyOrPromptVoiceResult = (res: VoiceTranscriptionResult) => {
    setUserEdited(false);
    if (onApplyVoiceResult) {
      if (latestRef.current.originalTranscript.trim().length > 0) {
        setPendingConflict(res);
        setNotice({ tone: 'info', key: 'voice.conflictTitle' });
        return;
      }
      onApplyVoiceResult(res, 'replace');
    }
    setPendingConflict(null);
    setNotice(
      limitReachedRef.current
        ? { tone: 'info', key: 'voice.recordingLimitReached', values: { max: formatClock(maxRecordingSeconds) } }
        : { tone: 'success', key: 'voice.stateReady' }
    );
  };

  // ---------------------------------------------------------------------------------------------
  // Recording for server transcription (MediaRecorder)
  // ---------------------------------------------------------------------------------------------
  const saveRecordedBlobForReview = (blob: Blob, durationSeconds: number) => {
    if (blob.size === 0) {
      setNotice({ tone: 'error', key: 'voice.recordingEmpty' });
      return;
    }
    if (blob.size > maxAudioBytes) {
      setNotice({ tone: 'error', key: 'voice.fileTooLarge', values: { size: formatSize(blob.size), max: maxAudioMb } });
      return;
    }
    const cleanMime = (blob.type || 'audio/webm').split(';')[0].trim();
    const ext = cleanMime.includes('mp4') ? 'm4a' : cleanMime.includes('ogg') ? 'ogg' : cleanMime.includes('wav') ? 'wav' : 'webm';
    const recordedFile = new File([blob], `voice-recording.${ext}`, { type: cleanMime });
    fileSeqRef.current += 1;
    const id = fileSeqRef.current;
    replaceSelected({
      id,
      file: recordedFile,
      previewUrl: URL.createObjectURL(recordedFile),
      source: 'recorded',
      formatLabel: ext.toUpperCase(),
      durationSeconds,
      durationLoading: false,
      transcribed: false,
    });
    setNotice(
      limitReachedRef.current
        ? { tone: 'info', key: 'voice.recordingLimitReached', values: { max: formatClock(maxRecordingSeconds) } }
        : { tone: 'info', key: 'voice.stateSelected' }
    );
  };

  const startRecording = async () => {
    if (recording) return;
    setNotice(null);
    setPendingConflict(null);
    if (!recordingSupported) {
      setNotice({ tone: 'error', key: 'voice.recordingUnsupported' });
      return;
    }
    claimVoiceSession(recordingSessionId, () =>
      discardRecording({ tone: 'info', key: 'voice.recordingInterrupted' })
    );
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      chunksRef.current = [];
      discardRecordingRef.current = null;
      limitReachedRef.current = false;
      accumulatedMsRef.current = 0;
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const recorder = preferredMime ? new MediaRecorder(stream, { mimeType: preferredMime }) : new MediaRecorder(stream);

      recorder.ondataavailable = (evt) => {
        if (evt.data && evt.data.size > 0) chunksRef.current.push(evt.data);
      };
      recorder.onstop = () => {
        const runningMs = recorder.state === 'recording' || startMsRef.current > 0 ? Date.now() - startMsRef.current : 0;
        const totalMs = accumulatedMsRef.current + (paused ? 0 : Math.max(0, runningMs));
        const elapsed = Math.max(1, Math.round(totalMs / 1000));
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        chunksRef.current = [];
        stopTracks();
        mediaRecorderRef.current = null;
        releaseVoiceSession(recordingSessionId);
        setRecording(false);
        setPaused(false);
        const discarded = discardRecordingRef.current;
        discardRecordingRef.current = null;
        if (discarded) {
          if ('key' in discarded) setNotice(discarded);
          return;
        }
        saveRecordedBlobForReview(blob, Math.min(elapsed, maxRecordingSeconds));
      };
      recorder.onerror = () => {
        discardRecording({ tone: 'error', key: 'voice.transcriptionFailed' });
      };

      mediaRecorderRef.current = recorder;
      startMsRef.current = Date.now();
      setElapsedSec(0);
      setPaused(false);
      setRecording(true);
      recorder.start(250);

      timerRef.current = window.setInterval(() => {
        const rec = mediaRecorderRef.current;
        if (!rec || rec.state === 'paused') return;
        const totalMs = accumulatedMsRef.current + (Date.now() - startMsRef.current);
        const secs = Math.floor(totalMs / 1000);
        setElapsedSec(secs);
        if (secs >= maxRecordingSeconds && rec.state === 'recording') {
          limitReachedRef.current = true;
          rec.stop();
        }
      }, 250);
    } catch (err) {
      stopTracks();
      releaseVoiceSession(recordingSessionId);
      setRecording(false);
      setPaused(false);
      setNotice(microphoneErrorNotice(err));
    }
  };

  const pauseRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state === 'recording' && typeof recorder.pause === 'function') {
      accumulatedMsRef.current += Math.max(0, Date.now() - startMsRef.current);
      recorder.pause();
      setPaused(true);
    }
  };

  const resumeRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state === 'paused' && typeof recorder.resume === 'function') {
      startMsRef.current = Date.now();
      recorder.resume();
      setPaused(false);
    }
  };

  const stopRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (recorder && (recorder.state === 'recording' || recorder.state === 'paused')) {
      if (recorder.state === 'recording') {
        accumulatedMsRef.current += Math.max(0, Date.now() - startMsRef.current);
        startMsRef.current = 0;
      }
      recorder.stop();
    } else {
      stopTracks();
      releaseVoiceSession(recordingSessionId);
      setRecording(false);
      setPaused(false);
    }
  };

  // ---------------------------------------------------------------------------------------------
  // Audio file upload
  // ---------------------------------------------------------------------------------------------
  const replaceSelected = (next: SelectedAudio | null) => {
    if (selectedRef.current && selectedRef.current.previewUrl !== next?.previewUrl) {
      URL.revokeObjectURL(selectedRef.current.previewUrl);
    }
    selectedRef.current = next;
    setSelected(next);
  };

  const selectAudioFile = (file: File) => {
    const extensions = caps?.acceptedExtensions?.length ? caps.acceptedExtensions : DEFAULT_AUDIO_EXTENSIONS;
    const mimeTypes = caps?.acceptedMimeTypes?.length ? caps.acceptedMimeTypes : DEFAULT_AUDIO_MIME_TYPES;
    if (!isAcceptedAudioFile(file, extensions, mimeTypes)) {
      setNotice({ tone: 'error', key: 'voice.fileTypeInvalid', values: { name: file.name } });
      return;
    }
    if (file.size === 0) {
      setNotice({ tone: 'error', key: 'voice.fileEmpty' });
      return;
    }
    if (file.size > maxAudioBytes) {
      setNotice({ tone: 'error', key: 'voice.fileTooLarge', values: { size: formatSize(file.size), max: maxAudioMb } });
      return;
    }
    setPendingConflict(null);
    fileSeqRef.current += 1;
    const id = fileSeqRef.current;
    replaceSelected({
      id,
      file,
      previewUrl: URL.createObjectURL(file),
      source: 'uploaded',
      formatLabel: audioFormatTag(file),
      durationLoading: true,
      transcribed: false,
    });
    setNotice({ tone: 'info', key: 'voice.stateSelected' });
    void readAudioDuration(file).then((durationSeconds) => {
      if (!mountedRef.current || selectedRef.current?.id !== id) return;
      const next = { ...selectedRef.current, durationSeconds, durationLoading: false };
      selectedRef.current = next;
      setSelected(next);
      if (durationSeconds && durationSeconds > maxFileSeconds + 0.5) {
        setNotice({
          tone: 'error',
          key: 'voice.fileTooLong',
          values: { duration: formatClock(durationSeconds), max: formatClock(maxFileSeconds) },
        });
      }
    });
  };

  const handleFileChosen = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) selectAudioFile(file);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!isBusy && !recording) setDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (isBusy || recording) return;
    const file = e.dataTransfer.files?.[0];
    if (file) selectAudioFile(file);
  };

  const removeSelected = () => {
    uploadAbortRef.current?.abort();
    replaceSelected(null);
    setPendingConflict(null);
    setNotice(null);
  };

  const transcribeSelected = async () => {
    const current = selectedRef.current;
    if (!current || !serverAvailable || busy !== 'idle') return;
    if (current.durationSeconds && current.durationSeconds > maxFileSeconds + 0.5) return;
    setNotice(null);
    setPendingConflict(null);
    const controller = new AbortController();
    uploadAbortRef.current = controller;
    try {
      let res: VoiceTranscriptionResult;
      if (current.source === 'uploaded' && onUploadAudioFile) {
        setBusy('uploading');
        setUploadProgress(0);
        res = await onUploadAudioFile(
          current.file,
          { durationSeconds: current.durationSeconds, spokenLanguage: spokenLang },
          {
            onProgress: (fraction) => {
              if (mountedRef.current) setUploadProgress(Math.min(1, Math.max(0, fraction)));
            },
            signal: controller.signal,
          }
        );
      } else {
        setBusy('transcribing');
        let audioBase64: string;
        try {
          audioBase64 = await blobToBase64(current.file);
        } catch {
          if (mountedRef.current) setNotice({ tone: 'error', key: 'voice.fileReadFailed' });
          return;
        }
        res = await onTranscribeAudio({
          audioBase64,
          mimeType: guessAudioMimeType(current.file),
          durationSeconds: Math.round(current.durationSeconds ?? 0),
          spokenLanguage: spokenLang,
        });
      }
      if (!mountedRef.current) return;
      if (selectedRef.current?.id === current.id) {
        const next = { ...selectedRef.current, transcribed: true };
        selectedRef.current = next;
        setSelected(next);
      }
      applyOrPromptVoiceResult(res);
    } catch (err) {
      if (!mountedRef.current) return;
      const aborted = controller.signal.aborted || (err instanceof ApiError && err.code === 'aborted');
      if (aborted) {
        if (selectedRef.current) setNotice({ tone: 'info', key: 'voice.uploadCancelled' });
      } else {
        setNotice(
          err instanceof Error && err.message
            ? { tone: 'error', text: err.message }
            : { tone: 'error', key: 'voice.transcriptionFailed' }
        );
      }
    } finally {
      if (uploadAbortRef.current === controller) uploadAbortRef.current = null;
      if (mountedRef.current) {
        setBusy('idle');
        setUploadProgress(null);
      }
    }
  };

  // ---------------------------------------------------------------------------------------------
  // Read aloud (speech synthesis)
  // ---------------------------------------------------------------------------------------------
  const wantsReadAloud = ttsSupported && Boolean(readAloudText?.trim());

  useEffect(() => {
    if (!wantsReadAloud) return;
    const synth = window.speechSynthesis;
    const update = () => {
      const list = synth.getVoices();
      setVoices(list);
      if (list.length) setVoicesChecked(true);
    };
    update();
    synth.addEventListener('voiceschanged', update);
    // Some browsers never fire `voiceschanged` when no voices exist.
    const timer = window.setTimeout(() => setVoicesChecked(true), 2000);
    return () => {
      synth.removeEventListener('voiceschanged', update);
      window.clearTimeout(timer);
    };
  }, [wantsReadAloud]);

  // A new question (or unmount) stops speech that belongs to this control.
  useEffect(() => () => cancelSpeech(ttsOwnerId), [readAloudText, ttsOwnerId]);

  const matchedVoice = useMemo(() => pickVoice(voices, locale), [voices, locale]);
  const showNoVoiceNote = wantsReadAloud && voicesChecked && !matchedVoice;

  const toggleReadAloud = () => {
    if (speaking) {
      cancelSpeech(ttsOwnerId);
      return;
    }
    const text = readAloudText?.trim();
    if (!text) return;
    speakText(ttsOwnerId, text, locale, matchedVoice, () => {
      if (mountedRef.current) setNotice({ tone: 'error', key: 'voice.speechFailed' });
    });
  };

  // ---------------------------------------------------------------------------------------------
  // Analyse edited text
  // ---------------------------------------------------------------------------------------------
  const handleAnalyzeEdited = async () => {
    if (!originalTranscript.trim() || busy !== 'idle' || recognitionRef.current) return;
    setBusy('analysing');
    setNotice(null);
    try {
      await onAnalyzeText(
        originalTranscript.trim(),
        englishTranslation.trim() && englishTranslation.trim() !== originalTranscript.trim()
          ? englishTranslation.trim()
          : undefined
      );
    } catch (err) {
      if (mountedRef.current) {
        setNotice(
          err instanceof Error && err.message
            ? { tone: 'error', text: err.message }
            : { tone: 'error', key: 'voice.analyseFailed' }
        );
      }
    } finally {
      if (mountedRef.current) setBusy('idle');
    }
  };

  // ---------------------------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------------------------
  const isBusy = busy !== 'idle';
  const micActive = dictating || recording;
  const fileTooLong = Boolean(selected?.durationSeconds && selected.durationSeconds > maxFileSeconds + 0.5);
  const progressPercent = uploadProgress === null ? null : Math.round(uploadProgress * 100);

  const liveStatus = dictating
    ? t('voice.listeningStatus', { language: currentLanguageName })
    : recording
      ? paused
        ? t('voice.recordingPaused', { elapsed: formatClock(elapsedSec), max: formatClock(maxRecordingSeconds) })
        : t('voice.recordingStarted')
      : busy === 'uploading'
        ? progressPercent !== null && progressPercent >= 100
          ? t('voice.processingAudio')
          : t('voice.stateUploading', { percent: Math.floor((progressPercent ?? 0) / 25) * 25 })
        : busy === 'transcribing'
          ? t('voice.stateTranscribing')
          : busy === 'analysing'
            ? t('voice.analysing')
            : '';

  const serverNote =
    capsState.status === 'loading' ? t('voice.serverChecking') : serverAvailable ? null : t('voice.audioUnavailableFriendly');

  const canRetryUnclear = serverAvailable && recordingSupported ? 'record' : dictationSupported ? 'dictate' : null;

  return (
    <div
      role="group"
      aria-label={t('voice.controlsLabel')}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`rounded-xl border p-3.5 space-y-3 transition-colors ${
        dragging ? 'border-[#7769d8] bg-[#eef1ff]/75' : 'border-[#e6e9f7] bg-white'
      }`}
    >
      {/* Control bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {dictationSupported &&
            (dictating ? (
              <Button
                type="button"
                variant="danger"
                size="sm"
                className={FOCUS_RING}
                aria-pressed={true}
                aria-label={t('voice.dictateAria', { language: currentLanguageName })}
                leftIcon={<Square className="h-3.5 w-3.5 text-white" />}
                onClick={stopDictation}
              >
                {t('voice.stopDictation')}
              </Button>
            ) : (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className={FOCUS_RING}
                aria-pressed={false}
                aria-label={t('voice.dictateAria', { language: currentLanguageName })}
                disabled={isBusy || recording}
                leftIcon={<Mic className="h-3.5 w-3.5 text-[#171b3c]" />}
                onClick={startDictation}
              >
                {originalTranscript.trim() ? t('voice.dictateAgain') : t('voice.dictate')}
              </Button>
            ))}

          {recordingSupported &&
            (recording ? (
              <>
                {paused ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className={FOCUS_RING}
                    leftIcon={<Play className="h-3.5 w-3.5 text-[#171b3c]" />}
                    onClick={resumeRecording}
                  >
                    {t('voice.resumeRecording')}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className={FOCUS_RING}
                    leftIcon={<Pause className="h-3.5 w-3.5 text-[#171b3c]" />}
                    onClick={pauseRecording}
                  >
                    {t('voice.pauseRecording')}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  className={FOCUS_RING}
                  aria-pressed={true}
                  aria-label={t('voice.recordAudioAria', { max: formatClock(maxRecordingSeconds) })}
                  leftIcon={<Square className="h-3.5 w-3.5 text-white" />}
                  onClick={stopRecording}
                >
                  {t('voice.stopRecording')} ({formatClock(elapsedSec)} / {formatClock(maxRecordingSeconds)})
                </Button>
              </>
            ) : (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className={FOCUS_RING}
                aria-pressed={false}
                aria-label={t('voice.recordAudioAria', { max: formatClock(maxRecordingSeconds) })}
                aria-describedby={serverNote ? statusId : undefined}
                disabled={isBusy || dictating}
                leftIcon={<Radio className="h-3.5 w-3.5 text-[#171b3c]" />}
                onClick={() => void startRecording()}
              >
                {selected?.source === 'recorded' ? t('voice.recordAgain') : originalTranscript.trim() ? t('voice.reRecord') : t('voice.recordAudio')}
              </Button>
            ))}

          <input
            ref={fileInputRef}
            type="file"
            accept={AUDIO_FILE_ACCEPT}
            className="hidden"
            tabIndex={-1}
            aria-label={t('voice.uploadAudioAria')}
            onChange={handleFileChosen}
          />
          {!selected && (
       /*     <Button
              type="button"
              variant="secondary"
              size="sm"
              className={FOCUS_RING}
              aria-label={t('voice.uploadAudioAria')}
              disabled={isBusy || recording}
              leftIcon={<Upload className="h-3.5 w-3.5 text-[#171b3c]" />}
              onClick={() => fileInputRef.current?.click()}
            >
              {t('voice.uploadAudio')}
            </Button>
          )}*

          {wantsReadAloud && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className={FOCUS_RING}
              aria-pressed={speaking}
              aria-label={t('voice.readAloudAria')}
              disabled={micActive}
              leftIcon={
                speaking ? (
                  <VolumeX className="h-3.5 w-3.5 text-[#c4423e]" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5 text-[#171b3c]" />
                )
              }
              onClick={toggleReadAloud}
            >
              {speaking ? t('voice.stopReading') : t('voice.readAloud')}
            </Button>
          )}*/

          {dictating && (
            <span
              aria-hidden="true"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#FEF2F2] border border-[#FECACA] px-2.5 py-0.5 text-[11px] font-semibold text-[#B91C1C]"
            >
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full rounded-full bg-[#EF4444] opacity-75 motion-safe:animate-ping" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-[#EF4444]" />
              </span>
              {t('voice.listening')}
            </span>
          )}
          {recording && (
            <span
              aria-hidden="true"
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                paused
                  ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
                  : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
              }`}
            >
              <span className="relative flex h-2 w-2">
                {!paused && <span className="absolute inline-flex h-full w-full rounded-full bg-[#EF4444] opacity-75 motion-safe:animate-ping" />}
                <span className={`relative inline-flex h-2 w-2 rounded-full ${paused ? 'bg-[#D97706]' : 'bg-[#EF4444]'}`} />
              </span>
              {t(paused ? 'voice.recordingPaused' : 'voice.recordingStatus', {
                elapsed: formatClock(elapsedSec),
                max: formatClock(maxRecordingSeconds),
              })}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#475569]">
            <Languages className="h-3.5 w-3.5 text-[#7769d8]" aria-hidden="true" />
            <span>{t('voice.spokenLanguageLabel')}</span>
            <select
              value={spokenLang}
              disabled={isBusy || recording}
              onChange={(e) => {
                const next = e.target.value as SupportedLanguage | 'auto';
                if (spokenLanguageProp === undefined) setLocalSpokenLang(next);
                onSpokenLanguageChange?.(next);
              }}
              aria-label={t('voice.spokenLanguageLabel')}
              className="h-7 rounded-md border border-[#d5daf0] bg-white px-2 text-[11.5px] font-medium text-[#171b3c] focus:border-[#7769d8] focus:outline-none"
            >
              <option value="auto">{t('voice.spokenLangAuto')}</option>
              <option value="en">{t('voice.langEn')}</option>
              <option value="hi">{t('voice.langHi')}</option>
              <option value="mr">{t('voice.langMr')}</option>
            </select>
          </label>
          {detectedLanguage && (
            <span
              className="inline-flex items-center gap-1 rounded-full bg-[#eef1ff]/75 px-2.5 py-0.5 text-[11px] font-medium text-[#4338CA]"
              aria-label={t('voice.detectedLanguageAria', { language: languageNameFor(detectedLanguage) })}
            >
              <Languages className="h-3 w-3" aria-hidden="true" />
              {languageNameFor(detectedLanguage)}
            </span>
          )}
          {userEdited && (
            <span className="rounded-full bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-medium text-[#065F46]">
              {t('voice.editedBadge')}
            </span>
          )}
        </div>
      </div>

      {/* Capability notes */}
      <div className="space-y-1 text-[11px] leading-snug text-[#727b99]">
        {dictationSupported ? (
          <p className="flex items-start gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 mt-px text-[#171b3c]" aria-hidden="true" />
            <span>
              {t('voice.dictationPrivacy')}
              {language !== 'en' && <> {t('voice.dictationLanguageNote')}</>}
            </span>
          </p>
        ) : (
          <p className="flex items-start gap-1.5 text-[#303653]">
            <Info className="h-3.5 w-3.5 shrink-0 mt-px text-[#171b3c]" aria-hidden="true" />
            <span>{t('voice.dictationUnsupported')}</span>
          </p>
        )}
        {serverNote && (
          <div id={statusId} className="flex flex-wrap items-center gap-2 text-[#66708f]">
            <span className="flex items-start gap-1.5">
              {capsState.status === 'loading' ? (
                <Loader2 className="h-3.5 w-3.5 shrink-0 mt-px motion-safe:animate-spin" aria-hidden="true" />
              ) : (
                <Info className="h-3.5 w-3.5 shrink-0 mt-px text-[#171b3c]" aria-hidden="true" />
              )}
              <span>{serverNote}</span>
            </span>
            {capsState.status !== 'loading' && (
              <button
                type="button"
                onClick={checkCapabilities}
                className="text-[11px] font-semibold text-[#5148a9] hover:underline cursor-pointer"
              >
                {t('voice.retryCheckServer')}
              </button>
            )}
          </div>
        )}
        {showNoVoiceNote && (
          <p className="flex items-start gap-1.5">
            <VolumeX className="h-3.5 w-3.5 shrink-0 mt-px" aria-hidden="true" />
            <span>{t('voice.noVoiceForLanguage', { language: currentLanguageName })}</span>
          </p>
        )}
      </div>

      {/* Selected or recorded audio preview */}
      {selected && (
        <div
          role="region"
          aria-label={t('voice.selectedFileLabel')}
          className="rounded-lg border border-[#d5daf0] bg-white p-3 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#eef1ff]/75">
                {selected.source === 'recorded' ? (
                  <Mic className="h-4.5 w-4.5 text-[#5148a9]" aria-hidden="true" />
                ) : (
                  <FileAudio className="h-4.5 w-4.5 text-[#171b3c]" aria-hidden="true" />
                )}
              </span>
              <div className="min-w-0">
                <p className="truncate text-[13px] font-semibold text-[#171b3c]" title={selected.file.name}>
                  {selected.file.name}
                </p>
                <p className="text-[11.5px] text-[#66708f] tabular-nums flex flex-wrap items-center gap-1.5">
                  <span>{formatSize(selected.file.size)}</span>
                  <span>·</span>
                  <span>{t('voice.fileFormatLabel', { format: selected.formatLabel })}</span>
                  <span>·</span>
                  <span>
                    {selected.durationLoading
                      ? t('voice.readingDuration')
                      : selected.durationSeconds
                        ? formatClock(selected.durationSeconds)
                        : t('voice.durationUnknown')}
                  </span>
                  {selected.transcribed && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] px-2 py-px text-[10.5px] font-medium text-[#065F46]">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      {t('voice.transcribedBadge')}
                    </span>
                  )}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {busy === 'uploading' && onUploadAudioFile ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className={FOCUS_RING}
                  aria-label={t('voice.cancelUploadAria')}
                  leftIcon={<X className="h-3.5 w-3.5" />}
                  onClick={() => uploadAbortRef.current?.abort()}
                >
                  {t('voice.cancelUpload')}
                </Button>
              ) : (
                <>
                  <Button
                    type="button"
                    variant="lime"
                    size="sm"
                    className={FOCUS_RING}
                    aria-label={t('voice.transcribeAria', { name: selected.file.name })}
                    aria-describedby={serverNote ? statusId : undefined}
                    disabled={!serverAvailable || isBusy || selected.durationLoading || fileTooLong || micActive}
                    leftIcon={<Sparkles className="h-3.5 w-3.5" />}
                    onClick={() => void transcribeSelected()}
                  >
                    {selected.source === 'recorded'
                      ? selected.transcribed
                        ? t('voice.transcribeAgain')
                        : t('voice.transcribeRecording')
                      : selected.transcribed
                        ? t('voice.transcribeAgain')
                        : t('voice.transcribe')}
                  </Button>
                  {selected.source === 'recorded' ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className={FOCUS_RING}
                      disabled={isBusy}
                      leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                      onClick={() => void startRecording()}
                    >
                      {t('voice.recordAgain')}
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className={FOCUS_RING}
                      aria-label={t('voice.replaceFileAria', { name: selected.file.name })}
                      disabled={isBusy}
                      leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      {t('voice.replaceFile')}
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className={FOCUS_RING}
                    aria-label={
                      selected.source === 'recorded'
                        ? t('voice.deleteRecordingAria')
                        : t('voice.removeFileAria', { name: selected.file.name })
                    }
                    disabled={isBusy}
                    leftIcon={selected.source === 'recorded' ? <Trash2 className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}
                    onClick={removeSelected}
                  >
                    {selected.source === 'recorded' ? t('voice.deleteRecording') : t('voice.removeFile')}
                  </Button>
                </>
              )}
            </div>
          </div>

          <audio
            controls
            preload="metadata"
            src={selected.previewUrl}
            aria-label={
              selected.source === 'recorded'
                ? t('voice.recordingPreviewLabel')
                : t('voice.audioPreviewLabel', { name: selected.file.name })
            }
            className="h-9 w-full"
          />

          {busy === 'uploading' && progressPercent !== null && (
            <div className="space-y-1">
              <div
                role="progressbar"
                aria-label={t('voice.uploadProgressLabel')}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progressPercent}
                className="h-1.5 w-full overflow-hidden rounded-full bg-[#e4e7f5]"
              >
                <div
                  className="h-full rounded-full bg-[#20254b] motion-safe:transition-[width] motion-safe:duration-200"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              <p className="text-[11px] text-[#303653] tabular-nums">
                {progressPercent >= 100 ? t('voice.stateTranscribing') : t('voice.stateUploading', { percent: progressPercent })}
              </p>
            </div>
          )}
        </div>
      )}

      {!selected && (
        <div
          onClick={() => {
            if (!isBusy && !recording) fileInputRef.current?.click();
          }}
          className="cursor-pointer rounded-lg border border-dashed border-[#cfd6ee] bg-[#f8faff]/70 px-3 py-2 text-[11.5px] text-[#66708f] hover:border-[#7769d8] transition-colors flex flex-wrap items-center justify-between gap-2"
        >
          <span>{t('voice.dragDropHint')}</span>
          <span className="text-[#8a93b0]">{t('voice.uploadHint', { size: maxAudioMb, duration: formatClock(maxFileSeconds) })}</span>
        </div>
      )}

      {(busy === 'transcribing' || busy === 'analysing') && (
        <div className="flex items-center gap-2 rounded-lg bg-[#eef1ff]/75 px-3 py-2 text-xs text-[#4338CA]">
          <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin" aria-hidden="true" />
          <span>{busy === 'analysing' ? t('voice.analysing') : t('voice.stateTranscribing')}</span>
        </div>
      )}

      {pendingConflict && (
        <div
          role="alertdialog"
          aria-label={t('voice.conflictTitle')}
          className="rounded-lg border border-[#F59E0B] bg-[#FFFBEB] p-3 space-y-2 text-xs text-[#78350F]"
        >
          <p className="font-semibold">{t('voice.conflictTitle')}</p>
          <p>{t('voice.conflictBody')}</p>
          <p className="rounded bg-white/80 border border-[#FDE68A] px-2.5 py-1.5 text-[#171b3c] line-clamp-3">
            {pendingConflict.originalTranscript}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="primary"
              onClick={() => {
                onApplyVoiceResult?.(pendingConflict, 'replace');
                setPendingConflict(null);
                setNotice({ tone: 'success', key: 'voice.stateReady' });
              }}
            >
              {t('voice.conflictReplace')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                onApplyVoiceResult?.(pendingConflict, 'append');
                setPendingConflict(null);
                setNotice({ tone: 'success', key: 'voice.stateReady' });
              }}
            >
              {t('voice.conflictAppend')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setPendingConflict(null);
                setNotice(null);
              }}
            >
              {t('voice.conflictCancel')}
            </Button>
          </div>
        </div>
      )}

      {notice && (
        <div
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className={`flex items-start justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${NOTICE_STYLES[notice.tone]}`}
        >
          <div className="flex items-start gap-2">
            {notice.tone === 'error' ? (
              <AlertTriangle className="h-4 w-4 shrink-0 mt-px text-[#D97706]" aria-hidden="true" />
            ) : notice.tone === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-px text-[#10B981]" aria-hidden="true" />
            ) : (
              <Info className="h-4 w-4 shrink-0 mt-px text-[#171b3c]" aria-hidden="true" />
            )}
            <span>{renderNotice(notice)}</span>
          </div>
        </div>
      )}

      {transcriptConfidence === 'unclear' && (
        <div className="flex items-start justify-between gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
          <div className="flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-[#DC2626]" aria-hidden="true" />
            <div>
              <p className="font-semibold">{t('voice.unclearTitle')}</p>
              <p>{confidenceReason || t('voice.unclearWarning')}</p>
            </div>
          </div>
          {canRetryUnclear && !micActive && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className={FOCUS_RING}
              disabled={isBusy}
              leftIcon={<RotateCcw className="h-3 w-3" />}
              onClick={() => (canRetryUnclear === 'record' ? void startRecording() : startDictation())}
            >
              {t('voice.retry')}
            </Button>
          )}
        </div>
      )}

      {/* Editable original transcript (interim dictation shown muted inside the same field) */}
      <div>
        <label
          htmlFor={`${instanceId}-transcript`}
          className="block text-[11px] font-semibold uppercase tracking-wide text-[#303653] mb-1"
        >
          {t('voice.transcriptLabel')}
        </label>
        <div
          className={`rounded-lg border bg-white focus-within:border-[#7769d8] focus-within:ring-2 focus-within:ring-[#7769d8]/20 ${
            dictating ? 'border-[#c9c2f5]' : 'border-[#D4D8E1]'
          }`}
        >
          <textarea
            id={`${instanceId}-transcript`}
            rows={compact ? 2 : 3}
            value={originalTranscript}
            onChange={(e) => {
              const nextVal = e.target.value;
              if (recognitionRef.current) {
                // Typing while dictating: new speech is appended after what the user typed.
                dictationBaseRef.current = nextVal;
                dictationFinalRef.current = '';
              }
              setUserEdited(true);
              onChangeTranscript({
                originalTranscript: nextVal,
                englishTranslation:
                  englishTranslation === originalTranscript || !showTranslationBox ? nextVal : englishTranslation,
                userEditedTranscript: true,
              });
            }}
            placeholder={placeholder || t('voice.placeholder')}
            className="block w-full resize-y rounded-lg border-0 bg-transparent px-3 py-2 text-sm text-[#171b3c] focus:outline-none"
          />
          {dictating && interim && (
            <p className="px-3 pb-2 -mt-1 text-sm italic text-[#8a90a8]" aria-hidden="true">
              <span className="not-italic text-[10.5px] font-semibold uppercase tracking-wide text-[#a3a9bf] mr-1.5">
                {t('voice.interimLabel')}
              </span>
              {interim}…
            </p>
          )}
        </div>
      </div>

      {/* Editable English translation when multilingual */}
      {showTranslationBox && (
        <div>
          <label
            htmlFor={`${instanceId}-translation`}
            className="block text-[11px] font-semibold uppercase tracking-wide text-[#303653] mb-1"
          >
            {t('voice.translationLabel')}
          </label>
          <textarea
            id={`${instanceId}-translation`}
            rows={2}
            value={englishTranslation}
            onChange={(e) => {
              setUserEdited(true);
              onChangeTranscript({
                originalTranscript,
                englishTranslation: e.target.value,
                userEditedTranscript: true,
              });
            }}
            className="w-full rounded-lg border border-[#C7D2FE] bg-[#eef1ff]/75 px-3 py-2 text-sm text-[#171b3c] focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7769d8]/20"
          />
        </div>
      )}

      {originalTranscript.trim().length >= 3 && (
        <div className="flex justify-end">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className={FOCUS_RING}
            aria-label={t('voice.analyseAria')}
            disabled={isBusy || micActive}
            leftIcon={
              busy === 'analysing' ? (
                <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-[#171b3c]" />
              )
            }
            onClick={() => void handleAnalyzeEdited()}
          >
            {t('voice.analyse')}
          </Button>
        </div>
      )}

      {extractedSummary && (
        <div className="rounded-lg border border-[#D1FAE5] bg-[#ECFDF5] px-3 py-2 text-xs text-[#065F46]">
          <span className="font-semibold">{t('voice.extractedSummaryLabel')}: </span>
          {extractedSummary}
        </div>
      )}

      {serverAvailable && (
        <p className="flex items-center gap-1.5 text-[11px] text-[#727b99]">
          <ShieldCheck className="h-3.5 w-3.5 text-[#10B981] shrink-0" aria-hidden="true" />
          <span>{t('voice.serverPrivacy')}</span>
        </p>
      )}

      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {liveStatus}
      </div>
    </div>
  );
};
