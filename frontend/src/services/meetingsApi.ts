/** Meeting Intelligence workspace API (Live Meeting Copilot). Reuses the shared request/upload helpers. */
import { apiRequest, apiUpload } from './api';
import type { MeetingAttendee, MeetingItem } from '../types/brief';
import type {
  CopilotCapabilities,
  LiveSessionState,
  MeetingCopilotOverview,
  MeetingItemAction,
  MeetingItemActionResult,
  MeetingItemEvent,
  TranscriptDetail,
  TranscriptLanguage,
  TranscriptStatus,
} from '../types/meetings';

type AnalysisMode = 'auto' | 'demo' | 'gemini';

const base = (briefId: string, meetingId: string) =>
  `/api/briefs/${encodeURIComponent(briefId)}/meetings/${encodeURIComponent(meetingId)}/copilot`;

export interface UploadOptions {
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

export interface ConsentFields {
  consentObtained: boolean;
  confidentialityAcknowledged: boolean;
  language: TranscriptLanguage;
  mode?: AnalysisMode;
}

export function getCopilotCapabilitiesApi(briefId: string): Promise<CopilotCapabilities> {
  return apiRequest<CopilotCapabilities>(`/api/briefs/${encodeURIComponent(briefId)}/meetings/copilot/capabilities`);
}

export function getCopilotOverviewApi(briefId: string): Promise<MeetingCopilotOverview[]> {
  return apiRequest<MeetingCopilotOverview[]>(`/api/briefs/${encodeURIComponent(briefId)}/meetings/copilot/overview`);
}

export function createUploadMeetingApi(
  briefId: string,
  payload: {
    title: string;
    meetingDate?: string | null;
    durationMinutes?: number | null;
    timezone?: string;
    attendees?: MeetingAttendee[];
    notes?: string;
  }
): Promise<MeetingItem> {
  return apiRequest<MeetingItem>(`/api/briefs/${encodeURIComponent(briefId)}/meetings/uploads`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

function consentForm(file: File, fields: ConsentFields): FormData {
  const form = new FormData();
  form.append('file', file, file.name);
  form.append('consent_obtained', String(fields.consentObtained));
  form.append('confidentiality_acknowledged', String(fields.confidentialityAcknowledged));
  form.append('language', fields.language);
  form.append('mode', fields.mode ?? 'auto');
  return form;
}

export function uploadTranscriptFileApi(
  briefId: string,
  meetingId: string,
  file: File,
  fields: ConsentFields,
  options: UploadOptions = {}
): Promise<TranscriptStatus> {
  return apiUpload<TranscriptStatus>(`${base(briefId, meetingId)}/transcripts/upload`, consentForm(file, fields), options);
}

export function uploadMeetingAudioApi(
  briefId: string,
  meetingId: string,
  file: File,
  fields: ConsentFields & { durationSeconds?: number | null },
  options: UploadOptions = {}
): Promise<TranscriptStatus> {
  const form = consentForm(file, fields);
  if (fields.durationSeconds && Number.isFinite(fields.durationSeconds)) {
    form.append('duration_seconds', String(fields.durationSeconds));
  }
  return apiUpload<TranscriptStatus>(`${base(briefId, meetingId)}/transcripts/audio`, form, options);
}

export function pasteTranscriptApi(
  briefId: string,
  meetingId: string,
  transcriptText: string,
  fields: ConsentFields
): Promise<TranscriptStatus> {
  return apiRequest<TranscriptStatus>(`${base(briefId, meetingId)}/transcripts/paste`, {
    method: 'POST',
    body: JSON.stringify({ ...fields, transcriptText, mode: fields.mode ?? 'auto' }),
  });
}

// ── Live capture: phrases recognised in the browser are streamed in while the meeting runs ──

export interface LiveSegmentPayload {
  /** Client sequence number; re-sending the same seq is a no-op, so failed batches can be retried safely. */
  seq: number;
  text: string;
  /** Seconds since the live session started when this phrase began. */
  startSeconds: number;
  speaker?: string | null;
}

export function startLiveSessionApi(
  briefId: string,
  meetingId: string,
  fields: { consentObtained: boolean; confidentialityAcknowledged: boolean; language: TranscriptLanguage }
): Promise<TranscriptDetail> {
  return apiRequest<TranscriptDetail>(`${base(briefId, meetingId)}/live`, {
    method: 'POST',
    body: JSON.stringify({ ...fields, transcriptionSource: 'browser_speech' }),
  });
}

/** The meeting's open live session (or null) with the server clock, so a reloaded page can resume it. */
export function getLiveSessionStateApi(briefId: string, meetingId: string): Promise<LiveSessionState> {
  return apiRequest<LiveSessionState>(`${base(briefId, meetingId)}/live`);
}

export function appendLiveSegmentsApi(
  briefId: string,
  meetingId: string,
  transcriptId: string,
  segments: LiveSegmentPayload[]
): Promise<TranscriptDetail> {
  return apiRequest<TranscriptDetail>(`${base(briefId, meetingId)}/live/${encodeURIComponent(transcriptId)}/segments`, {
    method: 'POST',
    body: JSON.stringify({ segments }),
  });
}

export function finishLiveSessionApi(
  briefId: string,
  meetingId: string,
  transcriptId: string,
  mode: AnalysisMode = 'auto'
): Promise<TranscriptStatus> {
  return apiRequest<TranscriptStatus>(`${base(briefId, meetingId)}/live/${encodeURIComponent(transcriptId)}/finish`, {
    method: 'POST',
    body: JSON.stringify({ mode }),
  });
}

export function listTranscriptsApi(briefId: string, meetingId: string): Promise<TranscriptStatus[]> {
  return apiRequest<TranscriptStatus[]>(`${base(briefId, meetingId)}/transcripts`);
}

export function getTranscriptDetailApi(
  briefId: string,
  meetingId: string,
  transcriptId: string
): Promise<TranscriptDetail> {
  return apiRequest<TranscriptDetail>(`${base(briefId, meetingId)}/transcripts/${encodeURIComponent(transcriptId)}`);
}

export function getTranscriptStatusApi(
  briefId: string,
  meetingId: string,
  transcriptId: string
): Promise<TranscriptStatus> {
  return apiRequest<TranscriptStatus>(
    `${base(briefId, meetingId)}/transcripts/${encodeURIComponent(transcriptId)}/status`
  );
}

export function retryTranscriptApi(
  briefId: string,
  meetingId: string,
  transcriptId: string,
  file: File | null,
  consentObtained: boolean,
  options: UploadOptions = {}
): Promise<TranscriptStatus> {
  const form = new FormData();
  if (file) form.append('file', file, file.name);
  form.append('consent_obtained', String(consentObtained));
  form.append('mode', 'auto');
  return apiUpload<TranscriptStatus>(
    `${base(briefId, meetingId)}/transcripts/${encodeURIComponent(transcriptId)}/retry`,
    form,
    options
  );
}

export function reanalyzeTranscriptApi(
  briefId: string,
  meetingId: string,
  transcriptId: string,
  mode: AnalysisMode = 'auto'
): Promise<TranscriptStatus> {
  return apiRequest<TranscriptStatus>(
    `${base(briefId, meetingId)}/transcripts/${encodeURIComponent(transcriptId)}/analyze`,
    { method: 'POST', body: JSON.stringify({ mode }) }
  );
}

export function actOnMeetingItemApi(
  briefId: string,
  meetingId: string,
  itemId: string,
  payload: {
    action: MeetingItemAction;
    editedText?: string;
    note?: string;
    requirementId?: string;
    expectedVersion?: number;
  }
): Promise<MeetingItemActionResult> {
  return apiRequest<MeetingItemActionResult>(
    `${base(briefId, meetingId)}/items/${encodeURIComponent(itemId)}/actions`,
    { method: 'POST', body: JSON.stringify(payload) }
  );
}

export function getMeetingItemHistoryApi(
  briefId: string,
  meetingId: string,
  itemId: string
): Promise<MeetingItemEvent[]> {
  return apiRequest<MeetingItemEvent[]>(`${base(briefId, meetingId)}/items/${encodeURIComponent(itemId)}/history`);
}
