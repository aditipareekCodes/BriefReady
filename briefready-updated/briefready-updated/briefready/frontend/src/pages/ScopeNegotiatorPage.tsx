import { Layers } from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Card } from '../components/ui/Card';
import { HelpTip } from '../components/ui/HelpTip';
import { ImpactBadge } from '../components/ui/StatusBadge';
import { useBriefStore } from '../hooks/briefContext';
import type { ScopeBucket } from '../types/brief';

const BUCKETS: Array<{
  id: ScopeBucket;
  title: string;
  subtitle: string;
  tone: 'dark' | 'success' | 'neutral' | 'warning';
}> = [
  {
    id: 'must_have',
    title: 'Essential',
    subtitle: 'Required for the main launch',
    tone: 'dark',
  },
  {
    id: 'should_have',
    title: 'Important',
    subtitle: 'Include if timeline and budget fit',
    tone: 'success',
  },
  {
    id: 'could_have',
    title: 'Nice to Have',
    subtitle: 'Optional features for a later phase',
    tone: 'neutral',
  },
  {
    id: 'needs_clarification',
    title: 'Needs Discussion',
    subtitle: 'Waiting on client confirmation first',
    tone: 'warning',
  },
];

export function ScopeNegotiatorPage() {
  const { activeBrief, updateRequirement } = useBriefStore();
  if (!activeBrief) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-[26px] font-semibold text-[#171b3c]">Scope Priorities</h1>
            <HelpTip
              term="Scope Priorities"
              explanation="Group each requirement into Essential, Important, Nice to Have, or Needs Discussion so everyone agrees what ships first."
            />
          </div>
          <p className="text-[14px] text-[#66708f] mt-1">
            Organize project features by priority and keep unconfirmed items in Needs Discussion until your client answers.
          </p>
        </div>
        <Badge tone="neutral" dot>
          <span className="flex items-center gap-1.5">
            <Layers className="h-3.5 w-3.5 text-[#7769d8]" />
            {activeBrief.requirements.length} total requirements
          </span>
        </Badge>
      </div>

      {/* 4-Column Board */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
        {BUCKETS.map((bucket) => {
          const items = activeBrief.requirements.filter((r) => r.scopeBucket === bucket.id);
          return (
            <Card key={bucket.id} padding="none" className="overflow-hidden flex flex-col">
              <div
                className={`p-4 border-b ${
                  bucket.id === 'must_have'
                    ? 'bg-gradient-to-r from-[#26264f] to-[#5148a9] text-white border-white/15'
                    : 'bg-[#f4f6ff]/75 text-[#171b3c] border-[#e6e9f7]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[15px] font-semibold">{bucket.title}</h2>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11.5px] font-semibold tabular-nums ${
                      bucket.id === 'must_have'
                        ? 'bg-white/20 text-white'
                        : 'bg-white/85 border border-[#d6dbf3] text-[#171b3c]'
                    }`}
                  >
                    {items.length}
                  </span>
                </div>
                <p
                  className={`text-[12px] mt-0.5 ${
                    bucket.id === 'must_have' ? 'text-[#c3cae8]' : 'text-[#66708f]'
                  }`}
                >
                  {bucket.subtitle}
                </p>
              </div>

              <div className="p-3 space-y-2.5 min-h-[240px] bg-[#f4f6ff]/45">
                {items.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#c9d1ee] p-6 text-center text-[12.5px] text-[#66708f]">
                    No requirements in {bucket.title}.
                  </div>
                ) : (
                  items.map((req) => (
                    <div
                      key={req.id}
                      className="rounded-xl bg-white/85 backdrop-blur-sm border border-white/95 p-3.5 space-y-2.5 shadow-[0_4px_14px_rgba(76,91,150,0.06)]"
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
                        >
                          {req.category}
                        </Badge>
                        <ImpactBadge level={req.impactLevel} />
                      </div>

                      <h3 className="text-[13.5px] font-semibold text-[#171b3c] leading-snug">
                        {req.title}
                      </h3>
                      <p className="text-[12px] text-[#66708f] line-clamp-2">{req.explanation}</p>

                      <div className="pt-2 border-t border-[#e6e9f7]">
                        <label
                          htmlFor={`bucket-${req.id}`}
                          className="sr-only"
                        >
                          Move {req.title} to bucket
                        </label>
                        <select
                          id={`bucket-${req.id}`}
                          value={req.scopeBucket}
                          onChange={(e) =>
                            void updateRequirement(activeBrief.id, req.id, {
                              scopeBucket: e.target.value as ScopeBucket,
                              origin: 'user_edited',
                            })
                          }
                          className="w-full h-8 px-2.5 rounded-lg bg-[#f4f6ff] border border-[#d6dbf3] text-[12px] font-medium text-[#171b3c] focus:outline-none focus:border-[#7769d8] cursor-pointer"
                        >
                          <option value="must_have">Move to: Essential</option>
                          <option value="should_have">Move to: Important</option>
                          <option value="could_have">Move to: Nice to Have</option>
                          <option value="needs_clarification">Move to: Needs Discussion</option>
                        </select>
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
