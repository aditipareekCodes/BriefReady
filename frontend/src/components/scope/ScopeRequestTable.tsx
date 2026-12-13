import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Search } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { Card } from '../ui/Card';
import { useI18n } from '../../i18n';
import type { ScopeClassification } from '../../types/brief';
import type { ScopeRequest, WorkflowState } from '../../types/scope';
import { CLASS_TONE, PRIORITIES, PRIORITY_RANK, SOURCES, STATE_TONE, WORKFLOW_STATES } from './scopeUi';

type SortKey = 'title' | 'submittedBy' | 'classification' | 'related' | 'version' | 'state' | 'date' | 'priority';

interface Props {
  items: ScopeRequest[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

const selectClass =
  'rounded-lg border border-[#d5daf0] bg-white px-2.5 py-1.5 text-[13px] text-[#171b3c] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7769d8]/40';

export function ScopeRequestTable({ items, selectedId, onSelect }: Props) {
  const { t, tx, formatDate } = useI18n();
  const [query, setQuery] = useState('');
  const [cls, setCls] = useState<'all' | ScopeClassification>('all');
  const [state, setState] = useState<'all' | WorkflowState>('all');
  const [source, setSource] = useState('all');
  const [priority, setPriority] = useState('all');
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'date', dir: -1 });

