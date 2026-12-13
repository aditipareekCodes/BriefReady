import { useMemo, useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { FolderKanban, Plus, Search, Trash2 } from 'lucide-react';
import type { AppShellOutletContext } from '../components/layout/AppShell';
import { HelpTip } from '../components/ui/HelpTip';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { ScoreBar } from '../components/ui/ScoreBar';
import { BriefStatusBadge } from '../components/ui/StatusBadge';
import { useBriefStore } from '../hooks/briefContext';
import type { BriefStatus } from '../types/brief';
import { useI18n } from '../i18n';

type StatusFilter = 'all' | BriefStatus;
type SortKey = 'updated' | 'readiness' | 'name';

export function MyBriefsPage() {
  const navigate = useNavigate();
  const { t, formatDate } = useI18n();
  const { searchQuery: globalSearch } = useOutletContext<AppShellOutletContext>();
  const { briefs, activeBriefId, setActiveBriefId, getScores, deleteBrief } = useBriefStore();

  const [localSearch, setLocalSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortBy, setSortBy] = useState<SortKey>('updated');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const combinedQuery = (localSearch || globalSearch).trim().toLowerCase();

  const summary = useMemo(() => {
    const ready = briefs.filter((b) => b.status === 'ready').length;
    const needsClarification = briefs.filter((b) => b.status === 'needs_clarification').length;
    const inReview = briefs.filter((b) => b.status === 'in_review').length;
    return { total: briefs.length, ready, needsClarification, inReview };
  }, [briefs]);

  const items = useMemo(() => {
    return briefs
      .map((brief) => ({ brief, scores: getScores(brief) }))
      .filter(({ brief }) => {
        if (statusFilter !== 'all' && brief.status !== statusFilter) return false;
        if (!combinedQuery) return true;
        return (
          brief.name.toLowerCase().includes(combinedQuery) ||
          brief.clientName.toLowerCase().includes(combinedQuery)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'readiness') return b.scores.readinessScore - a.scores.readinessScore;
        if (sortBy === 'name') return a.brief.name.localeCompare(b.brief.name);
        return new Date(b.brief.updatedAt).getTime() - new Date(a.brief.updatedAt).getTime();
      });
  }, [briefs, getScores, statusFilter, combinedQuery, sortBy]);

  return (
    <div className="space-y-6">
      {/* A. Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold text-[#171b3c] tracking-tight">{t('briefs.myProjectsTitle')}</h1>
          <p className="text-[13.5px] text-[#66708f] mt-0.5">
            {t('briefs.myProjectsSubtitle')}
          </p>
        </div>
        <Button
          variant="lime"
          leftIcon={<Plus className="h-4 w-4" />}
          onClick={() => navigate('/app/new')}
        >
          {t('briefs.newProject')}
        </Button>
      </div>

      {/* B. Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl br-glass-card px-4 py-3.5">
          <div className="text-[12px] text-[#66708f]">{t('briefs.totalProjects')}</div>
          <div className="text-[24px] font-semibold text-[#171b3c] tabular-nums mt-0.5">
            {summary.total}
          </div>
        </div>
        <div className="rounded-xl br-glass-card px-4 py-3.5">
          <div className="text-[12px] text-[#66708f]">{t('briefs.readyToBuild')}</div>
          <div className="text-[24px] font-semibold text-[#18A957] tabular-nums mt-0.5">
            {summary.ready}
          </div>
        </div>
        <div className="rounded-xl br-glass-card px-4 py-3.5">
          <div className="text-[12px] text-[#66708f] inline-flex items-center gap-1">
            {t('briefs.needsDiscussion')}
            <HelpTip
              term={t('briefs.needsDiscussion')}
              explanation={t('briefs.needsDiscussionHelp')}
            />
          </div>
          <div className="text-[24px] font-semibold text-[#D9534F] tabular-nums mt-0.5">
            {summary.needsClarification}
          </div>
        </div>
        <div className="rounded-xl br-glass-card px-4 py-3.5">
          <div className="text-[12px] text-[#66708f]">{t('briefs.inReview')}</div>
          <div className="text-[24px] font-semibold text-[#E6A23C] tabular-nums mt-0.5">
            {summary.inReview}
          </div>
        </div>
      </div>

      {/* C. Search and Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="h-4 w-4 text-[#66708f] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            placeholder={t('briefs.searchPlaceholder')}
            className="w-full h-9 pl-9 pr-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] placeholder:text-[#66708f] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label={t('briefs.filterByStatus')}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            className="h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] font-medium text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
          >
            <option value="all">{t('briefs.allStatuses')}</option>
            <option value="ready">{t('briefs.readyToBuild')}</option>
            <option value="needs_clarification">{t('briefs.needsDiscussion')}</option>
            <option value="in_review">{t('briefs.inReview')}</option>
            <option value="draft">{t('common.statusDraft')}</option>
          </select>

          <select
            aria-label={t('briefs.sortBriefs')}
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            className="h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] font-medium text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
          >
            <option value="updated">{t('briefs.sortRecent')}</option>
            <option value="readiness">{t('briefs.sortReadiness')}</option>
            <option value="name">{t('briefs.sortName')}</option>
          </select>
        </div>
      </div>

      {/* D. Clean Spacious Project Listing */}
      {items.length === 0 ? (
        <EmptyState
          icon={<FolderKanban className="h-5 w-5" />}
          title={t('briefs.emptyTitle')}
          description={t('briefs.emptyDescription')}
          action={
            <Button
              variant="lime"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={() => navigate('/app/new')}
            >
              {t('briefs.newProject')}
            </Button>
          }
        />
      ) : (
        <Card padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#e6e9f7] bg-[#eef1ff]/75 text-[11.5px] font-semibold uppercase tracking-wider text-[#66708f]">
                  <th className="py-3 px-5">{t('briefs.colProject')}</th>
                  <th className="py-3 px-4">{t('briefs.colLastUpdated')}</th>
                  <th className="py-3 px-4 w-40">{t('briefs.colReadiness')}</th>
                  <th className="py-3 px-4 text-right">{t('briefs.colConfirmed')}</th>
                  <th className="py-3 px-4 text-right">{t('briefs.colOpenQuestions')}</th>
                  <th className="py-3 px-4">{t('briefs.colStatus')}</th>
                  <th className="py-3 px-5 text-right">{t('briefs.colActions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6e9f7] text-[13.5px]">
                {items.map(({ brief, scores }) => {
                  const isActive = brief.id === activeBriefId;
                  const unresolvedQuestions = brief.questions.filter(
                    (q) => q.status !== 'answered'
                  ).length;

                  return (
                    <tr
                      key={brief.id}
                      className={`transition-colors ${
                        isActive ? 'bg-[#eef1ff]/75' : 'hover:bg-[#eef1ff]/75'
                      }`}
                    >
                      <td className="py-4 px-5">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveBriefId(brief.id);
                            navigate('/app/analysis');
                          }}
                          className="text-left group cursor-pointer"
                        >
                          <div className="font-semibold text-[#171b3c] group-hover:text-[#171b3c] group-hover:underline">
                            {brief.name}
                          </div>
                          <div className="text-[12.5px] text-[#66708f] mt-0.5">
                            {brief.clientName}
                          </div>
                        </button>
                      </td>
                      <td className="py-4 px-4 text-[13px] text-[#66708f] whitespace-nowrap">
                        {formatDate(brief.updatedAt)}
                      </td>
                      <td className="py-4 px-4">
                        <ScoreBar value={scores.readinessScore} showLabel />
                      </td>
                      <td className="py-4 px-4 text-right tabular-nums font-medium text-[#171b3c]">
                        {scores.confirmedCount}
                      </td>
                      <td className="py-4 px-4 text-right tabular-nums font-medium text-[#171b3c]">
                        {unresolvedQuestions}
                      </td>
                      <td className="py-4 px-4">
                        <BriefStatusBadge status={brief.status} />
                      </td>
                      <td className="py-4 px-5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <Button
                            variant={isActive ? 'primary' : 'secondary'}
                            size="sm"
                            onClick={() => {
                              setActiveBriefId(brief.id);
                              navigate('/app/analysis');
                            }}
                          >
                            {t('common.open')}
                          </Button>
                          {confirmDeleteId === brief.id ? (
                            <Button
                              variant="danger"
                              size="sm"
                              onClick={() => {
                                void deleteBrief(brief.id);
                                setConfirmDeleteId(null);
                              }}
                            >
                              {t('common.confirm')}
                            </Button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(brief.id)}
                              className="p-1.5 rounded-lg text-[#66708f] hover:text-[#D9534F] hover:bg-[#FBEEED] transition-colors cursor-pointer"
                              aria-label={t('briefs.deleteProject', { name: brief.name })}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
