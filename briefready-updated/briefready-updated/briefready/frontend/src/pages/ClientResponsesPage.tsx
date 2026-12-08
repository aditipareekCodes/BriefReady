import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  HelpCircle,
  KeyRound,
  Loader2,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { GenerateQuestionnaireModal } from '../components/portal/GenerateQuestionnaireModal';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { ScoreBar } from '../components/ui/ScoreBar';
import { useBriefStore } from '../hooks/briefContext';
import {
  listInvitationsApi,
  regenerateInvitationApi,
  reviewInvitationApi,
  revokeInvitationApi,
} from '../services/api';
import type {
  ClientInvitationSummary,
  CreateInvitationResponse,
  FeaturePriorityChoice,
} from '../types/brief';
import { formatShortDate } from '../utils/scoring';

const PRIORITY_BADGE: Record<
  FeaturePriorityChoice,
  { label: string; tone: 'dark' | 'success' | 'neutral' | 'error' | 'warning' }
> = {
  must_have: { label: 'Essential', tone: 'dark' },
  should_have: { label: 'Important', tone: 'success' },
  could_have: { label: 'Nice to Have', tone: 'neutral' },
  not_needed: { label: 'Not Needed', tone: 'error' },
  need_more_info: { label: 'Need More Info', tone: 'warning' },
};

