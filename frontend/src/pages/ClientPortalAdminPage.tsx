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
import {
  listAllInvitationsApi,
  regenerateInvitationApi,
  revokeInvitationApi,
} from '../services/api';
import type { ClientInvitationSummary, CreateInvitationResponse } from '../types/brief';
import { formatShortDate } from '../utils/scoring';

export function ClientPortalAdminPage() {
  const navigate = useNavigate();
  const { briefs, activeBrief, setActiveBriefId, showToast } = useBriefStore();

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
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load invitations.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleRevoke = async (inv: ClientInvitationSummary) => {
    setBusyId(inv.id);
    try {
      await revokeInvitationApi(inv.briefId, inv.id);
      await loadAll();
      showToast('Invitation revoked.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to revoke.', 'error');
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
      showToast('New secure invitation link & access code generated.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to regenerate.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold text-[#171b3c] tracking-tight">
            Client Invitations
          </h1>
          <p className="text-[13.5px] text-[#66708f] mt-0.5">
            Create, monitor, resend, or cancel private questionnaire links for your clients.
          </p>
        </div>

        <Button
          variant="lime"
          leftIcon={<Plus className="h-4 w-4" />}
          disabled={!activeBrief}
          onClick={() => setShowModal(true)}
        >
          {activeBrief ? `Invite Client (${activeBrief.name})` : 'Create a Project First'}
        </Button>
      </div>

      {regeneratedBanner && (
        <Card dark padding="md" className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12px] font-semibold uppercase tracking-wider text-[#c5beff]">
              Regenerated Invitation Credentials
            </span>
            <code className="px-2 py-0.5 rounded-lg bg-[#7769d8] text-white font-mono font-bold text-[13px]">
              Code: {regeneratedBanner.accessCode}
            </code>
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <code className="flex-1 rounded-xl bg-white/8 border border-white/15 px-3 py-1.5 text-[12px] text-white break-all">
              {`${window.location.origin}${regeneratedBanner.portalPath}`}
            </code>
            <Button
              size="sm"
              variant="secondary"
              onClick={async () => {
                await navigator.clipboard.writeText(
                  `Link: ${window.location.origin}${regeneratedBanner.portalPath}\nAccess Code: ${regeneratedBanner.accessCode}`
                );
                showToast('Copied regenerated link and access code.', 'success');
              }}
            >
              Copy Link & Code
            </Button>
          </div>
        </Card>
      )}

      {errorMsg && (
        <div className="rounded-xl bg-[#FBEEED] border border-[#F2C6C4] p-3.5 text-[13px] text-[#A83834] flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading ? (
        <Card padding="lg" className="flex items-center justify-center gap-2 py-12 text-[#66708f]">
          <Loader2 className="h-5 w-5 animate-spin text-[#7769d8]" />
          <span>Loading invitations...</span>
        </Card>
      ) : invitations.length === 0 ? (
        <EmptyState
          icon={<Send className="h-5 w-5" />}
          title="No client invitations created yet"
          description="Select an analyzed project and invite the client to clarify requirements, feature priorities, and budget preferences."
          action={
            <Button
              variant="lime"
              leftIcon={<Send className="h-4 w-4" />}
              onClick={() => setShowModal(true)}
            >
              Invite Client to Clarify Requirements
            </Button>
          }
        />
      ) : (
        <Card padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#e6e9f7] bg-[#f4f6ff]/70 text-[11.5px] font-semibold uppercase tracking-wider text-[#66708f]">
                  <th className="py-3 px-5">Project</th>
                  <th className="py-3 px-4">Token Prefix</th>
                  <th className="py-3 px-4">Invitation Status</th>
                  <th className="py-3 px-4">Created</th>
                  <th className="py-3 px-4">Expiry</th>
                  <th className="py-3 px-4">Response Status</th>
                  <th className="py-3 px-4 w-36">Completion</th>
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6e9f7] text-[13px]">
                {invitations.map((inv) => {
                  const isBusy = busyId === inv.id;
                  const projectName = briefNameById.get(inv.briefId) ?? inv.briefId;
                  return (
                    <tr key={inv.id} className="hover:bg-white/55 transition-colors">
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
                          {inv.status.charAt(0).toUpperCase() + inv.status.slice(1)}
                        </Badge>
                      </td>
                      <td className="py-3.5 px-4 text-[#66708f] whitespace-nowrap">
                        {formatShortDate(inv.createdAt)}
                      </td>
                      <td className="py-3.5 px-4 text-[#66708f] whitespace-nowrap">
                        {formatShortDate(inv.expiresAt)}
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
                            ? inv.developerReviewStatus.replace('_', ' ')
                            : 'Waiting for Client'}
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
                            Responses
                          </Button>
                          {inv.status !== 'used' && (
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={isBusy}
                              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                              onClick={() => void handleRegenerate(inv)}
                            >
                              Regenerate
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
                              Revoke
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
