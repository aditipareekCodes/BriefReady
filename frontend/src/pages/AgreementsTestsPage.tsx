import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  FileCheck2,
  Fingerprint,
  FlaskConical,
  History,
  Loader2,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { DigitalFingerprintModal } from '../components/agreements/DigitalFingerprintModal';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { HelpTip } from '../components/ui/HelpTip';
import { useBriefStore } from '../hooks/briefContext';
import {
  approveAgreementApi,
  createAgreementVersionApi,
  generateAcceptanceTestsApi,
  listAcceptanceTestsApi,
  listAgreementVersionsApi,
  toggleAcceptanceTestHumanVerifiedApi,
  verifyAgreementHashApi,
} from '../services/api';
import type {
  AcceptanceTestItem,
  AgreementVerifyResult,
  ApprovedBriefVersion,
} from '../types/brief';
import { useI18n, type TranslationKey } from '../i18n';

const SHORT_DATE: Intl.DateTimeFormatOptions = {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  numberingSystem: 'latn',
};

function getVersionStatusMeta(status: ApprovedBriefVersion['status']): {
  labelKey: TranslationKey;
  tone: 'success' | 'neutral' | 'warning';
} {
  if (status === 'approved') {
    return { labelKey: 'agreements.statusMutuallyApproved', tone: 'success' };
  }
  if (status === 'superseded') {
    return { labelKey: 'agreements.statusSuperseded', tone: 'neutral' };
  }
  return { labelKey: 'agreements.statusPendingApproval', tone: 'warning' };
}

/** Split a translated sentence around a `{token}` placeholder so a JSX element can be placed there. */
function splitAround(text: string, token: string): [string, string] {
  const idx = text.indexOf(`{${token}}`);
  if (idx < 0) return [text, ''];
  return [text.slice(0, idx), text.slice(idx + token.length + 2)];
}

