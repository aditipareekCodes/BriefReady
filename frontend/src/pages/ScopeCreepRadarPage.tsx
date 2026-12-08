import React, { useCallback, useEffect, useState } from 'react';
import { Check, Loader2, Radar, Sparkles, X } from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { HelpTip } from '../components/ui/HelpTip';
import { useBriefStore } from '../hooks/briefContext';
import {
  analyzeScopeCreepApi,
  decideChangeRequestApi,
  listChangeRequestsApi,
} from '../services/api';
import type { ChangeRequestItem } from '../types/brief';

const CLASS_META = {
  IN_SCOPE: { label: 'In Original Scope', tone: 'success' as const },
  OUT_OF_SCOPE: { label: 'Out of Scope (Change Request)', tone: 'error' as const },
  AMBIGUOUS: { label: 'Ambiguous Boundary', tone: 'warning' as const },
};

export function ScopeCreepRadarPage() {
  const { activeBrief, refreshBriefs, showToast } = useBriefStore();
  const [items, setItems] = useState<ChangeRequestItem[]>([]);
  const [title, setTitle] = useState('');
  const [requestText, setRequestText] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const briefId = activeBrief?.id;

  const loadItems = useCallback(async () => {
    if (!briefId) return;
    setLoading(true);
    try {
      const list = await listChangeRequestsApi(briefId);
      setItems(list);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load Scope Creep Radar.', 'error');
    } finally {
      setLoading(false);
    }
  }, [briefId, showToast]);

  useEffect(() => {
    void loadItems();
  }, [loadItems]);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!briefId || !requestText.trim()) return;
    setSubmitting(true);
    try {
      const created = await analyzeScopeCreepApi(briefId, {
        title: title.trim() || 'New Client Message',
        requestText: requestText.trim(),
        mode: 'auto',
      });
      setItems((prev) => [created, ...prev]);
      setTitle('');
      setRequestText('');
      showToast(`Classified request as ${created.classification.replace('_', ' ')}.`, 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Scope creep check failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDecide = async (changeId: string, decision: 'approved' | 'rejected') => {
    if (!briefId) return;
    try {
      const updated = await decideChangeRequestApi(briefId, changeId, {
        decision,
        actorRole: 'freelancer',
      });
      setItems((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      if (decision === 'approved') {
        await refreshBriefs();
      }
      showToast(
        decision === 'approved'
          ? 'Change request approved and added as a new scope version.'
          : 'Change request rejected; approved scope remains unchanged.',
        decision === 'approved' ? 'success' : 'info'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update change request.', 'error');
    }
  };

  if (!activeBrief) {
    return (
      <EmptyState
        icon={<Radar className="h-6 w-6" />}
        title="No active project selected"
        description="Select a project to monitor incoming client requests against the approved brief."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2">
          <h1 className="text-[26px] font-semibold text-[#171b3c]">Scope Creep Radar</h1>
          <HelpTip
            term="Scope Guardrail"
            explanation="Compares new client messages, WhatsApp asks, or unlinked tasks against the approved brief without inventing clauses—and creates versioned change requests before extra work begins."
          />
        </div>
        <p className="text-[14px] text-[#66708f] mt-1">
          Check new requests against the approved agreement for{' '}
          <strong className="text-[#171b3c]">{activeBrief.name}</strong>.
        </p>
      </div>

      <Card padding="lg">
        <form onSubmit={(e) => void handleAnalyze(e)} className="space-y-3">
          <h2 className="text-[15px] font-semibold text-[#171b3c]">
            Analyze Incoming Request or Message
          </h2>
          <input
            type="text"
            placeholder="Short title (e.g., Live Chat Support Request)"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-[#e6e9f7] bg-white/85 text-[13px] text-[#171b3c]"
          />
          <textarea
            rows={3}
            required
            placeholder='Paste new client request (e.g., "Can you also add a live chat feature?")'
            value={requestText}
            onChange={(e) => setRequestText(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-[#e6e9f7] bg-white/85 text-[13px] text-[#171b3c]"
          />
          <Button
            type="submit"
            variant="lime"
            size="sm"
            disabled={submitting}
            leftIcon={<Sparkles className="h-3.5 w-3.5" />}
          >
            {submitting ? 'Checking Against Agreement...' : 'Check Against Approved Scope'}
          </Button>
        </form>
      </Card>

      {loading ? (
        <Card padding="lg" className="flex items-center justify-center gap-2 py-12 text-[#66708f]">
          <Loader2 className="h-5 w-5 animate-spin text-[#7769d8]" />
          <span>Loading change requests...</span>
        </Card>
      ) : items.length === 0 ? (
        <Card padding="lg" className="text-center text-[13px] text-[#66708f] py-8">
          No new requests checked yet. Paste any client message above to classify In Scope vs Out of Scope.
        </Card>
      ) : (
        <div className="space-y-4">
          {items.map((cr) => {
            const cls = CLASS_META[cr.classification];
            return (
              <Card key={cr.id} padding="lg" className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge tone={cls.tone}>{cls.label}</Badge>
                      {cr.matchedRequirementCode && (
                        <span className="px-2 py-0.5 rounded-md bg-[#eef0fc] text-[#5148a9] text-[11px] font-semibold">
                          Matched: {cr.matchedRequirementCode}
                        </span>
                      )}
                      <Badge
                        tone={
                          cr.status === 'approved'
                            ? 'success'
                            : cr.status === 'rejected'
                              ? 'neutral'
                              : 'warning'
                        }
                      >
                        {cr.status.toUpperCase()}
                      </Badge>
                    </div>
                    <h3 className="text-[16px] font-semibold text-[#171b3c] mt-2">{cr.title}</h3>
                  </div>

                  {cr.status === 'proposed' && (
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        leftIcon={<X className="h-3.5 w-3.5" />}
                        onClick={() => void handleDecide(cr.id, 'rejected')}
                      >
                        Reject
                      </Button>
                      <Button
                        size="sm"
                        variant="primary"
                        leftIcon={<Check className="h-3.5 w-3.5" />}
                        onClick={() => void handleDecide(cr.id, 'approved')}
                      >
                        Approve Change Version
                      </Button>
                    </div>
                  )}
                </div>

                <p className="text-[13px] text-[#3c4568]">“{cr.requestText}”</p>
                <p className="text-[12.5px] text-[#4c5577]">{cr.explanation}</p>
                {cr.agreementEvidence && (
                  <div className="rounded-lg bg-[#f4f6fc] border border-[#e2e6f5] px-3 py-2 text-[12px] text-[#4c5577]">
                    <strong>Agreement check:</strong> {cr.agreementEvidence}
                  </div>
                )}

                <div className="flex flex-wrap gap-4 text-[12px] text-[#66708f]">
                  <span>
                    <strong>Est. Additional Effort (Illustrative):</strong>{' '}
                    {cr.estimatedAdditionalHours} hrs
                  </span>
                  <span>
                    <strong>Est. Cost Exposure:</strong> {cr.currencyCode}{' '}
                    {cr.estimatedAdditionalCost.toLocaleString()}
                  </span>
                  <span>
                    <strong>Deadline Impact:</strong> {cr.deadlineImpact}
                  </span>
                </div>

                {cr.resultingVersionNumber && (
                  <p className="text-[12px] font-medium text-[#2c7a4b]">
                    Approved cleanly into Agreement Version v{cr.resultingVersionNumber}.
                  </p>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
