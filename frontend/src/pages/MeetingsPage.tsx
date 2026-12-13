import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Calendar,
  Check,
  Clock,
  Copy,
  ExternalLink,
  FileAudio,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  Trash2,
  Users,
  Video,
} from 'lucide-react';
import { MeetingCopilotPanel } from '../components/meetings/MeetingCopilotPanel';
import { GoogleMeetImportPanel } from '../components/meetings/GoogleMeetImportPanel';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { HelpTip } from '../components/ui/HelpTip';
import { useBriefStore } from '../hooks/briefContext';
import {
  cancelBriefMeetingApi,
  createBriefMeetingApi,
  disconnectGoogleApi,
  getGoogleAuthUrlApi,
  getGoogleIntegrationStatusApi,
  listBriefMeetingsApi,
  rescheduleBriefMeetingApi,
  syncBriefMeetingApi,
} from '../services/api';
import { createUploadMeetingApi, getCopilotOverviewApi } from '../services/meetingsApi';
import type { GoogleIntegrationStatus, MeetingAttendee, MeetingItem } from '../types/brief';
import type { MeetingCopilotOverview } from '../types/meetings';
import { STATUS_LABEL, statusTone } from '../components/meetings/meetingLabels';
import { translateNow, useI18n, type TranslationKey } from '../i18n';

const MEETING_STATUS_KEYS: Record<MeetingItem['status'], TranslationKey> = {
  scheduled: 'meetings.statusScheduled',
  rescheduled: 'meetings.statusRescheduled',
  cancelled: 'meetings.statusCancelled',
};

const CONFERENCE_STATUS_KEYS: Record<MeetingItem['conferenceStatus'], TranslationKey> = {
  pending: 'meetings.conferencePending',
  success: 'meetings.conferenceSuccess',
  failure: 'meetings.conferenceFailure',
  unknown: 'meetings.conferenceUnknown',
};

const DURATION_OPTIONS = [15, 30, 45, 60, 90];
const RESCHEDULE_DURATION_OPTIONS = [15, 30, 45, 60];

/** Render a translated template, replacing `{name}` placeholders with React nodes. */
function renderRich(template: string, nodes: Record<string, React.ReactNode>): React.ReactNode[] {
  return template.split(/(\{\w+\})/g).map((part, i) => {
    const match = /^\{(\w+)\}$/.exec(part);
    const node = match && match[1] in nodes ? nodes[match[1]] : part;
    return <React.Fragment key={i}>{node}</React.Fragment>;
  });
}

const TIMEZONES = [
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Australia/Sydney',
];

