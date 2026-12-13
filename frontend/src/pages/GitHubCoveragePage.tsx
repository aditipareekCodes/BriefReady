import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, GitBranch, Loader2, RefreshCw, UploadCloud } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { HelpTip } from '../components/ui/HelpTip';
import { GitHubConnectionCard } from '../components/github/GitHubConnectionCard';
import { GitHubCoverageMetrics } from '../components/github/GitHubCoverageMetrics';
import { GitHubNeedsReviewList } from '../components/github/GitHubNeedsReviewList';
import { GitHubRequirementPanel } from '../components/github/GitHubRequirementPanel';
import { GitHubSyncPanel } from '../components/github/GitHubSyncPanel';
import { GitHubTraceabilityTable } from '../components/github/GitHubTraceabilityTable';
import { errorMessage } from '../components/github/githubMeta';
import { useBriefStore } from '../hooks/briefContext';
import { translateErrorCode, useI18n } from '../i18n';
import {
  assignGitHubWorkLink,
  disconnectGitHubAccount,
  disconnectGitHubRepository,
  dismissGitHubWorkLink,
  getGitHubAuthUrl,
  getGitHubConnectionStatus,
  getGitHubTraceability,
  listGitHubRepositories,
  pushApprovedRequirementsToGitHub,
  selectGitHubRepository,
  syncGitHubRepository,
} from '../services/githubApi';
import type {
  GitHubConnectionStatus,
  GitHubRepoOption,
  GitHubTraceabilityDashboard,
} from '../types/github';

/** Background re-sync interval while the coverage page is open (the sync endpoint allows 6 requests a minute). */
const AUTO_SYNC_MS = 5 * 60 * 1000;
/** Upper bound for the back-off after consecutive failed background syncs. */
const AUTO_SYNC_MAX_BACKOFF_MS = 60 * 60 * 1000;

