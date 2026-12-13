import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  HelpCircle,
  Layers,
  Sparkles,
  Star,
} from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Card } from '../components/ui/Card';
import { HelpTip } from '../components/ui/HelpTip';
import { ImpactBadge } from '../components/ui/StatusBadge';
import { useBriefStore } from '../hooks/briefContext';
import { useI18n, type TranslationKey } from '../i18n';
import type { RequirementItem, ScopeBucket } from '../types/brief';

const BUCKETS: Array<{
  id: ScopeBucket;
  titleKey: TranslationKey;
  subtitleKey: TranslationKey;
  plainHint: string;
  barColor: string;
  headerClass: string;
  badgeClass: string;
  iconClass: string;
  subtitleClass: string;
  icon: typeof Star;
}> = [
  {
    id: 'must_have',
    titleKey: 'negotiator.bucketEssential',
    subtitleKey: 'negotiator.bucketEssentialHint',
    plainHint: 'Must ship in v1',
    barColor: 'bg-gradient-to-r from-[#26264f] to-[#5148a9]',
    headerClass:
      'bg-gradient-to-br from-[#26264f] to-[#5148a9] text-white border-white/15',
    badgeClass: 'bg-white/20 text-white border border-white/20',
    iconClass: 'text-[#c8c4f5]',
    subtitleClass: 'text-[#c8c4f5]',
    icon: Sparkles,
  },
  {
    id: 'should_have',
    titleKey: 'negotiator.bucketImportant',
    subtitleKey: 'negotiator.bucketImportantHint',
    plainHint: 'High value, flexible timing',
    barColor: 'bg-[#18A957]',
    headerClass:
      'bg-gradient-to-br from-[#16272a] via-[#1b3634] to-[#1e4a3d] text-white border-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]',
    badgeClass: 'bg-white/15 text-white border border-white/20',
    iconClass: 'text-[#7ee2a8]',
    subtitleClass: 'text-[#b7dcd0]',
    icon: CheckCircle2,
  },
  {
    id: 'could_have',
    titleKey: 'negotiator.bucketNiceToHave',
    subtitleKey: 'negotiator.bucketNiceToHaveHint',
    plainHint: 'Phase 2 / optional',
    barColor: 'bg-[#7769d8]',
    headerClass:
      'bg-gradient-to-br from-[#1b1d3d] via-[#262554] to-[#39307a] text-white border-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]',
    badgeClass: 'bg-white/15 text-white border border-white/20',
    iconClass: 'text-[#c8c4f5]',
    subtitleClass: 'text-[#c4c8e8]',
    icon: Star,
  },
  {
    id: 'needs_clarification',
    titleKey: 'negotiator.bucketNeedsDiscussion',
    subtitleKey: 'negotiator.bucketNeedsDiscussionHint',
    plainHint: 'Confirm with client',
    barColor: 'bg-[#E6A23C]',
    headerClass:
      'bg-gradient-to-br from-[#231f2e] via-[#342a2e] to-[#4d3924] text-white border-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]',
    badgeClass: 'bg-white/15 text-white border border-white/20',
    iconClass: 'text-[#f4c46d]',
    subtitleClass: 'text-[#e5d2b5]',
    icon: HelpCircle,
  },
];

const CATEGORY_LABEL_KEYS: Record<RequirementItem['category'], TranslationKey> = {
  confirmed: 'common.statusConfirmed',
  unclear: 'common.statusUnclear',
  missing: 'common.statusMissing',
};

type ClarityFilter = 'all' | RequirementItem['category'];

