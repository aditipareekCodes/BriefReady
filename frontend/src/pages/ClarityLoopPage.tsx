import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertOctagon,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  HelpCircle,
  History,
  Loader2,
  MessageSquarePlus,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { GenerateQuestionnaireModal } from '../components/portal/GenerateQuestionnaireModal';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { useBriefStore } from '../hooks/briefContext';
import { useI18n, type TranslationKey } from '../i18n';
import {
  evaluateClarityLoopApi,
  getClarityLoopApi,
  reviewClarityRequirementApi,
} from '../services/api';
import type {
  ClarityLoopDashboard,
  ClarityStatus,
  ProjectBrief,
  RequirementClarification,
} from '../types/brief';

const STATUS_META: Record<
  ClarityStatus,
  {
    labelKey: TranslationKey;
    tone: 'success' | 'dark' | 'warning' | 'error' | 'neutral' | 'lime';
    hintKey: TranslationKey;
  }
> = {
  confirmed: {
    labelKey: 'common.statusConfirmed',
    tone: 'success',
    hintKey: 'clarity.hint_confirmed',
  },
  clarified: {
    labelKey: 'clarity.status_clarified',
    tone: 'lime',
    hintKey: 'clarity.hint_clarified',
  },
  partially_clarified: {
    labelKey: 'clarity.status_partially_clarified',
    tone: 'warning',
    hintKey: 'clarity.hint_partially_clarified',
  },
  still_unclear: {
    labelKey: 'clarity.status_still_unclear',
    tone: 'neutral',
    hintKey: 'clarity.hint_still_unclear',
  },
  conflicting: {
    labelKey: 'clarity.status_conflicting',
    tone: 'error',
    hintKey: 'clarity.hint_conflicting',
  },
  awaiting_response: {
    labelKey: 'clarity.status_awaiting_response',
    tone: 'dark',
    hintKey: 'clarity.hint_awaiting_response',
  },
};

type FilterValue = 'all' | ClarityStatus | 'manual_review';

export function ClarityLoopPage() {
  const { activeBrief } = useBriefStore();
  if (!activeBrief) return null;
  return <ClarityLoopInner key={activeBrief.id} activeBrief={activeBrief} />;
}

