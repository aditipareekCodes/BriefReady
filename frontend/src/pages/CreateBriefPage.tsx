import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Loader2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { useBriefStore } from '../hooks/briefContext';
import { useI18n, type TranslationKey } from '../i18n';

interface SamplePreset {
  id: string;
  labelKey: TranslationKey;
  name: string;
  clientName: string;
  projectContext: string;
  targetDeadline: string;
  budgetRange: string;
  rawClientRequest: string;
}

const SAMPLE_PRESETS: SamplePreset[] = [
  {
    id: 'clear',
    labelKey: 'briefs.presetClear',
    name: 'FieldOps Dispatch Portal',
    clientName: 'Apex Solar Services',
    projectContext: 'Internal dispatch web app for scheduling 25 residential solar technicians.',
    targetDeadline: '2027-03-01',
    budgetRange: '$22,000 - $28,000',
    rawClientRequest:
      'We need a technician dispatch web portal before March 1, 2027. Dispatchers must log in with Google SSO, view a weekly calendar of technician assignments, and drag-and-drop jobs to reassign crews. Technicians must log in on mobile browsers to view their daily job list, upload 3 completion photos per site, and capture the homeowner signature. Export completed jobs as CSV for payroll every Friday. No billing or invoicing features in v1.',
  },
  {
    id: 'vague',
    labelKey: 'briefs.presetVague',
    name: 'Next-Gen Creator Hub',
    clientName: 'Luminary Media',
    projectContext: 'Creator collaboration & asset review platform.',
    targetDeadline: '',
    budgetRange: '',
    rawClientRequest:
      'Hey! We want a super sleek, intuitive, modern AI-powered workspace for creators and brands to collaborate seamlessly. It should be fast, flexible, and scalable with smart notifications and some kind of analytics dashboard. Maybe add payments or subscriptions later if needed. Let us know how fast we can launch something awesome ASAP!',
  },
  {
    id: 'missing',
    labelKey: 'briefs.presetMissing',
    name: 'Campus Shuttle Booking',
    clientName: 'Westridge University',
    projectContext: 'Student evening shuttle reservation app.',
    targetDeadline: '2027-02-01',
    budgetRange: '$15,000',
    rawClientRequest:
      'Students should book an evening campus shuttle seat from a mobile web page and receive a boarding pass code. Drivers need a tablet screen showing passenger names at each stop. Admins should be able to add or pause shuttle routes.',
  },
  {
    id: 'contradictory',
    labelKey: 'briefs.presetContradictory',
    name: 'FinPulse Client Vault',
    clientName: 'Harborview Advisory',
    projectContext: 'Client wealth document portal.',
    targetDeadline: '2027-01-20',
    budgetRange: '$12,000',
    rawClientRequest:
      'Keep the v1 super lean and simple so we can ship in 3 weeks on a small budget. Clients should not have to create accounts or log in—just open a public link. At the same time, every client must see their personal saved tax vault, private portfolio analytics, and real-time custom ERP sync with our legacy desktop accounting server.',
  },
];

