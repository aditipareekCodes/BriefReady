import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileAudio,
  FileText,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Type,
  Upload,
  X,
} from 'lucide-react';
import { Button } from '../ui/Button';
import { useI18n } from '../../i18n';
import {
  pasteTranscriptApi,
  uploadMeetingAudioApi,
  uploadTranscriptFileApi,
} from '../../services/meetingsApi';
import type { CopilotCapabilities, TranscriptLanguage, TranscriptStatus } from '../../types/meetings';
import {
  DEFAULT_AUDIO_EXTENSIONS,
  DEFAULT_AUDIO_MIME_TYPES,
  fileExtension,
  formatClock,
  isAcceptedAudioFile,
  readAudioDuration,
} from '../voice/speech';
import { formatBytes } from './meetingLabels';

export type InputMode = 'file' | 'paste' | 'audio';

interface MeetingUploadPanelProps {
  briefId: string;
  meetingId: string;
  capabilities: CopilotCapabilities | null;
  initialMode?: InputMode;
  onUploaded: (status: TranscriptStatus) => void;
  onError: (message: string) => void;
}

const LANGUAGE_KEYS = {
  en: 'meetings.wsLangEn',
  hi: 'meetings.wsLangHi',
  mr: 'meetings.wsLangMr',
  other: 'meetings.wsLangOther',
} as const;

const TRANSCRIPT_EXTENSIONS = ['.txt', '.md', '.vtt', '.srt', '.docx'];

type UploadPhase = 'idle' | 'validating' | 'uploading' | 'processing';

interface SelectedFileMeta {
  id: number;
  file: File;
  previewUrl: string | null;
  durationSeconds: number | null;
  durationLoading: boolean;
  formatLabel: string;
}

function deriveFormatLabel(file: File): string {
  const ext = fileExtension(file.name).replace('.', '').toUpperCase();
  if (ext) return ext;
  const mimePart = (file.type || '').split('/').pop()?.split(';')[0]?.trim().toUpperCase();
  return mimePart || 'AUDIO';
}

