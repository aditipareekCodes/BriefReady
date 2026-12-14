import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Loader2, ShieldCheck } from 'lucide-react';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { useI18n } from '../../i18n';
import { approveClientScopeBaselineApi, getClientScopeBaselineApi, type ClientScopeBaseline } from '../../services/scopeApi';

interface Props {
  token: string;
  accessCode: string;
  otpCode?: string;
}

/** Client approval of the scope baseline the freelancer locked (BUG-004, option 1). Hidden when nothing is proposed. */
export function ClientScopeBaselinePanel({ token, accessCode, otpCode }: Props) {
  const { t } = useI18n();
  const [baseline, setBaseline] = useState<ClientScopeBaseline | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const code = accessCode.trim().toUpperCase();
  const otp = otpCode?.trim() || undefined;

  const load = useCallback(async () => {
    try {
      setBaseline((await getClientScopeBaselineApi(token, { accessCode: code, otpCode: otp })).baseline);
    } catch {
      setBaseline(null);
    }
  }, [token, code, otp]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!baseline || !baseline.freelancerApprovedAt) return null;

  const approve = async () => {
    setBusy(true);
    setError(null);
    try {
      await approveClientScopeBaselineApi(token, { accessCode: code, otpCode: otp, versionId: baseline.versionId });
      await load();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t('scopeCreep.clientBaselineFailed'));
    } finally {
      setBusy(false);
    }
  };

  if (baseline.status === 'approved') {
    return (
      <Card padding="lg" data-client-scope-baseline>
        <p className="flex items-center gap-2 text-[14px] font-semibold text-[#18A957]">
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          {t('scopeCreep.clientBaselineApproved', { version: baseline.versionNumber })}
        </p>
      </Card>
    );
  }

  return (
    <Card padding="lg" className="space-y-3" data-client-scope-baseline>
      <div>
        <h2 className="flex items-center gap-2 text-[17px] font-semibold text-[#171b3c]">
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          {t('scopeCreep.clientBaselineTitle')}
        </h2>
        <p className="mt-0.5 text-[13px] text-[#66708f]">{t('scopeCreep.clientBaselineDesc', { version: baseline.versionNumber })}</p>
      </div>
      <ul className="list-disc space-y-1 pl-5 text-[13px] text-[#303653]">
        {baseline.requirements.map((r, i) => (
          <li key={i}>{r}</li>
        ))}
      </ul>
      <p className="text-[13px] text-[#303653]">
        {baseline.budgetRange && <span className="mr-4">{t('scopeCreep.clientBaselineBudget', { value: baseline.budgetRange })}</span>}
        {baseline.targetDeadline && <span>{t('scopeCreep.clientBaselineDeadline', { value: baseline.targetDeadline })}</span>}
      </p>
      <Button
        type="button"
        variant="lime"
        disabled={busy}
        leftIcon={busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
        onClick={() => void approve()}
      >
        {t('scopeCreep.clientBaselineApprove')}
      </Button>
      {error && (
        <p role="alert" className="text-[13px] text-[#B42318]">
          {error}
        </p>
      )}
    </Card>
  );
}
