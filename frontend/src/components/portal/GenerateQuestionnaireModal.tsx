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
import { useI18n } from '../../i18n';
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
  const { t, formatDate } = useI18n();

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

  const formatDateTime = (iso: string) =>
    formatDate(iso, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setRevokedDone(false);
    if (requireOtp && !clientEmail.trim()) {
      setErrorMsg(t('questionnaireModal.otpEmailRequired'));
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
      showToast(t('questionnaireModal.toastCreated'), 'success');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('questionnaireModal.errorGenerate'));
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
      showToast(t('questionnaireModal.toastRevoked'), 'info');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('questionnaireModal.errorRevoke'));
    } finally {
      setIsRevoking(false);
    }
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopyFeedback(t('questionnaireModal.copiedFeedback', { label }));
      showToast(t('questionnaireModal.copiedToast', { label }), 'success');
      window.setTimeout(() => setCopyFeedback(null), 2500);
    } catch {
      showToast(t('questionnaireModal.copyFailed'), 'warning');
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#171b3c]/38 backdrop-blur-[4px]">
      <Card padding="lg" className="w-full max-w-xl max-h-[92vh] overflow-y-auto space-y-5 !bg-white/92 backdrop-blur-2xl">
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#e6e9f7]">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#171b3c]">
              {created ? t('questionnaireModal.eyebrowCreated') : t('questionnaireModal.eyebrowNew')}
            </span>
            <h2 className="text-[19px] font-semibold text-[#171b3c] mt-1">
              {created ? brief.name : t('questionnaireModal.title')}
            </h2>
            <p className="text-[13px] text-[#66708f] mt-0.5">
              {created
                ? t('questionnaireModal.subtitleCreated', { clientName: brief.clientName })
                : t('questionnaireModal.subtitleNew', { clientName: brief.clientName })}
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="br-glass-btn p-1.5 rounded-lg text-[#66708f] hover:bg-[#eef1ff]/75 hover:text-[#171b3c] cursor-pointer"
            aria-label={t('questionnaireModal.closeModal')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!created ? (
          <form onSubmit={handleGenerate} className="space-y-4">
            {errorMsg && (
              <div className="rounded-lg bg-[#FBEEED] border border-[#F2C6C4] p-3 text-[13px] text-[#A83834]">
                {errorMsg}
              </div>
            )}

            <div className="rounded-lg bg-[#eef1ff]/75 border border-[#e6e9f7] p-3.5 text-[12.5px] text-[#303653] space-y-1">
              <div className="font-semibold text-[#171b3c] flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-[#18A957]" />
                {t('questionnaireModal.privacyTitle')}
              </div>
              <p>
                {t('questionnaireModal.privacyBody')}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[12px] font-semibold text-[#171b3c] mb-1">
                  {t('questionnaireModal.clientEmailLabel')}
                </label>
                <input
                  type="email"
                  value={clientEmail}
                  onChange={(e) => setClientEmail(e.target.value)}
                  placeholder="client@company.com" // i18n-ignore -- sample email address
                  className="w-full h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                />
              </div>

              <div>
                <label className="block text-[12px] font-semibold text-[#171b3c] mb-1">
                  {t('questionnaireModal.expiryLabel')}
                </label>
                <select
                  value={expiresInDays}
                  onChange={(e) => setExpiresInDays(Number(e.target.value))}
                  className="w-full h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                >
                  <option value={1}>{t('questionnaireModal.expiryOneDay')}</option>
                  <option value={7}>{t('common.days', { count: 7 })}</option>
                  <option value={14}>{t('questionnaireModal.expiryRecommended', { count: 14 })}</option>
                  <option value={30}>{t('common.days', { count: 30 })}</option>
                </select>
              </div>
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-lg border border-[#d5daf0] bg-[#eef1ff]/75 cursor-pointer">
              <input
                type="checkbox"
                checked={includeBlueprint}
                onChange={(e) => setIncludeBlueprint(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#7769d8]"
              />
              <div className="text-[12.5px]">
                <div className="font-semibold text-[#171b3c]">
                  {t('questionnaireModal.blueprintTitle')}
                </div>
                <p className="text-[#66708f]">
                  {t('questionnaireModal.blueprintBody')}
                </p>
              </div>
            </label>

            <label className="flex items-start gap-2.5 p-3 rounded-lg border border-[#d5daf0] bg-[#eef1ff]/75 cursor-pointer">
              <input
                type="checkbox"
                checked={requireOtp}
                onChange={(e) => setRequireOtp(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#7769d8]"
              />
              <div className="text-[12.5px]">
                <div className="font-semibold text-[#171b3c] flex items-center gap-1.5">
                  <MailCheck className="h-3.5 w-3.5 text-[#171b3c]" />
                  {t('questionnaireModal.otpTitle')}
                </div>
                <p className="text-[#66708f]">
                  {t('questionnaireModal.otpBody')}
                </p>
              </div>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={handleClose}>
                {t('common.cancel')}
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
                {isGenerating ? t('questionnaireModal.generatingInvitation') : t('questionnaireModal.generateInvitation')}
              </Button>
            </div>
          </form>
        ) : (
          <div className="space-y-4">
            {errorMsg && (
              <div className="rounded-lg bg-[#FBEEED] border border-[#F2C6C4] p-3 text-[13px] text-[#A83834]">
                {errorMsg}
              </div>
            )}

            {copyFeedback && (
              <div className="rounded-lg bg-[#EAF7F0] border border-[#BCE6CE] px-3.5 py-2 text-[12.5px] font-medium text-[#117A40] flex items-center gap-2">
                <Check className="h-4 w-4 shrink-0" />
                <span>{copyFeedback}</span>
              </div>
            )}

            {revokedDone ? (
              <div className="rounded-lg bg-[#FBEEED] border border-[#F2C6C4] p-4 text-[13px] text-[#A83834]">
                {t('questionnaireModal.revokedNotice')}
              </div>
            ) : (
              <div className="rounded-xl br-glass-dark text-white p-4 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <Badge tone="lime">{t('common.statusPending')}</Badge>
                  <span className="text-[12px] text-[#b4bce0]">
                    {t('questionnaireModal.expiresOn', { date: formatDateTime(created.invitation.expiresAt) })}
                  </span>
                </div>

                <div>
                  <div className="text-[11px] text-[#b4bce0] mb-1">{t('questionnaireModal.invitationLinkHeading')}</div>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 bg-white/8 border border-white/15 rounded-lg px-3 py-2 text-[12px] text-white break-all">
                      {fullUrl}
                    </code>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      leftIcon={<Copy className="h-3.5 w-3.5" />}
                      onClick={() => void copyText(fullUrl, t('questionnaireModal.invitationLinkLabel'))}
                    >
                      {t('common.copyLink')}
                    </Button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-white/12">
                  <div className="flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-[#c8c4f5]" />
                    <span className="text-[12.5px] text-[#b4bce0]">{t('questionnaireModal.oneTimeAccessCode')}</span>
                    <code className="px-2.5 py-1 rounded-lg bg-[#20254b] text-white font-mono font-bold text-[14px] tracking-widest">
                      {created.accessCode}
                    </code>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    leftIcon={<Copy className="h-3.5 w-3.5" />}
                    onClick={() => void copyText(created.accessCode, t('questionnaireModal.accessCodeLabel'))}
                  >
                    {t('questionnaireModal.copyAccessCode')}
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
                      {isRevoking ? t('questionnaireModal.revoking') : t('questionnaireModal.revokeInvitation')}
                    </Button>
                    <a
                      href={created.portalPath}
                      target="_blank"
                      rel="noreferrer"
                      className="br-glass-btn inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-[#d5daf0] bg-white hover:bg-white text-[13px] font-medium text-[#171b3c]"
                    >
                      <ExternalLink className="h-3.5 w-3.5 text-[#171b3c]" />
                      {t('questionnaireModal.openPortal')}
                    </a>
                  </>
                )}
              </div>
              <Button type="button" variant="primary" size="sm" onClick={handleClose}>
                {t('questionnaireModal.done')}
              </Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
