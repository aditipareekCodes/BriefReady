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
import { formatShortDate } from '../utils/scoring';

const STATUS_BADGE: Record<MemoryStatus, { label: string; tone: 'success' | 'warning' | 'neutral' | 'error' }> = {
  confirmed: { label: 'Confirmed', tone: 'success' },
  suggested: { label: 'Suggested (Needs Review)', tone: 'warning' },
  outdated: { label: 'Outdated', tone: 'neutral' },
  rejected: { label: 'Rejected', tone: 'error' },
};

const CATEGORY_OPTIONS: Array<{ value: MemoryCategory; label: string }> = [
  { value: 'technology', label: 'Technology Stack' },
  { value: 'design', label: 'Design & Accessibility' },
  { value: 'payments', label: 'Payments & Billing' },
  { value: 'security', label: 'Security & Compliance' },
  { value: 'workflow', label: 'Workflow' },
  { value: 'timeline', label: 'Timeline' },
  { value: 'communication', label: 'Communication' },
  { value: 'other', label: 'Other' },
];

export function ClientMemoryPage() {
  const { activeBrief, refreshBriefs, showToast } = useBriefStore();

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
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load client memory records.');
    } finally {
      setLoading(false);
    }
  }, [activeBrief]);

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
          ? `Found ${res.extractedCount} new preference candidate(s) awaiting your review.`
          : 'No new reusable preference candidates found in this project.',
        'info'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not scan project for preferences.', 'error');
    } finally {
      setExtracting(false);
    }
  };

  const handleMemoryStatus = async (mem: ClientMemoryItem, status: MemoryStatus) => {
    setBusyId(mem.id);
    try {
      await updateMemoryApi(mem.id, { status });
      await loadData();
      showToast(`Preference "${mem.title}" marked ${STATUS_BADGE[status].label}.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update preference.', 'error');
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
      showToast('Client preference updated.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save edits.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (memoryId: string) => {
    setBusyId(memoryId);
    try {
      await deleteMemoryApi(memoryId);
      await loadData();
      showToast('Client memory deleted.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete memory.', 'error');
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
            ? `Applied project override (${overrideValue}) without overwriting saved general preference.`
            : `Applied "${app.memory.title}" to ${activeBrief.name}.`
          : `Declined "${app.memory.title}" for this project.`,
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save preference choice.', 'error');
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
      showToast('Confirmed preference saved to Client Memory.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save client preference.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-[26px] font-semibold text-[#171b3c]">Client Memory</h1>
            <HelpTip
              term="Client Memory"
              explanation="Stores reusable preferences (like preferred frameworks or payment providers) across projects for returning clients—kept separate from temporary project tasks."
            />
          </div>
          <p className="text-[14px] text-[#66708f] mt-1 max-w-2xl">
            Review reusable preferences from past projects, approve new candidates backed by client quotes, and decide what applies to returning projects without silently overwriting old preferences.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeBrief && (
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<RefreshCw className={`h-4 w-4 text-[#7769d8] ${extracting ? 'animate-spin' : ''}`} />}
              disabled={extracting}
              onClick={() => void handleExtractCandidates()}
            >
              {extracting ? 'Scanning Notes...' : 'Find Preference Candidates'}
            </Button>
          )}
          {selectedClient && (
            <Button
              variant="lime"
              size="sm"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={() => setShowAddForm((v) => !v)}
            >
              Add Preference
            </Button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl bg-[#FBEEED] border border-[#F2C6C4] px-4 py-3 text-[13px] text-[#A83834] flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Returning Client Suggestions for Active Brief */}
      {activeBrief && returningSuggestions.length > 0 && (
        <Card padding="lg" className="!border-[#7769d8]/45 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-[#5148a9]" />
              <h2 className="text-[16px] font-semibold text-[#171b3c]">
                Returning Client Suggestions for {activeBrief.name}
              </h2>
            </div>
            <Badge tone="warning" dot>
              Requires Explicit Confirmation
            </Badge>
          </div>
          <p className="text-[13px] text-[#66708f]">
            These preferences come from previous projects with <strong>{activeBrief.clientName}</strong>. Choose which ones to reuse in this project&apos;s Final Brief.
          </p>

          <div className="space-y-3">
            {returningSuggestions.map((app) => {
              const isBusy = busyId === app.id;
              return (
                <div
                  key={app.id}
                  className="rounded-xl bg-white/80 border border-[#d6dbf3] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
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
                          ? 'Applied to This Project'
                          : app.decision === 'declined'
                          ? 'Not Applied'
                          : 'Awaiting Confirmation'}
                      </Badge>
                      {app.memory.sourceBriefName && (
                        <span className="text-[11.5px] text-[#66708f]">
                          From: {app.memory.sourceBriefName}
                        </span>
                      )}
                    </div>

                    <p className="text-[12.5px] text-[#414b70]">
                      Quote: &ldquo;{app.memory.sourceEvidence}&rdquo;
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
                        Use {app.projectOverrideValue} Here (Keep {app.memory.preferenceValue} Saved)
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant={app.decision === 'applied' ? 'primary' : 'lime'}
                        disabled={isBusy}
                        leftIcon={<Check className="h-3.5 w-3.5" />}
                        onClick={() => void handleApplicationDecision(app, 'applied')}
                      >
                        Apply Preference
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={isBusy}
                      onClick={() => void handleApplicationDecision(app, 'declined')}
                    >
                      Decline for Project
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
          <Loader2 className="h-5 w-5 animate-spin text-[#7769d8]" />
          <span>Loading saved client identities and memories...</span>
        </Card>
      ) : clients.length === 0 ? (
        <EmptyState
          icon={<BookmarkCheck className="h-5 w-5" />}
          title="No client memory profiles yet"
          description="Create your first project with client notes to start building reusable per-client memory."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Client Profiles */}
          <Card padding="md" className="lg:col-span-4 space-y-2.5">
            <div className="text-[12px] font-semibold uppercase tracking-wider text-[#727b99] px-1">
              Clients ({clients.length})
            </div>
            <div className="space-y-1.5">
              {clients.map((c) => {
                const isSelected = selectedClient?.id === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedClientId(c.id)}
                    className={`w-full text-left rounded-xl p-3 border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-gradient-to-r from-[#26264f] to-[#5148a9] text-white border-transparent shadow-[0_6px_16px_rgba(81,72,169,0.22)]'
                        : 'bg-white/70 border-white/95 hover:bg-white text-[#171b3c]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[13.5px] truncate">{c.canonicalName}</span>
                      <span className={`text-[11px] tabular-nums ${isSelected ? 'text-[#dcd7ff]' : 'text-[#66708f]'}`}>
                        {c.projectCount} {c.projectCount === 1 ? 'project' : 'projects'}
                      </span>
                    </div>
                    {c.email && (
                      <div className={`text-[11.5px] truncate mt-0.5 ${isSelected ? 'text-[#c3cae8]' : 'text-[#66708f]'}`}>
                        {c.email}
                      </div>
                    )}
                    <div className={`flex items-center gap-2 mt-1.5 text-[11px] ${isSelected ? 'text-[#c8c4f5]' : 'text-[#66708f]'}`}>
                      <span>{c.confirmedMemoryCount} confirmed</span>
                      <span>·</span>
                      <span>{c.suggestedMemoryCount} pending review</span>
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
                  Add Confirmed Preference for {selectedClient.canonicalName}
                </h2>
                <form onSubmit={handleAddMemory} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder="Title (e.g., Frontend Framework: React)"
                      className="h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px]"
                      required
                    />
                    <input
                      type="text"
                      value={newValue}
                      onChange={(e) => setNewValue(e.target.value)}
                      placeholder="Preference value (e.g., React)"
                      className="h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px]"
                      required
                    />
                    <select
                      value={newCategory}
                      onChange={(e) => setNewCategory(e.target.value as MemoryCategory)}
                      className="h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px]"
                    >
                      {CATEGORY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={newKey}
                      onChange={(e) => setNewKey(e.target.value)}
                      placeholder="Preference key (e.g., frontend_framework)"
                      className="h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px]"
                      required
                    />
                    <input
                      type="text"
                      value={newSummary}
                      onChange={(e) => setNewSummary(e.target.value)}
                      placeholder="Short note on when to apply"
                      className="h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px]"
                      required
                    />
                  </div>
                  <input
                    type="text"
                    value={newEvidence}
                    onChange={(e) => setNewEvidence(e.target.value)}
                    placeholder="Supporting quote from client message or call"
                    className="w-full h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px]"
                    required
                  />
                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="ghost" size="sm" onClick={() => setShowAddForm(false)}>
                      Cancel
                    </Button>
                    <Button type="submit" variant="primary" size="sm" disabled={busyId === 'add'}>
                      Save Confirmed Preference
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
                  className={`br-glass-btn px-3 py-1.5 rounded-xl text-[12.5px] font-medium cursor-pointer ${
                    statusFilter === tab
                      ? 'bg-gradient-to-r from-[#26264f] to-[#5148a9] text-white shadow-[0_6px_14px_rgba(81,72,169,0.22)]'
                      : 'bg-white/65 border border-white/90 text-[#414b70] hover:bg-white'
                  }`}
                >
                  {tab === 'all' ? 'All Memories' : STATUS_BADGE[tab].label}
                </button>
              ))}
            </div>

            {filteredMemories.length === 0 ? (
              <EmptyState
                icon={<Sparkles className="h-5 w-5" />}
                title="No memories in this view"
                description="Click 'Find Preference Candidates' above to scan client notes for reusable preferences, or add one manually."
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
                              className="h-9 px-3 rounded-xl bg-white/85 border border-[#d6dbf3] text-[13px]"
                            />
                            <input
                              type="text"
                              value={editValue}
                              onChange={(e) => setEditValue(e.target.value)}
                              className="h-9 px-3 rounded-xl bg-white/85 border border-[#d6dbf3] text-[13px]"
                            />
                          </div>
                          <input
                            type="text"
                            value={editSummary}
                            onChange={(e) => setEditSummary(e.target.value)}
                            className="w-full h-9 px-3 rounded-xl bg-white/85 border border-[#d6dbf3] text-[13px]"
                          />
                          <input
                            type="text"
                            value={editEvidence}
                            onChange={(e) => setEditEvidence(e.target.value)}
                            className="w-full h-9 px-3 rounded-xl bg-white/85 border border-[#d6dbf3] text-[13px]"
                          />
                          <div className="flex justify-end gap-2">
                            <Button variant="ghost" size="sm" onClick={() => setEditingId(null)}>
                              Cancel
                            </Button>
                            <Button
                              variant="primary"
                              size="sm"
                              disabled={isBusy}
                              onClick={() => void handleSaveEdit(mem.id)}
                            >
                              Save Changes
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <Badge tone={cfg.tone} dot>
                                  {cfg.label}
                                </Badge>
                                <Badge tone="neutral">{mem.category}</Badge>
                                <span className="text-[11.5px] text-[#66708f]">
                                  {mem.sourceBriefName
                                    ? `From: ${mem.sourceBriefName}`
                                    : `Saved ${formatShortDate(mem.updatedAt)}`}
                                </span>
                              </div>
                              <h3 className="text-[15px] font-semibold text-[#171b3c]">{mem.title}</h3>
                              <p className="text-[13px] text-[#414b70]">{mem.summary}</p>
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
                                  Approve
                                </Button>
                              )}
                              {mem.status === 'confirmed' && (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  disabled={isBusy}
                                  onClick={() => void handleMemoryStatus(mem, 'outdated')}
                                >
                                  Mark Outdated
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
                                  Reject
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
                                Edit
                              </Button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDelete(mem.id)}
                                className="p-2 rounded-lg text-[#66708f] hover:text-[#D9534F] hover:bg-[#FBEEED] cursor-pointer"
                                aria-label="Delete memory"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>

                          <div className="rounded-xl bg-[#f4f6ff]/80 border-l-4 border-[#7769d8] px-3 py-2 text-[12.5px] text-[#414b70]">
                            <span className="font-semibold text-[#171b3c]">Original Client Message: </span>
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