export function ScopeNegotiatorPage() {
  const { t, tx } = useI18n();
  const { activeBrief, updateRequirement } = useBriefStore();
  const [clarityFilter, setClarityFilter] = useState<ClarityFilter>('all');

  const requirements = activeBrief?.requirements ?? [];
  const totalCount = requirements.length;

  const filteredRequirements = useMemo(() => {
    if (clarityFilter === 'all') return requirements;
    return requirements.filter((r) => r.category === clarityFilter);
  }, [requirements, clarityFilter]);

  if (!activeBrief) return null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <Badge tone="lime" dot>
              Scope Priorities
            </Badge>
            <span className="text-[12.5px] font-medium text-[#66708f]">
              {activeBrief.name}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <h1 className="text-[26px] sm:text-[30px] font-semibold tracking-tight text-[#171b3c]">
              {t('negotiator.title')}
            </h1>
            <HelpTip term={t('negotiator.title')} explanation={t('negotiator.help')} />
          </div>
          <p className="text-[14px] text-[#66708f] mt-1 max-w-2xl">
            {t('negotiator.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {(
            [
              { id: 'all', label: t('common.all') },
              { id: 'confirmed', label: t('common.statusConfirmed') },
              { id: 'unclear', label: t('common.statusUnclear') },
              { id: 'missing', label: t('common.statusMissing') },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setClarityFilter(item.id)}
              className={`br-glass-btn px-3 py-1.5 rounded-xl text-[12.5px] font-medium cursor-pointer border ${
                clarityFilter === item.id
                  ? 'bg-gradient-to-r from-[#26264f] to-[#5148a9] text-white border-[#8e82e9]/45 shadow-[0_6px_16px_rgba(81,72,169,0.24)]'
                  : 'bg-white/75 border-[#d5daf0] text-[#303653] hover:bg-white hover:border-[#8e82e9] hover:text-[#171b3c]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Intuitive Priority Balance Strip */}
      <Card padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 text-[13px] font-semibold text-[#171b3c]">
            <Layers className="h-4 w-4 text-[#7769d8]" />
            <span>How your scope is balanced</span>
            <span className="text-[12px] font-normal text-[#66708f]">
              ({t('negotiator.totalRequirements', { count: totalCount })})
            </span>
          </div>
          <span className="text-[12px] text-[#66708f]">
            Use the dropdown on any card to move it between columns
          </span>
        </div>

        {/* Proportional Multi-Segment Bar */}
        <div className="h-2.5 w-full rounded-full bg-[#eef1ff] overflow-hidden flex gap-0.5 p-0.5 border border-[#e6e9f7]">
          {BUCKETS.map((b) => {
            const count = requirements.filter((r) => r.scopeBucket === b.id).length;
            const pct = totalCount > 0 ? (count / totalCount) * 100 : 0;
            if (pct === 0) return null;
            return (
              <div
                key={b.id}
                className={`h-full rounded-full transition-all duration-300 ${b.barColor}`}
                style={{ width: `${pct}%` }}
                title={`${t(b.titleKey)}: ${count}`}
              />
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[12px] text-[#303653]">
          {BUCKETS.map((b) => {
            const count = requirements.filter((r) => r.scopeBucket === b.id).length;
            return (
              <span key={b.id} className="inline-flex items-center gap-1.5">
                <span className={`h-2.5 w-2.5 rounded-full ${b.barColor}`} />
                <span className="font-medium">{t(b.titleKey)}</span>
                <span className="text-[#66708f] tabular-nums">({count})</span>
              </span>
            );
          })}
        </div>
      </Card>

      {/* 4-Column Board */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
        {BUCKETS.map((bucket) => {
          const items = filteredRequirements.filter((r) => r.scopeBucket === bucket.id);
          const Icon = bucket.icon;
          return (
            <Card key={bucket.id} padding="none" className="overflow-hidden flex flex-col">
              <div className={`p-4 border-b ${bucket.headerClass}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Icon className={`h-4 w-4 shrink-0 ${bucket.iconClass}`} />
                    <h2 className="text-[15px] font-semibold !text-white truncate">
                      {t(bucket.titleKey)}
                    </h2>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11.5px] font-semibold tabular-nums shrink-0 ${bucket.badgeClass}`}
                  >
                    {items.length}
                  </span>
                </div>
                <p className={`text-[12px] mt-1 leading-snug ${bucket.subtitleClass}`}>
                  {t(bucket.subtitleKey)}
                </p>
              </div>

              <div className="p-3 space-y-2.5 min-h-[240px] bg-[#f4f6ff]/55">
                {items.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#d5daf0] bg-white/50 p-6 text-center space-y-1">
                    <div className="text-[12.5px] font-medium text-[#303653]">
                      {t('negotiator.emptyBucket', { bucket: t(bucket.titleKey) })}
                    </div>
                    <div className="text-[11.5px] text-[#66708f]">{bucket.plainHint}</div>
                  </div>
                ) : (
                  items.map((req) => (
                    <div
                      key={req.id}
                      className="rounded-xl bg-white/90 backdrop-blur-sm border border-[#e6e9f7] hover:border-[#8e82e9] hover:shadow-[0_8px_20px_rgba(119,105,216,0.12)] transition-all p-3.5 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <Badge
                          tone={
                            req.category === 'confirmed'
                              ? 'success'
                              : req.category === 'unclear'
                              ? 'warning'
                              : 'error'
                          }
                          dot
                        >
                          {tx(CATEGORY_LABEL_KEYS[req.category] ?? '', req.category)}
                        </Badge>
                        <ImpactBadge level={req.impactLevel} />
                      </div>

                      <h3 className="text-[13.5px] font-semibold text-[#171b3c] leading-snug">
                        {req.title}
                      </h3>
                      <p className="text-[12px] text-[#66708f] line-clamp-2 leading-relaxed">
                        {req.explanation}
                      </p>

                      <div className="pt-2 border-t border-[#e6e9f7]">
                        <label htmlFor={`bucket-${req.id}`} className="sr-only">
                          {t('negotiator.moveLabel', { title: req.title })}
                        </label>
                        <div className="relative">
                          <select
                            id={`bucket-${req.id}`}
                            value={req.scopeBucket}
                            onChange={(e) =>
                              void updateRequirement(activeBrief.id, req.id, {
                                scopeBucket: e.target.value as ScopeBucket,
                                origin: 'user_edited',
                              })
                            }
                            className="br-glass-btn w-full appearance-none h-8 pl-2.5 pr-7 rounded-lg bg-[#eef1ff]/80 hover:bg-white border border-[#d5daf0] hover:border-[#8e82e9] text-[12px] font-medium text-[#171b3c] focus:outline-none focus:border-[#7769d8] cursor-pointer"
                          >
                            <option value="must_have">
                              {t('negotiator.moveTo', { bucket: t('negotiator.bucketEssential') })}
                            </option>
                            <option value="should_have">
                              {t('negotiator.moveTo', { bucket: t('negotiator.bucketImportant') })}
                            </option>
                            <option value="could_have">
                              {t('negotiator.moveTo', { bucket: t('negotiator.bucketNiceToHave') })}
                            </option>
                            <option value="needs_clarification">
                              {t('negotiator.moveTo', {
                                bucket: t('negotiator.bucketNeedsDiscussion'),
                              })}
                            </option>
                          </select>
                          <ChevronDown className="h-3.5 w-3.5 text-[#66708f] absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
