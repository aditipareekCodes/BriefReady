import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ExternalLink,
  KanbanSquare,
  KeyRound,
  Link2,
  Loader2,
  UploadCloud,
} from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { HelpTip } from '../components/ui/HelpTip';
import { useBriefStore } from '../hooks/briefContext';
import {
  connectJiraApiTokenApi,
  disconnectJiraApi,
  getJiraAuthUrlApi,
  getJiraDashboardApi,
  getJiraStatusApi,
  listJiraProjectsApi,
  pushJiraBacklogApi,
  selectJiraProjectApi,
} from '../services/api';
import type {
  JiraDashboard,
  JiraIntegrationStatus,
  JiraProjectSummary,
} from '../types/brief';

export function JiraBacklogPage() {
  const { activeBrief, showToast } = useBriefStore();
  const [searchParams, setSearchParams] = useSearchParams();

  const [status, setStatus] = useState<JiraIntegrationStatus | null>(null);
  const [projects, setProjects] = useState<JiraProjectSummary[]>([]);
  const [dashboard, setDashboard] = useState<JiraDashboard | null>(null);
  const [selectedProjKey, setSelectedProjKey] = useState('');
  const [siteUrlInput, setSiteUrlInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [apiTokenInput, setApiTokenInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const briefId = activeBrief?.id;

  useEffect(() => {
    const jState = searchParams.get('jira');
    if (!jState) return;
    if (jState === 'connected') {
      showToast('Jira Cloud connected successfully.', 'success');
    } else if (jState === 'error') {
      showToast(`Jira Cloud connection failed: ${searchParams.get('reason') || 'denied'}`, 'error');
    }
    const next = new URLSearchParams(searchParams);
    next.delete('jira');
    next.delete('reason');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, showToast]);

  const loadData = useCallback(async () => {
    if (!briefId) return;
    setLoading(true);
    try {
      const [st, dash] = await Promise.all([getJiraStatusApi(), getJiraDashboardApi(briefId)]);
      setStatus(st);
      setDashboard(dash);
      if (dash.projectMapping?.projectKey) {
        setSelectedProjKey(dash.projectMapping.projectKey);
      }
      if (st.connected) {
        try {
          const pList = await listJiraProjectsApi();
          setProjects(pList);
        } catch {
          setProjects([]);
        }
      } else {
        setProjects([]);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load Jira dashboard.', 'error');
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
      const { authUrl } = await getJiraAuthUrlApi('/app/jira');
      window.location.href = authUrl;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Cannot start Jira OAuth.', 'error');
      setBusy(false);
    }
  };

  const handleConnectToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!siteUrlInput.trim() || !emailInput.trim() || !apiTokenInput.trim()) return;
    setBusy(true);
    try {
      const st = await connectJiraApiTokenApi({
        siteUrl: siteUrlInput.trim(),
        accountEmail: emailInput.trim(),
        apiToken: apiTokenInput.trim(),
      });
      setStatus(st);
      setApiTokenInput('');
      showToast('Connected Jira Cloud via API token.', 'success');
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to connect Jira Cloud.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    setBusy(true);
    try {
      await disconnectJiraApi();
      showToast('Jira Cloud disconnected.', 'info');
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to disconnect Jira.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleBindProject = async () => {
    if (!briefId || !selectedProjKey) return;
    const proj = projects.find((p) => p.key === selectedProjKey);
    if (!proj) return;
    setBusy(true);
    try {
      await selectJiraProjectApi(briefId, {
        cloudId: proj.cloudId,
        projectId: proj.id,
        projectKey: proj.key,
        projectName: proj.name,
      });
      showToast(`Jira project ${proj.key} linked to brief.`, 'success');
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to link Jira project.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handlePushBacklog = async () => {
    if (!briefId) return;
    setBusy(true);
    try {
      const updated = await pushJiraBacklogApi(briefId);
      setDashboard(updated);
      showToast('Created Epic and Stories in Jira Cloud.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to push Jira backlog.', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!activeBrief) {
    return (
      <EmptyState
        icon={<KanbanSquare className="h-6 w-6" />}
        title="No active project selected"
        description="Select a project brief to convert approved requirements into Jira Epics and Stories."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-[26px] font-semibold text-[#171b3c]">
              Jira Integration — Brief to Backlog
            </h1>
            <HelpTip
              term="Jira Cloud OAuth 2.0 (3LO)"
              explanation="Creates an Epic and idempotent Stories in your authorized Jira Cloud project carrying BR-XXX traceability IDs, original evidence, and acceptance criteria."
            />
          </div>
          <p className="text-[14px] text-[#66708f] mt-1">
            Convert approved requirements for <strong className="text-[#171b3c]">{activeBrief.name}</strong>{' '}
            into Jira Epics and Stories.
          </p>
        </div>

        <Button
          variant="lime"
          size="sm"
          disabled={busy || !status?.connected || !dashboard?.projectMapping}
          leftIcon={<UploadCloud className="h-3.5 w-3.5" />}
          onClick={() => void handlePushBacklog()}
        >
          Push Brief to Jira Backlog
        </Button>
      </div>

      {/* Jira Connection Card */}
      <Card padding="lg" className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-[16px] font-semibold text-[#171b3c]">Jira Cloud Connection</h2>
              {loading ? (
                <Badge tone="neutral">Checking...</Badge>
              ) : status?.connected ? (
                <Badge tone="success" dot>
                  Connected ({status.siteName || status.accountEmail || 'Authorized'})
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
              Disconnect Jira
            </Button>
          ) : status?.oauthConfigured ? (
            <Button
              variant="primary"
              size="sm"
              disabled={busy}
              onClick={() => void handleConnect()}
            >
              Connect with Jira OAuth
            </Button>
          ) : null}
        </div>

        {!status?.connected && (
          <form
            onSubmit={(e) => void handleConnectToken(e)}
            className="pt-3 border-t border-[#e6e9f7] space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[12.5px] font-semibold text-[#171b3c] flex items-center gap-1.5">
                <KeyRound className="h-3.5 w-3.5 text-[#7769d8]" />
                Connect Directly with Any Jira Cloud Email + API Token (No OAuth App Setup Needed)
              </p>
              <a
                href="https://id.atlassian.com/manage-profile/security/api-tokens"
                target="_blank"
                rel="noreferrer"
                className="text-[12px] text-[#5148a9] hover:underline inline-flex items-center gap-1"
              >
                Create Atlassian API Token <ExternalLink className="h-3 w-3" />
              </a>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <input
                type="url"
                required
                placeholder="https://your-site.atlassian.net"
                value={siteUrlInput}
                onChange={(e) => setSiteUrlInput(e.target.value)}
                className="px-3 py-2 rounded-xl border border-[#e6e9f7] bg-white/85 text-[13px] text-[#171b3c]"
              />
              <input
                type="email"
                required
                placeholder="Jira account email"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                className="px-3 py-2 rounded-xl border border-[#e6e9f7] bg-white/85 text-[13px] text-[#171b3c]"
              />
              <input
                type="password"
                required
                placeholder="Atlassian API token"
                value={apiTokenInput}
                onChange={(e) => setApiTokenInput(e.target.value)}
                className="px-3 py-2 rounded-xl border border-[#e6e9f7] bg-white/85 text-[13px] text-[#171b3c]"
              />
            </div>
            <Button type="submit" variant="primary" size="sm" disabled={busy}>
              {busy ? 'Verifying with Jira...' : 'Verify & Connect Jira Site'}
            </Button>
          </form>
        )}

        {status?.connected && (
          <div className="pt-3 border-t border-[#e6e9f7] flex flex-col sm:flex-row gap-2.5 sm:items-center">
            <select
              value={selectedProjKey}
              onChange={(e) => setSelectedProjKey(e.target.value)}
              className="flex-1 px-3 py-2 rounded-xl border border-[#e6e9f7] bg-white/85 text-[13px] text-[#171b3c]"
            >
              <option value="">Select Jira Cloud project...</option>
              {projects.map((p) => (
                <option key={p.id} value={p.key}>
                  {p.key} — {p.name}
                </option>
              ))}
            </select>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Link2 className="h-3.5 w-3.5" />}
              disabled={!selectedProjKey || busy}
              onClick={() => void handleBindProject()}
            >
              Link Project
            </Button>
          </div>
        )}
      </Card>

      {loading || !dashboard ? (
        <Card padding="lg" className="flex items-center justify-center gap-2 py-12 text-[#66708f]">
          <Loader2 className="h-5 w-5 animate-spin text-[#7769d8]" />
          <span>Loading Jira backlog preview...</span>
        </Card>
      ) : (
        <>
          <Card padding="md" className="space-y-1.5">
            <h2 className="text-[15px] font-semibold text-[#171b3c]">Backlog Conversion Preview</h2>
            <p className="text-[13px] text-[#4c5577]">
              <strong>Epic:</strong> {dashboard.epicPreviewTitle} •{' '}
              <strong>Confirmed Stories ready:</strong> {dashboard.storyPreviewCount}
            </p>
            <p className="text-[11.5px] text-[#727b99]">
              Includes BR-XXX IDs, client source evidence, Given/When/Then acceptance criteria, and non-binding Ambiguity Cost hour suggestions without duplicating existing issues.
            </p>
          </Card>

          <div className="space-y-3">
            <h2 className="text-[16px] font-semibold text-[#171b3c]">
              Created Jira Issues ({dashboard.issues.length})
            </h2>
            {dashboard.issues.length === 0 ? (
              <Card padding="md" className="text-[13px] text-[#66708f]">
                No Jira issues created yet for this project.
              </Card>
            ) : (
              dashboard.issues.map((iss) => (
                <Card key={iss.id} padding="md" className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge tone={iss.issueType === 'Epic' ? 'dark' : 'neutral'}>
                      {iss.issueType}
                    </Badge>
                    <span className="px-2 py-0.5 rounded-md bg-[#eef0fc] text-[#5148a9] text-[11px] font-semibold">
                      {iss.requirementCode}
                    </span>
                    <span className="text-[14px] font-semibold text-[#171b3c]">{iss.summary}</span>
                    <Badge tone="success">{iss.statusName}</Badge>
                    {iss.estimatedHours !== null && iss.estimatedHours !== undefined && (
                      <span className="text-[11.5px] text-[#66708f]">~{iss.estimatedHours}h est.</span>
                    )}
                  </div>
                  <a
                    href={iss.jiraIssueUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[12px] font-medium text-[#5148a9] hover:underline"
                  >
                    {iss.jiraIssueKey} <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </Card>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
}