function ClarityLoopInner({ activeBrief }: { activeBrief: ProjectBrief }) {
  const navigate = useNavigate();
  const { refreshBriefs, showToast, settings } = useBriefStore();
  const { t, tx, formatDate } = useI18n();

  const [dashboard, setDashboard] = useState<ClarityLoopDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [evaluating, setEvaluating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [filter, setFilter] = useState<FilterValue>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Freelancer review controls
  const [reviewNote, setReviewNote] = useState('');
  const [followUpPrompt, setFollowUpPrompt] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await getClarityLoopApi(activeBrief.id);
      setDashboard(data);
      setSelectedId((prev) =>
        prev && data.requirements.some((r) => r.id === prev)
          ? prev
          : data.requirements[0]?.id ?? null
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('clarity.errorLoad'));
    } finally {
      setLoading(false);
    }
  }, [activeBrief.id, t]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const filteredItems = useMemo(() => {
    const items = dashboard?.requirements ?? [];
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (filter === 'manual_review' && !item.manualReviewFlagged) return false;
      if (filter !== 'all' && filter !== 'manual_review' && item.currentStatus !== filter) {
        return false;
      }
      if (!q) return true;
      return (
        item.requirementTitle.toLowerCase().includes(q) ||
        item.originalRequirementText.toLowerCase().includes(q) ||
        (item.clientAnswer || '').toLowerCase().includes(q)
      );
    });
  }, [dashboard, filter, search]);

  const selected: RequirementClarification | null =
    (dashboard?.requirements ?? []).find((r) => r.id === selectedId) ??
    filteredItems[0] ??
    null;

  useEffect(() => {
    if (selected) {
      setFollowUpPrompt(selected.followUpQuestion ?? '');
      setReviewNote('');
    }
  }, [selected?.id, selected?.followUpQuestion]);

  const handleReevaluate = async () => {
    setEvaluating(true);
    setErrorMsg(null);
    try {
      const data = await evaluateClarityLoopApi(activeBrief.id, settings.preferredAnalysisMode);
      setDashboard(data);
      await refreshBriefs();
      showToast(t('clarity.toastUpdated'), 'success');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('clarity.errorUpdate'));
    } finally {
      setEvaluating(false);
    }
  };

  const handleReviewAction = async (
    action: 'approve' | 'request_clarification' | 'mark_resolved'
  ) => {
    if (!selected) return;
    if (action === 'mark_resolved' && reviewNote.trim().length < 3) {
      showToast(t('clarity.resolutionReasonRequired'), 'warning');
      return;
    }
    setActionBusy(true);
    try {
      const updated = await reviewClarityRequirementApi(activeBrief.id, selected.id, {
        action,
        reason: reviewNote.trim() || undefined,
        followUpQuestion:
          action === 'request_clarification' && followUpPrompt.trim()
            ? followUpPrompt.trim()
            : undefined,
        followUpChoices: selected.followUpChoices,
      });
      await loadDashboard();
      await refreshBriefs();
      setSelectedId(updated.id);
      setReviewNote('');
      showToast(
        action === 'approve'
          ? t('clarity.toastApproved')
          : action === 'mark_resolved'
          ? t('clarity.toastResolved')
          : t('clarity.toastFollowUpQueued'),
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('clarity.errorReview'), 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const sum = dashboard?.summary;

  const statusLabel = (status: string) => {
    const meta = STATUS_META[status as ClarityStatus] as (typeof STATUS_META)[ClarityStatus] | undefined;
    return meta ? t(meta.labelKey) : status.replace('_', ' ');
  };
  const reviewLabel = (status: string) => tx(`clarity.review_${status}`, status.replace('_', ' '));
  const [flaggedBefore, flaggedAfter = ''] = t('clarity.flaggedBody').split('{status}');

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider text-[#171b3c]">
            <Sparkles className="h-3.5 w-3.5 text-[#171b3c]" />
            <span>{t('clarity.eyebrow')}</span>
          </div>
          <h1 className="text-[25px] font-semibold text-[#171b3c] mt-1">
            {activeBrief.name}
          </h1>
          <p className="text-[13.5px] text-[#66708f] mt-0.5 max-w-2xl">
            {t('clarity.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<RefreshCw className={`h-3.5 w-3.5 ${evaluating ? 'animate-spin' : ''}`} />}
            disabled={evaluating || loading}
            onClick={() => void handleReevaluate()}
          >
            {evaluating ? t('clarity.evaluating') : t('clarity.reevaluate')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Calendar className="h-3.5 w-3.5" />}
            onClick={() =>
              navigate(
                selectedId
                  ? `/app/meetings?questionId=${encodeURIComponent(selectedId)}`
                  : '/app/meetings',
              )
            }
          >
            {t('clarity.scheduleMeeting')}
          </Button>
          <Button
            variant="lime"
            size="sm"
            leftIcon={<Send className="h-3.5 w-3.5" />}
            onClick={() => setShowInviteModal(true)}
          >
            {t('clarity.sendFollowUpInvite')}
          </Button>
        </div>
      </div>

      {/* KPI Dashboard Strip */}
      {sum && (
        <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <Card padding="md">
            <div className="text-[11.5px] text-[#66708f]">{t('clarity.kpiTotal')}</div>
            <div className="text-[22px] font-semibold text-[#171b3c] mt-1 tabular-nums">
              {sum.totalRequirements}
            </div>
          </Card>
          <Card padding="md">
            <div className="text-[11.5px] text-[#66708f]">{t('clarity.kpiResolved')}</div>
            <div className="text-[22px] font-semibold text-[#18A957] mt-1 tabular-nums">
              {sum.resolvedRequirements}
            </div>
            <div className="text-[11px] text-[#66708f]">
              {t('clarity.kpiResolvedBreakdown', {
                confirmed: sum.confirmedCount,
                clarified: sum.clarifiedCount,
              })}
            </div>
          </Card>
          <Card padding="md">
            <div className="text-[11.5px] text-[#66708f]">{t('clarity.status_partially_clarified')}</div>
            <div className="text-[22px] font-semibold text-[#B45309] mt-1 tabular-nums">
              {sum.partiallyClarifiedCount}
            </div>
          </Card>
          <Card padding="md">
            <div className="text-[11.5px] text-[#66708f]">{t('clarity.status_still_unclear')}</div>
            <div className="text-[22px] font-semibold text-[#171b3c] mt-1 tabular-nums">
              {sum.stillUnclearCount}
            </div>
          </Card>
          <Card padding="md">
            <div className="text-[11.5px] text-[#66708f]">{t('clarity.status_conflicting')}</div>
            <div className="text-[22px] font-semibold text-[#A83834] mt-1 tabular-nums">
              {sum.conflictingCount}
            </div>
          </Card>
          <Card padding="md">
            <div className="text-[11.5px] text-[#66708f]">{t('clarity.status_awaiting_response')}</div>
            <div className="text-[22px] font-semibold text-[#171b3c] mt-1 tabular-nums">
              {sum.awaitingResponseCount}
            </div>
          </Card>
        </section>
      )}

      {errorMsg && (
        <div className="rounded-lg bg-[#FBEEED] border border-[#F2C6C4] px-4 py-3 text-[13px] text-[#A83834] flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'all', label: t('common.all') },
              { id: 'conflicting', label: statusLabel('conflicting') },
              { id: 'still_unclear', label: statusLabel('still_unclear') },
              { id: 'partially_clarified', label: statusLabel('partially_clarified') },
              { id: 'awaiting_response', label: statusLabel('awaiting_response') },
              { id: 'clarified', label: statusLabel('clarified') },
              { id: 'confirmed', label: statusLabel('confirmed') },
              ...(sum && sum.manualReviewCount > 0
                ? [
                    {
                      id: 'manual_review' as const,
                      label: t('clarity.filterManualReview', { count: sum.manualReviewCount }),
                    },
                  ]
                : []),
            ] as Array<{ id: FilterValue; label: string }>
          ).map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setFilter(pill.id)}
              className={`br-glass-btn px-3 py-1.5 rounded-lg text-[12px] font-medium cursor-pointer ${
                filter === pill.id
                  ? 'bg-[#20254b] text-white'
                  : 'bg-white border border-[#e6e9f7] text-[#303653] hover:bg-white hover:text-[#171b3c]'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('clarity.searchPlaceholder')}
          className="w-full md:w-72 h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
        />
      </div>

      {loading ? (
        <Card padding="lg" className="py-12 flex items-center justify-center gap-2 text-[#66708f]">
          <Loader2 className="h-5 w-5 animate-spin text-[#171b3c]" />
          <span>{t('clarity.loading')}</span>
        </Card>
      ) : filteredItems.length === 0 ? (
        <EmptyState
          icon={<HelpCircle className="h-5 w-5" />}
          title={t('clarity.emptyTitle')}
          description={t('clarity.emptyDescription')}
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setFilter('all');
                setSearch('');
              }}
            >
              {t('clarity.showAll')}
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Pane: Requirement List */}
          <div className="lg:col-span-5 space-y-2">
            <p className="text-[12px] font-normal text-[#66708f] text-left">
              Click on any requirement below to view further details.
            </p>
            <Card padding="none" className="divide-y divide-[#e6e9f7] overflow-hidden">
            {filteredItems.map((item) => {
              const meta = STATUS_META[item.currentStatus];
              const isSelected = selected?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className={`w-full text-left p-4 transition-colors cursor-pointer ${
                    isSelected ? 'bg-[#eef1ff]/75 border-l-4 border-l-[#20254b]' : 'hover:bg-[#eef1ff]/75'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-[14px] font-semibold text-[#171b3c] leading-snug">
                      {item.requirementTitle}
                    </div>
                    <Badge tone={meta.tone} dot>
                      {t(meta.labelKey)}
                    </Badge>
                  </div>

                  <p className="text-[12.5px] text-[#66708f] mt-1 line-clamp-2">
                    {item.resolutionExplanation}
                  </p>

                  <div className="flex flex-wrap items-center gap-2 mt-2 text-[11px] text-[#66708f]">
                    {item.manualReviewFlagged && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#FBEEED] text-[#A83834] font-semibold">
                        <AlertTriangle className="h-3 w-3" />
                        {t('clarity.manualReviewFlagged')}
                      </span>
                    )}
                    {item.freelancerReviewStatus !== 'pending' && (
                      <span className="px-1.5 py-0.5 rounded bg-[#eef1ff]/75 text-[#171b3c] font-medium">
                        {reviewLabel(item.freelancerReviewStatus)}
                      </span>
                    )}
                    <span>{t('clarity.revisionCount', { count: item.revisions.length })}</span>
                  </div>
                </button>
              );
            })}
            </Card>
          </div>

          {/* Right Pane: Requirement Detail View */}
          {selected && (
            <Card padding="lg" className="lg:col-span-7 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#e6e9f7]">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={STATUS_META[selected.currentStatus].tone} dot>
                      {t(STATUS_META[selected.currentStatus].labelKey)}
                    </Badge>
                    <Badge tone="neutral">
                      {t('clarity.reviewStatus', { status: reviewLabel(selected.freelancerReviewStatus) })}
                    </Badge>
                  </div>
                  <h2 className="text-[19px] font-semibold text-[#171b3c] mt-2">
                    {selected.requirementTitle}
                  </h2>
                  <p className="text-[12.5px] text-[#66708f] mt-0.5">
                    {t(STATUS_META[selected.currentStatus].hintKey)}
                  </p>
                </div>
                <span className="text-[11.5px] text-[#66708f]">
                  {t('common.updatedAt', { date: formatDate(selected.updatedAt) })}
                </span>
              </div>

              {selected.manualReviewFlagged && (
                <div className="rounded-lg bg-[#FBEEED] border border-[#F2C6C4] p-3.5 text-[13px] text-[#A83834] flex items-start gap-2.5">
                  <AlertOctagon className="h-4 w-4 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">{t('clarity.flaggedTitle')}</div>
                    <div className="mt-0.5">
                      {flaggedBefore}
                      <strong>
                        {selected.previousStatus
                          ? statusLabel(selected.previousStatus)
                          : t('clarity.previousFallback')}
                      </strong>
                      {flaggedAfter}
                    </div>
                  </div>
                </div>
              )}

              {/* Original Statement & Source (Immutable) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="rounded-lg bg-[#eef1ff]/75 border border-[#e6e9f7] p-3.5 space-y-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#66708f]">
                    {t('clarity.originalRequirement')}
                  </div>
                  <p className="text-[13px] text-[#171b3c] leading-relaxed">
                    {selected.originalRequirementText}
                  </p>
                  <div className="text-[11.5px] text-[#66708f] pt-1 border-t border-[#e6e9f7]">
                    {t('clarity.source', { source: selected.originalSource })}
                  </div>
                </div>

                <div className="rounded-lg bg-[#eef1ff]/75 border border-[#e6e9f7] p-3.5 space-y-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#66708f]">
                    {t('clarity.clientQuestionResponse')}
                  </div>
                  <div className="text-[12.5px] font-medium text-[#171b3c]">
                    {selected.clientQuestion || t('clarity.noLinkedQuestion')}
                  </div>
                  <div className="text-[13px] text-[#303653] pt-1 border-t border-[#e6e9f7]">
                    {selected.clientAnswer ? (
                      <span>&ldquo;{selected.clientAnswer}&rdquo;</span>
                    ) : (
                      <span className="text-[#727b99] italic">{t('clarity.noClientAnswer')}</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Why Status Assigned + Remaining Info */}
              <div className="rounded-lg border border-[#d5daf0] bg-white p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-[13px] font-semibold text-[#171b3c]">
                  <ShieldAlert className="h-4 w-4 text-[#171b3c]" />
                  <span>{t('clarity.whyStatus')}</span>
                </div>
                <p className="text-[13px] text-[#303653] leading-relaxed">
                  {selected.resolutionExplanation}
                </p>
                {selected.remainingInformationNeeded && (
                  <div className="rounded-lg bg-[#FFFBEB] border border-[#FDE68A] px-3 py-2 text-[12.5px] text-[#92400E]">
                    <strong>{t('clarity.remainingInfo')}</strong>{' '}
                    {selected.remainingInformationNeeded}
                  </div>
                )}
              </div>

              {/* Evidence Sources */}
              <div className="space-y-2">
                <div className="text-[12px] font-semibold uppercase tracking-wider text-[#66708f]">
                  {t('clarity.evidenceSources', { count: selected.supportingEvidence.length })}
                </div>
                {selected.supportingEvidence.length === 0 ? (
                  <p className="text-[12.5px] text-[#66708f]">
                    {t('clarity.noEvidence')}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selected.supportingEvidence.map((ev, idx) => (
                      <div
                        key={`${ev.sourceType}-${idx}`}
                        className="rounded-lg bg-[#eef1ff]/75 border border-[#e6e9f7] px-3.5 py-2.5 flex items-start justify-between gap-3 text-[12.5px]"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5">
                            <Badge
                              tone={
                                ev.sourceType === 'original_request'
                                  ? 'neutral'
                                  : ev.sourceType === 'client_response'
                                  ? 'lime'
                                  : 'success'
                              }
                            >
                              {ev.sourceType === 'original_request'
                                ? t('clarity.source_original_request')
                                : ev.sourceType === 'client_response'
                                ? t('clarity.source_client_response')
                                : t('clarity.source_freelancer_resolution')}
                            </Badge>
                            <Badge tone={ev.verified ? 'success' : 'warning'}>
                              {ev.verified ? t('clarity.verified') : t('clarity.unverified')}
                            </Badge>
                          </div>
                          <div className="text-[#171b3c]">&ldquo;{ev.quote}&rdquo;</div>
                          {ev.note && <div className="text-[11.5px] text-[#66708f]">{ev.note}</div>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Next Recommended Question */}
              {selected.followUpQuestion && (
                <div className="rounded-xl br-glass-dark text-white p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#c8c4f5]">
                      {t('clarity.nextFollowUp')}
                    </span>
                    <span className="text-[11px] text-[#b4bce0]">
                      {t('clarity.askedHistory', { count: selected.askedQuestionsHistory.length })}
                    </span>
                  </div>
                  <p className="text-[13.5px] font-medium">{selected.followUpQuestion}</p>
                  {selected.followUpWhy && (
                    <p className="text-[12px] text-[#b4bce0]">{selected.followUpWhy}</p>
                  )}
                  {selected.followUpChoices.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {selected.followUpChoices.map((ch) => (
                        <span
                          key={ch}
                          className="px-2 py-0.5 rounded-lg bg-white/10 border border-white/15 text-[11.5px] text-[#d5daf0]"
                        >
                          {ch}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Freelancer Review Actions */}
              <div className="rounded-lg border border-[#d5daf0] bg-[#eef1ff]/75 p-4 space-y-3">
                <div className="text-[13px] font-semibold text-[#171b3c]">
                  {t('clarity.reviewSectionTitle')}
                </div>

                <div className="grid grid-cols-1 gap-2.5">
                  <div>
                    <label className="block text-[11.5px] font-medium text-[#66708f] mb-1">
                      {t('clarity.reviewNoteLabel')}
                    </label>
                    <textarea
                      rows={2}
                      value={reviewNote}
                      onChange={(e) => setReviewNote(e.target.value)}
                      placeholder={t('clarity.reviewNotePlaceholder')}
                      className="w-full p-2.5 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11.5px] font-medium text-[#66708f] mb-1">
                      {t('clarity.followUpLabel')}
                    </label>
                    <input
                      type="text"
                      value={followUpPrompt}
                      onChange={(e) => setFollowUpPrompt(e.target.value)}
                      placeholder={t('clarity.followUpPlaceholder')}
                      className="w-full h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button
                    variant="lime"
                    size="sm"
                    disabled={actionBusy}
                    leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                    onClick={() => void handleReviewAction('approve')}
                  >
                    {t('clarity.approveRequirement')}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={actionBusy}
                    leftIcon={<MessageSquarePlus className="h-3.5 w-3.5" />}
                    onClick={() => void handleReviewAction('request_clarification')}
                  >
                    {t('clarity.requestClarification')}
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={actionBusy}
                    leftIcon={<Clock className="h-3.5 w-3.5 text-[#c8c4f5]" />}
                    onClick={() => void handleReviewAction('mark_resolved')}
                  >
                    {t('clarity.markResolved')}
                  </Button>
                </div>
              </div>

              {/* Clarification Audit History */}
              <div className="space-y-2.5 pt-2 border-t border-[#e6e9f7]">
                <div className="flex items-center gap-2 text-[12.5px] font-semibold text-[#171b3c]">
                  <History className="h-4 w-4 text-[#171b3c]" />
                  <span>{t('clarity.auditHistory', { count: selected.revisions.length })}</span>
                </div>

                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {selected.revisions.map((rev) => (
                    <div
                      key={rev.id}
                      className="rounded-lg bg-[#eef1ff]/75 border border-[#e6e9f7] p-3 text-[12px] space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 font-semibold text-[#171b3c]">
                          <span>{tx(`clarity.actor_${rev.actor}`, rev.actor.replace('_', ' '))}</span>
                          <span className="text-[#66708f]">·</span>
                          <span>{tx(`clarity.action_${rev.action}`, rev.action.replace('_', ' '))}</span>
                        </div>
                        <span className="text-[#66708f]">{formatDate(rev.createdAt)}</span>
                      </div>
                      <div className="text-[11.5px] text-[#303653]">
                        {t('clarity.statusLabel')}{' '}
                        {rev.fromStatus ? `${statusLabel(rev.fromStatus)} → ` : ''}
                        <strong>{statusLabel(rev.toStatus)}</strong>
                      </div>
                      <p className="text-[#303653]">{rev.explanation}</p>
                    </div>
                  ))}
                </div>
              </div>
            </Card>
          )}
        </div>
      )}

      <GenerateQuestionnaireModal
        brief={activeBrief}
        isOpen={showInviteModal}
        onClose={() => setShowInviteModal(false)}
        onCreated={() => void loadDashboard()}
        onRevoked={() => void loadDashboard()}
      />
    </div>
  );
}
