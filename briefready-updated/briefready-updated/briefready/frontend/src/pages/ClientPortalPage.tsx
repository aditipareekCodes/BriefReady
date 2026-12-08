import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookmarkCheck,
  Calendar,
  Check,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Languages,
  Loader2,
  Lock,
  MailCheck,
  MessageSquare,
  Plus,
  Sparkles,
  Video,
} from 'lucide-react';
import { BlueprintPrototypeViewer } from '../components/blueprint/BlueprintPrototypeViewer';
import { VoiceRecorderControl } from '../components/voice/VoiceRecorderControl';
import { Badge } from '../components/ui/Badge';
import { BrandLogo } from '../components/ui/BrandLogo';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { PORTAL_STRINGS, SUPPORTED_LANGUAGE_OPTIONS } from '../i18n/portalStrings';
import {
  evaluateConversationalNextApi,
  fetchClientPortalBlueprintApi,
  getClientPortalMetadataApi,
  requestPortalOtpApi,
  saveClientPortalBlueprintDraftApi,
  saveClientPortalDraftApi,
  submitClientPortalApi,
  transcribeClientVoiceAnswerApi,
  verifyClientPortalApi,
} from '../services/api';
import type {
  BudgetFlexibility,
  BudgetPreference,
  ClientBlueprintFeedbackItemInput,
  ClientBlueprintPayload,
  ClientPortalMetadata,
  ClientPortalQuestionnairePayload,
  ClientPortalSubmitResponse,
  ClientQuestionResponse,
  ConversationalNextResponse,
  FeaturePriorityChoice,
  PhasingWillingness,
  SupportedLanguage,
} from '../types/brief';

const PRIORITY_OPTIONS: Array<{ value: FeaturePriorityChoice; label: string; hint: string }> = [
  { value: 'must_have', label: 'Essential', hint: 'Needed for main launch' },
  { value: 'should_have', label: 'Important', hint: 'Include if budget allows' },
  { value: 'could_have', label: 'Nice to Have', hint: 'Optional for later' },
  { value: 'not_needed', label: 'Not Needed', hint: 'Skip this' },
  { value: 'need_more_info', label: 'Need More Info', hint: 'Let’s discuss' },
];

const BUDGET_RANGES = [
  'Under $10,000',
  '$10,000 - $20,000',
  '$20,000 - $35,000',
  '$35,000 - $60,000',
  '$60,000+',
  'Not sure yet',
];

const TIMELINE_OPTIONS = [
  '2-4 weeks (Urgent MVP)',
  '1-2 months',
  '2-3 months',
  '3-6 months',
  'Flexible / Not sure yet',
];