function defaultLocalDatetimeValue(): string {
  const dt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  dt.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

export function MeetingsPage() {
  const { activeBrief, showToast } = useBriefStore();
  const { t } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();

  const [googleStatus, setGoogleStatus] = useState<GoogleIntegrationStatus | null>(null);
  const [meetings, setMeetings] = useState<MeetingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const detectedTz = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch {
      return 'UTC';
    }
  }, []);

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [title, setTitle] = useState('');
  const [agenda, setAgenda] = useState('');
  const [startLocal, setStartLocal] = useState(defaultLocalDatetimeValue);
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [timezone, setTimezone] = useState(detectedTz);
  const [participantInput, setParticipantInput] = useState('');
  const [attendees, setAttendees] = useState<MeetingAttendee[]>([]);
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<string[]>([]);
  const [selectedScenarioIds, setSelectedScenarioIds] = useState<string[]>([]);

  const [rescheduleId, setRescheduleId] = useState<string | null>(null);
  const [reschedLocal, setReschedLocal] = useState(defaultLocalDatetimeValue);
  const [reschedDuration, setReschedDuration] = useState(30);
  const [reschedTz, setReschedTz] = useState(detectedTz);

  const [copiedMeetingId, setCopiedMeetingId] = useState<string | null>(null);
  const [copilotMeetingId, setCopilotMeetingId] = useState<string | null>(null);
  // Bumped after a Google Meet import so an already open workspace reloads and shows the new transcript.
  const [copilotReload, setCopilotReload] = useState(0);
  const [overview, setOverview] = useState<Record<string, MeetingCopilotOverview>>({});
  const [showUploadForm, setShowUploadForm] = useState(false);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadDate, setUploadDate] = useState('');
  const [uploadDuration, setUploadDuration] = useState('');
  const [uploadNotes, setUploadNotes] = useState('');
  const [creatingUpload, setCreatingUpload] = useState(false);

  const [overviewTick, setOverviewTick] = useState(0);
  const loadOverview = useCallback(() => setOverviewTick((n) => n + 1), []);
  const overviewBriefId = activeBrief?.id ?? null;

  useEffect(() => {
    if (!overviewBriefId) return;
    let cancelled = false;
    getCopilotOverviewApi(overviewBriefId)
      .then((rows) => {
        if (!cancelled) setOverview(Object.fromEntries(rows.map((r) => [r.meetingId, r])));
      })
      .catch(() => {
        if (!cancelled) setOverview({});
      });
    return () => {
      cancelled = true;
    };
  }, [overviewBriefId, overviewTick]);

  // Handle OAuth callback redirect notifications cleanly
  useEffect(() => {
    const gState = searchParams.get('google');
    if (!gState) return;
    if (gState === 'connected') {
      showToast(t('meetings.googleConnected'), 'success');
    } else if (gState === 'error') {
      const reason = searchParams.get('reason') || t('meetings.authIncomplete');
      setErrorMsg(t('meetings.signInErrorWithReason', { reason }));
    }
    const next = new URLSearchParams(searchParams);
    next.delete('google');
    next.delete('reason');
    next.delete('google_meet');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, showToast, t]);

  // Pre-fill question or scenario context from Clarity Loop / Change Tracker
  useEffect(() => {
    const qId = searchParams.get('questionId');
    const scId = searchParams.get('scenarioId');
    if (qId && !selectedQuestionIds.includes(qId)) {
      setSelectedQuestionIds([qId]);
      setShowCreateForm(true);
    }
    if (scId && !selectedScenarioIds.includes(scId)) {
      setSelectedScenarioIds([scId]);
      setShowCreateForm(true);
    }
  }, [searchParams, selectedQuestionIds, selectedScenarioIds]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [st, mtgs] = await Promise.all([
        getGoogleIntegrationStatusApi(),
        activeBrief ? listBriefMeetingsApi(activeBrief.id) : Promise.resolve([]),
      ]);
      setGoogleStatus(st);
      setMeetings(mtgs);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('meetings.loadError'));
    } finally {
      setLoading(false);
    }
  }, [activeBrief, t]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Prepopulate default client email when activeBrief changes
  useEffect(() => {
    if (!activeBrief) return;
    // translateNow: avoid resetting the form (title + attendees) when only the language changes.
    setTitle(translateNow('meetings.defaultMeetingTitle', { project: activeBrief.name }));
    if (activeBrief.clientEmail) {
      setAttendees([{ email: activeBrief.clientEmail, name: activeBrief.clientName }]);
    } else {
      setAttendees([]);
    }
  }, [activeBrief]);

  const handleConnectGoogle = async () => {
    setConnecting(true);
    setErrorMsg(null);
    try {
      const res = await getGoogleAuthUrlApi('/app/meetings');
      window.location.href = res.authUrl;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('meetings.connectError'));
      setConnecting(false);
    }
  };

  const handleDisconnectGoogle = async () => {
    setConnecting(true);
    try {
      await disconnectGoogleApi();
      await loadAll();
      showToast(t('meetings.disconnected'), 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('meetings.disconnectError'), 'error');
    } finally {
      setConnecting(false);
    }
  };

  const addAttendee = () => {
    const raw = participantInput.trim().toLowerCase();
    if (!raw || !raw.includes('@')) {
      showToast(t('meetings.invalidEmail'), 'warning');
      return;
    }
    if (attendees.some((a) => a.email.toLowerCase() === raw)) {
      setParticipantInput('');
      return;
    }
    setAttendees((prev) => [...prev, { email: raw }]);
    setParticipantInput('');
  };

  const handleCreateMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBrief) return;
    setScheduling(true);
    setErrorMsg(null);
    try {
      const isoStart = new Date(startLocal).toISOString();
      const created = await createBriefMeetingApi(activeBrief.id, {
        title: title.trim(),
        agenda: agenda.trim(),
        startTime: isoStart,
        durationMinutes,
        timezone,
        attendees,
        linkedQuestionIds: selectedQuestionIds,
        linkedScenarioIds: selectedScenarioIds,
      });
      setMeetings((prev) => [...prev, created]);
      setShowCreateForm(false);
      setAgenda('');
      setSelectedQuestionIds([]);
      setSelectedScenarioIds([]);
      showToast(
        created.meetUrl
          ? t('meetings.createdWithMeet')
          : t('meetings.createdPendingMeet'),
        'success'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('meetings.scheduleError'));
    } finally {
      setScheduling(false);
    }
  };

  const handleSyncMeeting = async (meeting: MeetingItem) => {
    if (!activeBrief) return;
    setBusyId(meeting.id);
    try {
      const updated = await syncBriefMeetingApi(activeBrief.id, meeting.id);
      setMeetings((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      showToast(
        updated.meetUrl
          ? t('meetings.meetLinkSynced')
          : t('meetings.conferenceStatusToast', {
              status: CONFERENCE_STATUS_KEYS[updated.conferenceStatus]
                ? t(CONFERENCE_STATUS_KEYS[updated.conferenceStatus])
                : updated.conferenceStatus,
            }),
        'info'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('meetings.syncError'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleReschedule = async (meeting: MeetingItem) => {
    if (!activeBrief) return;
    setBusyId(meeting.id);
    try {
      const updated = await rescheduleBriefMeetingApi(activeBrief.id, meeting.id, {
        startTime: new Date(reschedLocal).toISOString(),
        durationMinutes: reschedDuration,
        timezone: reschedTz,
      });
      setMeetings((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      setRescheduleId(null);
      showToast(t('meetings.rescheduled'), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('meetings.rescheduleError'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleCancelMeeting = async (meeting: MeetingItem) => {
    if (!activeBrief) return;
    setBusyId(meeting.id);
    try {
      const updated = await cancelBriefMeetingApi(activeBrief.id, meeting.id);
      setMeetings((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      showToast(t('meetings.cancelled'), 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('meetings.cancelError'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const copyMeetUrl = async (meeting: MeetingItem) => {
    if (!meeting.meetUrl) return;
    try {
      await navigator.clipboard.writeText(meeting.meetUrl);
      setCopiedMeetingId(meeting.id);
      showToast(t('meetings.linkCopied'), 'success');
      window.setTimeout(() => setCopiedMeetingId(null), 1800);
    } catch {
      showToast(t('meetings.copyFailed'), 'warning');
    }
  };

  const handleCreateUploadMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBrief) return;
    setCreatingUpload(true);
    setErrorMsg(null);
    try {
      const minutes = Number(uploadDuration);
      const created = await createUploadMeetingApi(activeBrief.id, {
        title: uploadTitle.trim(),
        meetingDate: uploadDate ? new Date(uploadDate).toISOString() : null,
        durationMinutes: Number.isFinite(minutes) && minutes > 0 ? Math.round(minutes) : null,
        timezone: detectedTz,
        notes: uploadNotes.trim(),
      });
      setMeetings((prev) => [...prev, created]);
      setShowUploadForm(false);
      setUploadTitle('');
      setUploadDate('');
      setUploadDuration('');
      setUploadNotes('');
      setCopilotMeetingId(created.id);
      showToast(t('meetings.wsUploadMeetingCreated'), 'success');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('meetings.wsUploadMeetingError'));
    } finally {
      setCreatingUpload(false);
    }
  };

  // A Google Meet transcript was imported: show its meeting and open the copilot workspace on it.
  const handleMeetImported = (meeting: MeetingItem) => {
    setMeetings((prev) =>
      prev.some((m) => m.id === meeting.id) ? prev.map((m) => (m.id === meeting.id ? meeting : m)) : [...prev, meeting]
    );
    setCopilotMeetingId(meeting.id);
    setCopilotReload((n) => n + 1);
    loadOverview();
  };

  const nowMs = Date.now();
  const calendarMeetings = meetings.filter((m) => m.sourceKind !== 'upload');
  const uploadedMeetings = meetings.filter((m) => m.sourceKind === 'upload' && m.status !== 'cancelled');
  const upcomingMeetings = calendarMeetings.filter(
    (m) => m.status !== 'cancelled' && new Date(m.endTime).getTime() >= nowMs
  );
  const pastMeetings = calendarMeetings.filter(
    (m) => m.status === 'cancelled' || new Date(m.endTime).getTime() < nowMs
  );

  if (!activeBrief) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-[26px] font-semibold text-[#0C0A08]">{t('meetings.title')}</h1>
            <HelpTip term={t('meetings.helpTerm')} explanation={t('meetings.helpExplanation')} />
          </div>
          <p className="text-[14px] text-[#6D6C6B] mt-1">
            {renderRich(t('meetings.subtitle'), {
              project: <strong className="text-[#0C0A08]">{activeBrief.name}</strong>,
            })}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            leftIcon={<FileAudio className="h-4 w-4" />}
            onClick={() => setShowUploadForm((v) => !v)}
          >
            {t('meetings.wsAddRecording')}
          </Button>
          <Button
            variant="lime"
            leftIcon={<Plus className="h-4 w-4" />}
            disabled={!googleStatus?.connected}
            onClick={() => setShowCreateForm((v) => !v)}
          >
            {t('meetings.scheduleMeeting')}
          </Button>
        </div>
      </div>

      {showUploadForm && (
        <Card padding="lg" className="space-y-4">
          <div>
            <h2 className="text-[16.5px] font-semibold text-[#0C0A08]">{t('meetings.wsUploadMeetingTitle')}</h2>
            <p className="text-[13px] text-[#6D6C6B] mt-0.5">{t('meetings.wsUploadMeetingHint')}</p>
          </div>
          <form onSubmit={handleCreateUploadMeeting} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label htmlFor="upl-title" className="block text-[12.5px] font-semibold text-[#0C0A08] mb-1">
                  {t('meetings.labelMeetingTitle')}
                </label>
                <input
                  id="upl-title"
                  type="text"
                  value={uploadTitle}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-white border border-[#D2CECB] text-[13.5px]"
                  minLength={2}
                  required
                />
              </div>
              <div>
                <label htmlFor="upl-date" className="block text-[12.5px] font-semibold text-[#0C0A08] mb-1">
                  {t('meetings.wsLabelDateOptional')}
                </label>
                <input
                  id="upl-date"
                  type="datetime-local"
                  value={uploadDate}
                  onChange={(e) => setUploadDate(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-white border border-[#D2CECB] text-[13px]"
                />
              </div>
              <div>
                <label htmlFor="upl-dur" className="block text-[12.5px] font-semibold text-[#0C0A08] mb-1">
                  {t('meetings.wsLabelDurationOptional')}
                </label>
                <input
                  id="upl-dur"
                  type="number"
                  min={1}
                  max={600}
                  value={uploadDuration}
                  onChange={(e) => setUploadDuration(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-white border border-[#D2CECB] text-[13px]"
                />
              </div>
            </div>
            <div>
              <label htmlFor="upl-notes" className="block text-[12.5px] font-semibold text-[#0C0A08] mb-1">
                {t('meetings.wsLabelNotes')}
              </label>
              <textarea
                id="upl-notes"
                rows={2}
                value={uploadNotes}
                onChange={(e) => setUploadNotes(e.target.value)}
                className="w-full p-3 rounded-lg bg-white border border-[#D2CECB] text-[13px]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setShowUploadForm(false)}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" variant="lime" disabled={creatingUpload || uploadTitle.trim().length < 2}>
                {creatingUpload ? t('meetings.wsCreating') : t('meetings.wsCreateUploadMeeting')}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {errorMsg && (
        <div className="rounded-lg bg-[#FBEEED] border border-[#F2C6C4] px-4 py-3 text-[13px] text-[#A83834] flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Google Calendar Integration Card */}
      <Card padding="lg" className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-lg bg-[#1A1919] text-[#EEECE8] flex items-center justify-center shrink-0">
              <Video className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[16px] font-semibold text-[#0C0A08]">
                  {t('meetings.integrationTitle')}
                </h2>
                {loading ? (
                  <Badge tone="neutral">{t('meetings.checking')}</Badge>
                ) : googleStatus?.connected ? (
                  <Badge tone="success" dot>
                    {t('meetings.connectedAs', { email: googleStatus.googleEmail || t('meetings.authorized') })}
                  </Badge>
                ) : googleStatus?.status === 'error' ? (
                  <Badge tone="error" dot>
                    {t('meetings.reconnectNeeded', {
                      email: googleStatus.googleEmail || t('meetings.permissionIncomplete'),
                    })}
                  </Badge>
                ) : googleStatus?.configured ? (
                  <Badge tone="warning" dot>
                    {t('common.statusNotConnected')}
                  </Badge>
                ) : (
                  <Badge tone="error" dot>
                    {t('meetings.credentialsNotConfigured')}
                  </Badge>
                )}
              </div>
              <p className="text-[13px] text-[#6D6C6B] mt-1">
                {googleStatus?.message || t('meetings.checkingStatus')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {googleStatus?.connected ? (
              <Button
                variant="secondary"
                size="sm"
                disabled={connecting}
                onClick={() => void handleDisconnectGoogle()}
              >
                {t('meetings.disconnectGoogle')}
              </Button>
            ) : (
              <Button
                variant="primary"
                size="sm"
                disabled={connecting || !googleStatus?.configured}
                leftIcon={
                  connecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Calendar className="h-4 w-4" />
                }
                onClick={() => void handleConnectGoogle()}
              >
                {t('meetings.connectGoogle')}
              </Button>
            )}
          </div>
        </div>

        {googleStatus && !googleStatus.configured && (
          <div className="rounded-lg bg-[#FFFBEB] border border-[#FDE68A] p-3.5 text-[12.5px] text-[#78350F] space-y-1">
            <div className="font-semibold">{t('meetings.oauthSetupTitle')}</div>
            <p>
              {renderRich(t('meetings.oauthSetupBody'), {
                clientId: <code>GOOGLE_CLIENT_ID</code>,
                clientSecret: <code>GOOGLE_CLIENT_SECRET</code>,
                envFile: <code>backend/.env</code>, // i18n-ignore (file path)
                redirectUri: <code className="font-mono">{googleStatus.redirectUri}</code>,
              })}
            </p>
          </div>
        )}
      </Card>

      <GoogleMeetImportPanel
        key={activeBrief.id}
        briefId={activeBrief.id}
        meetings={meetings}
        onImported={handleMeetImported}
        onOpenMeeting={setCopilotMeetingId}
      />

      {/* Schedule Meeting Form */}
      {showCreateForm && (
        <Card padding="lg" className="!border-[#1A1919]/45 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[16.5px] font-semibold text-[#0C0A08]">{t('meetings.scheduleFormTitle')}</h2>
            <Badge tone="neutral">{t('meetings.scheduleFormBadge')}</Badge>
          </div>

          <form onSubmit={handleCreateMeeting} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="mtg-title" className="block text-[12.5px] font-semibold text-[#0C0A08] mb-1">
                  {t('meetings.labelMeetingTitle')}
                </label>
                <input
                  id="mtg-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-white border border-[#D2CECB] text-[13.5px]"
                  required
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label htmlFor="mtg-start" className="block text-[12.5px] font-semibold text-[#0C0A08] mb-1">
                    {t('meetings.labelDateTime')}
                  </label>
                  <input
                    id="mtg-start"
                    type="datetime-local"
                    value={startLocal}
                    onChange={(e) => setStartLocal(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-white border border-[#D2CECB] text-[13px]"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="mtg-dur" className="block text-[12.5px] font-semibold text-[#0C0A08] mb-1">
                    {t('meetings.labelDuration')}
                  </label>
                  <select
                    id="mtg-dur"
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(Number(e.target.value))}
                    className="w-full h-10 px-2.5 rounded-lg bg-white border border-[#D2CECB] text-[13px]"
                  >
                    {DURATION_OPTIONS.map((mins) => (
                      <option key={mins} value={mins}>
                        {t('common.minutes', { count: mins })}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="mtg-tz" className="block text-[12.5px] font-semibold text-[#0C0A08] mb-1">
                  {t('meetings.labelTimezone')}
                </label>
                <select
                  id="mtg-tz"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-white border border-[#D2CECB] text-[13px]"
                >
                  {!TIMEZONES.includes(detectedTz) && <option value={detectedTz}>{detectedTz}</option>}
                  {TIMEZONES.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[12.5px] font-semibold text-[#0C0A08] mb-1">
                  {t('meetings.labelParticipants')}
                </label>
                <div className="flex gap-2">
                  <input
                    type="email"
                    value={participantInput}
                    onChange={(e) => setParticipantInput(e.target.value)}
                    placeholder="client@company.com" // i18n-ignore (example email)
                    className="flex-1 h-10 px-3 rounded-lg bg-white border border-[#D2CECB] text-[13px]"
                  />
                  <Button type="button" variant="secondary" size="sm" onClick={addAttendee}>
                    {t('common.add')}
                  </Button>
                </div>
                {attendees.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {attendees.map((att) => (
                      <span
                        key={att.email}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#F4F2F0] border border-[#D2CECB] px-2.5 py-0.5 text-[12px]"
                      >
                        <span>{att.name ? `${att.name} (${att.email})` : att.email}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setAttendees((prev) => prev.filter((x) => x.email !== att.email))
                          }
                          className="text-[#6D6C6B] hover:text-[#D9534F] cursor-pointer"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div>
              <label htmlFor="mtg-agenda" className="block text-[12.5px] font-semibold text-[#0C0A08] mb-1">
                {t('meetings.labelAgenda')}
              </label>
              <textarea
                id="mtg-agenda"
                rows={3}
                value={agenda}
                onChange={(e) => setAgenda(e.target.value)}
                placeholder={t('meetings.agendaPlaceholder')}
                className="w-full p-3 rounded-lg bg-white border border-[#D2CECB] text-[13px]"
              />
            </div>

            {/* Link unresolved questions or scope change scenarios */}
            {(activeBrief.questions.length > 0 || activeBrief.scenarios.length > 0) && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#E5E2DF]">
                {activeBrief.questions.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[12px] font-semibold text-[#0C0A08]">
                      {t('meetings.linkQuestions')}
                    </div>
                    <div className="max-h-36 overflow-y-auto space-y-1 rounded-lg bg-[#F4F2F0] border border-[#E5E2DF] p-2.5">
                      {activeBrief.questions.map((q) => (
                        <label key={q.id} className="flex items-start gap-2 text-[12px] text-[#4B4947] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedQuestionIds.includes(q.id)}
                            onChange={(e) =>
                              setSelectedQuestionIds((prev) =>
                                e.target.checked ? [...prev, q.id] : prev.filter((id) => id !== q.id)
                              )
                            }
                            className="mt-0.5 accent-[#1A1919]"
                          />
                          <span>{q.question}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                {activeBrief.scenarios.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[12px] font-semibold text-[#0C0A08]">
                      {t('meetings.linkScenarios')}
                    </div>
                    <div className="max-h-36 overflow-y-auto space-y-1 rounded-lg bg-[#F4F2F0] border border-[#E5E2DF] p-2.5">
                      {activeBrief.scenarios.map((sc) => (
                        <label key={sc.id} className="flex items-start gap-2 text-[12px] text-[#4B4947] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedScenarioIds.includes(sc.id)}
                            onChange={(e) =>
                              setSelectedScenarioIds((prev) =>
                                e.target.checked ? [...prev, sc.id] : prev.filter((id) => id !== sc.id)
                              )
                            }
                            className="mt-0.5 accent-[#1A1919]"
                          />
                          <span>{sc.title}</span>
                        </label>
                      ))}
                    </div>
                    <p className="text-[11px] text-[#6D6C6B]">
                      {t('meetings.scopeApprovalNote')}
                    </p>
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setShowCreateForm(false)}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" variant="lime" disabled={scheduling}>
                {scheduling ? t('meetings.creatingEvent') : t('meetings.createInvite')}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Meetings created from uploaded recordings / transcripts */}
      {uploadedMeetings.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-[17px] font-semibold text-[#0C0A08] flex items-center gap-2">
            <FileAudio className="h-4 w-4 text-[#0C0A08]" />
            {t('meetings.wsUploadedHeading', { count: uploadedMeetings.length })}
          </h2>
          <div className="space-y-3">
            {uploadedMeetings.map((mtg) => (
              <MeetingCard
                key={mtg.id}
                meeting={mtg}
                briefId={activeBrief.id}
                overview={overview[mtg.id]}
                onCopilotChanged={loadOverview}
                copilotOpen={copilotMeetingId === mtg.id}
                copilotReloadKey={copilotReload}
                onToggleCopilot={() => setCopilotMeetingId((prev) => (prev === mtg.id ? null : mtg.id))}
                busy={busyId === mtg.id}
                copied={false}
                isRescheduling={false}
                reschedLocal={reschedLocal}
                reschedDuration={reschedDuration}
                reschedTz={reschedTz}
                detectedTz={detectedTz}
                onReschedLocalChange={setReschedLocal}
                onReschedDurationChange={setReschedDuration}
                onReschedTzChange={setReschedTz}
                onOpenReschedule={() => {}}
                onCloseReschedule={() => {}}
                onConfirmReschedule={() => {}}
                onSync={() => {}}
                onCopy={() => {}}
                onCancel={() => void handleCancelMeeting(mtg)}
              />
            ))}
          </div>
        </section>
      )}

      {/* Upcoming Meetings */}
      <section className="space-y-3">
        <h2 className="text-[17px] font-semibold text-[#0C0A08] flex items-center gap-2">
          <Clock className="h-4 w-4 text-[#0C0A08]" />
          {t('meetings.upcomingHeading', { count: upcomingMeetings.length })}
        </h2>

        {upcomingMeetings.length === 0 ? (
          <EmptyState
            icon={<Calendar className="h-5 w-5" />}
            title={t('meetings.emptyUpcomingTitle')}
            description={
              googleStatus?.connected
                ? t('meetings.emptyUpcomingConnected')
                : t('meetings.emptyUpcomingDisconnected')
            }
          />
        ) : (
          <div className="space-y-3">
            {upcomingMeetings.map((mtg) => (
              <MeetingCard
                key={mtg.id}
                meeting={mtg}
                briefId={activeBrief.id}
                overview={overview[mtg.id]}
                onCopilotChanged={loadOverview}
                copilotOpen={copilotMeetingId === mtg.id}
                copilotReloadKey={copilotReload}
                onToggleCopilot={() =>
                  setCopilotMeetingId((prev) => (prev === mtg.id ? null : mtg.id))
                }
                busy={busyId === mtg.id}
                copied={copiedMeetingId === mtg.id}
                isRescheduling={rescheduleId === mtg.id}
                reschedLocal={reschedLocal}
                reschedDuration={reschedDuration}
                reschedTz={reschedTz}
                detectedTz={detectedTz}
                onReschedLocalChange={setReschedLocal}
                onReschedDurationChange={setReschedDuration}
                onReschedTzChange={setReschedTz}
                onOpenReschedule={() => {
                  setRescheduleId(mtg.id);
                  setReschedDuration(mtg.durationMinutes);
                  setReschedTz(mtg.timezone || detectedTz);
                }}
                onCloseReschedule={() => setRescheduleId(null)}
                onConfirmReschedule={() => void handleReschedule(mtg)}
                onSync={() => void handleSyncMeeting(mtg)}
                onCopy={() => void copyMeetUrl(mtg)}
                onCancel={() => void handleCancelMeeting(mtg)}
              />
            ))}
          </div>
        )}
      </section>

      {/* Past & Cancelled Meetings */}
      {pastMeetings.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-[17px] font-semibold text-[#0C0A08]">
            {t('meetings.pastHeading', { count: pastMeetings.length })}
          </h2>
          <div className="space-y-3 opacity-85">
            {pastMeetings.map((mtg) => (
              <MeetingCard
                key={mtg.id}
                meeting={mtg}
                briefId={activeBrief.id}
                overview={overview[mtg.id]}
                onCopilotChanged={loadOverview}
                copilotOpen={copilotMeetingId === mtg.id}
                copilotReloadKey={copilotReload}
                onToggleCopilot={() =>
                  setCopilotMeetingId((prev) => (prev === mtg.id ? null : mtg.id))
                }
                busy={busyId === mtg.id}
                copied={copiedMeetingId === mtg.id}
                isRescheduling={false}
                reschedLocal={reschedLocal}
                reschedDuration={reschedDuration}
                reschedTz={reschedTz}
                detectedTz={detectedTz}
                onReschedLocalChange={setReschedLocal}
                onReschedDurationChange={setReschedDuration}
                onReschedTzChange={setReschedTz}
                onOpenReschedule={() => {}}
                onCloseReschedule={() => {}}
                onConfirmReschedule={() => {}}
                onSync={() => void handleSyncMeeting(mtg)}
                onCopy={() => void copyMeetUrl(mtg)}
                onCancel={() => void handleCancelMeeting(mtg)}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

interface MeetingCardProps {
  meeting: MeetingItem;
  briefId: string;
  overview?: MeetingCopilotOverview;
  onCopilotChanged: () => void;
  copilotOpen: boolean;
  /** Changing it remounts the open copilot workspace (fresh transcript list). */
  copilotReloadKey?: number;
  onToggleCopilot: () => void;
  busy: boolean;
  copied: boolean;
  isRescheduling: boolean;
  reschedLocal: string;
  reschedDuration: number;
  reschedTz: string;
  detectedTz: string;
  onReschedLocalChange: (v: string) => void;
  onReschedDurationChange: (v: number) => void;
  onReschedTzChange: (v: string) => void;
  onOpenReschedule: () => void;
  onCloseReschedule: () => void;
  onConfirmReschedule: () => void;
  onSync: () => void;
  onCopy: () => void;
  onCancel: () => void;
}

function MeetingCard({
  meeting,
  briefId,
  overview,
  onCopilotChanged,
  copilotOpen,
  copilotReloadKey = 0,
  onToggleCopilot,
  busy,
  copied,
  isRescheduling,
  reschedLocal,
  reschedDuration,
  reschedTz,
  detectedTz,
  onReschedLocalChange,
  onReschedDurationChange,
  onReschedTzChange,
  onOpenReschedule,
  onCloseReschedule,
  onConfirmReschedule,
  onSync,
  onCopy,
  onCancel,
}: MeetingCardProps) {
  const { t, formatDate } = useI18n();
  const isUpload = meeting.sourceKind === 'upload';
  const startLabel = meeting.startTime
    ? formatDate(meeting.startTime, { dateStyle: 'medium', timeStyle: 'short' })
    : t('meetings.wsDateUnknown');
  const latest = overview?.latest ?? null;
  const statusKey = MEETING_STATUS_KEYS[meeting.status];
  const conferenceKey = CONFERENCE_STATUS_KEYS[meeting.conferenceStatus];
  const isCancelled = meeting.status === 'cancelled';

  return (
    <Card padding="md" className="space-y-3">
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            {isUpload ? (
              <Badge tone="neutral">{t('meetings.wsSourceUpload')}</Badge>
            ) : (
              <>
                <Badge
                  tone={
                    isCancelled
                      ? 'error'
                      : meeting.status === 'rescheduled'
                      ? 'warning'
                      : 'success'
                  }
                  dot
                >
                  {statusKey ? t(statusKey) : meeting.status}
                </Badge>
                <Badge tone={meeting.meetUrl ? 'lime' : 'neutral'}>
                  {meeting.meetUrl
                    ? t('meetings.meetReady')
                    : t('meetings.conferenceLabel', {
                        status: conferenceKey ? t(conferenceKey) : meeting.conferenceStatus,
                      })}
                </Badge>
              </>
            )}
            {latest && (
              <Badge tone={statusTone(latest.processingStatus)} dot>
                {t(STATUS_LABEL[latest.processingStatus])}
              </Badge>
            )}
            {overview && overview.pendingReviewCount > 0 && (
              <Badge tone="warning">{t('meetings.wsOverviewPending', { count: overview.pendingReviewCount })}</Badge>
            )}
            <span className="text-[12px] text-[#6D6C6B]">
              {startLabel}
              {meeting.durationMinutes > 0 ? ` · ${t('common.minutes', { count: meeting.durationMinutes })}` : ''}
              {meeting.startTime ? ` (${meeting.timezone})` : ''}
            </span>
          </div>

          <h3 className="text-[16px] font-semibold text-[#0C0A08]">{meeting.title}</h3>
          {meeting.agenda && (
            <p className="text-[13px] text-[#4B4947] whitespace-pre-wrap">{meeting.agenda}</p>
          )}

          {meeting.attendees.length > 0 && (
            <div className="flex items-center gap-1.5 text-[12px] text-[#6D6C6B] pt-0.5">
              <Users className="h-3.5 w-3.5 text-[#0C0A08]" />
              <span>{meeting.attendees.map((a) => a.email).join(', ')}</span>
            </div>
          )}
        </div>

        {!isCancelled && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isUpload ? null : meeting.meetUrl ? (
              <>
                <a
                  href={meeting.meetUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1A1919] px-3.5 py-2 text-[12.5px] font-semibold text-white hover:bg-[#2E2C2A] transition-colors"
                >
                  <Video className="h-3.5 w-3.5 text-[#E4F222]" />
                  <span>{t('meetings.joinMeet')}</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
                <Button
                  size="sm"
                  variant="secondary"
                  leftIcon={copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  onClick={onCopy}
                >
                  {copied ? t('common.copied') : t('common.copyLink')}
                </Button>
              </>
            ) : (
              <Button
                size="sm"
                variant="secondary"
                disabled={busy}
                leftIcon={<RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />}
                onClick={onSync}
              >
                {t('meetings.syncMeetLink')}
              </Button>
            )}

            <Button
              size="sm"
              variant={copilotOpen ? 'primary' : 'secondary'}
              leftIcon={<MessageSquare className="h-3.5 w-3.5" />}
              onClick={onToggleCopilot}
            >
              {copilotOpen ? t('meetings.wsCloseWorkspace') : t('meetings.wsOpenWorkspace')}
            </Button>
            {!isUpload && (
              <Button size="sm" variant="ghost" disabled={busy} onClick={onOpenReschedule}>
                {t('meetings.reschedule')}
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              leftIcon={<Trash2 className="h-3.5 w-3.5 text-[#D9534F]" />}
              onClick={onCancel}
            >
              {t('common.cancel')}
            </Button>
          </div>
        )}
      </div>

      {isRescheduling && (
        <div className="rounded-lg bg-[#F4F2F0] border border-[#D2CECB] p-3.5 flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-[11.5px] font-semibold text-[#0C0A08] mb-1">{t('meetings.newDateTime')}</label>
            <input
              type="datetime-local"
              value={reschedLocal}
              onChange={(e) => onReschedLocalChange(e.target.value)}
              className="h-9 px-2.5 rounded-lg bg-white border border-[#D2CECB] text-[12.5px]"
            />
          </div>
          <div>
            <label className="block text-[11.5px] font-semibold text-[#0C0A08] mb-1">{t('meetings.labelDuration')}</label>
            <select
              value={reschedDuration}
              onChange={(e) => onReschedDurationChange(Number(e.target.value))}
              className="h-9 px-2.5 rounded-lg bg-white border border-[#D2CECB] text-[12.5px]"
            >
              {RESCHEDULE_DURATION_OPTIONS.map((mins) => (
                <option key={mins} value={mins}>
                  {t('common.minutes', { count: mins })}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11.5px] font-semibold text-[#0C0A08] mb-1">{t('meetings.labelTimezone')}</label>
            <select
              value={reschedTz}
              onChange={(e) => onReschedTzChange(e.target.value)}
              className="h-9 px-2.5 rounded-lg bg-white border border-[#D2CECB] text-[12.5px]"
            >
              {!TIMEZONES.includes(detectedTz) && <option value={detectedTz}>{detectedTz}</option>}
              {TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>
          <Button size="sm" variant="primary" disabled={busy} onClick={onConfirmReschedule}>
            {t('meetings.saveReschedule')}
          </Button>
          <Button size="sm" variant="ghost" onClick={onCloseReschedule}>
            {t('common.close')}
          </Button>
        </div>
      )}

      {copilotOpen && (
        <MeetingCopilotPanel
          key={copilotReloadKey}
          briefId={briefId}
          meetingId={meeting.id}
          onChanged={onCopilotChanged}
        />
      )}
    </Card>
  );
}
