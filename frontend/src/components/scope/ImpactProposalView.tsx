import { useI18n } from '../../i18n';
import type {
  AcceptanceCriterionDraft,
  BriefClause,
  EffortEstimate,
  TechnicalImpactItem,
  TimelineImpact,
} from '../../types/scope';
import { formatMoney, sectionTitleClass } from './scopeUi';

export interface ImpactViewModel {
  requestSummary: string;
  proposedScopeChange: string;
  currentScopeClauses: BriefClause[];
  functionalImpact: string[];
  technicalImpact?: TechnicalImpactItem[];
  dependencies?: string[];
  dependencyNotes?: string[];
  testingImpact: AcceptanceCriterionDraft[];
  timeline: TimelineImpact;
  effort: EffortEstimate;
  budget: { available: boolean; low?: number | null; high?: number | null; currency?: string | null };
  risks: string[];
  assumptions: string[];
}

const ESTIMATE_SENTENCE = 'An accurate estimate cannot be provided until the following details are clarified.';

function List({ items }: { items: string[] }) {
  if (!items.length) return <p className="text-[13px] text-[#6D6C6B]">—</p>;
  return (
    <ul className="list-disc space-y-1 pl-5 text-[13px] text-[#4B4947]">
      {items.map((x, i) => (
        <li key={`${i}-${x.slice(0, 24)}`} className="break-words">
          {x}
        </li>
      ))}
    </ul>
  );
}

