import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookmarkCheck,
  Check,
  Edit3,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { HelpTip } from '../components/ui/HelpTip';
import { useBriefStore } from '../hooks/briefContext';
import {
  createClientMemoryApi,
  decideBriefMemoryApplicationApi,
  deleteMemoryApi,
  extractBriefMemoriesApi,
  getBriefMemoryContextApi,
  listClientsApi,
  updateMemoryApi,
} from '../services/api';
import type {
  BriefMemoryApplication,
  ClientMemoryItem,
  ClientProfileSummary,
  MemoryCategory,
  MemoryStatus,
} from '../types/brief';
import { useI18n, type TranslationKey } from '../i18n';

const STATUS_BADGE: Record<
  MemoryStatus,
  { labelKey: TranslationKey; tone: 'success' | 'warning' | 'neutral' | 'error' }
> = {
  confirmed: { labelKey: 'common.statusConfirmed', tone: 'success' },
  suggested: { labelKey: 'memory.statusSuggested', tone: 'warning' },
  outdated: { labelKey: 'memory.statusOutdated', tone: 'neutral' },
  rejected: { labelKey: 'common.statusRejected', tone: 'error' },
};

const CATEGORY_OPTIONS: Array<{ value: MemoryCategory; labelKey: TranslationKey }> = [
  { value: 'technology', labelKey: 'memory.categoryTechnology' },
  { value: 'design', labelKey: 'memory.categoryDesign' },
  { value: 'payments', labelKey: 'memory.categoryPayments' },
  { value: 'security', labelKey: 'memory.categorySecurity' },
  { value: 'workflow', labelKey: 'memory.categoryWorkflow' },
  { value: 'timeline', labelKey: 'memory.categoryTimeline' },
  { value: 'communication', labelKey: 'memory.categoryCommunication' },
  { value: 'other', labelKey: 'memory.categoryOther' },
];

const CATEGORY_LABEL_KEYS: Partial<Record<string, TranslationKey>> = Object.fromEntries(
  CATEGORY_OPTIONS.map((opt) => [opt.value, opt.labelKey])
);

/** Render a translated template, replacing `{name}` placeholders with React nodes. */
function renderRich(template: string, nodes: Record<string, React.ReactNode>): React.ReactNode[] {
  return template.split(/(\{\w+\})/g).map((part, i) => {
    const match = /^\{(\w+)\}$/.exec(part);
    const node = match && match[1] in nodes ? nodes[match[1]] : part;
    return <React.Fragment key={i}>{node}</React.Fragment>;
  });
}

