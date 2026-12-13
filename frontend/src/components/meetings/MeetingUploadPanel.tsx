import { useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, FileAudio, FileText, Loader2, ShieldCheck, Type, Upload, X } from 'lucide-react';
import { Button } from '../ui/Button';
import { useI18n } from '../../i18n';
import {
  pasteTranscriptApi,
  uploadMeetingAudioApi,
  uploadTranscriptFileApi,
} from '../../services/meetingsApi';
import type { CopilotCapabilities, TranscriptLanguage, TranscriptStatus } from '../../types/meetings';
import { formatBytes } from './meetingLabels';

type InputMode = 'file' | 'paste' | 'audio';

interface MeetingUploadPanelProps {
  briefId: string;
  meetingId: string;
  capabilities: CopilotCapabilities | null;
  onUploaded: (status: TranscriptStatus) => void;
  onError: (message: string) => void;
}

const LANGUAGE_KEYS = {
  en: 'meetings.wsLangEn',
  hi: 'meetings.wsLangHi',
  mr: 'meetings.wsLangMr',
  other: 'meetings.wsLangOther',
} as const;

function readAudioDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    try {
      const url = URL.createObjectURL(file);
      const audio = document.createElement('audio');
      audio.preload = 'metadata';
      const done = (value: number | null) => {
        URL.revokeObjectURL(url);
        resolve(value);
      };
      audio.onloadedmetadata = () => done(Number.isFinite(audio.duration) ? audio.duration : null);
      audio.onerror = () => done(null);
      audio.src = url;
    } catch {
      resolve(null);
    }
  });
}

