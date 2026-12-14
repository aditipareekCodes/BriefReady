import { useCallback, useEffect, useState } from 'react';
import { Loader2, Lock } from 'lucide-react';
import { Button } from '../ui/Button';
import { useI18n } from '../../i18n';
import { approveAgreementApi, createAgreementVersionApi, listAgreementVersionsApi } from '../../services/api';
import type { ApprovedBriefVersion } from '../../types/brief';

interface Props {
  briefId: string;
  onChanged: () => void;
}

/**
 * Lock Scope Baseline (BUG-004, option 1). Snapshots the confirmed scope as an agreement version and records the
 * freelancer's approval. It becomes the Scope Creep Radar baseline only after the client also approves it in the
 * client portal. Reuses the existing agreement APIs; the Agreement & Tests page stays hidden.
 */
export function ScopeBaselineLockPanel({ briefId, onChanged }: Props) {
  const { t } = useI18n();
  const [latest, setLatest] = useState<ApprovedBriefVersion | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const versions = await listAgreementVersionsApi(briefId);
      setLatest(versions.find((v) => v.status !== 'superseded') ?? null);
    } catch {
      setLatest(null);
    } finally {
      setLoading(false);
    }
  }, [briefId]);

  useEffect(() => {
    void load();
  }, [load]);

  const lock = async () => {
    setBusy(true);
    setError(null);
    try {
      const version =
        latest && latest.status === 'pending_signatures' && !latest.freelancerApprovedAt
          ? latest
          : await createAgreementVersionApi(briefId, 'Scope baseline locked from the Scope Creep Radar');
      await approveAgreementApi(briefId, version.id);
      await load();
      onChanged();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t('scopeCreep.lockFailed'));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return null;
  const waiting = latest?.status === 'pending_signatures' && !!latest.freelancerApprovedAt && !latest.clientApprovedAt;

  return (
    <div className="space-y-2 rounded-lg border border-[#d5daf0] bg-white px-3 py-3" data-scope-baseline-lock>
      <p className="flex items-center gap-2 text-[14px] font-semibold text-[#171b3c]">
        <Lock className="h-4 w-4" aria-hidden="true" />
        {t('scopeCreep.lockTitle')}
      </p>
      {waiting ? (
        <p className="text-[13px] text-[#303653]">{t('scopeCreep.lockWaitingClient', { version: latest.versionNumber })}</p>
      ) : (
        <>
          <p className="text-[13px] text-[#66708f]">{t('scopeCreep.lockDesc')}</p>
          <Button
            type="button"
            size="sm"
            disabled={busy}
            leftIcon={busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
            onClick={() => void lock()}
          >
            {t('scopeCreep.lockAction')}
          </Button>
        </>
      )}
      {error && (
        <p role="alert" className="text-[13px] text-[#B42318]">
          {error}
        </p>
      )}
    </div>
  );
}
