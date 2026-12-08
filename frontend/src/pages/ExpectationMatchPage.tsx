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
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load Visual Product Blueprint.');
    } finally {
      setLoading(false);
    }
  }, [activeBrief.id]);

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
          ? `Safely updated blueprint to v${data.version} while preserving confirmed items.`
          : `Generated Visual Product Blueprint v${data.version} (${data.generationMode}).`,
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Blueprint generation failed.';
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
      showToast('Expectation alignment updated.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to resolve expectation.';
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
      showToast('Synced confirmed blueprint decisions into Final Project Brief.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sync Final Brief.';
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
          <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider text-[#7267c8]">
            <Layers className="h-3.5 w-3.5 text-[#7769d8]" />
            <span>Design Alignment</span>
          </div>
          <h1 className="text-[25px] font-semibold text-[#171b3c] mt-1">
            {activeBrief.name}
          </h1>
          <p className="text-[13.5px] text-[#66708f] mt-0.5 max-w-2xl">
            Walk through interactive screen previews with {activeBrief.clientName}, resolve any differences, and lock in an agreed plan before starting design or coding.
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
                ? 'Updating...'
                : 'Safely Update Blueprint'
              : generating
              ? 'Generating...'
              : 'Generate Blueprint'}
          </Button>
          {blueprint && (
            <>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Send className="h-3.5 w-3.5" />}
                onClick={() => setShowInviteModal(true)}
              >
                Share Blueprint with Client
              </Button>
              <Button
                variant="lime"
                size="sm"
                disabled={syncing}
                leftIcon={<FileCheck2 className="h-3.5 w-3.5" />}
                onClick={() => void handleSyncFinalBrief()}
              >
                {syncing ? 'Syncing...' : 'Sync to Final Brief'}
              </Button>
            </>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl bg-[#FBEEED] border border-[#F2C6C4] px-4 py-3 text-[13px] text-[#A83834] flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {blueprint?.lastError && (
        <div className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] px-4 py-3 text-[12.5px] text-[#92400E] flex items-center gap-2">
          <Sparkles className="h-4 w-4 shrink-0" />
          <span>{blueprint.lastError}</span>
        </div>
      )}

      {loading ? (
        <Card padding="lg" className="py-14 flex items-center justify-center gap-2.5 text-[#66708f]">
          <Loader2 className="h-5 w-5 animate-spin text-[#7769d8]" />
          <span>Loading Visual Product Blueprint...</span>
        </Card>
      ) : !blueprint ? (
        <EmptyState
          icon={<Layers className="h-6 w-6" />}
          title="No Visual Product Blueprint generated yet"
          description="Generate a project-specific interactive prototype from your analyzed requirements so you and your client can experience the product before development starts."
          action={
            <Button
              variant="lime"
              leftIcon={<Sparkles className="h-4 w-4" />}
              disabled={generating}
              onClick={() => void handleGenerate('incremental')}
            >
              {generating ? 'Generating Blueprint...' : 'Generate Visual Product Blueprint'}
            </Button>
          }
        />
      ) : (
        <div className="space-y-5">
          {/* Summary Metrics Strip */}
          {sum && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <Card padding="md">
                <div className="text-[11.5px] text-[#66708f]">Blueprint Screens</div>
                <div className="text-[21px] font-semibold text-[#171b3c] mt-1 tabular-nums">
                  {sum.totalScreens}
                </div>
                <div className="text-[11px] text-[#66708f]">{sum.totalElements} elements</div>
              </Card>
              <Card padding="md">
                <div className="text-[11.5px] text-[#66708f]">Agreed</div>
                <div className="text-[21px] font-semibold text-[#18A957] mt-1 tabular-nums">
                  {sum.mutuallyConfirmedCount}
                </div>
              </Card>
              <Card padding="md">
                <div className="text-[11.5px] text-[#66708f]">Suggested Improvements</div>
                <div className="text-[21px] font-semibold text-[#B45309] mt-1 tabular-nums">
                  {sum.aiSuggestedCount}
                </div>
              </Card>
              <Card padding="md">
                <div className="text-[11.5px] text-[#66708f]">Changed</div>
                <div className="text-[21px] font-semibold text-[#171b3c] mt-1 tabular-nums">
                  {sum.modifiedCount}
                </div>
              </Card>
              <Card padding="md">
                <div className="text-[11.5px] text-[#66708f]">Requested Additions</div>
                <div className="text-[21px] font-semibold text-[#171b3c] mt-1 tabular-nums">
                  {sum.requestedAdditionsCount}
                </div>
              </Card>
              <Card padding="md">
                <div className="text-[11.5px] text-[#66708f]">Differences to Resolve</div>
                <div className="text-[21px] font-semibold text-[#A83834] mt-1 tabular-nums">
                  {sum.unresolvedDifferencesCount}
                </div>
              </Card>
            </div>
          )}

          {/* 3 Workspace Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e6e9f7] pb-3">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setTab('blueprint')}
                className={`br-glass-btn px-3.5 py-1.5 rounded-xl text-[13px] font-medium cursor-pointer ${
                  tab === 'blueprint'
                    ? 'bg-gradient-to-r from-[#26264f] to-[#5148a9] text-white shadow-[0_6px_16px_rgba(81,72,169,0.22)]'
                    : 'bg-white/65 border border-white/90 text-[#414b70] hover:bg-white hover:text-[#171b3c]'
                }`}
              >
                1. Visual Blueprint
              </button>
              <button
                type="button"
                onClick={() => setTab('match')}
                className={`br-glass-btn px-3.5 py-1.5 rounded-xl text-[13px] font-medium cursor-pointer inline-flex items-center gap-1.5 ${
                  tab === 'match'
                    ? 'bg-gradient-to-r from-[#26264f] to-[#5148a9] text-white shadow-[0_6px_16px_rgba(81,72,169,0.22)]'
                    : 'bg-white/65 border border-white/90 text-[#414b70] hover:bg-white hover:text-[#171b3c]'
                }`}
              >
                <GitCompareArrows className="h-3.5 w-3.5" />
                2. Design Alignment ({submittedFeedback.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('history')}
                className={`br-glass-btn px-3.5 py-1.5 rounded-xl text-[13px] font-medium cursor-pointer inline-flex items-center gap-1.5 ${
                  tab === 'history'
                    ? 'bg-gradient-to-r from-[#26264f] to-[#5148a9] text-white shadow-[0_6px_16px_rgba(81,72,169,0.22)]'
                    : 'bg-white/65 border border-white/90 text-[#414b70] hover:bg-white hover:text-[#171b3c]'
                }`}
              >
                <History className="h-3.5 w-3.5" />
                3. Decision History ({blueprint.revisions.length})
              </button>
            </div>

            <button
              type="button"
              onClick={() => navigate('/app/final-brief')}
              className="text-[12.5px] font-semibold text-[#5148a9] hover:text-[#7769d8] hover:underline cursor-pointer"
            >
              View Final Project Brief →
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
                showToast('Blueprint screen updated.', 'success');
              }}
            />
          )}

          {/* TAB 2: Expectation Match Comparison & Mutual Confirmation */}
          {tab === 'match' && (
            <div className="space-y-4">
              {submittedFeedback.length === 0 ? (
                <EmptyState
                  icon={<GitCompareArrows className="h-5 w-5" />}
                  title="Awaiting client blueprint review"
                  description="Share the project invitation with your client so they can explore the interactive prototype and confirm, modify, reject, or request additions."
                  action={
                    <Button
                      variant="lime"
                      leftIcon={<Send className="h-4 w-4" />}
                      onClick={() => setShowInviteModal(true)}
                    >
                      Share Blueprint Invitation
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
                                Client Action: {fb.clientAction.replace('_', ' ')}
                              </Badge>
                              <Badge tone={fb.mutuallyConfirmed ? 'success' : 'warning'} dot>
                                {fb.mutuallyConfirmed
                                  ? 'Agreed'
                                  : `Status: ${fb.freelancerResolution.replace('_', ' ')}`}
                              </Badge>
                            </div>
                            <h3 className="text-[16px] font-semibold text-[#171b3c] mt-2">
                              {fb.targetTitle}
                            </h3>
                          </div>
                          <span className="text-[11.5px] text-[#66708f]">
                            {formatShortDate(fb.createdAt)}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                          <div className="rounded-xl bg-[#f4f6ff]/80 border border-[#e6e9f7] p-3.5 space-y-1">
                            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#66708f]">
                              Freelancer / Initial Interpretation
                            </div>
                            <p className="text-[13px] text-[#171b3c]">
                              {fb.freelancerInterpretation}
                            </p>
                          </div>

                          <div className="rounded-xl bg-[#f4f6ff]/80 border border-[#e6e9f7] p-3.5 space-y-1">
                            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#66708f]">
                              Client Expectation & Notes
                            </div>
                            <p className="text-[13px] text-[#171b3c]">
                              {fb.proposedChange ||
                                fb.clientExplanation ||
                                `Client marked "${fb.clientAction.replace('_', ' ')}".`}
                            </p>
                            {fb.proposedChange && fb.clientExplanation && (
                              <p className="text-[12px] text-[#66708f] pt-1 border-t border-[#e6e9f7]">
                                Note: {fb.clientExplanation}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="rounded-xl bg-[#f4f6ff]/70 border border-[#d6dbf3] p-3.5 space-y-3">
                          <input
                            type="text"
                            value={notesByFb[fb.id] ?? fb.freelancerNote ?? ''}
                            onChange={(e) =>
                              setNotesByFb((prev) => ({ ...prev, [fb.id]: e.target.value }))
                            }
                            placeholder="Add studio resolution note or counter-proposal explanation..."
                            className="w-full h-9 px-3 rounded-xl bg-white border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:border-[#7769d8]"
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
                                Confirm Mutually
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
                                Accept Client Change
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={isBusy}
                              onClick={() => void handleResolveFeedback(fb.id, 'counter_propose')}
                            >
                              Counter-Propose
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={isBusy}
                              leftIcon={<XCircle className="h-3.5 w-3.5" />}
                              onClick={() => void handleResolveFeedback(fb.id, 'keep_original')}
                            >
                              Keep Original (Keep Unresolved)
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
                <h3 className="text-[15px] font-semibold text-[#171b3c]">
                  Screen & Feature Origin Ledger ({blueprint.screens.length} screens)
                </h3>
                <div className="divide-y divide-[#e6e9f7]">
                  {blueprint.screens.map((sc) => (
                    <div
                      key={sc.id}
                      className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-[13px]"
                    >
                      <div>
                        <span className="font-semibold text-[#171b3c]">{sc.title}</span>
                        <span className="text-[#66708f] ml-2">({sc.elements.length} elements)</span>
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
                <h2 className="text-[16px] font-semibold text-[#171b3c]">
                  Blueprint Revision & Decision History
                </h2>
                <Badge tone="neutral">Version {blueprint.version}</Badge>
              </div>
              <div className="space-y-2.5">
                {blueprint.revisions.map((rev) => (
                  <div
                    key={rev.id}
                    className="rounded-xl bg-[#f4f6ff]/80 border border-[#e6e9f7] p-3.5 text-[12.5px] space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#171b3c]">
                        {rev.actor.toUpperCase()} · {rev.action.replace(/_/g, ' ')} (v{rev.version})
                      </span>
                      <span className="text-[#66708f]">{formatShortDate(rev.createdAt)}</span>
                    </div>
                    <p className="text-[#414b70]">{rev.detail}</p>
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
