import { useEffect, useState } from 'react';
import { ExternalLink, GitBranch, Link2, Loader2, Lock, Search, ShieldAlert, Unplug } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { useI18n } from '../../i18n';
import type { GitHubConnectionStatus, GitHubRepoMappingDetail, GitHubRepoOption } from '../../types/github';
import { safeGitHubUrl } from './githubMeta';

interface Props {
  status: GitHubConnectionStatus | null;
  repoMapping: GitHubRepoMappingDetail | null | undefined;
  repos: GitHubRepoOption[];
  reposLoading: boolean;
  busy: boolean;
  onConnect: () => void;
  onDisconnectAccount: () => void;
  onSearchRepos: (query: string) => void;
  onSelectRepo: (repo: GitHubRepoOption) => void;
  onDisconnectRepo: () => void;
}

export function GitHubConnectionCard({
  status,
  repoMapping,
  repos,
  reposLoading,
  busy,
  onConnect,
  onDisconnectAccount,
  onSearchRepos,
  onSelectRepo,
  onDisconnectRepo,
}: Props) {
  const { t, formatDate } = useI18n();
  const [query, setQuery] = useState('');
  const [picking, setPicking] = useState(false);
  const showPicker = Boolean(status?.connected) && (picking || !repoMapping);

  useEffect(() => {
    if (!showPicker) return;
    const handle = window.setTimeout(() => onSearchRepos(query.trim()), 300);
    return () => window.clearTimeout(handle);
  }, [query, showPicker, onSearchRepos]);

  const statusBadge = !status ? (
    <Badge tone="neutral">{t('github.checking')}</Badge>
  ) : status.status === 'connected' ? (
    <Badge tone="success" dot>
      {t('github.statusConnected', { login: status.githubLogin || '?' })}
    </Badge>
  ) : status.status === 'revoked' ? (
    <Badge tone="error" dot>
      {t('github.statusRevoked')}
    </Badge>
  ) : status.status === 'unconfigured' ? (
    <Badge tone="warning" dot>
      {t('github.statusUnconfigured')}
    </Badge>
  ) : status.status === 'error' ? (
    <Badge tone="error" dot>
      {t('github.statusError')}
    </Badge>
  ) : (
    <Badge tone="neutral" dot>
      {t('github.statusNotConnected')}
    </Badge>
  );

  const repoUrl = safeGitHubUrl(repoMapping?.htmlUrl);

  return (
    <Card padding="lg" className="space-y-4">
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-[16px] font-semibold text-[#0C0A08]">{t('github.connectionTitle')}</h2>
            {statusBadge}
          </div>
          {status?.status === 'revoked' && (
            <p className="text-[13px] text-[#A83834] flex items-start gap-1.5">
              <ShieldAlert className="h-4 w-4 mt-0.5 shrink-0" />
              {t('github.revokedHelp')}
            </p>
          )}
          {status?.status === 'disconnected' && (
            <p className="text-[13px] text-[#6D6C6B]">{t('github.notConnectedHelp')}</p>
          )}
          {status?.connected && (
            <div className="text-[12px] text-[#6D6C6B] flex flex-wrap gap-x-4 gap-y-1">
              {status.grantedScopes.length > 0 && (
                <span>{t('github.grantedScopes', { scopes: status.grantedScopes.join(', ') })}</span>
              )}
              {status.lastValidatedAt && (
                <span>
                  {t('github.lastValidated', {
                    time: formatDate(status.lastValidatedAt, { dateStyle: 'medium', timeStyle: 'short' }),
                  })}
                </span>
              )}
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          {status?.connected ? (
            <Button variant="secondary" size="sm" disabled={busy} onClick={onDisconnectAccount}>
              {t('github.disconnectAccount')}
            </Button>
          ) : (
            status?.configured && (
              <Button variant="primary" size="sm" disabled={busy} onClick={onConnect}>
                {status.status === 'revoked' ? t('github.reconnectGitHub') : t('github.connectGitHub')}
              </Button>
            )
          )}
        </div>
      </div>

      {status && !status.configured && (
        <div className="rounded-lg border border-[#F4D9AC] bg-[#FDF5E8] p-4 space-y-3">
          <div>
            <p className="text-[13.5px] font-semibold text-[#9E6814]">{t('github.unconfiguredTitle')}</p>
            <p className="text-[13px] text-[#4B4947] mt-0.5">{t('github.unconfiguredHelp')}</p>
          </div>
          <ul className="space-y-1.5">
            {status.configItems.map((item) => (
              <li key={item.name} className="flex flex-wrap items-center gap-2 text-[12.5px]">
                <code className="px-1.5 py-0.5 rounded bg-white border border-[#D2CECB] text-[#0C0A08] font-mono text-[12px]">
                  {item.name}
                </code>
                <Badge tone={item.required ? 'dark' : 'neutral'}>
                  {item.required ? t('github.configRequired') : t('github.configOptional')}
                </Badge>
                <Badge tone={item.configured ? 'success' : 'warning'}>
                  {item.configured ? t('github.configSet') : t('github.configMissing')}
                </Badge>
              </li>
            ))}
          </ul>
          <div className="text-[12.5px] text-[#4B4947] space-y-1">
            <p>{t('github.callbackHint')}</p>
            <code className="block px-2 py-1 rounded bg-white border border-[#D2CECB] font-mono text-[12px] break-all">
              {status.callbackUrl}
            </code>
            <p className="pt-1">{t('github.webhookHint')}</p>
            <code className="block px-2 py-1 rounded bg-white border border-[#D2CECB] font-mono text-[12px] break-all">
              {status.webhookUrl}
            </code>
          </div>
        </div>
      )}

      {status?.configured && (
        <p className="text-[12px] text-[#6D6C6B] flex items-start gap-1.5">
          <Lock className="h-3.5 w-3.5 mt-0.5 shrink-0" />
          {t('github.scopeExplanation')}
        </p>
      )}

      {/* Repository for this brief */}
      <div className="pt-3 border-t border-[#EEECE8] space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[12px] font-medium text-[#6D6C6B]">{t('github.repoSection')}</p>
            {repoMapping ? (
              <div className="flex items-center gap-2 flex-wrap mt-0.5">
                <GitBranch className="h-4 w-4 text-[#0C0A08]" />
                <span className="text-[14px] font-semibold text-[#0C0A08] break-all">{repoMapping.fullName}</span>
                <Badge tone="neutral">{repoMapping.isPrivate ? t('github.repoPrivate') : t('github.repoPublic')}</Badge>
                {repoUrl && (
                  <a
                    href={repoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[12px] font-medium text-[#0C0A08] hover:underline"
                  >
                    {t('github.openOnGitHub')} <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            ) : (
              <p className="text-[13px] text-[#4B4947] mt-0.5">{t('github.noRepo')}</p>
            )}
          </div>
          {repoMapping && (
            <div className="flex flex-wrap gap-2">
              {status?.connected && (
                <Button variant="secondary" size="sm" disabled={busy} onClick={() => setPicking((v) => !v)}>
                  {picking ? t('github.cancel') : t('github.switchRepo')}
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                disabled={busy}
                leftIcon={<Unplug className="h-3.5 w-3.5" />}
                onClick={onDisconnectRepo}
              >
                {t('github.disconnectRepo')}
              </Button>
            </div>
          )}
        </div>

        {showPicker && (
          <div className="space-y-2">
            {repoMapping && <p className="text-[12px] text-[#6D6C6B]">{t('github.switchRepoHelp')}</p>}
            <div className="relative">
              <Search className="h-4 w-4 text-[#6D6C6B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('github.searchRepos')}
                aria-label={t('github.searchRepos')}
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#D2CECB] bg-white text-[13px] text-[#0C0A08] focus:outline-none focus:border-[#0C0A08]"
              />
            </div>
            <div className="max-h-64 overflow-y-auto rounded-lg border border-[#EEECE8] divide-y divide-[#EEECE8]">
              {reposLoading ? (
                <div className="flex items-center gap-2 p-3 text-[13px] text-[#6D6C6B]">
                  <Loader2 className="h-4 w-4 animate-spin" /> {t('github.reposLoading')}
                </div>
              ) : repos.length === 0 ? (
                <p className="p-3 text-[13px] text-[#6D6C6B]">{t('github.noReposFound')}</p>
              ) : (
                repos.map((r) => {
                  const active = repoMapping?.fullName.toLowerCase() === r.fullName.toLowerCase();
                  return (
                    <div key={r.id || r.fullName} className="flex items-center justify-between gap-2 px-3 py-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[13px] font-medium text-[#0C0A08] truncate">{r.fullName}</span>
                        <Badge tone="neutral">{r.private ? t('github.repoPrivate') : t('github.repoPublic')}</Badge>
                      </div>
                      <Button
                        variant={active ? 'ghost' : 'primary'}
                        size="sm"
                        disabled={busy || active}
                        leftIcon={<Link2 className="h-3.5 w-3.5" />}
                        onClick={() => {
                          onSelectRepo(r);
                          setPicking(false);
                        }}
                      >
                        {active ? t('github.activeRepo') : t('github.useRepo')}
                      </Button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
