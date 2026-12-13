/**
 * Browser speech helpers used by VoiceRecorderControl.
 *
 * - Web Speech API (live dictation) with minimal local types: the DOM lib does not ship
 *   SpeechRecognition typings and Chrome/Edge still expose it as `webkitSpeechRecognition`.
 * - An app-wide microphone session singleton so only one dictation/recording runs at a time.
 * - speechSynthesis (read aloud) with a singleton "who is speaking" store and voice matching.
 * - Audio file helpers (validation, duration, base64).
 *
 * No user-facing text lives here: callers translate everything through the `voice` namespace.
 */

// ---------------------------------------------------------------------------------------------
// Speech recognition (live dictation)
// ---------------------------------------------------------------------------------------------

export interface SpeechRecognitionAlternativeLike {
  readonly transcript: string;
  readonly confidence: number;
}

export interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  readonly [index: number]: SpeechRecognitionAlternativeLike;
}

export interface SpeechRecognitionResultListLike {
  readonly length: number;
  readonly [index: number]: SpeechRecognitionResultLike;
}

export interface SpeechRecognitionEventLike extends Event {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultListLike;
}

export interface SpeechRecognitionErrorEventLike extends Event {
  /** not-allowed | service-not-allowed | no-speech | network | audio-capture | aborted | language-not-supported | bad-grammar */
  readonly error: string;
  readonly message?: string;
}

export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: ((ev: Event) => void) | null;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: ((ev: Event) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

export function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isMediaRecordingSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined'
  );
}

// ---------------------------------------------------------------------------------------------
// App-wide microphone session singleton
// ---------------------------------------------------------------------------------------------

interface VoiceSession {
  id: string;
  stop: () => void;
}

let activeVoiceSession: VoiceSession | null = null;

/**
 * Claim the microphone for a dictation/recording session. Any other running session (in any
 * VoiceRecorderControl on the page) is stopped first, and any read-aloud speech is cancelled so the
 * microphone does not pick it up.
 */
export function claimVoiceSession(id: string, stop: () => void): void {
  const previous = activeVoiceSession;
  activeVoiceSession = { id, stop };
  if (previous && previous.id !== id) {
    try {
      previous.stop();
    } catch {
      // The previous session may already be gone; nothing else to release.
    }
  }
  cancelSpeech();
}

export function releaseVoiceSession(id: string): void {
  if (activeVoiceSession?.id === id) activeVoiceSession = null;
}

// ---------------------------------------------------------------------------------------------
// Speech synthesis (read aloud)
// ---------------------------------------------------------------------------------------------

export function isSpeechSynthesisSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance !== 'undefined'
  );
}

let speakingOwner: string | null = null;
// Held at module level so Chrome does not garbage-collect the utterance before `end` fires.
let currentUtterance: SpeechSynthesisUtterance | null = null;
const speechListeners = new Set<() => void>();

function setSpeakingOwner(owner: string | null): void {
  if (speakingOwner === owner) return;
  speakingOwner = owner;
  speechListeners.forEach((listener) => listener());
}

export function subscribeSpeech(listener: () => void): () => void {
  speechListeners.add(listener);
  return () => {
    speechListeners.delete(listener);
  };
}

export function getSpeakingOwner(): string | null {
  return speakingOwner;
}

function normalizeLang(tag: string): string {
  return tag.trim().toLowerCase().replace(/_/g, '-');
}

/** Best voice for a BCP-47 locale: exact match (hi-IN), then language prefix (hi), else null. */
export function pickVoice(
  voices: readonly SpeechSynthesisVoice[],
  locale: string
): SpeechSynthesisVoice | null {
  const target = normalizeLang(locale);
  const prefix = target.split('-')[0];
  const exact = voices.filter((v) => normalizeLang(v.lang) === target);
  if (exact.length) return exact.find((v) => v.localService) ?? exact[0];
  const sameLanguage = voices.filter((v) => normalizeLang(v.lang).split('-')[0] === prefix);
  if (sameLanguage.length) return sameLanguage.find((v) => v.localService) ?? sameLanguage[0];
  return null;
}

/** Speak `text`, cancelling anything already being spoken (no overlap across the whole app). */
export function speakText(
  owner: string,
  text: string,
  locale: string,
  voice: SpeechSynthesisVoice | null,
  onError?: (error: string) => void
): void {
  if (!isSpeechSynthesisSupported()) return;
  const synth = window.speechSynthesis;
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = voice?.lang || locale;
  if (voice) utterance.voice = voice;
  utterance.rate = 1;
  const finish = () => {
    if (currentUtterance === utterance) {
      currentUtterance = null;
      setSpeakingOwner(null);
    }
  };
  utterance.onend = finish;
  utterance.onerror = (ev) => {
    finish();
    if (ev.error !== 'interrupted' && ev.error !== 'canceled') onError?.(ev.error);
  };
  currentUtterance = utterance;
  setSpeakingOwner(owner);
  synth.speak(utterance);
}