export function GitHubCoveragePage() {
  const { activeBrief, showToast } = useBriefStore();
  const { t } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();

  const [status, setStatus] = useState<GitHubConnectionStatus | null>(null);
  const [dashboardState, setDashboard] = useState<GitHubTraceabilityDashboard | null>(null);
  const [repos, setRepos] = useState<GitHubRepoOption[]>([]);
  const [reposLoading, setReposLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [selection, setSelection] = useState<{ briefId: string; requirementId: string } | null>(null);
  const repoRequestId = useRef(0);
  // One sync at a time (manual or background); background failures back off exponentially.
  const syncInFlight = useRef(false);
  const autoFailures = useRef(0);
  const lastAutoAttempt = useRef(0);
  const [autoTick, setAutoTick] = useState(0);

  const briefId = activeBrief?.id;
  // Never show another project's data while the active project's dashboard is loading.
  const dashboard = dashboardState && dashboardState.briefId === briefId ? dashboardState : null;
  // Selection is scoped to the brief it was made in, so switching projects closes the panel.
  const selectedReq = selection && selection.briefId === briefId ? selection.requirementId : null;
  const setSelectedReq = (requirementId: string | null) =>
    setSelection(requirementId && briefId ? { briefId, requirementId } : null);

  // OAuth callback result (?github=connected | ?github=error&reason=<code>)
  useEffect(() => {
    const gState = searchParams.get('github');
    if (!gState) return;
    if (gState === 'connected') {
      showToast(t('github.connectedToast'), 'success');
    } else if (gState === 'error') {
      const code = searchParams.get('reason') || '';
      showToast(t('github.connectionFailed', { reason: translateErrorCode(code) ?? code }), 'error');
    }
    const next = new URLSearchParams(searchParams);
    next.delete('github');
    next.delete('reason');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, showToast, t]);

  const loadDashboard = useCallback(async () => {
    if (!briefId) return;
    setDashboard(await getGitHubTraceability(briefId));
  }, [briefId]);

  const loadAll = useCallback(async () => {
    if (!briefId) return;
    try {
      const [st, cov] = await Promise.all([getGitHubConnectionStatus(), getGitHubTraceability(briefId)]);
      setStatus(st);
      setDashboard(cov);
      setLoadError(null);
    } catch (err) {
      setLoadError(errorMessage(err, t('github.loadFailed')));
    }
  }, [briefId, t]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const searchRepos = useCallback(
    async (query: string) => {
      const reqId = ++repoRequestId.current;
      setReposLoading(true);
      try {
        const list = await listGitHubRepositories(query);
        if (reqId === repoRequestId.current) setRepos(list);
      } catch (err) {
        if (reqId === repoRequestId.current) {
          setRepos([]);
          showToast(errorMessage(err, t('github.loadFailed')), 'error');
          // A revoked token changes the connection state; refresh it.
          setStatus(await getGitHubConnectionStatus().catch(() => null));
        }
      } finally {
        if (reqId === repoRequestId.current) setReposLoading(false);
      }
    },
    [showToast, t]
  );

  /** Runs a mutation, toasts the outcome and refreshes connection status (a 409 github_token_revoked changes it). */
  const mutate = async <T,>(action: () => Promise<T>, success: string, after?: (result: T) => unknown) => {
    setBusy(true);
    try {
      const result = await action();
      if (after) await after(result);
      showToast(success, 'success');
    } catch (err) {
      showToast(errorMessage(err, t('github.loadFailed')), 'error');
      const st = await getGitHubConnectionStatus().catch(() => null);
      if (st) setStatus(st);
    } finally {
      setBusy(false);
    }
  };

  const handleConnect = async () => {
    setBusy(true);
    try {
      const { authUrl } = await getGitHubAuthUrl('/app/github');
      window.location.assign(authUrl);
    } catch (err) {
      showToast(errorMessage(err, t('github.loadFailed')), 'error');
      setBusy(false);
    }
  };

  const handleSync = async () => {
    if (!briefId) return;
    if (syncInFlight.current) {
      showToast(t('github.syncAlreadyRunning'), 'info');
      return;
    }
    syncInFlight.current = true;
    setSyncing(true);
    try {
      setDashboard(await syncGitHubRepository(briefId));
      showToast(t('github.syncDone'), 'success');
    } catch (err) {
      showToast(errorMessage(err, t('github.loadFailed')), 'error');
      // The failed / partial run is recorded server-side: show it.
      await Promise.all([
        loadDashboard().catch(() => undefined),
        getGitHubConnectionStatus().then(setStatus).catch(() => undefined),
      ]);
    } finally {
      syncInFlight.current = false;
      setSyncing(false);
      setAutoTick((n) => n + 1); // re-plan the background schedule from the new state
    }
  };

  // Keep coverage current even without webhooks: quietly re-sync stale data while this page is open and visible.
  // Never overlaps another sync, pauses while the tab is hidden (resumes when it becomes visible), honours the
  // server-reported GitHub rate-limit reset time and backs off exponentially after failures.
  const repoMappingId = dashboard?.repoMapping?.id ?? null;
  const lastSyncedAt = dashboard?.repoMapping?.lastSyncedAt ?? null;
  const rateLimitedUntil = dashboard?.rateLimitedUntil ?? null;
  const connected = Boolean(status?.connected);
  useEffect(() => {
    if (!briefId || !repoMappingId || !connected) return;
    const last = lastSyncedAt ? Date.parse(lastSyncedAt) : Number.NaN;
    const blocked = rateLimitedUntil ? Date.parse(rateLimitedUntil) : Number.NaN;
    const backoff = Math.min(AUTO_SYNC_MS * 2 ** autoFailures.current, AUTO_SYNC_MAX_BACKOFF_MS);
    const dueAt = Math.max(
      Number.isFinite(last) ? last + AUTO_SYNC_MS : 0,
      lastAutoAttempt.current ? lastAutoAttempt.current + backoff : 0,
      Number.isFinite(blocked) ? blocked + 5000 : 0
    );
    let cancelled = false;
    const quietSync = async () => {
      if (cancelled || syncInFlight.current || document.visibilityState !== 'visible' || Date.now() < dueAt) return;
      syncInFlight.current = true;
      lastAutoAttempt.current = Date.now();
      try {
        const fresh = await syncGitHubRepository(briefId);
        autoFailures.current = 0;
        if (!cancelled) setDashboard(fresh);
      } catch {
        // Recorded server-side (sync runs / rate-limit reset); reload so the panel shows it, then back off.
        autoFailures.current += 1;
        if (!cancelled) await loadDashboard().catch(() => undefined);
      } finally {
        syncInFlight.current = false;
        if (!cancelled) setAutoTick((n) => n + 1);
      }
    };
    const timer = window.setTimeout(() => void quietSync(), Math.max(1000, dueAt - Date.now()));
    const onVisible = () => {
      if (document.visibilityState === 'visible') void quietSync();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [briefId, repoMappingId, connected, lastSyncedAt, rateLimitedUntil, autoTick, loadDashboard]);

  if (!activeBrief || !briefId) {
    return (
      <EmptyState
        icon={<GitBranch className="h-6 w-6" />}
        title={t('common.noActiveProject')}
        description={t('github.noProjectDescription')}
      />
    );
  }

  const repo = dashboard?.repoMapping ?? null;
  const loading = !dashboard && !loadError;
  const refresh = async () => {
    setRefreshing(true);
    await loadAll();
    setRefreshing(false);
  };
  const canUseGitHub = Boolean(status?.connected);
  const unmappedCount = dashboard?.unmapped ?? 0;

  const subtitle = t('github.pageSubtitle');
  const nameIdx = subtitle.indexOf('{name}');
  const subtitleBefore = nameIdx >= 0 ? subtitle.slice(0, nameIdx) : subtitle;
  const subtitleAfter = nameIdx >= 0 ? subtitle.slice(nameIdx + '{name}'.length) : '';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-[24px] font-semibold text-[#171b3c]">{t('github.pageTitle')}</h1>
            <HelpTip term={t('github.helpTerm')} explanation={t('github.helpExplanation')} />
          </div>
          <p className="text-[14px] text-[#66708f] mt-1">
            {subtitleBefore}
            <strong className="text-[#171b3c]">{activeBrief.name}</strong>
            {subtitleAfter}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={refreshing || busy}
            leftIcon={<RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />}
            onClick={() => void refresh()}
          >
            {t('github.refresh')}
          </Button>
          <Button
            variant="lime"
            size="sm"
            disabled={busy || !canUseGitHub || !repo || unmappedCount === 0}
            leftIcon={<UploadCloud className="h-3.5 w-3.5" />}
            onClick={() => {
              if (!repo || !window.confirm(t('github.pushIssuesConfirm', { repo: repo.fullName }))) return;
              void mutate(() => pushApprovedRequirementsToGitHub(briefId), t('github.issuesPushed'), (d) => setDashboard(d));
            }}
          >
            {t('github.pushIssues')}
          </Button>
        </div>
      </div>

      <GitHubConnectionCard
        status={status}
        repoMapping={repo}
        repos={repos}
        reposLoading={reposLoading}
        busy={busy}
        onConnect={() => void handleConnect()}
        onDisconnectAccount={() => {
          if (!window.confirm(t('github.disconnectAccountConfirm'))) return;
          void mutate(() => disconnectGitHubAccount(), t('github.disconnectedToast'), async () => {
            setRepos([]);
            await loadAll();
          });
        }}
        onSearchRepos={searchRepos}
        onSelectRepo={(r) =>
          void mutate(() => selectGitHubRepository(briefId, r), t('github.repoLinked', { repo: r.fullName }), () => loadDashboard())
        }
        onDisconnectRepo={() => {
          if (!repo || !window.confirm(t('github.disconnectRepoConfirm', { repo: repo.fullName }))) return;
          void mutate(() => disconnectGitHubRepository(briefId), t('github.repoDisconnected'), () => loadDashboard());
        }}
      />

      {loading && !dashboard ? (
        <Card padding="lg" className="flex items-center justify-center gap-2 py-12 text-[13.5px] text-[#66708f]">
          <Loader2 className="h-5 w-5 animate-spin text-[#171b3c]" />
          <span>{t('github.loading')}</span>
        </Card>
      ) : loadError && !dashboard ? (
        <Card padding="lg" className="flex flex-col items-center gap-3 py-10 text-center">
          <AlertTriangle className="h-6 w-6 text-[#D9534F]" />
          <p className="text-[13.5px] text-[#A83834]">{loadError}</p>
          <Button variant="secondary" size="sm" disabled={refreshing} onClick={() => void refresh()}>
            {t('github.retry')}
          </Button>
        </Card>
      ) : dashboard ? (
        <>
          <GitHubCoverageMetrics dashboard={dashboard} />
          <GitHubTraceabilityTable rows={dashboard.rows} selectedId={selectedReq} onOpen={setSelectedReq} />
          {repo && (
            <GitHubNeedsReviewList
              items={dashboard.needsReview}
              requirements={dashboard.rows}
              busy={busy}
              onAssign={(linkId, reqId) =>
                void mutate(() => assignGitHubWorkLink(briefId, linkId, reqId), t('github.workLinked'), (d) => setDashboard(d))
              }
              onDismiss={(linkId) =>
                void mutate(() => dismissGitHubWorkLink(briefId, linkId), t('github.linkDismissed'), (d) => setDashboard(d))
              }
            />
          )}
          {repo && (
            <>
              <GitHubSyncPanel dashboard={dashboard} canSync={canUseGitHub} syncing={syncing} onSync={() => void handleSync()} />
              {canUseGitHub && <p className="text-[12px] text-[#66708f]">{t('github.autoSyncNote')}</p>}
            </>
          )}
        </>
      ) : null}

      {selectedReq && (
        <GitHubRequirementPanel
          key={selectedReq}
          briefId={briefId}
          requirementId={selectedReq}
          hasRepo={Boolean(repo)}
          canUseGitHub={canUseGitHub}
          onClose={() => setSelectedReq(null)}
          onChanged={() => {
            void loadDashboard().catch(() => undefined);
            // A revoked token (409 github_token_revoked) changes the connection state shown on the page.
            void getGitHubConnectionStatus().then(setStatus).catch(() => undefined);
          }}
          notify={(message, tone) => showToast(message, tone)}
        />
      )}
    </div>
  );
}
