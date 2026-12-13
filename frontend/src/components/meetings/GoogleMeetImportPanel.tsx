import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, FileText, Info, Loader2, RefreshCw, Video } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { useBriefStore } from '../../hooks/briefContext';
import { ApiError } from '../../services/api';
import {
  getGoogleMeetAuthUrlApi,
  getGoogleMeetStatusApi,
  importGoogleMeetTranscriptApi,
  listGoogleMeetConferencesApi,
} from '../../services/googleMeetApi';
import type { MeetingItem } from '../../types/brief';
import type { GoogleMeetConference, GoogleMeetStatus, GoogleMeetTranscript } from '../../types/googleMeet';
import { useI18n } from '../../i18n';

/** Set before leaving for Google's consent screen so the result can be reported when the user comes back. */
const CONSENT_PENDING_KEY = 'briefready_meet_consent_pending';
const NEW_MEETING = '__new__';

interface GoogleMeetImportPanelProps {
  briefId: string;
  meetings: MeetingItem[];
  /** Called with the meeting that now holds the imported transcript (new or existing). */
  onImported: (meeting: MeetingItem) => void;
  /** Open the copilot workspace of an already imported transcript's meeting. */
  onOpenMeeting: (meetingId: string) => void;
}

function readConsentPending(): boolean {
  try {
    const pending = window.sessionStorage.getItem(CONSENT_PENDING_KEY) === '1';
    window.sessionStorage.removeItem(CONSENT_PENDING_KEY);
    return pending;
  } catch {
    return false;
  }
}

