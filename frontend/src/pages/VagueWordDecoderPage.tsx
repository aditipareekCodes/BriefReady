import { useCallback, useEffect, useState, type ReactNode } from 'react';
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
import { useI18n } from '../i18n';
import {
  listVagueTermsApi,
  resolveVagueTermApi,
  scanVagueTermsApi,
} from '../services/api';
import type { VagueTermItem } from '../types/brief';

/** Render a translated sentence with a React node substituted for one `{token}` placeholder. */
function withNode(template: string, token: string, node: ReactNode): ReactNode {
  const [before, after = ''] = template.split(`{${token}}`);
  return (
    <>
      {before}
      {node}
      {after}
    </>
  );
}

export function VagueWordDecoderPage() {
  const { activeBrief, refreshBriefs, showToast } = useBriefStore();
  const { t } = useI18n();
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
      showToast(err instanceof Error ? err.message : t('vague.loadError'), 'error');
    } finally {
      setLoading(false);
    }
  }, [briefId, showToast, t]);

  useEffect(() => {
    void loadTerms();
  }, [loadTerms]);

  const handleScan = async (mode: 'auto' | 'demo' | 'gemini' = 'auto') => {
    if (!briefId) return;
    setScanning(true);
    try {
      const data = await scanVagueTermsApi(briefId, mode);
      setTerms(data);
      showToast(t('vague.scanSuccess'), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('vague.scanError'), 'error');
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
        showToast(t('vague.clarifiedToast', { term: term.vagueTerm }), 'success');
      } else {
        showToast(t('vague.followUpToast'), 'info');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('vague.saveError'), 'error');
    } finally {
      setSavingId(null);
    }
  };

  if (!activeBrief) {
    return (
      <EmptyState
        icon={<ScanSearch className="h-6 w-6" />}
        title={t('common.noActiveProject')}
        description={t('vague.emptyDescription')}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-[26px] font-semibold text-[#0C0A08]">{t('vague.title')}</h1>
            <HelpTip term={t('vague.helpTerm')} explanation={t('vague.helpExplanation')} />
          </div>
          <p className="text-[14px] text-[#6D6C6B] mt-1">
            {withNode(
              t('vague.subtitle'),
              'project',
              <strong className="text-[#0C0A08]">{activeBrief.name}</strong>
            )}
          </p>
        </div>

        <Button
          variant="lime"
          size="sm"
          disabled={scanning || loading}
          leftIcon={<Sparkles className="h-3.5 w-3.5" />}
          onClick={() => void handleScan('auto')}
        >
          {scanning ? t('vague.scanning') : t('vague.scanNotes')}
        </Button>
      </div>

      {loading ? (
        <Card padding="lg" className="flex items-center justify-center gap-2 py-12 text-[#6D6C6B]">
          <Loader2 className="h-5 w-5 animate-spin text-[#0C0A08]" />
          <span>{t('vague.detecting')}</span>
        </Card>
      ) : terms.length === 0 ? (
        <Card padding="lg" className="text-center py-10 space-y-2">
          <CheckCircle2 className="h-7 w-7 text-[#56a678] mx-auto" />
          <p className="text-[15px] font-semibold text-[#0C0A08]">
            {t('vague.noTermsTitle')}
          </p>
          <p className="text-[13px] text-[#6D6C6B]">
            {t('vague.noTermsHint')}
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
                        <span className="px-2 py-0.5 rounded-md bg-[#F4F2F0] text-[#0C0A08] text-[11px] font-semibold">
                          {t('vague.linked', { code: term.requirementCode })}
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
                          ? t('vague.statusClarified')
                          : term.status === 'needs_follow_up'
                            ? t('vague.statusFollowUp')
                            : t('vague.statusDetected')}
                      </Badge>
                    </div>

                    <p className="text-[13px] text-[#4B4947] mt-2">
                      <strong className="text-[#0C0A08]">{t('vague.originalStatement')}</strong> “
                      {term.originalSentence}”
                    </p>
                    <p className="text-[12.5px] text-[#6D6C6B] mt-1">{term.whyAmbiguous}</p>
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-[13px] font-semibold text-[#0C0A08] flex items-center gap-1.5">
                    <HelpCircle className="h-4 w-4 text-[#0C0A08]" />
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
                          className={`text-left rounded-lg border p-3 transition ${
                            active
                              ? 'bg-[#FAF9F7] border-[#1A1919]'
                              : 'bg-white border-[#E5E2DF] hover:border-[#B9B4B0]'
                          }`}
                        >
                          <p className="text-[12.5px] font-semibold text-[#0C0A08]">{opt.label}</p>
                          <p className="text-[11.5px] text-[#6D6C6B] mt-1">{opt.explanation}</p>
                          <p className="text-[11px] text-[#0C0A08] mt-2 font-medium">
                            {t('vague.measurableSpec', { target: opt.measurableTarget })}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
                  <input
                    type="text"
                    placeholder={t('vague.customPlaceholder')}
                    value={customInputs[term.id] ?? term.customAnswer ?? ''}
                    onChange={(e) =>
                      setCustomInputs((prev) => ({ ...prev, [term.id]: e.target.value }))
                    }
                    className="flex-1 px-3 py-2 rounded-lg border border-[#E5E2DF] bg-white text-[13px] text-[#0C0A08]"
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={savingId === term.id}
                    onClick={() => void handleSaveResolution(term, true)}
                  >
                    {t('vague.askFurther')}
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={savingId === term.id}
                    onClick={() => void handleSaveResolution(term, false)}
                  >
                    {savingId === term.id ? t('common.saving') : t('vague.approveSave')}
                  </Button>
                </div>

                {term.clarifiedRequirement && (
                  <div className="rounded-lg bg-[#edf8f1] border border-[#b7e2c7] px-3.5 py-2.5 text-[12.5px] text-[#1f5e39]">
                    <strong>{t('vague.confirmedSpec')}</strong> {term.clarifiedRequirement}{' '}
                    {term.approvedBy && (
                      <span className="text-[11px] opacity-80">
                        {t('vague.approvedBy', { name: term.approvedBy })}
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