export function MeetingUploadPanel({
  briefId,
  meetingId,
  capabilities,
  initialMode = 'audio',
  onUploaded,
  onError,
}: MeetingUploadPanelProps) {
  const { t } = useI18n();
  const [mode, setMode] = useState<InputMode>(initialMode);
  const [selected, setSelected] = useState<SelectedFileMeta | null>(null);
  const [pasted, setPasted] = useState('');
  const [language, setLanguage] = useState<TranscriptLanguage>('en');
  const [consent, setConsent] = useState(false);
  const [ack, setAck] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [phase, setPhase] = useState<UploadPhase>('idle');
  const [isDragging, setIsDragging] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const selectedRef = useRef<SelectedFileMeta | null>(null);
  const seqRef = useRef(0);
  const mountedRef = useRef(true);

  const transcriptLimit = capabilities?.maxDocxBytes ?? 5 * 1024 * 1024;
  const audioLimit = capabilities?.maxAudioBytes ?? 20 * 1024 * 1024;
  const maxAudioSeconds = capabilities?.maxAudioSeconds ?? 2 * 60 * 60;
  const audioUnavailable = capabilities !== null && !capabilities.transcriptionAvailable;

  const acceptedAudioExtensions = capabilities?.acceptedAudioExtensions?.length
    ? capabilities.acceptedAudioExtensions
    : ['.mp3', '.wav', '.m4a', '.webm', '.ogg', '.mp4', '.flac', '.aac'];
  const acceptedTranscriptExtensions = capabilities?.acceptedTranscriptExtensions?.length
    ? capabilities.acceptedTranscriptExtensions
    : TRANSCRIPT_EXTENSIONS;

  const accept =
    mode === 'audio'
      ? [...acceptedAudioExtensions, 'audio/*'].join(',')
      : acceptedTranscriptExtensions.join(',');

  const replaceSelected = (next: SelectedFileMeta | null) => {
    if (selectedRef.current?.previewUrl && selectedRef.current.previewUrl !== next?.previewUrl) {
      URL.revokeObjectURL(selectedRef.current.previewUrl);
    }
    selectedRef.current = next;
    setSelected(next);
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
      if (selectedRef.current?.previewUrl) {
        URL.revokeObjectURL(selectedRef.current.previewUrl);
      }
    };
  }, []);

  const switchMode = (next: InputMode) => {
    if (phase !== 'idle') return;
    setMode(next);
    replaceSelected(null);
    setLocalError(null);
    setIsDragging(false);
    if (inputRef.current) inputRef.current.value = '';
  };

  const handlePickedFile = (picked: File | null | undefined) => {
    if (!picked) return;
    setLocalError(null);

    if (mode === 'audio') {
      const audioExts = acceptedAudioExtensions.length ? acceptedAudioExtensions : DEFAULT_AUDIO_EXTENSIONS;
      if (!isAcceptedAudioFile(picked, audioExts, DEFAULT_AUDIO_MIME_TYPES)) {
        setLocalError(t('meetings.wsInvalidAudioFormat'));
        return;
      }
      if (picked.size === 0) {
        setLocalError(t('meetings.wsAudioEmpty'));
        return;
      }
      if (picked.size > audioLimit) {
        setLocalError(t('meetings.wsFileTooLarge', { size: formatBytes(audioLimit) }));
        return;
      }

      seqRef.current += 1;
      const id = seqRef.current;
      const previewUrl = URL.createObjectURL(picked);
      replaceSelected({
        id,
        file: picked,
        previewUrl,
        durationSeconds: null,
        durationLoading: true,
        formatLabel: deriveFormatLabel(picked),
      });

      void readAudioDuration(picked).then((dur) => {
        if (!mountedRef.current || selectedRef.current?.id !== id) return;
        const durationSeconds = dur !== undefined && Number.isFinite(dur) ? dur : null;
        const updated: SelectedFileMeta = {
          ...selectedRef.current,
          durationSeconds,
          durationLoading: false,
        };
        selectedRef.current = updated;
        setSelected(updated);
        if (durationSeconds !== null && durationSeconds > maxAudioSeconds + 1) {
          setLocalError(t('meetings.wsAudioTooLong'));
        }
      });
      return;
    }

    // Transcript file mode
    const ext = fileExtension(picked.name);
    if (!acceptedTranscriptExtensions.includes(ext)) {
      setLocalError(t('meetings.wsInvalidTranscriptFormat'));
      return;
    }
    if (picked.size === 0) {
      setLocalError(t('errors.transcript_empty'));
      return;
    }
    if (picked.size > transcriptLimit) {
      setLocalError(t('meetings.wsFileTooLarge', { size: formatBytes(transcriptLimit) }));
      return;
    }
    seqRef.current += 1;
    replaceSelected({
      id: seqRef.current,
      file: picked,
      previewUrl: null,
      durationSeconds: null,
      durationLoading: false,
      formatLabel: deriveFormatLabel(picked),
    });
  };

  const onDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (phase !== 'idle') return;
    setIsDragging(true);
  };

  const onDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (phase !== 'idle') return;
    const dropped = e.dataTransfer.files?.[0];
    handlePickedFile(dropped);
  };

  const busy = phase !== 'idle';
  const audioTooLong =
    mode === 'audio' &&
    selected?.durationSeconds !== null &&
    selected?.durationSeconds !== undefined &&
    selected.durationSeconds > maxAudioSeconds + 1;

  const submit = async () => {
    if (busy) return;
    setLocalError(null);
    if (!consent || !ack) {
      setLocalError(t('meetings.wsConsentFirst'));
      return;
    }
    if (mode !== 'paste' && !selected) {
      setLocalError(t('meetings.wsChooseFileFirst'));
      return;
    }
    if (mode === 'paste' && pasted.trim().length < 8) {
      setLocalError(t('meetings.wsPasteFirst'));
      return;
    }
    if (mode === 'audio' && audioUnavailable) {
      setLocalError(t('meetings.wsConfigRequiredHint'));
      return;
    }
    if (audioTooLong) {
      setLocalError(t('meetings.wsAudioTooLong'));
      return;
    }
    const limit = mode === 'audio' ? audioLimit : transcriptLimit;
    if (selected && selected.file.size > limit) {
      setLocalError(t('meetings.wsFileTooLarge', { size: formatBytes(limit) }));
      return;
    }

    const fields = { consentObtained: consent, confidentialityAcknowledged: ack, language };
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      let status: TranscriptStatus;
      if (mode === 'paste') {
        setPhase('processing');
        setProgress(null);
        status = await pasteTranscriptApi(briefId, meetingId, pasted, fields);
      } else if (mode === 'audio' && selected) {
        setPhase('validating');
        const durationSeconds =
          selected.durationSeconds ?? (await readAudioDuration(selected.file).then((d) => d ?? null));
        if (durationSeconds !== null && durationSeconds > maxAudioSeconds + 1) {
          setLocalError(t('meetings.wsAudioTooLong'));
          setPhase('idle');
          return;
        }
        setPhase('uploading');
        setProgress(0);
        status = await uploadMeetingAudioApi(
          briefId,
          meetingId,
          selected.file,
          { ...fields, durationSeconds },
          {
            onProgress: (f) => {
              setProgress(f);
              if (f >= 1) setPhase('processing');
            },
            signal: controller.signal,
          }
        );
      } else if (selected) {
        setPhase('uploading');
        setProgress(0);
        status = await uploadTranscriptFileApi(briefId, meetingId, selected.file, fields, {
          onProgress: (f) => {
            setProgress(f);
            if (f >= 1) setPhase('processing');
          },
          signal: controller.signal,
        });
      } else {
        return;
      }
      replaceSelected(null);
      setPasted('');
      if (inputRef.current) inputRef.current.value = '';
      onUploaded(status);
    } catch (err) {
      const code = (err as { code?: string }).code;
      const message =
        code === 'aborted'
          ? t('meetings.wsUploadCancelled')
          : err instanceof Error
            ? err.message
            : t('meetings.wsUploadError');
      setLocalError(message);
      if (code !== 'aborted') onError(message);
    } finally {
      if (mountedRef.current) {
        setPhase('idle');
        setProgress(null);
      }
      abortRef.current = null;
    }
  };

  const tabs: Array<{ id: InputMode; icon: ReactNode; label: string }> = [
    { id: 'audio', icon: <FileAudio className="h-3.5 w-3.5" />, label: t('meetings.wsModeAudio') },
    { id: 'file', icon: <FileText className="h-3.5 w-3.5" />, label: t('meetings.wsModeFile') },
    { id: 'paste', icon: <Type className="h-3.5 w-3.5" />, label: t('meetings.wsModePaste') },
  ];

  const progressPct = progress === null ? 0 : Math.min(100, Math.max(0, Math.round(progress * 100)));

  return (
    <div className="rounded-xl bg-white border border-[#d5daf0] p-4 sm:p-5 space-y-4">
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
              : 'bg-[#eef1ff]/80 border-[#d5daf0] text-[#303653]'
          }`}
        >
          {audioUnavailable ? (
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-[#A83834]" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-[#117A40]" />
          )}
          <span>
            {audioUnavailable
              ? t('meetings.wsConfigRequiredHint')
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
        <div className="space-y-3">
          <input
            ref={inputRef}
            type="file"
            accept={accept}
            className="hidden"
            onChange={(e) => {
              handlePickedFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />

          {!selected ? (
            <div
              onDragOver={onDragOver}
              onDragLeave={onDragLeave}
              onDrop={onDrop}
              className={`rounded-xl border-2 border-dashed p-5 text-center transition-colors ${
                isDragging
                  ? 'border-[#7769d8] bg-[#ece9ff]/60'
                  : 'border-[#b9c1e6] bg-[#eef1ff]/65 hover:border-[#8e82e9]'
              }`}
            >
              <div className="mx-auto mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-white border border-[#d5daf0] text-[#171b3c]">
                {mode === 'audio' ? <FileAudio className="h-5 w-5" /> : <FileText className="h-5 w-5" />}
              </div>
              <p className="text-[13.5px] font-medium text-[#171b3c]">
                {mode === 'audio' ? t('meetings.wsDragDropAudio') : t('meetings.wsDragDropFile')}
              </p>
              <p className="mt-1 text-[12px] text-[#66708f]">
                {mode === 'audio'
                  ? t('meetings.wsAudioLimits', { size: formatBytes(audioLimit) })
                  : t('meetings.wsFileHint', { size: formatBytes(transcriptLimit) })}
              </p>
              <div className="mt-3">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  leftIcon={<Upload className="h-3.5 w-3.5" />}
                  onClick={() => inputRef.current?.click()}
                >
                  {t('meetings.wsBrowseFiles')}
                </Button>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-[#d5daf0] bg-[#f8f9ff] p-3.5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white border border-[#d5daf0] text-[#171b3c]">
                    {mode === 'audio' ? <FileAudio className="h-4.5 w-4.5" /> : <FileText className="h-4.5 w-4.5" />}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-semibold text-[#171b3c]" title={selected.file.name}>
                      {selected.file.name}
                    </p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-[#66708f] tabular-nums">
                      <span>{formatBytes(selected.file.size)}</span>
                      <span>·</span>
                      <span>{t('meetings.wsAudioFormat', { format: selected.formatLabel })}</span>
                      {mode === 'audio' && (
                        <>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {selected.durationLoading
                              ? t('meetings.wsAudioDurationLoading')
                              : selected.durationSeconds !== null
                                ? t('meetings.wsAudioDuration', { duration: formatClock(selected.durationSeconds) })
                                : t('meetings.wsAudioDurationUnknown')}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                    onClick={() => inputRef.current?.click()}
                  >
                    {t('meetings.wsReplaceFile')}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    leftIcon={<X className="h-3.5 w-3.5" />}
                    onClick={() => {
                      replaceSelected(null);
                      setLocalError(null);
                      if (inputRef.current) inputRef.current.value = '';
                    }}
                  >
                    {t('meetings.wsRemoveFile')}
                  </Button>
                </div>
              </div>

              {mode === 'audio' && selected.previewUrl && (
                <audio
                  controls
                  preload="metadata"
                  src={selected.previewUrl}
                  aria-label={t('meetings.wsAudioPreviewAria', { name: selected.file.name })}
                  className="h-10 w-full"
                />
              )}
            </div>
          )}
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
            className="h-9 px-2.5 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c]"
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
        <div
          role="alert"
          className="rounded-lg bg-[#FBEEED] border border-[#F2C6C4] px-3 py-2 text-[12.5px] text-[#A83834] flex items-center gap-2"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{localError}</span>
        </div>
      )}

      {busy && (
        <div className="rounded-lg border border-[#d5daf0] bg-[#f8f9ff] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2 text-[12.5px] font-medium text-[#171b3c]">
            <span className="inline-flex items-center gap-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#7769d8]" />
              {phase === 'validating'
                ? t('meetings.wsStageValidating')
                : phase === 'uploading'
                  ? t('meetings.wsUploading', { percent: progressPct })
                  : t('meetings.wsStageProcessing')}
            </span>
            {phase === 'uploading' && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                leftIcon={<X className="h-3.5 w-3.5" />}
                onClick={() => abortRef.current?.abort()}
              >
                {t('meetings.wsCancelUpload')}
              </Button>
            )}
          </div>
          {phase === 'uploading' && progress !== null ? (
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progressPct}
              className="h-2 w-full rounded-full bg-[#e4e7f5] overflow-hidden"
            >
              <div className="h-full bg-[#20254b] transition-all" style={{ width: `${progressPct}%` }} />
            </div>
          ) : (
            <div className="h-1.5 w-full rounded-full bg-[#e4e7f5] overflow-hidden">
              <div className="h-full w-1/3 rounded-full bg-[#7769d8] animate-pulse" />
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button
          type="button"
          variant="lime"
          size="sm"
          disabled={
            busy ||
            !consent ||
            !ack ||
            (mode === 'audio' && (audioUnavailable || audioTooLong || !selected)) ||
            (mode === 'file' && !selected) ||
            (mode === 'paste' && pasted.trim().length < 8)
          }
          leftIcon={busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
          onClick={() => void submit()}
        >
          {t('meetings.wsSubmit')}
        </Button>
      </div>
    </div>
  );
}
