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

type QuestionFilter = 'all' | 'pending' | 'sent' | 'answered';

const PRIORITY_RANK = { high: 0, medium: 1, low: 2 } as const;

export function ClientQuestionsPage() {
  const { activeBrief } = useBriefStore();
  if (!activeBrief) return null;
  return <ClientQuestionsInner activeBrief={activeBrief} />;
}

function ClientQuestionsInner({ activeBrief }: { activeBrief: ProjectBrief }) {
  const { answerQuestion, markQuestionSent, addQuestion, refreshBriefs, showToast } = useBriefStore();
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
      showToast('All questions are already answered!', 'info');
      return;
    }

    const text = [
      `Hi ${activeBrief.clientName} team,`,
      ``,
      `Before we finalize the technical scope for ${activeBrief.name}, could you confirm the following ${pending.length} items?`,
      ``,
      ...pending.map(
        (q, idx) =>
          `${idx + 1}. [${q.priority.toUpperCase()}] ${q.question}${
            q.suggestedChoices.length > 0
              ? `\n   Options: ${q.suggestedChoices.join(' | ')}`
              : ''
          }`
      ),
      ``,
      `Thanks!`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(text);
      showToast(`Copied ${pending.length} prioritized questions to clipboard.`, 'success');
    } catch {
      showToast('Unable to copy automatically — please copy manually.', 'warning');
    }
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQuestion.trim()) return;
    await addQuestion(activeBrief.id, {
      question: newQuestion.trim(),
      whyItMatters: newWhy.trim() || 'Helps confirm project scope before starting work.',
      affectedRequirement: newTargetReq.trim() || 'General Project Scope',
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
          <h1 className="text-[26px] font-semibold text-[#171b3c]">Questions for Client</h1>
          <p className="text-[14px] text-[#66708f] mt-1">
            Clear, prioritized questions based on missing details and open items in {activeBrief.name}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Copy className="h-4 w-4 text-[#7769d8]" />}
            onClick={() => void handleCopyAllPending()}
          >
            Copy Pending Email
          </Button>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Send className="h-4 w-4 text-[#b5aeff]" />}
            onClick={() => setShowPortalModal(true)}
          >
            Generate Client Questionnaire
          </Button>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Mic className="h-4 w-4 text-[#7769d8]" />}
            onClick={() => setShowVoiceStudio((v) => !v)}
          >
            {showVoiceStudio ? 'Hide Voice Studio' : 'Speak Questions'}
          </Button>
          <Button
            variant="lime"
            size="sm"
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={() => setShowAdd((v) => !v)}
          >
            Add Question
          </Button>
        </div>
      </div>

      {showVoiceStudio && (
        <Card padding="lg" className="!border-[#7769d8]/40 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-[16px] font-semibold text-[#171b3c]">
                  Freelancer Voice-to-Questionnaire Studio
                </h2>
                <Badge tone="neutral">Review Required Before Sending</Badge>
              </div>
              <p className="text-[12.5px] text-[#66708f] mt-0.5">
                Speak naturally (e.g., &ldquo;Ask whether they need Google login, guest checkout, and order tracking&rdquo;).
                Review, edit, remove, and explicitly approve proposed questions below before adding them.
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
            placeholder="Speak or type what you want to ask the client (English, Hindi, Marathi, or mixed speech)..."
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
                  Proposed Questions ({proposedQuestions.filter((q) => q.approved).length} of {proposedQuestions.length} approved)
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
                          whyItMatters: q.whyItMatters.trim() || 'Clarifies scope from freelancer voice note.',
                          affectedRequirement: q.affectedRequirement.trim() || 'General Scope',
                          priority: q.priority,
                          suggestedChoices: q.suggestedChoices,
                          voiceTranscript: voiceOriginal.trim() || voiceTranslation.trim(),
                          sourceMode: 'voice_approved',
                        })),
                      });
                      await refreshBriefs();
                      showToast(`Added ${approvedItems.length} approved voice questions.`, 'success');
                      setProposedQuestions([]);
                      setVoiceOriginal('');
                      setVoiceTranslation('');
                      setShowVoiceStudio(false);
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : 'Failed to save approved questions.', 'error');
                    } finally {
                      setSavingVoiceQuestions(false);
                    }
                  }}
                >
                  {savingVoiceQuestions ? 'Saving...' : 'Save Approved Questions'}
                </Button>
              </div>

              <div className="space-y-2.5">
                {proposedQuestions.map((pq) => (
                  <div
                    key={pq.id}
                    className={`rounded-xl border p-3 space-y-2 ${
                      pq.approved ? 'border-[#7769d8]/45 bg-white/85' : 'border-[#e6e9f7] bg-[#f4f6ff]/60 opacity-70'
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
                        <span>Approve for Questionnaire</span>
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
                          className="h-7 px-2 rounded-lg border border-[#d6dbf3] bg-white text-[12px] text-[#171b3c]"
                        >
                          <option value="high">High priority</option>
                          <option value="medium">Medium priority</option>
                          <option value="low">Low priority</option>
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            setProposedQuestions((prev) => prev.filter((item) => item.id !== pq.id))
                          }
                          className="p-1 text-[#66708f] hover:text-[#D9534F] cursor-pointer"
                          title="Remove suggestion"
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
                      className="w-full h-9 px-3 rounded-xl border border-[#d6dbf3] bg-white text-[13.5px] font-medium text-[#171b3c] focus:outline-none focus:border-[#7769d8]"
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
                        placeholder="Affected requirement"
                        className="h-8 px-2.5 rounded-lg border border-[#d6dbf3] bg-white text-[12px] text-[#171b3c]"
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
                        placeholder="Comma-separated choices"
                        className="h-8 px-2.5 rounded-lg border border-[#d6dbf3] bg-white text-[12px] text-[#171b3c]"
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
                placeholder="Affected requirement or area"
                className="h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
              />
              <select
                value={newPriority}
                onChange={(e) => setNewPriority(e.target.value as ImpactLevel)}
                className="h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
              >
                <option value="high">High Priority (Blocking)</option>
                <option value="medium">Medium Priority</option>
                <option value="low">Low Priority</option>
              </select>
            </div>
            <input
              type="text"
              value={newQuestion}
              onChange={(e) => setNewQuestion(e.target.value)}
              placeholder="Write the exact question to ask the client..."
              className="w-full h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13.5px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
              required
            />
            <input
              type="text"
              value={newWhy}
              onChange={(e) => setNewWhy(e.target.value)}
              placeholder="Why this matters for engineering / timeline..."
              className="w-full h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setShowAdd(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm">
                Add Question
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'all', label: `All (${activeBrief.questions.length})` },
            {
              id: 'pending',
              label: `Pending (${activeBrief.questions.filter((q) => q.status === 'pending').length})`,
            },
            {
              id: 'sent',
              label: `Sent (${activeBrief.questions.filter((q) => q.status === 'sent').length})`,
            },
            {
              id: 'answered',
              label: `Answered (${activeBrief.questions.filter((q) => q.status === 'answered').length})`,
            },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`br-glass-btn px-3 py-1.5 rounded-xl text-[12.5px] font-medium cursor-pointer ${
              filter === tab.id
                ? 'bg-gradient-to-r from-[#26264f] to-[#5148a9] text-white shadow-[0_6px_16px_rgba(81,72,169,0.22)]'
                : 'bg-white/65 border border-white/90 text-[#414b70] hover:bg-white hover:text-[#171b3c] shadow-[0_2px_10px_rgba(76,91,150,0.05)]'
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
          title="No questions in this view"
          description="Either all questions have been answered or none match this filter."
        />
      ) : (
        <div className="space-y-4">
          {sortedQuestions.map((q, idx) => (
            <Card key={q.id} padding="md" className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="h-6 w-6 rounded-lg bg-gradient-to-br from-[#26264f] to-[#5148a9] text-white text-[12px] font-semibold flex items-center justify-center tabular-nums shadow-[0_3px_8px_rgba(81,72,169,0.22)]">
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
                    {q.status.charAt(0).toUpperCase() + q.status.slice(1)}
                  </Badge>
                  <span className="text-[12px] text-[#66708f]">
                    Impacts: <strong className="text-[#171b3c]">{q.affectedRequirement}</strong>
                  </span>
                  {q.sourceMode === 'voice_approved' && (
                    <Badge tone="neutral">Voice-Approved</Badge>
                  )}
                </div>

                {q.status === 'pending' && (
                  <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={<Send className="h-3.5 w-3.5" />}
                    onClick={() => void markQuestionSent(activeBrief.id, q.id)}
                  >
                    Mark Sent
                  </Button>
                )}
              </div>

              <h3 className="text-[16px] font-semibold text-[#171b3c] leading-snug">
                {q.question}
              </h3>

              <p className="text-[13px] text-[#414b70]">
                <strong className="text-[#171b3c]">Why it matters: </strong>
                {q.whyItMatters}
              </p>

              {q.suggestedChoices.length > 0 && q.status !== 'answered' && (
                <div className="space-y-1.5">
                  <div className="text-[11.5px] font-semibold uppercase tracking-wider text-[#66708f]">
                    Suggested Client Choices (click to pre-fill answer)
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {q.suggestedChoices.map((choice) => (
                      <button
                        key={choice}
                        type="button"
                        onClick={() =>
                          setAnswerInputs((prev) => ({ ...prev, [q.id]: choice }))
                        }
                        className="br-glass-btn px-3 py-1.5 rounded-xl bg-white/75 hover:bg-white border border-[#d6dbf3] hover:border-[#8e82e9] text-[12.5px] text-[#171b3c] shadow-[0_2px_8px_rgba(76,91,150,0.05)] cursor-pointer"
                      >
                        {choice}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {q.status === 'answered' && q.confirmedAnswer ? (
                <div className="rounded-xl bg-[#EAF7F0] border border-[#BCE6CE] px-3.5 py-2.5 flex items-start gap-2 text-[13px] text-[#117A40]">
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold">Confirmed Client Answer: </span>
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
                    placeholder="Record client's confirmed answer..."
                    className="flex-1 h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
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
                    Save Answer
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
