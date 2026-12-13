import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  HelpCircle,
  Mic,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';
import { GenerateQuestionnaireModal } from '../components/portal/GenerateQuestionnaireModal';
import {
  VoiceRecorderControl,
  type VoiceTranscriptionResult,
} from '../components/voice/VoiceRecorderControl';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { ImpactBadge } from '../components/ui/StatusBadge';
import { useBriefStore } from '../hooks/briefContext';
import {
  approveFreelancerVoiceQuestionsApi,
  extractFreelancerVoiceQuestionsApi,
} from '../services/api';
import type { ImpactLevel, ProjectBrief, VoiceQuestionSuggestion } from '../types/brief';
import { useI18n, type TranslationKey } from '../i18n';

type QuestionFilter = 'all' | 'pending' | 'sent' | 'answered';

const PRIORITY_RANK = { high: 0, medium: 1, low: 2 } as const;

const PRIORITY_LEVEL_KEYS: Record<ImpactLevel, TranslationKey> = {
  high: 'common.levelHigh',
  medium: 'common.levelMedium',
  low: 'common.levelLow',
};

const QUESTION_STATUS_KEYS: Record<ProjectBrief['questions'][number]['status'], TranslationKey> = {
  pending: 'common.statusPending',
  sent: 'questions.statusSent',
  answered: 'questions.statusAnswered',
};

export function ClientQuestionsPage() {
  const { activeBrief } = useBriefStore();
  if (!activeBrief) return null;
  return <ClientQuestionsInner activeBrief={activeBrief} />;
}