/** Cancel speech. With `owner`, only cancels when that owner is the one speaking. */
export function cancelSpeech(owner?: string): void {
  if (owner && speakingOwner !== owner) return;
  if (isSpeechSynthesisSupported() && (currentUtterance || window.speechSynthesis.speaking)) {
    window.speechSynthesis.cancel();
  }
  currentUtterance = null;
  setSpeakingOwner(null);
}

// ---------------------------------------------------------------------------------------------
// Audio files
// ---------------------------------------------------------------------------------------------

/** `accept` attribute for the audio-only file picker. */
export const AUDIO_FILE_ACCEPT =
  'audio/*,.mp3,.wav,.m4a,.webm,.ogg,.oga,.opus,.mp4,.aac,.flac,audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a,audio/webm,audio/ogg,audio/aac,audio/flac';

export const DEFAULT_AUDIO_EXTENSIONS: readonly string[] = [
  '.mp3', '.wav', '.m4a', '.webm', '.ogg', '.oga', '.opus', '.mp4', '.aac', '.flac',
];

export const DEFAULT_AUDIO_MIME_TYPES: readonly string[] = [
  'audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/wave', 'audio/vnd.wave', 'audio/mp4',
  'audio/x-m4a', 'audio/m4a', 'audio/webm', 'audio/ogg', 'audio/opus', 'audio/aac', 'audio/x-aac',
  'audio/flac', 'audio/x-flac', 'video/mp4', 'video/webm',
];

export const DEFAULT_MAX_AUDIO_BYTES = 10 * 1024 * 1024;
export const DEFAULT_MAX_RECORDING_SECONDS = 120;
export const DEFAULT_MAX_UPLOAD_SECONDS = 300;

export function fileExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot >= 0 ? name.slice(dot).toLowerCase() : '';
}

export function baseMimeType(type: string): string {
  return (type || '').split(';')[0].trim().toLowerCase();
}

const EXTENSION_MIME: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.webm': 'audio/webm',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.mp4': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
};

/** The file's MIME type, or a best guess from its extension when the browser left it empty. */
export function guessAudioMimeType(file: File): string {
  return baseMimeType(file.type) || EXTENSION_MIME[fileExtension(file.name)] || 'audio/webm';
}

/** True when the file's extension or MIME type is an accepted audio format. */
export function isAcceptedAudioFile(
  file: File,
  extensions: readonly string[] = DEFAULT_AUDIO_EXTENSIONS,
  mimeTypes: readonly string[] = DEFAULT_AUDIO_MIME_TYPES
): boolean {
  const ext = fileExtension(file.name);
  const exts = extensions.map((e) => (e.startsWith('.') ? e : `.${e}`).toLowerCase());
  if (ext && exts.includes(ext)) return true;
  const mime = baseMimeType(file.type);
  return Boolean(mime) && mimeTypes.map((m) => m.toLowerCase()).includes(mime);
}

/**
 * Read the playable duration (seconds) of an audio file. Resolves undefined when the browser can't
 * decode the metadata. The temporary object URL is always revoked.
 */
export function readAudioDuration(file: Blob, timeoutMs = 8000): Promise<number | undefined> {
  return new Promise((resolve) => {
    if (typeof Audio === 'undefined' || typeof URL === 'undefined') {
      resolve(undefined);
      return;
    }
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    let settled = false;
    const finish = (value: number | undefined) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      audio.onloadedmetadata = null;
      audio.ondurationchange = null;
      audio.onerror = null;
      audio.removeAttribute('src');
      audio.load();
      URL.revokeObjectURL(url);
      resolve(value);
    };
    const timer = window.setTimeout(() => finish(undefined), timeoutMs);
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        finish(audio.duration);
        return;
      }
      // MediaRecorder WebM files report Infinity until the browser seeks to the end.
      audio.ondurationchange = () => {
        if (Number.isFinite(audio.duration) && audio.duration > 0) finish(audio.duration);
      };
      try {
        audio.currentTime = 1e7;
      } catch {
        finish(undefined);
      }
    };
    audio.onerror = () => finish(undefined);
    audio.src = url;
  });
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      resolve(result.includes(',') ? result.split(',')[1] : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('read_failed'));
    reader.readAsDataURL(blob);
  });
}

/** mm:ss */
export function formatClock(totalSeconds: number): string {
  const sec = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Join two text fragments with a single space (no space before punctuation or after a newline). */
export function joinTranscript(base: string, addition: string): string {
  const add = addition.trim();
  if (!add) return base;
  if (!base.trim()) return add;
  if (/\s$/.test(base) || /^[,.;:!?।]/.test(add)) return `${base}${add}`;
  return `${base} ${add}`;
}
