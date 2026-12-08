import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Calendar,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  Trash2,
  Users,
  Video,
} from 'lucide-react';
import { MeetingCopilotPanel } from '../components/meetings/MeetingCopilotPanel';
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
import type { GoogleIntegrationStatus, MeetingAttendee, MeetingItem } from '../types/brief';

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

  // Handle OAuth callback redirect notifications cleanly
  useEffect(() => {
    const gState = searchParams.get('google');
    if (!gState) return;
    if (gState === 'connected') {
      showToast('Google Calendar & Google Meet connected successfully.', 'success');
    } else if (gState === 'error') {
      const reason = searchParams.get('reason') || 'Authorization did not complete.';
      setErrorMsg(`Google Calendar sign-in error: ${reason}`);
    }
    const next = new URLSearchParams(searchParams);
    next.delete('google');
    next.delete('reason');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, showToast]);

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
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load meeting details.');
    } finally {
      setLoading(false);
    }
  }, [activeBrief]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Prepopulate default client email when activeBrief changes
  useEffect(() => {
    if (!activeBrief) return;
    setTitle(`Project Clarification Call — ${activeBrief.name}`);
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
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start Google Calendar sign-in.');
      setConnecting(false);
    }
  };

  const handleDisconnectGoogle = async () => {
    setConnecting(true);
    try {
      await disconnectGoogleApi();
      await loadAll();
      showToast('Disconnected Google Calendar & Meet.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not disconnect Google Calendar.', 'error');
    } finally {
      setConnecting(false);
    }
  };

  const addAttendee = () => {
    const raw = participantInput.trim().toLowerCase();
    if (!raw || !raw.includes('@')) {
      showToast('Enter a valid participant email address.', 'warning');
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
          ? 'Google Calendar invite sent & Google Meet room created.'
          : 'Google Calendar event created (Meet conference link provisioning).',
        'success'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to schedule Google Meet.');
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
        updated.meetUrl ? 'Google Meet link synced.' : `Conference status: ${updated.conferenceStatus}.`,
        'info'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to sync meeting.', 'error');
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
      showToast('Meeting rescheduled and calendar attendees notified.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to reschedule meeting.', 'error');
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
      showToast('Meeting cancelled on Google Calendar.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to cancel meeting.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const copyMeetUrl = async (meeting: MeetingItem) => {
    if (!meeting.meetUrl) return;
    try {
      await navigator.clipboard.writeText(meeting.meetUrl);
      setCopiedMeetingId(meeting.id);
      showToast('Google Meet link copied.', 'success');
      window.setTimeout(() => setCopiedMeetingId(null), 1800);
    } catch {
      showToast('Could not copy automatically.', 'warning');
    }
  };

  const nowMs = Date.now();
  const upcomingMeetings = meetings.filter(
    (m) => m.status !== 'cancelled' && new Date(m.endTime).getTime() >= nowMs
  );
  const pastMeetings = meetings.filter(
    (m) => m.status === 'cancelled' || new Date(m.endTime).getTime() < nowMs
  );

  if (!activeBrief) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-[26px] font-semibold text-[#171b3c]">Meetings</h1>
            <HelpTip
              term="Google Calendar & Meet"
              explanation="Schedule real Google Calendar invites with automatic Google Meet video links tied to unresolved questions and scope discussions."
            />
          </div>
          <p className="text-[14px] text-[#66708f] mt-1">
            Schedule clarification and scope review calls for <strong className="text-[#171b3c]">{activeBrief.name}</strong> with real Google Calendar events and Google Meet links.
          </p>
        </div>

        <Button
          variant="lime"
          leftIcon={<Plus className="h-4 w-4" />}
          disabled={!googleStatus?.connected}
          onClick={() => setShowCreateForm((v) => !v)}
        >
          Schedule Meeting
        </Button>
      </div>

      {errorMsg && (
        <div className="rounded-xl bg-[#FBEEED] border border-[#F2C6C4] px-4 py-3 text-[13px] text-[#A83834] flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Google Calendar Integration Card */}
      <Card padding="lg" className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-[#26264f] to-[#5148a9] text-[#dcd7ff] flex items-center justify-center shrink-0 shadow-[0_6px_16px_rgba(81,72,169,0.22)]">
              <Video className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[16px] font-semibold text-[#171b3c]">
                  Google Calendar &amp; Google Meet
                </h2>
                {loading ? (
                  <Badge tone="neutral">Checking...</Badge>
                ) : googleStatus?.connected ? (
                  <Badge tone="success" dot>
                    Connected ({googleStatus.googleEmail || 'Authorized'})
                  </Badge>
                ) : googleStatus?.status === 'error' ? (
                  <Badge tone="error" dot>
                    Reconnect Needed ({googleStatus.googleEmail || 'Permission Incomplete'})
                  </Badge>
                ) : googleStatus?.configured ? (
                  <Badge tone="warning" dot>
                    Not Connected
                  </Badge>
                ) : (
                  <Badge tone="error" dot>
                    Credentials Not Configured
                  </Badge>
                )}
              </div>
              <p className="text-[13px] text-[#66708f] mt-1">
                {googleStatus?.message || 'Checking Google Workspace integration status...'}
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
                Disconnect Google Calendar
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
                Connect Google Calendar
              </Button>
            )}
          </div>
        </div>

        {googleStatus && !googleStatus.configured && (
          <div className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] p-3.5 text-[12.5px] text-[#78350F] space-y-1">
            <div className="font-semibold">Google Cloud OAuth Setup Needed</div>
            <p>
              To create real Google Calendar invites and Google Meet conference URLs, set{' '}
              <code>GOOGLE_CLIENT_ID</code> and <code>GOOGLE_CLIENT_SECRET</code> in <code>backend/.env</code>{' '}
              and add Authorized Redirect URI: <code className="font-mono">{googleStatus.redirectUri}</code>.
            </p>
          </div>
        )}
      </Card>

      {/* Schedule Meeting Form */}
      {showCreateForm && (
        <Card padding="lg" className="!border-[#7769d8]/45 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[16.5px] font-semibold text-[#171b3c]">Schedule Project Meeting</h2>
            <Badge tone="neutral">Creates Real Google Meet &amp; Sends Invites</Badge>
          </div>

          <form onSubmit={handleCreateMeeting} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="mtg-title" className="block text-[12.5px] font-semibold text-[#171b3c] mb-1">
                  Meeting Title *
                </label>
                <input
                  id="mtg-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13.5px]"
                  required
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label htmlFor="mtg-start" className="block text-[12.5px] font-semibold text-[#171b3c] mb-1">
                    Date &amp; Time *
                  </label>
                  <input
                    id="mtg-start"
                    type="datetime-local"
                    value={startLocal}
                    onChange={(e) => setStartLocal(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px]"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="mtg-dur" className="block text-[12.5px] font-semibold text-[#171b3c] mb-1">
                    Duration
                  </label>
                  <select
                    id="mtg-dur"
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(Number(e.target.value))}
                    className="w-full h-10 px-2.5 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px]"
                  >
                    <option value={15}>15 min</option>
                    <option value={30}>30 min</option>
                    <option value={45}>45 min</option>
                    <option value={60}>60 min</option>
                    <option value={90}>90 min</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="mtg-tz" className="block text-[12.5px] font-semibold text-[#171b3c] mb-1">
                  Time Zone
                </label>
                <select
                  id="mtg-tz"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px]"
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
                <label className="block text-[12.5px] font-semibold text-[#171b3c] mb-1">
                  Participants
                </label>
                <div className="flex gap-2">
                  <input
                    type="email"
                    value={participantInput}
                    onChange={(e) => setParticipantInput(e.target.value)}
                    placeholder="client@company.com"
                    className="flex-1 h-10 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px]"
                  />
                  <Button type="button" variant="secondary" size="sm" onClick={addAttendee}>
                    Add
                  </Button>
                </div>
                {attendees.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {attendees.map((att) => (
                      <span
                        key={att.email}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#eef1ff] border border-[#d6dbf3] px-2.5 py-0.5 text-[12px]"
                      >
                        <span>{att.name ? `${att.name} (${att.email})` : att.email}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setAttendees((prev) => prev.filter((x) => x.email !== att.email))
                          }
                          className="text-[#66708f] hover:text-[#D9534F] cursor-pointer"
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
              <label htmlFor="mtg-agenda" className="block text-[12.5px] font-semibold text-[#171b3c] mb-1">
                Agenda
              </label>
              <textarea
                id="mtg-agenda"
                rows={3}
                value={agenda}
                onChange={(e) => setAgenda(e.target.value)}
                placeholder="Topics to cover, unresolved requirements, or scope decisions to align on..."
                className="w-full p-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px]"
              />
            </div>

            {/* Link unresolved questions or scope change scenarios */}
            {(activeBrief.questions.length > 0 || activeBrief.scenarios.length > 0) && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#e6e9f7]">
                {activeBrief.questions.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[12px] font-semibold text-[#171b3c]">
                      Link Open Questions
                    </div>
                    <div className="max-h-36 overflow-y-auto space-y-1 rounded-xl bg-[#f4f6ff]/70 border border-[#e6e9f7] p-2.5">
                      {activeBrief.questions.map((q) => (
                        <label key={q.id} className="flex items-start gap-2 text-[12px] text-[#414b70] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedQuestionIds.includes(q.id)}
                            onChange={(e) =>
                              setSelectedQuestionIds((prev) =>
                                e.target.checked ? [...prev, q.id] : prev.filter((id) => id !== q.id)
                              )
                            }
                            className="mt-0.5 accent-[#7769d8]"
                          />
                          <span>{q.question}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                {activeBrief.scenarios.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[12px] font-semibold text-[#171b3c]">
                      Link Scope Change Discussions
                    </div>
                    <div className="max-h-36 overflow-y-auto space-y-1 rounded-xl bg-[#f4f6ff]/70 border border-[#e6e9f7] p-2.5">
                      {activeBrief.scenarios.map((sc) => (
                        <label key={sc.id} className="flex items-start gap-2 text-[12px] text-[#414b70] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedScenarioIds.includes(sc.id)}
                            onChange={(e) =>
                              setSelectedScenarioIds((prev) =>
                                e.target.checked ? [...prev, sc.id] : prev.filter((id) => id !== sc.id)
                              )
                            }
                            className="mt-0.5 accent-[#7769d8]"
                          />
                          <span>{sc.title}</span>
                        </label>
                      ))}
                    </div>
                    <p className="text-[11px] text-[#66708f]">
                      Scheduling or holding a meeting does not automatically approve a scope change.
                    </p>
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setShowCreateForm(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="lime" disabled={scheduling}>
                {scheduling ? 'Creating Event & Meet...' : 'Create Calendar Invite & Meet'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Upcoming Meetings */}
      <section className="space-y-3">
        <h2 className="text-[17px] font-semibold text-[#171b3c] flex items-center gap-2">
          <Clock className="h-4 w-4 text-[#7769d8]" />
          Upcoming Meetings ({upcomingMeetings.length})
        </h2>

        {upcomingMeetings.length === 0 ? (
          <EmptyState
            icon={<Calendar className="h-5 w-5" />}
            title="No upcoming meetings scheduled"
            description={
              googleStatus?.connected
                ? 'Schedule a Google Meet call to discuss open questions or scope changes with your client.'
                : 'Connect Google Calendar above to schedule meetings with real Google Meet links.'
            }
          />
        ) : (
          <div className="space-y-3">
            {upcomingMeetings.map((mtg) => (
              <MeetingCard
                key={mtg.id}
                meeting={mtg}
                briefId={activeBrief.id}
                copilotOpen={copilotMeetingId === mtg.id}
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
          <h2 className="text-[17px] font-semibold text-[#171b3c]">
            Past &amp; Cancelled Meetings ({pastMeetings.length})
          </h2>
          <div className="space-y-3 opacity-85">
            {pastMeetings.map((mtg) => (
              <MeetingCard
                key={mtg.id}
                meeting={mtg}
                briefId={activeBrief.id}
                copilotOpen={copilotMeetingId === mtg.id}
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
  copilotOpen: boolean;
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
  copilotOpen,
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
  const startLabel = new Date(meeting.startTime).toLocaleString();
  const isCancelled = meeting.status === 'cancelled';

  return (
    <Card padding="md" className="space-y-3">
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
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
              {meeting.status}
            </Badge>
            <Badge tone={meeting.meetUrl ? 'lime' : 'neutral'}>
              {meeting.meetUrl
                ? 'Google Meet Ready'
                : `Conference: ${meeting.conferenceStatus}`}
            </Badge>
            <span className="text-[12px] text-[#66708f]">
              {startLabel} · {meeting.durationMinutes} min ({meeting.timezone})
            </span>
          </div>

          <h3 className="text-[16px] font-semibold text-[#171b3c]">{meeting.title}</h3>
          {meeting.agenda && (
            <p className="text-[13px] text-[#414b70] whitespace-pre-wrap">{meeting.agenda}</p>
          )}

          {meeting.attendees.length > 0 && (
            <div className="flex items-center gap-1.5 text-[12px] text-[#66708f] pt-0.5">
              <Users className="h-3.5 w-3.5 text-[#7769d8]" />
              <span>{meeting.attendees.map((a) => a.email).join(', ')}</span>
            </div>
          )}
        </div>

        {!isCancelled && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {meeting.meetUrl ? (
              <>
                <a
                  href={meeting.meetUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#171b3c] px-3.5 py-2 text-[12.5px] font-semibold text-white hover:bg-[#242a58] transition-colors"
                >
                  <Video className="h-3.5 w-3.5 text-[#b5aeff]" />
                  <span>Join Google Meet</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
                <Button
                  size="sm"
                  variant="secondary"
                  leftIcon={copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  onClick={onCopy}
                >
                  {copied ? 'Copied' : 'Copy Link'}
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
                Sync Meet Link
              </Button>
            )}

            <Button
              size="sm"
              variant={copilotOpen ? 'primary' : 'secondary'}
              leftIcon={<MessageSquare className="h-3.5 w-3.5" />}
              onClick={onToggleCopilot}
            >
              {copilotOpen ? 'Hide Copilot' : 'Meeting Copilot'}
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={onOpenReschedule}>
              Reschedule
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              leftIcon={<Trash2 className="h-3.5 w-3.5 text-[#D9534F]" />}
              onClick={onCancel}
            >
              Cancel
            </Button>
          </div>
        )}
      </div>

      {isRescheduling && (
        <div className="rounded-xl bg-[#f4f6ff]/80 border border-[#d6dbf3] p-3.5 flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-[11.5px] font-semibold text-[#171b3c] mb-1">New Date &amp; Time</label>
            <input
              type="datetime-local"
              value={reschedLocal}
              onChange={(e) => onReschedLocalChange(e.target.value)}
              className="h-9 px-2.5 rounded-lg bg-white border border-[#d6dbf3] text-[12.5px]"
            />
          </div>
          <div>
            <label className="block text-[11.5px] font-semibold text-[#171b3c] mb-1">Duration</label>
            <select
              value={reschedDuration}
              onChange={(e) => onReschedDurationChange(Number(e.target.value))}
              className="h-9 px-2.5 rounded-lg bg-white border border-[#d6dbf3] text-[12.5px]"
            >
              <option value={15}>15 min</option>
              <option value={30}>30 min</option>
              <option value={45}>45 min</option>
              <option value={60}>60 min</option>
            </select>
          </div>
          <div>
            <label className="block text-[11.5px] font-semibold text-[#171b3c] mb-1">Time Zone</label>
            <select
              value={reschedTz}
              onChange={(e) => onReschedTzChange(e.target.value)}
              className="h-9 px-2.5 rounded-lg bg-white border border-[#d6dbf3] text-[12.5px]"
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
            Save Reschedule
          </Button>
          <Button size="sm" variant="ghost" onClick={onCloseReschedule}>
            Close
          </Button>
        </div>
      )}

      {copilotOpen && <MeetingCopilotPanel briefId={briefId} meetingId={meeting.id} />}
    </Card>
  );
}
