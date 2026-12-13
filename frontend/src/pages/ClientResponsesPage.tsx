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
import { useI18n, type TranslationKey } from '../i18n';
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

const PRIORITY_BADGE: Record<
  FeaturePriorityChoice,
  { labelKey: TranslationKey; tone: 'dark' | 'success' | 'neutral' | 'error' | 'warning' }
> = {
  must_have: { labelKey: 'responses.priority_must_have', tone: 'dark' },
  should_have: { labelKey: 'responses.priority_should_have', tone: 'success' },
  could_have: { labelKey: 'responses.priority_could_have', tone: 'neutral' },
  not_needed: { labelKey: 'responses.priority_not_needed', tone: 'error' },
  need_more_info: { labelKey: 'responses.priority_need_more_info', tone: 'warning' },
};

const IMPACT_LEVEL_KEYS: Record<string, TranslationKey> = {
  high: 'common.levelHigh',
  medium: 'common.levelMedium',
  low: 'common.levelLow',
};

export function ClientResponsesPage() {
  const navigate = useNavigate();
  const { activeBrief, refreshBriefs, showToast } = useBriefStore();
  const { t, tx, formatDate } = useI18n();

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
      setErrorMsg(err instanceof Error ? err.message : t('responses.errorLoad'));
    } finally {
      setLoading(false);
    }
  }, [activeBrief, t]);

  useEffect(() => {
    setLatestCredentials(null);
    void loadInvitations();
  }, [loadInvitations]);

  if (!activeBrief) {
    return (
      <EmptyState
        icon={<Send className="h-5 w-5" />}
        title={t('common.noActiveProject')}
        description={t('responses.noProjectDescription')}
        action={
          <Button variant="lime" onClick={() => navigate('/app/new')}>
            {t('responses.createNewBrief')}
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
      showToast(t('responses.toastRevoked'), 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('responses.errorRevoke'), 'error');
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
      showToast(t('responses.toastRegenerated'), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('responses.errorRegenerate'), 'error');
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
          ? t('responses.toastApproved')
          : t('responses.toastChangesRequested'),
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('responses.errorReview'), 'error');
    } finally {
      setActionBusyId(null);
    }
  };

  const primaryInvitation = invitations[0] ?? null;
  const questionnaireReqs = activeBrief.requirements.filter(
    (r) => r.evidenceSource === 'client_questionnaire'
  );
  const remainingQuestions = activeBrief.questions.filter((q) => q.status !== 'answered');
  const [subtitleBefore, subtitleAfter = ''] = t('responses.subtitle').split('{project}');
  const priorityLabel = (p: FeaturePriorityChoice) => {
    const meta = PRIORITY_BADGE[p];
    return meta ? t(meta.labelKey) : p.replace(/_/g, ' ');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold text-[#171b3c]">
            {t('responses.title')}
          </h1>
          <p className="text-[14px] text-[#66708f] mt-1">
            {subtitleBefore}
            <strong className="text-[#171b3c]">{activeBrief.name}</strong>
            {subtitleAfter}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<RefreshCw className="h-4 w-4 text-[#171b3c]" />}
            onClick={() => navigate('/app/clarity-loop')}
          >
            {t('responses.openTracker')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<RefreshCw className="h-4 w-4" />}
            onClick={() => void loadInvitations()}
          >
            {t('common.refresh')}
          </Button>
          <Button
            variant="lime"
            size="sm"
            leftIcon={<Send className="h-4 w-4" />}
            onClick={() => setShowGenerateModal(true)}
          >
            {t('responses.generateQuestionnaire')}
          </Button>
        </div>
      </div>

      {/* Latest Generated Share Credentials Banner */}
      {latestCredentials && (
        <Card dark padding="md" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12px] font-semibold uppercase tracking-wider text-[#c8c4f5]">
              {t('responses.activeLinkTitle')}
            </span>
            <div className="flex items-center gap-2">
              <KeyRound className="h-3.5 w-3.5 text-[#c8c4f5]" />
              <span className="text-[12px] text-[#b4bce0]">{t('responses.accessCode')}</span>
              <code className="px-2 py-0.5 rounded-lg bg-[#20254b] text-white font-mono font-bold text-[13px]">
                {latestCredentials.accessCode}
              </code>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <code className="flex-1 rounded-lg bg-white/8 border border-white/15 px-3 py-2 text-[12px] text-white break-all">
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
                    t('portalAdmin.clipboardText', {
                      link: `${window.location.origin}${latestCredentials.portalPath}`,
                      code: latestCredentials.accessCode,
                    })
                  );
                  setCopiedToken(true);
                  showToast(t('responses.toastCopied'), 'success');
                  window.setTimeout(() => setCopiedToken(false), 2000);
                }}
              >
                {copiedToken ? t('common.copied') : t('responses.copyLinkPlusCode')}
              </Button>
              <a
                href={latestCredentials.portalPath}
                target="_blank"
                rel="noreferrer"
                className="br-glass-btn inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#20254b] text-white text-[12.5px] font-semibold"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                {t('questionnaireModal.openPortal')}
              </a>
            </div>
          </div>
        </Card>
      )}

      {errorMsg && (
        <div className="rounded-lg bg-[#FBEEED] border border-[#F2C6C4] p-4 text-[13px] text-[#A83834] flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading ? (
        <Card padding="lg" className="flex items-center justify-center gap-2.5 py-12 text-[#66708f]">
          <Loader2 className="h-5 w-5 animate-spin text-[#171b3c]" />
          <span>{t('responses.loading')}</span>
        </Card>
      ) : invitations.length === 0 ? (
        <EmptyState
          icon={<Send className="h-5 w-5" />}
          title={t('responses.emptyTitle')}
          description={t('responses.emptyDescription')}
          action={
            <Button
              variant="lime"
              leftIcon={<Send className="h-4 w-4" />}
              onClick={() => setShowGenerateModal(true)}
            >
              {t('responses.generateQuestionnaire')}
            </Button>
          }
        />
      ) : (
        <div className="space-y-6">
          {/* Invitation Status History Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <Card padding="lg" className="lg:col-span-5 space-y-4">
              <h2 className="text-[16px] font-semibold text-[#171b3c]">
                {t('responses.invitationLinks', { count: invitations.length })}
              </h2>

              <div className="space-y-3">
                {invitations.map((inv) => {
                  const isBusy = actionBusyId === inv.id;
                  return (
                    <div
                      key={inv.id}
                      className="rounded-lg border border-[#d5daf0] p-4 space-y-3 bg-[#eef1ff]/75"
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
                            {tx(`portalAdmin.inviteStatus_${inv.status}`, inv.status).toUpperCase()}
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
                              {tx(
                                `portalAdmin.reviewStatus_${inv.developerReviewStatus}`,
                                inv.developerReviewStatus.replace('_', ' ')
                              )}
                            </Badge>
                          )}
                        </div>
                        <span className="text-[11.5px] font-mono text-[#66708f]">
                          {t('responses.tokenPrefix', { prefix: inv.tokenPrefix })}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-[12px] text-[#303653]">
                        <div>
                          <span className="text-[#66708f]">{t('responses.createdLabel')} </span>
                          <strong>{formatDate(inv.createdAt)}</strong>
                        </div>
                        <div>
                          <span className="text-[#66708f]">{t('responses.expiresLabel')} </span>
                          <strong>{formatDate(inv.expiresAt)}</strong>
                        </div>
                        {inv.submittedAt && (
                          <div className="col-span-2 text-[#117A40]">
                            {t('responses.submittedLabel')} <strong>{formatDate(inv.submittedAt)}</strong>
                          </div>
                        )}
                      </div>

                      <div>
                        <div className="flex justify-between text-[12px] mb-1">
                          <span className="text-[#66708f]">{t('responses.responseCompletion')}</span>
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
                            {t('portalAdmin.revoke')}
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
                            {t('responses.regenerateLink')}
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
                              {t('responses.approveAndFinalize')}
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
                      {t('responses.budgetTitle')}
                    </h2>
                    <Badge tone="neutral">
                      {t('responses.submittedOn', {
                        date: formatDate(primaryInvitation.submittedAt || primaryInvitation.createdAt),
                      })}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-[13px]">
                    <div className="rounded-lg bg-[#eef1ff]/75 border border-[#e6e9f7] p-3">
                      <div className="text-[11px] text-[#66708f]">{t('responses.approxBudget')}</div>
                      <div className="font-semibold text-[#171b3c] mt-0.5">
                        {primaryInvitation.budgetPreference.approximateBudget}
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#eef1ff]/75 border border-[#e6e9f7] p-3">
                      <div className="text-[11px] text-[#66708f]">{t('responses.flexibility')}</div>
                      <div className="font-semibold text-[#171b3c] mt-0.5 capitalize">
                        {tx(
                          `responses.flex_${primaryInvitation.budgetPreference.budgetFlexibility}`,
                          primaryInvitation.budgetPreference.budgetFlexibility.replace('_', ' ')
                        )}
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#eef1ff]/75 border border-[#e6e9f7] p-3">
                      <div className="text-[11px] text-[#66708f]">{t('responses.preferredTimeline')}</div>
                      <div className="font-semibold text-[#171b3c] mt-0.5">
                        {primaryInvitation.budgetPreference.preferredTimeline}
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#eef1ff]/75 border border-[#e6e9f7] p-3">
                      <div className="text-[11px] text-[#66708f]">{t('responses.willingToPhase')}</div>
                      <div className="font-semibold text-[#171b3c] mt-0.5 capitalize">
                        {tx(
                          `responses.phase_${primaryInvitation.budgetPreference.willingToPhase}`,
                          primaryInvitation.budgetPreference.willingToPhase.replace(/_/g, ' ')
                        )}
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#eef1ff]/75 border border-[#e6e9f7] p-3 col-span-2">
                      <div className="text-[11px] text-[#66708f]">{t('responses.essentialOverOptional')}</div>
                      <div className="font-semibold text-[#171b3c] mt-0.5 capitalize">
                        {tx(
                          `responses.phase_${primaryInvitation.budgetPreference.essentialOverOptional}`,
                          primaryInvitation.budgetPreference.essentialOverOptional.replace(/_/g, ' ')
                        )}
                      </div>
                    </div>
                  </div>

                  {(primaryInvitation.budgetPreference.mismatchWarnings?.length ?? 0) > 0 && (
                    <div className="rounded-lg bg-[#FDF5E8] border border-[#F4D9AC] p-4 space-y-2">
                      <div className="flex items-center gap-2 text-[13.5px] font-semibold text-[#9E6814]">
                        <ShieldAlert className="h-4 w-4 shrink-0" />
                        {t('responses.mismatchTitle')}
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
                      {t('responses.questionnaireResponses')}
                    </h2>
                    <span className="text-[12px] text-[#66708f]">
                      {t('responses.answeredCount', {
                        answered: primaryInvitation.answeredQuestions,
                        total: primaryInvitation.totalQuestions,
                      })}
                    </span>
                  </div>

                  {primaryInvitation.responses.length === 0 ? (
                    <p className="text-[13px] text-[#66708f]">
                      {t('responses.waitingForSubmission')}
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
                              <Badge tone="neutral">
                                {tx(`responses.category_${q.category}`, q.category.replace('_', ' '))}
                              </Badge>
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
                              <div className="text-[13px] text-[#117A40] bg-[#EAF7F0] rounded-lg px-3 py-2 space-y-1.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {resp.inputMode && resp.inputMode !== 'text' && (
                                    <Badge tone="neutral">
                                      {t('responses.voiceBadge', {
                                        language: resp.detectedLanguage || t('responses.audio'),
                                      })}
                                    </Badge>
                                  )}
                                  {resp.transcriptConfidence === 'unclear' && (
                                    <Badge tone="warning">{t('responses.unclearAudio')}</Badge>
                                  )}
                                </div>
                                <div>
                                  {resp.selectedOptions.join(', ')}
                                  {resp.otherText ? ` ${t('responses.otherAnswer', { text: resp.otherText })}` : ''}
                                  {resp.englishTranslation
                                    ? ` ${resp.englishTranslation}`
                                    : resp.textAnswer
                                      ? ` ${resp.textAnswer}`
                                      : ''}
                                </div>
                                {resp.originalTranscript &&
                                  resp.englishTranslation &&
                                  resp.originalTranscript.trim() !== resp.englishTranslation.trim() && (
                                    <div className="text-[12px] text-[#303653] border-t border-[#CBEAD7] pt-1">
                                      <strong>
                                        {t('responses.originalTranscript', {
                                          language: resp.detectedLanguage || t('responses.spoken'),
                                        })}
                                      </strong>{' '}
                                      {resp.originalTranscript}
                                    </div>
                                  )}
                              </div>
                            ) : (
                              <div className="text-[12.5px] text-[#66708f] italic">
                                {t('responses.noAnswer')}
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
                    {t('responses.featurePriorities')}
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
                              {t('responses.aiSuggested', { priority: priorityLabel(fp.suggestedPriority) })}
                              {fp.origin === 'client_added' ? ` · ${t('responses.addedByClient')}` : ''}
                            </div>
                          </div>
                          {chosen ? (
                            <Badge tone={PRIORITY_BADGE[chosen].tone}>
                              {t('responses.clientPriority', { priority: priorityLabel(chosen) })}
                            </Badge>
                          ) : (
                            <Badge tone="neutral">{t('responses.pendingClient')}</Badge>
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
                  {t('responses.confirmedViaQuestionnaire', { count: questionnaireReqs.length })}
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('/app/evidence')}
                  className="text-[12.5px] font-semibold text-[#171b3c] hover:text-[#171b3c] hover:underline cursor-pointer"
                >
                  {t('responses.requirementSources')}
                </button>
              </div>
              {questionnaireReqs.length === 0 ? (
                <p className="text-[13px] text-[#66708f]">
                  {t('responses.confirmedEmpty')}
                </p>
              ) : (
                <div className="space-y-2.5">
                  {questionnaireReqs.map((r) => (
                    <div
                      key={r.id}
                      className="rounded-lg bg-[#EAF7F0] border border-[#BCE6CE] p-3 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13.5px] font-semibold text-[#171b3c]">
                          {r.title}
                        </span>
                        <Badge tone="success">
                          {tx(`responses.scope_${r.scopeBucket}`, r.scopeBucket.replace('_', ' '))}
                        </Badge>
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
                  {t('responses.remainingQuestions', { count: remainingQuestions.length })}
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('/app/questions')}
                  className="text-[12.5px] font-semibold text-[#171b3c] hover:text-[#171b3c] hover:underline cursor-pointer"
                >
                  {t('responses.openQuestionsLink')}
                </button>
              </div>
              {remainingQuestions.length === 0 ? (
                <p className="text-[13px] text-[#117A40]">
                  {t('responses.allAnswered')}
                </p>
              ) : (
                <div className="space-y-2">
                  {remainingQuestions.map((q) => (
                    <div
                      key={q.id}
                      className="rounded-lg bg-[#eef1ff]/75 border border-[#e6e9f7] p-3 text-[13px] text-[#171b3c]"
                    >
                      <span className="font-semibold text-[#171b3c]">
                        [
                        {(IMPACT_LEVEL_KEYS[q.priority]
                          ? t(IMPACT_LEVEL_KEYS[q.priority])
                          : q.priority
                        ).toUpperCase()}
                        ]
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
                {t('responses.auditTitle')}
              </h2>
              <div className="divide-y divide-[#e6e9f7] text-[12.5px]">
                {primaryInvitation.auditLogs?.map((log) => (
                  <div
                    key={log.id}
                    className="py-2 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-1"
                  >
                    <div className="flex items-center gap-2">
                      <Badge tone="neutral">{tx(`responses.event_${log.eventType}`, log.eventType)}</Badge>
                      <span className="text-[#171b3c]">{log.detail}</span>
                    </div>
                    <span className="text-[#66708f] font-mono text-[11.5px]">
                      {tx(`responses.actor_${log.actor}`, log.actor)} · {formatDate(log.createdAt)}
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
