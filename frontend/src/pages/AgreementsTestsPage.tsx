import { useCallback, useEffect, useMemo, useState } from 'react';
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
import { formatShortDate } from '../utils/scoring';

function getVersionStatusMeta(status: ApprovedBriefVersion['status']) {
  if (status === 'approved') {
    return { label: 'Mutually Approved', tone: 'success' as const };
  }
  if (status === 'superseded') {
    return { label: 'Superseded', tone: 'neutral' as const };
  }
  return { label: 'Pending Approval', tone: 'warning' as const };
}

export function AgreementsTestsPage() {
  const { activeBrief, refreshBriefs, showToast } = useBriefStore();
  const [versions, setVersions] = useState<ApprovedBriefVersion[]>([]);
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);
  const [tests, setTests] = useState<AcceptanceTestItem[]>([]);
  const [verifyResult, setVerifyResult] = useState<AgreementVerifyResult | null>(null);
  const [showNewVersionForm, setShowNewVersionForm] = useState(false);
  const [changeNote, setChangeNote] = useState('Agreed scope snapshot for approval');
  const [copiedVersionId, setCopiedVersionId] = useState<string | null>(null);
  const [testsExpanded, setTestsExpanded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);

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
      showToast(err instanceof Error ? err.message : 'Unable to load agreement records.', 'error');
    } finally {
      setLoading(false);
    }
  }, [briefId, showToast]);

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
    () => tests.filter((t) => t.testStatus === 'verified_by_human').length,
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
    const summary = changeNote.trim() || 'Agreement snapshot created for approval';
    setBusyAction('create-version');
    try {
      const created = await createAgreementVersionApi(briefId, summary);
      const refreshedVersions = await listAgreementVersionsApi(briefId);
      setVersions(refreshedVersions.length > 0 ? refreshedVersions : [created]);
      setSelectedVersionId(created.id);
      setVerifyResult(null);
      setShowNewVersionForm(false);
      await refreshBriefs();
      showToast(
        `Created Agreement v${created.versionNumber} with a new SHA-256 fingerprint.`,
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create agreement version.', 'error');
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
          throw new Error('Clipboard write blocked');
        }
      }
      setCopiedVersionId(version.id);
      showToast(`Copied SHA-256 fingerprint for v${version.versionNumber}.`, 'success');
      window.setTimeout(() => {
        setCopiedVersionId((curr) => (curr === version.id ? null : curr));
      }, 2200);
    } catch {
      showToast('Unable to copy automatically. Select and copy the fingerprint manually.', 'error');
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
          ? `Version v${res.versionNumber} verified: Agreement Unchanged.`
          : `Version v${res.versionNumber} warning: Agreement Modified!`,
        res.integrityValid ? 'success' : 'error'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Integrity verification failed.', 'error');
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
      showToast(`Freelancer approval recorded for v${updated.versionNumber}.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to record approval.', 'error');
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
      showToast('Acceptance tests updated from project requirements.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to generate acceptance tests.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleHumanVerify = async (testId: string) => {
    if (!briefId) return;
    try {
      const updated = await toggleAcceptanceTestHumanVerifiedApi(briefId, testId);
      setTests((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update test status.', 'error');
    }
  };

  if (!activeBrief) {
    return (
      <EmptyState
        icon={<FileCheck2 className="h-6 w-6" />}
        title="No active project selected"
        description="Select a project brief to create and verify its SHA-256 Digital Fingerprint."
      />
    );
  }

  const isBusy = busyAction !== null;
  const selectedStatusMeta = selectedVersion ? getVersionStatusMeta(selectedVersion.status) : null;

  return (
    <div className="space-y-6 max-w-5xl">
      {/* 1. PAGE HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-[26px] sm:text-[28px] font-semibold tracking-tight text-[#171b3c]">
              Digital Fingerprint
            </h1>
            <HelpTip
              term="SHA-256 Digital Fingerprint"
              explanation="Creates a unique SHA-256 fingerprint from the saved project agreement snapshot so you can verify whether content changed. SHA-256 checks data integrity only; it is not legal notarization or proof of identity."
            />
          </div>
          <p className="text-[14px] text-[#66708f] mt-1">
            Create and verify a unique digital identity for your project agreement.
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
            {showNewVersionForm ? 'Cancel New Version' : 'New Version'}
          </Button>
        )}
      </div>

      {loading ? (
        <Card padding="lg" className="flex items-center justify-center gap-2.5 py-14 text-[#66708f]">
          <Loader2 className="h-5 w-5 animate-spin text-[#7769d8]" />
          <span>Loading agreement fingerprint and version history...</span>
        </Card>
      ) : !selectedVersion ? (
        /* Empty state when no agreement version exists yet */
        <Card padding="lg" className="space-y-4">
          <div className="flex items-start gap-3">
            <div className="h-11 w-11 rounded-2xl bg-[#ece9ff] border border-[#cfc8fb] text-[#5148a9] flex items-center justify-center shrink-0">
              <Fingerprint className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-[17px] font-semibold text-[#171b3c]">
                No Digital Fingerprint Created Yet
              </h2>
              <p className="text-[13.5px] text-[#66708f] mt-1">
                Create version 1 for <strong className="text-[#171b3c]">{activeBrief.name}</strong>{' '}
                to lock the current agreement snapshot and compute its SHA-256 digital fingerprint.
              </p>
            </div>
          </div>

          <form onSubmit={(e) => void handleCreateVersion(e)} className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={changeNote}
              onChange={(e) => setChangeNote(e.target.value)}
              placeholder="Short version note (e.g., Initial agreed MVP scope)"
              aria-label="Agreement version note"
              className="flex-1 h-10 px-3.5 rounded-xl border border-[#d6dbf3] bg-white/85 text-[13.5px] text-[#171b3c] placeholder:text-[#8a91aa] focus:outline-none focus:bg-white focus:border-[#7769d8]"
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
              Generate Digital Fingerprint (v1)
            </Button>
          </form>
        </Card>
      ) : (
        <>
          {/* Optional inline New Version creator (preserving prior approved versions) */}
          {showNewVersionForm && (
            <Card padding="md" className="space-y-3 border-[#cfc8fb] bg-[#f8f7ff]/90">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[14px] font-semibold text-[#171b3c]">
                  Create Version v{(versions[0]?.versionNumber ?? selectedVersion.versionNumber) + 1}
                </h2>
                <span className="text-[12px] text-[#66708f]">
                  Previous approved versions stay preserved in history.
                </span>
              </div>
              <form onSubmit={(e) => void handleCreateVersion(e)} className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={changeNote}
                  onChange={(e) => setChangeNote(e.target.value)}
                  placeholder="Describe what changed in this agreement version"
                  aria-label="New agreement version note"
                  className="flex-1 h-9 px-3 rounded-xl border border-[#d6dbf3] bg-white text-[13px] text-[#171b3c] focus:outline-none focus:border-[#7769d8]"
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
                  Save New Version
                </Button>
              </form>
            </Card>
          )}

          {/* 2. AGREEMENT CARD */}
          <Card padding="md">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <p className="text-[11.5px] font-medium uppercase tracking-wider text-[#727b99]">
                  Project Name
                </p>
                <p className="text-[15px] font-semibold text-[#171b3c] mt-1 truncate" title={activeBrief.name}>
                  {activeBrief.name}
                </p>
              </div>
              <div>
                <p className="text-[11.5px] font-medium uppercase tracking-wider text-[#727b99]">
                  Agreement Version
                </p>
                <p className="text-[15px] font-semibold text-[#171b3c] mt-1">
                  v{selectedVersion.versionNumber}
                </p>
              </div>
              <div>
                <p className="text-[11.5px] font-medium uppercase tracking-wider text-[#727b99]">
                  Creation Date
                </p>
                <p className="text-[15px] font-medium text-[#171b3c] mt-1">
                  {formatShortDate(selectedVersion.createdAt)}
                </p>
              </div>
              <div>
                <p className="text-[11.5px] font-medium uppercase tracking-wider text-[#727b99]">
                  Agreement Status
                </p>
                <div className="mt-1">
                  {selectedStatusMeta && (
                    <Badge tone={selectedStatusMeta.tone} dot>
                      {selectedStatusMeta.label}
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
                <div className="h-11 w-11 rounded-2xl bg-[#7769d8]/25 border border-[#b5aeff]/35 flex items-center justify-center shrink-0">
                  <Fingerprint className="h-6 w-6 text-[#d2cdff]" />
                </div>
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-widest text-[#b5aeff]">
                    SHA-256 Digital Fingerprint · v{selectedVersion.versionNumber}
                  </span>
                  <h2 className="text-[18px] font-semibold text-white">
                    Unique Agreement Identity
                  </h2>
                </div>
              </div>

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
                {copiedVersionId === selectedVersion.id ? 'Copied Fingerprint' : 'Copy Fingerprint'}
              </Button>
            </div>

            <div className="rounded-xl bg-[#0e1129]/80 border border-white/15 px-4 py-4">
              <code
                data-testid="sha256-fingerprint"
                className="block font-mono text-[14px] sm:text-[17px] leading-relaxed text-[#ece9ff] break-all select-all"
              >
                {selectedVersion.sha256Hash}
              </code>
            </div>

            <div className="space-y-1">
              <p className="text-[13.5px] text-[#e4e7ff]">
                Even a small change in agreement content produces a completely different fingerprint.
              </p>
              <p className="text-[12px] text-[#9fa8d6]">
                SHA-256 verifies whether stored agreement data is unchanged; it is not legal notarization or proof of identity.
              </p>
            </div>
          </Card>

          {/* 4. VERIFY INTEGRITY */}
          <Card padding="md" className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-[16px] font-semibold text-[#171b3c]">Verify Integrity</h2>
                <p className="text-[13px] text-[#66708f] mt-0.5">
                  Recalculate the SHA-256 hash from the saved agreement snapshot and compare it with the original fingerprint.
                </p>
              </div>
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
                Verify Integrity
              </Button>
            </div>

            {activeVerifyResult ? (
              <div
                className={`rounded-xl border p-4 space-y-2.5 ${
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
                        ? 'Agreement Unchanged'
                        : 'Agreement Modified'}
                    </span>
                  </div>
                  <span className="text-[12px] text-[#515a7c]">
                    Checked {formatShortDate(activeVerifyResult.checkedAt)}
                  </span>
                </div>

                <p className="text-[13px] text-[#283052]">{activeVerifyResult.note}</p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1 text-[11.5px] font-mono">
                  <div className="rounded-lg bg-white/80 border border-black/10 px-3 py-2">
                    <span className="block font-sans text-[10.5px] font-semibold uppercase text-[#66708f] mb-0.5">
                      Original Fingerprint
                    </span>
                    <span className="break-all text-[#171b3c]">{activeVerifyResult.storedHash}</span>
                  </div>
                  <div className="rounded-lg bg-white/80 border border-black/10 px-3 py-2">
                    <span className="block font-sans text-[10.5px] font-semibold uppercase text-[#66708f] mb-0.5">
                      Recalculated Fingerprint
                    </span>
                    <span className="break-all text-[#171b3c]">{activeVerifyResult.computedHash}</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-xl bg-[#f7f8fd] border border-[#e6e9f7] px-3.5 py-2.5 text-[12.5px] text-[#66708f]">
                Not checked yet for v{selectedVersion.versionNumber}. Click <strong>Verify Integrity</strong> to compute and compare the SHA-256 hash now.
              </div>
            )}
          </Card>

          {/* 5. APPROVAL STATUS */}
          <Card padding="md" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[16px] font-semibold text-[#171b3c]">
                  Approval Status · v{selectedVersion.versionNumber}
                </h2>
                <p className="text-[13px] text-[#66708f] mt-0.5">
                  Both freelancer and client approvals are recorded with timestamps against this exact fingerprint.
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
                  Approve as Freelancer
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* Freelancer Approval */}
              <div
                className={`rounded-xl border p-4 ${
                  selectedVersion.freelancerApprovedAt
                    ? 'bg-[#EAF7F0]/75 border-[#BCE6CE]'
                    : 'bg-[#FDF5E8]/75 border-[#F4D9AC]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13.5px] font-semibold text-[#171b3c]">
                    Freelancer Approval
                  </span>
                  <Badge tone={selectedVersion.freelancerApprovedAt ? 'success' : 'warning'} dot>
                    {selectedVersion.freelancerApprovedAt ? 'Approved' : 'Pending'}
                  </Badge>
                </div>
                <div className="mt-2 flex items-center gap-1.5 text-[12.5px] text-[#414b70]">
                  <Clock className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {selectedVersion.freelancerApprovedAt
                      ? `Approved on ${formatShortDate(selectedVersion.freelancerApprovedAt)}`
                      : 'Awaiting your approval'}
                  </span>
                </div>
              </div>

              {/* Client Approval */}
              <div
                className={`rounded-xl border p-4 ${
                  selectedVersion.clientApprovedAt
                    ? 'bg-[#EAF7F0]/75 border-[#BCE6CE]'
                    : 'bg-[#FDF5E8]/75 border-[#F4D9AC]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13.5px] font-semibold text-[#171b3c]">
                    Client Approval
                  </span>
                  <Badge tone={selectedVersion.clientApprovedAt ? 'success' : 'warning'} dot>
                    {selectedVersion.clientApprovedAt ? 'Approved' : 'Pending'}
                  </Badge>
                </div>
                <div className="mt-2 flex items-center gap-1.5 text-[12.5px] text-[#414b70]">
                  <Clock className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {selectedVersion.clientApprovedAt
                      ? `Approved on ${formatShortDate(selectedVersion.clientApprovedAt)}`
                      : 'Pending client confirmation via Client Portal'}
                  </span>
                </div>
              </div>
            </div>
          </Card>

          {/* 6. VERSION HISTORY */}
          <Card padding="md" className="space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-[16px] font-semibold text-[#171b3c] flex items-center gap-2">
                  <History className="h-4 w-4 text-[#7769d8]" />
                  Version History ({versions.length})
                </h2>
                <p className="text-[12.5px] text-[#66708f] mt-0.5">
                  Any change creates a new version. Previously approved versions remain locked and never overwritten.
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
                    className={`rounded-xl border p-3.5 transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#f4f2ff] border-[#7769d8] shadow-[0_4px_14px_rgba(119,105,216,0.12)]'
                        : 'bg-white/70 border-[#e6e9f7] hover:bg-white hover:border-[#c9c3f5]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2.5 py-0.5 rounded-lg bg-[#26264f] text-white text-[12px] font-semibold">
                          v{v.versionNumber}
                        </span>
                        <Badge tone={statusMeta.tone} dot>
                          {statusMeta.label}
                        </Badge>
                        {isSelected && <Badge tone="lime">Selected</Badge>}
                        <span className="text-[12.5px] font-medium text-[#171b3c]">
                          {v.changeSummary}
                        </span>
                      </div>
                      <span className="text-[12px] text-[#66708f]">
                        {formatShortDate(v.createdAt)}
                      </span>
                    </div>

                    <div className="mt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <code className="text-[11.5px] font-mono text-[#5148a9] break-all">
                        {v.sha256Hash}
                      </code>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleCopyFingerprint(v);
                        }}
                        className="inline-flex items-center gap-1 text-[12px] font-medium text-[#5148a9] hover:text-[#26264f] shrink-0 cursor-pointer"
                      >
                        {copiedVersionId === v.id ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-[#117A40]" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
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
            <FlaskConical className="h-4 w-4 text-[#7769d8] shrink-0" />
            <span className="text-[15.5px] font-semibold text-[#171b3c]">
              Auto-Acceptance Tests ({tests.length})
            </span>
            {tests.length > 0 && (
              <Badge tone={verifiedTestsCount === tests.length ? 'success' : 'neutral'}>
                {verifiedTestsCount}/{tests.length} Human Verified
              </Badge>
            )}
          </div>

          <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#5148a9]">
            <span>{testsExpanded ? 'Hide Tests' : 'Show Tests'}</span>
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
                Given / When / Then checks generated from project requirements for human review.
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
                Regenerate Acceptance Tests
              </Button>
            </div>

            {tests.length === 0 ? (
              <div className="rounded-xl bg-[#f7f8fd] border border-[#e6e9f7] p-4 text-[13px] text-[#66708f]">
                No acceptance tests generated yet for this project. Click <strong>Regenerate Acceptance Tests</strong> to create them from your requirements.
              </div>
            ) : (
              <div className="space-y-3">
                {tests.map((t) => (
                  <div
                    key={t.id}
                    className="rounded-xl border border-[#e6e9f7] bg-white/80 p-4 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded-md bg-[#eef0fc] text-[#5148a9] text-[11px] font-semibold">
                          {t.requirementCode}
                        </span>
                        <h3 className="text-[14px] font-semibold text-[#171b3c]">
                          {t.requirementTitle}
                        </h3>
                        <Badge
                          tone={
                            t.testStatus === 'verified_by_human'
                              ? 'success'
                              : t.testStatus === 'needs_clarification'
                                ? 'warning'
                                : 'dark'
                          }
                        >
                          {t.testStatus === 'verified_by_human'
                            ? 'Human Verified'
                            : t.testStatus === 'needs_clarification'
                              ? 'Needs Clarification'
                              : 'Ready for Verification'}
                        </Badge>
                      </div>

                      <Button
                        variant={t.testStatus === 'verified_by_human' ? 'secondary' : 'primary'}
                        size="sm"
                        leftIcon={
                          t.testStatus === 'verified_by_human' ? (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          ) : (
                            <ShieldAlert className="h-3.5 w-3.5" />
                          )
                        }
                        onClick={() => void handleToggleHumanVerify(t.id)}
                      >
                        {t.testStatus === 'verified_by_human' ? 'Verified' : 'Mark Human Verified'}
                      </Button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[12.5px]">
                      <div className="rounded-xl bg-[#f7f8fd] border border-[#e6e9f7] p-2.5">
                        <span className="text-[10px] font-bold uppercase text-[#5148a9] block">
                          Given
                        </span>
                        <span className="text-[#171b3c]">{t.givenClause}</span>
                      </div>
                      <div className="rounded-xl bg-[#f7f8fd] border border-[#e6e9f7] p-2.5">
                        <span className="text-[10px] font-bold uppercase text-[#5148a9] block">
                          When
                        </span>
                        <span className="text-[#171b3c]">{t.whenClause}</span>
                      </div>
                      <div className="rounded-xl bg-[#f7f8fd] border border-[#e6e9f7] p-2.5">
                        <span className="text-[10px] font-bold uppercase text-[#5148a9] block">
                          Then
                        </span>
                        <span className="text-[#171b3c]">{t.thenClause}</span>
                      </div>
                    </div>

                    {t.clarificationNote && (
                      <p className="text-[12px] text-[#9b6500]">{t.clarificationNote}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
