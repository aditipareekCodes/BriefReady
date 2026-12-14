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
import { LanguageSwitcher } from '../components/ui/LanguageSwitcher';
import { ClientChangeRequestsPanel } from '../components/portal/ClientChangeRequestsPanel';
import { ClientScopeBaselinePanel } from '../components/portal/ClientScopeBaselinePanel';
import { useI18n, type TranslationKey } from '../i18n';
import {
  evaluateConversationalNextApi,
  fetchClientPortalBlueprintApi,
  getClientPortalMetadataApi,
  requestPortalOtpApi,
  saveClientPortalBlueprintDraftApi,
  saveClientPortalDraftApi,
  submitClientPortalApi,
  transcribeClientVoiceAnswerApi,
  uploadClientVoiceAnswerApi,
  verifyClientPortalApi,
} from '../services/api';
import type {
  BlueprintFeedbackAction,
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
  QuestionnaireCategory,
} from '../types/brief';

const PRIORITY_OPTIONS: Array<{
  value: FeaturePriorityChoice;
  labelKey: TranslationKey;
  hintKey: TranslationKey;
}> = [
  { value: 'must_have', labelKey: 'portal.priorityMustHave', hintKey: 'portal.priorityMustHaveHint' },
  { value: 'should_have', labelKey: 'portal.priorityShouldHave', hintKey: 'portal.priorityShouldHaveHint' },
  { value: 'could_have', labelKey: 'portal.priorityCouldHave', hintKey: 'portal.priorityCouldHaveHint' },
  { value: 'not_needed', labelKey: 'portal.priorityNotNeeded', hintKey: 'portal.priorityNotNeededHint' },
  { value: 'need_more_info', labelKey: 'portal.priorityNeedMoreInfo', hintKey: 'portal.priorityNeedMoreInfoHint' },
];

// `value` is what gets stored/sent to the backend (unchanged, English); `labelKey` is the displayed text.
// Pure currency ranges have no words, so they are displayed as-is.
const BUDGET_RANGES: Array<{ value: string; labelKey?: TranslationKey }> = [
  { value: 'Under $10,000', labelKey: 'portal.budgetUnder10k' },
  { value: '$10,000 - $20,000' },
  { value: '$20,000 - $35,000' },
  { value: '$35,000 - $60,000' },
  { value: '$60,000+' },
  { value: 'Not sure yet', labelKey: 'portal.notSureYet' },
];

const TIMELINE_OPTIONS: Array<{ value: string; labelKey: TranslationKey }> = [
  { value: '2-4 weeks (Urgent MVP)', labelKey: 'portal.timeline2to4Weeks' },
  { value: '1-2 months', labelKey: 'portal.timeline1to2Months' },
  { value: '2-3 months', labelKey: 'portal.timeline2to3Months' },
  { value: '3-6 months', labelKey: 'portal.timeline3to6Months' },
  { value: 'Flexible / Not sure yet', labelKey: 'portal.timelineFlexible' },
];

// Exact budget (BUG-018): stored in the same `approximateBudget` text field as the ranges, e.g. "₹25,000" or "$300",
// so existing range values and the backend schema stay unchanged.
type BudgetCurrency = 'INR' | 'USD';
const CURRENCY_SYMBOL: Record<BudgetCurrency, string> = { INR: '₹', USD: '$' };

function formatExactBudget(currency: BudgetCurrency, digits: string): string {
  const n = Number(digits);
  return `${CURRENCY_SYMBOL[currency]}${n.toLocaleString(currency === 'INR' ? 'en-IN' : 'en-US')}`;
}

function parseExactBudget(value: string): { currency: BudgetCurrency; digits: string } | null {
  const m = /^\s*(₹|\$)\s*([\d,]+)\s*$/.exec(value || '');
  if (!m) return null;
  return { currency: m[1] === '₹' ? 'INR' : 'USD', digits: m[2].replace(/,/g, '') };
}

const CATEGORY_LABEL_KEYS: Record<QuestionnaireCategory, TranslationKey> = {
  objectives: 'portal.categoryObjectives',
  design: 'portal.categoryDesign',
  functionality: 'portal.categoryFunctionality',
  authentication: 'portal.categoryAuthentication',
  payments: 'portal.categoryPayments',
  integrations: 'portal.categoryIntegrations',
  delivery: 'portal.categoryDelivery',
  content: 'portal.categoryContent',
  budget: 'portal.categoryBudget',
  project_specific: 'portal.categoryProjectSpecific',
};

const FEEDBACK_ACTION_LABEL_KEYS: Record<BlueprintFeedbackAction, TranslationKey> = {
  confirm: 'portal.actionConfirm',
  modify: 'portal.actionModify',
  reject: 'portal.actionReject',
  remove_element: 'portal.actionRemoveElement',
  request_new_screen: 'portal.actionRequestNewScreen',
  request_new_element: 'portal.actionRequestNewElement',
};

/** Renders a translated template, replacing `{placeholder}` with a React node (e.g. a bold name). */
function renderWithNode(template: string, placeholder: string, node: React.ReactNode): React.ReactNode {
  const marker = `{${placeholder}}`;
  const idx = template.indexOf(marker);
  if (idx < 0) return template;
  return (
    <>
      {template.slice(0, idx)}
      {node}
      {template.slice(idx + marker.length)}
    </>
  );
}

