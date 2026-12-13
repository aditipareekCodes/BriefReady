import { useMemo, useState } from 'react';
import { ChevronRight, GitCommitHorizontal, GitPullRequest } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { Card } from '../ui/Card';
import { useI18n } from '../../i18n';
import {
  GITHUB_ACCEPTANCE_STATUSES,
  GITHUB_DEV_STATUSES,
  type GitHubAcceptanceStatus,
  type GitHubDevStatus,
  type GitHubTraceRow,
} from '../../types/github';
import { ACCEPTANCE_META, DEV_STATUS_META, PRIORITY_LABELS, issueStateLabel } from './githubMeta';

interface Props {
  rows: GitHubTraceRow[];
  selectedId: string | null;
  onOpen: (requirementId: string) => void;
}

const selectClass =
  'px-2.5 py-1.5 rounded-lg border border-[#d5daf0] bg-white text-[13px] text-[#171b3c] focus:outline-none focus:border-[#171b3c]';

export function GitHubTraceabilityTable({ rows, selectedId, onOpen }: Props) {
  const { t, formatDate } = useI18n();
  const [dev, setDev] = useState<'all' | GitHubDevStatus>('all');
  const [acc, setAcc] = useState<'all' | GitHubAcceptanceStatus>('all');
  const [priority, setPriority] = useState('all');
  const [unmappedOnly, setUnmappedOnly] = useState(false);

  const priorities = useMemo(
    () => Array.from(new Set(rows.flatMap((r) => [r.impactLevel, r.scopeBucket]))).filter((p) => PRIORITY_LABELS[p]),
    [rows]
  );

  const filtered = rows.filter(
    (r) =>
      (dev === 'all' || r.devStatus === dev) &&
      (acc === 'all' || r.acceptanceStatus === acc) &&
      (priority === 'all' || r.impactLevel === priority || r.scopeBucket === priority) &&
      (!unmappedOnly || r.isUnmapped)
  );

  const priorityLabel = (p: string) => (PRIORITY_LABELS[p] ? t(PRIORITY_LABELS[p]) : p);

  return (
    <Card padding="none" className="overflow-hidden">
      <div className="px-5 py-4 border-b border-[#eef1ff] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <h2 className="text-[16px] font-semibold text-[#171b3c]">{t('github.tableTitle')}</h2>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label={t('github.filterDev')} value={dev} onChange={(e) => setDev(e.target.value as typeof dev)} className={selectClass}>
            <option value="all">
              {t('github.filterDev')}: {t('github.filterAll')}
            </option>
            {GITHUB_DEV_STATUSES.map((s) => (
              <option key={s} value={s}>
                {t(DEV_STATUS_META[s].label)}
              </option>
            ))}
          </select>
          <select
            aria-label={t('github.filterAcceptance')}
            value={acc}
            onChange={(e) => setAcc(e.target.value as typeof acc)}
            className={selectClass}
          >
            <option value="all">
              {t('github.filterAcceptance')}: {t('github.filterAll')}
            </option>
            {GITHUB_ACCEPTANCE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {t(ACCEPTANCE_META[s].label)}
              </option>
            ))}
          </select>
          <select
            aria-label={t('github.filterPriority')}
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
            className={selectClass}
          >
            <option value="all">
              {t('github.filterPriority')}: {t('github.filterAll')}
            </option>
            {priorities.map((p) => (
              <option key={p} value={p}>
                {priorityLabel(p)}
              </option>
            ))}
          </select>
          <label className="inline-flex items-center gap-1.5 text-[13px] text-[#171b3c] cursor-pointer">
            <input
              type="checkbox"
              checked={unmappedOnly}
              onChange={(e) => setUnmappedOnly(e.target.checked)}
              className="h-4 w-4 accent-[#7769d8]"
            />
            {t('github.unmappedOnly')}
          </label>
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="px-5 py-8 text-center text-[13.5px] text-[#66708f]">{t('github.noApproved')}</p>
      ) : filtered.length === 0 ? (
        <p className="px-5 py-8 text-center text-[13.5px] text-[#66708f]">{t('github.noRows')}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead className="bg-[#f4f6ff]/80 text-[11.5px] font-semibold text-[#66708f] uppercase tracking-wide">
              <tr>
                <th className="px-5 py-2.5">{t('github.colRequirement')}</th>
                <th className="px-3 py-2.5">{t('github.colPriority')}</th>
                <th className="px-3 py-2.5">{t('github.colIssue')}</th>
                <th className="px-3 py-2.5">{t('github.colPrs')}</th>
                <th className="px-3 py-2.5">{t('github.colDev')}</th>
                <th className="px-3 py-2.5">{t('github.colAcceptance')}</th>
                <th className="px-3 py-2.5">{t('github.colUpdated')}</th>
                <th className="px-3 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1ff]">
              {filtered.map((r) => {
                const devMeta = DEV_STATUS_META[r.devStatus];
                const accMeta = ACCEPTANCE_META[r.acceptanceStatus];
                const closedNotMerged = r.issue?.issueState === 'closed' && r.devStatus !== 'merged';
                return (
                  <tr
                    key={r.requirementId}
                    onClick={() => onOpen(r.requirementId)}
                    className={`cursor-pointer hover:bg-[#f4f6ff]/80 ${selectedId === r.requirementId ? 'bg-[#eef1ff]/75' : ''}`}
                  >
                    <td className="px-5 py-3 align-top">
                      <div className="flex items-start gap-2">
                        <span className="px-1.5 py-0.5 rounded-md bg-[#eef1ff] text-[#171b3c] text-[11.5px] font-semibold shrink-0">
                          {r.requirementCode}
                        </span>
                        <span className="font-medium text-[#171b3c]">{r.title}</span>
                      </div>
                    </td>
                    <td className="px-3 py-3 align-top text-[12.5px] text-[#303653] whitespace-nowrap">
                      {priorityLabel(r.impactLevel)}
                      <span className="block text-[11.5px] text-[#66708f]">{priorityLabel(r.scopeBucket)}</span>
                    </td>
                    <td className="px-3 py-3 align-top">
                      {r.issue ? (
                        <div className="space-y-1">
                          <span className="font-medium text-[#171b3c]">#{r.issue.issueNumber}</span>
                          <div>
                            <Badge tone={r.issue.issueState === 'open' ? 'neutral' : 'dark'}>
                              {t(issueStateLabel(r.issue.issueState))}
                            </Badge>
                          </div>
                          {closedNotMerged && <p className="text-[11.5px] text-[#9E6814]">{t('github.closedNotMerged')}</p>}
                        </div>
                      ) : (
                        <Badge tone="warning">{t('github.notMapped')}</Badge>
                      )}
                    </td>
                    <td className="px-3 py-3 align-top text-[12.5px] text-[#303653] whitespace-nowrap">
                      <span className="inline-flex items-center gap-1">
                        <GitPullRequest className="h-3.5 w-3.5" />
                        {t('github.prCount', { count: r.pullRequests.length })}
                      </span>
                      <span className="flex items-center gap-1 text-[11.5px] text-[#66708f] mt-0.5">
                        <GitCommitHorizontal className="h-3.5 w-3.5" />
                        {t('github.commitCount', { count: r.commitCount })}
                      </span>
                    </td>
                    <td className="px-3 py-3 align-top">
                      <Badge tone={devMeta.tone}>{t(devMeta.label)}</Badge>
                    </td>
                    <td className="px-3 py-3 align-top">
                      <Badge tone={accMeta.tone}>{t(accMeta.label)}</Badge>
                    </td>
                    <td className="px-3 py-3 align-top text-[12px] text-[#66708f] whitespace-nowrap">
                      {r.lastUpdated ? formatDate(r.lastUpdated, { dateStyle: 'medium' }) : '—'}
                    </td>
                    <td className="px-3 py-3 align-top text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpen(r.requirementId);
                        }}
                        className="inline-flex items-center gap-0.5 text-[12.5px] font-medium text-[#171b3c] hover:underline cursor-pointer"
                      >
                        {t('github.details')} <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
