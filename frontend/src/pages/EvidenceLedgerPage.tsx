import React, { useMemo, useState } from 'react';
import { CheckCircle2, FileSearch, Link2, ShieldAlert } from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { useBriefStore } from '../hooks/briefContext';
import type { EvidenceSpan, ProjectBrief } from '../types/brief';

type EvidenceFilter = 'all' | 'verified' | 'partial' | 'unverified';

export function EvidenceLedgerPage() {
  const { activeBrief } = useBriefStore();
  if (!activeBrief) return null;
  return <EvidenceLedgerInner activeBrief={activeBrief} />;
}

function EvidenceLedgerInner({ activeBrief }: { activeBrief: ProjectBrief }) {
  const { updateRequirement } = useBriefStore();
  const [filter, setFilter] = useState<EvidenceFilter>('all');
  const [selectedEvId, setSelectedEvId] = useState<string | null>(
    activeBrief.evidence[0]?.id ?? null
  );
  const [editingReqId, setEditingReqId] = useState<string | null>(null);
  const [quoteInput, setQuoteInput] = useState('');

  const evidenceRows = useMemo<EvidenceSpan[]>(() => {
    if (activeBrief.evidence.length > 0) return activeBrief.evidence;
    return activeBrief.requirements.map((r) => ({
      id: `ev-${r.id}`,
      requirementId: r.id,
      requirementTitle: r.title,
      quote: r.sourceEvidence || 'No direct quote found in original request',
      startIndex: null,
      endIndex: null,
      verificationStatus: (r.sourceEvidence ? 'verified' : 'unverified') as EvidenceSpan['verificationStatus'],
    }));
  }, [activeBrief.evidence, activeBrief.requirements]);

  const filteredRows = useMemo(() => {
    if (filter === 'all') return evidenceRows;
    return evidenceRows.filter((e) => e.verificationStatus === filter);
  }, [evidenceRows, filter]);

  const verifiedCount = evidenceRows.filter((e) => e.verificationStatus === 'verified').length;
  const coveragePct = Math.round((verifiedCount / Math.max(1, evidenceRows.length)) * 100);

  const selectedEvidence =
    evidenceRows.find((e) => e.id === selectedEvId) ?? filteredRows[0] ?? null;

  // Highlight selected quote inside rawClientRequest
  const highlightedSource = useMemo(() => {
    const text = activeBrief.rawClientRequest;
    const quote = selectedEvidence?.quote;
    if (!quote || selectedEvidence?.verificationStatus === 'unverified') {
      return <span>{text}</span>;
    }
    const idx = text.toLowerCase().indexOf(quote.toLowerCase());
    if (idx === -1) {
      return <span>{text}</span>;
    }
    const before = text.slice(0, idx);
    const match = text.slice(idx, idx + quote.length);
    const after = text.slice(idx + quote.length);
    return (
      <>
        <span>{before}</span>
        <mark className="bg-[#dcd6ff] text-[#171b3c] px-1 py-0.5 rounded font-medium border border-[#b7adf7]">
          {match}
        </mark>
        <span>{after}</span>
      </>
    );
  }, [activeBrief.rawClientRequest, selectedEvidence]);

  const handleSaveQuote = async (e: React.FormEvent, reqId: string) => {
    e.preventDefault();
    await updateRequirement(activeBrief.id, reqId, {
      sourceEvidence: quoteInput.trim() || null,
      category: quoteInput.trim() ? 'confirmed' : 'unclear',
      origin: 'user_edited',
    });
    setEditingReqId(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold text-[#171b3c]">Requirement Sources</h1>
          <p className="text-[14px] text-[#66708f] mt-1">
            See exact messages from {activeBrief.clientName} that back up each requirement.
          </p>
        </div>
        <Card padding="sm" className="flex items-center gap-3">
          <div className="text-[12px] text-[#66708f]">Source Coverage</div>
          <div className="text-[20px] font-semibold text-[#5148a9] tabular-nums">{coveragePct}%</div>
        </Card>
      </div>

      {activeBrief.verificationSummary && (
        <Card padding="md" className="flex flex-wrap items-center justify-between gap-3 bg-white/75">
          <div className="flex flex-wrap items-center gap-3 text-[12.5px]">
            <Badge tone="success" dot>
              {activeBrief.verificationSummary.verifiedClientFacts} Verified Client Facts
            </Badge>
            <Badge tone={activeBrief.verificationSummary.downgradedClaims > 0 ? 'warning' : 'neutral'}>
              {activeBrief.verificationSummary.downgradedClaims} Downgraded Claims
            </Badge>
            {activeBrief.verificationSummary.flaggedHallucinations > 0 && (
              <Badge tone="error">
                {activeBrief.verificationSummary.flaggedHallucinations} Unsupported Specifics Flagged
              </Badge>
            )}
          </div>
          <span className="text-[11.5px] text-[#66708f]">
            {activeBrief.verificationSummary.note}
          </span>
        </Card>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'all', label: `All (${evidenceRows.length})` },
            {
              id: 'verified',
              label: `Verified (${evidenceRows.filter((e) => e.verificationStatus === 'verified').length})`,
            },
            {
              id: 'partial',
              label: `Needs Review (${evidenceRows.filter((e) => e.verificationStatus === 'partial').length})`,
            },
            {
              id: 'unverified',
              label: `Unverified / Missing (${evidenceRows.filter((e) => e.verificationStatus === 'unverified').length})`,
            },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`br-glass-btn px-3 py-1.5 rounded-xl text-[12.5px] font-medium cursor-pointer ${
              filter === tab.id
                ? 'bg-gradient-to-r from-[#26264f] to-[#5148a9] text-white shadow-[0_6px_16px_rgba(81,72,169,0.22)]'
                : 'bg-white/65 border border-white/90 text-[#414b70] hover:bg-white hover:text-[#171b3c] shadow-[0_2px_10px_rgba(76,91,150,0.05)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Split View: Source Text (5 cols) + Ledger Rows (7 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <Card padding="lg" className="lg:col-span-5 lg:sticky lg:top-20 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[15.5px] font-semibold text-[#171b3c] flex items-center gap-2">
              <FileSearch className="h-4 w-4 text-[#7769d8]" />
              Original Client Source Text
            </h2>
            {selectedEvidence && (
              <Badge
                tone={
                  selectedEvidence.verificationStatus === 'verified'
                    ? 'success'
                    : selectedEvidence.verificationStatus === 'partial'
                    ? 'warning'
                    : 'error'
                }
              >
                {selectedEvidence.verificationStatus}
              </Badge>
            )}
          </div>

          <div className="rounded-xl bg-[#f4f6ff]/80 border border-[#d6dbf3] p-4 text-[13.5px] text-[#292e56] leading-relaxed whitespace-pre-wrap">
            {highlightedSource}
          </div>

          <p className="text-[12px] text-[#66708f]">
            Click any requirement row on the right to highlight its exact matching span inside the original message.
          </p>
        </Card>

        <div className="lg:col-span-7 space-y-3">
          {filteredRows.length === 0 ? (
            <EmptyState
              icon={<ShieldAlert className="h-5 w-5" />}
              title="No matching requirements found"
              description="Try selecting All to review every requirement and its original client message."
            />
          ) : (
            filteredRows.map((ev) => {
              const isSelected = selectedEvidence?.id === ev.id;
              const isEditing = editingReqId === ev.requirementId;
              const linkedReq = activeBrief.requirements.find((r) => r.id === ev.requirementId);
              const vDetail = linkedReq?.verificationDetails;
              return (
                <Card
                  key={ev.id}
                  padding="md"
                  className={`transition-all ${
                    isSelected ? 'ring-2 ring-[#7769d8]' : 'hover:border-[#b7b0f0]'
                  }`}
                >
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedEvId(ev.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') setSelectedEvId(ev.id);
                    }}
                    className="cursor-pointer space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          tone={
                            ev.verificationStatus === 'verified'
                              ? 'success'
                              : ev.verificationStatus === 'partial'
                              ? 'warning'
                              : 'error'
                          }
                          dot
                        >
                          {ev.verificationStatus === 'verified'
                            ? 'Supported by Client Messages'
                            : ev.verificationStatus === 'partial'
                            ? 'Needs More Detail'
                            : 'Missing Client Quote'}
                        </Badge>
                        {ev.startIndex !== null && ev.endIndex !== null && (
                          <span className="text-[11px] font-mono text-[#66708f]">
                            chars {ev.startIndex}–{ev.endIndex}
                          </span>
                        )}
                        <Badge tone={ev.evidenceSource === 'client_questionnaire' ? 'lime' : 'neutral'}>
                          {ev.evidenceSource === 'client_questionnaire'
                            ? 'Client Questionnaire'
                            : 'Original Request'}
                        </Badge>
                      </div>

                      <Button
                        variant="ghost"
                        size="sm"
                        leftIcon={<Link2 className="h-3.5 w-3.5" />}
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingReqId(ev.requirementId);
                          setQuoteInput(
                            ev.verificationStatus === 'unverified' ? '' : ev.quote
                          );
                        }}
                      >
                        Bind Quote
                      </Button>
                    </div>

                    <h3 className="text-[15px] font-semibold text-[#171b3c]">
                      {ev.requirementTitle}
                    </h3>

                    <div
                      className={`rounded-xl p-3 text-[13px] ${
                        ev.verificationStatus === 'verified'
                          ? 'bg-[#EAF7F0] border border-[#BCE6CE] text-[#171b3c]'
                          : ev.verificationStatus === 'partial'
                          ? 'bg-[#FDF5E8] border border-[#F4D9AC] text-[#171b3c]'
                          : 'bg-[#FBEEED] border border-[#F2C6C4] text-[#A83834]'
                      }`}
                    >
                      <span className="font-semibold">
                        {ev.verificationStatus === 'unverified' ? 'Missing Client Message: ' : 'Original Client Message: '}
                      </span>
                      {ev.verificationStatus === 'unverified' ? ev.quote : `"${ev.quote}"`}
                    </div>

                    {ev.note && (
                      <p className="text-[12px] text-[#66708f] flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#7769d8]" />
                        <span>{ev.note}</span>
                      </p>
                    )}

                    {vDetail && (
                      <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11.5px]">
                        <Badge tone={vDetail.originType === 'client_fact' ? 'success' : 'warning'}>
                          {vDetail.originType === 'client_fact'
                            ? 'Client Fact'
                            : vDetail.originType === 'manual'
                            ? 'Freelancer Verified'
                            : 'Needs Confirmation'}
                        </Badge>
                        <span className="text-[#66708f]">
                          Alignment: <strong className="text-[#171b3c]">{vDetail.semanticSupport}</strong>
                        </span>
                        {vDetail.fabricatedSpecificsFlagged.length > 0 && (
                          <span className="text-[#A83834] font-medium">
                            Unverified specifics flagged: {vDetail.fabricatedSpecificsFlagged.join(', ')}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {isEditing && (
                    <form
                      onSubmit={(e) => void handleSaveQuote(e, ev.requirementId)}
                      className="mt-3 pt-3 border-t border-[#e6e9f7] space-y-2"
                    >
                      <input
                        type="text"
                        value={quoteInput}
                        onChange={(e) => setQuoteInput(e.target.value)}
                        placeholder="Paste exact phrase from original client text..."
                        className="w-full h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                      />
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setEditingReqId(null)}
                        >
                          Cancel
                        </Button>
                        <Button type="submit" variant="primary" size="sm">
                          Verify & Save Quote
                        </Button>
                      </div>
                    </form>
                  )}
                </Card>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
