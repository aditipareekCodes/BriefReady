import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Eye,
  Loader2,
  Plus,
  RefreshCw,
  Send,
  XCircle,
} from 'lucide-react';
import { GenerateQuestionnaireModal } from '../components/portal/GenerateQuestionnaireModal';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { ScoreBar } from '../components/ui/ScoreBar';
import { useBriefStore } from '../hooks/briefContext';
import { useI18n } from '../i18n';
import {
  listAllInvitationsApi,
  regenerateInvitationApi,
  revokeInvitationApi,
} from '../services/api';
import type { ClientInvitationSummary, CreateInvitationResponse } from '../types/brief';

export function ClientPortalAdminPage() {
  const navigate = useNavigate();
  const { briefs, activeBrief, setActiveBriefId, showToast } = useBriefStore();
  const { t, tx, formatDate } = useI18n();

  const [invitations, setInvitations] = useState<ClientInvitationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [regeneratedBanner, setRegeneratedBanner] = useState<CreateInvitationResponse | null>(null);

  const briefNameById = new Map(briefs.map((b) => [b.id, b.name]));

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await listAllInvitationsApi();
      setInvitations(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('portalAdmin.errorLoad'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleRevoke = async (inv: ClientInvitationSummary) => {
    setBusyId(inv.id);
    try {
      await revokeInvitationApi(inv.briefId, inv.id);
      await loadAll();
      showToast(t('questionnaireModal.toastRevoked'), 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('portalAdmin.errorRevoke'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleRegenerate = async (inv: ClientInvitationSummary) => {
    setBusyId(inv.id);
    try {
      const res = await regenerateInvitationApi(inv.briefId, inv.id);
      setRegeneratedBanner(res);
      await loadAll();
      showToast(t('portalAdmin.toastRegenerated'), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('portalAdmin.errorRegenerate'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold text-[#171b3c] tracking-tight">
            {t('portalAdmin.title')}
          </h1>
          <p className="text-[13.5px] text-[#66708f] mt-0.5">
            {t('portalAdmin.subtitle')}
          </p>
        </div>

        <Button
          variant="lime"
          leftIcon={<Plus className="h-4 w-4" />}
          disabled={!activeBrief}
          onClick={() => setShowModal(true)}
        >
          {activeBrief
            ? t('portalAdmin.inviteClientFor', { project: activeBrief.name })
            : t('portalAdmin.createProjectFirst')}
        </Button>
      </div>

      {regeneratedBanner && (
        <Card dark padding="md" className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12px] font-semibold uppercase tracking-wider text-[#c8c4f5]">
              {t('portalAdmin.regeneratedTitle')}
            </span>
            <code className="px-2 py-0.5 rounded-lg bg-[#20254b] text-white font-mono font-bold text-[13px]">
              {t('portalAdmin.codeValue', { code: regeneratedBanner.accessCode })}
            </code>
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <code className="flex-1 rounded-lg bg-white/8 border border-white/15 px-3 py-1.5 text-[12px] text-white break-all">
              {`${window.location.origin}${regeneratedBanner.portalPath}`}
            </code>
            <Button
              size="sm"
              variant="secondary"
              onClick={async () => {
                await navigator.clipboard.writeText(
                  t('portalAdmin.clipboardText', {
                    link: `${window.location.origin}${regeneratedBanner.portalPath}`,
                    code: regeneratedBanner.accessCode,
                  })
                );
                showToast(t('portalAdmin.toastCopied'), 'success');
              }}
            >
              {t('portalAdmin.copyLinkAndCode')}
            </Button>
          </div>
        </Card>
      )}

      {errorMsg && (
        <div className="rounded-lg bg-[#FBEEED] border border-[#F2C6C4] p-3.5 text-[13px] text-[#A83834] flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading ? (
        <Card padding="lg" className="flex items-center justify-center gap-2 py-12 text-[#66708f]">
          <Loader2 className="h-5 w-5 animate-spin text-[#171b3c]" />
          <span>{t('portalAdmin.loading')}</span>
        </Card>
      ) : invitations.length === 0 ? (
        <EmptyState
          icon={<Send className="h-5 w-5" />}
          title={t('portalAdmin.emptyTitle')}
          description={t('portalAdmin.emptyDescription')}
          action={
            <Button
              variant="lime"
              leftIcon={<Send className="h-4 w-4" />}
              onClick={() => setShowModal(true)}
            >
              {t('questionnaireModal.title')}
            </Button>
          }
        />
      ) : (
        <Card padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#e6e9f7] bg-[#eef1ff]/75 text-[11.5px] font-semibold uppercase tracking-wider text-[#66708f]">
                  <th className="py-3 px-5">{t('portalAdmin.colProject')}</th>
                  <th className="py-3 px-4">{t('portalAdmin.colTokenPrefix')}</th>
                  <th className="py-3 px-4">{t('portalAdmin.colInvitationStatus')}</th>
                  <th className="py-3 px-4">{t('portalAdmin.colCreated')}</th>
                  <th className="py-3 px-4">{t('portalAdmin.colExpiry')}</th>
                  <th className="py-3 px-4">{t('portalAdmin.colResponseStatus')}</th>
                  <th className="py-3 px-4 w-36">{t('portalAdmin.colCompletion')}</th>
                  <th className="py-3 px-5 text-right">{t('portalAdmin.colActions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6e9f7] text-[13px]">
                {invitations.map((inv) => {
                  const isBusy = busyId === inv.id;
                  const projectName = briefNameById.get(inv.briefId) ?? inv.briefId;
                  return (
                    <tr key={inv.id} className="hover:bg-[#eef1ff]/75 transition-colors">
                      <td className="py-3.5 px-5">
                        <div className="font-semibold text-[#171b3c]">{projectName}</div>
                        <div className="text-[12px] text-[#66708f]">{inv.clientName}</div>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-[12px] text-[#66708f]">
                        {inv.tokenPrefix}…
                      </td>
                      <td className="py-3.5 px-4">
                        <Badge
                          tone={
                            inv.status === 'used'
                              ? 'success'
                              : inv.status === 'pending'
                              ? 'lime'
                              : inv.status === 'revoked'
                              ? 'error'
                              : 'warning'
                          }
                          dot
                        >
                          {tx(
                            `portalAdmin.inviteStatus_${inv.status}`,
                            inv.status.charAt(0).toUpperCase() + inv.status.slice(1)
                          )}
                        </Badge>
                      </td>
                      <td className="py-3.5 px-4 text-[#66708f] whitespace-nowrap">
                        {formatDate(inv.createdAt)}
                      </td>
                      <td className="py-3.5 px-4 text-[#66708f] whitespace-nowrap">
                        {formatDate(inv.expiresAt)}
                      </td>
                      <td className="py-3.5 px-4">
                        <Badge
                          tone={
                            inv.developerReviewStatus === 'approved'
                              ? 'success'
                              : inv.status === 'used'
                              ? 'warning'
                              : 'neutral'
                          }
                        >
                          {inv.status === 'used'
                            ? tx(
                                `portalAdmin.reviewStatus_${inv.developerReviewStatus}`,
                                inv.developerReviewStatus.replace('_', ' ')
                              )
                            : t('portalAdmin.waitingForClient')}
                        </Badge>
                      </td>
                      <td className="py-3.5 px-4">
                        <ScoreBar value={inv.completionPercent} showLabel />
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="secondary"
                            leftIcon={<Eye className="h-3.5 w-3.5" />}
                            onClick={() => {
                              setActiveBriefId(inv.briefId);
                              navigate('/app/client-responses');
                            }}
                          >
                            {t('portalAdmin.viewResponses')}
                          </Button>
                          {inv.status !== 'used' && (
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={isBusy}
                              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                              onClick={() => void handleRegenerate(inv)}
                            >
                              {t('portalAdmin.regenerate')}
                            </Button>
                          )}
                          {inv.status === 'pending' && (
                            <Button
                              size="sm"
                              variant="danger"
                              disabled={isBusy}
                              leftIcon={<XCircle className="h-3.5 w-3.5" />}
                              onClick={() => void handleRevoke(inv)}
                            >
                              {t('portalAdmin.revoke')}
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {activeBrief && (
        <GenerateQuestionnaireModal
          brief={activeBrief}
          isOpen={showModal}
          onClose={() => setShowModal(false)}
          onCreated={() => void loadAll()}
          onRevoked={() => void loadAll()}
        />
      )}
    </div>
  );
}
