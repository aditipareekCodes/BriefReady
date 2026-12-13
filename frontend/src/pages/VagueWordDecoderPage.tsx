import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  CheckCircle2,
  HelpCircle,
  Loader2,
  MessageSquareQuote,
  ScanSearch,
  Sparkles,
} from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { HelpTip } from '../components/ui/HelpTip';
import { ScoreBar } from '../components/ui/ScoreBar';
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

type TermFilter = 'all' | 'pending' | 'clarified';

export function VagueWordDecoderPage() {
  const { activeBrief, refreshBriefs, showToast } = useBriefStore();
  const { t } = useI18n();
  const [terms, setTerms] = useState<VagueTermItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [filter, setFilter] = useState<TermFilter>('all');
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
      setTerms((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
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

  const clarifiedCount = useMemo(
    () => terms.filter((item) => item.status === 'clarified').length,
    [terms]
  );
  const pendingCount = terms.length - clarifiedCount;
  const progressPct = terms.length > 0 ? Math.round((clarifiedCount / terms.length) * 100) : 100;

  const visibleTerms = useMemo(() => {
    if (filter === 'pending') return terms.filter((item) => item.status !== 'clarified');
    if (filter === 'clarified') return terms.filter((item) => item.status === 'clarified');
    return terms;
  }, [terms, filter]);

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
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <Badge tone="lime" dot>
              Clarity Helper
            </Badge>
            <span className="text-[12.5px] font-medium text-[#66708f]">{activeBrief.name}</span>
          </div>
          <div className="flex items-center gap-2">
            <h1 className="text-[26px] sm:text-[30px] font-semibold tracking-tight text-[#171b3c]">
              {t('vague.title')}
            </h1>
            <HelpTip term={t('vague.helpTerm')} explanation={t('vague.helpExplanation')} />
          </div>
          <p className="text-[14px] text-[#66708f] mt-1">
            {withNode(
              t('vague.subtitle'),
              'project',
              <strong className="text-[#171b3c]">{activeBrief.name}</strong>
            )}
          </p>
        </div>

        <Button
          variant="lime"
          size="md"
          disabled={scanning || loading}
          leftIcon={<Sparkles className="h-4 w-4" />}
          onClick={() => void handleScan('auto')}
        >
          {scanning ? t('vague.scanning') : t('vague.scanNotes')}
        </Button>
      </div>

      {/* Intuitive Summary & Filter Strip */}
      {!loading && terms.length > 0 && (
        <Card padding="md" className="space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px]">
              <div className="inline-flex items-center gap-1.5">
                <span className="font-semibold text-[#171b3c] tabular-nums">{terms.length}</span>
                <span className="text-[#66708f]">vague phrases found</span>
              </div>
              <div className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#18A957]" />
                <span className="font-semibold text-[#117A40] tabular-nums">{clarifiedCount}</span>
                <span className="text-[#66708f]">clarified</span>
              </div>
              <div className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#E6A23C]" />
                <span className="font-semibold text-[#9E6814] tabular-nums">{pendingCount}</span>
                <span className="text-[#66708f]">still vague</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `All (${terms.length})` },
                  { id: 'pending', label: `Needs Clarity (${pendingCount})` },
                  { id: 'clarified', label: `Clarified (${clarifiedCount})` },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setFilter(item.id)}
                  className={`br-glass-btn px-3 py-1 rounded-xl text-[12px] font-medium cursor-pointer border ${filter === item.id
                      ? 'bg-gradient-to-r from-[#26264f] to-[#5148a9] text-white border-[#8e82e9]/45 shadow-[0_6px_16px_rgba(81,72,169,0.24)]'
                      : 'bg-white/75 border-[#d5daf0] text-[#303653] hover:bg-white hover:border-[#8e82e9] hover:text-[#171b3c]'
                    }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <ScoreBar value={progressPct} tone="lime" showLabel height="sm" />

          <p className="text-[12px] text-[#66708f]">
            Pick a concrete option below (or type your own answer), then click{' '}
            <strong className="text-[#171b3c]">Approve &amp; Save</strong> to turn vague wording
            into a measurable requirement or ask to client for further clarrification.
          </p>
        </Card>
      )}

      {loading ? (
        <Card padding="lg" className="flex items-center justify-center gap-2 py-12 text-[#66708f]">
          <Loader2 className="h-5 w-5 animate-spin text-[#7769d8]" />
          <span>{t('vague.detecting')}</span>
        </Card>
      ) : terms.length === 0 ? (
        <Card padding="lg" className="text-center py-12 space-y-2.5">
          <div className="h-11 w-11 rounded-xl bg-[#e4f7ec] border border-[#BCE6CE] text-[#18A957] flex items-center justify-center mx-auto">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <p className="text-[16px] font-semibold text-[#171b3c]">{t('vague.noTermsTitle')}</p>
          <p className="text-[13px] text-[#66708f] max-w-md mx-auto">{t('vague.noTermsHint')}</p>
        </Card>
      ) : visibleTerms.length === 0 ? (
        <Card padding="lg" className="text-center py-10 space-y-2">
          <CheckCircle2 className="h-6 w-6 text-[#18A957] mx-auto" />
          <p className="text-[14.5px] font-semibold text-[#171b3c]">
            No items match this filter
          </p>
          <button
            type="button"
            onClick={() => setFilter('all')}
            className="text-[12.5px] font-semibold text-[#5148a9] hover:underline cursor-pointer"
          >
            Show all vague phrases
          </button>
        </Card>
      ) : (
        <div className="space-y-4">
          {visibleTerms.map((term) => {
            const chosenOpt = selectedOpts[term.id] ?? term.selectedOptionId ?? '';
            const isClarified = term.status === 'clarified';
            return (
              <Card key={term.id} padding="lg" className="space-y-4">
                {/* Top: Vague Phrase & Original Context */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-2.5 flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2.5 py-0.5 rounded-lg bg-[#FDF5E8] border border-[#F4D9AC] text-[#9E6814] text-[12.5px] font-semibold">
                        “{term.vagueTerm}”
                      </span>
                      {term.requirementCode && (
                        <Badge tone="neutral">{t('vague.linked', { code: term.requirementCode })}</Badge>
                      )}
                      <Badge
                        tone={
                          isClarified
                            ? 'success'
                            : term.status === 'needs_follow_up'
                              ? 'warning'
                              : 'neutral'
                        }
                        dot
                      >
                        {isClarified
                          ? t('vague.statusClarified')
                          : term.status === 'needs_follow_up'
                            ? t('vague.statusFollowUp')
                            : t('vague.statusDetected')}
                      </Badge>
                    </div>

                    <div className="rounded-xl bg-[#f4f6ff]/80 border border-[#e6e9f7] px-3.5 py-2.5 space-y-1">
                      <div className="flex items-start gap-2 text-[13px] text-[#171b3c]">
                        <MessageSquareQuote className="h-4 w-4 text-[#7769d8] shrink-0 mt-0.5" />
                        <span>
                          <strong className="font-semibold">{t('vague.originalStatement')}</strong>{' '}
                          <span className="italic text-[#303653]">“{term.originalSentence}”</span>
                        </span>
                      </div>
                      <p className="text-[12.5px] text-[#66708f] pl-6">{term.whyAmbiguous}</p>
                    </div>
                  </div>
                </div>

                {/* Middle: Concrete Options */}
                <div className="space-y-2.5">
                  <p className="text-[13.5px] font-semibold text-[#171b3c] flex items-center gap-1.5">
                    <HelpCircle className="h-4 w-4 text-[#7769d8] shrink-0" />
                    <span>{term.clarificationQuestion}</span>
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {term.options.map((opt) => {
                      const active = chosenOpt === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setSelectedOpts((prev) => ({ ...prev, [term.id]: opt.id }))
                          }
                          className={`br-glass-btn text-left rounded-xl border p-3.5 flex flex-col justify-between gap-2.5 cursor-pointer ${active
                              ? 'bg-white border-[#7769d8] shadow-[0_8px_22px_rgba(119,105,216,0.16)] ring-1 ring-[#7769d8]/35'
                              : 'bg-white/75 border-[#e6e9f7] hover:bg-white hover:border-[#8e82e9]'
                            }`}
                        >
                          <div className="space-y-1">
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-[13px] font-semibold text-[#171b3c] leading-snug">
                                {opt.label}
                              </p>
                              <span
                                className={`h-4 w-4 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${active
                                    ? 'bg-[#7769d8] border-[#7769d8] text-white'
                                    : 'border-[#c4cbe8] bg-white'
                                  }`}
                              >
                                {active && <CheckCircle2 className="h-3 w-3" />}
                              </span>
                            </div>
                            <p className="text-[12px] text-[#66708f] leading-relaxed">
                              {opt.explanation}
                            </p>
                          </div>

                          <div className="rounded-lg bg-[#eef1ff]/80 border border-[#dce1f7] px-2.5 py-1.5 text-[11px] font-medium text-[#5148a9]">
                            {t('vague.measurableSpec', { target: opt.measurableTarget })}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Bottom: Custom Answer & Actions */}
                <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center pt-1">
                  <input
                    type="text"
                    placeholder={t('vague.customPlaceholder')}
                    value={customInputs[term.id] ?? term.customAnswer ?? ''}
                    onChange={(e) =>
                      setCustomInputs((prev) => ({ ...prev, [term.id]: e.target.value }))
                    }
                    className="flex-1 h-9 px-3 rounded-xl border border-[#d5daf0] bg-white/85 focus:bg-white text-[13px] text-[#171b3c] placeholder:text-[#8a91aa] focus:outline-none focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)] transition-all"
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
                  <div className="rounded-xl bg-[#e4f7ec]/85 border border-[#BCE6CE] px-3.5 py-2.5 text-[12.5px] text-[#117A40] flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-[#18A957] shrink-0 mt-0.5" />
                    <div>
                      <strong>{t('vague.confirmedSpec')}</strong> {term.clarifiedRequirement}{' '}
                      {term.approvedBy && (
                        <span className="text-[11px] opacity-80">
                          {t('vague.approvedBy', { name: term.approvedBy })}
                        </span>
                      )}
                    </div>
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