export function ClientPortalPage() {
  const { token = '' } = useParams<{ token: string }>();
  const { t, language, suggestLanguage, formatDate } = useI18n();

  const categoryLabel = (category: string) => {
    const key = CATEGORY_LABEL_KEYS[category as QuestionnaireCategory];
    return key ? t(key) : category.replace('_', ' ');
  };
  const feedbackActionLabel = (action: string) => {
    const key = FEEDBACK_ACTION_LABEL_KEYS[action as BlueprintFeedbackAction];
    return key ? t(key) : action.replace('_', ' ');
  };
  const budgetRangeLabel = (value: string) => {
    const key = BUDGET_RANGES.find((r) => r.value === value)?.labelKey;
    return key ? t(key) : value;
  };
  const timelineLabel = (value: string) => {
    const key = TIMELINE_OPTIONS.find((o) => o.value === value)?.labelKey;
    return key ? t(key) : value;
  };

  const [meta, setMeta] = useState<ClientPortalMetadata | null>(null);
  const [loadingMeta, setLoadingMeta] = useState(true);
  const [fatalError, setFatalError] = useState<string | null>(null);

  // Verification gate state
  const [accessCode, setAccessCode] = useState('');
  const [otpCode, setOtpCode] = useState('');
  // Result of the last "send code" request (rendered from translations so it follows language switches).
  const [otpStatus, setOtpStatus] = useState<{
    kind: 'sent' | 'simulated' | 'throttled' | 'not_sent';
    maskedEmail: string | null;
    expiresInMinutes: number;
  } | null>(null);
  const [simulatedOtp, setSimulatedOtp] = useState<string | null>(null);
  const [requestingOtp, setRequestingOtp] = useState(false);
  const [otpResendAt, setOtpResendAt] = useState<number | null>(null);
  const [otpNow, setOtpNow] = useState(() => Date.now());
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  // Verified questionnaire & optional blueprint payload
  const [payload, setPayload] = useState<ClientPortalQuestionnairePayload | null>(null);
  const [blueprintPayload, setBlueprintPayload] = useState<ClientBlueprintPayload | null>(null);
  const [blueprintFeedback, setBlueprintFeedback] = useState<ClientBlueprintFeedbackItemInput[]>([]);
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);

  // Answers state (the answer language is the global UI language from useI18n())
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

  // Start undecided: a pre-selected range would be submitted as the client's answer
  // if they simply press Continue, and would replace the budget/deadline on the brief.
  const [budget, setBudget] = useState<BudgetPreference>({
    approximateBudget: 'Not sure yet',
    budgetFlexibility: 'not_sure',
    preferredTimeline: 'Flexible / Not sure yet',
    willingToPhase: 'open_to_it',
    essentialOverOptional: 'yes',
    additionalNotes: '',
  });
  const [exactBudget, setExactBudget] = useState('');
  const [budgetCurrency, setBudgetCurrency] = useState<BudgetCurrency>('INR');

  const applyExactBudget = (digits: string, currency: BudgetCurrency) => {
    const clean = digits.replace(/\D/g, '').slice(0, 12);
    setExactBudget(clean);
    setBudgetCurrency(currency);
    setBudget((b) => ({
      ...b,
      approximateBudget: clean && Number(clean) > 0 ? formatExactBudget(currency, clean) : 'Not sure yet',
    }));
  };

  const [submitting, setSubmitting] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  // Stored as counts (not a sentence) so the confirmation follows language switches.
  const [draftSaved, setDraftSaved] = useState<{ answered: number; reviews: number | null } | null>(
    null
  );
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
          setFatalError(err instanceof Error ? err.message : t('portal.invitationInvalid'));
        }
      } finally {
        if (active) setLoadingMeta(false);
      }
    })();
    return () => {
      active = false;
    };
    // `t` is intentionally omitted: switching language must not refetch the invitation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  // Live countdown for the "resend code" button.
  const otpResendRemaining = otpResendAt ? Math.max(0, Math.ceil((otpResendAt - otpNow) / 1000)) : 0;
  useEffect(() => {
    if (!otpResendAt) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setOtpNow(now);
      if (now >= otpResendAt) {
        setOtpResendAt(null);
        window.clearInterval(timer);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [otpResendAt]);

  const handleRequestOtp = async () => {
    if (requestingOtp || otpResendRemaining > 0) return;
    setVerifyError(null);
    setRequestingOtp(true);
    try {
      const res = await requestPortalOtpApi(token);
      const maskedEmail = res.maskedEmail ?? meta?.maskedEmail ?? null;
      const expiresInMinutes = Math.max(1, Math.ceil((res.otpExpiresInSeconds || 600) / 60));
      if (res.sent) {
        setOtpStatus({
          kind: res.deliveryMode === 'simulated' ? 'simulated' : 'sent',
          maskedEmail,
          expiresInMinutes,
        });
      } else {
        setOtpStatus({
          kind: res.resendAvailableInSeconds > 0 ? 'throttled' : 'not_sent',
          maskedEmail,
          expiresInMinutes,
        });
      }
      // The preview is development-only and never shown for real email delivery.
      setSimulatedOtp(
        res.deliveryMode === 'simulated' && res.simulatedOtpPreview ? res.simulatedOtpPreview : null
      );
      if (res.resendAvailableInSeconds > 0) {
        const now = Date.now();
        setOtpNow(now);
        setOtpResendAt(now + res.resendAvailableInSeconds * 1000);
      } else {
        setOtpResendAt(null);
      }
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : t('portal.sendCodeFailed'));
    } finally {
      setRequestingOtp(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyError(null);
    if (!accessCode.trim()) {
      setVerifyError(t('portal.accessCodeRequired'));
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
        const exact = parseExactBudget(data.existingBudgetPreference.approximateBudget);
        if (exact) {
          setExactBudget(exact.digits);
          setBudgetCurrency(exact.currency);
        }
      }
      if (data.preferredLanguage) {
        // Only a default: never overrides a language the client already picked explicitly.
        suggestLanguage(data.preferredLanguage);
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
      setVerifyError(err instanceof Error ? err.message : t('portal.verificationFailed'));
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
        // Stored data read by the freelancer in the (English) brief, not interface text.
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
    setDraftSaved(null);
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
        preferredLanguage: language,
        conversationalMode,
      });
      if (blueprintPayload) {
        await saveClientPortalBlueprintDraftApi(token, {
          accessCode: accessCode.trim().toUpperCase(),
          otpCode: otpCode.trim() || undefined,
          feedbackItems: blueprintFeedback,
        });
      }
      setDraftSaved({
        answered: res.answeredQuestions,
        reviews: blueprintPayload ? blueprintFeedback.length : null,
      });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : t('portal.saveProgressFailed'));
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
        preferredLanguage: language,
        conversationalMode,
      });
      setSubmittedResult(res);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : t('portal.submitFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleVoiceResultForQuestion = (
    qId: string,
    res: {
      originalTranscript: string;
      englishTranslation: string;
      detectedLanguage: string;
      transcriptConfidence: 'clear' | 'unclear';
      confidenceReason?: string | null;
      extractedRequirement?: string | null;
      extractedSummary?: string | null;
      matchedOptions?: string[];
    },
    edited: boolean,
    mode: 'replace' | 'append' = 'replace'
  ) => {
    setVoiceReasons((prev) => ({ ...prev, [qId]: res.confidenceReason ?? null }));
    setResponses((prev) => {
      const curr = prev[qId] ?? {
        questionId: qId,
        selectedOptions: [],
        otherText: '',
        textAnswer: '',
      };
      const incomingMatched = res.matchedOptions ?? [];
      const mergedOpts = incomingMatched.length > 0
        ? Array.from(new Set([...curr.selectedOptions, ...incomingMatched]))
        : curr.selectedOptions;
      const existingOrig = (curr.originalTranscript || curr.textAnswer || '').trim();
      const existingEng = (curr.englishTranslation || curr.textAnswer || '').trim();
      const nextOrig =
        mode === 'append' && existingOrig
          ? [existingOrig, res.originalTranscript.trim()].filter(Boolean).join('\n')
          : res.originalTranscript;
      const nextEng =
        mode === 'append' && existingEng
          ? [existingEng, (res.englishTranslation || res.originalTranscript).trim()].filter(Boolean).join('\n')
          : res.englishTranslation || res.originalTranscript;
      const extracted = res.extractedRequirement ?? res.extractedSummary ?? null;
      return {
        ...prev,
        [qId]: {
          ...curr,
          selectedOptions: mergedOpts,
          textAnswer: nextOrig || nextEng,
          inputMode: curr.selectedOptions.length > 0 || mergedOpts.length > 0 ? 'mixed' : 'voice',
          detectedLanguage: res.detectedLanguage,
          preferredLanguage: language,
          originalTranscript: nextOrig,
          englishTranslation: nextEng,
          transcriptConfidence: res.transcriptConfidence,
          voiceExtractedRequirement:
            mode === 'append' && curr.voiceExtractedRequirement && extracted && curr.voiceExtractedRequirement !== extracted
              ? `${curr.voiceExtractedRequirement}; ${extracted}`
              : extracted ?? curr.voiceExtractedRequirement ?? null,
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
        preferredLanguage: language,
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
      <header className="sticky top-0 z-30 bg-white/65 backdrop-blur-2xl border-b border-white/85 shadow-[0_6px_24px_rgba(76,91,150,0.06)] px-4 sm:px-8 h-16 flex items-center justify-between">
        <BrandLogo />
        <div className="flex items-center gap-3">
          <LanguageSwitcher showLabel />
          <div className="hidden sm:flex items-center gap-2 text-[12px] text-[#66708f]">
            <Lock className="h-3.5 w-3.5 text-[#18A957]" />
            <span>{t('portal.privateOnboarding')}</span>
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
            <Loader2 className="h-7 w-7 animate-spin mx-auto text-[#171b3c]" />
            <p className="text-[14px] text-[#66708f]">{t('portal.loadingPortal')}</p>
          </Card>
        ) : fatalError || !meta ? (
          <Card padding="lg" className="text-center py-12 space-y-3">
            <AlertTriangle className="h-8 w-8 text-[#D9534F] mx-auto" />
            <h1 className="text-[20px] font-semibold text-[#171b3c]">
              {t('portal.invitationUnavailableTitle')}
            </h1>
            <p className="text-[14px] text-[#66708f] max-w-md mx-auto">
              {fatalError || t('portal.invitationNoLongerValid')}
            </p>
          </Card>
        ) : submittedResult ? (
          <Card padding="lg" className="text-center py-10 space-y-4">
            <div className="h-12 w-12 rounded-full bg-[#EAF7F0] text-[#18A957] flex items-center justify-center mx-auto">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <h1 className="text-[24px] font-semibold text-[#171b3c]">
              {t('portal.thankYou', { name: meta.clientName })}
            </h1>
            <p className="text-[14.5px] text-[#303653] max-w-lg mx-auto leading-relaxed">
              {submittedResult.message}
            </p>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#eef1ff]/75 border border-[#d5daf0] text-[13px] text-[#171b3c]">
              <span>
                {renderWithNode(
                  t('portal.projectLabel'),
                  'name',
                  <strong>{submittedResult.projectName}</strong>
                )}
              </span>
              <span>·</span>
              <span>
                {t('portal.questionsRecorded', { count: submittedResult.answeredQuestions })}
              </span>
            </div>
            {submittedResult.mismatchWarnings.length > 0 && (
              <div className="text-left rounded-lg bg-[#FDF5E8] border border-[#F4D9AC] p-4 max-w-xl mx-auto space-y-1.5">
                <div className="text-[13px] font-semibold text-[#9E6814]">
                  {t('portal.mismatchNotesTitle')}
                </div>
                <ul className="text-[12.5px] text-[#303653] list-disc pl-5 space-y-1">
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
              <Badge tone="lime">{t('portal.badgeClarification')}</Badge>
              <h1 className="text-[24px] font-semibold text-[#171b3c]">{meta.projectName}</h1>
              <p className="text-[13.5px] text-[#66708f]">
                {renderWithNode(
                  t('portal.preparedFor'),
                  'name',
                  <strong className="text-[#171b3c]">{meta.clientName}</strong>
                )}
              </p>
            </div>

            <div className="rounded-lg bg-[#eef1ff]/75 border border-[#d5daf0] p-3.5 text-[13.5px] text-[#303653]">
              {meta.projectSummaryForClient}
            </div>

            {meta.status === 'used' && (
              <div className="rounded-lg bg-[#EAF7F0] border border-[#BCE6CE] p-3 text-[13px] text-[#117A40]">
                {t('portal.invitationUsed')}
              </div>
            )}

            {verifyError && (
              <div className="rounded-lg bg-[#FBEEED] border border-[#F2C6C4] p-3 text-[13px] text-[#A83834]">
                {verifyError}
              </div>
            )}

            <form onSubmit={handleVerify} className="space-y-4">
              <div>
                <label className="block text-[12.5px] font-semibold text-[#171b3c] mb-1.5">
                  {t('portal.accessCodeLabel')}
                </label>
                <div className="relative">
                  <KeyRound className="h-4 w-4 text-[#171b3c] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={accessCode}
                    onChange={(e) => setAccessCode(e.target.value.toUpperCase())}
                    placeholder={t('portal.accessCodePlaceholder')}
                    className="w-full h-11 pl-10 pr-3 rounded-lg bg-white border border-[#d5daf0] font-mono text-[15px] tracking-widest uppercase text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                    required
                  />
                </div>
              </div>

              {meta.requireEmailOtp && !meta.otpVerified && (
                <div className="rounded-lg border border-[#d5daf0] p-4 space-y-3 bg-[#eef1ff]/75">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[13px] font-semibold text-[#171b3c] flex items-center gap-1.5">
                      <MailCheck className="h-4 w-4 text-[#18A957]" />
                      {t('portal.emailVerification', { email: meta.maskedEmail })}
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={requestingOtp || otpResendRemaining > 0}
                      leftIcon={requestingOtp ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : undefined}
                      onClick={() => void handleRequestOtp()}
                    >
                      {requestingOtp
                        ? t('portal.sendingCode')
                        : otpResendRemaining > 0
                          ? t('portal.resendCodeIn', { seconds: otpResendRemaining })
                          : otpStatus
                            ? t('portal.resendCode')
                            : t('portal.sendCode')}
                    </Button>
                  </div>

                  <div role="status" aria-live="polite" className="space-y-2">
                    {otpStatus?.kind === 'sent' && (
                      <p className="text-[12px] text-[#117A40]">
                        {otpStatus.maskedEmail
                          ? t('portal.otpSentTo', {
                              email: otpStatus.maskedEmail,
                              minutes: otpStatus.expiresInMinutes,
                            })
                          : t('portal.otpSentGeneric', { minutes: otpStatus.expiresInMinutes })}
                      </p>
                    )}
                    {otpStatus?.kind === 'simulated' && (
                      <p className="text-[12px] text-[#8a5a00]">
                        {t('portal.otpSimulatedNotice', { minutes: otpStatus.expiresInMinutes })}
                      </p>
                    )}
                    {otpStatus?.kind === 'throttled' && (
                      <p className="text-[12px] text-[#8a5a00]">
                        {otpResendRemaining > 0
                          ? t('portal.otpRecentlySent', { seconds: otpResendRemaining })
                          : t('portal.otpCanResendNow')}
                      </p>
                    )}
                    {otpStatus?.kind === 'not_sent' && (
                      <p className="text-[12px] text-[#b42318]">{t('portal.otpNotSent')}</p>
                    )}
                  </div>
                  {simulatedOtp && (
                    <div className="rounded-lg border border-dashed border-[#d9a400] bg-[#fff8e1] px-3 py-2 text-[12px] text-[#5c4300] space-y-0.5">
                      <p className="text-[10.5px] font-semibold uppercase tracking-wide">
                        {t('portal.otpDevOnlyLabel')}
                      </p>
                      <p>
                        {t('portal.demoOtpPreview')} <strong className="font-mono tracking-widest">{simulatedOtp}</strong>
                      </p>
                    </div>
                  )}

                  <input
                    type="text"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    placeholder={t('portal.otpPlaceholder')}
                    className="w-full h-10 px-3 rounded-lg bg-white border border-[#d5daf0] font-mono text-[14px] text-[#171b3c] focus:outline-none focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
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
                {verifying ? t('portal.verifying') : t('portal.openQuestions')}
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
                  {t('portal.stepOf', { step, total: blueprintPayload ? 5 : 4 })}
                </Badge>
              </div>

              <div className={`grid gap-2 pt-1 ${blueprintPayload ? 'grid-cols-5' : 'grid-cols-4'}`}>
                {(blueprintPayload
                  ? [
                      { n: 1 as const, label: `1. ${t('portal.stepQuestions')}` },
                      { n: 2 as const, label: `2. ${t('portal.stepPriorities')}` },
                      { n: 3 as const, label: `3. ${t('portal.stepBudget')}` },
                      { n: 4 as const, label: `4. ${t('portal.stepBlueprint')}` },
                      { n: 5 as const, label: `5. ${t('portal.stepReview')}` },
                    ]
                  : [
                      { n: 1 as const, label: `1. ${t('portal.stepQuestions')}` },
                      { n: 2 as const, label: `2. ${t('portal.stepPriorities')}` },
                      { n: 3 as const, label: `3. ${t('portal.stepBudget')}` },
                      { n: 4 as const, label: `4. ${t('portal.stepReview')}` },
                    ]
                ).map((s) => (
                  <button
                    key={s.n}
                    type="button"
                    onClick={() => setStep(s.n)}
                    className={`py-2 px-2 rounded-lg text-[12px] font-semibold text-center transition-all cursor-pointer ${
                      step === s.n
                        ? 'bg-[#20254b] text-white'
                        : step > s.n
                        ? 'bg-[#EAF7F0] text-[#117A40] border border-[#BCE6CE]'
                        : 'bg-white border border-[#e6e9f7] text-[#66708f] hover:bg-white'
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
                  <Card padding="md" className="space-y-3 border-[#7769d8]/35 bg-white">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[14px] font-semibold text-[#171b3c]">
                        <Video className="h-4 w-4 text-[#171b3c]" />
                        <span>
                          {t('portal.meetingsTitle', { count: payload.scheduledMeetings.length })}
                        </span>
                      </div>
                      <Badge tone="neutral">{t('portal.noGoogleAccountNeeded')}</Badge>
                    </div>
                    <div className="space-y-2">
                      {payload.scheduledMeetings.map((mtg) => (
                        <div
                          key={mtg.id}
                          className="rounded-lg bg-[#eef1ff]/75 border border-[#d5daf0] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div>
                            <div className="font-semibold text-[13.5px] text-[#171b3c]">{mtg.title}</div>
                            <div className="text-[12px] text-[#66708f] flex items-center gap-1.5 mt-0.5">
                              <Calendar className="h-3 w-3 text-[#171b3c]" />
                              <span>
                                {t('portal.meetingWhen', {
                                  date: formatDate(mtg.startTime, {
                                    dateStyle: 'medium',
                                    timeStyle: 'short',
                                    numberingSystem: 'latn',
                                  }),
                                  minutes: mtg.durationMinutes,
                                  timezone: mtg.timezone,
                                })}
                              </span>
                            </div>
                          </div>
                          {mtg.meetUrl ? (
                            <a
                              href={mtg.meetUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="br-btn-glass br-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-semibold shrink-0"
                            >
                              <Video className="h-3.5 w-3.5 text-[#c8c4f5]" />
                              <span>{t('portal.joinGoogleMeet')}</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : (
                            <Badge tone="neutral">{t('portal.meetLinkPending')}</Badge>
                          )}
                        </div>
                      ))}
                    </div>
                  </Card>
                )}

                {/* Returning Client Preferences Confirmation */}
                {payload.returningClientMemories && payload.returningClientMemories.length > 0 && (
                  <Card padding="md" className="space-y-3 border-[#7769d8]/35 bg-white">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[14px] font-semibold text-[#171b3c]">
                        <BookmarkCheck className="h-4 w-4 text-[#171b3c]" />
                        <span>{t('portal.welcomeBackTitle')}</span>
                      </div>
                      <Badge tone="warning">{t('portal.approvalNeeded')}</Badge>
                    </div>
                    <p className="text-[12.5px] text-[#66708f]">{t('portal.welcomeBackIntro')}</p>
                    <div className="space-y-2.5">
                      {payload.returningClientMemories.map((app) => {
                        const chosen = memoryChoices[app.id]?.decision;
                        return (
                          <div
                            key={app.id}
                            className="rounded-lg bg-[#eef1ff]/75 border border-[#d5daf0] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                          >
                            <div className="space-y-1">
                              <div className="font-semibold text-[13.5px] text-[#171b3c]">
                                {app.memory.title}
                              </div>
                              <div className="text-[12px] text-[#303653]">
                                {t('portal.previouslyConfirmedQuote', {
                                  quote: app.memory.sourceEvidence,
                                })}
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
                                    ? 'bg-[#20254b] text-white border-[#7769d8]'
                                    : 'bg-white text-[#171b3c] border-[#d5daf0] hover:bg-[#eef1ff]/75'
                                }`}
                              >
                                {app.projectOverrideValue
                                  ? t('portal.useValueHere', { value: app.projectOverrideValue })
                                  : t('portal.reuse')}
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
                                    : 'bg-white text-[#66708f] border-[#d5daf0] hover:bg-white'
                                }`}
                              >
                                {t('portal.skip')}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </Card>
                )}

                <Card padding="sm" className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[12.5px] text-[#303653]">
                    <MessageSquare className="h-4 w-4 text-[#171b3c]" />
                    <span>{t('portal.modeLabel')}:</span>
                    <div className="inline-flex rounded-lg border border-[#d5daf0] bg-white p-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setConversationalMode(false);
                          setConvFollowUp(null);
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[12px] font-medium cursor-pointer transition-colors ${
                          !conversationalMode ? 'bg-[#20254b] text-white' : 'text-[#303653]'
                        }`}
                      >
                        {t('portal.modeStandard')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConversationalMode(true);
                          setConvFollowUp(null);
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[12px] font-medium cursor-pointer transition-colors ${
                          conversationalMode ? 'bg-[#20254b] text-white' : 'text-[#303653]'
                        }`}
                      >
                        {t('portal.modeConversational')}
                      </button>
                    </div>
                  </div>
                  <span className="text-[11.5px] text-[#66708f]">
                    {t('portal.answeredCount', {
                      answered: Object.values(responses).filter(
                        (r) =>
                          r.selectedOptions.length > 0 ||
                          Boolean(r.textAnswer?.trim()) ||
                          Boolean(r.originalTranscript?.trim())
                      ).length,
                      total: payload.questions.length,
                    })}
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
                              {t('portal.questionProgress', { current: safeIdx + 1, total: payload.questions.length })}
                            </Badge>
                            <Badge tone="neutral">{categoryLabel(q.category)}</Badge>
                          </div>
                          <span className="text-[12px] text-[#66708f]">{t('portal.conversationalIntro')}</span>
                        </div>

                        <div className="w-full h-1.5 rounded-full bg-[#eef1ff] overflow-hidden">
                          <div
                            className="h-full bg-[#20254b] transition-all"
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
                                    className={`br-glass-btn text-left px-3.5 py-2.5 rounded-lg border text-[13.5px] flex items-center justify-between gap-2 cursor-pointer ${
                                      selected
                                        ? 'bg-[#20254b] text-white border-white/25 font-medium'
                                        : opt.isSpecial
                                        ? 'bg-[#eef1ff]/75 text-[#303653] border-dashed border-[#d5daf0] hover:bg-white'
                                        : 'bg-white text-[#171b3c] border-[#d5daf0] hover:bg-white'
                                    }`}
                                  >
                                    <span>{opt.label}</span>
                                    {selected && <Check className="h-4 w-4 text-[#c8c4f5] shrink-0" />}
                                  </button>
                                );
                              })}
                            </div>
                            {hasOtherSelected && (
                              <input
                                type="text"
                                value={ans.otherText ?? ''}
                                onChange={(e) => {
                                  const nextVal = e.target.value;
                                  setResponses((prev) => {
                                    const curr = prev[q.id] ?? {
                                      questionId: q.id,
                                      selectedOptions: [],
                                      otherText: '',
                                      textAnswer: '',
                                    };
                                    return {
                                      ...prev,
                                      [q.id]: { ...curr, otherText: nextVal },
                                    };
                                  });
                                }}
                                placeholder={t('portal.otherPlaceholder')}
                                className="w-full h-10 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13.5px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                              />
                            )}
                          </div>
                        )}

                        <VoiceRecorderControl
                          preferredLanguage={language}
                          originalTranscript={ans.originalTranscript ?? ans.textAnswer ?? ''}
                          englishTranslation={ans.englishTranslation ?? ans.textAnswer ?? ''}
                          detectedLanguage={ans.detectedLanguage}
                          transcriptConfidence={ans.transcriptConfidence}
                          confidenceReason={voiceReasons[q.id]}
                          extractedSummary={ans.voiceExtractedRequirement}
                          placeholder={t('portal.optionalAnswerHint')}
                          onTranscribeAudio={async ({ audioBase64, mimeType, durationSeconds, spokenLanguage }) => {
                            const res = await transcribeClientVoiceAnswerApi(token, {
                              accessCode: accessCode.trim().toUpperCase(),
                              otpCode: otpCode.trim() || undefined,
                              questionId: q.id,
                              questionText: q.prompt,
                              questionOptions: q.options.map((o) => o.label),
                              audioBase64,
                              mimeType,
                              durationSeconds,
                              preferredLanguage: spokenLanguage ?? language,
                            });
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
                          readAloudText={q.prompt}
                          onUploadAudioFile={async (file, { durationSeconds, spokenLanguage }, { onProgress, signal }) => {
                            const res = await uploadClientVoiceAnswerApi(
                              token,
                              {
                                file,
                                filename: file.name,
                                accessCode: accessCode.trim().toUpperCase(),
                                otpCode: otpCode.trim() || undefined,
                                questionId: q.id,
                                questionText: q.prompt,
                                preferredLanguage: spokenLanguage ?? language,
                                durationSeconds,
                              },
                              { onProgress, signal }
                            );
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
                          onApplyVoiceResult={(res, mode) => {
                            handleVoiceResultForQuestion(q.id, res, false, mode);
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
                              preferredLanguage: language,
                            });
                            handleVoiceResultForQuestion(q.id, res, true, 'replace');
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
                            setResponses((prev) => {
                              const curr = prev[q.id] ?? {
                                questionId: q.id,
                                selectedOptions: [],
                                otherText: '',
                                textAnswer: '',
                              };
                              return {
                                ...prev,
                                [q.id]: {
                                  ...curr,
                                  textAnswer: originalTranscript || englishTranslation,
                                  originalTranscript,
                                  englishTranslation,
                                  inputMode: curr.selectedOptions.length > 0 ? 'mixed' : curr.inputMode ?? 'text',
                                  userEditedTranscript,
                                },
                              };
                            });
                          }}
                        />

                        {convFollowUp && convFollowUp.needsFollowUp && (
                          <div className="rounded-lg border border-[#F4D9AC] bg-[#FDF5E8] p-3.5 space-y-2">
                            <div className="text-[12px] font-semibold uppercase tracking-wide text-[#9E6814]">
                              {t('portal.followUpPromptTitle')}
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
                                    className="px-2.5 py-1 rounded-lg border border-[#d5daf0] bg-white text-[12px] text-[#171b3c] hover:bg-[#20254b] hover:text-white cursor-pointer"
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
                              {t('common.back')}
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
                              {t('portal.skipQuestion')}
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
                            {convChecking ? t('portal.checking') : t('portal.acceptAndNext')}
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
                        <Badge tone="neutral">{categoryLabel(q.category)}</Badge>
                        <span className="text-[12px] text-[#66708f]">
                          {t('portal.questionOf', { current: idx + 1, total: payload.questions.length })}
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
                                  className={`br-glass-btn text-left px-3.5 py-2.5 rounded-lg border text-[13.5px] flex items-center justify-between gap-2 cursor-pointer ${
                                    selected
                                      ? 'bg-[#20254b] text-white border-white/25 font-medium'
                                      : opt.isSpecial
                                      ? 'bg-[#eef1ff]/75 text-[#303653] border-dashed border-[#d5daf0] hover:bg-white'
                                      : 'bg-white text-[#171b3c] border-[#d5daf0] hover:bg-white'
                                  }`}
                                >
                                  <span>{opt.label}</span>
                                  {selected && <Check className="h-4 w-4 text-[#c8c4f5] shrink-0" />}
                                </button>
                              );
                            })}
                          </div>

                          {hasOtherSelected && (
                            <input
                              type="text"
                              value={ans.otherText ?? ''}
                              onChange={(e) => {
                                const nextVal = e.target.value;
                                setResponses((prev) => {
                                  const curr = prev[q.id] ?? {
                                    questionId: q.id,
                                    selectedOptions: [],
                                    otherText: '',
                                    textAnswer: '',
                                  };
                                  return {
                                    ...prev,
                                    [q.id]: { ...curr, otherText: nextVal },
                                  };
                                });
                              }}
                              placeholder={t('portal.otherPlaceholder')}
                              className="w-full h-10 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13.5px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                            />
                          )}
                        </div>
                      )}

                      <VoiceRecorderControl
                        compact
                        preferredLanguage={language}
                        originalTranscript={ans.originalTranscript ?? ans.textAnswer ?? ''}
                        englishTranslation={ans.englishTranslation ?? ans.textAnswer ?? ''}
                        detectedLanguage={ans.detectedLanguage}
                        transcriptConfidence={ans.transcriptConfidence}
                        confidenceReason={voiceReasons[q.id]}
                        extractedSummary={ans.voiceExtractedRequirement}
                        placeholder={t('portal.optionalAnswerHint')}
                        onTranscribeAudio={async ({ audioBase64, mimeType, durationSeconds, spokenLanguage }) => {
                          const res = await transcribeClientVoiceAnswerApi(token, {
                            accessCode: accessCode.trim().toUpperCase(),
                            otpCode: otpCode.trim() || undefined,
                            questionId: q.id,
                            questionText: q.prompt,
                            questionOptions: q.options.map((o) => o.label),
                            audioBase64,
                            mimeType,
                            durationSeconds,
                            preferredLanguage: spokenLanguage ?? language,
                          });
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
                        readAloudText={q.prompt}
                        onUploadAudioFile={async (file, { durationSeconds, spokenLanguage }, { onProgress, signal }) => {
                          const res = await uploadClientVoiceAnswerApi(
                            token,
                            {
                              file,
                              filename: file.name,
                              accessCode: accessCode.trim().toUpperCase(),
                              otpCode: otpCode.trim() || undefined,
                              questionId: q.id,
                              questionText: q.prompt,
                              preferredLanguage: spokenLanguage ?? language,
                              durationSeconds,
                            },
                            { onProgress, signal }
                          );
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
                        onApplyVoiceResult={(res, mode) => {
                          handleVoiceResultForQuestion(q.id, res, false, mode);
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
                            preferredLanguage: language,
                          });
                          handleVoiceResultForQuestion(q.id, res, true, 'replace');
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
                          setResponses((prev) => {
                            const curr = prev[q.id] ?? {
                              questionId: q.id,
                              selectedOptions: [],
                              otherText: '',
                              textAnswer: '',
                            };
                            return {
                              ...prev,
                              [q.id]: {
                                ...curr,
                                textAnswer: originalTranscript || englishTranslation,
                                originalTranscript,
                                englishTranslation,
                                inputMode: curr.selectedOptions.length > 0 ? 'mixed' : curr.inputMode ?? 'text',
                                userEditedTranscript,
                              },
                            };
                          });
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
                    {t('portal.prioritiesTitle')}
                  </h2>
                  <p className="text-[13px] text-[#66708f] mt-0.5">
                    {t('portal.prioritiesIntro')}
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
                              <Sparkles className="h-3 w-3 text-[#171b3c]" />
                              {t('portal.suggestedAddOn')}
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
                              className={`br-glass-btn p-2.5 rounded-lg border text-left cursor-pointer ${
                                active
                                  ? 'bg-[#20254b] text-white border-white/25'
                                  : 'bg-white text-[#171b3c] border-[#d5daf0] hover:bg-white'
                              }`}
                            >
                              <div className="text-[12.5px] font-semibold">{t(opt.labelKey)}</div>
                              <div
                                className={`text-[10.5px] mt-0.5 ${
                                  active ? 'text-[#c8c4f5]' : 'text-[#66708f]'
                                }`}
                              >
                                {t(opt.hintKey)}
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
                    {t('portal.missingFeatureTitle')}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={newFeatureTitle}
                      onChange={(e) => setNewFeatureTitle(e.target.value)}
                      placeholder={t('portal.featureNamePlaceholder')}
                      className="h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                    />
                    <input
                      type="text"
                      value={newFeatureDesc}
                      onChange={(e) => setNewFeatureDesc(e.target.value)}
                      placeholder={t('portal.featureDescPlaceholder')}
                      className="h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                    />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    leftIcon={<Plus className="h-3.5 w-3.5" />}
                    onClick={handleAddExtraFeature}
                  >
                    {t('portal.addFeature')}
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
                    {t('portal.budgetTitle')}
                  </h2>
                  <p className="text-[13px] text-[#66708f] mt-0.5">
                    {t('portal.budgetIntro')}
                  </p>
                </div>

                <div>
                  <label className="block text-[13px] font-semibold text-[#171b3c] mb-2">
                    {t('portal.budgetRangeLabel')}
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {BUDGET_RANGES.map((range) => (
                      <button
                        key={range.value}
                        type="button"
                        onClick={() => {
                          setExactBudget('');
                          setBudget((b) => ({ ...b, approximateBudget: range.value }));
                        }}
                        className={`br-glass-btn p-2.5 rounded-lg border text-[13px] font-medium cursor-pointer ${
                          budget.approximateBudget === range.value
                            ? 'bg-[#20254b] text-white border-white/25'
                            : 'bg-white text-[#171b3c] border-[#d5daf0] hover:bg-white'
                        }`}
                      >
                        {range.labelKey ? t(range.labelKey) : range.value}
                      </button>
                    ))}
                  </div>
                  <div className="mt-3 grid grid-cols-[110px_1fr] gap-2">
                    <div>
                      <label htmlFor="portal-budget-currency" className="block text-[12px] font-medium text-[#66708f] mb-1">
                        {t('portal.budgetCurrencyLabel')}
                      </label>
                      <select
                        id="portal-budget-currency"
                        value={budgetCurrency}
                        onChange={(e) => applyExactBudget(exactBudget, e.target.value as BudgetCurrency)}
                        className="w-full h-10 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:border-[#7769d8]"
                      >
                        <option value="INR">INR (₹)</option>
                        <option value="USD">USD ($)</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="portal-budget-exact" className="block text-[12px] font-medium text-[#66708f] mb-1">
                        {t('portal.budgetExactLabel')}
                      </label>
                      <input
                        id="portal-budget-exact"
                        inputMode="numeric"
                        value={exactBudget}
                        onChange={(e) => applyExactBudget(e.target.value, budgetCurrency)}
                        placeholder={t('portal.budgetExactPlaceholder')}
                        className="w-full h-10 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:border-[#7769d8]"
                      />
                    </div>
                  </div>
                  <p className="mt-1 text-[12px] text-[#66708f]">{t('portal.budgetExactHint')}</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[13px] font-semibold text-[#171b3c] mb-1.5">
                      {t('portal.flexibilityLabel')}
                    </label>
                    <select
                      value={budget.budgetFlexibility}
                      onChange={(e) =>
                        setBudget((b) => ({
                          ...b,
                          budgetFlexibility: e.target.value as BudgetFlexibility,
                        }))
                      }
                      className="w-full h-10 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                    >
                      <option value="strict">{t('portal.flexStrict')}</option>
                      <option value="somewhat_flexible">{t('portal.flexSomewhat')}</option>
                      <option value="flexible">{t('portal.flexFlexible')}</option>
                      <option value="not_sure">{t('portal.notSureYet')}</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[13px] font-semibold text-[#171b3c] mb-1.5">
                      {t('portal.timelineLabel')}
                    </label>
                    <select
                      value={budget.preferredTimeline}
                      onChange={(e) =>
                        setBudget((b) => ({ ...b, preferredTimeline: e.target.value }))
                      }
                      className="w-full h-10 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                    >
                      {TIMELINE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {t(opt.labelKey)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[13px] font-semibold text-[#171b3c] mb-1.5">
                      {t('portal.phaseLabel')}
                    </label>
                    <select
                      value={budget.willingToPhase}
                      onChange={(e) =>
                        setBudget((b) => ({
                          ...b,
                          willingToPhase: e.target.value as PhasingWillingness,
                        }))
                      }
                      className="w-full h-10 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                    >
                      <option value="yes">{t('portal.phaseYes')}</option>
                      <option value="open_to_it">{t('portal.openToRecommendations')}</option>
                      <option value="no">{t('portal.phaseNo')}</option>
                      <option value="not_sure">{t('portal.notSureYet')}</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[13px] font-semibold text-[#171b3c] mb-1.5">
                      {t('portal.laterLabel')}
                    </label>
                    <select
                      value={budget.essentialOverOptional}
                      onChange={(e) =>
                        setBudget((b) => ({
                          ...b,
                          essentialOverOptional: e.target.value as PhasingWillingness,
                        }))
                      }
                      className="w-full h-10 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                    >
                      <option value="yes">{t('portal.laterYes')}</option>
                      <option value="open_to_it">{t('portal.openToRecommendations')}</option>
                      <option value="no">{t('portal.laterNo')}</option>
                      <option value="not_sure">{t('portal.notSureYet')}</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[13px] font-semibold text-[#171b3c] mb-1.5">
                    {t('portal.notesLabel')}
                  </label>
                  <textarea
                    rows={2}
                    value={budget.additionalNotes ?? ''}
                    onChange={(e) => setBudget((b) => ({ ...b, additionalNotes: e.target.value }))}
                    placeholder={t('portal.notesPlaceholder')}
                    className="w-full p-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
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
                      {t('portal.blueprintFeedbackTitle', { count: blueprintFeedback.length })}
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
                          {fb.targetTitle}: {feedbackActionLabel(fb.clientAction)}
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
                    {t('portal.reviewTitle')}
                  </h2>
                  <p className="text-[13.5px] text-[#66708f] mt-0.5">
                    {t('portal.reviewIntro')}
                  </p>
                </div>

                {submitError && (
                  <div className="rounded-lg bg-[#FBEEED] border border-[#F2C6C4] p-3 text-[13px] text-[#A83834]">
                    {submitError}
                  </div>
                )}

                <div className={`grid grid-cols-1 gap-3 text-[13px] ${blueprintPayload ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`}>
                  <div className="rounded-lg bg-[#eef1ff]/75 border border-[#e6e9f7] p-3.5">
                    <div className="text-[#66708f]">{t('portal.statQuestionsAnswered')}</div>
                    <div className="text-[20px] font-semibold text-[#171b3c] tabular-nums mt-0.5">
                      {
                        Object.values(responses).filter(
                          (r) => r.selectedOptions.length > 0 || r.textAnswer?.trim()
                        ).length
                      }{' '}
                      / {payload.questions.length}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#eef1ff]/75 border border-[#e6e9f7] p-3.5">
                    <div className="text-[#66708f]">{t('portal.statMustHave')}</div>
                    <div className="text-[20px] font-semibold text-[#171b3c] tabular-nums mt-0.5">
                      {Object.values(priorities).filter((p) => p === 'must_have').length +
                        additionalFeatures.filter((a) => a.clientPriority === 'must_have').length}
                    </div>
                  </div>
                  {blueprintPayload && (
                    <div className="rounded-lg bg-[#eef1ff]/75 border border-[#e6e9f7] p-3.5">
                      <div className="text-[#66708f]">{t('portal.statBlueprintReviews')}</div>
                      <div className="text-[20px] font-semibold text-[#171b3c] tabular-nums mt-0.5">
                        {t('portal.blueprintItems', { count: blueprintFeedback.length })}
                      </div>
                    </div>
                  )}
                  <div className="rounded-lg bg-[#eef1ff]/75 border border-[#e6e9f7] p-3.5">
                    <div className="text-[#66708f]">{t('portal.stepBudget')}</div>
                    <div className="text-[14px] font-semibold text-[#171b3c] mt-1">
                      {budgetRangeLabel(budget.approximateBudget)} · {timelineLabel(budget.preferredTimeline)}
                    </div>
                  </div>
                </div>

                <div className="divide-y divide-[#e6e9f7] border border-[#e6e9f7] rounded-lg px-4 bg-white">
                  {payload.questions.map((q) => {
                    const ans = responses[q.id];
                    const txt =
                      ans?.selectedOptions.join(', ') ||
                      ans?.englishTranslation?.trim() ||
                      ans?.textAnswer?.trim() ||
                      ans?.originalTranscript?.trim() ||
                      t('portal.notAnswered');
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
            {draftSaved && (
              <div className="text-right text-[12.5px] font-medium text-[#117A40]">
                {draftSaved.reviews !== null
                  ? t('portal.progressSavedWithBlueprint', {
                      count: draftSaved.answered,
                      reviews: draftSaved.reviews,
                    })
                  : t('portal.progressSaved', { count: draftSaved.answered })}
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
                {t('common.back')}
              </Button>

              <div className="flex items-center gap-2">
                {step < (blueprintPayload ? 5 : 4) && (
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={savingDraft}
                    onClick={() => void handleSaveDraft()}
                  >
                    {savingDraft ? t('common.saving') : t('portal.saveProgress')}
                  </Button>
                )}

                {step < (blueprintPayload ? 5 : 4) ? (
                  <Button
                    type="button"
                    variant="primary"
                    rightIcon={<ArrowRight className="h-4 w-4" />}
                    onClick={() => setStep((s) => ((s + 1) as 1 | 2 | 3 | 4 | 5))}
                  >
                    {t('common.continue')}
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
                      ? t('portal.alreadySubmitted')
                      : submitting
                      ? t('portal.submittingScope')
                      : t('portal.submitForm')}
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}

        {token && (payload || submittedResult) && accessCode.trim() && (
          <div className="mt-6 space-y-6">
            <ClientScopeBaselinePanel token={token} accessCode={accessCode} otpCode={otpCode} />
            <ClientChangeRequestsPanel token={token} accessCode={accessCode} otpCode={otpCode} />
          </div>
        )}
      </main>
    </div>
  );
}
