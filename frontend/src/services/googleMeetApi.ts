/** Google Meet transcript import API (read-only Meet REST API; tokens never reach the browser). */
import { apiRequest } from './api';
import type {
  GoogleMeetConferenceList,
  GoogleMeetStatus,
  ImportGoogleMeetTranscriptPayload,
  ImportGoogleMeetTranscriptResult,
} from '../types/googleMeet';

export function getGoogleMeetStatusApi(): Promise<GoogleMeetStatus> {
  return apiRequest<GoogleMeetStatus>('/api/integrations/google/meet/status');
}

/** Google consent URL that adds the read-only Meet scope on top of the calendar scopes (incremental consent). */
export function getGoogleMeetAuthUrlApi(redirectAfter = '/app/meetings'): Promise<{ authUrl: string; state: string }> {
  const qs = new URLSearchParams({ redirect_after: redirectAfter, feature: 'meet_transcripts' });
  return apiRequest<{ authUrl: string; state: string }>(`/api/integrations/google/auth-url?${qs.toString()}`);
}

export function listGoogleMeetConferencesApi(
  briefId: string,
  options: { meetingId?: string | null; pageToken?: string | null } = {}
): Promise<GoogleMeetConferenceList> {
  const qs = new URLSearchParams();
  if (options.meetingId) qs.set('meeting_id', options.meetingId);
  if (options.pageToken) qs.set('page_token', options.pageToken);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiRequest<GoogleMeetConferenceList>(
    `/api/briefs/${encodeURIComponent(briefId)}/google-meet/conferences${suffix}`
  );
}

export function importGoogleMeetTranscriptApi(
  briefId: string,
  payload: ImportGoogleMeetTranscriptPayload
): Promise<ImportGoogleMeetTranscriptResult> {
  return apiRequest<ImportGoogleMeetTranscriptResult>(
    `/api/briefs/${encodeURIComponent(briefId)}/google-meet/import`,
    { method: 'POST', body: JSON.stringify({ mode: 'auto', ...payload }) }
  );
}
