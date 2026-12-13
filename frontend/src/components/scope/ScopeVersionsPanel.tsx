import { useCallback, useEffect, useState } from 'react';
import { Loader2, RotateCcw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { useI18n } from '../../i18n';
import { fetchScopeVersionsApi } from '../../services/scopeApi';
import type { ScopeVersion } from '../../types/scope';

/** Scope version history: status, hash, integrity, change summary and which change request created it. */
export function ScopeVersionsPanel({ briefId, refreshKey, onOpenRequest }: { briefId: string; refreshKey: number; onOpenRequest: (id: string) => void }) {
  const { t, tx, formatDate } = useI18n();
  const [versions, setVersions] = useState<ScopeVersion[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setVersions(await fetchScopeVersionsApi(briefId));
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t('scopeCreep.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [briefId, t]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  if (loading && !versions) {
    return (
      <p className="flex items-center gap-2 text-[13px] text-[#66708f]" role="status">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> {t('scopeCreep.loading')}
      </p>
    );
  }
  if (error) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <p role="alert" className="text-[13px] text-[#A83834]">{error}</p>
        <Button size="sm" variant="secondary" onClick={() => void load()} leftIcon={<RotateCcw className="h-3.5 w-3.5" />}>
          {t('common.retry')}
        </Button>
      </div>
    );
  }
  if (!versions || versions.length === 0) {
    return <p className="text-[13px] text-[#66708f]">{t('scopeCreep.versionsEmpty')}</p>;
  }
  return (
    <ol className="space-y-2">
      {versions.map((v) => (
        <li key={v.id} className="rounded-lg border border-[#e6e9f7] bg-white px-3 py-2 text-[13px]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-[#171b3c]">{t('scopeCreep.versionShort', { version: v.versionNumber })}</span>
            <Badge tone={v.status === 'approved' ? 'success' : v.status === 'superseded' ? 'neutral' : 'warning'}>
              {tx(`scopeCreep.versionStatus_${v.status}`, v.status)}
            </Badge>
            {v.isCurrentBaseline && <Badge tone="lime">{t('scopeCreep.versionCurrentBaseline')}</Badge>}
            <span className="inline-flex items-center gap-1 text-[12px] text-[#66708f]">
              {v.integrityValid ? (
                <ShieldCheck className="h-3.5 w-3.5 text-[#18A957]" aria-hidden="true" />
              ) : (
                <ShieldAlert className="h-3.5 w-3.5 text-[#D9534F]" aria-hidden="true" />
              )}
              {v.integrityValid ? t('scopeCreep.integrityOk') : t('scopeCreep.integrityBroken')}
            </span>
            <time dateTime={v.createdAt} className="ml-auto text-[12px] text-[#66708f]">
              {formatDate(v.createdAt, { day: 'numeric', month: 'short', year: 'numeric' })}
            </time>
          </div>
          <p className="mt-0.5 break-words text-[#303653]">{v.changeSummary}</p>
          <p className="text-[12px] text-[#66708f] break-all">
            {t('scopeCreep.versionMeta', { count: v.confirmedRequirementCount, hash: v.sha256Hash.slice(0, 16) })}
          </p>
          {v.createdByChangeRequestId && (
            <button
              type="button"
              onClick={() => onOpenRequest(v.createdByChangeRequestId!)}
              className="mt-0.5 rounded text-[12px] font-medium text-[#171b3c] underline-offset-2 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7769d8]/40"
            >
              {t('scopeCreep.versionCreatedBy', { title: v.createdByChangeRequestTitle ?? v.createdByChangeRequestId })}
            </button>
          )}
        </li>
      ))}
    </ol>
  );
}
