import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CircleSlash,
  Clock,
  FileSearch,
  GitBranch,
  HelpCircle,
  Inbox,
  Loader2,
  Plus,
  Radar,
  RotateCcw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { HelpTip } from '../components/ui/HelpTip';
import { MetricCard } from '../components/ui/MetricCard';
import { ScopeIntakeForm } from '../components/scope/ScopeIntakeForm';
import { ScopeRequestDetail } from '../components/scope/ScopeRequestDetail';
import { ScopeRequestTable } from '../components/scope/ScopeRequestTable';
import { ScopeVersionsPanel } from '../components/scope/ScopeVersionsPanel';
import { ScopeBaselineLockPanel } from '../components/scope/ScopeBaselineLockPanel';
import { formatMoney, sectionTitleClass } from '../components/scope/scopeUi';
import { useBriefStore } from '../hooks/briefContext';
import { useI18n } from '../i18n';
import type { TranslationKey } from '../i18n';
import { fetchScopeDashboardApi, listScopeRequestsApi, scanScopeIntegrationsV3Api } from '../services/scopeApi';
import type { ScopeDashboard, ScopeRequest } from '../types/scope';

/**
 * Scope governance dashboard: approved baseline, counts, intake, filterable request table and the
 * evidence / proposal / workflow detail of the selected request. Every number comes from the backend.
 */
