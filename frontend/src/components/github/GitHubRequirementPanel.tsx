import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  ExternalLink,
  GitCommitHorizontal,
  GitPullRequest,
  History,
  Link2,
  Loader2,
  Plus,
  Search,
  ShieldCheck,
  Unlink,
  X,
} from 'lucide-react';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { useI18n } from '../../i18n';
import { ApiError } from '../../services/api';
import {
  createGitHubIssueForRequirement,
  dismissGitHubWorkLink,
  getGitHubRequirementDetail,
  linkGitHubIssue,
  linkGitHubWorkItem,
  listGitHubIssues,
  unlinkGitHubIssue,
  updateGitHubAcceptance,
} from '../../services/githubApi';
import {
  GITHUB_ACCEPTANCE_STATUSES,
  type GitHubAcceptanceStatus,
  type GitHubIssueList,
  type GitHubIssueStateFilter,
  type GitHubRequirementDetail,
  type GitHubWorkItemKind,
  type GitHubWorkLink,
} from '../../types/github';
import {
  ACCEPTANCE_META,
  DEV_STATUS_META,
  LINK_SOURCE_LABELS,
  REVIEW_LABELS,
  TRACE_EVENT_LABELS,
  errorMessage,
  issueStateLabel,
  prStateMeta,
  safeGitHubUrl,
} from './githubMeta';

interface Props {
  briefId: string;
  requirementId: string;
  hasRepo: boolean;
  canUseGitHub: boolean;
  onClose: () => void;
  onChanged: () => void;
  notify: (message: string, tone: 'success' | 'error' | 'info') => void;
}

const inputClass =
  'px-3 py-2 rounded-lg border border-[#d5daf0] bg-white text-[13px] text-[#171b3c] focus:outline-none focus:border-[#171b3c]';