export function ClientMemoryPage() {
  const { activeBrief, refreshBriefs, showToast } = useBriefStore();
  const { t, formatDate } = useI18n();
  const categoryLabel = (category: string) => {
    const key = CATEGORY_LABEL_KEYS[category];
    return key ? t(key) : category;
  };

  const [clients, setClients] = useState<ClientProfileSummary[]>([]);
  const [selectedClientId, setSelectedClientId] = useState<string>('');
  const [returningSuggestions, setReturningSuggestions] = useState<BriefMemoryApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [extracting, setExtracting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<'all' | MemoryStatus>('all');
  const [showAddForm, setShowAddForm] = useState(false);
  const [newKey, setNewKey] = useState('frontend_framework');
  const [newCategory, setNewCategory] = useState<MemoryCategory>('technology');
  const [newTitle, setNewTitle] = useState('');
  const [newValue, setNewValue] = useState('');
  const [newSummary, setNewSummary] = useState('');
  const [newEvidence, setNewEvidence] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editValue, setEditValue] = useState('');
  const [editSummary, setEditSummary] = useState('');
  const [editEvidence, setEditEvidence] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [allClients, briefCtx] = await Promise.all([
        listClientsApi(),
        activeBrief ? getBriefMemoryContextApi(activeBrief.id) : Promise.resolve(null),
      ]);
      setClients(allClients);
      if (briefCtx) {
        setReturningSuggestions(briefCtx.returningSuggestions);
        setSelectedClientId((prev) => prev || briefCtx.client.id);
      } else {
        setReturningSuggestions([]);
        setSelectedClientId((prev) => prev || allClients[0]?.id || '');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('memory.loadError'));
    } finally {
      setLoading(false);
    }
  }, [activeBrief, t]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const selectedClient = useMemo(
    () => clients.find((c) => c.id === selectedClientId) ?? clients[0] ?? null,
    [clients, selectedClientId]
  );

  const filteredMemories = useMemo(() => {
    const list = selectedClient?.memories ?? [];
    if (statusFilter === 'all') return list;
    return list.filter((m) => m.status === statusFilter);
  }, [selectedClient, statusFilter]);

  const handleExtractCandidates = async () => {
    if (!activeBrief) return;
    setExtracting(true);
    try {
      const res = await extractBriefMemoriesApi(activeBrief.id);
      await loadData();
      setSelectedClientId(res.client.id);
      showToast(
        res.extractedCount > 0
          ? t('memory.extractFound', { count: res.extractedCount })
          : t('memory.extractNone'),
        'info'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('memory.extractError'), 'error');
    } finally {
      setExtracting(false);
    }
  };

  const handleMemoryStatus = async (mem: ClientMemoryItem, status: MemoryStatus) => {
    setBusyId(mem.id);
    try {
      await updateMemoryApi(mem.id, { status });
      await loadData();
      showToast(t('memory.statusUpdated', { title: mem.title, status: t(STATUS_BADGE[status].labelKey) }), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('memory.updateError'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveEdit = async (memoryId: string) => {
    setBusyId(memoryId);
    try {
      await updateMemoryApi(memoryId, {
        title: editTitle.trim(),
        preferenceValue: editValue.trim(),
        summary: editSummary.trim(),
        sourceEvidence: editEvidence.trim(),
      });
      setEditingId(null);
      await loadData();
      showToast(t('memory.editSaved'), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('memory.editError'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (memoryId: string) => {
    setBusyId(memoryId);
    try {
      await deleteMemoryApi(memoryId);
      await loadData();
      showToast(t('memory.deleted'), 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('memory.deleteError'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleApplicationDecision = async (
    app: BriefMemoryApplication,
    decision: 'applied' | 'declined',
    overrideValue?: string | null
  ) => {
    if (!activeBrief) return;
    setBusyId(app.id);
    try {
      await decideBriefMemoryApplicationApi(activeBrief.id, {
        applicationId: app.id,
        decision,
        projectOverrideValue: overrideValue ?? undefined,
      });
      await Promise.all([loadData(), refreshBriefs()]);
      showToast(
        decision === 'applied'
          ? overrideValue
            ? t('memory.appliedOverride', { value: overrideValue })
            : t('memory.applied', { title: app.memory.title, project: activeBrief.name })
          : t('memory.declined', { title: app.memory.title }),
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('memory.decisionError'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleAddMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClient) return;
    setBusyId('add');
    try {
      await createClientMemoryApi(selectedClient.id, {
        clientId: selectedClient.id,
        sourceBriefId: activeBrief?.id ?? null,
        memoryKey: newKey.trim(),
        category: newCategory,
        title: newTitle.trim(),
        preferenceValue: newValue.trim(),
        summary: newSummary.trim(),
        sourceEvidence: newEvidence.trim(),
        status: 'confirmed',
      });
      setShowAddForm(false);
      setNewTitle('');
      setNewValue('');
      setNewSummary('');
      setNewEvidence('');
      await loadData();
      showToast(t('memory.addSaved'), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('memory.addError'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-[26px] font-semibold text-[#171b3c]">{t('memory.title')}</h1>
            <HelpTip term={t('memory.title')} explanation={t('memory.helpExplanation')} />
          </div>
          <p className="text-[14px] text-[#66708f] mt-1 max-w-2xl">
            {t('memory.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeBrief && (
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<RefreshCw className={`h-4 w-4 text-[#171b3c] ${extracting ? 'animate-spin' : ''}`} />}
              disabled={extracting}
              onClick={() => void handleExtractCandidates()}
            >
              {extracting ? t('memory.scanningNotes') : t('memory.findCandidates')}
            </Button>
          )}
          {selectedClient && (
            <Button
              variant="lime"
              size="sm"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={() => setShowAddForm((v) => !v)}
            >
              {t('memory.addPreference')}
            </Button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg bg-[#FBEEED] border border-[#F2C6C4] px-4 py-3 text-[13px] text-[#A83834] flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Returning Client Suggestions for Active Brief */}
      {activeBrief && returningSuggestions.length > 0 && (
        <Card padding="lg" className="!border-[#7769d8]/45 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-[#171b3c]" />
              <h2 className="text-[16px] font-semibold text-[#171b3c]">
                {t('memory.returningTitle', { project: activeBrief.name })}
              </h2>
            </div>
            <Badge tone="warning" dot>
              {t('memory.requiresConfirmation')}
            </Badge>
          </div>
          <p className="text-[13px] text-[#66708f]">
            {renderRich(t('memory.returningDescription'), {
              client: <strong>{activeBrief.clientName}</strong>,
            })}
          </p>

          <div className="space-y-3">
            {returningSuggestions.map((app) => {
              const isBusy = busyId === app.id;
              return (
                <div
                  key={app.id}
                  className="rounded-lg bg-white border border-[#d5daf0] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[14.5px] text-[#171b3c]">
                        {app.memory.title}
                      </span>
                      <Badge
                        tone={
                          app.decision === 'applied'
                            ? 'success'
                            : app.decision === 'declined'
                            ? 'neutral'
                            : 'warning'
                        }
                      >
                        {app.decision === 'applied'
                          ? t('memory.decisionApplied')
                          : app.decision === 'declined'
                          ? t('memory.decisionDeclined')
                          : t('memory.decisionPending')}
                      </Badge>
                      {app.memory.sourceBriefName && (
                        <span className="text-[11.5px] text-[#66708f]">
                          {t('memory.fromSource', { name: app.memory.sourceBriefName })}
                        </span>
                      )}
                    </div>

                    <p className="text-[12.5px] text-[#303653]">
                      {t('memory.quoteLabel')} &ldquo;{app.memory.sourceEvidence}&rdquo;
                    </p>

                    {app.conflictNote && (
                      <div className="rounded-lg bg-[#FDF5E8] border border-[#F4D9AC] px-3 py-2 text-[12px] text-[#9E6814] flex items-start gap-2">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                        <span>{app.conflictNote}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {app.conflictNote && app.projectOverrideValue ? (
                      <Button
                        size="sm"
                        variant="lime"
                        disabled={isBusy}
                        onClick={() =>
                          void handleApplicationDecision(app, 'applied', app.projectOverrideValue)
                        }
                      >
                        {t('memory.useOverride', {
                          override: app.projectOverrideValue,
                          saved: app.memory.preferenceValue,
                        })}
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant={app.decision === 'applied' ? 'primary' : 'lime'}
                        disabled={isBusy}
                        leftIcon={<Check className="h-3.5 w-3.5" />}
                        onClick={() => void handleApplicationDecision(app, 'applied')}
                      >
                        {t('memory.applyPreference')}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={isBusy}
                      onClick={() => void handleApplicationDecision(app, 'declined')}
                    >
                      {t('memory.declineForProject')}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Client Selector + Memory Ledger */}
      {loading ? (
        <Card padding="lg" className="flex items-center justify-center gap-2 py-12 text-[#66708f]">
          <Loader2 className="h-5 w-5 animate-spin text-[#171b3c]" />
          <span>{t('memory.loadingRecords')}</span>
        </Card>
      ) : clients.length === 0 ? (
        <EmptyState
          icon={<BookmarkCheck className="h-5 w-5" />}
          title={t('memory.emptyClientsTitle')}
          description={t('memory.emptyClientsDescription')}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Client Profiles */}
          <Card padding="md" className="lg:col-span-4 space-y-2.5">
            <div className="text-[12px] font-semibold uppercase tracking-wider text-[#66708f] px-1">
              {t('memory.clientsHeading', { count: clients.length })}
            </div>
            <div className="space-y-1.5">
              {clients.map((c) => {
                const isSelected = selectedClient?.id === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedClientId(c.id)}
                    className={`w-full text-left rounded-lg p-3 border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#20254b] text-white border-transparent'
                        : 'bg-white border-[#e6e9f7] hover:bg-white text-[#171b3c]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[13.5px] truncate">{c.canonicalName}</span>
                      <span className={`text-[11px] tabular-nums ${isSelected ? 'text-[#eef1ff]' : 'text-[#66708f]'}`}>
                        {t(c.projectCount === 1 ? 'memory.projectCountOne' : 'memory.projectCountOther', {
                          count: c.projectCount,
                        })}
                      </span>
                    </div>
                    {c.email && (
                      <div className={`text-[11.5px] truncate mt-0.5 ${isSelected ? 'text-[#b4bce0]' : 'text-[#66708f]'}`}>
                        {c.email}
                      </div>
                    )}
                    <div className={`flex items-center gap-2 mt-1.5 text-[11px] ${isSelected ? 'text-[#c8c4f5]' : 'text-[#66708f]'}`}>
                      <span>{t('memory.confirmedCount', { count: c.confirmedMemoryCount })}</span>
                      <span>·</span>
                      <span>{t('memory.pendingReviewCount', { count: c.suggestedMemoryCount })}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>

          {/* Right: Memories for Selected Client */}
          <div className="lg:col-span-8 space-y-4">
            {showAddForm && selectedClient && (
              <Card padding="lg" className="!border-[#7769d8]/45">
                <h2 className="text-[16px] font-semibold text-[#171b3c] mb-3">
                  {t('memory.addFormTitle', { client: selectedClient.canonicalName })}
                </h2>
                <form onSubmit={handleAddMemory} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder={t('memory.placeholderTitle')}
                      className="h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px]"
                      required
                    />
                    <input
                      type="text"
                      value={newValue}
                      onChange={(e) => setNewValue(e.target.value)}
                      placeholder={t('memory.placeholderValue')}
                      className="h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px]"
                      required
                    />
                    <select
                      value={newCategory}
                      onChange={(e) => setNewCategory(e.target.value as MemoryCategory)}
                      className="h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px]"
                    >
                      {CATEGORY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {t(opt.labelKey)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={newKey}
                      onChange={(e) => setNewKey(e.target.value)}
                      placeholder={t('memory.placeholderKey')}
                      className="h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px]"
                      required
                    />
                    <input
                      type="text"
                      value={newSummary}
                      onChange={(e) => setNewSummary(e.target.value)}
                      placeholder={t('memory.placeholderSummary')}
                      className="h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px]"
                      required
                    />
                  </div>
                  <input
                    type="text"
                    value={newEvidence}
                    onChange={(e) => setNewEvidence(e.target.value)}
                    placeholder={t('memory.placeholderEvidence')}
                    className="w-full h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px]"
                    required
                  />
                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="ghost" size="sm" onClick={() => setShowAddForm(false)}>
                      {t('common.cancel')}
                    </Button>
                    <Button type="submit" variant="primary" size="sm" disabled={busyId === 'add'}>
                      {t('memory.saveConfirmed')}
                    </Button>
                  </div>
                </form>
              </Card>
            )}

            {/* Status Filter Pills */}
            <div className="flex flex-wrap gap-1.5">
              {(['all', 'suggested', 'confirmed', 'outdated', 'rejected'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`br-glass-btn px-3 py-1.5 rounded-lg text-[12.5px] font-medium cursor-pointer ${
                    statusFilter === tab
                      ? 'bg-[#20254b] text-white'
                      : 'bg-white border border-[#e6e9f7] text-[#303653] hover:bg-white'
                  }`}
                >
                  {tab === 'all' ? t('memory.filterAll') : t(STATUS_BADGE[tab].labelKey)}
                </button>
              ))}
            </div>

            {filteredMemories.length === 0 ? (
              <EmptyState
                icon={<Sparkles className="h-5 w-5" />}
                title={t('memory.emptyFilterTitle')}
                description={t('memory.emptyFilterDescription')}
              />
            ) : (
              <div className="space-y-3">
                {filteredMemories.map((mem) => {
                  const cfg = STATUS_BADGE[mem.status];
                  const isEditing = editingId === mem.id;
                  const isBusy = busyId === mem.id;
                  return (
                    <Card key={mem.id} padding="md" className="space-y-3">
                      {isEditing ? (
                        <div className="space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <input
                              type="text"
                              value={editTitle}
                              onChange={(e) => setEditTitle(e.target.value)}
                              className="h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px]"
                            />
                            <input
                              type="text"
                              value={editValue}
                              onChange={(e) => setEditValue(e.target.value)}
                              className="h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px]"
                            />
                          </div>
                          <input
                            type="text"
                            value={editSummary}
                            onChange={(e) => setEditSummary(e.target.value)}
                            className="w-full h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px]"
                          />
                          <input
                            type="text"
                            value={editEvidence}
                            onChange={(e) => setEditEvidence(e.target.value)}
                            className="w-full h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px]"
                          />
                          <div className="flex justify-end gap-2">
                            <Button variant="ghost" size="sm" onClick={() => setEditingId(null)}>
                              {t('common.cancel')}
                            </Button>
                            <Button
                              variant="primary"
                              size="sm"
                              disabled={isBusy}
                              onClick={() => void handleSaveEdit(mem.id)}
                            >
                              {t('common.saveChanges')}
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <Badge tone={cfg.tone} dot>
                                  {t(cfg.labelKey)}
                                </Badge>
                                <Badge tone="neutral">{categoryLabel(mem.category)}</Badge>
                                <span className="text-[11.5px] text-[#66708f]">
                                  {mem.sourceBriefName
                                    ? t('memory.fromSource', { name: mem.sourceBriefName })
                                    : t('memory.savedOn', {
                                        date: formatDate(mem.updatedAt, { month: 'short', day: 'numeric', year: 'numeric' }),
                                      })}
                                </span>
                              </div>
                              <h3 className="text-[15px] font-semibold text-[#171b3c]">{mem.title}</h3>
                              <p className="text-[13px] text-[#303653]">{mem.summary}</p>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              {mem.status !== 'confirmed' && (
                                <Button
                                  size="sm"
                                  variant="lime"
                                  disabled={isBusy}
                                  leftIcon={<ShieldCheck className="h-3.5 w-3.5" />}
                                  onClick={() => void handleMemoryStatus(mem, 'confirmed')}
                                >
                                  {t('common.approve')}
                                </Button>
                              )}
                              {mem.status === 'confirmed' && (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  disabled={isBusy}
                                  onClick={() => void handleMemoryStatus(mem, 'outdated')}
                                >
                                  {t('memory.markOutdated')}
                                </Button>
                              )}
                              {mem.status === 'suggested' && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  disabled={isBusy}
                                  leftIcon={<X className="h-3.5 w-3.5" />}
                                  onClick={() => void handleMemoryStatus(mem, 'rejected')}
                                >
                                  {t('common.reject')}
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="ghost"
                                leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                                onClick={() => {
                                  setEditingId(mem.id);
                                  setEditTitle(mem.title);
                                  setEditValue(mem.preferenceValue);
                                  setEditSummary(mem.summary);
                                  setEditEvidence(mem.sourceEvidence);
                                }}
                              >
                                {t('common.edit')}
                              </Button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDelete(mem.id)}
                                className="p-2 rounded-lg text-[#66708f] hover:text-[#D9534F] hover:bg-[#FBEEED] cursor-pointer"
                                aria-label={t('memory.deleteMemory')}
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>

                          <div className="rounded-lg bg-[#eef1ff]/75 border-l-4 border-[#7769d8] px-3 py-2 text-[12.5px] text-[#303653]">
                            <span className="font-semibold text-[#171b3c]">{t('memory.originalMessage')} </span>
                            &ldquo;{mem.sourceEvidence}&rdquo;
                          </div>
                        </>
                      )}
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
