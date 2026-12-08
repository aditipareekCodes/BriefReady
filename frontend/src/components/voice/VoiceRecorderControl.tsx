import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Languages,
  Loader2,
  Mic,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Square,
  Upload,
} from 'lucide-react';
import { Button } from '../ui/Button';
import { formatLanguageTag, PORTAL_STRINGS } from '../../i18n/portalStrings';
import type { SupportedLanguage, TranscriptConfidence } from '../../types/brief';

const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
const MAX_DURATION_SEC = 120;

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
  preferredLanguage: SupportedLanguage;
  originalTranscript: string;
  englishTranslation: string;
  detectedLanguage?: string | null;
  transcriptConfidence?: TranscriptConfidence | null;
  confidenceReason?: string | null;
  extractedSummary?: string | null;
  placeholder?: string;
  compact?: boolean;
  onTranscribeAudio: (payload: {
    audioBase64: string;
    mimeType: string;
    durationSeconds: number;
  }) => Promise<VoiceTranscriptionResult>;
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

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

export const VoiceRecorderControl: React.FC<VoiceRecorderControlProps> = ({
  preferredLanguage,
  originalTranscript,
  englishTranslation,
  detectedLanguage,
  transcriptConfidence,
  confidenceReason,
  extractedSummary,
  placeholder,
  compact = false,
  onTranscribeAudio,
  onAnalyzeText,
  onChangeTranscript,
}) => {
  const t = PORTAL_STRINGS[preferredLanguage] || PORTAL_STRINGS.en;
  const [recording, setRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [transcribing, setTranscribing] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [userEdited, setUserEdited] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const startMsRef = useRef<number>(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((tr) => tr.stop());
      }
    };
  }, []);

  const stopTracks = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
  };

  const processAudioBlob = async (blob: Blob, durationSeconds: number) => {
    if (blob.size === 0) {
      setMicError('Recorded audio was empty. Please speak clearly and try again.');
      return;
    }
    if (blob.size > MAX_AUDIO_BYTES) {
      setMicError('Audio file exceeds the 10 MB limit. Please record a shorter clip.');
      return;
    }
    setTranscribing(true);
    setMicError(null);
    try {
      const base64 = await blobToBase64(blob);
      const mimeType = (blob.type || 'audio/webm').split(';')[0].trim();
      await onTranscribeAudio({
        audioBase64: base64,
        mimeType,
        durationSeconds,
      });
      setUserEdited(false);
    } catch (err) {
      setMicError(err instanceof Error ? err.message : 'Speech transcription failed. You can type your text below.');
    } finally {
      setTranscribing(false);
    }
  };

  const handleStartRecording = async () => {
    setMicError(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setMicError(t.micDeniedFallback);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (evt) => {
        if (evt.data && evt.data.size > 0) {
          chunksRef.current.push(evt.data);
        }
      };

      recorder.onstop = () => {
        const elapsed = Math.max(1, Math.round((Date.now() - startMsRef.current) / 1000));
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        chunksRef.current = [];
        stopTracks();
        setRecording(false);
        void processAudioBlob(blob, Math.min(elapsed, MAX_DURATION_SEC));
      };

      mediaRecorderRef.current = recorder;
      startMsRef.current = Date.now();
      setElapsedSec(0);
      setRecording(true);
      recorder.start(250);

      timerRef.current = window.setInterval(() => {
        const secs = Math.floor((Date.now() - startMsRef.current) / 1000);
        setElapsedSec(secs);
        if (secs >= MAX_DURATION_SEC && mediaRecorderRef.current?.state === 'recording') {
          mediaRecorderRef.current.stop();
        }
      }, 500);
    } catch {
      stopTracks();
      setRecording(false);
      setMicError(t.micDeniedFallback);
    }
  };

  const handleStopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop();
    } else {
      stopTracks();
      setRecording(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processAudioBlob(file, 30);
  };

  const handleAnalyzeEdited = async () => {
    if (!originalTranscript.trim()) return;
    setTranscribing(true);
    setMicError(null);
    try {
      await onAnalyzeText(
        originalTranscript.trim(),
        englishTranslation.trim() && englishTranslation.trim() !== originalTranscript.trim()
          ? englishTranslation.trim()
          : undefined
      );
    } catch (err) {
      setMicError(err instanceof Error ? err.message : 'Unable to analyze text.');
    } finally {
      setTranscribing(false);
    }
  };

  const showTranslationBox =
    Boolean(englishTranslation.trim() && englishTranslation.trim() !== originalTranscript.trim()) ||
    Boolean(detectedLanguage && detectedLanguage !== 'en' && originalTranscript.trim());

  return (
    <div className="rounded-2xl border border-white/90 bg-white/60 backdrop-blur-md p-3.5 space-y-3 shadow-[0_4px_16px_rgba(76,91,150,0.05)]">
      {/* Control bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {!recording ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={transcribing}
              leftIcon={<Mic className="h-3.5 w-3.5 text-[#7769d8]" />}
              onClick={() => void handleStartRecording()}
            >
              {originalTranscript ? t.retryRecording : t.recordAnswer}
            </Button>
          ) : (
            <Button
              type="button"
              variant="danger"
              size="sm"
              leftIcon={<Square className="h-3.5 w-3.5 text-white" />}
              onClick={handleStopRecording}
            >
              {t.stopRecording} ({formatDuration(elapsedSec)} / 02:00)
            </Button>
          )}

          {recording && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FEF2F2] border border-[#FECACA] px-2.5 py-0.5 text-[11px] font-semibold text-[#B91C1C]">
              <span className="h-2 w-2 rounded-full bg-[#EF4444] animate-pulse" />
              Listening...
            </span>
          )}

          {!recording && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*,.webm,.wav,.mp3,.ogg,.m4a"
                className="hidden"
                onChange={(e) => void handleFileUpload(e)}
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={transcribing}
                leftIcon={<Upload className="h-3.5 w-3.5" />}
                onClick={() => fileInputRef.current?.click()}
              >
                {t.uploadAudio}
              </Button>
            </>
          )}

          {originalTranscript.trim().length >= 3 && !recording && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={transcribing}
              leftIcon={<Sparkles className="h-3.5 w-3.5 text-[#5F5FF6]" />}
              onClick={() => void handleAnalyzeEdited()}
            >
              {t.reanalyzeTranscript}
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {detectedLanguage && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#EEF2FF] px-2.5 py-0.5 text-[11px] font-medium text-[#4338CA]">
              <Languages className="h-3 w-3" />
              {formatLanguageTag(detectedLanguage)}
            </span>
          )}
          {userEdited && (
            <span className="rounded-full bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-medium text-[#065F46]">
              Edited
            </span>
          )}
        </div>
      </div>

      {transcribing && (
        <div className="flex items-center gap-2 rounded-lg bg-[#EEF2FF] px-3 py-2 text-xs text-[#4338CA]">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          <span>{t.transcribing}</span>
        </div>
      )}

      {micError && (
        <div className="flex items-start gap-2 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-xs text-[#92400E]">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-[#D97706]" />
          <span>{micError}</span>
        </div>
      )}

      {transcriptConfidence === 'unclear' && (
        <div className="flex items-start justify-between gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
          <div className="flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-[#DC2626]" />
            <div>
              <p className="font-semibold">Unclear audio / transcription needs review</p>
              <p>{confidenceReason || t.unclearWarning}</p>
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            leftIcon={<RotateCcw className="h-3 w-3" />}
            onClick={() => void handleStartRecording()}
          >
            Retry
          </Button>
        </div>
      )}

      {/* Editable Original Transcript */}
      <div>
        <label className="block text-[11px] font-semibold uppercase tracking-wide text-[#5B6070] mb-1">
          {t.originalTranscriptLabel}
        </label>
        <textarea
          rows={compact ? 2 : 3}
          value={originalTranscript}
          onChange={(e) => {
            const nextVal = e.target.value;
            setUserEdited(true);
            onChangeTranscript({
              originalTranscript: nextVal,
              englishTranslation:
                englishTranslation === originalTranscript || !showTranslationBox
                  ? nextVal
                  : englishTranslation,
              userEditedTranscript: true,
            });
          }}
          placeholder={placeholder || t.optionalAnswerHint}
          className="w-full rounded-xl border border-[#D4D8E1] bg-white px-3 py-2 text-sm text-[#121316] focus:border-[#5F5FF6] focus:outline-none"
        />
      </div>

      {/* Editable English Translation when multilingual */}
      {showTranslationBox && (
        <div>
          <label className="block text-[11px] font-semibold uppercase tracking-wide text-[#5B6070] mb-1">
            {t.englishTranslationLabel}
          </label>
          <textarea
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
            className="w-full rounded-xl border border-[#C7D2FE] bg-[#F5F7FF] px-3 py-2 text-sm text-[#121316] focus:border-[#5F5FF6] focus:outline-none"
          />
        </div>
      )}

      {extractedSummary && (
        <div className="rounded-lg border border-[#D1FAE5] bg-[#ECFDF5] px-3 py-2 text-xs text-[#065F46]">
          <span className="font-semibold">{t.extractedSummaryLabel}: </span>
          {extractedSummary}
        </div>
      )}

      <p className="flex items-center gap-1.5 text-[11px] text-[#7A8090]">
        <ShieldCheck className="h-3.5 w-3.5 text-[#10B981] shrink-0" />
        <span>{t.privacyNotice}</span>
      </p>
    </div>
  );
};
