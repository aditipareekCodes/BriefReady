import React, { useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  Loader2,
  MailCheck,
  Send,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { useBriefStore } from '../../hooks/briefContext';
import { createInvitationApi, revokeInvitationApi } from '../../services/api';
import type { CreateInvitationResponse, ProjectBrief } from '../../types/brief';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

interface GenerateQuestionnaireModalProps {
  brief: ProjectBrief;
  isOpen: boolean;
  onClose: () => void;
  onCreated?: (res: CreateInvitationResponse) => void;
  onRevoked?: () => void;
}

export function GenerateQuestionnaireModal({
  brief,
  isOpen,
  onClose,
  onCreated,
  onRevoked,
}: GenerateQuestionnaireModalProps) {
  const { settings, showToast } = useBriefStore();

  const [clientEmail, setClientEmail] = useState('');
  const [expiresInDays, setExpiresInDays] = useState(14);
  const [requireOtp, setRequireOtp] = useState(false);
  const [includeBlueprint, setIncludeBlueprint] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isRevoking, setIsRevoking] = useState(false);
  const [revokedDone, setRevokedDone] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [created, setCreated] = useState<CreateInvitationResponse | null>(null);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);

  if (!isOpen) return null;

  const fullUrl = created ? `${window.location.origin}${created.portalPath}` : '';

  const formatDateTime = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setRevokedDone(false);
    if (requireOtp && !clientEmail.trim()) {
      setErrorMsg('Please enter the client email address when Email OTP verification is enabled.');
      return;
    }
    setIsGenerating(true);
    try {
      const res = await createInvitationApi(brief.id, {
        clientEmail: clientEmail.trim() || undefined,
        expiresInDays,
        requireEmailOtp: requireOtp && Boolean(clientEmail.trim()),
        includeBlueprint,
        mode: settings.preferredAnalysisMode,
      });
      setCreated(res);
      onCreated?.(res);
      showToast('Client invitation created and saved.', 'success');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to generate client invitation.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleRevoke = async () => {
    if (!created) return;
    setIsRevoking(true);
    setErrorMsg(null);
    try {
      await revokeInvitationApi(brief.id, created.invitation.id);
      setRevokedDone(true);
      onRevoked?.();
      showToast('Invitation revoked.', 'info');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to revoke invitation.');
    } finally {
      setIsRevoking(false);
    }
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopyFeedback(`${label} copied to clipboard`);
      showToast(`${label} copied.`, 'success');
      window.setTimeout(() => setCopyFeedback(null), 2500);
    } catch {
      showToast('Copy failed — please select and copy manually.', 'warning');
    }
  };

  const handleClose = () => {
    setCreated(null);
    setRevokedDone(false);
    setCopyFeedback(null);
    setErrorMsg(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#171b3c]/35 backdrop-blur-sm">
      <Card padding="lg" className="w-full max-w-xl max-h-[92vh] overflow-y-auto space-y-5 !bg-white/90">
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#e6e9f7]">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#7267c8]">
              {created ? 'CLIENT INVITATION CREATED' : 'CLIENT CLARIFICATION PORTAL'}
            </span>
            <h2 className="text-[19px] font-semibold text-[#171b3c] mt-1">
              {created ? brief.name : 'Invite Client to Clarify Requirements'}
            </h2>
            <p className="text-[13px] text-[#66708f] mt-0.5">
              {created
                ? `Share this one-time link and access code with ${brief.clientName}.`
                : `Generate a secure, expiring onboarding link for ${brief.clientName}.`}
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 rounded-lg text-[#66708f] hover:bg-[#eef1ff] hover:text-[#171b3c] cursor-pointer"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!created ? (
          <form onSubmit={handleGenerate} className="space-y-4">
            {errorMsg && (
              <div className="rounded-xl bg-[#FBEEED] border border-[#F2C6C4] p-3 text-[13px] text-[#A83834]">
                {errorMsg}
              </div>
            )}

            <div className="rounded-xl bg-[#f4f6ff]/80 border border-[#e6e9f7] p-3.5 text-[12.5px] text-[#414b70] space-y-1">
              <div className="font-semibold text-[#171b3c] flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-[#18A957]" />
                Client Privacy & Security
              </div>
              <p>
                Clients only see tailored clarification questions, feature priority selections, and budget preferences. Internal developer notes and raw scores stay private.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[12px] font-semibold text-[#171b3c] mb-1">
                  Client Email (Optional)
                </label>
                <input
                  type="email"
                  value={clientEmail}
                  onChange={(e) => setClientEmail(e.target.value)}
                  placeholder="client@company.com"
                  className="w-full h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                />
              </div>

              <div>
                <label className="block text-[12px] font-semibold text-[#171b3c] mb-1">
                  Invitation Expiry
                </label>
                <select
                  value={expiresInDays}
                  onChange={(e) => setExpiresInDays(Number(e.target.value))}
                  className="w-full h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                >
                  <option value={1}>1 day (24 hours)</option>
                  <option value={7}>7 days</option>
                  <option value={14}>14 days (Recommended)</option>
                  <option value={30}>30 days</option>
                </select>
              </div>
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[#d6dbf3] bg-[#f4f6ff]/60 cursor-pointer">
              <input
                type="checkbox"
                checked={includeBlueprint}
                onChange={(e) => setIncludeBlueprint(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#7769d8]"
              />
              <div className="text-[12.5px]">
                <div className="font-semibold text-[#171b3c]">
                  Include Visual Product Blueprint Preview
                </div>
                <p className="text-[#66708f]">
                  Lets the client explore the interactive prototype and confirm, modify, reject, or request missing screens before development starts.
                </p>
              </div>
            </label>

            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[#d6dbf3] bg-[#f4f6ff]/60 cursor-pointer">
              <input
                type="checkbox"
                checked={requireOtp}
                onChange={(e) => setRequireOtp(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#7769d8]"
              />
              <div className="text-[12.5px]">
                <div className="font-semibold text-[#171b3c] flex items-center gap-1.5">
                  <MailCheck className="h-3.5 w-3.5 text-[#7769d8]" />
                  Require Email OTP Verification
                </div>
                <p className="text-[#66708f]">
                  Adds a 6-digit email verification code check on top of the cryptographic URL token and one-time access code.
                </p>
              </div>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={handleClose}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant="lime"
                disabled={isGenerating}
                leftIcon={
                  isGenerating ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )
                }
              >
                {isGenerating ? 'Generating Invitation...' : 'Generate Invitation'}
              </Button>
            </div>
          </form>
        ) : (
          <div className="space-y-4">
            {errorMsg && (
              <div className="rounded-xl bg-[#FBEEED] border border-[#F2C6C4] p-3 text-[13px] text-[#A83834]">
                {errorMsg}
              </div>
            )}

            {copyFeedback && (
              <div className="rounded-xl bg-[#EAF7F0] border border-[#BCE6CE] px-3.5 py-2 text-[12.5px] font-medium text-[#117A40] flex items-center gap-2">
                <Check className="h-4 w-4 shrink-0" />
                <span>{copyFeedback}</span>
              </div>
            )}

            {revokedDone ? (
              <div className="rounded-xl bg-[#FBEEED] border border-[#F2C6C4] p-4 text-[13px] text-[#A83834]">
                This invitation has been revoked. The client can no longer open or submit using this link.
              </div>
            ) : (
              <div className="rounded-2xl br-glass-dark text-white p-4 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <Badge tone="lime">Pending</Badge>
                  <span className="text-[12px] text-[#b4bce0]">
                    Expires {formatDateTime(created.invitation.expiresAt)}
                  </span>
                </div>

                <div>
                  <div className="text-[11px] text-[#b4bce0] mb-1">Client Invitation Link</div>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 bg-white/8 border border-white/15 rounded-xl px-3 py-2 text-[12px] text-white break-all">
                      {fullUrl}
                    </code>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      leftIcon={<Copy className="h-3.5 w-3.5" />}
                      onClick={() => void copyText(fullUrl, 'Invitation link')}
                    >
                      Copy Link
                    </Button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-white/12">
                  <div className="flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-[#b5aeff]" />
                    <span className="text-[12.5px] text-[#b4bce0]">One-Time Access Code:</span>
                    <code className="px-2.5 py-1 rounded-lg bg-[#7769d8] text-white font-mono font-bold text-[14px] tracking-widest">
                      {created.accessCode}
                    </code>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    leftIcon={<Copy className="h-3.5 w-3.5" />}
                    onClick={() => void copyText(created.accessCode, 'Access code')}
                  >
                    Copy Access Code
                  </Button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <div className="flex items-center gap-2">
                {!revokedDone && (
                  <>
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      disabled={isRevoking}
                      leftIcon={<XCircle className="h-3.5 w-3.5" />}
                      onClick={() => void handleRevoke()}
                    >
                      {isRevoking ? 'Revoking...' : 'Revoke Invitation'}
                    </Button>
                    <a
                      href={created.portalPath}
                      target="_blank"
                      rel="noreferrer"
                      className="br-glass-btn inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-[#d6dbf3] bg-white/75 hover:bg-white text-[13px] font-medium text-[#171b3c]"
                    >
                      <ExternalLink className="h-3.5 w-3.5 text-[#7769d8]" />
                      Open Portal
                    </a>
                  </>
                )}
              </div>
              <Button type="button" variant="primary" size="sm" onClick={handleClose}>
                Done
              </Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
