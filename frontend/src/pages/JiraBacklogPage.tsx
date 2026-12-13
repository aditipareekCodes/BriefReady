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
import { useI18n } from '../i18n';

export function JiraBacklogPage() {
  const { activeBrief, showToast } = useBriefStore();
  const { t, tx } = useI18n();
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
      showToast(t('jira.connectedToast'), 'success');
    } else if (jState === 'error') {
      showToast(
        t('jira.connectionFailed', { reason: searchParams.get('reason') || t('jira.reasonDenied') }),
        'error'
      );
    }
    const next = new URLSearchParams(searchParams);
    next.delete('jira');
    next.delete('reason');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, showToast, t]);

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
      showToast(err instanceof Error ? err.message : t('jira.loadFailed'), 'error');
    } finally {
      setLoading(false);
    }
  }, [briefId, showToast, t]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleConnect = async () => {
    setBusy(true);
    try {
      const { authUrl } = await getJiraAuthUrlApi('/app/jira');
      window.location.href = authUrl;
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('jira.oauthStartFailed'), 'error');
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
      showToast(t('jira.tokenConnected'), 'success');
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('jira.connectFailed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    setBusy(true);
    try {
      await disconnectJiraApi();
      showToast(t('jira.disconnectedToast'), 'info');
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('jira.disconnectFailed'), 'error');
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
      showToast(t('jira.projectLinked', { key: proj.key }), 'success');
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('jira.linkFailed'), 'error');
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
      showToast(t('jira.backlogPushed'), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('jira.pushFailed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!activeBrief) {
    return (
      <EmptyState
        icon={<KanbanSquare className="h-6 w-6" />}
        title={t('common.noActiveProject')}
        description={t('jira.noProjectDescription')}
      />
    );
  }

  const subtitle = t('jira.pageSubtitle');
  const nameIdx = subtitle.indexOf('{name}');
  const subtitleBefore = nameIdx >= 0 ? subtitle.slice(0, nameIdx) : subtitle;
  const subtitleAfter = nameIdx >= 0 ? subtitle.slice(nameIdx + '{name}'.length) : '';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-[26px] font-semibold text-[#171b3c]">
              {t('jira.pageTitle')}
            </h1>
            <HelpTip term={t('jira.helpTerm')} explanation={t('jira.helpExplanation')} />
          </div>
          <p className="text-[14px] text-[#66708f] mt-1">
            {subtitleBefore}
            <strong className="text-[#171b3c]">{activeBrief.name}</strong>
            {subtitleAfter}
          </p>
        </div>

        <Button
          variant="lime"
          size="sm"
          disabled={busy || !status?.connected || !dashboard?.projectMapping}
          leftIcon={<UploadCloud className="h-3.5 w-3.5" />}
          onClick={() => void handlePushBacklog()}
        >
          {t('jira.pushBacklog')}
        </Button>
      </div>

      {/* Jira Connection Card */}
      <Card padding="lg" className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-[16px] font-semibold text-[#171b3c]">{t('jira.cloudConnection')}</h2>
              {loading ? (
                <Badge tone="neutral">{t('jira.checking')}</Badge>
              ) : status?.connected ? (
                <Badge tone="success" dot>
                  {t('jira.connectedTo', {
                    account: status.siteName || status.accountEmail || t('jira.authorizedFallback'),
                  })}
                </Badge>
              ) : status?.configured ? (
                <Badge tone="warning" dot>
                  {t('jira.notConnected')}
                </Badge>
              ) : (
                <Badge tone="error" dot>
                  {t('jira.credentialsNotConfigured')}
                </Badge>
              )}
            </div>
            <p className="text-[13px] text-[#66708f]">{status?.message}</p>
          </div>

          {status?.connected ? (
            <Button variant="secondary" size="sm" disabled={busy} onClick={() => void handleDisconnect()}>
              {t('jira.disconnectJira')}
            </Button>
          ) : status?.oauthConfigured ? (
            <Button
              variant="primary"
              size="sm"
              disabled={busy}
              onClick={() => void handleConnect()}
            >
              {t('jira.connectOAuth')}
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
                <KeyRound className="h-3.5 w-3.5 text-[#171b3c]" />
                {t('jira.tokenFormTitle')}
              </p>
              <a
                href="https://id.atlassian.com/manage-profile/security/api-tokens"
                target="_blank"
                rel="noreferrer"
                className="text-[12px] text-[#171b3c] hover:underline inline-flex items-center gap-1"
              >
                {t('jira.createToken')} <ExternalLink className="h-3 w-3" />
              </a>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <input
                type="url"
                required
                placeholder="https://your-site.atlassian.net"
                value={siteUrlInput}
                onChange={(e) => setSiteUrlInput(e.target.value)}
                className="px-3 py-2 rounded-lg border border-[#e6e9f7] bg-white text-[13px] text-[#171b3c]"
              />
              <input
                type="email"
                required
                placeholder={t('jira.emailPlaceholder')}
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                className="px-3 py-2 rounded-lg border border-[#e6e9f7] bg-white text-[13px] text-[#171b3c]"
              />
              <input
                type="password"
                required
                placeholder={t('jira.tokenPlaceholder')}
                value={apiTokenInput}
                onChange={(e) => setApiTokenInput(e.target.value)}
                className="px-3 py-2 rounded-lg border border-[#e6e9f7] bg-white text-[13px] text-[#171b3c]"
              />
            </div>
            <Button type="submit" variant="primary" size="sm" disabled={busy}>
              {busy ? t('jira.verifying') : t('jira.verifyConnect')}
            </Button>
          </form>
        )}

        {status?.connected && (
          <div className="pt-3 border-t border-[#e6e9f7] flex flex-col sm:flex-row gap-2.5 sm:items-center">
            <select
              value={selectedProjKey}
              onChange={(e) => setSelectedProjKey(e.target.value)}
              className="flex-1 px-3 py-2 rounded-lg border border-[#e6e9f7] bg-white text-[13px] text-[#171b3c]"
            >
              <option value="">{t('jira.selectProject')}</option>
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
              {t('jira.linkProject')}
            </Button>
          </div>
        )}
      </Card>

      {loading || !dashboard ? (
        <Card padding="lg" className="flex items-center justify-center gap-2 py-12 text-[#66708f]">
          <Loader2 className="h-5 w-5 animate-spin text-[#171b3c]" />
          <span>{t('jira.loadingPreview')}</span>
        </Card>
      ) : (
        <>
          <Card padding="md" className="space-y-1.5">
            <h2 className="text-[15px] font-semibold text-[#171b3c]">{t('jira.previewTitle')}</h2>
            <p className="text-[13px] text-[#303653]">
              <strong>{t('jira.epicLabel')}</strong> {dashboard.epicPreviewTitle} •{' '}
              <strong>{t('jira.storiesReadyLabel')}</strong> {dashboard.storyPreviewCount}
            </p>
            <p className="text-[11.5px] text-[#66708f]">
              {t('jira.previewNote')}
            </p>
          </Card>

          <div className="space-y-3">
            <h2 className="text-[16px] font-semibold text-[#171b3c]">
              {t('jira.createdIssues', { count: dashboard.issues.length })}
            </h2>
            {dashboard.issues.length === 0 ? (
              <Card padding="md" className="text-[13px] text-[#66708f]">
                {t('jira.noIssues')}
              </Card>
            ) : (
              dashboard.issues.map((iss) => (
                <Card key={iss.id} padding="md" className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge tone={iss.issueType === 'Epic' ? 'dark' : 'neutral'}>
                      {tx(`jira.issueType_${iss.issueType}`, iss.issueType)}
                    </Badge>
                    <span className="px-2 py-0.5 rounded-md bg-[#eef1ff]/75 text-[#171b3c] text-[11px] font-semibold">
                      {iss.requirementCode}
                    </span>
                    <span className="text-[14px] font-semibold text-[#171b3c]">{iss.summary}</span>
                    <Badge tone="success">{iss.statusName}</Badge>
                    {iss.estimatedHours !== null && iss.estimatedHours !== undefined && (
                      <span className="text-[11.5px] text-[#66708f]">
                        {t('jira.estimatedHours', { hours: iss.estimatedHours })}
                      </span>
                    )}
                  </div>
                  <a
                    href={iss.jiraIssueUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[12px] font-medium text-[#171b3c] hover:underline"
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