function Section({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-2.5 pt-4 border-t border-[#eef1ff]">
      <h3 className="flex items-center gap-1.5 text-[14px] font-semibold text-[#171b3c]">
        {icon}
        {title}
      </h3>
      {children}
    </section>
  );
}

function ExtLink({ url, children }: { url?: string | null; children: ReactNode }) {
  const safe = safeGitHubUrl(url);
  if (!safe) return <span>{children}</span>;
  return (
    <a href={safe} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:underline">
      {children}
      <ExternalLink className="h-3 w-3 shrink-0" />
    </a>
  );
}

export function GitHubRequirementPanel({ briefId, requirementId, hasRepo, canUseGitHub, onClose, onChanged, notify }: Props) {
  const { t, formatDate } = useI18n();
  const [detail, setDetail] = useState<GitHubRequirementDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Issue search
  const [showSearch, setShowSearch] = useState(false);
  const [issueQuery, setIssueQuery] = useState('');
  const [issueState, setIssueState] = useState<GitHubIssueStateFilter>('open');
  const [issuePage, setIssuePage] = useState(1);
  const [issues, setIssues] = useState<GitHubIssueList | null>(null);
  const [issuesLoading, setIssuesLoading] = useState(false);
  // Manual work-item link
  const [workKind, setWorkKind] = useState<GitHubWorkItemKind>('pull_request');
  const [workRef, setWorkRef] = useState('');
  // Acceptance
  const [accStatus, setAccStatus] = useState<GitHubAcceptanceStatus>('not_tested');
  const [accNote, setAccNote] = useState('');

  const fmt = (ts?: string | null) => (ts ? formatDate(ts, { dateStyle: 'medium', timeStyle: 'short' }) : '—');

  const applyDetail = useCallback((d: GitHubRequirementDetail) => {
    setDetail(d);
    setAccStatus(d.row.acceptanceStatus);
    setAccNote(d.row.acceptanceNote ?? '');
  }, []);

  const load = useCallback(async () => {
    try {
      applyDetail(await getGitHubRequirementDetail(briefId, requirementId));
      setLoadError(null);
    } catch (err) {
      setLoadError(errorMessage(err, t('github.loadDetailFailed')));
    }
  }, [briefId, requirementId, applyDetail, t]);

  // The parent remounts this panel per requirement (key), so state starts fresh without resetting here.
  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const run = async (action: () => Promise<GitHubRequirementDetail | unknown>, success: string) => {
    setBusy(true);
    try {
      const result = await action();
      if (result && typeof result === 'object' && 'row' in result) applyDetail(result as GitHubRequirementDetail);
      else await load();
      notify(success, 'success');
      onChanged();
      return true;
    } catch (err) {
      notify(errorMessage(err, t('github.loadDetailFailed')), 'error');
      // 409 = the mapping changed elsewhere or the GitHub token was revoked: reload instead of showing stale state.
      if (err instanceof ApiError && err.status === 409) {
        void load();
        onChanged();
      }
      return false;
    } finally {
      setBusy(false);
    }
  };

  const searchIssues = async (page = 1) => {
    setIssuesLoading(true);
    try {
      setIssues(await listGitHubIssues(briefId, { state: issueState, q: issueQuery.trim(), page, perPage: 10 }));
      setIssuePage(page);
    } catch (err) {
      notify(errorMessage(err, t('github.loadDetailFailed')), 'error');
    } finally {
      setIssuesLoading(false);
    }
  };

  const row = detail?.row;
  const issue = row?.issue;

  const linkIssue = async (num: number, replace: boolean) => {
    const ok = await run(() => linkGitHubIssue(briefId, requirementId, num, replace), t('github.issueLinked'));
    if (ok) {
      setShowSearch(false);
      setIssues(null);
    }
  };

  const renderWork = (item: GitHubWorkLink) => {
    const isPr = item.kind === 'pull_request';
    const st = prStateMeta(item);
    return (
      <li key={item.id} className="rounded-lg border border-[#eef1ff] p-3 space-y-1.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 text-[13px] text-[#171b3c]">
            <span className="font-semibold mr-1.5 font-mono text-[12px]">{item.displayId}</span>
            <ExtLink url={item.url}>
              <span className="break-words">{item.title}</span>
            </ExtLink>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void run(() => dismissGitHubWorkLink(briefId, item.id), t('github.linkDismissed'))}
            className="text-[12px] text-[#66708f] hover:text-[#A83834] shrink-0 cursor-pointer disabled:opacity-50"
          >
            {t('github.removeLink')}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-[#66708f]">
          {isPr && <Badge tone={st.tone}>{t(st.label)}</Badge>}
          {isPr && item.reviewState && REVIEW_LABELS[item.reviewState] && (
            <Badge tone={item.reviewState === 'approved' ? 'success' : item.reviewState === 'changes_requested' ? 'error' : 'neutral'}>
              {t(REVIEW_LABELS[item.reviewState])}
            </Badge>
          )}
          {LINK_SOURCE_LABELS[item.linkSource] && <Badge tone="neutral">{t(LINK_SOURCE_LABELS[item.linkSource])}</Badge>}
          {item.author && <span>{t('github.byAuthor', { author: item.author })}</span>}
          {item.headBranch && <span className="font-mono">{t('github.branch', { branch: item.headBranch })}</span>}
          {item.mergedAt && <span>{fmt(item.mergedAt)}</span>}
        </div>
      </li>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#171b3c]/38 backdrop-blur-[4px]" onClick={onClose}>
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={t('github.detailTitle')}
        onClick={(e) => e.stopPropagation()}
        className="h-full w-full max-w-2xl bg-white/92 backdrop-blur-2xl border-l border-white/90 shadow-[-16px_0_45px_rgba(76,91,150,0.18)] overflow-y-auto"
      >
        <div className="sticky top-0 z-10 bg-white/85 backdrop-blur-xl border-b border-[#e6e9f7] px-6 py-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11.5px] font-semibold uppercase tracking-wider text-[#66708f]">{t('github.detailTitle')}</p>
            {row && (
              <h2 className="text-[19px] font-semibold text-[#171b3c] mt-0.5">
                <span className="mr-2 px-1.5 py-0.5 rounded-md bg-[#eef1ff] text-[13px] align-middle">{row.requirementCode}</span>
                {row.title}
              </h2>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('github.close')}
            className="br-glass-btn h-8 w-8 rounded-lg flex items-center justify-center text-[#66708f] hover:bg-[#e5e9ff] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4">
          {loadError ? (
            <div className="rounded-lg border border-[#F2C6C4] bg-[#FBEEED] p-4 text-[13px] text-[#A83834] space-y-2">
              <p>{loadError}</p>
              <Button size="sm" variant="secondary" onClick={() => void load()}>
                {t('github.retry')}
              </Button>
            </div>
          ) : !detail || !row ? (
            <div className="flex items-center gap-2 py-10 justify-center text-[13px] text-[#66708f]">
              <Loader2 className="h-4 w-4 animate-spin" /> {t('github.loading')}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                <Badge tone={DEV_STATUS_META[row.devStatus].tone}>{t(DEV_STATUS_META[row.devStatus].label)}</Badge>
                <Badge tone={ACCEPTANCE_META[row.acceptanceStatus].tone}>{t(ACCEPTANCE_META[row.acceptanceStatus].label)}</Badge>
              </div>
              <p className="text-[13.5px] text-[#303653] leading-relaxed">{detail.explanation}</p>

              {/* Issue */}
              <Section title={t('github.sectionIssue')} icon={<Link2 className="h-4 w-4" />}>
                {issue ? (
                  <div className="rounded-lg border border-[#d5daf0] p-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-[13.5px] font-medium text-[#171b3c] min-w-0">
                        <ExtLink url={issue.issueUrl}>
                          <span className="break-words">
                            #{issue.issueNumber} {issue.issueTitle}
                          </span>
                        </ExtLink>
                      </div>
                      <Badge tone={issue.issueState === 'open' ? 'neutral' : 'dark'}>{t(issueStateLabel(issue.issueState))}</Badge>
                    </div>
                    {issue.issueState === 'closed' && row.devStatus !== 'merged' && (
                      <p className="text-[12px] text-[#9E6814]">{t('github.closedNotMerged')}</p>
                    )}
                    <p className="text-[12.5px] text-[#303653] whitespace-pre-line break-words">
                      {issue.issueBodyExcerpt || t('github.noBody')}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-[#66708f]">
                      {issue.labels.map((lb) => (
                        <Badge key={lb} tone="neutral">
                          {lb}
                        </Badge>
                      ))}
                      {issue.assignee && <span>{t('github.assignee', { name: issue.assignee })}</span>}
                      {issue.issueUpdatedAt && <span>{t('github.updated', { time: fmt(issue.issueUpdatedAt) })}</span>}
                      <span>
                        {issue.linkSource === 'created' ? t('github.linkSourceCreated') : t('github.linkSourceManual')}
                      </span>
                      {issue.mappedBy && <span>{t('github.mappedBy', { name: issue.mappedBy })}</span>}
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy || !canUseGitHub}
                        onClick={() => setShowSearch((v) => !v)}
                      >
                        {t('github.changeIssue')}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        leftIcon={<Unlink className="h-3.5 w-3.5" />}
                        onClick={() => {
                          if (window.confirm(t('github.unlinkConfirm', { number: issue.issueNumber, code: row.requirementCode }))) {
                            void run(() => unlinkGitHubIssue(briefId, requirementId), t('github.issueUnlinked'));
                          }
                        }}
                      >
                        {t('github.unlinkIssue')}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <p className="text-[12.5px] text-[#66708f]">{t('github.createIssueHelp')}</p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="lime"
                        disabled={busy || !hasRepo || !canUseGitHub}
                        leftIcon={<Plus className="h-3.5 w-3.5" />}
                        onClick={() => void run(() => createGitHubIssueForRequirement(briefId, requirementId), t('github.issueCreated'))}
                      >
                        {t('github.createIssue')}
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy || !hasRepo || !canUseGitHub}
                        leftIcon={<Search className="h-3.5 w-3.5" />}
                        onClick={() => setShowSearch((v) => !v)}
                      >
                        {t('github.orLinkExisting')}
                      </Button>
                    </div>
                  </div>
                )}

                {showSearch && (
                  <div className="rounded-lg bg-[#f4f6ff]/80 border border-[#eef1ff] p-3 space-y-2.5">
                    <form
                      className="flex flex-wrap gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void searchIssues(1);
                      }}
                    >
                      <input
                        value={issueQuery}
                        onChange={(e) => setIssueQuery(e.target.value)}
                        placeholder={t('github.searchIssues')}
                        aria-label={t('github.searchIssues')}
                        className={`${inputClass} flex-1 min-w-[180px]`}
                      />
                      <select
                        value={issueState}
                        onChange={(e) => setIssueState(e.target.value as GitHubIssueStateFilter)}
                        aria-label={t('github.stateAll')}
                        className={inputClass}
                      >
                        <option value="open">{t('github.stateOpen')}</option>
                        <option value="closed">{t('github.stateClosed')}</option>
                        <option value="all">{t('github.stateAll')}</option>
                      </select>
                      <Button size="sm" variant="primary" type="submit" disabled={issuesLoading} className="h-[38px]">
                        {t('github.search')}
                      </Button>
                    </form>
                    {issuesLoading ? (
                      <div className="flex items-center gap-2 text-[13px] text-[#66708f]">
                        <Loader2 className="h-4 w-4 animate-spin" /> {t('github.loading')}
                      </div>
                    ) : issues ? (
                      issues.items.length === 0 ? (
                        <p className="text-[13px] text-[#66708f]">{t('github.noIssuesFound')}</p>
                      ) : (
                        <ul className="space-y-1.5">
                          {issues.items.map((it) => {
                            const isCurrent = issue?.issueNumber === it.number;
                            const elsewhere = it.linkedRequirementId && it.linkedRequirementId !== requirementId;
                            return (
                              <li key={it.number} className="rounded-lg bg-white border border-[#eef1ff] p-2.5 flex items-start justify-between gap-2">
                                <div className="min-w-0 space-y-1">
                                  <div className="text-[13px] text-[#171b3c] font-medium">
                                    <ExtLink url={it.url}>
                                      <span className="break-words">
                                        #{it.number} {it.title}
                                      </span>
                                    </ExtLink>
                                  </div>
                                  {it.bodyExcerpt && <p className="text-[12px] text-[#66708f] line-clamp-2 break-words">{it.bodyExcerpt}</p>}
                                  <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-[#66708f]">
                                    <Badge tone={it.state === 'open' ? 'neutral' : 'dark'}>{t(issueStateLabel(it.state))}</Badge>
                                    {it.labels.map((lb) => (
                                      <Badge key={lb} tone="neutral">
                                        {lb}
                                      </Badge>
                                    ))}
                                    {it.assignee && <span>{t('github.assignee', { name: it.assignee })}</span>}
                                    {it.updatedAt && <span>{t('github.updated', { time: fmt(it.updatedAt) })}</span>}
                                    {elsewhere && <Badge tone="warning">{t('github.linkedTo', { code: it.linkedRequirementCode })}</Badge>}
                                  </div>
                                </div>
                                {isCurrent ? (
                                  <Badge tone="success">{t('github.thisIssue')}</Badge>
                                ) : (
                                  <Button
                                    size="sm"
                                    variant={elsewhere || issue ? 'secondary' : 'primary'}
                                    disabled={busy}
                                    onClick={() => void linkIssue(it.number, Boolean(elsewhere || issue))}
                                  >
                                    {elsewhere ? t('github.moveHere') : issue ? t('github.replaceWith') : t('github.link')}
                                  </Button>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      )
                    ) : null}
                    {issues && (issuePage > 1 || issues.hasNext) && (
                      <div className="flex justify-between">
                        <Button size="sm" variant="ghost" disabled={issuePage <= 1 || issuesLoading} onClick={() => void searchIssues(issuePage - 1)}>
                          {t('github.prevPage')}
                        </Button>
                        <Button size="sm" variant="ghost" disabled={!issues.hasNext || issuesLoading} onClick={() => void searchIssues(issuePage + 1)}>
                          {t('github.nextPage')}
                        </Button>
                      </div>
                    )}
                  </div>
                )}

                {detail.mappingHistory.some((m) => m.mappingStatus === 'removed') && (
                  <div className="text-[12px] text-[#66708f] space-y-0.5">
                    <p className="font-medium text-[#303653]">{t('github.mappingHistory')}</p>
                    {detail.mappingHistory
                      .filter((m) => m.mappingStatus === 'removed')
                      .map((m) => (
                        <p key={m.id}>
                          <span className="font-mono">{m.repoFullName}#{m.issueNumber}</span> · {t('github.removed')} · {fmt(m.updatedAt)}
                        </p>
                      ))}
                  </div>
                )}
              </Section>

              {/* PRs and commits */}
              <Section title={t('github.sectionWork')} icon={<GitPullRequest className="h-4 w-4" />}>
                {detail.pullRequests.length === 0 ? (
                  <p className="text-[13px] text-[#66708f]">{t('github.noPrs')}</p>
                ) : (
                  <ul className="space-y-2">{detail.pullRequests.map(renderWork)}</ul>
                )}
                <div className="flex items-center gap-1.5 text-[12.5px] font-medium text-[#303653] pt-1">
                  <GitCommitHorizontal className="h-3.5 w-3.5" />
                  {t('github.commitCount', { count: detail.commits.length })}
                </div>
                {detail.commits.length === 0 ? (
                  <p className="text-[13px] text-[#66708f]">{t('github.noCommits')}</p>
                ) : (
                  <ul className="space-y-2">{detail.commits.map(renderWork)}</ul>
                )}
                <form
                  className="rounded-lg bg-[#f4f6ff]/80 border border-[#eef1ff] p-3 space-y-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!workRef.trim()) return;
                    void run(() => linkGitHubWorkItem(briefId, requirementId, workKind, workRef.trim()), t('github.workLinked')).then(
                      (ok) => ok && setWorkRef('')
                    );
                  }}
                >
                  <p className="text-[12.5px] font-medium text-[#171b3c]">{t('github.manualLinkTitle')}</p>
                  <div className="flex flex-wrap gap-2">
                    <select
                      value={workKind}
                      onChange={(e) => setWorkKind(e.target.value as GitHubWorkItemKind)}
                      aria-label={t('github.manualLinkTitle')}
                      className={inputClass}
                    >
                      <option value="pull_request">{t('github.kindPr')}</option>
                      <option value="commit">{t('github.kindCommit')}</option>
                    </select>
                    <input
                      value={workRef}
                      onChange={(e) => setWorkRef(e.target.value)}
                      placeholder={workKind === 'pull_request' ? t('github.refPlaceholderPr') : t('github.refPlaceholderCommit')}
                      aria-label={workKind === 'pull_request' ? t('github.refPlaceholderPr') : t('github.refPlaceholderCommit')}
                      className={`${inputClass} flex-1 min-w-[140px] font-mono`}
                      maxLength={64}
                    />
                    <Button size="sm" variant="primary" type="submit" disabled={busy || !workRef.trim() || !hasRepo || !canUseGitHub} className="h-[38px]">
                      {t('github.link')}
                    </Button>
                  </div>
                </form>
                {detail.dismissedLinks.length > 0 && (
                  <p className="text-[12px] text-[#66708f]">
                    {t('github.dismissedLinks')}: {detail.dismissedLinks.map((d) => d.displayId).join(', ')}
                  </p>
                )}
              </Section>

              {/* Acceptance */}
              <Section title={t('github.sectionAcceptance')} icon={<ShieldCheck className="h-4 w-4" />}>
                <p className="text-[12.5px] text-[#66708f]">{t('github.acceptanceHelp')}</p>
                <div className="rounded-lg border border-[#eef1ff] p-3 space-y-1.5">
                  <p className="text-[12.5px] font-medium text-[#171b3c]">{t('github.acceptanceCriteria')}</p>
                  {detail.acceptanceCriteria.length === 0 ? (
                    <p className="text-[12.5px] text-[#66708f]">{t('github.noCriteria')}</p>
                  ) : (
                    <ul className="space-y-1 text-[12.5px] text-[#303653]">
                      {detail.acceptanceCriteria.map((c) => (
                        <li key={c.id}>
                          {/* i18n-ignore-next-line */}
                          <strong>Given</strong> {c.givenClause}, <strong>When</strong> {c.whenClause}, <strong>Then</strong> {c.thenClause}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                {issue ? (
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-1.5">
                      {GITHUB_ACCEPTANCE_STATUSES.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setAccStatus(s)}
                          aria-pressed={accStatus === s}
                          className={`px-2.5 py-1 rounded-md border text-[12.5px] font-medium cursor-pointer ${
                            accStatus === s
                              ? 'bg-[#20254b] text-white border-[#7769d8]'
                              : 'bg-white text-[#171b3c] border-[#d5daf0] hover:bg-[#e5e9ff]'
                          }`}
                        >
                          {t(ACCEPTANCE_META[s].label)}
                        </button>
                      ))}
                    </div>
                    <textarea
                      value={accNote}
                      onChange={(e) => setAccNote(e.target.value)}
                      placeholder={t('github.acceptanceNote')}
                      aria-label={t('github.acceptanceNote')}
                      maxLength={2000}
                      rows={2}
                      className={`${inputClass} w-full resize-y`}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11.5px] text-[#66708f]">
                        {row.acceptanceUpdatedAt &&
                          t('github.acceptanceLastSet', { name: row.acceptedBy || '—', time: fmt(row.acceptanceUpdatedAt) })}
                      </span>
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={busy || (accStatus === row.acceptanceStatus && (accNote.trim() || '') === (row.acceptanceNote || ''))}
                        onClick={() => void run(() => updateGitHubAcceptance(briefId, requirementId, accStatus, accNote), t('github.acceptanceSaved'))}
                      >
                        {t('github.saveAcceptance')}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="text-[12.5px] text-[#9E6814]">{t('github.acceptanceNeedsIssue')}</p>
                )}
              </Section>

              {/* History */}
              <Section title={t('github.sectionHistory')} icon={<History className="h-4 w-4" />}>
                {detail.history.length === 0 ? (
                  <p className="text-[13px] text-[#66708f]">{t('github.noHistory')}</p>
                ) : (
                  <ol className="space-y-2">
                    {detail.history.map((h) => (
                      <li key={h.id} className="text-[12.5px] text-[#303653] border-l-2 border-[#d5daf0] pl-3">
                        <div className="flex flex-wrap items-baseline gap-x-2">
                          <span className="font-medium text-[#171b3c]">
                            {TRACE_EVENT_LABELS[h.eventType] ? t(TRACE_EVENT_LABELS[h.eventType]) : h.eventType}
                          </span>
                          {(h.fromValue || h.toValue) && (
                            <span className="font-mono text-[12px]">
                              {h.fromValue || '—'} → {h.toValue || '—'}
                            </span>
                          )}
                        </div>
                        <div className="text-[11.5px] text-[#66708f]">
                          {fmt(h.createdAt)}
                          {h.actor && <> · {t('github.historyBy', { actor: h.actor })}</>}
                        </div>
                        {h.note && <p className="text-[12px] text-[#303653] break-words">{h.note}</p>}
                      </li>
                    ))}
                  </ol>
                )}
              </Section>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
