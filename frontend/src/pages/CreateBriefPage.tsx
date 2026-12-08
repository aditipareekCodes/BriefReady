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

interface SamplePreset {
  id: string;
  label: string;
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
    label: 'Clear Request',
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
    label: 'Vague Request',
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
    label: 'Missing Decisions',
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
    label: 'Contradictory Request',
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
      setErrorMsg('Please enter a project name.');
      return;
    }
    if (!clientName.trim()) {
      setErrorMsg('Please enter the client or stakeholder name.');
      return;
    }
    if (rawClientRequest.trim().length < 20) {
      setErrorMsg('Please paste at least 20 characters of the original client request.');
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
      setErrorMsg(err instanceof Error ? err.message : 'Failed to analyze client request.');
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      {/* Focused Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-semibold text-[#171b3c] tracking-tight">
            New Project
          </h1>
          <p className="text-[13.5px] text-[#66708f] mt-0.5">
            Paste client emails, chat threads, or meeting notes to organize requirements supported by client messages and spot missing decisions.
          </p>
        </div>

        {/* Compact Sample Presets */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[12px] text-[#66708f] mr-1">Samples:</span>
          {SAMPLE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset)}
              className="br-glass-btn px-2.5 py-1 rounded-lg bg-white/70 border border-white/95 hover:border-[#b7b0f0] hover:bg-white text-[12px] font-medium text-[#171b3c] shadow-[0_2px_8px_rgba(76,91,150,0.06)] cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Form */}
      <Card padding="lg">
        <form onSubmit={handleSubmit} className="space-y-5">
          {errorMsg && (
            <div className="rounded-xl bg-[#FBEEED] border border-[#F2C6C4] p-3.5 flex items-start gap-2.5 text-[13px] text-[#A83834]">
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
                  Switch to Automatic Mode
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
                Project Name <span className="text-[#D9534F]">*</span>
              </label>
              <input
                id="brief-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Veloce B2B Ordering Portal"
                className="w-full h-10 px-3 rounded-xl bg-white/75 border border-[#d6dbf3] text-[13.5px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                required
              />
            </div>

            <div>
              <label
                htmlFor="client-name"
                className="block text-[12.5px] font-medium text-[#171b3c] mb-1.5"
              >
                Client Name <span className="text-[#D9534F]">*</span>
              </label>
              <input
                id="client-name"
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="e.g., Veloce Roasters"
                className="w-full h-10 px-3 rounded-xl bg-white/75 border border-[#d6dbf3] text-[13.5px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                required
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="client-email"
                className="block text-[12.5px] font-medium text-[#171b3c] mb-1.5"
              >
                Client Email <span className="text-[11.5px] text-[#66708f] font-normal">(optional — recognizes returning clients &amp; saved preferences)</span>
              </label>
              <input
                id="client-email"
                type="email"
                value={clientEmail}
                onChange={(e) => setClientEmail(e.target.value)}
                placeholder="e.g., founder@veloce.co"
                className="w-full h-10 px-3 rounded-xl bg-white/75 border border-[#d6dbf3] text-[13.5px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="target-deadline"
                className="block text-[12.5px] font-medium text-[#171b3c] mb-1.5"
              >
                Deadline
              </label>
              <input
                id="target-deadline"
                type="text"
                value={targetDeadline}
                onChange={(e) => setTargetDeadline(e.target.value)}
                placeholder="e.g., 2027-02-15"
                className="w-full h-10 px-3 rounded-xl bg-white/75 border border-[#d6dbf3] text-[13.5px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
              />
            </div>

            <div>
              <label
                htmlFor="budget-range"
                className="block text-[12.5px] font-medium text-[#171b3c] mb-1.5"
              >
                Budget
              </label>
              <input
                id="budget-range"
                type="text"
                value={budgetRange}
                onChange={(e) => setBudgetRange(e.target.value)}
                placeholder="e.g., $18,000 - $24,000"
                className="w-full h-10 px-3 rounded-xl bg-white/75 border border-[#d6dbf3] text-[13.5px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
              />
            </div>

            <div>
              <label
                htmlFor="project-context"
                className="block text-[12.5px] font-medium text-[#171b3c] mb-1.5"
              >
                Short Context
              </label>
              <input
                id="project-context"
                type="text"
                value={projectContext}
                onChange={(e) => setProjectContext(e.target.value)}
                placeholder="e.g., Replacing spreadsheet orders"
                className="w-full h-10 px-3 rounded-xl bg-white/75 border border-[#d6dbf3] text-[13.5px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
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
                Original Client Request <span className="text-[#D9534F]">*</span>
              </label>
              <span className="text-[11.5px] text-[#66708f] tabular-nums">
                {rawClientRequest.length} characters
              </span>
            </div>
            <textarea
              id="raw-request"
              rows={11}
              value={rawClientRequest}
              onChange={(e) => setRawClientRequest(e.target.value)}
              placeholder="Paste client emails, WhatsApp messages, or call notes here. Example: 'We need a booking website where clients pay a deposit online, get email reminders, and staff can approve dates...'"
              className="w-full p-4 rounded-2xl bg-white/75 border border-[#d6dbf3] text-[14px] text-[#171b3c] leading-relaxed focus:outline-none focus:bg-white focus:border-[#7769d8]"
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
              <span>Advanced Settings</span>
            </button>

            {showAdvanced && (
              <div className="mt-3 p-4 rounded-xl bg-[#f4f6ff]/80 border border-[#e6e9f7] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-[12.5px] font-semibold text-[#171b3c]">
                    Analysis Mode
                  </div>
                  <div className="text-[12px] text-[#66708f]">
                    Automatic chooses the best available organizer for your workspace.
                  </div>
                </div>
                <select
                  id="analysis-mode"
                  value={mode}
                  onChange={(e) => setMode(e.target.value as 'auto' | 'demo' | 'gemini')}
                  className="h-9 px-3 rounded-xl bg-white border border-[#d6dbf3] text-[13px] font-medium text-[#171b3c] focus:outline-none focus:border-[#7769d8]"
                >
                  <option value="auto">
                    Automatic (Recommended)
                  </option>
                  {backendHealth.geminiConfigured && (
                    <option value="gemini">Enhanced Smart Analysis</option>
                  )}
                  <option value="demo">Standard Offline Analysis</option>
                </select>
              </div>
            )}
          </div>

          {/* Footer Submit & Subtle Anti-Hallucination Note */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
            <div className="flex items-start gap-2 text-[12px] text-[#66708f] max-w-md">
              <ShieldCheck className="h-4 w-4 text-[#18A957] shrink-0 mt-0.5" />
              <span>
                Every confirmed item stays linked to the original client message. Unclear items and missing details turn into questions for your client.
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
              {isAnalyzing ? 'Analyzing Request...' : 'Analyze Client Request'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