export function ClientResponsesPage() {
  const navigate = useNavigate();
  const { activeBrief, refreshBriefs, showToast } = useBriefStore();

  const [invitations, setInvitations] = useState<ClientInvitationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const [latestCredentials, setLatestCredentials] = useState<CreateInvitationResponse | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);

  const loadInvitations = useCallback(async () => {
    if (!activeBrief) {
      setInvitations([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const list = await listInvitationsApi(activeBrief.id);
      setInvitations(list);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load client invitations.');
    } finally {
      setLoading(false);
    }
  }, [activeBrief]);

  useEffect(() => {
    setLatestCredentials(null);
    void loadInvitations();
  }, [loadInvitations]);

  if (!activeBrief) {
    return (
      <EmptyState
        icon={<Send className="h-5 w-5" />}
        title="No active project selected"
        description="Create a project brief first to invite a client and review their responses."
        action={
          <Button variant="lime" onClick={() => navigate('/app/new')}>
            Create New Brief
          </Button>
        }
      />
    );
  }

  const handleRevoke = async (invId: string) => {
    setActionBusyId(invId);
    try {
      await revokeInvitationApi(activeBrief.id, invId);
      await loadInvitations();
      showToast('Invitation link revoked.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to revoke invitation.', 'error');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleRegenerate = async (invId: string) => {
    setActionBusyId(invId);
    try {
      const res = await regenerateInvitationApi(activeBrief.id, invId);
      setLatestCredentials(res);
      await loadInvitations();
      showToast('Regenerated fresh secure token & access code.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to regenerate link.', 'error');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleReview = async (invId: string, reviewStatus: 'approved' | 'changes_requested') => {
    setActionBusyId(invId);
    try {
      await reviewInvitationApi(activeBrief.id, invId, {
        reviewStatus,
        approveUpdates: reviewStatus === 'approved',
      });
      await Promise.all([loadInvitations(), refreshBriefs()]);
      showToast(
        reviewStatus === 'approved'
          ? 'Client answers approved and project scope updated.'
          : 'Marked as needing follow-up clarification.',
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Review update failed.', 'error');
    } finally {
      setActionBusyId(null);
    }
  };

  const primaryInvitation = invitations[0] ?? null;
  const questionnaireReqs = activeBrief.requirements.filter(
    (r) => r.evidenceSource === 'client_questionnaire'
  );
  const remainingQuestions = activeBrief.questions.filter((q) => q.status !== 'answered');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold text-[#171b3c]">
            Client Clarification Portal & Responses
          </h1>
          <p className="text-[14px] text-[#66708f] mt-1">
            Generate secure client questionnaires, inspect submitted answers and budget mismatches, and approve updated requirements for{' '}
            <strong className="text-[#171b3c]">{activeBrief.name}</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<RefreshCw className="h-4 w-4 text-[#7769d8]" />}
            onClick={() => navigate('/app/clarity-loop')}
          >
            Open Clarification Tracker
          </Button>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<RefreshCw className="h-4 w-4" />}
            onClick={() => void loadInvitations()}
          >
            Refresh
          </Button>
          <Button
            variant="lime"
            size="sm"
            leftIcon={<Send className="h-4 w-4" />}
            onClick={() => setShowGenerateModal(true)}
          >
            Generate Client Questionnaire
          </Button>
        </div>
      </div>

      {/* Latest Generated Share Credentials Banner */}
      {latestCredentials && (
        <Card dark padding="md" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12px] font-semibold uppercase tracking-wider text-[#c5beff]">
              Active Shareable Client Link (Copy & Share Now)
            </span>
            <div className="flex items-center gap-2">
              <KeyRound className="h-3.5 w-3.5 text-[#b5aeff]" />
              <span className="text-[12px] text-[#b4bce0]">Access Code:</span>
              <code className="px-2 py-0.5 rounded-lg bg-[#7769d8] text-white font-mono font-bold text-[13px]">
                {latestCredentials.accessCode}
              </code>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <code className="flex-1 rounded-xl bg-white/8 border border-white/15 px-3 py-2 text-[12px] text-white break-all">
              {`${window.location.origin}${latestCredentials.portalPath}`}
            </code>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                leftIcon={
                  copiedToken ? (
                    <Check className="h-3.5 w-3.5 text-[#18A957]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )
                }
                onClick={async () => {
                  await navigator.clipboard.writeText(
                    `Link: ${window.location.origin}${latestCredentials.portalPath}\nAccess Code: ${latestCredentials.accessCode}`
                  );
                  setCopiedToken(true);
                  showToast('Copied portal link & access code.', 'success');
                  window.setTimeout(() => setCopiedToken(false), 2000);
                }}
              >
                {copiedToken ? 'Copied' : 'Copy Link + Code'}
              </Button>
              <a
                href={latestCredentials.portalPath}
                target="_blank"
                rel="noreferrer"
                className="br-glass-btn inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-gradient-to-br from-[#7769d8] to-[#5148a9] text-white text-[12.5px] font-semibold"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open Portal
              </a>
            </div>
          </div>
        </Card>
      )}

      {errorMsg && (
        <div className="rounded-xl bg-[#FBEEED] border border-[#F2C6C4] p-4 text-[13px] text-[#A83834] flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading ? (
        <Card padding="lg" className="flex items-center justify-center gap-2.5 py-12 text-[#66708f]">
          <Loader2 className="h-5 w-5 animate-spin text-[#7769d8]" />
          <span>Loading client invitations and submitted responses...</span>
        </Card>
      ) : invitations.length === 0 ? (
        <EmptyState
          icon={<Send className="h-5 w-5" />}
          title="No client questionnaire generated yet"
          description="Create a simple, secure questionnaire from your Project Insights so your client can confirm requirements, feature priorities, and budget expectations."
          action={
            <Button
              variant="lime"
              leftIcon={<Send className="h-4 w-4" />}
              onClick={() => setShowGenerateModal(true)}
            >
              Generate Client Questionnaire
            </Button>
          }
        />
      ) : (
        <div className="space-y-6">
          {/* Invitation Status History Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <Card padding="lg" className="lg:col-span-5 space-y-4">
              <h2 className="text-[16px] font-semibold text-[#171b3c]">
                Invitation Links ({invitations.length})
              </h2>

              <div className="space-y-3">
                {invitations.map((inv) => {
                  const isBusy = actionBusyId === inv.id;
                  return (
                    <div
                      key={inv.id}
                      className="rounded-xl border border-[#d6dbf3] p-4 space-y-3 bg-[#f4f6ff]/75"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge
                            tone={
                              inv.status === 'used'
                                ? 'success'
                                : inv.status === 'pending'
                                ? 'lime'
                                : inv.status === 'revoked'
                                ? 'error'
                                : 'warning'
                            }
                            dot
                          >
                            {inv.status.toUpperCase()}
                          </Badge>
                          {inv.status === 'used' && (
                            <Badge
                              tone={
                                inv.developerReviewStatus === 'approved'
                                  ? 'success'
                                  : inv.developerReviewStatus === 'changes_requested'
                                  ? 'warning'
                                  : 'neutral'
                              }
                            >
                              {inv.developerReviewStatus.replace('_', ' ')}
                            </Badge>
                          )}
                        </div>
                        <span className="text-[11.5px] font-mono text-[#66708f]">
                          token: {inv.tokenPrefix}...
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-[12px] text-[#414b70]">
                        <div>
                          <span className="text-[#66708f]">Created: </span>
                          <strong>{formatShortDate(inv.createdAt)}</strong>
                        </div>
                        <div>
                          <span className="text-[#66708f]">Expires: </span>
                          <strong>{formatShortDate(inv.expiresAt)}</strong>
                        </div>
                        {inv.submittedAt && (
                          <div className="col-span-2 text-[#117A40]">
                            Submitted: <strong>{formatShortDate(inv.submittedAt)}</strong>
                          </div>
                        )}
                      </div>

                      <div>
                        <div className="flex justify-between text-[12px] mb-1">
                          <span className="text-[#66708f]">Response Completion</span>
                          <span className="font-semibold text-[#171b3c] tabular-nums">
                            {inv.answeredQuestions}/{inv.totalQuestions} ({inv.completionPercent}%)
                          </span>
                        </div>
                        <ScoreBar value={inv.completionPercent} />
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {inv.status === 'pending' && (
                          <Button
                            variant="danger"
                            size="sm"
                            disabled={isBusy}
                            leftIcon={<XCircle className="h-3.5 w-3.5" />}
                            onClick={() => void handleRevoke(inv.id)}
                          >
                            Revoke
                          </Button>
                        )}
                        {inv.status !== 'used' && (
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={isBusy}
                            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                            onClick={() => void handleRegenerate(inv.id)}
                          >
                            Regenerate Link
                          </Button>
                        )}
                        {inv.status === 'used' &&
                          inv.developerReviewStatus !== 'approved' && (
                            <Button
                              variant="lime"
                              size="sm"
                              disabled={isBusy}
                              leftIcon={<UserCheck className="h-3.5 w-3.5" />}
                              onClick={() => void handleReview(inv.id, 'approved')}
                            >
                              Approve Answers & Finalize Scope
                            </Button>
                          )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>

            {/* Right: Submitted Answers, Budget Mismatches & Priorities */}
            <div className="lg:col-span-7 space-y-5">
              {primaryInvitation?.budgetPreference && (
                <Card padding="lg" className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-[16px] font-semibold text-[#171b3c] flex items-center gap-2">
                      <ShieldCheck className="h-4 w-4 text-[#18A957]" />
                      Client Budget & Timeline Preferences
                    </h2>
                    <Badge tone="neutral">
                      Submitted {formatShortDate(primaryInvitation.submittedAt || primaryInvitation.createdAt)}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-[13px]">
                    <div className="rounded-xl bg-[#f4f6ff]/80 border border-[#e6e9f7] p-3">
                      <div className="text-[11px] text-[#66708f]">Approx. Budget</div>
                      <div className="font-semibold text-[#171b3c] mt-0.5">
                        {primaryInvitation.budgetPreference.approximateBudget}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#f4f6ff]/80 border border-[#e6e9f7] p-3">
                      <div className="text-[11px] text-[#66708f]">Flexibility</div>
                      <div className="font-semibold text-[#171b3c] mt-0.5 capitalize">
                        {primaryInvitation.budgetPreference.budgetFlexibility.replace('_', ' ')}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#f4f6ff]/80 border border-[#e6e9f7] p-3">
                      <div className="text-[11px] text-[#66708f]">Preferred Timeline</div>
                      <div className="font-semibold text-[#171b3c] mt-0.5">
                        {primaryInvitation.budgetPreference.preferredTimeline}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#f4f6ff]/80 border border-[#e6e9f7] p-3">
                      <div className="text-[11px] text-[#66708f]">Willing to Phase</div>
                      <div className="font-semibold text-[#171b3c] mt-0.5 capitalize">
                        {primaryInvitation.budgetPreference.willingToPhase.replace(/_/g, ' ')}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#f4f6ff]/80 border border-[#e6e9f7] p-3 col-span-2">
                      <div className="text-[11px] text-[#66708f]">Essential Over Optional</div>
                      <div className="font-semibold text-[#171b3c] mt-0.5 capitalize">
                        {primaryInvitation.budgetPreference.essentialOverOptional.replace(/_/g, ' ')}
                      </div>
                    </div>
                  </div>

                  {(primaryInvitation.budgetPreference.mismatchWarnings?.length ?? 0) > 0 && (
                    <div className="rounded-xl bg-[#FDF5E8] border border-[#F4D9AC] p-4 space-y-2">
                      <div className="flex items-center gap-2 text-[13.5px] font-semibold text-[#9E6814]">
                        <ShieldAlert className="h-4 w-4 shrink-0" />
                        Budget & Scope Mismatch Warnings
                      </div>
                      <ul className="space-y-1 text-[13px] text-[#171b3c] list-disc pl-5">
                        {primaryInvitation.budgetPreference.mismatchWarnings?.map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </Card>
              )}

              {/* Client Answers */}
              {primaryInvitation && (
                <Card padding="lg" className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[16px] font-semibold text-[#171b3c]">
                      Questionnaire Responses
                    </h2>
                    <span className="text-[12px] text-[#66708f]">
                      {primaryInvitation.answeredQuestions} of {primaryInvitation.totalQuestions} answered
                    </span>
                  </div>

                  {primaryInvitation.responses.length === 0 ? (
                    <p className="text-[13px] text-[#66708f]">
                      Waiting for the client to open the link and submit responses.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#e6e9f7]">
                      {primaryInvitation.questions.map((q) => {
                        const resp = primaryInvitation.responses.find(
                          (r) => r.questionId === q.id
                        );
                        return (
                          <div key={q.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                            <div className="flex items-center gap-2">
                              <Badge tone="neutral">{q.category.replace('_', ' ')}</Badge>
                              <span className="text-[13px] font-semibold text-[#171b3c]">
                                {q.prompt}
                              </span>
                            </div>
                            {resp && (
                              resp.selectedOptions.length > 0 ||
                              resp.textAnswer ||
                              resp.originalTranscript ||
                              resp.englishTranslation
                            ) ? (
                              <div className="text-[13px] text-[#117A40] bg-[#EAF7F0] rounded-xl px-3 py-2 space-y-1.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {resp.inputMode && resp.inputMode !== 'text' && (
                                    <Badge tone="neutral">Voice ({resp.detectedLanguage || 'audio'})</Badge>
                                  )}
                                  {resp.transcriptConfidence === 'unclear' && (
                                    <Badge tone="warning">Unclear Audio — Needs Review</Badge>
                                  )}
                                </div>
                                <div>
                                  {resp.selectedOptions.join(', ')}
                                  {resp.otherText ? ` (Other: ${resp.otherText})` : ''}
                                  {resp.englishTranslation
                                    ? ` ${resp.englishTranslation}`
                                    : resp.textAnswer
                                      ? ` ${resp.textAnswer}`
                                      : ''}
                                </div>
                                {resp.originalTranscript &&
                                  resp.englishTranslation &&
                                  resp.originalTranscript.trim() !== resp.englishTranslation.trim() && (
                                    <div className="text-[12px] text-[#414b70] border-t border-[#CBEAD7] pt-1">
                                      <strong>Original ({resp.detectedLanguage || 'spoken'}):</strong>{' '}
                                      {resp.originalTranscript}
                                    </div>
                                  )}
                              </div>
                            ) : (
                              <div className="text-[12.5px] text-[#66708f] italic">
                                No answer recorded
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </Card>
              )}

              {/* Feature Priorities */}
              {primaryInvitation && primaryInvitation.featurePriorities.length > 0 && (
                <Card padding="lg" className="space-y-3">
                  <h2 className="text-[16px] font-semibold text-[#171b3c]">
                    Feature Priority Selections
                  </h2>
                  <div className="divide-y divide-[#e6e9f7]">
                    {primaryInvitation.featurePriorities.map((fp) => {
                      const chosen = fp.clientPriority;
                      return (
                        <div
                          key={fp.id}
                          className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div>
                            <div className="text-[13.5px] font-semibold text-[#171b3c]">
                              {fp.featureTitle}
                            </div>
                            <div className="text-[12px] text-[#66708f]">
                              AI Suggested: {PRIORITY_BADGE[fp.suggestedPriority].label}
                              {fp.origin === 'client_added' ? ' · Added by Client' : ''}
                            </div>
                          </div>
                          {chosen ? (
                            <Badge tone={PRIORITY_BADGE[chosen].tone}>
                              Client: {PRIORITY_BADGE[chosen].label}
                            </Badge>
                          ) : (
                            <Badge tone="neutral">Pending Client</Badge>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </Card>
              )}
            </div>
          </div>

          {/* Updated Requirements from Questionnaire & Remaining Follow-up Questions */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Card padding="lg" className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[16px] font-semibold text-[#171b3c] flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-[#18A957]" />
                  Requirements Confirmed via Questionnaire ({questionnaireReqs.length})
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('/app/evidence')}
                  className="text-[12.5px] font-semibold text-[#5148a9] hover:text-[#7769d8] hover:underline cursor-pointer"
                >
                  Requirement Sources →
                </button>
              </div>
              {questionnaireReqs.length === 0 ? (
                <p className="text-[13px] text-[#66708f]">
                  Once the client submits the questionnaire, newly confirmed or updated requirements will appear here with Questionnaire evidence tags while preserving the original request.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {questionnaireReqs.map((r) => (
                    <div
                      key={r.id}
                      className="rounded-xl bg-[#EAF7F0] border border-[#BCE6CE] p-3 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13.5px] font-semibold text-[#171b3c]">
                          {r.title}
                        </span>
                        <Badge tone="success">{r.scopeBucket.replace('_', ' ')}</Badge>
                      </div>
                      <p className="text-[12.5px] text-[#117A40]">{r.sourceEvidence}</p>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card padding="lg" className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[16px] font-semibold text-[#171b3c] flex items-center gap-2">
                  <HelpCircle className="h-4 w-4 text-[#E6A23C]" />
                  Remaining Open Questions ({remainingQuestions.length})
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('/app/questions')}
                  className="text-[12.5px] font-semibold text-[#5148a9] hover:text-[#7769d8] hover:underline cursor-pointer"
                >
                  Open Questions →
                </button>
              </div>
              {remainingQuestions.length === 0 ? (
                <p className="text-[13px] text-[#117A40]">
                  All project questions have been answered by the client!
                </p>
              ) : (
                <div className="space-y-2">
                  {remainingQuestions.map((q) => (
                    <div
                      key={q.id}
                      className="rounded-xl bg-[#f4f6ff]/80 border border-[#e6e9f7] p-3 text-[13px] text-[#171b3c]"
                    >
                      <span className="font-semibold text-[#5148a9]">
                        [{q.priority.toUpperCase()}]
                      </span>{' '}
                      {q.question}
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          {primaryInvitation && (primaryInvitation.auditLogs?.length ?? 0) > 0 && (
            <Card padding="lg" className="space-y-3">
              <h2 className="text-[15.5px] font-semibold text-[#171b3c]">
                Invitation Audit Record
              </h2>
              <div className="divide-y divide-[#e6e9f7] text-[12.5px]">
                {primaryInvitation.auditLogs?.map((log) => (
                  <div
                    key={log.id}
                    className="py-2 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-1"
                  >
                    <div className="flex items-center gap-2">
                      <Badge tone="neutral">{log.eventType}</Badge>
                      <span className="text-[#171b3c]">{log.detail}</span>
                    </div>
                    <span className="text-[#66708f] font-mono text-[11.5px]">
                      {log.actor} · {formatShortDate(log.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      <GenerateQuestionnaireModal
        brief={activeBrief}
        isOpen={showGenerateModal}
        onClose={() => setShowGenerateModal(false)}
        onCreated={(res) => {
          setLatestCredentials(res);
          void loadInvitations();
        }}
      />
    </div>
  );
}
