import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  HelpCircle,
  Loader2,
  ScanSearch,
  Sparkles,
} from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { HelpTip } from '../components/ui/HelpTip';
import { useBriefStore } from '../hooks/briefContext';
import {
  listVagueTermsApi,
  resolveVagueTermApi,
  scanVagueTermsApi,
} from '../services/api';
import type { VagueTermItem } from '../types/brief';

export function VagueWordDecoderPage() {
  const { activeBrief, refreshBriefs, showToast } = useBriefStore();
  const [terms, setTerms] = useState<VagueTermItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [customInputs, setCustomInputs] = useState<Record<string, string>>({});
  const [selectedOpts, setSelectedOpts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const briefId = activeBrief?.id;

  const loadTerms = useCallback(async () => {
    if (!briefId) return;
    setLoading(true);
    try {
      const data = await listVagueTermsApi(briefId);
      setTerms(data);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load vague terms.', 'error');
    } finally {
      setLoading(false);
    }
  }, [briefId, showToast]);

  useEffect(() => {
    void loadTerms();
  }, [loadTerms]);

  const handleScan = async (mode: 'auto' | 'demo' | 'gemini' = 'auto') => {
    if (!briefId) return;
    setScanning(true);
    try {
      const data = await scanVagueTermsApi(briefId, mode);
      setTerms(data);
      showToast('Scanned project request for subjective vague wording.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Scan failed.', 'error');
    } finally {
      setScanning(false);
    }
  };

  const handleSaveResolution = async (term: VagueTermItem, requestMore = false) => {
    if (!briefId) return;
    setSavingId(term.id);
    try {
      const updated = await resolveVagueTermApi(briefId, term.id, {
        selectedOptionId: selectedOpts[term.id] || term.selectedOptionId || undefined,
        customAnswer: customInputs[term.id] || term.customAnswer || undefined,
        requestFurtherClarification: requestMore,
        approveClarification: !requestMore,
      });
      setTerms((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      if (!requestMore) {
        await refreshBriefs();
        showToast(`Clarified '${term.vagueTerm}' and updated requirement evidence.`, 'success');
      } else {
        showToast('Marked as needing further client clarification.', 'info');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save clarification.', 'error');
    } finally {
      setSavingId(null);
    }
  };

  if (!activeBrief) {
    return (
      <EmptyState
        icon={<ScanSearch className="h-6 w-6" />}
        title="No active project selected"
        description="Select a project brief to decode subjective words into measurable requirements."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-[26px] font-semibold text-[#171b3c]">Vague-Word Decoder</h1>
            <HelpTip
              term="Measurable Requirements"
              explanation="Detects subjective terms ('modern', 'fast', 'secure', 'simple', 'scalable') in client notes without flagging already-specific metrics, then turns approved choices into traceable requirement updates."
            />
          </div>
          <p className="text-[14px] text-[#66708f] mt-1">
            Convert subjective phrases in <strong className="text-[#171b3c]">{activeBrief.name}</strong>{' '}
            into concrete, verifiable specifications.
          </p>
        </div>

        <Button
          variant="lime"
          size="sm"
          disabled={scanning || loading}
          leftIcon={<Sparkles className="h-3.5 w-3.5" />}
          onClick={() => void handleScan('auto')}
        >
          {scanning ? 'Scanning...' : 'Scan Request Notes'}
        </Button>
      </div>

      {loading ? (
        <Card padding="lg" className="flex items-center justify-center gap-2 py-12 text-[#66708f]">
          <Loader2 className="h-5 w-5 animate-spin text-[#7769d8]" />
          <span>Detecting subjective expressions...</span>
        </Card>
      ) : terms.length === 0 ? (
        <Card padding="lg" className="text-center py-10 space-y-2">
          <CheckCircle2 className="h-7 w-7 text-[#56a678] mx-auto" />
          <p className="text-[15px] font-semibold text-[#171b3c]">
            No unclarified vague expressions found
          </p>
          <p className="text-[13px] text-[#66708f]">
            Already-specific measurable criteria are preserved automatically. Click Scan Request Notes to re-check.
          </p>
        </Card>
      ) : (
        <div className="space-y-4">
          {terms.map((term) => {
            const chosenOpt = selectedOpts[term.id] ?? term.selectedOptionId ?? '';
            return (
              <Card key={term.id} padding="lg" className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2.5 py-0.5 rounded-lg bg-[#fff4de] border border-[#f5d598] text-[#8a5d00] text-[12px] font-semibold">
                        “{term.vagueTerm}”
                      </span>
                      {term.requirementCode && (
                        <span className="px-2 py-0.5 rounded-md bg-[#eef0fc] text-[#5148a9] text-[11px] font-semibold">
                          Linked: {term.requirementCode}
                        </span>
                      )}
                      <Badge
                        tone={
                          term.status === 'clarified'
                            ? 'success'
                            : term.status === 'needs_follow_up'
                              ? 'warning'
                              : 'neutral'
                        }
                      >
                        {term.status === 'clarified'
                          ? 'Clarified & Approved'
                          : term.status === 'needs_follow_up'
                            ? 'Further Clarification Requested'
                            : 'Needs Measurable Choice'}
                      </Badge>
                    </div>

                    <p className="text-[13px] text-[#4c5577] mt-2">
                      <strong className="text-[#171b3c]">Original statement:</strong> “
                      {term.originalSentence}”
                    </p>
                    <p className="text-[12.5px] text-[#66708f] mt-1">{term.whyAmbiguous}</p>
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-[13px] font-semibold text-[#171b3c] flex items-center gap-1.5">
                    <HelpCircle className="h-4 w-4 text-[#7769d8]" />
                    {term.clarificationQuestion}
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                    {term.options.map((opt) => {
                      const active = chosenOpt === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setSelectedOpts((prev) => ({ ...prev, [term.id]: opt.id }))
                          }
                          className={`text-left rounded-xl border p-3 transition ${
                            active
                              ? 'bg-[#f4f1ff] border-[#7769d8] shadow-[0_4px_14px_rgba(119,105,216,0.14)]'
                              : 'bg-white/75 border-[#e6e9f7] hover:border-[#b5aeff]'
                          }`}
                        >
                          <p className="text-[12.5px] font-semibold text-[#171b3c]">{opt.label}</p>
                          <p className="text-[11.5px] text-[#66708f] mt-1">{opt.explanation}</p>
                          <p className="text-[11px] text-[#5148a9] mt-2 font-medium">
                            Measurable spec: {opt.measurableTarget}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
                  <input
                    type="text"
                    placeholder="Or enter a custom measurable requirement..."
                    value={customInputs[term.id] ?? term.customAnswer ?? ''}
                    onChange={(e) =>
                      setCustomInputs((prev) => ({ ...prev, [term.id]: e.target.value }))
                    }
                    className="flex-1 px-3 py-2 rounded-xl border border-[#e6e9f7] bg-white/85 text-[13px] text-[#171b3c]"
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={savingId === term.id}
                    onClick={() => void handleSaveResolution(term, true)}
                  >
                    Ask Further Clarification
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={savingId === term.id}
                    onClick={() => void handleSaveResolution(term, false)}
                  >
                    {savingId === term.id ? 'Saving...' : 'Approve & Save to Brief'}
                  </Button>
                </div>

                {term.clarifiedRequirement && (
                  <div className="rounded-xl bg-[#edf8f1] border border-[#b7e2c7] px-3.5 py-2.5 text-[12.5px] text-[#1f5e39]">
                    <strong>Confirmed Specification:</strong> {term.clarifiedRequirement}{' '}
                    {term.approvedBy && (
                      <span className="text-[11px] opacity-80">
                        (Approved by {term.approvedBy})
                      </span>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
