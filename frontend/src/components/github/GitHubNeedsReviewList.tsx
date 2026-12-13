import { useState } from 'react';
import { AlertTriangle, GitCommitHorizontal, GitPullRequest } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { useI18n } from '../../i18n';
import type { GitHubTraceRow, GitHubWorkLink } from '../../types/github';
import { prStateMeta, safeGitHubUrl } from './githubMeta';

interface Props {
  items: GitHubWorkLink[];
  requirements: GitHubTraceRow[];
  busy: boolean;
  onAssign: (linkId: string, requirementId: string) => void;
  onDismiss: (linkId: string) => void;
}

export function GitHubNeedsReviewList({ items, requirements, busy, onAssign, onDismiss }: Props) {
  const { t } = useI18n();
  const [choice, setChoice] = useState<Record<string, string>>({});

  return (
    <Card padding="md" className="space-y-3">
      <div>
        <h2 className="flex items-center gap-2 text-[16px] font-semibold text-[#0C0A08]">
          <AlertTriangle className={`h-4 w-4 ${items.length ? 'text-[#E6A23C]' : 'text-[#6D6C6B]'}`} />
          {t('github.needsReviewTitle')}
          {items.length > 0 && <Badge tone="warning">{items.length}</Badge>}
        </h2>
        <p className="text-[12.5px] text-[#6D6C6B] mt-0.5">{t('github.needsReviewHelp')}</p>
      </div>
      {items.length === 0 ? (
        <p className="text-[13px] text-[#6D6C6B]">{t('github.needsReviewEmpty')}</p>
      ) : (
        <ul className="divide-y divide-[#EEECE8]">
          {items.map((item) => {
            const url = safeGitHubUrl(item.url);
            const isPr = item.kind === 'pull_request';
            const st = prStateMeta(item);
            return (
              <li key={item.id} className="py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-1.5 text-[13px] text-[#0C0A08]">
                    {isPr ? <GitPullRequest className="h-3.5 w-3.5 shrink-0" /> : <GitCommitHorizontal className="h-3.5 w-3.5 shrink-0" />}
                    <span className="font-mono text-[12px] font-semibold">{item.displayId}</span>
                    {url ? (
                      <a href={url} target="_blank" rel="noopener noreferrer" className="truncate hover:underline">
                        {item.title}
                      </a>
                    ) : (
                      <span className="truncate">{item.title}</span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-[#6D6C6B]">
                    {item.requirementCode && <Badge tone="warning">{t('github.referencesCode', { code: item.requirementCode })}</Badge>}
                    {isPr && <Badge tone={st.tone}>{t(st.label)}</Badge>}
                    {item.author && <span>{t('github.byAuthor', { author: item.author })}</span>}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <select
                    value={choice[item.id] ?? ''}
                    onChange={(e) => setChoice((c) => ({ ...c, [item.id]: e.target.value }))}
                    aria-label={t('github.chooseRequirement')}
                    className="px-2.5 py-1.5 rounded-lg border border-[#D2CECB] bg-white text-[13px] text-[#0C0A08] max-w-[220px]"
                  >
                    <option value="">{t('github.chooseRequirement')}</option>
                    {requirements.map((r) => (
                      <option key={r.requirementId} value={r.requirementId}>
                        {r.requirementCode} · {r.title}
                      </option>
                    ))}
                  </select>
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={busy || !choice[item.id]}
                    onClick={() => onAssign(item.id, choice[item.id])}
                  >
                    {t('github.link')}
                  </Button>
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => onDismiss(item.id)}>
                    {t('github.dismiss')}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