export function AgreementsTestsPage() {
  const { activeBrief, refreshBriefs, showToast } = useBriefStore();
  const { t, formatDate } = useI18n();
  const [versions, setVersions] = useState<ApprovedBriefVersion[]>([]);
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);
  const [tests, setTests] = useState<AcceptanceTestItem[]>([]);
  const [verifyResult, setVerifyResult] = useState<AgreementVerifyResult | null>(null);
  const [showNewVersionForm, setShowNewVersionForm] = useState(false);
  const [changeNote, setChangeNote] = useState(() => t('agreements.defaultChangeNote'));
  const [copiedVersionId, setCopiedVersionId] = useState<string | null>(null);
  const [testsExpanded, setTestsExpanded] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const versionHistoryRef = useRef<HTMLDivElement | null>(null);

  const briefId = activeBrief?.id;

  const loadAll = useCallback(async () => {
    if (!briefId) return;
    setLoading(true);
    setVerifyResult(null);
    setSelectedVersionId(null);
    setCopiedVersionId(null);
    setShowNewVersionForm(false);
    try {
      const [vers, atList] = await Promise.all([
        listAgreementVersionsApi(briefId),
        listAcceptanceTestsApi(briefId),
      ]);
      setVersions(vers);
      setTests(atList);
      setSelectedVersionId(vers[0]?.id ?? null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('agreements.loadFailed'), 'error');
    } finally {
      setLoading(false);
    }
  }, [briefId, showToast, t]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const selectedVersion = useMemo(
    () => versions.find((v) => v.id === selectedVersionId) ?? versions[0] ?? null,
    [versions, selectedVersionId]
  );

  const activeVerifyResult =
    verifyResult && selectedVersion && verifyResult.versionId === selectedVersion.id
      ? verifyResult
      : null;

  const verifiedTestsCount = useMemo(
    () => tests.filter((test) => test.testStatus === 'verified_by_human').length,
    [tests]
  );

  const handleSelectVersion = (version: ApprovedBriefVersion) => {
    setSelectedVersionId(version.id);
    if (verifyResult && verifyResult.versionId !== version.id) {
      setVerifyResult(null);
    }
  };

  const handleCreateVersion = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!briefId) return;
    const summary = changeNote.trim() || t('agreements.fallbackChangeNote');
    setBusyAction('create-version');
    try {
      const created = await createAgreementVersionApi(briefId, summary);
      const refreshedVersions = await listAgreementVersionsApi(briefId);
      setVersions(refreshedVersions.length > 0 ? refreshedVersions : [created]);
      setSelectedVersionId(created.id);
      setVerifyResult(null);
      setShowNewVersionForm(false);
      await refreshBriefs();
      showToast(t('agreements.createdToast', { version: created.versionNumber }), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('agreements.createFailed'), 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyFingerprint = async (version: ApprovedBriefVersion) => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(version.sha256Hash);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = version.sha256Hash;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(textarea);
        if (!ok) {
          throw new Error('Clipboard write blocked'); // i18n-ignore (internal, never shown)
        }
      }
      setCopiedVersionId(version.id);
      showToast(t('agreements.copiedToast', { version: version.versionNumber }), 'success');
      window.setTimeout(() => {
        setCopiedVersionId((curr) => (curr === version.id ? null : curr));
      }, 2200);
    } catch {
      showToast(t('agreements.copyFailed'), 'error');
    }
  };

  const handleVerifyIntegrity = async () => {
    if (!briefId || !selectedVersion) return;
    setBusyAction('verify');
    try {
      const res = await verifyAgreementHashApi(briefId, selectedVersion.id);
      setVerifyResult(res);
      showToast(
        res.integrityValid
          ? t('agreements.verifiedToast', { version: res.versionNumber })
          : t('agreements.modifiedToast', { version: res.versionNumber }),
        res.integrityValid ? 'success' : 'error'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('agreements.verifyFailed'), 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleApproveFreelancer = async () => {
    if (!briefId || !selectedVersion) return;
    setBusyAction('approve');
    try {
      const updated = await approveAgreementApi(briefId, selectedVersion.id);
      setVersions((prev) => prev.map((v) => (v.id === updated.id ? updated : v)));
      await refreshBriefs();
      showToast(t('agreements.approvalRecorded', { version: updated.versionNumber }), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('agreements.approvalFailed'), 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRegenerateTests = async () => {
    if (!briefId) return;
    setBusyAction('regen-tests');
    try {
      const updated = await generateAcceptanceTestsApi(briefId, 'auto');
      setTests(updated);
      showToast(t('agreements.testsUpdated'), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('agreements.testsGenerateFailed'), 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleHumanVerify = async (testId: string) => {
    if (!briefId) return;
    try {
      const updated = await toggleAcceptanceTestHumanVerifiedApi(briefId, testId);
      setTests((prev) => prev.map((test) => (test.id === updated.id ? updated : test)));
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('agreements.testStatusUpdateFailed'), 'error');
    }
  };

  if (!activeBrief) {
    return (
      <EmptyState
        icon={<FileCheck2 className="h-6 w-6" />}
        title={t('common.noActiveProject')}
        description={t('agreements.noProjectDescription')}
      />
    );
  }

  const isBusy = busyAction !== null;
  const selectedStatusMeta = selectedVersion ? getVersionStatusMeta(selectedVersion.status) : null;
  const [emptyBodyBefore, emptyBodyAfter] = splitAround(t('agreements.emptyBody'), 'name');
  const [noTestsBefore, noTestsAfter] = splitAround(t('agreements.noTests'), 'action');

  return (
    <div className="space-y-6 max-w-5xl">
      {/* 1. PAGE HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-[26px] sm:text-[28px] font-semibold tracking-tight text-[#171b3c]">
              {t('agreements.pageTitle')}
            </h1>
            <HelpTip
              term={t('agreements.helpTerm')}
              explanation={t('agreements.helpExplanation')}
            />
          </div>
          <p className="text-[14px] text-[#66708f] mt-1">
            {t('agreements.pageSubtitle')}
          </p>
        </div>

        {!loading && selectedVersion && (
          <Button
            variant="secondary"
            size="sm"
            disabled={isBusy}
            leftIcon={<Plus className="h-3.5 w-3.5" />}
            onClick={() => setShowNewVersionForm((prev) => !prev)}
          >
            {showNewVersionForm ? t('agreements.cancelNewVersion') : t('agreements.newVersion')}
          </Button>
        )}
      </div>

      {loading ? (
        <Card padding="lg" className="flex items-center justify-center gap-2.5 py-14 text-[#66708f]">
          <Loader2 className="h-5 w-5 animate-spin text-[#171b3c]" />
          <span>{t('agreements.loadingRecords')}</span>
        </Card>
      ) : !selectedVersion ? (
        /* Empty state when no agreement version exists yet */
        <Card padding="lg" className="space-y-4">
          <div className="flex items-start gap-3">
            <div className="h-11 w-11 rounded-xl bg-[#eef1ff] border border-[#d5daf0] text-[#171b3c] flex items-center justify-center shrink-0">
              <Fingerprint className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-[17px] font-semibold text-[#171b3c]">
                {t('agreements.emptyTitle')}
              </h2>
              <p className="text-[13.5px] text-[#66708f] mt-1">
                {emptyBodyBefore}
                <strong className="text-[#171b3c]">{activeBrief.name}</strong>
                {emptyBodyAfter}
              </p>
            </div>
          </div>

          <form onSubmit={(e) => void handleCreateVersion(e)} className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={changeNote}
              onChange={(e) => setChangeNote(e.target.value)}
              placeholder={t('agreements.notePlaceholder')}
              aria-label={t('agreements.noteAriaLabel')}
              className="flex-1 h-10 px-3.5 rounded-lg border border-[#d5daf0] bg-white text-[13.5px] text-[#171b3c] placeholder:text-[#8a91aa] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
            />
            <Button
              type="submit"
              variant="lime"
              size="md"
              disabled={isBusy}
              leftIcon={
                busyAction === 'create-version' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Fingerprint className="h-4 w-4" />
                )
              }
            >
              {t('agreements.generateFirst')}
            </Button>
          </form>
        </Card>
      ) : (
        <>
          {/* Optional inline New Version creator (preserving prior approved versions) */}
          {showNewVersionForm && (
            <Card padding="md" className="space-y-3 border-[#d5daf0] bg-[#f8f7ff]/90">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[14px] font-semibold text-[#171b3c]">
                  {t('agreements.createVersionTitle', {
                    version: (versions[0]?.versionNumber ?? selectedVersion.versionNumber) + 1,
                  })}
                </h2>
                <span className="text-[12px] text-[#66708f]">
                  {t('agreements.historyPreserved')}
                </span>
              </div>
              <form onSubmit={(e) => void handleCreateVersion(e)} className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={changeNote}
                  onChange={(e) => setChangeNote(e.target.value)}
                  placeholder={t('agreements.newNotePlaceholder')}
                  aria-label={t('agreements.newNoteAriaLabel')}
                  className="flex-1 h-9 px-3 rounded-lg border border-[#d5daf0] bg-white text-[13px] text-[#171b3c] focus:outline-none focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                />
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={isBusy}
                  leftIcon={
                    busyAction === 'create-version' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )
                  }
                >
                  {t('agreements.saveNewVersion')}
                </Button>
              </form>
            </Card>
          )}

          {/* 2. AGREEMENT CARD */}
          <Card padding="md">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <p className="text-[11.5px] font-medium uppercase tracking-wider text-[#66708f]">
                  {t('agreements.projectName')}
                </p>
                <p className="text-[15px] font-semibold text-[#171b3c] mt-1 truncate" title={activeBrief.name}>
                  {activeBrief.name}
                </p>
              </div>
              <div>
                <p className="text-[11.5px] font-medium uppercase tracking-wider text-[#66708f]">
                  {t('agreements.agreementVersion')}
                </p>
                <p className="text-[15px] font-semibold text-[#171b3c] mt-1">
                  v{selectedVersion.versionNumber}
                </p>
              </div>
              <div>
                <p className="text-[11.5px] font-medium uppercase tracking-wider text-[#66708f]">
                  {t('agreements.creationDate')}
                </p>
                <p className="text-[15px] font-medium text-[#171b3c] mt-1">
                  {formatDate(selectedVersion.createdAt, SHORT_DATE)}
                </p>
              </div>
              <div>
                <p className="text-[11.5px] font-medium uppercase tracking-wider text-[#66708f]">
                  {t('agreements.agreementStatus')}
                </p>
                <div className="mt-1">
                  {selectedStatusMeta && (
                    <Badge tone={selectedStatusMeta.tone} dot>
                      {t(selectedStatusMeta.labelKey)}
                    </Badge>
                  )}
                </div>
              </div>
            </div>
          </Card>

          {/* 3. DIGITAL FINGERPRINT (HERO SECTION) */}
          <Card dark padding="lg" className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-11 w-11 rounded-xl bg-[#20254b]/25 border border-[#b9c1e6] flex items-center justify-center shrink-0">
                  <Fingerprint className="h-6 w-6 text-[#d2cdff]" />
                </div>
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-widest text-[#c8c4f5]">
                    {t('agreements.fingerprintEyebrow', { version: selectedVersion.versionNumber })}
                  </span>
                  <h2 className="text-[18px] font-semibold text-white">
                    {t('agreements.uniqueIdentity')}
                  </h2>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="lime"
                  size="md"
                  onClick={() => setScannerOpen(true)}
                  leftIcon={<Fingerprint className="h-4 w-4" />}
                >
                  {t('agreements.openScanner')}
                </Button>
                <Button
                  variant="secondary"
                  size="md"
                  onClick={() => void handleCopyFingerprint(selectedVersion)}
                  leftIcon={
                    copiedVersionId === selectedVersion.id ? (
                      <Check className="h-4 w-4 text-[#117A40]" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )
                  }
                >
                  {copiedVersionId === selectedVersion.id
                    ? t('agreements.copiedFingerprint')
                    : t('agreements.copyFingerprint')}
                </Button>
              </div>
            </div>

            <div className="rounded-lg bg-[#0e1129]/80 border border-white/15 px-4 py-4">
              <code
                data-testid="sha256-fingerprint"
                className="block font-mono text-[14px] sm:text-[17px] leading-relaxed text-[#eef1ff] break-all select-all"
              >
                {selectedVersion.sha256Hash}
              </code>
            </div>

            <div className="space-y-1">
              <p className="text-[13.5px] text-[#e4e7ff]">
                {t('agreements.smallChangeNote')}
              </p>
              <p className="text-[12px] text-[#9fa8d6]">
                {t('agreements.integrityDisclaimer')}
              </p>
            </div>
          </Card>

          {/* 4. VERIFY INTEGRITY */}
          <Card padding="md" className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-[16px] font-semibold text-[#171b3c]">{t('agreements.verifyIntegrity')}</h2>
                <p className="text-[13px] text-[#66708f] mt-0.5">
                  {t('agreements.verifyDescription')}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="primary"
                  size="md"
                  disabled={isBusy}
                  onClick={() => setScannerOpen(true)}
                  leftIcon={<Fingerprint className="h-4 w-4" />}
                >
                  {t('agreements.openScanner')}
                </Button>
                <Button
                  variant="lime"
                  size="md"
                  disabled={isBusy}
                  onClick={() => void handleVerifyIntegrity()}
                  leftIcon={
                    busyAction === 'verify' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <ShieldCheck className="h-4 w-4" />
                    )
                  }
                >
                  {t('agreements.verifyIntegrity')}
                </Button>
              </div>
            </div>

            {activeVerifyResult ? (
              <div
                className={`rounded-lg border p-4 space-y-2.5 ${
                  activeVerifyResult.integrityValid
                    ? 'bg-[#EAF7F0] border-[#BCE6CE]'
                    : 'bg-[#FBEEED] border-[#F2C6C4]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {activeVerifyResult.integrityValid ? (
                      <CheckCircle2 className="h-5 w-5 text-[#117A40]" />
                    ) : (
                      <AlertTriangle className="h-5 w-5 text-[#A83834]" />
                    )}
                    <span
                      className={`text-[15px] font-semibold ${
                        activeVerifyResult.integrityValid ? 'text-[#117A40]' : 'text-[#A83834]'
                      }`}
                    >
                      {activeVerifyResult.integrityValid
                        ? t('agreements.agreementUnchanged')
                        : t('agreements.agreementModified')}
                    </span>
                  </div>
                  <span className="text-[12px] text-[#303653]">
                    {t('agreements.checkedAt', { date: formatDate(activeVerifyResult.checkedAt, SHORT_DATE) })}
                  </span>
                </div>

                <p className="text-[13px] text-[#283052]">{activeVerifyResult.note}</p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1 text-[11.5px] font-mono">
                  <div className="rounded-lg bg-white border border-black/10 px-3 py-2">
                    <span className="block font-sans text-[10.5px] font-semibold uppercase text-[#66708f] mb-0.5">
                      {t('agreements.originalFingerprint')}
                    </span>
                    <span className="break-all text-[#171b3c]">{activeVerifyResult.storedHash}</span>
                  </div>
                  <div className="rounded-lg bg-white border border-black/10 px-3 py-2">
                    <span className="block font-sans text-[10.5px] font-semibold uppercase text-[#66708f] mb-0.5">
                      {t('agreements.recalculatedFingerprint')}
                    </span>
                    <span className="break-all text-[#171b3c]">{activeVerifyResult.computedHash}</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-lg bg-[#f4f6ff]/80 border border-[#e6e9f7] px-3.5 py-2.5 text-[12.5px] text-[#66708f]">
                {(() => {
                  const [before, after] = splitAround(
                    t('agreements.notCheckedYet', { version: selectedVersion.versionNumber }),
                    'action'
                  );
                  return (
                    <>
                      {before}
                      <strong>{t('agreements.verifyIntegrity')}</strong>
                      {after}
                    </>
                  );
                })()}
              </div>
            )}
          </Card>

          {/* 5. APPROVAL STATUS */}
          <Card padding="md" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[16px] font-semibold text-[#171b3c]">
                  {t('agreements.approvalStatusTitle', { version: selectedVersion.versionNumber })}
                </h2>
                <p className="text-[13px] text-[#66708f] mt-0.5">
                  {t('agreements.approvalDescription')}
                </p>
              </div>
              {!selectedVersion.freelancerApprovedAt && selectedVersion.status !== 'superseded' && (
                <Button
                  variant="primary"
                  size="sm"
                  disabled={isBusy}
                  onClick={() => void handleApproveFreelancer()}
                  leftIcon={
                    busyAction === 'approve' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )
                  }
                >
                  {t('agreements.approveAsFreelancer')}
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* Freelancer Approval */}
              <div
                className={`rounded-lg border p-4 ${
                  selectedVersion.freelancerApprovedAt
                    ? 'bg-[#EAF7F0]/75 border-[#BCE6CE]'
                    : 'bg-[#FDF5E8]/75 border-[#F4D9AC]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13.5px] font-semibold text-[#171b3c]">
                    {t('agreements.freelancerApproval')}
                  </span>
                  <Badge tone={selectedVersion.freelancerApprovedAt ? 'success' : 'warning'} dot>
                    {selectedVersion.freelancerApprovedAt ? t('common.statusApproved') : t('common.statusPending')}
                  </Badge>
                </div>
                <div className="mt-2 flex items-center gap-1.5 text-[12.5px] text-[#303653]">
                  <Clock className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {selectedVersion.freelancerApprovedAt
                      ? t('agreements.approvedOn', { date: formatDate(selectedVersion.freelancerApprovedAt, SHORT_DATE) })
                      : t('agreements.awaitingYourApproval')}
                  </span>
                </div>
              </div>

              {/* Client Approval */}
              <div
                className={`rounded-lg border p-4 ${
                  selectedVersion.clientApprovedAt
                    ? 'bg-[#EAF7F0]/75 border-[#BCE6CE]'
                    : 'bg-[#FDF5E8]/75 border-[#F4D9AC]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13.5px] font-semibold text-[#171b3c]">
                    {t('agreements.clientApproval')}
                  </span>
                  <Badge tone={selectedVersion.clientApprovedAt ? 'success' : 'warning'} dot>
                    {selectedVersion.clientApprovedAt ? t('common.statusApproved') : t('common.statusPending')}
                  </Badge>
                </div>
                <div className="mt-2 flex items-center gap-1.5 text-[12.5px] text-[#303653]">
                  <Clock className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {selectedVersion.clientApprovedAt
                      ? t('agreements.approvedOn', { date: formatDate(selectedVersion.clientApprovedAt, SHORT_DATE) })
                      : t('agreements.pendingClientConfirmation')}
                  </span>
                </div>
              </div>
            </div>
          </Card>

          {/* 6. VERSION HISTORY */}
          <div ref={versionHistoryRef}>
          <Card padding="md" className="space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-[16px] font-semibold text-[#171b3c] flex items-center gap-2">
                  <History className="h-4 w-4 text-[#171b3c]" />
                  {t('agreements.versionHistory', { count: versions.length })}
                </h2>
                <p className="text-[12.5px] text-[#66708f] mt-0.5">
                  {t('agreements.versionHistoryDescription')}
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              {versions.map((v) => {
                const isSelected = v.id === selectedVersion.id;
                const statusMeta = getVersionStatusMeta(v.status);
                return (
                  <div
                    key={v.id}
                    onClick={() => handleSelectVersion(v)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleSelectVersion(v);
                      }
                    }}
                    className={`rounded-lg border p-3.5 transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#f4f2ff] border-[#7769d8]'
                        : 'bg-white border-[#e6e9f7] hover:bg-white hover:border-[#c9c3f5]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2.5 py-0.5 rounded-lg bg-[#20254b] text-white text-[12px] font-semibold">
                          v{v.versionNumber}
                        </span>
                        <Badge tone={statusMeta.tone} dot>
                          {t(statusMeta.labelKey)}
                        </Badge>
                        {isSelected && <Badge tone="lime">{t('agreements.selected')}</Badge>}
                        <span className="text-[12.5px] font-medium text-[#171b3c]">
                          {v.changeSummary}
                        </span>
                      </div>
                      <span className="text-[12px] text-[#66708f]">
                        {formatDate(v.createdAt, SHORT_DATE)}
                      </span>
                    </div>

                    <div className="mt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <code className="text-[11.5px] font-mono text-[#171b3c] break-all">
                        {v.sha256Hash}
                      </code>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleCopyFingerprint(v);
                        }}
                        className="inline-flex items-center gap-1 text-[12px] font-medium text-[#171b3c] hover:text-[#171b3c] shrink-0 cursor-pointer"
                      >
                        {copiedVersionId === v.id ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-[#117A40]" />
                            <span>{t('common.copied')}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>{t('common.copy')}</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
          </div>
        </>
      )}

      {/* 7. ACCEPTANCE TESTS (COLLAPSIBLE SECTION AT BOTTOM) */}
      <Card padding="md" className="space-y-4">
        <button
          type="button"
          onClick={() => setTestsExpanded((prev) => !prev)}
          aria-expanded={testsExpanded}
          className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
        >
          <div className="flex items-center gap-2.5 flex-wrap">
            <FlaskConical className="h-4 w-4 text-[#171b3c] shrink-0" />
            <span className="text-[15.5px] font-semibold text-[#171b3c]">
              {t('agreements.acceptanceTests', { count: tests.length })}
            </span>
            {tests.length > 0 && (
              <Badge tone={verifiedTestsCount === tests.length ? 'success' : 'neutral'}>
                {t('agreements.humanVerifiedCount', { verified: verifiedTestsCount, total: tests.length })}
              </Badge>
            )}
          </div>

          <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#171b3c]">
            <span>{testsExpanded ? t('agreements.hideTests') : t('agreements.showTests')}</span>
            {testsExpanded ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </span>
        </button>

        {testsExpanded && (
          <div className="space-y-3 pt-2 border-t border-[#e6e9f7]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-[13px] text-[#66708f]">
                {t('agreements.testsDescription')}
              </p>
              <Button
                variant="secondary"
                size="sm"
                disabled={isBusy || loading}
                leftIcon={
                  busyAction === 'regen-tests' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )
                }
                onClick={() => void handleRegenerateTests()}
              >
                {t('agreements.regenerateTests')}
              </Button>
            </div>

            {tests.length === 0 ? (
              <div className="rounded-lg bg-[#f4f6ff]/80 border border-[#e6e9f7] p-4 text-[13px] text-[#66708f]">
                {noTestsBefore}
                <strong>{t('agreements.regenerateTests')}</strong>
                {noTestsAfter}
              </div>
            ) : (
              <div className="space-y-3">
                {tests.map((test) => (
                  <div
                    key={test.id}
                    className="rounded-lg border border-[#e6e9f7] bg-white p-4 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded-md bg-[#eef1ff]/75 text-[#171b3c] text-[11px] font-semibold">
                          {test.requirementCode}
                        </span>
                        <h3 className="text-[14px] font-semibold text-[#171b3c]">
                          {test.requirementTitle}
                        </h3>
                        <Badge
                          tone={
                            test.testStatus === 'verified_by_human'
                              ? 'success'
                              : test.testStatus === 'needs_clarification'
                                ? 'warning'
                                : 'dark'
                          }
                        >
                          {test.testStatus === 'verified_by_human'
                            ? t('agreements.testStatusVerified')
                            : test.testStatus === 'needs_clarification'
                              ? t('agreements.testStatusNeedsClarification')
                              : t('agreements.testStatusReady')}
                        </Badge>
                      </div>

                      <Button
                        variant={test.testStatus === 'verified_by_human' ? 'secondary' : 'primary'}
                        size="sm"
                        leftIcon={
                          test.testStatus === 'verified_by_human' ? (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          ) : (
                            <ShieldAlert className="h-3.5 w-3.5" />
                          )
                        }
                        onClick={() => void handleToggleHumanVerify(test.id)}
                      >
                        {test.testStatus === 'verified_by_human'
                          ? t('agreements.verified')
                          : t('agreements.markHumanVerified')}
                      </Button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[12.5px]">
                      <div className="rounded-lg bg-[#f4f6ff]/80 border border-[#e6e9f7] p-2.5">
                        <span className="text-[10px] font-bold uppercase text-[#171b3c] block">
                          {t('agreements.given')}
                        </span>
                        <span className="text-[#171b3c]">{test.givenClause}</span>
                      </div>
                      <div className="rounded-lg bg-[#f4f6ff]/80 border border-[#e6e9f7] p-2.5">
                        <span className="text-[10px] font-bold uppercase text-[#171b3c] block">
                          {t('agreements.when')}
                        </span>
                        <span className="text-[#171b3c]">{test.whenClause}</span>
                      </div>
                      <div className="rounded-lg bg-[#f4f6ff]/80 border border-[#e6e9f7] p-2.5">
                        <span className="text-[10px] font-bold uppercase text-[#171b3c] block">
                          {t('agreements.then')}
                        </span>
                        <span className="text-[#171b3c]">{test.thenClause}</span>
                      </div>
                    </div>

                    {test.clarificationNote && (
                      <p className="text-[12px] text-[#9b6500]">{test.clarificationNote}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Card>

      {selectedVersion && (
        <DigitalFingerprintModal
          open={scannerOpen}
          onClose={() => setScannerOpen(false)}
          briefId={activeBrief.id}
          projectName={activeBrief.name}
          version={selectedVersion}
          initialVerifyResult={activeVerifyResult}
          onVerified={(res) => {
            setVerifyResult(res);
            setVersions((prev) =>
              prev.map((v) =>
                v.id === res.versionId
                  ? { ...v, lastVerifiedAt: res.lastVerifiedAt ?? res.checkedAt }
                  : v
              )
            );
          }}
          onJumpToHistory={() => {
            versionHistoryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
        />
      )}
    </div>
  );
}