export function ClientPortalPage() {
  const { token = '' } = useParams<{ token: string }>();

  const [meta, setMeta] = useState<ClientPortalMetadata | null>(null);
  const [loadingMeta, setLoadingMeta] = useState(true);
  const [fatalError, setFatalError] = useState<string | null>(null);

  // Verification gate state
  const [accessCode, setAccessCode] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpNotice, setOtpNotice] = useState<string | null>(null);
  const [simulatedOtp, setSimulatedOtp] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  // Verified questionnaire & optional blueprint payload
  const [payload, setPayload] = useState<ClientPortalQuestionnairePayload | null>(null);
  const [blueprintPayload, setBlueprintPayload] = useState<ClientBlueprintPayload | null>(null);
  const [blueprintFeedback, setBlueprintFeedback] = useState<ClientBlueprintFeedbackItemInput[]>([]);
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);

  // Answers state
  const [preferredLanguage, setPreferredLanguage] = useState<SupportedLanguage>('en');
  const [conversationalMode, setConversationalMode] = useState(false);
  const [convIndex, setConvIndex] = useState(0);
  const [convChecking, setConvChecking] = useState(false);
  const [convFollowUp, setConvFollowUp] = useState<ConversationalNextResponse | null>(null);
  const [convFollowUpCounts, setConvFollowUpCounts] = useState<Record<string, number>>({});
  const [voiceReasons, setVoiceReasons] = useState<Record<string, string | null>>({});

  const [responses, setResponses] = useState<Record<string, ClientQuestionResponse>>({});
  const [memoryChoices, setMemoryChoices] = useState<
    Record<string, { decision: 'applied' | 'declined'; overrideValue?: string | null }>
  >({});
  const [priorities, setPriorities] = useState<Record<string, FeaturePriorityChoice>>({});
  const [additionalFeatures, setAdditionalFeatures] = useState<
    Array<{ featureTitle: string; featureDescription: string; clientPriority: FeaturePriorityChoice }>
  >([]);
  const [newFeatureTitle, setNewFeatureTitle] = useState('');
  const [newFeatureDesc, setNewFeatureDesc] = useState('');

  const [budget, setBudget] = useState<BudgetPreference>({
    approximateBudget: '$10,000 - $20,000',
    budgetFlexibility: 'somewhat_flexible',
    preferredTimeline: '1-2 months',
    willingToPhase: 'open_to_it',
    essentialOverOptional: 'yes',
    additionalNotes: '',
  });

  const [submitting, setSubmitting] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [draftSavedMsg, setDraftSavedMsg] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedResult, setSubmittedResult] = useState<ClientPortalSubmitResponse | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoadingMeta(true);
      setFatalError(null);
      try {
        const m = await getClientPortalMetadataApi(token);
        if (active) setMeta(m);
      } catch (err) {
        if (active) {
          setFatalError(
            err instanceof Error
              ? err.message
              : 'This project invitation link is invalid or unavailable.'
          );
        }
      } finally {
        if (active) setLoadingMeta(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [token]);

  const handleRequestOtp = async () => {
    setVerifyError(null);
    try {
      const res = await requestPortalOtpApi(token);
      setOtpNotice(res.message);
      if (res.simulatedOtpPreview) {
        setSimulatedOtp(res.simulatedOtpPreview);
      }
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : 'Unable to send verification code.');
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyError(null);
    if (!accessCode.trim()) {
      setVerifyError('Please enter your 6-character access code.');
      return;
    }
    setVerifying(true);
    try {
      const data = await verifyClientPortalApi(token, {
        accessCode: accessCode.trim().toUpperCase(),
        otpCode: otpCode.trim() || undefined,
      });
      setPayload(data);

      // Initialize defaults
      const initResp: Record<string, ClientQuestionResponse> = {};
      data.questions.forEach((q) => {
        const existing = data.existingResponses.find((r) => r.questionId === q.id);
        initResp[q.id] = existing ?? {
          questionId: q.id,
          selectedOptions: [],
          otherText: '',
          textAnswer: '',
        };
      });
      setResponses(initResp);

      const initPrio: Record<string, FeaturePriorityChoice> = {};
      data.featurePriorities.forEach((fp) => {
        initPrio[fp.id] = fp.clientPriority ?? fp.suggestedPriority ?? 'should_have';
      });
      setPriorities(initPrio);

      if (data.returningClientMemories && data.returningClientMemories.length > 0) {
        const initMem: Record<string, { decision: 'applied' | 'declined'; overrideValue?: string | null }> = {};
        data.returningClientMemories.forEach((m) => {
          if (m.decision !== 'pending') {
            initMem[m.id] = { decision: m.decision, overrideValue: m.projectOverrideValue };
          }
        });
        setMemoryChoices(initMem);
      }

      if (data.existingBudgetPreference) {
        setBudget(data.existingBudgetPreference);
      }
      if (data.preferredLanguage) {
        setPreferredLanguage(data.preferredLanguage);
      }
      if (typeof data.conversationalMode === 'boolean') {
        setConversationalMode(data.conversationalMode);
      }

      if (meta?.includeBlueprint !== false) {
        try {
          const bp = await fetchClientPortalBlueprintApi(token, {
            accessCode: accessCode.trim().toUpperCase(),
            otpCode: otpCode.trim() || undefined,
          });
          setBlueprintPayload(bp);
          if (bp.feedbackItems.length > 0) {
            setBlueprintFeedback(
              bp.feedbackItems.map((fb) => ({
                targetType: fb.targetType,
                targetId: fb.targetId,
                screenId: fb.screenId,
                targetTitle: fb.targetTitle,
                clientAction: fb.clientAction,
                clientExplanation: fb.clientExplanation,
                proposedChange: fb.proposedChange,
                requestedRoleId: fb.requestedRoleId,
                requestedLayoutType: fb.requestedLayoutType,
              }))
            );
          }
        } catch {
          setBlueprintPayload(null);
        }
      }
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setVerifying(false);
    }
  };

  const toggleOption = (questionId: string, questionType: string, value: string) => {
    setResponses((prev) => {
      const curr = prev[questionId] ?? {
        questionId,
        selectedOptions: [],
        otherText: '',
        textAnswer: '',
      };
      if (questionType === 'single_select') {
        return {
          ...prev,
          [questionId]: { ...curr, selectedOptions: [value] },
        };
      }
      const exists = curr.selectedOptions.includes(value);
      const nextOpts = exists
        ? curr.selectedOptions.filter((v) => v !== value)
        : [...curr.selectedOptions, value];
      return {
        ...prev,
        [questionId]: { ...curr, selectedOptions: nextOpts },
      };
    });
  };

  const handleAddExtraFeature = () => {
    if (!newFeatureTitle.trim()) return;
    setAdditionalFeatures((prev) => [
      ...prev,
      {
        featureTitle: newFeatureTitle.trim(),
        featureDescription: newFeatureDesc.trim() || 'Suggested during project onboarding.',
        clientPriority: 'should_have',
      },
    ]);
    setNewFeatureTitle('');
    setNewFeatureDesc('');
  };

  const handleSaveDraft = async () => {
    if (!payload) return;
    setSavingDraft(true);
    setDraftSavedMsg(null);
    setSubmitError(null);
    try {
      const res = await saveClientPortalDraftApi(token, {
        accessCode: accessCode.trim().toUpperCase(),
        otpCode: otpCode.trim() || undefined,
        responses: Object.values(responses),
        featurePriorities: payload.featurePriorities.map((fp) => ({
          id: fp.id,
          clientPriority: priorities[fp.id] ?? fp.suggestedPriority,
        })),
        budgetPreference: budget,
        preferredLanguage,
        conversationalMode,
      });
      if (blueprintPayload) {
        await saveClientPortalBlueprintDraftApi(token, {
          accessCode: accessCode.trim().toUpperCase(),
          otpCode: otpCode.trim() || undefined,
          feedbackItems: blueprintFeedback,
        });
      }
      setDraftSavedMsg(
        `Progress saved (${res.answeredQuestions} questions${
          blueprintPayload ? ` · ${blueprintFeedback.length} blueprint reviews` : ''
        })`
      );
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to save progress.');
    } finally {
      setSavingDraft(false);
    }
  };

  const handleSubmit = async () => {
    if (!payload) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await submitClientPortalApi(token, {
        accessCode: accessCode.trim().toUpperCase(),
        otpCode: otpCode.trim() || undefined,
        responses: Object.values(responses),
        featurePriorities: payload.featurePriorities.map((fp) => ({
          id: fp.id,
          clientPriority: priorities[fp.id] ?? fp.suggestedPriority,
        })),
        additionalFeatures,
        budgetPreference: budget,
        blueprintFeedback,
        memoryDecisions: Object.entries(memoryChoices).map(([applicationId, val]) => ({
          applicationId,
          decision: val.decision,
          projectOverrideValue: val.overrideValue ?? undefined,
        })),
        preferredLanguage,
        conversationalMode,
      });
      setSubmittedResult(res);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to submit questionnaire.');
    } finally {
      setSubmitting(false);
    }
  };

  const tPortal = PORTAL_STRINGS[preferredLanguage] || PORTAL_STRINGS.en;

  const handleVoiceResultForQuestion = (
    qId: string,
    res: {
      originalTranscript: string;
      englishTranslation: string;
      detectedLanguage: string;
      transcriptConfidence: 'clear' | 'unclear';
      confidenceReason?: string | null;
      extractedRequirement?: string | null;
      matchedOptions: string[];
    },
    edited: boolean
  ) => {
    setVoiceReasons((prev) => ({ ...prev, [qId]: res.confidenceReason ?? null }));
    setResponses((prev) => {
      const curr = prev[qId] ?? {
        questionId: qId,
        selectedOptions: [],
        otherText: '',
        textAnswer: '',
      };
      const mergedOpts = res.matchedOptions.length > 0
        ? Array.from(new Set([...curr.selectedOptions, ...res.matchedOptions]))
        : curr.selectedOptions;
      return {
        ...prev,
        [qId]: {
          ...curr,
          selectedOptions: mergedOpts,
          textAnswer: res.englishTranslation || res.originalTranscript,
          inputMode: curr.selectedOptions.length > 0 || mergedOpts.length > 0 ? 'mixed' : 'voice',
          detectedLanguage: res.detectedLanguage,
          preferredLanguage,
          originalTranscript: res.originalTranscript,
          englishTranslation: res.englishTranslation,
          transcriptConfidence: res.transcriptConfidence,
          voiceExtractedRequirement: res.extractedRequirement ?? null,
          userEditedTranscript: edited,
        },
      };
    });
  };

  const handleConversationalNext = async (qId: string) => {
    if (!payload) return;
    const ans = responses[qId] ?? {
      questionId: qId,
      selectedOptions: [],
      otherText: '',
      textAnswer: '',
    };
    const qFollowCount = convFollowUpCounts[qId] ?? 0;
    setConvChecking(true);
    try {
      const check = await evaluateConversationalNextApi(token, {
        accessCode: accessCode.trim().toUpperCase(),
        otpCode: otpCode.trim() || undefined,
        currentQuestionId: qId,
        response: ans,
        preferredLanguage,
        followUpCountForQuestion: qFollowCount,
      });
      if (check.needsFollowUp && qFollowCount < 1) {
        setConvFollowUpCounts((prev) => ({ ...prev, [qId]: qFollowCount + 1 }));
        setConvFollowUp(check);
        return;
      }
      setConvFollowUp(null);
      if (convIndex + 1 < payload.questions.length) {
        setConvIndex((i) => i + 1);
      } else {
        setStep(2);
      }
    } catch {
      setConvFollowUp(null);
      if (convIndex + 1 < payload.questions.length) {
        setConvIndex((i) => i + 1);
      } else {
        setStep(2);
      }
    } finally {
      setConvChecking(false);
    }
  };

  return (
    <div className="min-h-screen br-app-bg text-[#171b3c] flex flex-col">
      {/* Simple Client Header */}
      <header className="sticky top-0 z-30 bg-white/60 backdrop-blur-xl border-b border-white/85 shadow-[0_4px_20px_rgba(76,91,150,0.04)] px-4 sm:px-8 h-16 flex items-center justify-between">
        <BrandLogo />
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 rounded-xl border border-[#d6dbf3] bg-white/75 px-2.5 py-1">
            <Languages className="h-3.5 w-3.5 text-[#7769d8]" />
            <label htmlFor="portal-language-select" className="sr-only">
              {tPortal.languageLabel}
            </label>
            <select
              id="portal-language-select"
              value={preferredLanguage}
              onChange={(e) => setPreferredLanguage(e.target.value as SupportedLanguage)}
              className="bg-transparent text-[12.5px] font-medium text-[#171b3c] focus:outline-none cursor-pointer"
            >
              {SUPPORTED_LANGUAGE_OPTIONS.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label}
                </option>
              ))}
            </select>
          </div>
          <div className="hidden sm:flex items-center gap-2 text-[12px] text-[#66708f]">
            <Lock className="h-3.5 w-3.5 text-[#18A957]" />
            <span>Private Project Onboarding</span>
          </div>
        </div>
      </header>

      <main
        className={`flex-1 px-4 py-8 sm:py-10 w-full mx-auto space-y-6 ${
          blueprintPayload && step === 4 ? 'max-w-6xl' : 'max-w-3xl'
        }`}
      >
        {loadingMeta ? (
          <Card padding="lg" className="text-center py-14 space-y-3">
            <Loader2 className="h-7 w-7 animate-spin mx-auto text-[#7769d8]" />
            <p className="text-[14px] text-[#66708f]">Loading your project onboarding portal...</p>
          </Card>
        ) : fatalError || !meta ? (
          <Card padding="lg" className="text-center py-12 space-y-3">
            <AlertTriangle className="h-8 w-8 text-[#D9534F] mx-auto" />
            <h1 className="text-[20px] font-semibold text-[#171b3c]">Invitation Unavailable</h1>
            <p className="text-[14px] text-[#66708f] max-w-md mx-auto">
              {fatalError || 'This invitation link is no longer valid.'}
            </p>
          </Card>
        ) : submittedResult ? (
          <Card padding="lg" className="text-center py-10 space-y-4">
            <div className="h-12 w-12 rounded-full bg-[#EAF7F0] text-[#18A957] flex items-center justify-center mx-auto">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <h1 className="text-[24px] font-semibold text-[#171b3c]">
              Thank you, {meta.clientName}!
            </h1>
            <p className="text-[14.5px] text-[#414b70] max-w-lg mx-auto leading-relaxed">
              {submittedResult.message}
            </p>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#eef1ff] border border-[#d6dbf3] text-[13px] text-[#171b3c]">
              <span>Project: <strong>{submittedResult.projectName}</strong></span>
              <span>·</span>
              <span>{submittedResult.answeredQuestions} questions recorded</span>
            </div>
            {submittedResult.mismatchWarnings.length > 0 && (
              <div className="text-left rounded-xl bg-[#FDF5E8] border border-[#F4D9AC] p-4 max-w-xl mx-auto space-y-1.5">
                <div className="text-[13px] font-semibold text-[#9E6814]">
                  Scope & Timeline Notes Shared With Your Team:
                </div>
                <ul className="text-[12.5px] text-[#414b70] list-disc pl-5 space-y-1">
                  {submittedResult.mismatchWarnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            )}
          </Card>
        ) : !payload ? (
          /* Access Code + Optional Email OTP Verification Gate */
          <Card padding="lg" className="space-y-5 max-w-lg mx-auto">
            <div className="space-y-1.5">
              <Badge tone="lime">Project Clarification</Badge>
              <h1 className="text-[24px] font-semibold text-[#171b3c]">{meta.projectName}</h1>
              <p className="text-[13.5px] text-[#66708f]">
                Prepared for <strong className="text-[#171b3c]">{meta.clientName}</strong>
              </p>
            </div>

            <div className="rounded-xl bg-[#f4f6ff]/80 border border-[#d6dbf3] p-3.5 text-[13.5px] text-[#414b70]">
              {meta.projectSummaryForClient}
            </div>

            {meta.status === 'used' && (
              <div className="rounded-xl bg-[#EAF7F0] border border-[#BCE6CE] p-3 text-[13px] text-[#117A40]">
                This one-time invitation has already been completed and submitted. Contact your developer if you need a new invitation link.
              </div>
            )}

            {verifyError && (
              <div className="rounded-xl bg-[#FBEEED] border border-[#F2C6C4] p-3 text-[13px] text-[#A83834]">
                {verifyError}
              </div>
            )}

            <form onSubmit={handleVerify} className="space-y-4">
              <div>
                <label className="block text-[12.5px] font-semibold text-[#171b3c] mb-1.5">
                  6-Character Access Code
                </label>
                <div className="relative">
                  <KeyRound className="h-4 w-4 text-[#7769d8] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={accessCode}
                    onChange={(e) => setAccessCode(e.target.value.toUpperCase())}
                    placeholder="e.g., A7K9P2"
                    className="w-full h-11 pl-10 pr-3 rounded-xl bg-white/80 border border-[#d6dbf3] font-mono text-[15px] tracking-widest uppercase text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                    required
                  />
                </div>
              </div>

              {meta.requireEmailOtp && !meta.otpVerified && (
                <div className="rounded-xl border border-[#d6dbf3] p-4 space-y-3 bg-[#f4f6ff]/80">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[13px] font-semibold text-[#171b3c] flex items-center gap-1.5">
                      <MailCheck className="h-4 w-4 text-[#18A957]" />
                      Email Verification ({meta.maskedEmail})
                    </div>
                    <Button type="button" size="sm" variant="secondary" onClick={() => void handleRequestOtp()}>
                      Send Code
                    </Button>
                  </div>

                  {otpNotice && (
                    <p className="text-[12px] text-[#117A40]">{otpNotice}</p>
                  )}
                  {simulatedOtp && (
                    <div className="rounded-lg bg-[#7769d8] text-white px-3 py-1.5 text-[12px] font-medium">
                      Demo Email OTP Preview: <strong className="font-mono">{simulatedOtp}</strong>
                    </div>
                  )}

                  <input
                    type="text"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    placeholder="Enter 6-digit email verification code"
                    className="w-full h-10 px-3 rounded-xl bg-white border border-[#d6dbf3] font-mono text-[14px] text-[#171b3c] focus:outline-none focus:border-[#7769d8]"
                  />
                </div>
              )}

              <Button
                type="submit"
                variant="lime"
                size="lg"
                disabled={verifying}
                className="w-full"
                rightIcon={!verifying ? <ArrowRight className="h-4 w-4" /> : undefined}
              >
                {verifying ? 'Verifying...' : 'Open Project Questions'}
              </Button>
            </form>
          </Card>
        ) : (
          /* Guided 4-Step Onboarding Wizard */
          <div className="space-y-6">
            {/* Project Banner & Progress */}
            <Card padding="md" className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h1 className="text-[20px] font-semibold text-[#171b3c]">
                    {payload.projectName}
                  </h1>
                  <p className="text-[13px] text-[#66708f]">
                    {payload.projectSummary}
                  </p>
                </div>
                <Badge tone="dark">
                  Step {step} of {blueprintPayload ? 5 : 4}
                </Badge>
              </div>

              <div className={`grid gap-2 pt-1 ${blueprintPayload ? 'grid-cols-5' : 'grid-cols-4'}`}>
                {(blueprintPayload
                  ? [
                      { n: 1 as const, label: tPortal.stepQuestions },
                      { n: 2 as const, label: tPortal.stepPriorities },
                      { n: 3 as const, label: tPortal.stepBudget },
                      { n: 4 as const, label: tPortal.stepBlueprint },
                      { n: 5 as const, label: `5. ${tPortal.stepReview}` },
                    ]
                  : [
                      { n: 1 as const, label: tPortal.stepQuestions },
                      { n: 2 as const, label: tPortal.stepPriorities },
                      { n: 3 as const, label: tPortal.stepBudget },
                      { n: 4 as const, label: `4. ${tPortal.stepReview}` },
                    ]
                ).map((s) => (
                  <button
                    key={s.n}
                    type="button"
                    onClick={() => setStep(s.n)}
                    className={`py-2 px-2 rounded-xl text-[12px] font-semibold text-center transition-all cursor-pointer ${
                      step === s.n
                        ? 'bg-gradient-to-r from-[#26264f] to-[#5148a9] text-white shadow-[0_4px_12px_rgba(81,72,169,0.22)]'
                        : step > s.n
                        ? 'bg-[#EAF7F0] text-[#117A40] border border-[#BCE6CE]'
                        : 'bg-white/65 border border-[#e6e9f7] text-[#66708f] hover:bg-white'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </Card>

            {/* Step 1: Questions (Standard Mode OR Conversational Mode) */}
            {step === 1 && (
              <div className="space-y-4">
                {/* Invited Scheduled Meetings (Client joins without Google sign-in!) */}
                {payload.scheduledMeetings && payload.scheduledMeetings.length > 0 && (
                  <Card padding="md" className="space-y-3 border-[#7769d8]/35 bg-white/85">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[14px] font-semibold text-[#171b3c]">
                        <Video className="h-4 w-4 text-[#7769d8]" />
                        <span>Scheduled Project Meetings ({payload.scheduledMeetings.length})</span>
                      </div>
                      <Badge tone="neutral">No Google Account Required to Join</Badge>
                    </div>
                    <div className="space-y-2">
                      {payload.scheduledMeetings.map((mtg) => (
                        <div
                          key={mtg.id}
                          className="rounded-xl bg-[#f4f6ff]/80 border border-[#d6dbf3] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div>
                            <div className="font-semibold text-[13.5px] text-[#171b3c]">{mtg.title}</div>
                            <div className="text-[12px] text-[#66708f] flex items-center gap-1.5 mt-0.5">
                              <Calendar className="h-3 w-3 text-[#7769d8]" />
                              <span>
                                {new Date(mtg.startTime).toLocaleString()} ({mtg.durationMinutes} min · {mtg.timezone})
                              </span>
                            </div>
                          </div>
                          {mtg.meetUrl ? (
                            <a
                              href={mtg.meetUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-xl bg-[#171b3c] px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-[#242a58] shrink-0"
                            >
                              <Video className="h-3.5 w-3.5 text-[#b5aeff]" />
                              <span>Join Google Meet</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : (
                            <Badge tone="neutral">Meet link provisioning</Badge>
                          )}
                        </div>
                      ))}
                    </div>
                  </Card>
                )}

                {/* Returning Client Preferences Confirmation */}
                {payload.returningClientMemories && payload.returningClientMemories.length > 0 && (
                  <Card padding="md" className="space-y-3 border-[#7769d8]/35 bg-white/85">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[14px] font-semibold text-[#171b3c]">
                        <BookmarkCheck className="h-4 w-4 text-[#7769d8]" />
                        <span>Welcome Back — Confirm Saved Preferences for This Project</span>
                      </div>
                      <Badge tone="warning">Your Approval Needed</Badge>
                    </div>
                    <p className="text-[12.5px] text-[#66708f]">
                      We saved these preferences from earlier projects with you. Choose which ones should apply here:
                    </p>
                    <div className="space-y-2.5">
                      {payload.returningClientMemories.map((app) => {
                        const chosen = memoryChoices[app.id]?.decision;
                        return (
                          <div
                            key={app.id}
                            className="rounded-xl bg-[#f4f6ff]/75 border border-[#d6dbf3] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                          >
                            <div className="space-y-1">
                              <div className="font-semibold text-[13.5px] text-[#171b3c]">
                                {app.memory.title}
                              </div>
                              <div className="text-[12px] text-[#414b70]">
                                Previously confirmed quote: &ldquo;{app.memory.sourceEvidence}&rdquo;
                              </div>
                              {app.conflictNote && (
                                <div className="text-[11.5px] text-[#9E6814] font-medium">
                                  {app.conflictNote}
                                </div>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  setMemoryChoices((prev) => ({
                                    ...prev,
                                    [app.id]: {
                                      decision: 'applied',
                                      overrideValue: app.projectOverrideValue,
                                    },
                                  }))
                                }
                                className={`px-3 py-1.5 rounded-lg text-[12px] font-semibold cursor-pointer border ${
                                  chosen === 'applied'
                                    ? 'bg-[#171b3c] text-white border-[#171b3c]'
                                    : 'bg-white text-[#171b3c] border-[#d6dbf3] hover:bg-[#eef1ff]'
                                }`}
                              >
                                {app.projectOverrideValue
                                  ? `Use ${app.projectOverrideValue} Here`
                                  : 'Reuse'}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setMemoryChoices((prev) => ({
                                    ...prev,
                                    [app.id]: { decision: 'declined' },
                                  }))
                                }
                                className={`px-3 py-1.5 rounded-lg text-[12px] font-semibold cursor-pointer border ${
                                  chosen === 'declined'
                                    ? 'bg-[#FBEEED] text-[#A83834] border-[#F2C6C4]'
                                    : 'bg-white text-[#66708f] border-[#d6dbf3] hover:bg-white'
                                }`}
                              >
                                Skip
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </Card>
                )}

                <Card padding="sm" className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[12.5px] text-[#414b70]">
                    <MessageSquare className="h-4 w-4 text-[#7769d8]" />
                    <span>{tPortal.modeLabel}:</span>
                    <div className="inline-flex rounded-xl border border-[#d6dbf3] bg-white/80 p-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setConversationalMode(false);
                          setConvFollowUp(null);
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[12px] font-medium cursor-pointer transition-colors ${
                          !conversationalMode ? 'bg-gradient-to-r from-[#26264f] to-[#5148a9] text-white' : 'text-[#414b70]'
                        }`}
                      >
                        {tPortal.modeStandard}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConversationalMode(true);
                          setConvFollowUp(null);
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[12px] font-medium cursor-pointer transition-colors ${
                          conversationalMode ? 'bg-gradient-to-r from-[#26264f] to-[#5148a9] text-white' : 'text-[#414b70]'
                        }`}
                      >
                        {tPortal.modeConversational}
                      </button>
                    </div>
                  </div>
                  <span className="text-[11.5px] text-[#66708f]">
                    {Object.values(responses).filter(
                      (r) =>
                        r.selectedOptions.length > 0 ||
                        Boolean(r.textAnswer?.trim()) ||
                        Boolean(r.originalTranscript?.trim())
                    ).length}{' '}
                    / {payload.questions.length} answered
                  </span>
                </Card>

                {conversationalMode && payload.questions.length > 0 ? (
                  (() => {
                    const safeIdx = Math.min(convIndex, payload.questions.length - 1);
                    const q = payload.questions[safeIdx];
                    const ans = responses[q.id] ?? {
                      questionId: q.id,
                      selectedOptions: [],
                      otherText: '',
                      textAnswer: '',
                    };
                    const hasOtherSelected = ans.selectedOptions.includes('Other');

                    return (
                      <Card key={q.id} padding="lg" className="space-y-4 !border-[#7769d8]/40">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Badge tone="lime">
                              {tPortal.conversationalProgress} {safeIdx + 1} / {payload.questions.length}
                            </Badge>
                            <Badge tone="neutral">{q.category.replace('_', ' ')}</Badge>
                          </div>
                          <span className="text-[12px] text-[#66708f]">{tPortal.conversationalIntro}</span>
                        </div>

                        <div className="w-full h-1.5 rounded-full bg-[#e6e9f8] overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-[#7769d8] to-[#98a9f5] transition-all"
                            style={{ width: `${Math.round(((safeIdx + 1) / payload.questions.length) * 100)}%` }}
                          />
                        </div>

                        <h2 className="text-[18px] font-semibold text-[#171b3c] leading-snug">
                          {q.prompt}
                        </h2>
                        {q.helperText && (
                          <p className="text-[13px] text-[#66708f]">{q.helperText}</p>
                        )}

                        {q.options.length > 0 && (
                          <div className="space-y-2.5">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {q.options.map((opt) => {
                                const selected = ans.selectedOptions.includes(opt.value);
                                return (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => toggleOption(q.id, q.questionType, opt.value)}
                                    className={`br-glass-btn text-left px-3.5 py-2.5 rounded-xl border text-[13.5px] flex items-center justify-between gap-2 cursor-pointer ${
                                      selected
                                        ? 'bg-gradient-to-r from-[#26264f] to-[#5148a9] text-white border-white/25 font-medium shadow-[0_6px_16px_rgba(81,72,169,0.22)]'
                                        : opt.isSpecial
                                        ? 'bg-[#f4f6ff]/70 text-[#414b70] border-dashed border-[#c9d1ee] hover:bg-white'
                                        : 'bg-white/75 text-[#171b3c] border-[#d6dbf3] hover:bg-white'
                                    }`}
                                  >
                                    <span>{opt.label}</span>
                                    {selected && <Check className="h-4 w-4 text-[#c5beff] shrink-0" />}
                                  </button>
                                );
                              })}
                            </div>
                            {hasOtherSelected && (
                              <input
                                type="text"
                                value={ans.otherText ?? ''}
                                onChange={(e) =>
                                  setResponses((prev) => ({
                                    ...prev,
                                    [q.id]: { ...ans, otherText: e.target.value },
                                  }))
                                }
                                placeholder="Please specify briefly..."
                                className="w-full h-10 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13.5px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                              />
                            )}
                          </div>
                        )}

                        <VoiceRecorderControl
                          preferredLanguage={preferredLanguage}
                          originalTranscript={ans.originalTranscript ?? ans.textAnswer ?? ''}
                          englishTranslation={ans.englishTranslation ?? ans.textAnswer ?? ''}
                          detectedLanguage={ans.detectedLanguage}
                          transcriptConfidence={ans.transcriptConfidence}
                          confidenceReason={voiceReasons[q.id]}
                          extractedSummary={ans.voiceExtractedRequirement}
                          placeholder={tPortal.optionalAnswerHint}
                          onTranscribeAudio={async ({ audioBase64, mimeType, durationSeconds }) => {
                            const res = await transcribeClientVoiceAnswerApi(token, {
                              accessCode: accessCode.trim().toUpperCase(),
                              otpCode: otpCode.trim() || undefined,
                              questionId: q.id,
                              questionText: q.prompt,
                              questionOptions: q.options.map((o) => o.label),
                              audioBase64,
                              mimeType,
                              durationSeconds,
                              preferredLanguage,
                            });
                            handleVoiceResultForQuestion(q.id, res, false);
                            return {
                              originalTranscript: res.originalTranscript,
                              englishTranslation: res.englishTranslation,
                              detectedLanguage: res.detectedLanguage,
                              transcriptConfidence: res.transcriptConfidence,
                              confidenceReason: res.confidenceReason,
                              extractedSummary: res.extractedRequirement,
                              matchedOptions: res.matchedOptions,
                              userEditedTranscript: false,
                            };
                          }}
                          onAnalyzeText={async (transcriptOverride, englishTranslationOverride) => {
                            const res = await transcribeClientVoiceAnswerApi(token, {
                              accessCode: accessCode.trim().toUpperCase(),
                              otpCode: otpCode.trim() || undefined,
                              questionId: q.id,
                              questionText: q.prompt,
                              questionOptions: q.options.map((o) => o.label),
                              transcriptOverride,
                              englishTranslationOverride,
                              preferredLanguage,
                            });
                            handleVoiceResultForQuestion(q.id, res, true);
                            return {
                              originalTranscript: res.originalTranscript,
                              englishTranslation: res.englishTranslation,
                              detectedLanguage: res.detectedLanguage,
                              transcriptConfidence: res.transcriptConfidence,
                              confidenceReason: res.confidenceReason,
                              extractedSummary: res.extractedRequirement,
                              matchedOptions: res.matchedOptions,
                              userEditedTranscript: true,
                            };
                          }}
                          onChangeTranscript={({ originalTranscript, englishTranslation, userEditedTranscript }) => {
                            setResponses((prev) => ({
                              ...prev,
                              [q.id]: {
                                ...ans,
                                textAnswer: englishTranslation || originalTranscript,
                                originalTranscript,
                                englishTranslation,
                                inputMode: ans.selectedOptions.length > 0 ? 'mixed' : ans.inputMode ?? 'text',
                                userEditedTranscript,
                              },
                            }));
                          }}
                        />

                        {convFollowUp && convFollowUp.needsFollowUp && (
                          <div className="rounded-xl border border-[#F4D9AC] bg-[#FDF5E8] p-3.5 space-y-2">
                            <div className="text-[12px] font-semibold uppercase tracking-wide text-[#9E6814]">
                              {tPortal.followUpPromptTitle}
                            </div>
                            <p className="text-[13.5px] font-medium text-[#171b3c]">
                              {convFollowUp.followUpQuestion}
                            </p>
                            {convFollowUp.followUpWhy && (
                              <p className="text-[12px] text-[#66708f]">{convFollowUp.followUpWhy}</p>
                            )}
                            {convFollowUp.followUpChoices.length > 0 && (
                              <div className="flex flex-wrap gap-1.5 pt-1">
                                {convFollowUp.followUpChoices.map((ch) => (
                                  <button
                                    key={ch}
                                    type="button"
                                    onClick={() => toggleOption(q.id, q.questionType, ch)}
                                    className="px-2.5 py-1 rounded-lg border border-[#d6dbf3] bg-white text-[12px] text-[#171b3c] hover:bg-[#26264f] hover:text-white cursor-pointer"
                                  >
                                    {ch}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#e6e9f7]">
                          <div className="flex items-center gap-2">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={safeIdx === 0}
                              onClick={() => {
                                setConvFollowUp(null);
                                setConvIndex((i) => Math.max(0, i - 1));
                              }}
                            >
                              {tPortal.previousStep}
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setConvFollowUp(null);
                                if (safeIdx + 1 < payload.questions.length) {
                                  setConvIndex((i) => i + 1);
                                } else {
                                  setStep(2);
                                }
                              }}
                            >
                              {tPortal.skipQuestion}
                            </Button>
                          </div>

                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            disabled={convChecking}
                            rightIcon={<ArrowRight className="h-4 w-4" />}
                            onClick={() => void handleConversationalNext(q.id)}
                          >
                            {convChecking ? 'Checking...' : tPortal.acceptAndNext}
                          </Button>
                        </div>
                      </Card>
                    );
                  })()
                ) : (
                  payload.questions.map((q, idx) => {
                  const ans = responses[q.id] ?? {
                    questionId: q.id,
                    selectedOptions: [],
                    otherText: '',
                    textAnswer: '',
                  };
                  const hasOtherSelected = ans.selectedOptions.includes('Other');

                  return (
                    <Card key={q.id} padding="lg" className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <Badge tone="neutral">{q.category.replace('_', ' ')}</Badge>
                        <span className="text-[12px] text-[#66708f]">
                          Question {idx + 1} of {payload.questions.length}
                        </span>
                      </div>

                      <h2 className="text-[16.5px] font-semibold text-[#171b3c] leading-snug">
                        {q.prompt}
                      </h2>
                      {q.helperText && (
                        <p className="text-[13px] text-[#66708f]">{q.helperText}</p>
                      )}

                      {q.questionType !== 'text' && (
                        <div className="space-y-2.5">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {q.options.map((opt) => {
                              const selected = ans.selectedOptions.includes(opt.value);
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => toggleOption(q.id, q.questionType, opt.value)}
                                  className={`br-glass-btn text-left px-3.5 py-2.5 rounded-xl border text-[13.5px] flex items-center justify-between gap-2 cursor-pointer ${
                                    selected
                                      ? 'bg-gradient-to-r from-[#26264f] to-[#5148a9] text-white border-white/25 font-medium shadow-[0_6px_16px_rgba(81,72,169,0.22)]'
                                      : opt.isSpecial
                                      ? 'bg-[#f4f6ff]/70 text-[#414b70] border-dashed border-[#c9d1ee] hover:bg-white'
                                      : 'bg-white/75 text-[#171b3c] border-[#d6dbf3] hover:bg-white'
                                  }`}
                                >
                                  <span>{opt.label}</span>
                                  {selected && <Check className="h-4 w-4 text-[#c5beff] shrink-0" />}
                                </button>
                              );
                            })}
                          </div>

                          {hasOtherSelected && (
                            <input
                              type="text"
                              value={ans.otherText ?? ''}
                              onChange={(e) =>
                                setResponses((prev) => ({
                                  ...prev,
                                  [q.id]: { ...ans, otherText: e.target.value },
                                }))
                              }
                              placeholder="Please specify briefly..."
                              className="w-full h-10 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13.5px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                            />
                          )}
                        </div>
                      )}

                      <VoiceRecorderControl
                        compact
                        preferredLanguage={preferredLanguage}
                        originalTranscript={ans.originalTranscript ?? ans.textAnswer ?? ''}
                        englishTranslation={ans.englishTranslation ?? ans.textAnswer ?? ''}
                        detectedLanguage={ans.detectedLanguage}
                        transcriptConfidence={ans.transcriptConfidence}
                        confidenceReason={voiceReasons[q.id]}
                        extractedSummary={ans.voiceExtractedRequirement}
                        placeholder={tPortal.optionalAnswerHint}
                        onTranscribeAudio={async ({ audioBase64, mimeType, durationSeconds }) => {
                          const res = await transcribeClientVoiceAnswerApi(token, {
                            accessCode: accessCode.trim().toUpperCase(),
                            otpCode: otpCode.trim() || undefined,
                            questionId: q.id,
                            questionText: q.prompt,
                            questionOptions: q.options.map((o) => o.label),
                            audioBase64,
                            mimeType,
                            durationSeconds,
                            preferredLanguage,
                          });
                          handleVoiceResultForQuestion(q.id, res, false);
                          return {
                            originalTranscript: res.originalTranscript,
                            englishTranslation: res.englishTranslation,
                            detectedLanguage: res.detectedLanguage,
                            transcriptConfidence: res.transcriptConfidence,
                            confidenceReason: res.confidenceReason,
                            extractedSummary: res.extractedRequirement,
                            matchedOptions: res.matchedOptions,
                            userEditedTranscript: false,
                          };
                        }}
                        onAnalyzeText={async (transcriptOverride, englishTranslationOverride) => {
                          const res = await transcribeClientVoiceAnswerApi(token, {
                            accessCode: accessCode.trim().toUpperCase(),
                            otpCode: otpCode.trim() || undefined,
                            questionId: q.id,
                            questionText: q.prompt,
                            questionOptions: q.options.map((o) => o.label),
                            transcriptOverride,
                            englishTranslationOverride,
                            preferredLanguage,
                          });
                          handleVoiceResultForQuestion(q.id, res, true);
                          return {
                            originalTranscript: res.originalTranscript,
                            englishTranslation: res.englishTranslation,
                            detectedLanguage: res.detectedLanguage,
                            transcriptConfidence: res.transcriptConfidence,
                            confidenceReason: res.confidenceReason,
                            extractedSummary: res.extractedRequirement,
                            matchedOptions: res.matchedOptions,
                            userEditedTranscript: true,
                          };
                        }}
                        onChangeTranscript={({ originalTranscript, englishTranslation, userEditedTranscript }) => {
                          setResponses((prev) => ({
                            ...prev,
                            [q.id]: {
                              ...ans,
                              textAnswer: englishTranslation || originalTranscript,
                              originalTranscript,
                              englishTranslation,
                              inputMode: ans.selectedOptions.length > 0 ? 'mixed' : ans.inputMode ?? 'text',
                              userEditedTranscript,
                            },
                          }));
                        }}
                      />
                    </Card>
                  );
                  })
                )}
              </div>
            )}

            {/* Step 2: Feature Priorities */}
            {step === 2 && (
              <div className="space-y-4">
                <Card padding="md">
                  <h2 className="text-[16px] font-semibold text-[#171b3c]">
                    Select Feature Priorities
                  </h2>
                  <p className="text-[13px] text-[#66708f] mt-0.5">
                    Tap how important each proposed feature is for your initial launch.
                  </p>
                </Card>

                {payload.featurePriorities.map((fp) => {
                  const current = priorities[fp.id] ?? fp.suggestedPriority;
                  return (
                    <Card key={fp.id} padding="md" className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-[15.5px] font-semibold text-[#171b3c]">
                          {fp.featureTitle}
                        </h3>
                        {fp.origin === 'ai_suggested' && (
                          <Badge tone="neutral">
                            <span className="flex items-center gap-1">
                              <Sparkles className="h-3 w-3 text-[#7769d8]" />
                              Suggested Add-On
                            </span>
                          </Badge>
                        )}
                      </div>
                      <p className="text-[13px] text-[#66708f]">{fp.featureDescription}</p>

                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                        {PRIORITY_OPTIONS.map((opt) => {
                          const active = current === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() =>
                                setPriorities((prev) => ({ ...prev, [fp.id]: opt.value }))
                              }
                              className={`br-glass-btn p-2.5 rounded-xl border text-left cursor-pointer ${
                                active
                                  ? 'bg-gradient-to-r from-[#26264f] to-[#5148a9] text-white border-white/25 shadow-[0_6px_16px_rgba(81,72,169,0.22)]'
                                  : 'bg-white/75 text-[#171b3c] border-[#d6dbf3] hover:bg-white'
                              }`}
                            >
                              <div className="text-[12.5px] font-semibold">{opt.label}</div>
                              <div
                                className={`text-[10.5px] mt-0.5 ${
                                  active ? 'text-[#c5beff]' : 'text-[#66708f]'
                                }`}
                              >
                                {opt.hint}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </Card>
                  );
                })}

                {/* Add custom feature */}
                <Card padding="md" className="space-y-3 border-dashed">
                  <div className="text-[14px] font-semibold text-[#171b3c]">
                    Anything missing from this feature list? (Optional)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={newFeatureTitle}
                      onChange={(e) => setNewFeatureTitle(e.target.value)}
                      placeholder="Feature name"
                      className="h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                    />
                    <input
                      type="text"
                      value={newFeatureDesc}
                      onChange={(e) => setNewFeatureDesc(e.target.value)}
                      placeholder="Short description (optional)"
                      className="h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                    />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    leftIcon={<Plus className="h-3.5 w-3.5" />}
                    onClick={handleAddExtraFeature}
                  >
                    Add Feature to List
                  </Button>
                  {additionalFeatures.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {additionalFeatures.map((af, idx) => (
                        <Badge key={idx} tone="lime">
                          + {af.featureTitle}
                        </Badge>
                      ))}
                    </div>
                  )}
                </Card>
              </div>
            )}

            {/* Step 3: Budget & Timeline */}
            {step === 3 && (
              <Card padding="lg" className="space-y-5">
                <div>
                  <h2 className="text-[17px] font-semibold text-[#171b3c]">
                    Budget & Launch Preferences
                  </h2>
                  <p className="text-[13px] text-[#66708f] mt-0.5">
                    Helps us align scope and phasing cleanly with your timeline and budget goals.
                  </p>
                </div>

                <div>
                  <label className="block text-[13px] font-semibold text-[#171b3c] mb-2">
                    1. Approximate Total Budget
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {BUDGET_RANGES.map((range) => (
                      <button
                        key={range}
                        type="button"
                        onClick={() => setBudget((b) => ({ ...b, approximateBudget: range }))}
                        className={`br-glass-btn p-2.5 rounded-xl border text-[13px] font-medium cursor-pointer ${
                          budget.approximateBudget === range
                            ? 'bg-gradient-to-r from-[#26264f] to-[#5148a9] text-white border-white/25 shadow-[0_6px_16px_rgba(81,72,169,0.22)]'
                            : 'bg-white/75 text-[#171b3c] border-[#d6dbf3] hover:bg-white'
                        }`}
                      >
                        {range}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[13px] font-semibold text-[#171b3c] mb-1.5">
                      2. Budget Flexibility
                    </label>
                    <select
                      value={budget.budgetFlexibility}
                      onChange={(e) =>
                        setBudget((b) => ({
                          ...b,
                          budgetFlexibility: e.target.value as BudgetFlexibility,
                        }))
                      }
                      className="w-full h-10 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                    >
                      <option value="strict">Strict (Fixed cap)</option>
                      <option value="somewhat_flexible">Somewhat flexible for key features</option>
                      <option value="flexible">Flexible based on scope value</option>
                      <option value="not_sure">Not sure yet</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[13px] font-semibold text-[#171b3c] mb-1.5">
                      3. Preferred Delivery Timeline
                    </label>
                    <select
                      value={budget.preferredTimeline}
                      onChange={(e) =>
                        setBudget((b) => ({ ...b, preferredTimeline: e.target.value }))
                      }
                      className="w-full h-10 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                    >
                      {TIMELINE_OPTIONS.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[13px] font-semibold text-[#171b3c] mb-1.5">
                      4. Do you prefer a smaller first release (v1 + v2)?
                    </label>
                    <select
                      value={budget.willingToPhase}
                      onChange={(e) =>
                        setBudget((b) => ({
                          ...b,
                          willingToPhase: e.target.value as PhasingWillingness,
                        }))
                      }
                      className="w-full h-10 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                    >
                      <option value="yes">Yes — launch a smaller core v1 first</option>
                      <option value="open_to_it">Open to recommendations</option>
                      <option value="no">No — everything must launch together</option>
                      <option value="not_sure">Not sure yet</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[13px] font-semibold text-[#171b3c] mb-1.5">
                      5. Can advanced features be developed later?
                    </label>
                    <select
                      value={budget.essentialOverOptional}
                      onChange={(e) =>
                        setBudget((b) => ({
                          ...b,
                          essentialOverOptional: e.target.value as PhasingWillingness,
                        }))
                      }
                      className="w-full h-10 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                    >
                      <option value="yes">Yes — focus on essential features first</option>
                      <option value="open_to_it">Open to recommendations</option>
                      <option value="no">No — advanced features are needed in v1</option>
                      <option value="not_sure">Not sure yet</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[13px] font-semibold text-[#171b3c] mb-1.5">
                    Additional Notes on Budget or Timeline (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={budget.additionalNotes ?? ''}
                    onChange={(e) => setBudget((b) => ({ ...b, additionalNotes: e.target.value }))}
                    placeholder="Any fixed launch events, board dates, or grant deadlines?"
                    className="w-full p-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                  />
                </div>
              </Card>
            )}

            {/* Step 4 (when Blueprint enabled): Interactive Visual Product Blueprint */}
            {blueprintPayload && step === 4 && (
              <div className="space-y-4">
                <BlueprintPrototypeViewer
                  projectName={blueprintPayload.projectName}
                  blueprint={blueprintPayload}
                  viewerRole="client"
                  clientDraftFeedback={blueprintFeedback}
                  onClientFeedbackChange={setBlueprintFeedback}
                />
                {blueprintFeedback.length > 0 && (
                  <Card padding="md" className="space-y-2">
                    <div className="text-[13px] font-semibold text-[#171b3c]">
                      Your Recorded Blueprint Feedback ({blueprintFeedback.length})
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {blueprintFeedback.map((fb, idx) => (
                        <Badge
                          key={`${fb.targetTitle}-${idx}`}
                          tone={
                            fb.clientAction === 'confirm'
                              ? 'success'
                              : fb.clientAction === 'modify'
                              ? 'lime'
                              : fb.clientAction === 'reject' || fb.clientAction === 'remove_element'
                              ? 'error'
                              : 'dark'
                          }
                        >
                          {fb.targetTitle}: {fb.clientAction.replace('_', ' ')}
                        </Badge>
                      ))}
                    </div>
                  </Card>
                )}
              </div>
            )}

            {/* Final Step: Review & Submit */}
            {((blueprintPayload && step === 5) || (!blueprintPayload && step === 4)) && (
              <Card padding="lg" className="space-y-5">
                <div>
                  <h2 className="text-[18px] font-semibold text-[#171b3c]">
                    Review & Submit Your Responses
                  </h2>
                  <p className="text-[13.5px] text-[#66708f] mt-0.5">
                    Review your answers below before final submission. This one-time link will lock once submitted.
                  </p>
                </div>

                {submitError && (
                  <div className="rounded-xl bg-[#FBEEED] border border-[#F2C6C4] p-3 text-[13px] text-[#A83834]">
                    {submitError}
                  </div>
                )}

                <div className={`grid grid-cols-1 gap-3 text-[13px] ${blueprintPayload ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`}>
                  <div className="rounded-xl bg-[#f4f6ff]/80 border border-[#e6e9f7] p-3.5">
                    <div className="text-[#66708f]">Questions Answered</div>
                    <div className="text-[20px] font-semibold text-[#171b3c] tabular-nums mt-0.5">
                      {
                        Object.values(responses).filter(
                          (r) => r.selectedOptions.length > 0 || r.textAnswer?.trim()
                        ).length
                      }{' '}
                      / {payload.questions.length}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#f4f6ff]/80 border border-[#e6e9f7] p-3.5">
                    <div className="text-[#66708f]">Must-Have Features</div>
                    <div className="text-[20px] font-semibold text-[#171b3c] tabular-nums mt-0.5">
                      {Object.values(priorities).filter((p) => p === 'must_have').length +
                        additionalFeatures.filter((a) => a.clientPriority === 'must_have').length}
                    </div>
                  </div>
                  {blueprintPayload && (
                    <div className="rounded-xl bg-[#f4f6ff]/80 border border-[#e6e9f7] p-3.5">
                      <div className="text-[#66708f]">Blueprint Reviews</div>
                      <div className="text-[20px] font-semibold text-[#171b3c] tabular-nums mt-0.5">
                        {blueprintFeedback.length} items
                      </div>
                    </div>
                  )}
                  <div className="rounded-xl bg-[#f4f6ff]/80 border border-[#e6e9f7] p-3.5">
                    <div className="text-[#66708f]">Budget & Timeline</div>
                    <div className="text-[14px] font-semibold text-[#171b3c] mt-1">
                      {budget.approximateBudget} · {budget.preferredTimeline}
                    </div>
                  </div>
                </div>

                <div className="divide-y divide-[#e6e9f7] border border-[#e6e9f7] rounded-xl px-4 bg-white/50">
                  {payload.questions.map((q) => {
                    const ans = responses[q.id];
                    const txt =
                      ans?.selectedOptions.join(', ') ||
                      ans?.englishTranslation?.trim() ||
                      ans?.textAnswer?.trim() ||
                      ans?.originalTranscript?.trim() ||
                      'Not answered';
                    return (
                      <div key={q.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[13px]">
                        <span className="text-[#66708f]">{q.prompt}</span>
                        <span className="font-medium text-[#171b3c] shrink-0">
                          {txt}
                          {ans?.otherText ? ` (${ans.otherText})` : ''}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </Card>
            )}

            {/* Navigation Footer */}
            {draftSavedMsg && (
              <div className="text-right text-[12.5px] font-medium text-[#117A40]">
                {draftSavedMsg}
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button
                type="button"
                variant="secondary"
                disabled={step === 1}
                leftIcon={<ArrowLeft className="h-4 w-4" />}
                onClick={() => setStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3 | 4 | 5) : s))}
              >
                Back
              </Button>

              <div className="flex items-center gap-2">
                {step < (blueprintPayload ? 5 : 4) && (
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={savingDraft}
                    onClick={() => void handleSaveDraft()}
                  >
                    {savingDraft ? 'Saving...' : 'Save Progress'}
                  </Button>
                )}

                {step < (blueprintPayload ? 5 : 4) ? (
                  <Button
                    type="button"
                    variant="primary"
                    rightIcon={<ArrowRight className="h-4 w-4" />}
                    onClick={() => setStep((s) => ((s + 1) as 1 | 2 | 3 | 4 | 5))}
                  >
                    Continue
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="lime"
                    size="lg"
                    disabled={submitting || payload.status === 'used'}
                    leftIcon={
                      submitting ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4" />
                      )
                    }
                    onClick={() => void handleSubmit()}
                  >
                    {payload.status === 'used'
                      ? 'Already Submitted'
                      : submitting
                      ? 'Submitting & Updating Scope...'
                      : 'Submit Clarification Form'}
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
