/** Google Meet transcript import (read-only Meet REST API, opt-in scope). */
import type { MeetingItem } from './brief';
import type { TranscriptStatus } from './meetings';

export interface GoogleMeetStatus {
  configured: boolean;
  connected: boolean;
  googleEmail?: string | null;
  /** True when the Google grant includes the read-only Google Meet scope. */
  meetScopeGranted: boolean;
  status: 'unconfigured' | 'disconnected' | 'connected' | 'error';
}

export type GoogleMeetTranscriptState = 'STARTED' | 'ENDED' | 'FILE_GENERATED' | 'STATE_UNSPECIFIED' | string;

export interface GoogleMeetTranscript {
  /** Resource name: conferenceRecords/{c}/transcripts/{t} */
  name: string;
  state: GoogleMeetTranscriptState;
  startTime?: string | null;
  endTime?: string | null;
  importable: boolean;
  imported: boolean;
  importedMeetingId?: string | null;
  importedTranscriptId?: string | null;
}

export interface GoogleMeetConference {
  /** Resource name: conferenceRecords/{c} */
  name: string;
  startTime?: string | null;
  endTime?: string | null;
  meetingCode?: string | null;
  /** Calendar meeting of this project whose Meet link has the same meeting code. */
  matchedMeetingId?: string | null;
  transcripts: GoogleMeetTranscript[];
}

export interface GoogleMeetConferenceList {
  conferences: GoogleMeetConference[];
  nextPageToken?: string | null;
  filteredByMeetingCode?: string | null;
}

export interface ImportGoogleMeetTranscriptPayload {
  transcriptName: string;
  meetingId?: string | null;
  title?: string | null;
  consentObtained: boolean;
  confidentialityAcknowledged: boolean;
  mode?: 'auto' | 'demo' | 'gemini';
}

export interface ImportGoogleMeetTranscriptResult {
  meeting: MeetingItem;
  transcript: TranscriptStatus;
  entryCount: number;
  speakerCount: number;
  timestampedCount: number;
}