export function CreateBriefPage() {
  const navigate = useNavigate();
  const { t } = useI18n();
  const { createAndAnalyzeBrief, backendHealth, isAnalyzing, settings } = useBriefStore();

  const [name, setName] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [projectContext, setProjectContext] = useState('');
  const [targetDeadline, setTargetDeadline] = useState('');
  const [budgetRange, setBudgetRange] = useState('');
  const [rawClientRequest, setRawClientRequest] = useState('');
  const [mode, setMode] = useState<'auto' | 'demo' | 'gemini'>(settings.preferredAnalysisMode);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const applyPreset = (preset: SamplePreset) => {
    setName(preset.name);
    setClientName(preset.clientName);
    setProjectContext(preset.projectContext);
    setTargetDeadline(preset.targetDeadline);
    setBudgetRange(preset.budgetRange);
    setRawClientRequest(preset.rawClientRequest);
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!name.trim()) {
      setErrorMsg(t('briefs.errNameRequired'));
      return;
    }
    if (!clientName.trim()) {
      setErrorMsg(t('briefs.errClientRequired'));
      return;
    }
    if (rawClientRequest.trim().length < 20) {
      setErrorMsg(t('briefs.errRequestTooShort'));
      return;
    }

    try {
      await createAndAnalyzeBrief({
        name,
        clientName,
        clientEmail: clientEmail.trim() || undefined,
        rawClientRequest,
        projectContext,
        targetDeadline,
        budgetRange,
        mode,
      });
      navigate('/app/analysis');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('briefs.errAnalyzeFailed'));
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      {/* Focused Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-semibold text-[#171b3c] tracking-tight">
            {t('briefs.newProject')}
          </h1>
          <p className="text-[13.5px] text-[#66708f] mt-0.5">
            {t('briefs.createSubtitle')}
          </p>
        </div>

        {/* Compact Sample Presets */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[12px] text-[#66708f] mr-1">{t('briefs.samples')}</span>
          {SAMPLE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset)}
              className="br-glass-btn px-2.5 py-1 rounded-lg bg-white border border-[#e6e9f7] hover:border-[#8e82e9] hover:bg-white text-[12px] font-medium text-[#171b3c] cursor-pointer"
            >
              {t(preset.labelKey)}
            </button>
          ))}
        </div>
      </div>

      {/* Main Form */}
      <Card padding="lg">
        <form onSubmit={handleSubmit} className="space-y-5">
          {errorMsg && (
            <div className="rounded-lg bg-[#FBEEED] border border-[#F2C6C4] p-3.5 flex items-start gap-2.5 text-[13px] text-[#A83834]">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <div className="flex-1">{errorMsg}</div>
              {mode === 'gemini' && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setMode('auto');
                    setErrorMsg(null);
                  }}
                >
                  {t('briefs.switchToAuto')}
                </Button>
              )}
            </div>
          )}

          {/* Core Project Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="brief-name"
                className="block text-[12.5px] font-medium text-[#171b3c] mb-1.5"
              >
                {t('briefs.projectNameLabel')} <span className="text-[#D9534F]">*</span>
              </label>
              <input
                id="brief-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('briefs.projectNamePlaceholder')}
                className="w-full h-10 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13.5px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                required
              />
            </div>

            <div>
              <label
                htmlFor="client-name"
                className="block text-[12.5px] font-medium text-[#171b3c] mb-1.5"
              >
                {t('briefs.clientNameLabel')} <span className="text-[#D9534F]">*</span>
              </label>
              <input
                id="client-name"
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder={t('briefs.clientNamePlaceholder')}
                className="w-full h-10 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13.5px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                required
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="client-email"
                className="block text-[12.5px] font-medium text-[#171b3c] mb-1.5"
              >
                {t('briefs.clientEmailLabel')} <span className="text-[11.5px] text-[#66708f] font-normal">{t('briefs.clientEmailHint')}</span>
              </label>
              <input
                id="client-email"
                type="email"
                value={clientEmail}
                onChange={(e) => setClientEmail(e.target.value)}
                placeholder={t('briefs.clientEmailPlaceholder')}
                className="w-full h-10 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13.5px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="target-deadline"
                className="block text-[12.5px] font-medium text-[#171b3c] mb-1.5"
              >
                {t('briefs.deadlineLabel')}
              </label>
              <input
                id="target-deadline"
                type="text"
                value={targetDeadline}
                onChange={(e) => setTargetDeadline(e.target.value)}
                placeholder={t('briefs.deadlinePlaceholder')}
                className="w-full h-10 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13.5px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
              />
            </div>

            <div>
              <label
                htmlFor="budget-range"
                className="block text-[12.5px] font-medium text-[#171b3c] mb-1.5"
              >
                {t('briefs.budgetLabel')}
              </label>
              <input
                id="budget-range"
                type="text"
                value={budgetRange}
                onChange={(e) => setBudgetRange(e.target.value)}
                placeholder={t('briefs.budgetPlaceholder')}
                className="w-full h-10 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13.5px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
              />
            </div>

            <div>
              <label
                htmlFor="project-context"
                className="block text-[12.5px] font-medium text-[#171b3c] mb-1.5"
              >
                {t('briefs.contextLabel')}
              </label>
              <input
                id="project-context"
                type="text"
                value={projectContext}
                onChange={(e) => setProjectContext(e.target.value)}
                placeholder={t('briefs.contextPlaceholder')}
                className="w-full h-10 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13.5px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
              />
            </div>
          </div>

          {/* Prominent Original Client Request */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="raw-request"
                className="block text-[13px] font-semibold text-[#171b3c]"
              >
                {t('briefs.rawRequestLabel')} <span className="text-[#D9534F]">*</span>
              </label>
              <span className="text-[11.5px] text-[#66708f] tabular-nums">
                {t('briefs.characterCount', { count: rawClientRequest.length })}
              </span>
            </div>
            <textarea
              id="raw-request"
              rows={11}
              value={rawClientRequest}
              onChange={(e) => setRawClientRequest(e.target.value)}
              placeholder={t('briefs.rawRequestPlaceholder')}
              className="w-full p-4 rounded-xl bg-white border border-[#d5daf0] text-[14px] text-[#171b3c] leading-relaxed focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
              required
            />
          </div>

          {/* Collapsible Advanced Settings */}
          <div className="border-t border-[#e6e9f7] pt-3">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#66708f] hover:text-[#171b3c] cursor-pointer"
            >
              {showAdvanced ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
              <span>{t('briefs.advancedSettings')}</span>
            </button>

            {showAdvanced && (
              <div className="mt-3 p-4 rounded-lg bg-[#eef1ff]/75 border border-[#e6e9f7] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-[12.5px] font-semibold text-[#171b3c]">
                    {t('briefs.analysisMode')}
                  </div>
                  <div className="text-[12px] text-[#66708f] mt-0.5">
                    {mode === 'gemini'
                      ? t('briefs.modeGeminiDesc')
                      : mode === 'demo'
                      ? t('briefs.modeDemoDesc')
                      : t('briefs.modeAutoDesc')}
                  </div>
                </div>
                <select
                  id="analysis-mode"
                  value={mode}
                  onChange={(e) => setMode(e.target.value as 'auto' | 'demo' | 'gemini')}
                  className="h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] font-medium text-[#171b3c] focus:outline-none focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                >
                  <option value="auto">
                    {t('briefs.modeAuto')}
                  </option>
                  {backendHealth.geminiConfigured && (
                    <option value="gemini">{t('briefs.modeGemini')}</option>
                  )}
                  <option value="demo">{t('briefs.modeDemo')}</option>
                </select>
              </div>
            )}
          </div>

          {/* Footer Submit & Subtle Anti-Hallucination Note */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
            <div className="flex items-start gap-2 text-[12px] text-[#66708f] max-w-md">
              <ShieldCheck className="h-4 w-4 text-[#18A957] shrink-0 mt-0.5" />
              <span>
                {t('briefs.trustNote')}
              </span>
            </div>

            <Button
              type="submit"
              variant="lime"
              size="lg"
              disabled={isAnalyzing}
              leftIcon={
                isAnalyzing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )
              }
              rightIcon={!isAnalyzing ? <ArrowRight className="h-4 w-4" /> : undefined}
            >
              {isAnalyzing ? t('briefs.analyzingRequest') : t('briefs.analyzeRequest')}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
