import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  GitBranch,
  GitCommitHorizontal,
  GitPullRequest,
  Link2,
  Loader2,
  RefreshCw,
  UploadCloud,
} from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { HelpTip } from '../components/ui/HelpTip';
import { MetricCard } from '../components/ui/MetricCard';
import { useBriefStore } from '../hooks/briefContext';
import {
  disconnectGitHubApi,
  getGitHubAuthUrlApi,
  getGitHubCoverageApi,
  getGitHubStatusApi,
  listGitHubReposApi,
  pushGitHubIssuesApi,
  selectGitHubRepoApi,
  syncGitHubActivityApi,
} from '../services/api';
import type {
  GitHubCoverageDashboard,
  GitHubIntegrationStatus,
  GitHubRepoSummary,
} from '../types/brief';

const DEV_STATUS_BADGE = {
  not_started: { label: 'Not Started', tone: 'neutral' as const },
  in_progress: { label: 'In Progress', tone: 'warning' as const },
  pr_opened: { label: 'PR Opened', tone: 'dark' as const },
  merged: { label: 'Code Merged', tone: 'success' as const },
};

export function GitHubCoveragePage() {
  const { activeBrief, showToast } = useBriefStore();
  const [searchParams, setSearchParams] = useSearchParams();

  const [status, setStatus] = useState<GitHubIntegrationStatus | null>(null);
  const [repos, setRepos] = useState<GitHubRepoSummary[]>([]);
  const [dashboard, setDashboard] = useState<GitHubCoverageDashboard | null>(null);
  const [selectedRepoFull, setSelectedRepoFull] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const briefId = activeBrief?.id;

  useEffect(() => {
    const gState = searchParams.get('github');
    if (!gState) return;
    if (gState === 'connected') {
      showToast('GitHub connected successfully.', 'success');
    } else if (gState === 'error') {
      showToast(`GitHub connection failed: ${searchParams.get('reason') || 'denied'}`, 'error');
    }
    const next = new URLSearchParams(searchParams);
    next.delete('github');
    next.delete('reason');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, showToast]);

  const loadData = useCallback(async () => {
    if (!briefId) return;
    setLoading(true);
    try {
      const [st, cov] = await Promise.all([getGitHubStatusApi(), getGitHubCoverageApi(briefId)]);
      setStatus(st);
      setDashboard(cov);
      if (cov.repoMapping?.fullName) {
        setSelectedRepoFull(cov.repoMapping.fullName);
      }
      if (st.connected) {
        try {
          const rList = await listGitHubReposApi();
          setRepos(rList);
        } catch {
          setRepos([]);
        }
      } else {
        setRepos([]);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load GitHub coverage.', 'error');
    } finally {
      setLoading(false);
    }
  }, [briefId, showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleConnect = async () => {
    setBusy(true);
    try {
      const { authUrl } = await getGitHubAuthUrlApi('/app/github');
      window.location.href = authUrl;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Cannot start GitHub OAuth.', 'error');
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    setBusy(true);
    try {
      await disconnectGitHubApi();
      showToast('GitHub disconnected.', 'info');
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to disconnect GitHub.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleBindRepo = async () => {
    if (!briefId || !selectedRepoFull) return;
    const match = repos.find((r) => r.fullName === selectedRepoFull);
    const [owner, name] = selectedRepoFull.split('/');
    if (!owner || !name) return;
    setBusy(true);
    try {
      await selectGitHubRepoApi(briefId, {
        repoOwner: owner,
        repoName: name,
        repoId: match?.id,
        defaultBranch: match?.defaultBranch || 'main',
      });
      showToast(`Repository ${selectedRepoFull} linked to project.`, 'success');
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to bind repository.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handlePushIssues = async () => {
    if (!briefId) return;
    setBusy(true);
    try {
      const cov = await pushGitHubIssuesApi(briefId);
      setDashboard(cov);
      showToast('Confirmed requirements pushed to GitHub Issues.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to push GitHub Issues.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSync = async () => {
    if (!briefId) return;
    setBusy(true);
    try {
      const cov = await syncGitHubActivityApi(briefId);
      setDashboard(cov);
      showToast('Synced commits, PRs, and issue states from GitHub.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'GitHub sync failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!activeBrief) {
    return (
      <EmptyState
        icon={<GitBranch className="h-6 w-6" />}
        title="No active project selected"
        description="Select a project to map confirmed requirements to GitHub Issues and track coverage."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-[26px] font-semibold text-[#171b3c]">
              GitHub Requirement Coverage Tracker
            </h1>
            <HelpTip
              term="Traceable Development"
              explanation="Converts confirmed BriefReady requirements (BR-XXX) into GitHub Issues idempotently and tracks commits/PRs referencing 'Closes BR-XXX'."
            />
          </div>
          <p className="text-[14px] text-[#66708f] mt-1">
            Track real commits, PRs, and unlinked work against{' '}
            <strong className="text-[#171b3c]">{activeBrief.name}</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={busy || !status?.connected || !dashboard?.repoMapping}
            leftIcon={<RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />}
            onClick={() => void handleSync()}
          >
            Sync GitHub Activity
          </Button>
          <Button
            variant="lime"
            size="sm"
            disabled={busy || !status?.connected || !dashboard?.repoMapping}
            leftIcon={<UploadCloud className="h-3.5 w-3.5" />}
            onClick={() => void handlePushIssues()}
          >
            Push Confirmed Issues
          </Button>
        </div>
      </div>

      {/* GitHub Connection Card */}
      <Card padding="lg" className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-[16px] font-semibold text-[#171b3c]">GitHub OAuth Connection</h2>
              {loading ? (
                <Badge tone="neutral">Checking...</Badge>
              ) : status?.connected ? (
                <Badge tone="success" dot>
                  Connected (@{status.githubLogin || 'authorized'})
                </Badge>
              ) : status?.configured ? (
                <Badge tone="warning" dot>
                  Not Connected
                </Badge>
              ) : (
                <Badge tone="error" dot>
                  Credentials Not Configured
                </Badge>
              )}
            </div>
            <p className="text-[13px] text-[#66708f]">{status?.message}</p>
          </div>

          {status?.connected ? (
            <Button variant="secondary" size="sm" disabled={busy} onClick={() => void handleDisconnect()}>
              Disconnect GitHub
            </Button>
          ) : (
            <Button
              variant="primary"
              size="sm"
              disabled={busy || !status?.configured}
              onClick={() => void handleConnect()}
            >
              Connect GitHub
            </Button>
          )}
        </div>

        {status?.connected && (
          <div className="pt-3 border-t border-[#e6e9f7] flex flex-col sm:flex-row gap-2.5 sm:items-center">
            <select
              value={selectedRepoFull}
              onChange={(e) => setSelectedRepoFull(e.target.value)}
              className="flex-1 px-3 py-2 rounded-xl border border-[#e6e9f7] bg-white/85 text-[13px] text-[#171b3c]"
            >
              <option value="">Select authorized GitHub repository...</option>
              {repos.map((r) => (
                <option key={r.id} value={r.fullName}>
                  {r.fullName} {r.private ? '(private)' : '(public)'}
                </option>
              ))}
            </select>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Link2 className="h-3.5 w-3.5" />}
              disabled={!selectedRepoFull || busy}
              onClick={() => void handleBindRepo()}
            >
              Link Repository
            </Button>
          </div>
        )}
      </Card>

      {loading || !dashboard ? (
        <Card padding="lg" className="flex items-center justify-center gap-2 py-12 text-[#66708f]">
          <Loader2 className="h-5 w-5 animate-spin text-[#7769d8]" />
          <span>Loading requirement coverage...</span>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <MetricCard
              label="Confirmed Scope"
              value={dashboard.totalConfirmedRequirements}
              subtitle={`${dashboard.issuesCreated} issue(s) mapped`}
              icon={<GitBranch className="h-4 w-4 text-[#7769d8]" />}
            />
            <MetricCard
              label="Not Started"
              value={dashboard.notStarted}
              subtitle="No commits yet"
              icon={<Link2 className="h-4 w-4 text-[#7769d8]" />}
            />
            <MetricCard
              label="In Progress"
              value={dashboard.inProgress}
              subtitle="Linked commits"
              icon={<GitCommitHorizontal className="h-4 w-4 text-[#7769d8]" />}
            />
            <MetricCard
              label="PR Opened"
              value={dashboard.prOpened}
              subtitle="In review"
              icon={<GitPullRequest className="h-4 w-4 text-[#7769d8]" />}
            />
            <MetricCard
              label="Merged"
              value={dashboard.merged}
              subtitle={`${dashboard.coveragePercent}% dev activity`}
              icon={<CheckCircle2 className="h-4 w-4 text-[#7769d8]" />}
            />
          </div>

          <Card padding="sm" className="bg-[#f7f8fd]/80 border-[#dde2f5] text-[12px] text-[#4c5577] flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-[#7769d8] shrink-0" />
            <span>{dashboard.verificationDisclaimer}</span>
          </Card>

          {/* Linked Issues Table/Cards */}
          <div className="space-y-3">
            <h2 className="text-[16px] font-semibold text-[#171b3c]">
              Mapped GitHub Issues ({dashboard.issueMappings.length})
            </h2>
            {dashboard.issueMappings.length === 0 ? (
              <Card padding="md" className="text-[13px] text-[#66708f]">
                No GitHub issues mapped yet. Connect GitHub, link a repository, and click Push Confirmed Issues.
              </Card>
            ) : (
              dashboard.issueMappings.map((iss) => {
                const badge = DEV_STATUS_BADGE[iss.devStatus];
                return (
                  <Card key={iss.id} padding="md" className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded-md bg-[#eef0fc] text-[#5148a9] text-[11px] font-semibold">
                          {iss.requirementCode}
                        </span>
                        <h3 className="text-[14px] font-semibold text-[#171b3c]">{iss.issueTitle}</h3>
                        <Badge tone={badge.tone}>{badge.label}</Badge>
                      </div>
                      <a
                        href={iss.githubIssueUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[12px] font-medium text-[#5148a9] hover:underline"
                      >
                        #{iss.githubIssueNumber} <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </div>

                    <div className="flex flex-wrap gap-4 text-[12px] text-[#66708f]">
                      <span className="inline-flex items-center gap-1">
                        <GitCommitHorizontal className="h-3.5 w-3.5" />
                        {iss.linkedCommits.length} commit(s)
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <GitPullRequest className="h-3.5 w-3.5" />
                        {iss.linkedPrs.length} pull request(s)
                      </span>
                    </div>
                  </Card>
                );
              })
            )}
          </div>

          {dashboard.recentEvents.length > 0 && (
            <div className="space-y-2.5">
              <h2 className="text-[16px] font-semibold text-[#171b3c]">
                Recent GitHub Webhook Events &amp; Out-of-Scope Alerts
              </h2>
              {dashboard.recentEvents.map((ev) => (
                <Card key={ev.id} padding="sm" className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[12.5px] text-[#171b3c]">
                    {ev.flaggedOutOfScope && <AlertTriangle className="h-4 w-4 text-[#d69e2e]" />}
                    <span>{ev.payloadSummary}</span>
                  </div>
                  <Badge tone={ev.flaggedOutOfScope ? 'warning' : 'success'}>
                    {ev.flaggedOutOfScope ? 'Unmatched / Check Scope' : ev.requirementCode || ev.eventType}
                  </Badge>
                </Card>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