export function MeetingUploadPanel({ briefId, meetingId, capabilities, onUploaded, onError }: MeetingUploadPanelProps) {
  const { t } = useI18n();
  const [mode, setMode] = useState<InputMode>('file');
  const [file, setFile] = useState<File | null>(null);
  const [pasted, setPasted] = useState('');
  const [language, setLanguage] = useState<TranscriptLanguage>('en');
  const [consent, setConsent] = useState(false);
  const [ack, setAck] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const transcriptLimit = capabilities?.maxDocxBytes ?? 5 * 1024 * 1024;
  const audioLimit = capabilities?.maxAudioBytes ?? 20 * 1024 * 1024;
  const audioUnavailable = capabilities !== null && !capabilities.transcriptionAvailable;
  const accept =
    mode === 'audio'
      ? (capabilities?.acceptedAudioExtensions ?? ['.mp3', '.wav', '.m4a', '.webm', '.ogg']).join(',')
      : (capabilities?.acceptedTranscriptExtensions ?? ['.txt', '.md', '.vtt', '.srt', '.docx']).join(',');

  const switchMode = (next: InputMode) => {
    setMode(next);
    setFile(null);
    setLocalError(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  const submit = async () => {
    setLocalError(null);
    if (!consent || !ack) {
      setLocalError(t('meetings.wsConsentFirst'));
      return;
    }
    if (mode !== 'paste' && !file) {
      setLocalError(t('meetings.wsChooseFileFirst'));
      return;
    }
    if (mode === 'paste' && pasted.trim().length < 8) {
      setLocalError(t('meetings.wsPasteFirst'));
      return;
    }
    const limit = mode === 'audio' ? audioLimit : transcriptLimit;
    if (file && file.size > limit) {
      setLocalError(t('meetings.wsFileTooLarge', { size: formatBytes(limit) }));
      return;
    }
    const fields = { consentObtained: consent, confidentialityAcknowledged: ack, language };
    setBusy(true);
    setProgress(mode === 'paste' ? null : 0);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      let status: TranscriptStatus;
      if (mode === 'paste') {
        status = await pasteTranscriptApi(briefId, meetingId, pasted, fields);
      } else if (mode === 'audio' && file) {
        const durationSeconds = await readAudioDuration(file);
        status = await uploadMeetingAudioApi(
          briefId,
          meetingId,
          file,
          { ...fields, durationSeconds },
          { onProgress: (f) => setProgress(f), signal: controller.signal }
        );
      } else {
        status = await uploadTranscriptFileApi(briefId, meetingId, file as File, fields, {
          onProgress: (f) => setProgress(f),
          signal: controller.signal,
        });
      }
      setFile(null);
      setPasted('');
      if (inputRef.current) inputRef.current.value = '';
      onUploaded(status);
    } catch (err) {
      const code = (err as { code?: string }).code;
      const message = code === 'aborted' ? t('meetings.wsUploadCancelled') : err instanceof Error ? err.message : t('meetings.wsUploadError');
      setLocalError(message);
      if (code !== 'aborted') onError(message);
    } finally {
      setBusy(false);
      setProgress(null);
      abortRef.current = null;
    }
  };

  const tabs: Array<{ id: InputMode; icon: ReactNode; label: string }> = [
    { id: 'file', icon: <FileText className="h-3.5 w-3.5" />, label: t('meetings.wsModeFile') },
    { id: 'paste', icon: <Type className="h-3.5 w-3.5" />, label: t('meetings.wsModePaste') },
    { id: 'audio', icon: <FileAudio className="h-3.5 w-3.5" />, label: t('meetings.wsModeAudio') },
  ];

  return (
    <div className="rounded-xl bg-white border border-[#d5daf0] p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[15px] font-semibold text-[#171b3c]">{t('meetings.wsUploadTitle')}</h3>
        <div className="inline-flex rounded-lg border border-[#d5daf0] bg-[#eef1ff]/75 p-0.5" role="tablist">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={mode === tab.id}
              disabled={busy}
              onClick={() => switchMode(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12.5px] font-medium cursor-pointer transition-colors ${
                mode === tab.id ? 'bg-[#20254b] text-white' : 'text-[#303653] hover:text-[#171b3c]'
              }`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {mode === 'audio' && capabilities && (
        <div
          className={`rounded-lg border px-3 py-2.5 text-[12.5px] flex items-start gap-2 ${
            audioUnavailable
              ? 'bg-[#FBEEED] border-[#F2C6C4] text-[#A83834]'
              : 'bg-[#FDF5E8] border-[#F4D9AC] text-[#9E6814]'
          }`}
        >
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            {audioUnavailable
              ? t('meetings.wsNoTranscription')
              : capabilities.providerTimestamps
              ? t('meetings.wsWhisperTimestamps')
              : t('meetings.wsGeminiNoTimestamps')}
          </span>
        </div>
      )}

      {mode === 'paste' ? (
        <textarea
          rows={8}
          value={pasted}
          onChange={(e) => setPasted(e.target.value)}
          placeholder={t('meetings.wsPastePlaceholder')}
          className="w-full rounded-lg bg-white border border-[#d5daf0] p-3 text-[13px] text-[#171b3c] font-mono focus:outline-none focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
          disabled={busy}
        />
      ) : (
        <div className="rounded-lg border border-dashed border-[#b9c1e6] bg-[#eef1ff]/75 p-4 flex flex-wrap items-center gap-3">
          <input
            ref={inputRef}
            type="file"
            accept={accept}
            className="hidden"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setLocalError(null);
            }}
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={busy || (mode === 'audio' && audioUnavailable)}
            leftIcon={<Upload className="h-3.5 w-3.5" />}
            onClick={() => inputRef.current?.click()}
          >
            {t('meetings.wsChooseFile')}
          </Button>
          <div className="min-w-0">
            <div className="text-[13px] text-[#171b3c] truncate">
              {file ? `${file.name} · ${formatBytes(file.size)}` : t('meetings.wsNoFile')}
            </div>
            <div className="text-[12px] text-[#66708f]">
              {mode === 'audio'
                ? t('meetings.wsAudioHint', { size: formatBytes(audioLimit) })
                : t('meetings.wsFileHint', { size: formatBytes(transcriptLimit) })}
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor={`lang-${meetingId}`} className="block text-[12px] font-semibold text-[#171b3c] mb-1">
            {t('meetings.wsLanguage')}
          </label>
          <select
            id={`lang-${meetingId}`}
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
      </div>

      <div className="rounded-lg bg-[#eef1ff]/75 border border-[#e6e9f7] p-3 space-y-2">
        <p className="text-[12.5px] text-[#303653] flex items-start gap-2">
          <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-[#171b3c]" />
          <span>{t('meetings.wsConfidentialityNotice')}</span>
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

      {localError && (
        <div className="rounded-lg bg-[#FBEEED] border border-[#F2C6C4] px-3 py-2 text-[12.5px] text-[#A83834] flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{localError}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
        {busy && progress !== null && (
          <>
            <div className="flex-1 min-w-[160px] h-2 rounded-full bg-[#eef1ff] overflow-hidden" aria-hidden="true">
              <div className="h-full bg-[#20254b] transition-all" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
            <span className="text-[12px] text-[#303653] tabular-nums">
              {t('meetings.wsUploading', { percent: Math.round(progress * 100) })}
            </span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              leftIcon={<X className="h-3.5 w-3.5" />}
              onClick={() => abortRef.current?.abort()}
            >
              {t('meetings.wsCancelUpload')}
            </Button>
          </>
        )}
        <Button
          type="button"
          variant="lime"
          size="sm"
          disabled={busy || !consent || !ack || (mode === 'audio' && audioUnavailable)}
          leftIcon={busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
          onClick={() => void submit()}
        >
          {t('meetings.wsSubmit')}
        </Button>
      </div>
    </div>
  );
}
