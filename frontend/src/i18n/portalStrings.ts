import type { SupportedLanguage } from '../types/brief';

export interface PortalLocaleStrings {
  code: SupportedLanguage;
  nativeLabel: string;
  languageLabel: string;
  modeStandard: string;
  modeConversational: string;
  modeLabel: string;
  stepQuestions: string;
  stepPriorities: string;
  stepBudget: string;
  stepBlueprint: string;
  stepReview: string;
  saveDraft: string;
  savingDraft: string;
  nextStep: string;
  previousStep: string;
  submitAll: string;
  submitting: string;
  recordAnswer: string;
  stopRecording: string;
  retryRecording: string;
  uploadAudio: string;
  transcribing: string;
  privacyNotice: string;
  micDeniedFallback: string;
  originalTranscriptLabel: string;
  englishTranslationLabel: string;
  reanalyzeTranscript: string;
  unclearWarning: string;
  extractedSummaryLabel: string;
  skipQuestion: string;
  conversationalIntro: string;
  conversationalProgress: string;
  followUpPromptTitle: string;
  acceptAndNext: string;
  reviewReadyTitle: string;
  optionalAnswerHint: string;
}

export const PORTAL_STRINGS: Record<SupportedLanguage, PortalLocaleStrings> = {
  en: {
    code: 'en',
    nativeLabel: 'English',
    languageLabel: 'Language',
    modeStandard: 'Standard Mode',
    modeConversational: 'Conversational Mode',
    modeLabel: 'Experience',
    stepQuestions: '1. Questions',
    stepPriorities: '2. Feature Priorities',
    stepBudget: '3. Budget & Timeline',
    stepBlueprint: '4. Visual Blueprint',
    stepReview: 'Review & Submit',
    saveDraft: 'Save Draft',
    savingDraft: 'Saving...',
    nextStep: 'Continue',
    previousStep: 'Back',
    submitAll: 'Submit Answers & Update Brief',
    submitting: 'Submitting & Evaluating...',
    recordAnswer: 'Speak Answer',
    stopRecording: 'Stop',
    retryRecording: 'Re-record',
    uploadAudio: 'Upload Audio',
    transcribing: 'Transcribing speech...',
    privacyNotice: 'Voice audio is transcribed in memory and discarded immediately. Raw audio is never saved.',
    micDeniedFallback: 'Microphone access unavailable or denied. You can upload an audio clip or type directly below.',
    originalTranscriptLabel: 'Original Spoken / Entered Text (Editable)',
    englishTranslationLabel: 'English Translation for Review (Editable)',
    reanalyzeTranscript: 'Re-analyze Edited Text',
    unclearWarning: 'Some spoken words sounded unclear. Please review, edit the text, or record again before submitting.',
    extractedSummaryLabel: 'Extracted Requirement Note',
    skipQuestion: 'Skip for now',
    conversationalIntro: 'Answer one question at a time by clicking options, typing, or speaking naturally in English, Hindi, or Marathi.',
    conversationalProgress: 'Question',
    followUpPromptTitle: 'Quick follow-up to prevent assumptions',
    acceptAndNext: 'Save & Next Question',
    reviewReadyTitle: 'All conversational questions reviewed',
    optionalAnswerHint: 'Speak or type any extra details (optional)...',
  },
  hi: {
    code: 'hi',
    nativeLabel: 'हिन्दी (Hindi)',
    languageLabel: 'भाषा / Language',
    modeStandard: 'मानक फ़ॉर्म (Standard)',
    modeConversational: 'संवाद मोड (Conversational)',
    modeLabel: 'मोड',
    stepQuestions: '1. प्रश्न (Questions)',
    stepPriorities: '2. प्राथमिकताएँ (Priorities)',
    stepBudget: '3. बजट व समय (Budget)',
    stepBlueprint: '4. विज़ुअल ब्लूप्रिंट (Blueprint)',
    stepReview: 'समीक्षा और सबमिट',
    saveDraft: 'ड्राफ्ट सहेजें',
    savingDraft: 'सहेजा जा रहा है...',
    nextStep: 'आगे बढ़ें',
    previousStep: 'पीछे',
    submitAll: 'उत्तर सबमिट करें',
    submitting: 'सबमिट हो रहा है...',
    recordAnswer: 'बोलकर उत्तर दें',
    stopRecording: 'रोकें',
    retryRecording: 'फिर से रिकॉर्ड करें',
    uploadAudio: 'ऑडियो अपलोड करें',
    transcribing: 'आवाज़ को टेक्स्ट में बदला जा रहा है...',
    privacyNotice: 'ऑडियो केवल ट्रांसक्रिप्शन के लिए उपयोग होता है और तुरंत हटा दिया जाता है।',
    micDeniedFallback: 'माइक्रोफ़ोन उपलब्ध नहीं है या अनुमति नहीं मिली। आप ऑडियो फ़ाइल अपलोड कर सकते हैं या नीचे टाइप कर सकते हैं।',
    originalTranscriptLabel: 'मूल बोली / लिखी गई भाषा (संपादन योग्य)',
    englishTranslationLabel: 'अंग्रेज़ी अनुवाद समीक्षा (संपादन योग्य)',
    reanalyzeTranscript: 'सुधारे हुए टेक्स्ट का पुनः विश्लेषण करें',
    unclearWarning: 'आवाज़ का कुछ हिस्सा स्पष्ट नहीं था। कृपया टेक्स्ट सुधारें या दोबारा रिकॉर्ड करें।',
    extractedSummaryLabel: 'निकाली गई आवश्यकता',
    skipQuestion: 'अभी छोड़ें',
    conversationalIntro: 'एक समय में एक प्रश्न का उत्तर चुनकर, टाइप करके, या अंग्रेज़ी/हिन्दी/मराठी में बोलकर दें।',
    conversationalProgress: 'प्रश्न',
    followUpPromptTitle: 'स्पष्टता के लिए एक छोटा अतिरिक्त प्रश्न',
    acceptAndNext: 'सहेजें और अगला प्रश्न',
    reviewReadyTitle: 'सभी प्रश्नों की समीक्षा पूरी हुई',
    optionalAnswerHint: 'यहाँ बोलकर या टाइप करके अतिरिक्त विवरण जोड़ें (वैकल्पिक)...',
  },
  mr: {
    code: 'mr',
    nativeLabel: 'मराठी (Marathi)',
    languageLabel: 'भाषा / Language',
    modeStandard: 'मानक फॉर्म (Standard)',
    modeConversational: 'संवाद मोड (Conversational)',
    modeLabel: 'मोड',
    stepQuestions: '1. प्रश्न (Questions)',
    stepPriorities: '2. प्राधान्यक्रम (Priorities)',
    stepBudget: '3. बजेट आणि वेळ (Budget)',
    stepBlueprint: '4. व्हिज्युअल ब्लूप्रिंट',
    stepReview: 'पडताळणी आणि सबमिट',
    saveDraft: 'मसुदा जतन करा',
    savingDraft: 'जतन होत आहे...',
    nextStep: 'पुढे जा',
    previousStep: 'मागे',
    submitAll: 'उत्तरे सबमिट करा',
    submitting: 'सबमिट होत आहे...',
    recordAnswer: 'बोलून उत्तर द्या',
    stopRecording: 'थांबा',
    retryRecording: 'पुन्हा रेकॉर्ड करा',
    uploadAudio: 'ऑडिओ अपलोड करा',
    transcribing: 'आवाजाचे मजकुरात रूपांतर होत आहे...',
    privacyNotice: 'तुमचा आवाज फक्त मजकुरासाठी वापरला जातो आणि लगेच नष्ट केला जातो.',
    micDeniedFallback: 'मायक्रोफोन उपलब्ध नाही किंवा परवानगी नाकारली आहे. तुम्ही ऑडिओ फाइल अपलोड करू शकता किंवा खाली टाइप करू शकता.',
    originalTranscriptLabel: 'मूळ बोललेला / लिहिलेला मजकूर (संपादित करण्यायोग्य)',
    englishTranslationLabel: 'इंग्रजी भाषांतर पडताळणी (संपादित करण्यायोग्य)',
    reanalyzeTranscript: 'दुरुस्त मजकुराचे पुन्हा विश्लेषण करा',
    unclearWarning: 'बोलण्याचा काही भाग अस्पष्ट होता. कृपया मजकूर तपासा किंवा पुन्हा रेकॉर्ड करा.',
    extractedSummaryLabel: 'स्पष्ट केलेली आवश्यकता',
    skipQuestion: 'सध्या वगळा',
    conversationalIntro: 'एका वेळी एका प्रश्नाचे उत्तर पर्याय निवडून, टाइप करून, किंवा इंग्रजी/हिंदी/मराठीत बोलून द्या.',
    conversationalProgress: 'प्रश्न',
    followUpPromptTitle: 'स्पष्टतेसाठी एक छोटा पुढील प्रश्न',
    acceptAndNext: 'जतन करा आणि पुढचा प्रश्न',
    reviewReadyTitle: 'सर्व प्रश्नांची तपासणी पूर्ण झाली',
    optionalAnswerHint: 'येथे बोलून किंवा टाइप करून अतिरिक्त माहिती लिहा (ऐच्छिक)...',
  },
};

export const SUPPORTED_LANGUAGE_OPTIONS: Array<{ code: SupportedLanguage; label: string }> = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'हिन्दी (Hindi)' },
  { code: 'mr', label: 'मराठी (Marathi)' },
];

export function formatLanguageTag(code?: string | null): string {
  if (!code) return 'Unknown';
  const map: Record<string, string> = {
    en: 'English',
    hi: 'Hindi (हिन्दी)',
    mr: 'Marathi (मराठी)',
    'hi-en': 'Hinglish (Hindi + English)',
    'mr-en': 'Marathi + English',
    unknown: 'Unidentified',
  };
  return map[code] || code;
}