  const sourceOptions = useMemo(
    () => Array.from(new Set([...SOURCES, ...items.map((i) => i.source)])),
    [items]
  );

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = items.filter((c) => {
      if (cls !== 'all' && c.classification !== cls) return false;
      if (state !== 'all' && c.workflowState !== state) return false;
      if (source !== 'all' && c.source !== source) return false;
      if (priority !== 'all' && c.priority !== priority) return false;
      if (q) {
        const hay = `${c.title} ${c.requestText} ${c.relatedRequirementCodes.join(' ')} ${c.submittedByName ?? ''} ${c.id}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const val = (c: ScopeRequest): string | number => {
      switch (sort.key) {
        case 'title':
          return c.title.toLowerCase();
        case 'submittedBy':
          return (c.submittedByName ?? '').toLowerCase();
        case 'classification':
          return c.classification;
        case 'related':
          return c.relatedRequirementCodes[0] ?? '~';
        case 'version':
          return c.referenceVersionNumber ?? -1;
        case 'state':
          return WORKFLOW_STATES.indexOf(c.workflowState);
        case 'priority':
          return PRIORITY_RANK[c.priority] ?? 1;
        default:
          return c.createdAt;
      }
    };
    return [...filtered].sort((a, b) => {
      const va = val(a);
      const vb = val(b);
      return (va < vb ? -1 : va > vb ? 1 : 0) * sort.dir;
    });
  }, [items, query, cls, state, source, priority, sort]);

  const header = (key: SortKey, label: string) => {
    const active = sort.key === key;
    const Icon = !active ? ArrowUpDown : sort.dir === 1 ? ArrowUp : ArrowDown;
    return (
      <th scope="col" aria-sort={active ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'} className="px-3 py-2 text-left">
        <button
          type="button"
          onClick={() => setSort((s) => ({ key, dir: s.key === key ? ((s.dir * -1) as 1 | -1) : 1 }))}
          className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#303653] hover:text-[#171b3c] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7769d8]/40 rounded"
        >
          {label}
          <Icon className="h-3 w-3" aria-hidden="true" />
        </button>
      </th>
    );
  };

  return (
    <Card padding="none" className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-[#e6e9f7] p-4">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#66708f]" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('scopeCreep.searchPlaceholder')}
            aria-label={t('scopeCreep.searchPlaceholder')}
            className="w-full rounded-lg border border-[#d5daf0] bg-white py-1.5 pl-8 pr-3 text-[13px] text-[#171b3c] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7769d8]/40"
          />
        </div>
        <select aria-label={t('scopeCreep.filterClassification')} value={cls} onChange={(e) => setCls(e.target.value as typeof cls)} className={selectClass}>
          <option value="all">{t('scopeCreep.filterAllClassifications')}</option>
          {(['IN_SCOPE', 'OUT_OF_SCOPE', 'AMBIGUOUS'] as ScopeClassification[]).map((c) => (
            <option key={c} value={c}>
              {tx(`scopeCreep.class_${c}`, c)}
            </option>
          ))}
        </select>
        <select aria-label={t('scopeCreep.filterStatus')} value={state} onChange={(e) => setState(e.target.value as typeof state)} className={selectClass}>
          <option value="all">{t('scopeCreep.filterAllStatuses')}</option>
          {WORKFLOW_STATES.map((s) => (
            <option key={s} value={s}>
              {tx(`scopeCreep.state_${s}`, s)}
            </option>
          ))}
        </select>
        <select aria-label={t('scopeCreep.filterSource')} value={source} onChange={(e) => setSource(e.target.value)} className={selectClass}>
          <option value="all">{t('scopeCreep.filterAllSources')}</option>
          {sourceOptions.map((s) => (
            <option key={s} value={s}>
              {tx(`scopeCreep.source_${s}`, s)}
            </option>
          ))}
        </select>
        <select aria-label={t('scopeCreep.filterPriority')} value={priority} onChange={(e) => setPriority(e.target.value)} className={selectClass}>
          <option value="all">{t('scopeCreep.filterAllPriorities')}</option>
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {tx(`scopeCreep.priority_${p}`, p)}
            </option>
          ))}
        </select>
      </div>
      {rows.length === 0 ? (
        <p className="px-4 py-8 text-center text-[13px] text-[#66708f]">
          {items.length === 0 ? t('scopeCreep.emptyDesc') : t('scopeCreep.emptyFiltered')}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse">
            <caption className="sr-only">{t('scopeCreep.tableCaption')}</caption>
            <thead className="bg-[#f4f6ff]/80">
              <tr>
                {header('title', t('scopeCreep.colRequest'))}
                {header('submittedBy', t('scopeCreep.colSubmittedBy'))}
                {header('classification', t('scopeCreep.colClassification'))}
                {header('related', t('scopeCreep.colRelated'))}
                {header('version', t('scopeCreep.colVersion'))}
                {header('state', t('scopeCreep.colStatus'))}
                {header('date', t('scopeCreep.colDate'))}
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const selected = c.id === selectedId;
                return (
                  <tr
                    key={c.id}
                    onClick={() => onSelect(c.id)}
                    className={`cursor-pointer border-t border-[#e6e9f7] text-[13px] ${selected ? 'bg-[#eef1ff]/75' : 'hover:bg-[#f4f6ff]/80'}`}
                  >
                    <td className="max-w-[260px] px-3 py-2.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelect(c.id);
                        }}
                        aria-current={selected ? 'true' : undefined}
                        className="block w-full truncate text-left font-medium text-[#171b3c] hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7769d8]/40 rounded"
                        title={c.title}
                      >
                        {c.title}
                      </button>
                      <span className="block text-[12px] text-[#66708f]">
                        {tx(`scopeCreep.source_${c.source}`, c.source)} · {tx(`scopeCreep.priority_${c.priority}`, c.priority)}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-[#303653]">
                      {c.submittedByName || tx(`scopeCreep.actor_${c.submittedByRole}`, c.submittedByRole)}
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge tone={CLASS_TONE[c.classification]} dot>
                        {tx(`scopeCreep.class_${c.classification}`, c.classification)}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5 font-medium text-[#171b3c]">
                      {c.relatedRequirementCodes.length ? c.relatedRequirementCodes.slice(0, 2).join(', ') : '—'}
                    </td>
                    <td className="px-3 py-2.5 text-[#303653]">
                      {c.referenceVersionNumber ? t('scopeCreep.versionShort', { version: c.referenceVersionNumber }) : t('scopeCreep.noBaselineShort')}
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge tone={STATE_TONE[c.workflowState]}>{tx(`scopeCreep.state_${c.workflowState}`, c.workflowState)}</Badge>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-[12px] text-[#66708f]">
                      <time dateTime={c.createdAt}>{formatDate(c.createdAt, { day: 'numeric', month: 'short', year: 'numeric' })}</time>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="border-t border-[#e6e9f7] px-4 py-2 text-[12px] text-[#66708f]">
        {t('scopeCreep.tableCount', { shown: rows.length, total: items.length })}
      </p>
    </Card>
  );
}