export function ScopeCreepRadarPage() {
  const { activeBrief, refreshBriefs, showToast } = useBriefStore();
  const { t, tx, formatNumber } = useI18n();
  const [items, setItems] = useState<ScopeRequest[]>([]);
  const [dash, setDash] = useState<ScopeDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [showVersions, setShowVersions] = useState(false);
  const [versionsKey, setVersionsKey] = useState(0);
  const [scanning, setScanning] = useState(false);
  const detailRef = useRef<HTMLDivElement>(null);
  const briefId = activeBrief?.id;

  const errMsg = useCallback(
    (err: unknown, fallback: TranslationKey) => (err instanceof Error && err.message ? err.message : t(fallback)),
    [t]
  );

  const loadAll = useCallback(async () => {
    if (!briefId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const [list, summary] = await Promise.all([listScopeRequestsApi(briefId), fetchScopeDashboardApi(briefId)]);
      setItems(list);
      setDash(summary);
      setShowForm((v) => v || list.length === 0);
    } catch (err) {
      setLoadError(errMsg(err, 'scopeCreep.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [briefId, errMsg]);

  const refreshDash = useCallback(async () => {
    if (!briefId) return;
    try {
      setDash(await fetchScopeDashboardApi(briefId));
    } catch {
      /* the list stays usable; counts refresh on the next load */
    }
  }, [briefId]);

  useEffect(() => {
    // Request ids are globally unique, so a selection from another project simply resolves to nothing.
    void loadAll();
  }, [loadAll]);

  const select = (id: string) => {
    setSelectedId(id);
    window.requestAnimationFrame(() => detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  const onUpdated = (updated: ScopeRequest) => {
    const wasApproved = items.find((i) => i.id === updated.id)?.status !== 'approved' && updated.status === 'approved';
    setItems((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    void refreshDash();
    if (wasApproved) {
      setVersionsKey((k) => k + 1);
      void refreshBriefs();
    }
  };

  const handleScan = async () => {
    if (!briefId) return;
    setScanning(true);
    try {
      const res = await scanScopeIntegrationsV3Api(briefId);
      if (res.scanned === 0) {
        showToast(!res.githubConnected && !res.jiraConnected ? t('scopeCreep.scanNotConnected') : t('scopeCreep.scanNothing'), 'info');
      } else {
        showToast(t('scopeCreep.scanResult', { scanned: res.scanned, created: res.created.length, skipped: res.skippedDuplicates }), 'success');
      }
      await loadAll();
    } catch (err) {
      showToast(errMsg(err, 'scopeCreep.actionFailed'), 'error');
    } finally {
      setScanning(false);
    }
  };

  const selected = useMemo(() => items.find((i) => i.id === selectedId) ?? null, [items, selectedId]);

  if (!activeBrief) {
    return <EmptyState icon={<Radar className="h-6 w-6" />} title={t('scopeCreep.noProjectTitle')} description={t('scopeCreep.noProjectDesc')} />;
  }

  const ref = dash?.reference;
  const noBaseline = ref?.basis !== 'approved_agreement';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-[24px] font-semibold text-[#171b3c]">{t('scopeCreep.title')}</h1>
            <HelpTip term={t('scopeCreep.helpTerm')} explanation={t('scopeCreep.helpText')} />
          </div>
          <p className="mt-1 text-[14px] text-[#66708f]">{t('scopeCreep.subtitle', { name: activeBrief.name })}</p>
        </div>
        <Button variant="primary" size="md" leftIcon={<Plus className="h-4 w-4" />} onClick={() => setShowForm((v) => !v)} aria-expanded={showForm}>
          {showForm ? t('scopeCreep.hideForm') : t('scopeCreep.newRequest')}
        </Button>
      </div>

      {loadError && (
        <Card padding="md" className="flex flex-wrap items-center justify-between gap-3 border-[#F2C6C4] bg-[#FBEEED]">
          <p role="alert" className="text-[13px] text-[#A83834]">{loadError}</p>
          <Button size="sm" variant="secondary" onClick={() => void loadAll()} leftIcon={<RotateCcw className="h-3.5 w-3.5" />}>
            {t('common.retry')}
          </Button>
        </Card>
      )}

      {loading && !dash ? (
        <Card padding="lg" className="flex items-center justify-center gap-2 py-12 text-[#66708f]">
          <Loader2 className="h-5 w-5 animate-spin text-[#171b3c]" aria-hidden="true" />
          <span role="status" className="text-[13px]">{t('scopeCreep.loading')}</span>
        </Card>
      ) : (
        dash &&
        ref && (
          <>
            <div className="grid gap-4 lg:grid-cols-3">
              <Card padding="lg" className="space-y-3 lg:col-span-2">
                <div className="flex items-center gap-2">
                  <FileSearch className="h-4 w-4 text-[#171b3c]" aria-hidden="true" />
                  <p className={sectionTitleClass}>{t('scopeCreep.referenceTitle')}</p>
                </div>
                <p className="text-[16px] font-semibold text-[#171b3c]">
                  {tx(`scopeCreep.basis_${ref.basis}`, ref.basis, { version: ref.versionNumber ?? '' })}
                </p>
                {noBaseline ? (
                  <>
                    <p className="flex items-start gap-2 rounded-lg border border-[#F4D9AC] bg-[#FDF5E8] px-3 py-2 text-[13px] text-[#9E6814]">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      {t('scopeCreep.basisWarnNone')}
                    </p>
                    <ScopeBaselineLockPanel briefId={activeBrief.id} onChanged={() => void loadAll()} />
                  </>
                ) : (
                  <p className="flex items-center gap-1.5 break-all text-[12px] text-[#66708f]">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#18A957]" aria-hidden="true" />
                    {t('scopeCreep.baselineHashShort', { hash: (dash.baselineVersionHash ?? '').slice(0, 16) })}
                  </p>
                )}
                <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-[#303653]">
                  <li>{t('scopeCreep.refRequirements', { count: ref.confirmedRequirementCount })}</li>
                  <li>{t('scopeCreep.refAcceptance', { count: ref.acceptanceCriteriaCount })}</li>
                  <li>{t('scopeCreep.refExclusions', { count: ref.outOfScopeCount })}</li>
                  <li>{t('scopeCreep.refApprovedChanges', { count: ref.approvedChangeCount })}</li>
                </ul>
                <p className="text-[12px] text-[#66708f]">
                  {dash.pricingAvailable
                    ? t('scopeCreep.rateNote', { rate: formatMoney(formatNumber, dash.hourlyRate, dash.currencyCode) })
                    : t('scopeCreep.rateMissing')}
                </p>
                <div>
                  <Button size="sm" variant="secondary" onClick={() => setShowVersions((v) => !v)} aria-expanded={showVersions}>
                    {showVersions ? t('scopeCreep.versionsHide') : t('scopeCreep.versionsShow')}
                  </Button>
                </div>
                {showVersions && briefId && <ScopeVersionsPanel briefId={briefId} refreshKey={versionsKey} onOpenRequest={select} />}
              </Card>

              <Card padding="lg" className="space-y-3">
                <div className="flex items-center gap-2">
                  <GitBranch className="h-4 w-4 text-[#171b3c]" aria-hidden="true" />
                  <p className={sectionTitleClass}>{t('scopeCreep.integrationsTitle')}</p>
                </div>
                {!dash.integrations.githubRepo && !dash.integrations.jiraProject ? (
                  <p className="text-[13px] text-[#66708f]">{t('scopeCreep.integrationsNone')}</p>
                ) : (
                  <ul className="space-y-1 text-[13px] text-[#303653]">
                    {dash.integrations.githubRepo && (
                      <li>{t('scopeCreep.integrationGithub', { repo: dash.integrations.githubRepo, count: dash.integrations.githubUnlinkedEvents })}</li>
                    )}
                    {dash.integrations.jiraProject && (
                      <li>{t('scopeCreep.integrationJira', { project: dash.integrations.jiraProject, count: dash.integrations.jiraUnlinkedEvents })}</li>
                    )}
                    {dash.integrations.unanalysedItems > 0 && (
                      <li className="font-medium text-[#9E6814]">{t('scopeCreep.integrationUnanalysed', { count: dash.integrations.unanalysedItems })}</li>
                    )}
                  </ul>
                )}
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void handleScan()}
                  disabled={scanning}
                  leftIcon={scanning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Radar className="h-3.5 w-3.5" />}
                >
                  {scanning ? t('scopeCreep.scanning') : t('scopeCreep.scanButton')}
                </Button>
              </Card>
            </div>

            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <MetricCard label={t('scopeCreep.statTotal')} value={formatNumber(dash.total)} subtitle={t('scopeCreep.statTotalSub', { withdrawn: dash.withdrawn })} icon={<Inbox className="h-4 w-4" />} />
              <MetricCard label={t('scopeCreep.statInScope')} value={formatNumber(dash.inScope)} subtitle={t('scopeCreep.statInScopeSub')} icon={<CheckCircle2 className="h-4 w-4" />} accent="success" />
              <MetricCard label={t('scopeCreep.statOutOfScope')} value={formatNumber(dash.outOfScope)} subtitle={t('scopeCreep.statOutOfScopeSub')} icon={<XCircle className="h-4 w-4" />} accent="error" />
              <MetricCard label={t('scopeCreep.statAmbiguous')} value={formatNumber(dash.ambiguous)} subtitle={t('scopeCreep.statAmbiguousSub')} icon={<HelpCircle className="h-4 w-4" />} accent="warning" />
              <MetricCard label={t('scopeCreep.statPendingClarification')} value={formatNumber(dash.pendingClarification)} subtitle={t('scopeCreep.statPendingClarificationSub')} icon={<HelpCircle className="h-4 w-4" />} accent="warning" />
              <MetricCard label={t('scopeCreep.statPendingApproval')} value={formatNumber(dash.pendingApproval)} subtitle={t('scopeCreep.statPendingApprovalSub')} icon={<Clock className="h-4 w-4" />} accent="lime" />
              <MetricCard label={t('scopeCreep.statApproved')} value={formatNumber(dash.approved)} subtitle={t('scopeCreep.statApprovedSub')} icon={<CheckCircle2 className="h-4 w-4" />} accent="success" />
              <MetricCard label={t('scopeCreep.statRejected')} value={formatNumber(dash.rejected)} subtitle={t('scopeCreep.statRejectedSub')} icon={<CircleSlash className="h-4 w-4" />} />
            </div>
          </>
        )
      )}

      {showForm && briefId && (
        <ScopeIntakeForm
          briefId={briefId}
          baselineRequirements={dash?.baselineRequirements ?? []}
          onError={(m) => showToast(m, 'error')}
          onCreated={(created) => {
            setItems((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
            showToast(tx(`scopeCreep.analyzed_${created.classification}`, t('scopeCreep.toastDone')), created.classification === 'IN_SCOPE' ? 'success' : 'info');
            void refreshDash();
            select(created.id);
          }}
        />
      )}

      {!loading || items.length > 0 ? (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <ScopeRequestTable items={items} selectedId={selectedId} onSelect={select} />
          <div ref={detailRef} className="scroll-mt-4">
            {selected && briefId ? (
              <ScopeRequestDetail
                key={selected.id}
                briefId={briefId}
                request={selected}
                baselineRequirements={dash?.baselineRequirements ?? []}
                onUpdated={onUpdated}
                showToast={showToast}
              />
            ) : (
              <Card padding="lg" className="py-10 text-center">
                <p className="text-[14px] font-semibold text-[#171b3c]">{items.length ? t('scopeCreep.selectTitle') : t('scopeCreep.emptyTitle')}</p>
                <p className="mt-1 text-[13px] text-[#66708f]">{items.length ? t('scopeCreep.selectDesc') : t('scopeCreep.emptyDesc')}</p>
              </Card>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