/** Read-only change-impact proposal (freelancer detail view and client portal). User content is never translated. */
export function ImpactProposalView({ model, audience }: { model: ImpactViewModel; audience: 'freelancer' | 'client' }) {
  const { t, tx, formatNumber } = useI18n();
  const { effort, timeline, budget } = model;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-[#D2CECB] bg-white p-3">
          <p className={sectionTitleClass}>{t('scopeCreep.impactEffort')}</p>
          {effort.available && effort.lowHours && effort.highHours ? (
            <>
              <p className="mt-1 text-[20px] font-semibold text-[#0C0A08]">
                {t('scopeCreep.hoursRange', { low: formatNumber(effort.lowHours), high: formatNumber(effort.highHours) })}
              </p>
              <p className="text-[12px] text-[#6D6C6B]">
                {tx(`scopeCreep.effortBasis_${effort.basis ?? 'rules'}`, effort.basis ?? '', {
                  category: tx(`scopeCreep.estCat_${effort.category ?? 'general'}`, effort.category ?? ''),
                })}
              </p>
            </>
          ) : (
            <p className="mt-1 text-[13px] font-medium text-[#9E6814]">{t('scopeCreep.effortUnavailable')}</p>
          )}
        </div>
        <div className="rounded-lg border border-[#D2CECB] bg-white p-3">
          <p className={sectionTitleClass}>{t('scopeCreep.impactTimeline')}</p>
          {timeline.available && timeline.lowWorkingDays && timeline.highWorkingDays ? (
            <>
              <p className="mt-1 text-[20px] font-semibold text-[#0C0A08]">
                {timeline.lowWorkingDays === timeline.highWorkingDays
                  ? t('scopeCreep.daysSingle', { days: timeline.lowWorkingDays })
                  : t('scopeCreep.daysRange', { low: timeline.lowWorkingDays, high: timeline.highWorkingDays })}
              </p>
              <p className="text-[12px] text-[#6D6C6B]">{t('scopeCreep.timelineNote')}</p>
            </>
          ) : (
            <p className="mt-1 text-[13px] text-[#6D6C6B]">{t('scopeCreep.timelineUnavailable')}</p>
          )}
        </div>
        <div className="rounded-lg border border-[#D2CECB] bg-white p-3">
          <p className={sectionTitleClass}>{t('scopeCreep.impactBudget')}</p>
          {budget.available && budget.low != null && budget.high != null && budget.currency ? (
            <>
              <p className="mt-1 text-[20px] font-semibold text-[#0C0A08]">
                {formatMoney(formatNumber, budget.low, budget.currency)} – {formatMoney(formatNumber, budget.high, budget.currency)}
              </p>
              <p className="text-[12px] text-[#6D6C6B]">{t('scopeCreep.budgetNote')}</p>
            </>
          ) : (
            <p className="mt-1 text-[13px] text-[#6D6C6B]">
              {audience === 'client'
                ? t('scopeCreep.budgetUnavailableClient')
                : effort.available
                  ? t('scopeCreep.budgetPricingMissing')
                  : t('scopeCreep.budgetNeedsEffort')}
            </p>
          )}
        </div>
      </div>

      {!effort.available && (
        <div className="rounded-lg border border-[#F4D9AC] bg-[#FDF5E8] px-3 py-2">
          <p className="text-[13px] font-medium text-[#9E6814]">
            {effort.unavailableReason === ESTIMATE_SENTENCE || !effort.unavailableReason
              ? t('scopeCreep.estimateCannotBeProvided')
              : effort.unavailableReason}
          </p>
          <List items={effort.missingDetails} />
        </div>
      )}

      <div>
        <p className={sectionTitleClass}>{t('scopeCreep.impactSummary')}</p>
        <p className="mt-1 whitespace-pre-wrap break-words text-[13px] text-[#4B4947]">{model.requestSummary}</p>
      </div>
      <div>
        <p className={sectionTitleClass}>{t('scopeCreep.impactProposedChange')}</p>
        <p className="mt-1 whitespace-pre-wrap break-words text-[13px] text-[#4B4947]">{model.proposedScopeChange}</p>
      </div>
      <div>
        <p className={sectionTitleClass}>{t('scopeCreep.impactCurrentScope')}</p>
        {model.currentScopeClauses.length === 0 ? (
          <p className="mt-1 text-[13px] text-[#6D6C6B]">{t('scopeCreep.impactNoClauses')}</p>
        ) : (
          <ul className="mt-1 space-y-1.5">
            {model.currentScopeClauses.map((c, i) => (
              <li key={`${c.sourceKind}-${i}`} className="rounded-lg border border-[#E5E2DF] bg-[#FAF9F7] px-3 py-2 text-[13px]">
                <span className="text-[12px] font-semibold text-[#4B4947]">
                  {tx(`scopeCreep.evidence_${c.sourceKind}`, c.sourceKind)}
                  {c.reference && c.sourceKind !== 'approved_change' ? ` ${c.reference}` : ''}
                </span>
                <blockquote className="mt-0.5 break-words text-[#0C0A08]">“{c.text}”</blockquote>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div>
        <p className={sectionTitleClass}>{t('scopeCreep.impactFunctional')}</p>
        <List items={model.functionalImpact} />
      </div>
      {audience === 'freelancer' && model.technicalImpact && (
        <div>
          <p className={sectionTitleClass}>{t('scopeCreep.impactTechnical')}</p>
          <ul className="mt-1 grid gap-1.5 sm:grid-cols-2">
            {model.technicalImpact.map((ti) => (
              <li key={ti.area} className="rounded-lg border border-[#E5E2DF] px-3 py-2 text-[13px]">
                <span className="font-medium text-[#0C0A08]">{tx(`scopeCreep.tech_${ti.area}`, ti.area)}</span>
                {': '}
                <span className={ti.status === 'indicated' ? 'text-[#9E6814]' : 'text-[#6D6C6B]'}>
                  {tx(`scopeCreep.techStatus_${ti.status}`, ti.status)}
                </span>
                {ti.signals.length > 0 && (
                  <span className="block text-[12px] text-[#6D6C6B]">{t('scopeCreep.techSignals', { terms: ti.signals.join(', ') })}</span>
                )}
                {ti.note && <span className="block whitespace-pre-wrap text-[12px] text-[#4B4947]">{ti.note}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {audience === 'freelancer' && (model.dependencies?.length || model.dependencyNotes?.length) ? (
        <div>
          <p className={sectionTitleClass}>{t('scopeCreep.impactDependencies')}</p>
          <List items={[...(model.dependencies ?? []), ...(model.dependencyNotes ?? [])]} />
        </div>
      ) : null}
      <div>
        <p className={sectionTitleClass}>{t('scopeCreep.impactTesting')}</p>
        {model.testingImpact.length === 0 ? (
          <p className="mt-1 text-[13px] text-[#6D6C6B]">—</p>
        ) : (
          <ol className="mt-1 space-y-1.5">
            {model.testingImpact.map((tc, i) => (
              <li key={i} className="rounded-lg border border-[#E5E2DF] px-3 py-2 text-[13px] text-[#4B4947]">
                <span className="block">
                  <span className="font-semibold text-[#0C0A08]">Given</span> {tc.given}
                </span>
                <span className="block">
                  <span className="font-semibold text-[#0C0A08]">When</span> {tc.when}
                </span>
                <span className="block">
                  <span className="font-semibold text-[#0C0A08]">Then</span> {tc.then}
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <p className={sectionTitleClass}>{t('scopeCreep.impactRisks')}</p>
          <List items={model.risks} />
        </div>
        <div>
          <p className={sectionTitleClass}>{t('scopeCreep.impactAssumptions')}</p>
          <List items={model.assumptions} />
        </div>
      </div>
    </div>
  );
}
