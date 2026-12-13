import { AlertTriangle, Clock, RefreshCw, Webhook } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { useI18n } from '../../i18n';
import type { GitHubTraceabilityDashboard } from '../../types/github';
import { RUN_STATUS_META, WEBHOOK_STATUS_META } from './githubMeta';

interface Props {
  dashboard: GitHubTraceabilityDashboard;
  canSync: boolean;
  syncing: boolean;
  onSync: () => void;
}

export function GitHubSyncPanel({ dashboard, canSync, syncing, onSync }: Props) {
  const { t, formatDate } = useI18n();
  const fmt = (ts?: string | null) => (ts ? formatDate(ts, { dateStyle: 'medium', timeStyle: 'short' }) : '—');
  const repo = dashboard.repoMapping;
  // The server only reports rateLimitedUntil while GitHub's limit is still in force.
  const rateLimited = Boolean(dashboard.rateLimitedUntil);

  return (
    <Card padding="md" className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-[16px] font-semibold text-[#0C0A08]">{t('github.syncTitle')}</h2>
          <p className="text-[13px] text-[#4B4947]">
            {dashboard.lastSuccessfulSyncAt
              ? t('github.lastSuccessfulSync', { time: fmt(dashboard.lastSuccessfulSyncAt) })
              : t('github.neverSynced')}
          </p>
          {repo && <p className="text-[12px] text-[#6D6C6B]">{t('github.syncScope', { branch: repo.defaultBranch })}</p>}
          {repo?.lastSyncError && repo.lastSyncStatus !== 'success' && (
            <p className="text-[12.5px] text-[#A83834] flex items-start gap-1.5 break-words">
              <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
              {t('github.lastSyncError', { error: repo.lastSyncError })}
            </p>
          )}
          {rateLimited && (
            <p role="status" className="text-[12.5px] text-[#9E6814] flex items-start gap-1.5">
              <Clock className="h-3.5 w-3.5 mt-0.5 shrink-0" />
              {t('github.rateLimitedUntil', { time: fmt(dashboard.rateLimitedUntil) })}
            </p>
          )}
          <p className={`text-[12px] flex items-center gap-1.5 ${dashboard.webhookSecretConfigured ? 'text-[#117A40]' : 'text-[#9E6814]'}`}>
            <Webhook className="h-3.5 w-3.5" />
            {dashboard.webhookSecretConfigured ? t('github.webhookOn') : t('github.webhookOff')}
          </p>
        </div>
        <Button
          variant="primary"
          size="sm"
          disabled={!canSync || syncing || rateLimited}
          leftIcon={<RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />}
          onClick={onSync}
        >
          {syncing ? t('github.syncing') : t('github.syncNow')}
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="space-y-2">
          <h3 className="text-[13px] font-semibold text-[#0C0A08]">{t('github.syncRuns')}</h3>
          {dashboard.syncRuns.length === 0 ? (
            <p className="text-[12.5px] text-[#6D6C6B]">{t('github.noSyncRuns')}</p>
          ) : (
            <ul className="space-y-1.5">
              {dashboard.syncRuns.map((run) => {
                const meta = RUN_STATUS_META[run.status] ?? RUN_STATUS_META.running;
                return (
                  <li key={run.id} className="rounded-lg border border-[#EEECE8] px-3 py-2 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] text-[#4B4947]">{fmt(run.startedAt)}</span>
                      <Badge tone={meta.tone}>{t(meta.label)}</Badge>
                    </div>
                    <p className="text-[11.5px] text-[#6D6C6B] tabular-nums">
                      {t('github.runCounts', {
                        issues: run.issuesSeen,
                        pulls: run.pullsSeen,
                        commits: run.commitsSeen,
                        links: run.linksCreated,
                      })}
                      {run.rateLimitRemaining !== null && run.rateLimitRemaining !== undefined && (
                        <> · {t('github.rateRemaining', { count: run.rateLimitRemaining })}</>
                      )}
                    </p>
                    {run.errorMessage && <p className="text-[11.5px] text-[#A83834] break-words">{run.errorMessage}</p>}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <div className="space-y-2">
          <h3 className="text-[13px] font-semibold text-[#0C0A08]">{t('github.webhookEvents')}</h3>
          {dashboard.recentEvents.length === 0 ? (
            <p className="text-[12.5px] text-[#6D6C6B]">{t('github.noWebhookEvents')}</p>
          ) : (
            <ul className="space-y-1.5">
              {dashboard.recentEvents.map((ev) => {
                const meta = WEBHOOK_STATUS_META[ev.processingStatus] ?? WEBHOOK_STATUS_META.processed;
                return (
                  <li key={ev.id} className="rounded-lg border border-[#EEECE8] px-3 py-2 space-y-0.5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[12.5px] text-[#0C0A08] break-words min-w-0">{ev.payloadSummary}</span>
                      <div className="flex gap-1 shrink-0">
                        {ev.flaggedOutOfScope && <Badge tone="warning">{t('github.evtOutOfScope')}</Badge>}
                        <Badge tone={meta.tone}>{t(meta.label)}</Badge>
                      </div>
                    </div>
                    <p className="text-[11.5px] text-[#6D6C6B] font-mono">
                      {ev.eventType}
                      {ev.action ? `.${ev.action}` : ''} · {fmt(ev.createdAt)}
                      {ev.requirementCode ? ` · ${ev.requirementCode}` : ''}
                    </p>
                    {ev.processingError && <p className="text-[11.5px] text-[#A83834] break-words">{ev.processingError}</p>}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </Card>
  );
}