function ClientQuestionsInner({ activeBrief }: { activeBrief: ProjectBrief }) {
  const { answerQuestion, markQuestionSent, addQuestion, refreshBriefs, showToast } = useBriefStore();
  const { t } = useI18n();
  const [filter, setFilter] = useState<QuestionFilter>('all');
  const [answerInputs, setAnswerInputs] = useState<Record<string, string>>({});
  const [showAdd, setShowAdd] = useState(false);
  const [showVoiceStudio, setShowVoiceStudio] = useState(false);
  const [showPortalModal, setShowPortalModal] = useState(false);

  // Voice-to-Questionnaire Studio state (drafts stay local until explicitly approved)
  const [voiceOriginal, setVoiceOriginal] = useState('');
  const [voiceTranslation, setVoiceTranslation] = useState('');
  const [voiceLang, setVoiceLang] = useState<string | null>(null);
  const [voiceConfidence, setVoiceConfidence] = useState<'clear' | 'unclear' | null>(null);
  const [voiceConfReason, setVoiceConfReason] = useState<string | null>(null);
  const [proposedQuestions, setProposedQuestions] = useState<VoiceQuestionSuggestion[]>([]);
  const [savingVoiceQuestions, setSavingVoiceQuestions] = useState(false);

  const [newQuestion, setNewQuestion] = useState('');
  const [newWhy, setNewWhy] = useState('');
  const [newTargetReq, setNewTargetReq] = useState('');
  const [newPriority, setNewPriority] = useState<ImpactLevel>('high');

  const sortedQuestions = useMemo(() => {
    return [...activeBrief.questions]
      .filter((q) => filter === 'all' || q.status === filter)
      .sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);
  }, [activeBrief.questions, filter]);

  const handleCopyAllPending = async () => {
    const pending = activeBrief.questions
      .filter((q) => q.status !== 'answered')
      .sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);

    if (pending.length === 0) {
      showToast(t('questions.allAnsweredToast'), 'info');
      return;
    }

    const text = [
      t('questions.emailGreeting', { client: activeBrief.clientName }),
      ``,
      t('questions.emailIntro', { project: activeBrief.name, count: pending.length }),
      ``,
      ...pending.map(
        (q, idx) =>
          `${idx + 1}. [${(PRIORITY_LEVEL_KEYS[q.priority] ? t(PRIORITY_LEVEL_KEYS[q.priority]) : q.priority).toUpperCase()}] ${q.question}${
            q.suggestedChoices.length > 0
              ? `\n   ${t('questions.emailOptions', { options: q.suggestedChoices.join(' | ') })}`
              : ''
          }`
      ),
      ``,
      t('questions.emailThanks'),
    ].join('\n');

    try {
      await navigator.clipboard.writeText(text);
      showToast(t('questions.copiedToast', { count: pending.length }), 'success');
    } catch {
      showToast(t('questions.copyFailedToast'), 'warning');
    }
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQuestion.trim()) return;
    await addQuestion(activeBrief.id, {
      question: newQuestion.trim(),
      whyItMatters: newWhy.trim() || 'Helps confirm project scope before starting work.', // i18n-ignore -- persisted default stored with the question
      affectedRequirement: newTargetReq.trim() || 'General Project Scope', // i18n-ignore -- persisted default stored with the question
      priority: newPriority,
      suggestedChoices: [],
      status: 'pending',
    });
    setNewQuestion('');
    setNewWhy('');
    setNewTargetReq('');
    setShowAdd(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold text-[#171b3c]">{t('questions.title')}</h1>
          <p className="text-[14px] text-[#66708f] mt-1">
            {t('questions.subtitle', { project: activeBrief.name })}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Copy className="h-4 w-4 text-[#171b3c]" />}
            onClick={() => void handleCopyAllPending()}
          >
            {t('questions.copyPendingEmail')}
          </Button>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Send className="h-4 w-4 text-[#c8c4f5]" />}
            onClick={() => setShowPortalModal(true)}
          >
            {t('questions.generateQuestionnaire')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Mic className="h-4 w-4 text-[#171b3c]" />}
            onClick={() => setShowVoiceStudio((v) => !v)}
          >
            {showVoiceStudio ? t('questions.hideVoiceStudio') : t('questions.speakQuestions')}
          </Button>
          <Button
            variant="lime"
            size="sm"
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={() => setShowAdd((v) => !v)}
          >
            {t('questions.addQuestion')}
          </Button>
        </div>
      </div>

      {showVoiceStudio && (
        <Card padding="lg" className="!border-[#7769d8]/40 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-[16px] font-semibold text-[#171b3c]">
                  {t('questions.voiceStudioTitle')}
                </h2>
                <Badge tone="neutral">{t('questions.reviewRequiredBadge')}</Badge>
              </div>
              <p className="text-[12.5px] text-[#66708f] mt-0.5">
                {t('questions.voiceStudioHint')}
              </p>
            </div>
          </div>

          <VoiceRecorderControl
            preferredLanguage="en"
            originalTranscript={voiceOriginal}
            englishTranslation={voiceTranslation}
            detectedLanguage={voiceLang}
            transcriptConfidence={voiceConfidence}
            confidenceReason={voiceConfReason}
            placeholder={t('questions.voicePlaceholder')}
            onTranscribeAudio={async ({ audioBase64, mimeType, durationSeconds }) => {
              const res = await extractFreelancerVoiceQuestionsApi(activeBrief.id, {
                audioBase64,
                mimeType,
                durationSeconds,
                preferredLanguage: 'auto',
              });
              setVoiceOriginal(res.originalTranscript);
              setVoiceTranslation(res.englishTranslation);
              setVoiceLang(res.detectedLanguage);
              setVoiceConfidence(res.transcriptConfidence);
              setVoiceConfReason(res.confidenceReason ?? null);
              setProposedQuestions(res.proposedQuestions);
              return {
                originalTranscript: res.originalTranscript,
                englishTranslation: res.englishTranslation,
                detectedLanguage: res.detectedLanguage,
                transcriptConfidence: res.transcriptConfidence,
                confidenceReason: res.confidenceReason,
                userEditedTranscript: false,
              } satisfies VoiceTranscriptionResult;
            }}
            onAnalyzeText={async (transcriptOverride) => {
              const res = await extractFreelancerVoiceQuestionsApi(activeBrief.id, {
                transcriptOverride,
                preferredLanguage: 'auto',
              });
              setVoiceOriginal(res.originalTranscript);
              setVoiceTranslation(res.englishTranslation);
              setVoiceLang(res.detectedLanguage);
              setVoiceConfidence(res.transcriptConfidence);
              setVoiceConfReason(res.confidenceReason ?? null);
              setProposedQuestions(res.proposedQuestions);
              return {
                originalTranscript: res.originalTranscript,
                englishTranslation: res.englishTranslation,
                detectedLanguage: res.detectedLanguage,
                transcriptConfidence: res.transcriptConfidence,
                confidenceReason: res.confidenceReason,
                userEditedTranscript: true,
              } satisfies VoiceTranscriptionResult;
            }}
            onChangeTranscript={({ originalTranscript, englishTranslation }) => {
              setVoiceOriginal(originalTranscript);
              setVoiceTranslation(englishTranslation);
            }}
          />

          {proposedQuestions.length > 0 && (
            <div className="space-y-3 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-[13.5px] font-semibold text-[#171b3c]">
                  {t('questions.proposedHeading', {
                    approved: proposedQuestions.filter((q) => q.approved).length,
                    total: proposedQuestions.length,
                  })}
                </h3>
                <Button
                  type="button"
                  variant="lime"
                  size="sm"
                  disabled={
                    savingVoiceQuestions ||
                    proposedQuestions.filter((q) => q.approved && q.question.trim().length >= 5).length === 0
                  }
                  onClick={async () => {
                    const approvedItems = proposedQuestions.filter(
                      (q) => q.approved && q.question.trim().length >= 5
                    );
                    if (approvedItems.length === 0) return;
                    setSavingVoiceQuestions(true);
                    try {
                      await approveFreelancerVoiceQuestionsApi(activeBrief.id, {
                        voiceTranscript: voiceOriginal.trim() || voiceTranslation.trim(),
                        questions: approvedItems.map((q) => ({
                          question: q.question.trim(),
                          whyItMatters: q.whyItMatters.trim() || 'Clarifies scope from freelancer voice note.', // i18n-ignore -- persisted default
                          affectedRequirement: q.affectedRequirement.trim() || 'General Scope', // i18n-ignore -- persisted default
                          priority: q.priority,
                          suggestedChoices: q.suggestedChoices,
                          voiceTranscript: voiceOriginal.trim() || voiceTranslation.trim(),
                          sourceMode: 'voice_approved',
                        })),
                      });
                      await refreshBriefs();
                      showToast(t('questions.addedVoiceToast', { count: approvedItems.length }), 'success');
                      setProposedQuestions([]);
                      setVoiceOriginal('');
                      setVoiceTranslation('');
                      setShowVoiceStudio(false);
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : t('questions.saveApprovedFailed'), 'error');
                    } finally {
                      setSavingVoiceQuestions(false);
                    }
                  }}
                >
                  {savingVoiceQuestions ? t('common.saving') : t('questions.saveApproved')}
                </Button>
              </div>

              <div className="space-y-2.5">
                {proposedQuestions.map((pq) => (
                  <div
                    key={pq.id}
                    className={`rounded-lg border p-3 space-y-2 ${
                      pq.approved ? 'border-[#7769d8]/45 bg-white' : 'border-[#e6e9f7] bg-[#eef1ff]/75 opacity-70'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-2 text-[12.5px] font-semibold text-[#171b3c] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={pq.approved}
                          onChange={(e) =>
                            setProposedQuestions((prev) =>
                              prev.map((item) =>
                                item.id === pq.id ? { ...item, approved: e.target.checked } : item
                              )
                            )
                          }
                          className="accent-[#7769d8]"
                        />
                        <span>{t('questions.approveForQuestionnaire')}</span>
                      </label>
                      <div className="flex items-center gap-2">
                        <select
                          value={pq.priority}
                          onChange={(e) =>
                            setProposedQuestions((prev) =>
                              prev.map((item) =>
                                item.id === pq.id
                                  ? { ...item, priority: e.target.value as ImpactLevel }
                                  : item
                              )
                            )
                          }
                          className="h-7 px-2 rounded-lg border border-[#d5daf0] bg-white text-[12px] text-[#171b3c]"
                        >
                          <option value="high">{t('questions.priorityHigh')}</option>
                          <option value="medium">{t('questions.priorityMedium')}</option>
                          <option value="low">{t('questions.priorityLow')}</option>
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            setProposedQuestions((prev) => prev.filter((item) => item.id !== pq.id))
                          }
                          className="p-1 text-[#66708f] hover:text-[#D9534F] cursor-pointer"
                          title={t('questions.removeSuggestion')}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <input
                      type="text"
                      value={pq.question}
                      onChange={(e) =>
                        setProposedQuestions((prev) =>
                          prev.map((item) =>
                            item.id === pq.id ? { ...item, question: e.target.value } : item
                          )
                        )
                      }
                      className="w-full h-9 px-3 rounded-lg border border-[#d5daf0] bg-white text-[13.5px] font-medium text-[#171b3c] focus:outline-none focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={pq.affectedRequirement}
                        onChange={(e) =>
                          setProposedQuestions((prev) =>
                            prev.map((item) =>
                              item.id === pq.id
                                ? { ...item, affectedRequirement: e.target.value }
                                : item
                            )
                          )
                        }
                        placeholder={t('questions.affectedRequirementPlaceholder')}
                        className="h-8 px-2.5 rounded-lg border border-[#d5daf0] bg-white text-[12px] text-[#171b3c]"
                      />
                      <input
                        type="text"
                        value={pq.suggestedChoices.join(', ')}
                        onChange={(e) =>
                          setProposedQuestions((prev) =>
                            prev.map((item) =>
                              item.id === pq.id
                                ? {
                                    ...item,
                                    suggestedChoices: e.target.value
                                      .split(',')
                                      .map((s) => s.trim())
                                      .filter(Boolean),
                                  }
                                : item
                            )
                          )
                        }
                        placeholder={t('questions.choicesPlaceholder')}
                        className="h-8 px-2.5 rounded-lg border border-[#d5daf0] bg-white text-[12px] text-[#171b3c]"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      )}

      {showAdd && (
        <Card padding="md" className="!border-[#7769d8]/45">
          <form onSubmit={handleAddSubmit} className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                type="text"
                value={newTargetReq}
                onChange={(e) => setNewTargetReq(e.target.value)}
                placeholder={t('questions.affectedAreaPlaceholder')}
                className="h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
              />
              <select
                value={newPriority}
                onChange={(e) => setNewPriority(e.target.value as ImpactLevel)}
                className="h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
              >
                <option value="high">{t('questions.priorityHighBlocking')}</option>
                <option value="medium">{t('questions.priorityMediumOption')}</option>
                <option value="low">{t('questions.priorityLowOption')}</option>
              </select>
            </div>
            <input
              type="text"
              value={newQuestion}
              onChange={(e) => setNewQuestion(e.target.value)}
              placeholder={t('questions.questionPlaceholder')}
              className="w-full h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13.5px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
              required
            />
            <input
              type="text"
              value={newWhy}
              onChange={(e) => setNewWhy(e.target.value)}
              placeholder={t('questions.whyPlaceholder')}
              className="w-full h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setShowAdd(false)}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" variant="primary" size="sm">
                {t('questions.addQuestion')}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'all', label: t('questions.filterAll', { count: activeBrief.questions.length }) },
            {
              id: 'pending',
              label: t('questions.filterPending', {
                count: activeBrief.questions.filter((q) => q.status === 'pending').length,
              }),
            },
            {
              id: 'sent',
              label: t('questions.filterSent', {
                count: activeBrief.questions.filter((q) => q.status === 'sent').length,
              }),
            },
            {
              id: 'answered',
              label: t('questions.filterAnswered', {
                count: activeBrief.questions.filter((q) => q.status === 'answered').length,
              }),
            },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`br-glass-btn px-3 py-1.5 rounded-lg text-[12.5px] font-medium cursor-pointer ${
              filter === tab.id
                ? 'bg-[#20254b] text-white'
                : 'bg-white border border-[#e6e9f7] text-[#303653] hover:bg-white hover:text-[#171b3c]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Question Cards */}
      {sortedQuestions.length === 0 ? (
        <EmptyState
          icon={<HelpCircle className="h-5 w-5" />}
          title={t('questions.emptyTitle')}
          description={t('questions.emptyDescription')}
        />
      ) : (
        <div className="space-y-4">
          {sortedQuestions.map((q, idx) => (
            <Card key={q.id} padding="md" className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="h-6 w-6 rounded-lg bg-[#20254b] text-white text-[12px] font-semibold flex items-center justify-center tabular-nums">
                    {idx + 1}
                  </span>
                  <ImpactBadge level={q.priority} />
                  <Badge
                    tone={
                      q.status === 'answered'
                        ? 'success'
                        : q.status === 'sent'
                        ? 'warning'
                        : 'neutral'
                    }
                    dot
                  >
                    {QUESTION_STATUS_KEYS[q.status]
                      ? t(QUESTION_STATUS_KEYS[q.status])
                      : q.status.charAt(0).toUpperCase() + q.status.slice(1)}
                  </Badge>
                  <span className="text-[12px] text-[#66708f]">
                    {t('questions.impacts')} <strong className="text-[#171b3c]">{q.affectedRequirement}</strong>
                  </span>
                  {q.sourceMode === 'voice_approved' && (
                    <Badge tone="neutral">{t('questions.voiceApproved')}</Badge>
                  )}
                </div>

                {q.status === 'pending' && (
                  <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={<Send className="h-3.5 w-3.5" />}
                    onClick={() => void markQuestionSent(activeBrief.id, q.id)}
                  >
                    {t('questions.markSent')}
                  </Button>
                )}
              </div>

              <h3 className="text-[16px] font-semibold text-[#171b3c] leading-snug">
                {q.question}
              </h3>

              <p className="text-[13px] text-[#303653]">
                <strong className="text-[#171b3c]">{t('questions.whyItMatters')} </strong>
                {q.whyItMatters}
              </p>

              {q.suggestedChoices.length > 0 && q.status !== 'answered' && (
                <div className="space-y-1.5">
                  <div className="text-[11.5px] font-semibold uppercase tracking-wider text-[#66708f]">
                    {t('questions.suggestedChoicesHeading')}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {q.suggestedChoices.map((choice) => (
                      <button
                        key={choice}
                        type="button"
                        onClick={() =>
                          setAnswerInputs((prev) => ({ ...prev, [q.id]: choice }))
                        }
                        className="br-glass-btn px-3 py-1.5 rounded-lg bg-white hover:bg-white border border-[#d5daf0] hover:border-[#8e82e9] text-[12.5px] text-[#171b3c] cursor-pointer"
                      >
                        {choice}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {q.status === 'answered' && q.confirmedAnswer ? (
                <div className="rounded-lg bg-[#EAF7F0] border border-[#BCE6CE] px-3.5 py-2.5 flex items-start gap-2 text-[13px] text-[#117A40]">
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold">{t('questions.confirmedAnswer')} </span>
                    {q.confirmedAnswer}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-[#e6e9f7]">
                  <input
                    type="text"
                    value={answerInputs[q.id] ?? ''}
                    onChange={(e) =>
                      setAnswerInputs((prev) => ({ ...prev, [q.id]: e.target.value }))
                    }
                    placeholder={t('questions.answerPlaceholder')}
                    className="flex-1 h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                  />
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={!(answerInputs[q.id] ?? '').trim()}
                    onClick={() => {
                      const val = (answerInputs[q.id] ?? '').trim();
                      if (val) void answerQuestion(activeBrief.id, q.id, val);
                    }}
                  >
                    {t('questions.saveAnswer')}
                  </Button>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      <GenerateQuestionnaireModal
        brief={activeBrief}
        isOpen={showPortalModal}
        onClose={() => setShowPortalModal(false)}
      />
    </div>
  );
}
