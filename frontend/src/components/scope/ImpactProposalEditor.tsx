import { useState } from 'react';
import { Loader2, Plus, Save, Trash2 } from 'lucide-react';
import { Button } from '../ui/Button';
import { useI18n } from '../../i18n';
import { ApiError } from '../../services/api';
import { editScopeProposalApi } from '../../services/scopeApi';
import type { AcceptanceCriterionDraft, ProposalEditInput, ScopeRequest, TechnicalImpactItem } from '../../types/scope';
import { fieldClass, labelClass, splitLines } from './scopeUi';

interface Props {
  briefId: string;
  request: ScopeRequest;
  onSaved: (updated: ScopeRequest) => void;
  onCancel: () => void;
  onError: (message: string) => void;
  /** Called on a 409 (stale revision / state changed elsewhere) so the parent can reload the request. */
  onConflict?: () => void;
}

/**
 * Edits the change-impact proposal. Budget and timeline are recalculated by the server from the hours;
 * the original system analysis is never changed. Each save bumps the revision and is recorded in history.
 */
export function ImpactProposalEditor({ briefId, request, onSaved, onCancel, onError, onConflict }: Props) {
  const { t, tx } = useI18n();
  const impact = request.impact!;
  const [summary, setSummary] = useState(impact.requestSummary);
  const [proposed, setProposed] = useState(impact.proposedScopeChange);
  const [functional, setFunctional] = useState(impact.functionalImpact.join('\n'));
  const [low, setLow] = useState(impact.effort.lowHours ? String(impact.effort.lowHours) : '');
  const [high, setHigh] = useState(impact.effort.highHours ? String(impact.effort.highHours) : '');
  const [tests, setTests] = useState<AcceptanceCriterionDraft[]>(impact.testingImpact.map((x) => ({ ...x })));
  const [risks, setRisks] = useState(impact.risks.join('\n'));
  const [assumptions, setAssumptions] = useState(impact.assumptions.join('\n'));
  const [depNotes, setDepNotes] = useState(impact.dependencyNotes.join('\n'));
  const [tech, setTech] = useState<Record<string, string>>(
    Object.fromEntries(impact.technicalImpact.map((ti) => [ti.area, ti.note ?? '']))
  );
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const updateTest = (i: number, key: keyof AcceptanceCriterionDraft, value: string) =>
    setTests((prev) => prev.map((x, idx) => (idx === i ? { ...x, [key]: value } : x)));

  const save = async () => {
    setError(null);
    const lo = low.trim() ? Number(low) : NaN;
    const hi = high.trim() ? Number(high) : NaN;
    const hoursGiven = low.trim() !== '' || high.trim() !== '';
    if (hoursGiven && (!Number.isFinite(lo) || !Number.isFinite(hi) || lo <= 0 || hi <= 0 || hi < lo || hi > 10000)) {
      setError(t('scopeCreep.editHoursInvalid'));
      return;
    }
    if (summary.trim().length < 3 || proposed.trim().length < 3) {
      setError(t('scopeCreep.editTextRequired'));
      return;
    }
    const cleanTests = tests.filter((x) => x.given.trim() || x.when.trim() || x.then.trim());
    if (cleanTests.some((x) => x.given.trim().length < 3 || x.when.trim().length < 3 || x.then.trim().length < 3)) {
      setError(t('scopeCreep.editTestsInvalid'));
      return;
    }
    const payload: ProposalEditInput = {
      expectedRevision: request.revision,
      requestSummary: summary.trim(),
      proposedScopeChange: proposed.trim(),
      functionalImpact: splitLines(functional),
      testingImpact: cleanTests.map((x) => ({ given: x.given.trim(), when: x.when.trim(), then: x.then.trim() })),
      risks: splitLines(risks),
      assumptions: splitLines(assumptions),
      dependencyNotes: splitLines(depNotes),
      technicalNotes: Object.fromEntries(Object.entries(tech).map(([k, v]) => [k, v.trim()])) as ProposalEditInput['technicalNotes'],
      note: note.trim() || undefined,
    };
    if (hoursGiven) {
      payload.lowHours = lo;
      payload.highHours = hi;
    }
    setSaving(true);
    try {
      onSaved(await editScopeProposalApi(briefId, request.id, payload));
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : t('scopeCreep.actionFailed');
      setError(msg);
      onError(msg);
      // The edits stay in the form; the parent reloads the request so the next save uses its new revision.
      if (err instanceof ApiError && err.status === 409) onConflict?.();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 rounded-xl border border-[#d5daf0] bg-[#f4f6ff]/80 p-4">
      <p className="text-[13px] text-[#303653]">{t('scopeCreep.editIntro')}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="pe-low" className={labelClass}>
            {t('scopeCreep.editLowHours')}
          </label>
          <input id="pe-low" type="number" min={0.5} step={0.5} inputMode="decimal" value={low} onChange={(e) => setLow(e.target.value)} className={fieldClass} />
        </div>
        <div>
          <label htmlFor="pe-high" className={labelClass}>
            {t('scopeCreep.editHighHours')}
          </label>
          <input id="pe-high" type="number" min={0.5} step={0.5} inputMode="decimal" value={high} onChange={(e) => setHigh(e.target.value)} className={fieldClass} />
        </div>
      </div>
      <p className="text-[12px] text-[#66708f]">{t('scopeCreep.editHoursHint')}</p>
      <div>
        <label htmlFor="pe-summary" className={labelClass}>
          {t('scopeCreep.impactSummary')}
        </label>
        <textarea id="pe-summary" rows={2} maxLength={2000} value={summary} onChange={(e) => setSummary(e.target.value)} className={fieldClass} />
      </div>
      <div>
        <label htmlFor="pe-proposed" className={labelClass}>
          {t('scopeCreep.impactProposedChange')}
        </label>
        <textarea id="pe-proposed" rows={3} maxLength={4000} value={proposed} onChange={(e) => setProposed(e.target.value)} className={fieldClass} />
      </div>
      <div>
        <label htmlFor="pe-functional" className={labelClass}>
          {t('scopeCreep.impactFunctional')} · {t('scopeCreep.editOnePerLine')}
        </label>
        <textarea id="pe-functional" rows={3} value={functional} onChange={(e) => setFunctional(e.target.value)} className={fieldClass} />
      </div>
      <fieldset className="space-y-2">
        <legend className={labelClass}>{t('scopeCreep.impactTechnical')}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {impact.technicalImpact.map((ti: TechnicalImpactItem) => (
            <div key={ti.area}>
              <label htmlFor={`pe-tech-${ti.area}`} className="mb-0.5 block text-[12px] text-[#303653]">
                {tx(`scopeCreep.tech_${ti.area}`, ti.area)} · {tx(`scopeCreep.techStatus_${ti.status}`, ti.status)}
              </label>
              <input
                id={`pe-tech-${ti.area}`}
                maxLength={1000}
                value={tech[ti.area] ?? ''}
                onChange={(e) => setTech((prev) => ({ ...prev, [ti.area]: e.target.value }))}
                placeholder={t('scopeCreep.editTechPlaceholder')}
                className={fieldClass}
              />
            </div>
          ))}
        </div>
      </fieldset>
      <fieldset className="space-y-2">
        <legend className={labelClass}>{t('scopeCreep.impactTesting')}</legend>
        {tests.map((x, i) => (
          <div key={i} className="grid gap-2 rounded-lg border border-[#e6e9f7] bg-white p-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
            {(['given', 'when', 'then'] as const).map((k) => (
              <input
                key={k}
                aria-label={tx(`scopeCreep.gwt_${k}`, k)}
                placeholder={tx(`scopeCreep.gwt_${k}`, k)}
                maxLength={1000}
                value={x[k]}
                onChange={(e) => updateTest(i, k, e.target.value)}
                className={fieldClass}
              />
            ))}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-label={t('scopeCreep.editRemoveTest')}
              onClick={() => setTests((prev) => prev.filter((_, idx) => idx !== i))}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        ))}
        {tests.length < 12 && (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            leftIcon={<Plus className="h-3.5 w-3.5" />}
            onClick={() => setTests((prev) => [...prev, { given: '', when: '', then: '' }])}
          >
            {t('scopeCreep.editAddTest')}
          </Button>
        )}
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor="pe-deps" className={labelClass}>
            {t('scopeCreep.impactDependencies')}
          </label>
          <textarea id="pe-deps" rows={3} value={depNotes} onChange={(e) => setDepNotes(e.target.value)} className={fieldClass} />
        </div>
        <div>
          <label htmlFor="pe-risks" className={labelClass}>
            {t('scopeCreep.impactRisks')}
          </label>
          <textarea id="pe-risks" rows={3} value={risks} onChange={(e) => setRisks(e.target.value)} className={fieldClass} />
        </div>
        <div>
          <label htmlFor="pe-assumptions" className={labelClass}>
            {t('scopeCreep.impactAssumptions')}
          </label>
          <textarea id="pe-assumptions" rows={3} value={assumptions} onChange={(e) => setAssumptions(e.target.value)} className={fieldClass} />
        </div>
      </div>
      <div>
        <label htmlFor="pe-note" className={labelClass}>
          {t('scopeCreep.editNote')}
        </label>
        <input id="pe-note" maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('scopeCreep.editNotePlaceholder')} className={fieldClass} />
      </div>
      {error && (
        <p role="alert" className="rounded-lg bg-[#FBEEED] px-3 py-2 text-[13px] text-[#A83834]">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="primary"
          size="sm"
          disabled={saving}
          leftIcon={saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          onClick={() => void save()}
        >
          {t('scopeCreep.editSave')}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={saving}>
          {t('common.cancel')}
        </Button>
      </div>
    </div>
  );
}
