import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCheck,
  CheckCircle2,
  FileCheck2,
  GitCompareArrows,
  History,
  Layers,
  Loader2,
  RefreshCw,
  Send,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { BlueprintPrototypeViewer } from '../components/blueprint/BlueprintPrototypeViewer';
import {
  ExpectationStatusBadge,
  OriginBadge,
} from '../components/blueprint/blueprintBadges';
import { GenerateQuestionnaireModal } from '../components/portal/GenerateQuestionnaireModal';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { useBriefStore } from '../hooks/briefContext';
import { useI18n } from '../i18n';
import {
  generateBlueprintApi,
  getBlueprintApi,
  resolveBlueprintFeedbackApi,
  syncBlueprintToFinalBriefApi,
  updateBlueprintScreenApi,
} from '../services/api';
import type { ProductBlueprint, ProjectBrief } from '../types/brief';
import { formatShortDate } from '../utils/scoring';

type MatchTab = 'blueprint' | 'match' | 'history';

export function ExpectationMatchPage() {
  const { activeBrief } = useBriefStore();
  if (!activeBrief) return null;
  return <ExpectationMatchInner key={activeBrief.id} activeBrief={activeBrief} />;
}

function ExpectationMatchInner({ activeBrief }: { activeBrief: ProjectBrief }) {
  const navigate = useNavigate();
  const { refreshBriefs, showToast, settings } = useBriefStore();
  const { t, tx } = useI18n();

  const [tab, setTab] = useState<MatchTab>('blueprint');
  const [blueprint, setBlueprint] = useState<ProductBlueprint | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [busyFbId, setBusyFbId] = useState<string | null>(null);
  const [notesByFb, setNotesByFb] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showInviteModal, setShowInviteModal] = useState(false);

  const loadBlueprint = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await getBlueprintApi(activeBrief.id);
      setBlueprint(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('expectation.loadError'));
    } finally {
      setLoading(false);
    }
  }, [activeBrief.id, t]);

  useEffect(() => {
    void loadBlueprint();
  }, [loadBlueprint]);

  const handleGenerate = async (strategy: 'incremental' | 'fresh_unlocked') => {
    setGenerating(true);
    setErrorMsg(null);
    try {
      const data = await generateBlueprintApi(activeBrief.id, {
        mode: settings.preferredAnalysisMode,
        strategy,
      });
      setBlueprint(data);
      showToast(
        strategy === 'incremental' && blueprint
          ? t('expectation.updatedToast', { version: data.version })
          : t('expectation.generatedToast', {
              version: data.version,
              mode: tx(`expectation.mode_${data.generationMode}`, data.generationMode),
            }),
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('expectation.generateError');
      setErrorMsg(msg);
      showToast(msg, 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleResolveFeedback = async (
    fbId: string,
    resolution:
      | 'accept_client_change'
      | 'keep_original'
      | 'counter_propose'
      | 'mark_mutually_confirmed'
  ) => {
    setBusyFbId(fbId);
    setErrorMsg(null);
    try {
      const updated = await resolveBlueprintFeedbackApi(activeBrief.id, fbId, {
        resolution,
        note: notesByFb[fbId]?.trim() || undefined,
      });
      setBlueprint(updated);
      await refreshBriefs();
      showToast(t('expectation.alignmentUpdated'), 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('expectation.resolveError');
      setErrorMsg(msg);
      showToast(msg, 'error');
    } finally {
      setBusyFbId(null);
    }
  };

  const handleSyncFinalBrief = async () => {
    setSyncing(true);
    setErrorMsg(null);
    try {
      const updated = await syncBlueprintToFinalBriefApi(activeBrief.id);
      setBlueprint(updated);
      await refreshBriefs();
      showToast(t('expectation.syncedToast'), 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('expectation.syncError');
      setErrorMsg(msg);
      showToast(msg, 'error');
    } finally {
      setSyncing(false);
    }
  };

  const submittedFeedback = (blueprint?.feedbackItems ?? []).filter((f) => !f.isDraft);
  const sum = blueprint?.matchSummary;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider text-[#0C0A08]">
            <Layers className="h-3.5 w-3.5 text-[#0C0A08]" />
            <span>{t('expectation.eyebrow')}</span>
          </div>
          <h1 className="text-[25px] font-semibold text-[#0C0A08] mt-1">
            {activeBrief.name}
          </h1>
          <p className="text-[13.5px] text-[#6D6C6B] mt-0.5 max-w-2xl">
            {t('expectation.subtitle', { client: activeBrief.clientName })}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={generating}
            leftIcon={<RefreshCw className={`h-3.5 w-3.5 ${generating ? 'animate-spin' : ''}`} />}
            onClick={() => void handleGenerate('incremental')}
          >
            {blueprint
              ? generating
                ? t('expectation.updating')
                : t('expectation.safelyUpdate')
              : generating
              ? t('common.generating')
              : t('expectation.generateBlueprint')}
          </Button>
          {blueprint && (
            <>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Send className="h-3.5 w-3.5" />}
                onClick={() => setShowInviteModal(true)}
              >
                {t('expectation.shareWithClient')}
              </Button>
              <Button
                variant="lime"
                size="sm"
                disabled={syncing}
                leftIcon={<FileCheck2 className="h-3.5 w-3.5" />}
                onClick={() => void handleSyncFinalBrief()}
              >
                {syncing ? t('expectation.syncing') : t('expectation.syncFinalBrief')}
              </Button>
            </>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg bg-[#FBEEED] border border-[#F2C6C4] px-4 py-3 text-[13px] text-[#A83834] flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {blueprint?.lastError && (
        <div className="rounded-lg bg-[#FFFBEB] border border-[#FDE68A] px-4 py-3 text-[12.5px] text-[#92400E] flex items-center gap-2">
          <Sparkles className="h-4 w-4 shrink-0" />
          <span>{blueprint.lastError}</span>
        </div>
      )}

      {loading ? (
        <Card padding="lg" className="py-14 flex items-center justify-center gap-2.5 text-[#6D6C6B]">
          <Loader2 className="h-5 w-5 animate-spin text-[#0C0A08]" />
          <span>{t('expectation.loading')}</span>
        </Card>
      ) : !blueprint ? (
        <EmptyState
          icon={<Layers className="h-6 w-6" />}
          title={t('expectation.emptyTitle')}
          description={t('expectation.emptyDescription')}
          action={
            <Button
              variant="lime"
              leftIcon={<Sparkles className="h-4 w-4" />}
              disabled={generating}
              onClick={() => void handleGenerate('incremental')}
            >
              {generating ? t('expectation.generatingBlueprint') : t('expectation.generateVisual')}
            </Button>
          }
        />
      ) : (
        <div className="space-y-5">
          {/* Summary Metrics Strip */}
          {sum && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <Card padding="md">
                <div className="text-[11.5px] text-[#6D6C6B]">{t('expectation.metricScreens')}</div>
                <div className="text-[21px] font-semibold text-[#0C0A08] mt-1 tabular-nums">
                  {sum.totalScreens}
                </div>
                <div className="text-[11px] text-[#6D6C6B]">{t('expectation.elementsCount', { count: sum.totalElements })}</div>
              </Card>
              <Card padding="md">
                <div className="text-[11.5px] text-[#6D6C6B]">{t('expectation.metricAgreed')}</div>
                <div className="text-[21px] font-semibold text-[#18A957] mt-1 tabular-nums">
                  {sum.mutuallyConfirmedCount}
                </div>
              </Card>
              <Card padding="md">
                <div className="text-[11.5px] text-[#6D6C6B]">{t('expectation.metricSuggested')}</div>
                <div className="text-[21px] font-semibold text-[#B45309] mt-1 tabular-nums">
                  {sum.aiSuggestedCount}
                </div>
              </Card>
              <Card padding="md">
                <div className="text-[11.5px] text-[#6D6C6B]">{t('expectation.metricChanged')}</div>
                <div className="text-[21px] font-semibold text-[#0C0A08] mt-1 tabular-nums">
                  {sum.modifiedCount}
                </div>
              </Card>
              <Card padding="md">
                <div className="text-[11.5px] text-[#6D6C6B]">{t('expectation.metricAdditions')}</div>
                <div className="text-[21px] font-semibold text-[#0C0A08] mt-1 tabular-nums">
                  {sum.requestedAdditionsCount}
                </div>
              </Card>
              <Card padding="md">
                <div className="text-[11.5px] text-[#6D6C6B]">{t('expectation.metricDifferences')}</div>
                <div className="text-[21px] font-semibold text-[#A83834] mt-1 tabular-nums">
                  {sum.unresolvedDifferencesCount}
                </div>
              </Card>
            </div>
          )}

          {/* 3 Workspace Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E2DF] pb-3">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setTab('blueprint')}
                className={`br-glass-btn px-3.5 py-1.5 rounded-lg text-[13px] font-medium cursor-pointer ${
                  tab === 'blueprint'
                    ? 'bg-[#1A1919] text-white'
                    : 'bg-white border border-[#E5E2DF] text-[#4B4947] hover:bg-white hover:text-[#0C0A08]'
                }`}
              >
                {t('expectation.tabBlueprint')}
              </button>
              <button
                type="button"
                onClick={() => setTab('match')}
                className={`br-glass-btn px-3.5 py-1.5 rounded-lg text-[13px] font-medium cursor-pointer inline-flex items-center gap-1.5 ${
                  tab === 'match'
                    ? 'bg-[#1A1919] text-white'
                    : 'bg-white border border-[#E5E2DF] text-[#4B4947] hover:bg-white hover:text-[#0C0A08]'
                }`}
              >
                <GitCompareArrows className="h-3.5 w-3.5" />
                {t('expectation.tabMatch', { count: submittedFeedback.length })}
              </button>
              <button
                type="button"
                onClick={() => setTab('history')}
                className={`br-glass-btn px-3.5 py-1.5 rounded-lg text-[13px] font-medium cursor-pointer inline-flex items-center gap-1.5 ${
                  tab === 'history'
                    ? 'bg-[#1A1919] text-white'
                    : 'bg-white border border-[#E5E2DF] text-[#4B4947] hover:bg-white hover:text-[#0C0A08]'
                }`}
              >
                <History className="h-3.5 w-3.5" />
                {t('expectation.tabHistory', { count: blueprint.revisions.length })}
              </button>
            </div>

            <button
              type="button"
              onClick={() => navigate('/app/final-brief')}
              className="text-[12.5px] font-semibold text-[#0C0A08] hover:text-[#0C0A08] hover:underline cursor-pointer"
            >
              {t('expectation.viewFinalBrief')}
            </button>
          </div>

          {/* TAB 1: Interactive Visual Blueprint Preview */}
          {tab === 'blueprint' && (
            <BlueprintPrototypeViewer
              projectName={activeBrief.name}
              blueprint={blueprint}
              viewerRole="freelancer"
              submittedFeedback={submittedFeedback}
              onFreelancerEditScreen={async (screenId, patch) => {
                const updated = await updateBlueprintScreenApi(activeBrief.id, screenId, patch);
                setBlueprint(updated);
                showToast(t('expectation.screenUpdated'), 'success');
              }}
            />
          )}

          {/* TAB 2: Expectation Match Comparison & Mutual Confirmation */}
          {tab === 'match' && (
            <div className="space-y-4">
              {submittedFeedback.length === 0 ? (
                <EmptyState
                  icon={<GitCompareArrows className="h-5 w-5" />}
                  title={t('expectation.awaitingTitle')}
                  description={t('expectation.awaitingDescription')}
                  action={
                    <Button
                      variant="lime"
                      leftIcon={<Send className="h-4 w-4" />}
                      onClick={() => setShowInviteModal(true)}
                    >
                      {t('expectation.shareInvitation')}
                    </Button>
                  }
                />
              ) : (
                <div className="space-y-4">
                  {submittedFeedback.map((fb) => {
                    const isBusy = busyFbId === fb.id;
                    return (
                      <Card key={fb.id} padding="lg" className="space-y-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge
                                tone={
                                  fb.clientAction === 'confirm'
                                    ? 'success'
                                    : fb.clientAction === 'modify'
                                    ? 'lime'
                                    : fb.clientAction === 'reject' ||
                                      fb.clientAction === 'remove_element'
                                    ? 'error'
                                    : 'dark'
                                }
                              >
                                {t('expectation.clientActionLabel', {
                                  action: tx(
                                    `expectation.action_${fb.clientAction}`,
                                    fb.clientAction.replace('_', ' ')
                                  ),
                                })}
                              </Badge>
                              <Badge tone={fb.mutuallyConfirmed ? 'success' : 'warning'} dot>
                                {fb.mutuallyConfirmed
                                  ? t('expectation.metricAgreed')
                                  : t('expectation.statusLabel', {
                                      status: tx(
                                        `expectation.resolution_${fb.freelancerResolution}`,
                                        fb.freelancerResolution.replace('_', ' ')
                                      ),
                                    })}
                              </Badge>
                            </div>
                            <h3 className="text-[16px] font-semibold text-[#0C0A08] mt-2">
                              {fb.targetTitle}
                            </h3>
                          </div>
                          <span className="text-[11.5px] text-[#6D6C6B]">
                            {formatShortDate(fb.createdAt)}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                          <div className="rounded-lg bg-[#F4F2F0] border border-[#E5E2DF] p-3.5 space-y-1">
                            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6D6C6B]">
                              {t('expectation.freelancerInterpretation')}
                            </div>
                            <p className="text-[13px] text-[#0C0A08]">
                              {fb.freelancerInterpretation}
                            </p>
                          </div>

                          <div className="rounded-lg bg-[#F4F2F0] border border-[#E5E2DF] p-3.5 space-y-1">
                            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6D6C6B]">
                              {t('expectation.clientExpectation')}
                            </div>
                            <p className="text-[13px] text-[#0C0A08]">
                              {fb.proposedChange ||
                                fb.clientExplanation ||
                                t('expectation.clientMarked', {
                                  action: tx(
                                    `expectation.action_${fb.clientAction}`,
                                    fb.clientAction.replace('_', ' ')
                                  ),
                                })}
                            </p>
                            {fb.proposedChange && fb.clientExplanation && (
                              <p className="text-[12px] text-[#6D6C6B] pt-1 border-t border-[#E5E2DF]">
                                {t('expectation.note', { note: fb.clientExplanation })}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="rounded-lg bg-[#F4F2F0] border border-[#D2CECB] p-3.5 space-y-3">
                          <input
                            type="text"
                            value={notesByFb[fb.id] ?? fb.freelancerNote ?? ''}
                            onChange={(e) =>
                              setNotesByFb((prev) => ({ ...prev, [fb.id]: e.target.value }))
                            }
                            placeholder={t('expectation.notePlaceholder')}
                            className="w-full h-9 px-3 rounded-lg bg-white border border-[#D2CECB] text-[13px] text-[#0C0A08] focus:outline-none focus:border-[#1A1919]"
                          />
                          <div className="flex flex-wrap items-center gap-2">
                            {fb.clientAction === 'confirm' ? (
                              <Button
                                size="sm"
                                variant="lime"
                                disabled={isBusy}
                                leftIcon={<CheckCheck className="h-3.5 w-3.5" />}
                                onClick={() =>
                                  void handleResolveFeedback(fb.id, 'mark_mutually_confirmed')
                                }
                              >
                                {t('expectation.confirmMutually')}
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                variant="lime"
                                disabled={isBusy}
                                leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                                onClick={() =>
                                  void handleResolveFeedback(fb.id, 'accept_client_change')
                                }
                              >
                                {t('expectation.acceptChange')}
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={isBusy}
                              onClick={() => void handleResolveFeedback(fb.id, 'counter_propose')}
                            >
                              {t('expectation.counterPropose')}
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={isBusy}
                              leftIcon={<XCircle className="h-3.5 w-3.5" />}
                              onClick={() => void handleResolveFeedback(fb.id, 'keep_original')}
                            >
                              {t('expectation.keepOriginal')}
                            </Button>
                          </div>
                        </div>
                      </Card>
                    );
                  })}
                </div>
              )}

              {/* Screen Status Matrix Summary */}
              <Card padding="lg" className="space-y-3">
                <h3 className="text-[15px] font-semibold text-[#0C0A08]">
                  {t('expectation.ledgerTitle', { count: blueprint.screens.length })}
                </h3>
                <div className="divide-y divide-[#E5E2DF]">
                  {blueprint.screens.map((sc) => (
                    <div
                      key={sc.id}
                      className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-[13px]"
                    >
                      <div>
                        <span className="font-semibold text-[#0C0A08]">{sc.title}</span>
                        <span className="text-[#6D6C6B] ml-2">{t('expectation.screenElements', { count: sc.elements.length })}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <OriginBadge origin={sc.origin} viewerRole="freelancer" />
                        <ExpectationStatusBadge status={sc.expectationStatus} />
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          )}

          {/* TAB 3: Decision & Revision History */}
          {tab === 'history' && (
            <Card padding="lg" className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[16px] font-semibold text-[#0C0A08]">
                  {t('expectation.historyTitle')}
                </h2>
                <Badge tone="neutral">{t('expectation.version', { version: blueprint.version })}</Badge>
              </div>
              <div className="space-y-2.5">
                {blueprint.revisions.map((rev) => (
                  <div
                    key={rev.id}
                    className="rounded-lg bg-[#F4F2F0] border border-[#E5E2DF] p-3.5 text-[12.5px] space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#0C0A08]">
                        {tx(`expectation.actor_${rev.actor}`, rev.actor.toUpperCase())} ·{' '}
                        {tx(`expectation.revAction_${rev.action}`, rev.action.replace(/_/g, ' '))}{' '}
                        (v{rev.version})
                      </span>
                      <span className="text-[#6D6C6B]">{formatShortDate(rev.createdAt)}</span>
                    </div>
                    <p className="text-[#4B4947]">{rev.detail}</p>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      <GenerateQuestionnaireModal
        brief={activeBrief}
        isOpen={showInviteModal}
        onClose={() => setShowInviteModal(false)}
        onCreated={() => void loadBlueprint()}
        onRevoked={() => void loadBlueprint()}
      />
    </div>
  );
}