export function GoogleMeetImportPanel({ briefId, meetings, onImported, onOpenMeeting }: GoogleMeetImportPanelProps) {
  const { t, formatDate } = useI18n();
  const { showToast } = useBriefStore();

  const [status, setStatus] = useState<GoogleMeetStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [redirecting, setRedirecting] = useState(false);
  const [consentDeclined, setConsentDeclined] = useState(false);

  const [expanded, setExpanded] = useState(false);
  const [conferences, setConferences] = useState<GoogleMeetConference[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [listLoaded, setListLoaded] = useState(false);

  const [selected, setSelected] = useState<{ conference: GoogleMeetConference; transcript: GoogleMeetTranscript } | null>(
    null
  );
  const [target, setTarget] = useState<string>(NEW_MEETING);
  const [title, setTitle] = useState('');
  const [consent, setConsent] = useState(false);
  const [ack, setAck] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const targetMeetings = useMemo(() => meetings.filter((m) => m.status !== 'cancelled'), [meetings]);
  const granted = Boolean(status?.connected && status.meetScopeGranted);

  const loadStatus = useCallback(async (): Promise<GoogleMeetStatus | null> => {
    setStatusError(null);
    try {
      const st = await getGoogleMeetStatusApi();
      setStatus(st);
      return st;
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : t('googleMeet.loadError'));
      return null;
    }
  }, [t]);

  const loadConferences = useCallback(
    async (pageToken?: string | null) => {
      setListLoading(true);
      setListError(null);
      try {
        const res = await listGoogleMeetConferencesApi(briefId, { pageToken });
        setConferences((prev) => (pageToken ? [...prev, ...res.conferences] : res.conferences));
        setNextPageToken(res.nextPageToken ?? null);
        setListLoaded(true);
      } catch (err) {
        setListError(err instanceof Error ? err.message : t('googleMeet.loadError'));
        if (err instanceof ApiError && (err.code === 'google_meet_scope_missing' || err.code === 'google_not_connected')) {
          void loadStatus();
        }
      } finally {
        setListLoading(false);
      }
    },
    [briefId, loadStatus, t]
  );

  // Initial status; when returning from Google's consent screen, report the outcome and open the list.
  useEffect(() => {
    let cancelled = false;
    const pending = readConsentPending();
    void loadStatus().then((st) => {
      if (cancelled || !pending || !st) return;
      if (st.connected && st.meetScopeGranted) {
        showToast(t('googleMeet.accessGranted'), 'success');
        setExpanded(true);
      } else {
        setConsentDeclined(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [loadStatus, showToast, t]);

  useEffect(() => {
    if (expanded && granted && !listLoaded && !listLoading && !listError) {
      void loadConferences();
    }
  }, [expanded, granted, listLoaded, listLoading, listError, loadConferences]);

  const startConsent = async () => {
    setRedirecting(true);
    setStatusError(null);
    try {
      const res = await getGoogleMeetAuthUrlApi('/app/meetings');
      try {
        window.sessionStorage.setItem(CONSENT_PENDING_KEY, '1');
      } catch {
        // Session storage unavailable: the status is still re-checked when the page loads.
      }
      window.location.href = res.authUrl;
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : t('googleMeet.connectError'));
      setRedirecting(false);
    }
  };

  const chooseTranscript = (conference: GoogleMeetConference, transcript: GoogleMeetTranscript) => {
    setSelected({ conference, transcript });
    const matched = conference.matchedMeetingId && targetMeetings.some((m) => m.id === conference.matchedMeetingId);
    setTarget(matched ? (conference.matchedMeetingId as string) : NEW_MEETING);
    setTitle('');
    setConsent(false);
    setAck(false);
    setImportError(null);
  };

  const handleImport = async () => {
    if (!selected || !consent || !ack) return;
    setImporting(true);
    setImportError(null);
    try {
      const res = await importGoogleMeetTranscriptApi(briefId, {
        transcriptName: selected.transcript.name,
        meetingId: target === NEW_MEETING ? null : target,
        title: target === NEW_MEETING && title.trim() ? title.trim() : null,
        consentObtained: consent,
        confidentialityAcknowledged: ack,
      });
      showToast(t('googleMeet.imported', { entries: res.entryCount, speakers: res.speakerCount }), 'success');
      setSelected(null);
      onImported(res.meeting);
      void loadConferences();
    } catch (err) {
      setImportError(err instanceof Error ? err.message : t('googleMeet.importError'));
      if (err instanceof ApiError && err.code === 'google_meet_transcript_already_imported') {
        void loadConferences();
      }
    } finally {
      setImporting(false);
    }
  };

  const fmt = (iso?: string | null) => (iso ? formatDate(iso, { dateStyle: 'medium', timeStyle: 'short' }) : '');

  const transcriptBadge = (tr: GoogleMeetTranscript) => {
    if (tr.imported) return <Badge tone="success" dot>{t('googleMeet.stateImported')}</Badge>;
    if (tr.importable) return <Badge tone="lime">{t('googleMeet.stateReady')}</Badge>;
    if (tr.state === 'STARTED') return <Badge tone="warning" dot>{t('googleMeet.stateInProgress')}</Badge>;
    return <Badge tone="neutral">{t('googleMeet.stateUnavailable')}</Badge>;
  };

  return (
    <Card padding="lg" className="space-y-4">
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="h-10 w-10 rounded-lg bg-[#20254b] text-[#eef1ff] flex items-center justify-center shrink-0">
            <FileText className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[16px] font-semibold text-[#171b3c]">{t('googleMeet.title')}</h2>
              {status === null ? (
                <Badge tone="neutral">{t('googleMeet.checking')}</Badge>
              ) : granted ? (
                <Badge tone="success" dot>
                  {t('googleMeet.badgeGranted')}
                </Badge>
              ) : status.connected ? (
                <Badge tone="warning" dot>
                  {t('googleMeet.badgeNeedsAccess')}
                </Badge>
              ) : (
                <Badge tone="neutral">{t('googleMeet.badgeNotConnected')}</Badge>
              )}
            </div>
            <p className="text-[13px] text-[#66708f] mt-1 max-w-2xl">{t('googleMeet.subtitle')}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {status && !status.configured ? null : status && !status.connected ? (
            <Button
              variant="primary"
              size="sm"
              disabled={redirecting}
              leftIcon={redirecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Video className="h-4 w-4" />}
              onClick={() => void startConsent()}
            >
              {redirecting ? t('googleMeet.redirecting') : t('googleMeet.connect')}
            </Button>
          ) : status && !status.meetScopeGranted ? (
            <Button
              variant="lime"
              size="sm"
              disabled={redirecting}
              leftIcon={redirecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Video className="h-4 w-4" />}
              onClick={() => void startConsent()}
            >
              {redirecting ? t('googleMeet.redirecting') : t('googleMeet.allowAccess')}
            </Button>
          ) : granted ? (
            <Button
              variant="secondary"
              size="sm"
              leftIcon={expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
            >
              {expanded ? t('googleMeet.hide') : t('googleMeet.browse')}
            </Button>
          ) : null}
        </div>
      </div>

      {statusError && (
        <div className="rounded-lg bg-[#FBEEED] border border-[#F2C6C4] px-4 py-3 text-[13px] text-[#A83834] flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{statusError}</span>
        </div>
      )}

      {status && !status.configured && (
        <p className="text-[13px] text-[#66708f]">{t('googleMeet.notConfigured')}</p>
      )}
      {status && status.configured && !status.connected && (
        <p className="text-[13px] text-[#303653]">{t('googleMeet.notConnected')}</p>
      )}
      {status && status.connected && !status.meetScopeGranted && (
        <p className="text-[13px] text-[#303653]">
          {t('googleMeet.scopeNeeded', { email: status.googleEmail || t('googleMeet.yourAccount') })}
        </p>
      )}
      {consentDeclined && !granted && (
        <div className="rounded-lg bg-[#FDF5E8] border border-[#F4D9AC] px-4 py-3 text-[13px] text-[#9E6814] flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{t('googleMeet.consentDeclined')}</span>
        </div>
      )}

      {status?.configured && (!granted || expanded) && (
        <div className="rounded-lg bg-[#eef1ff]/75 border border-[#d5daf0] px-4 py-3 text-[12.5px] text-[#303653] flex gap-2">
          <Info className="h-4 w-4 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p>{t('googleMeet.availabilityNote')}</p>
            <p>{t('googleMeet.manualFallback')}</p>
          </div>
        </div>
      )}

      {granted && expanded && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[14px] font-semibold text-[#171b3c]">{t('googleMeet.recentHeading')}</h3>
            <Button
              variant="ghost"
              size="sm"
              disabled={listLoading}
              leftIcon={<RefreshCw className={`h-4 w-4 ${listLoading ? 'animate-spin' : ''}`} />}
              onClick={() => void loadConferences()}
            >
              {t('googleMeet.refresh')}
            </Button>
          </div>

          {listError && (
            <div className="rounded-lg bg-[#FBEEED] border border-[#F2C6C4] px-4 py-3 text-[13px] text-[#A83834] flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{listError}</span>
            </div>
          )}

          {listLoading && conferences.length === 0 && (
            <div className="flex items-center gap-2 text-[13px] text-[#66708f] py-3">
              <Loader2 className="h-4 w-4 animate-spin" />
              {t('googleMeet.loading')}
            </div>
          )}

          {listLoaded && !listError && conferences.length === 0 && (
            <div className="rounded-lg border border-dashed border-[#d5daf0] px-4 py-6 text-center">
              <p className="text-[14px] font-semibold text-[#171b3c]">{t('googleMeet.emptyTitle')}</p>
              <p className="text-[13px] text-[#66708f] mt-1">{t('googleMeet.emptyBody')}</p>
            </div>
          )}

          <ul className="space-y-2">
            {conferences.map((conf) => {
              const matched = conf.matchedMeetingId ? meetings.find((m) => m.id === conf.matchedMeetingId) : undefined;
              return (
                <li key={conf.name} className="rounded-lg border border-[#d5daf0] bg-white p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="text-[13.5px] font-semibold text-[#171b3c]">
                      {conf.startTime
                        ? conf.endTime
                          ? t('googleMeet.timeRange', { start: fmt(conf.startTime), end: fmt(conf.endTime) })
                          : fmt(conf.startTime)
                        : t('googleMeet.unknownTime')}
                    </span>
                    {conf.meetingCode && (
                      <span className="text-[12.5px] text-[#66708f]">
                        {t('googleMeet.conferenceCode', { code: conf.meetingCode })}
                      </span>
                    )}
                  </div>
                  {matched && (
                    <p className="text-[12.5px] text-[#303653]">
                      {t('googleMeet.matchedMeeting', { title: matched.title })}
                    </p>
                  )}
                  {conf.transcripts.length === 0 ? (
                    <p className="text-[12.5px] text-[#66708f]">{t('googleMeet.noTranscript')}</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {conf.transcripts.map((tr) => {
                        const isSelected = selected?.transcript.name === tr.name;
                        return (
                          <li
                            key={tr.name}
                            className={`flex flex-wrap items-center justify-between gap-2 rounded-md px-2.5 py-2 ${
                              isSelected ? 'bg-[#eef1ff]/75 border border-[#7769d8]/30' : 'bg-[#f4f6ff]/80 border border-[#eef1ff]'
                            }`}
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[13px] text-[#171b3c]">
                                {tr.startTime
                                  ? t('googleMeet.transcriptStarted', { time: fmt(tr.startTime) })
                                  : t('googleMeet.transcriptLabel')}
                              </span>
                              {transcriptBadge(tr)}
                            </div>
                            {tr.imported && tr.importedMeetingId ? (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => onOpenMeeting(tr.importedMeetingId as string)}
                              >
                                {t('googleMeet.openWorkspace')}
                              </Button>
                            ) : tr.importable ? (
                              <Button
                                variant={isSelected ? 'primary' : 'secondary'}
                                size="sm"
                                onClick={() => chooseTranscript(conf, tr)}
                              >
                                {t('googleMeet.select')}
                              </Button>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  {selected && selected.conference.name === conf.name && (
                    <div className="rounded-lg border border-[#7769d8]/30 bg-white p-3.5 space-y-3">
                      <h4 className="text-[14px] font-semibold text-[#171b3c]">{t('googleMeet.importTitle')}</h4>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div>
                          <label htmlFor="gmeet-target" className="block text-[12.5px] font-semibold text-[#171b3c] mb-1">
                            {t('googleMeet.targetLabel')}
                          </label>
                          <select
                            id="gmeet-target"
                            value={target}
                            onChange={(e) => setTarget(e.target.value)}
                            className="w-full h-10 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13.5px]"
                            disabled={importing}
                          >
                            <option value={NEW_MEETING}>{t('googleMeet.targetNew')}</option>
                            {targetMeetings.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.startTime ? `${m.title} · ${fmt(m.startTime)}` : m.title}
                              </option>
                            ))}
                          </select>
                        </div>
                        {target === NEW_MEETING && (
                          <div>
                            <label htmlFor="gmeet-title" className="block text-[12.5px] font-semibold text-[#171b3c] mb-1">
                              {t('googleMeet.titleLabel')}
                            </label>
                            <input
                              id="gmeet-title"
                              type="text"
                              value={title}
                              maxLength={200}
                              onChange={(e) => setTitle(e.target.value)}
                              placeholder={t('googleMeet.titlePlaceholder')}
                              className="w-full h-10 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13.5px]"
                              disabled={importing}
                            />
                          </div>
                        )}
                      </div>
                      <label className="flex items-start gap-2 text-[13px] text-[#171b3c]">
                        <input
                          type="checkbox"
                          checked={consent}
                          onChange={(e) => setConsent(e.target.checked)}
                          className="mt-0.5 accent-[#7769d8]"
                          disabled={importing}
                        />
                        <span>{t('googleMeet.consentLabel')}</span>
                      </label>
                      <label className="flex items-start gap-2 text-[13px] text-[#171b3c]">
                        <input
                          type="checkbox"
                          checked={ack}
                          onChange={(e) => setAck(e.target.checked)}
                          className="mt-0.5 accent-[#7769d8]"
                          disabled={importing}
                        />
                        <span>{t('googleMeet.confidentialityLabel')}</span>
                      </label>
                      <p className="text-[12.5px] text-[#66708f]">{t('googleMeet.untrustedNote')}</p>
                      {importError && (
                        <div className="rounded-lg bg-[#FBEEED] border border-[#F2C6C4] px-3 py-2 text-[13px] text-[#A83834] flex items-center gap-2">
                          <AlertTriangle className="h-4 w-4 shrink-0" />
                          <span>{importError}</span>
                        </div>
                      )}
                      <div className="flex justify-end gap-2">
                        <Button variant="ghost" size="sm" disabled={importing} onClick={() => setSelected(null)}>
                          {t('googleMeet.cancel')}
                        </Button>
                        <Button
                          variant="lime"
                          size="sm"
                          disabled={importing || !consent || !ack}
                          leftIcon={importing ? <Loader2 className="h-4 w-4 animate-spin" /> : undefined}
                          onClick={() => void handleImport()}
                        >
                          {importing ? t('googleMeet.importing') : t('googleMeet.importButton')}
                        </Button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>

          {nextPageToken && (
            <div className="flex justify-center">
              <Button
                variant="secondary"
                size="sm"
                disabled={listLoading}
                onClick={() => void loadConferences(nextPageToken)}
              >
                {listLoading ? t('googleMeet.loading') : t('googleMeet.loadMore')}
              </Button>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
