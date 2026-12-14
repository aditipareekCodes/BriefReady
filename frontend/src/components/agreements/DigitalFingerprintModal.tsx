import { useEffect, useId, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FlaskConical,
  History,
  Info,
  Loader2,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { useI18n, type TranslationKey } from '../../i18n';
import { testAgreementIntegrityApi, verifyAgreementHashApi } from '../../services/api';
import type { AgreementVerifyResult, ApprovedBriefVersion, TestIntegrityResult } from '../../types/brief';

interface DigitalFingerprintModalProps {
  open: boolean;
  onClose: () => void;
  briefId: string;
  projectName: string;
  version: ApprovedBriefVersion;
  initialVerifyResult?: AgreementVerifyResult | null;
  onVerified: (result: AgreementVerifyResult) => void;
  onJumpToHistory?: () => void;
}

type ScanPhase = 'idle' | 'scanning' | 'verified' | 'mismatch' | 'error';

const SCAN_STAGES: TranslationKey[] = [
  'agreements.stageRetrieving',
  'agreements.stageHashing',
  'agreements.stageComparing',
  'agreements.stageValidating',
];

const FINGERPRINT_RIDGE_PATHS = [
  'M100 22 C60 22 30 52 30 92 C30 135 55 168 88 180',
  'M100 32 C66 32 40 58 40 92 C40 128 60 156 88 168',
  'M100 42 C72 42 50 64 50 94 C50 124 66 146 90 157',
  'M100 52 C78 52 60 70 60 95 C60 119 72 138 94 148',
  'M100 62 C84 62 70 77 70 96 C70 114 80 129 98 137',
  'M100 72 C89 72 80 83 80 97 C80 110 88 120 100 126',
  'M100 22 C140 22 170 52 170 92 C170 128 152 155 128 172',
  'M100 32 C134 32 160 58 160 92 C160 122 146 145 122 162',
  'M100 42 C128 42 150 64 150 94 C150 118 138 136 116 150',
  'M100 52 C122 52 140 70 140 95 C140 112 130 127 112 139',
  'M100 62 C116 62 130 77 130 96 C130 108 122 118 108 127',
  'M100 83 C92 83 88 90 88 98 C88 106 94 113 102 116 C111 119 119 111 119 99 C119 90 112 83 100 83',
  'M78 144 C84 154 96 164 108 174',
  'M120 144 C115 156 105 168 96 178',
];

function extractSnapshotDefaults(snapshot: Record<string, unknown>) {
  const finalBrief =
    typeof snapshot.finalBrief === 'object' && snapshot.finalBrief !== null
      ? (snapshot.finalBrief as Record<string, unknown>)
      : {};
  const deliverables = Array.isArray(finalBrief.deliverables)
    ? finalBrief.deliverables
    : Array.isArray(snapshot.deliverables)
    ? snapshot.deliverables
    : [];
  const requirements = Array.isArray(snapshot.confirmedRequirements)
    ? snapshot.confirmedRequirements
    : Array.isArray(snapshot.requirements)
    ? snapshot.requirements
    : [];
  const firstReq =
    requirements.length > 0 && typeof requirements[0] === 'object' && requirements[0] !== null
      ? (requirements[0] as Record<string, unknown>)
      : null;

  return {
    budget:
      snapshot.budgetRange != null
        ? String(snapshot.budgetRange)
        : snapshot.budget != null
        ? String(snapshot.budget)
        : '',
    timeline:
      snapshot.targetDeadline != null
        ? String(snapshot.targetDeadline)
        : snapshot.timeline != null
        ? String(snapshot.timeline)
        : '',
    firstDeliverable: deliverables.length > 0 ? String(deliverables[0]) : '',
    firstRequirementTitle: firstReq?.title != null ? String(firstReq.title) : '',
    requirementCount: requirements.length,
    deliverableCount: deliverables.length,
  };
}

export function DigitalFingerprintModal({
  open,
  onClose,
  briefId,
  projectName,
  version,
  initialVerifyResult,
  onVerified,
  onJumpToHistory,
}: DigitalFingerprintModalProps) {
  const { t, formatDate } = useI18n();
  const prefersReducedMotion = useReducedMotion();
  const titleId = useId();
  const descId = useId();

  const snapshotDefaults = useMemo(
    () => extractSnapshotDefaults(version.canonicalSnapshot || {}),
    [version.canonicalSnapshot]
  );

  const [phase, setPhase] = useState<ScanPhase>('idle');
  const [stageIdx, setStageIdx] = useState(0);
  const [verifyResult, setVerifyResult] = useState<AgreementVerifyResult | null>(initialVerifyResult ?? null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [copiedHash, setCopiedHash] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);

  // Interactive Test Integrity state
  const [testOpen, setTestOpen] = useState(false);
  const [demoBudget, setDemoBudget] = useState(snapshotDefaults.budget);
  const [demoTimeline, setDemoTimeline] = useState(snapshotDefaults.timeline);
  const [demoDeliverable, setDemoDeliverable] = useState(snapshotDefaults.firstDeliverable);
  const [demoReqTitle, setDemoReqTitle] = useState(snapshotDefaults.firstRequirementTitle);
  const [testingDemo, setTestingDemo] = useState(false);
  const [demoResult, setDemoResult] = useState<TestIntegrityResult | null>(null);
  const [demoError, setDemoError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setPhase(
      initialVerifyResult && initialVerifyResult.versionId === version.id
        ? initialVerifyResult.integrityValid
          ? 'verified'
          : 'mismatch'
        : 'idle'
    );
    setVerifyResult(initialVerifyResult && initialVerifyResult.versionId === version.id ? initialVerifyResult : null);
    setScanError(null);
    setCopiedHash(false);
    setDemoBudget(snapshotDefaults.budget);
    setDemoTimeline(snapshotDefaults.timeline);
    setDemoDeliverable(snapshotDefaults.firstDeliverable);
    setDemoReqTitle(snapshotDefaults.firstRequirementTitle);
    setDemoResult(null);
    setDemoError(null);
  }, [open, version.id, initialVerifyResult, snapshotDefaults]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (phase !== 'scanning') return;
    setStageIdx(0);
    const id = window.setInterval(() => {
      setStageIdx((prev) => (prev + 1 < SCAN_STAGES.length ? prev + 1 : prev));
    }, 320);
    return () => window.clearInterval(id);
  }, [phase]);

  if (!open) return null;

  const startVerificationScan = async () => {
    if (phase === 'scanning') return;
    setPhase('scanning');
    setScanError(null);
    try {
      const res = await verifyAgreementHashApi(briefId, version.id);
      setVerifyResult(res);
      onVerified(res);
      setPhase(res.integrityValid ? 'verified' : 'mismatch');
    } catch (err) {
      setScanError(err instanceof Error ? err.message : t('agreements.verifyFailed'));
      setPhase('error');
    }
  };

  const handleCopyHash = async (hash: string) => {
    try {
      await navigator.clipboard.writeText(hash);
      setCopiedHash(true);
      window.setTimeout(() => setCopiedHash(false), 1800);
    } catch {
      // Clipboard blocked in restricted browser contexts.
    }
  };

  const handleDownloadReceipt = () => {
    if (!verifyResult) return;
    const receipt = {
      documentType: 'BriefReady Agreement Integrity Receipt',
      agreementId: version.id,
      projectId: version.briefId,
      projectName: verifyResult.projectName || projectName,
      versionNumber: verifyResult.versionNumber,
      agreementStatus: verifyResult.agreementStatus || version.status,
      integrityValid: verifyResult.integrityValid,
      storedSha256: verifyResult.storedHash,
      computedSha256: verifyResult.computedHash,
      freelancerApprovedAt: verifyResult.freelancerApprovedAt ?? version.freelancerApprovedAt ?? null,
      clientApprovedAt: verifyResult.clientApprovedAt ?? version.clientApprovedAt ?? null,
      verifiedAt: verifyResult.checkedAt,
      note: verifyResult.note,
      disclaimer: t('agreements.receiptDisclaimer'),
    };
    const blob = new Blob([JSON.stringify(receipt, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `briefready-agreement-v${version.versionNumber}-integrity-receipt.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRunTestIntegrity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (testingDemo) return;
    setTestingDemo(true);
    setDemoError(null);
    try {
      const res = await testAgreementIntegrityApi(briefId, version.id, {
        budgetRange: demoBudget,
        targetDeadline: demoTimeline,
        deliverable: demoDeliverable,
        requirementTitle: demoReqTitle,
      });
      setDemoResult(res);
    } catch (err) {
      setDemoError(err instanceof Error ? err.message : t('agreements.verifyFailed'));
    } finally {
      setTestingDemo(false);
    }
  };

  const handleResetDemo = () => {
    setDemoBudget(snapshotDefaults.budget);
    setDemoTimeline(snapshotDefaults.timeline);
    setDemoDeliverable(snapshotDefaults.firstDeliverable);
    setDemoReqTitle(snapshotDefaults.firstRequirementTitle);
    setDemoResult(null);
    setDemoError(null);
  };

  const isMutuallyApproved = (verifyResult?.agreementStatus || version.status) === 'approved';
  const strokeColor =
    phase === 'verified'
      ? isMutuallyApproved
        ? '#18A957'
        : '#F59E0B'
      : phase === 'mismatch' || phase === 'error'
      ? '#EF4444'
      : phase === 'scanning'
      ? '#A5B4FC'
      : '#8E84EE';

  const latestApprovalDate = version.clientApprovedAt || version.freelancerApprovedAt || null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#090b1d]/80 backdrop-blur-sm p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descId}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-2xl rounded-2xl border border-white/15 bg-gradient-to-b from-[#171b3c] to-[#111530] text-white shadow-[0_24px_80px_rgba(0,0,0,0.55)] overflow-hidden my-auto">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-white/10 px-6 py-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-widest text-[#b9c1e6]">
                {t('agreements.fingerprintEyebrow', { version: version.versionNumber })}
              </span>
              {version.status !== 'approved' && (
                <Badge tone="warning">{t('agreements.statusPendingApproval')}</Badge>
              )}
            </div>
            <h2 id={titleId} className="text-[19px] font-semibold text-white mt-0.5">
              {t('agreements.scannerModalTitle')}
            </h2>
            <p id={descId} className="text-[13px] text-[#b9c1e6]">
              {t('agreements.scannerModalSubtitle')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('agreements.closeScanner')}
            className="rounded-lg p-1.5 text-[#b9c1e6] hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-5 max-h-[80vh] overflow-y-auto">
          {version.status !== 'approved' && (
            <div className="flex items-start gap-2.5 rounded-xl border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-3.5 py-2.5 text-[12.5px] text-[#FDE68A]">
              <Info className="h-4 w-4 shrink-0 mt-0.5 text-[#FBBF24]" />
              <span>{t('agreements.draftWarningBanner')}</span>
            </div>
          )}

          {/* Scanner Stage */}
          <div className="flex flex-col items-center text-center space-y-4">
            <div
              role="button"
              tabIndex={0}
              aria-label={t('agreements.scannerButton')}
              onClick={() => void startVerificationScan()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  void startVerificationScan();
                }
              }}
              className={`group relative flex h-52 w-52 items-center justify-center rounded-2xl border transition-all cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a5b4fc] ${
                phase === 'verified'
                  ? 'border-[#18A957]/60 bg-[#18A957]/10 shadow-[0_0_40px_rgba(24,169,87,0.22)]'
                  : phase === 'mismatch' || phase === 'error'
                  ? 'border-[#EF4444]/60 bg-[#EF4444]/10 shadow-[0_0_40px_rgba(239,68,68,0.22)]'
                  : phase === 'scanning'
                  ? 'border-[#7769d8] bg-[#7769d8]/15 shadow-[0_0_40px_rgba(119,105,216,0.32)]'
                  : 'border-white/15 bg-[#0e1129]/85 hover:border-[#7769d8]/70 hover:bg-[#7769d8]/10'
              }`}
            >
              {/* Corner scanner brackets */}
              <span className="pointer-events-none absolute top-2.5 left-2.5 h-5 w-5 border-t-2 border-l-2 border-[#a5b4fc]/70 rounded-tl-md" />
              <span className="pointer-events-none absolute top-2.5 right-2.5 h-5 w-5 border-t-2 border-r-2 border-[#a5b4fc]/70 rounded-tr-md" />
              <span className="pointer-events-none absolute bottom-2.5 left-2.5 h-5 w-5 border-b-2 border-l-2 border-[#a5b4fc]/70 rounded-bl-md" />
              <span className="pointer-events-none absolute bottom-2.5 right-2.5 h-5 w-5 border-b-2 border-r-2 border-[#a5b4fc]/70 rounded-br-md" />

              {/* Animated scanning beam */}
              {phase === 'scanning' && !prefersReducedMotion && (
                <motion.div
                  aria-hidden="true"
                  className="pointer-events-none absolute left-4 right-4 h-1 rounded-full bg-gradient-to-r from-transparent via-[#a5b4fc] to-transparent shadow-[0_0_16px_#a5b4fc]"
                  initial={{ top: 20 }}
                  animate={{ top: [20, 184, 20] }}
                  transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
                />
              )}

              {/* SVG fingerprint illustration */}
              <svg
                viewBox="0 0 200 200"
                className="h-36 w-36"
                fill="none"
                aria-hidden="true"
              >
                {FINGERPRINT_RIDGE_PATHS.map((d, i) => (
                  <path
                    key={i}
                    d={d}
                    stroke={strokeColor}
                    strokeWidth="4.2"
                    strokeLinecap="round"
                    className={phase === 'scanning' ? 'opacity-95 transition-colors duration-300' : 'opacity-85 transition-colors duration-300'}
                  />
                ))}
              </svg>

              {/* Result badge overlay */}
              {phase === 'verified' && (
                <motion.span
                  initial={prefersReducedMotion ? false : { scale: 0.6, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  className={`absolute -bottom-3 -right-3 flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#111530] shadow-lg ${
                    isMutuallyApproved ? 'bg-[#18A957] text-white' : 'bg-[#F59E0B] text-[#111530]'
                  }`}
                >
                  <Check className="h-5 w-5" />
                </motion.span>
              )}
              {(phase === 'mismatch' || phase === 'error') && (
                <motion.span
                  initial={prefersReducedMotion ? false : { scale: 0.6, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  className="absolute -bottom-3 -right-3 flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#111530] bg-[#EF4444] text-white shadow-lg"
                >
                  <AlertTriangle className="h-5 w-5" />
                </motion.span>
              )}
            </div>

            {phase === 'idle' && (
              <div className="space-y-3">
                <p className="text-[13px] text-[#cfd5f3]">{t('agreements.scannerPrompt')}</p>
                <Button
                  variant="lime"
                  size="md"
                  onClick={() => void startVerificationScan()}
                  leftIcon={<ShieldCheck className="h-4 w-4" />}
                >
                  {t('agreements.scannerButton')}
                </Button>
              </div>
            )}

            {phase === 'scanning' && (
              <div className="space-y-2 w-full max-w-md" role="status" aria-live="polite">
                <div className="flex items-center justify-center gap-2 text-[14px] font-semibold text-[#c8c4f5]">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{t('agreements.scannerScanning')}</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-left text-[11.5px]">
                  {SCAN_STAGES.map((stageKey, idx) => (
                    <div
                      key={stageKey}
                      className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 ${
                        idx <= stageIdx
                          ? 'border-[#7769d8]/60 bg-[#7769d8]/20 text-white'
                          : 'border-white/10 bg-white/5 text-[#8f98c2]'
                      }`}
                    >
                      {idx < stageIdx ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#18A957]" />
                      ) : idx === stageIdx ? (
                        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#c8c4f5]" />
                      ) : (
                        <span className="h-2 w-2 rounded-full bg-white/25 shrink-0 mx-0.5" />
                      )}
                      <span className="truncate">{t(stageKey)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {phase === 'error' && scanError && (
              <div className="w-full rounded-xl border border-[#EF4444]/40 bg-[#EF4444]/15 p-4 text-left space-y-3">
                <div className="flex items-start gap-2.5 text-[13px] text-[#FECACA]">
                  <AlertTriangle className="h-4.5 w-4.5 shrink-0 mt-0.5 text-[#F87171]" />
                  <span>{scanError}</span>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void startVerificationScan()}
                  leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                >
                  {t('agreements.verifyAgain')}
                </Button>
              </div>
            )}
          </div>

          {/* Verified Outcome */}
          {phase === 'verified' && verifyResult && (
            <div className="rounded-xl border border-[#18A957]/40 bg-[#18A957]/10 p-4 space-y-4">
              <div className="flex items-start gap-3">
                <CheckCircle2 className={`h-6 w-6 shrink-0 mt-0.5 ${isMutuallyApproved ? 'text-[#34D399]' : 'text-[#FBBF24]'}`} />
                <div>
                  <h3 className="text-[16px] font-semibold text-white">
                    {isMutuallyApproved ? t('agreements.verifiedHeading') : t('agreements.verifiedDraftHeading')}
                  </h3>
                  <p className="text-[13px] text-[#d1fae5]/90 mt-0.5">
                    {isMutuallyApproved ? t('agreements.verifiedMessage') : t('agreements.verifiedDraftMessage')}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[12px]">
                <div className="rounded-lg bg-[#0e1129]/80 border border-white/10 px-3 py-2">
                  <span className="block text-[10.5px] uppercase tracking-wide text-[#9fa8d6]">
                    {t('agreements.agreementIdLabel')}
                  </span>
                  <span className="font-mono text-white break-all">{version.id}</span>
                </div>
                <div className="rounded-lg bg-[#0e1129]/80 border border-white/10 px-3 py-2">
                  <span className="block text-[10.5px] uppercase tracking-wide text-[#9fa8d6]">
                    {t('agreements.projectName')}
                  </span>
                  <span className="font-medium text-white">
                    {(verifyResult.projectName || projectName)} · v{verifyResult.versionNumber}
                  </span>
                </div>
                <div className="rounded-lg bg-[#0e1129]/80 border border-white/10 px-3 py-2">
                  <span className="block text-[10.5px] uppercase tracking-wide text-[#9fa8d6]">
                    {t('agreements.approvalDateLabel')}
                  </span>
                  <span className="text-white">
                    {latestApprovalDate ? formatDate(latestApprovalDate) : t('agreements.notMutuallyApproved')}
                  </span>
                </div>
                <div className="rounded-lg bg-[#0e1129]/80 border border-white/10 px-3 py-2">
                  <span className="block text-[10.5px] uppercase tracking-wide text-[#9fa8d6]">
                    {t('agreements.lastVerifiedLabel')}
                  </span>
                  <span className="text-white">{formatDate(verifyResult.lastVerifiedAt || verifyResult.checkedAt)}</span>
                </div>
              </div>

              <div className="rounded-lg bg-[#0e1129]/90 border border-white/15 px-3.5 py-2.5">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-[10.5px] font-semibold uppercase tracking-wide text-[#9fa8d6]">
                    {t('agreements.originalFingerprint')}
                  </span>
                  <span className="text-[11px] font-semibold text-[#34D399]">{t('agreements.statusVerified')}</span>
                </div>
                <code className="block font-mono text-[12px] text-[#eef1ff] break-all select-all">
                  {verifyResult.storedHash}
                </code>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void handleCopyHash(verifyResult.storedHash)}
                  leftIcon={copiedHash ? <Check className="h-3.5 w-3.5 text-[#117A40]" /> : <Copy className="h-3.5 w-3.5" />}
                >
                  {copiedHash ? t('agreements.copiedFingerprint') : t('agreements.copyFingerprint')}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setDetailsOpen((v) => !v)}
                  leftIcon={detailsOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                >
                  {detailsOpen ? t('agreements.hideDetails') : t('agreements.viewDetails')}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={handleDownloadReceipt}
                  leftIcon={<Download className="h-3.5 w-3.5" />}
                >
                  {t('agreements.downloadReceipt')}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-white hover:bg-white/10"
                  onClick={() => void startVerificationScan()}
                  leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                >
                  {t('agreements.verifyAgain')}
                </Button>
              </div>

              {detailsOpen && (
                <div className="rounded-lg border border-white/10 bg-[#0e1129]/85 p-3.5 space-y-2 text-[12px] text-[#d5daf0]">
                  <p className="font-semibold text-white">{t('agreements.snapshotSummaryLabel')}</p>
                  <p>
                    {t('agreements.requirementsCountLabel', { count: snapshotDefaults.requirementCount })}
                    {' · '}
                    {t('agreements.deliverablesCountLabel', { count: snapshotDefaults.deliverableCount })}
                  </p>
                  {verifyResult.changeSummary && <p>{verifyResult.changeSummary}</p>}
                  <p className="text-[11px] text-[#9fa8d6]">{t('agreements.receiptDisclaimer')}</p>
                </div>
              )}
            </div>
          )}

          {/* Mismatch Outcome */}
          {phase === 'mismatch' && verifyResult && (
            <div className="rounded-xl border border-[#EF4444]/50 bg-[#EF4444]/15 p-4 space-y-3.5">
              <div className="flex items-start gap-3">
                <ShieldAlert className="h-6 w-6 shrink-0 mt-0.5 text-[#FCA5A5]" />
                <div>
                  <h3 className="text-[16px] font-semibold text-white">{t('agreements.mismatchHeading')}</h3>
                  <p className="text-[13px] text-[#FEE2E2] mt-0.5">{t('agreements.mismatchMessage')}</p>
                  <p className="text-[12px] text-[#FECACA] mt-1">{verifyResult.note}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 text-[11.5px] font-mono">
                <div className="rounded-lg bg-[#0e1129]/90 border border-white/10 px-3 py-2">
                  <span className="block font-sans text-[10.5px] uppercase text-[#9fa8d6] mb-0.5">
                    {t('agreements.originalFingerprint')}
                  </span>
                  <span className="break-all text-white">{verifyResult.storedHash}</span>
                </div>
                <div className="rounded-lg bg-[#0e1129]/90 border border-[#EF4444]/40 px-3 py-2">
                  <span className="block font-sans text-[10.5px] uppercase text-[#FCA5A5] mb-0.5">
                    {t('agreements.recalculatedFingerprint')}
                  </span>
                  <span className="break-all text-[#FECACA]">{verifyResult.computedHash}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {onJumpToHistory && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      onClose();
                      onJumpToHistory();
                    }}
                    leftIcon={<History className="h-3.5 w-3.5" />}
                  >
                    {t('agreements.viewVersionHistory')}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-white hover:bg-white/10"
                  onClick={() => void startVerificationScan()}
                  leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                >
                  {t('agreements.verifyAgain')}
                </Button>
              </div>
            </div>
          )}

          {/* Optional Interactive Test Integrity Demo */}
          <div className="border-t border-white/10 pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[13px] text-[#c8c4f5]">
                <FlaskConical className="h-4 w-4 text-[#a5b4fc]" />
                <span className="font-semibold text-white">{t('agreements.testIntegrityTitle')}</span>
              </div>
              <Button
                size="sm"
                variant={testOpen ? 'primary' : 'secondary'}
                onClick={() => setTestOpen((v) => !v)}
              >
                {t('agreements.testIntegrityBtn')}
              </Button>
            </div>

            {testOpen && (
              <form
                onSubmit={(e) => void handleRunTestIntegrity(e)}
                className="rounded-xl border border-[#7769d8]/40 bg-[#0e1129]/85 p-4 space-y-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[12.5px] text-[#cfd5f3]">{t('agreements.testIntegritySubtitle')}</p>
                  <Badge tone="warning">{t('agreements.testDemoBadge')}</Badge>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12px]">
                  <label className="space-y-1">
                    <span className="block font-medium text-[#b9c1e6]">{t('agreements.testFieldBudget')}</span>
                    <input
                      type="text"
                      value={demoBudget}
                      onChange={(e) => setDemoBudget(e.target.value)}
                      className="w-full h-9 rounded-lg border border-white/15 bg-[#171b3c] px-2.5 text-[13px] text-white focus:border-[#7769d8] focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block font-medium text-[#b9c1e6]">{t('agreements.testFieldTimeline')}</span>
                    <input
                      type="text"
                      value={demoTimeline}
                      onChange={(e) => setDemoTimeline(e.target.value)}
                      className="w-full h-9 rounded-lg border border-white/15 bg-[#171b3c] px-2.5 text-[13px] text-white focus:border-[#7769d8] focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block font-medium text-[#b9c1e6]">{t('agreements.testFieldDeliverable')}</span>
                    <input
                      type="text"
                      value={demoDeliverable}
                      onChange={(e) => setDemoDeliverable(e.target.value)}
                      className="w-full h-9 rounded-lg border border-white/15 bg-[#171b3c] px-2.5 text-[13px] text-white focus:border-[#7769d8] focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block font-medium text-[#b9c1e6]">{t('agreements.testFieldRequirement')}</span>
                    <input
                      type="text"
                      value={demoReqTitle}
                      onChange={(e) => setDemoReqTitle(e.target.value)}
                      className="w-full h-9 rounded-lg border border-white/15 bg-[#171b3c] px-2.5 text-[13px] text-white focus:border-[#7769d8] focus:outline-none"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="submit"
                    size="sm"
                    variant="lime"
                    disabled={testingDemo}
                    leftIcon={testingDemo ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FlaskConical className="h-3.5 w-3.5" />}
                  >
                    {t('agreements.runIntegrityTest')}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={handleResetDemo}
                    leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                  >
                    {t('agreements.resetIntegrityTest')}
                  </Button>
                </div>

                {demoError && <p className="text-[12px] text-[#FCA5A5]">{demoError}</p>}

                {demoResult && (
                  <div
                    className={`rounded-lg border p-3 space-y-2 text-[12px] ${
                      demoResult.integrityValid
                        ? 'border-[#18A957]/40 bg-[#18A957]/10 text-[#d1fae5]'
                        : 'border-[#F59E0B]/50 bg-[#F59E0B]/15 text-[#FEF3C7]'
                    }`}
                  >
                    <p className="font-semibold">
                      {demoResult.integrityValid ? t('agreements.testMatchResult') : t('agreements.testMismatchResult')}
                    </p>
                    <p>{demoResult.explanation}</p>
                    <div className="grid grid-cols-1 gap-1.5 font-mono text-[11px]">
                      <div className="rounded bg-[#171b3c] px-2.5 py-1.5">
                        <span className="block font-sans text-[10px] uppercase text-[#9fa8d6]">
                          {t('agreements.originalFingerprint')}
                        </span>
                        <span className="break-all text-white">{demoResult.originalHash}</span>
                      </div>
                      <div className="rounded bg-[#171b3c] px-2.5 py-1.5">
                        <span className="block font-sans text-[10px] uppercase text-[#9fa8d6]">
                          {t('agreements.testModifiedHashLabel')}
                        </span>
                        <span className="break-all text-[#FDE68A]">{demoResult.modifiedHash}</span>
                      </div>
                    </div>
                  </div>
                )}
              </form>
            )}
          </div>

          {/* Non-biometric notice */}
          <p className="text-[11.5px] text-[#9fa8d6] flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#a5b4fc]" />
            <span>{t('agreements.scannerBiometricNotice')}</span>
          </p>
        </div>
      </div>
    </div>
  );
}
