import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Edit3,
  HelpCircle,
  Plus,
  SearchCheck,
  Send,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { GenerateQuestionnaireModal } from '../components/portal/GenerateQuestionnaireModal';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { ImpactBadge, VerificationBadge } from '../components/ui/StatusBadge';
import { HelpTip } from '../components/ui/HelpTip';
import { useBriefStore } from '../hooks/briefContext';
import type { ImpactLevel, ProjectBrief, RequirementItem, ScopeBucket } from '../types/brief';

const SCOPE_BUCKET_LABELS: Record<ScopeBucket, string> = {
  must_have: 'Essential',
  should_have: 'Important',
  could_have: 'Nice to Have',
  needs_clarification: 'Needs Discussion',
};

type FilterTab = 'all' | 'confirmed' | 'unclear' | 'missing' | 'risks';

export function AiAnalysisPage() {
  const { activeBrief } = useBriefStore();
  if (!activeBrief) return null;
  return <AiAnalysisInner activeBrief={activeBrief} />;
}

function AiAnalysisInner({ activeBrief }: { activeBrief: ProjectBrief }) {
  const navigate = useNavigate();
  const {
    getScores,
    addRequirement,
    updateRequirement,
    deleteRequirement,
    toggleRiskResolved,
    showToast,
  } = useBriefStore();

  const scores = getScores(activeBrief);
  const [tab, setTab] = useState<FilterTab>('all');
  const [showRawText, setShowRawText] = useState(false);

  // Inline editing state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<Partial<RequirementItem>>({});

  // Add requirement form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [showPortalModal, setShowPortalModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newExplanation, setNewExplanation] = useState('');
  const [newCategory, setNewCategory] = useState<RequirementItem['category']>('unclear');
  const [newEvidence, setNewEvidence] = useState('');
  const [newImpact, setNewImpact] = useState<ImpactLevel>('medium');
  const [newBucket, setNewBucket] = useState<ScopeBucket>('must_have');

  const filteredReqs = useMemo(() => {
    if (tab === 'risks') return [];
    if (tab === 'all') return activeBrief.requirements;
    return activeBrief.requirements.filter((r) => r.category === tab);
  }, [activeBrief.requirements, tab]);

  const startEdit = (req: RequirementItem) => {
    setEditingId(req.id);
    setEditDraft({
      title: req.title,
      explanation: req.explanation,
      category: req.category,
      sourceEvidence: req.sourceEvidence ?? '',
      impactLevel: req.impactLevel,
      scopeBucket: req.scopeBucket,
    });
  };

  const saveEdit = async (reqId: string) => {
    if (!editDraft.title?.trim()) {
      showToast('Requirement title cannot be empty.', 'error');
      return;
    }
    if (editDraft.category === 'confirmed' && !editDraft.sourceEvidence?.trim()) {
      showToast(
        'Confirmed requirements require a supporting quote. Auto-classified as Unclear.',
        'warning'
      );
    }
    await updateRequirement(activeBrief.id, reqId, {
      ...editDraft,
      sourceEvidence: editDraft.sourceEvidence?.trim() || null,
      origin: 'user_edited',
    });
    setEditingId(null);
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newExplanation.trim()) {
      showToast('Please provide a title and explanation.', 'error');
      return;
    }
    if (newCategory === 'confirmed' && !newEvidence.trim()) {
      showToast(
        'No quote provided — added as Unclear per evidence verification rule.',
        'warning'
      );
    }
    await addRequirement(activeBrief.id, {
      title: newTitle.trim(),
      explanation: newExplanation.trim(),
      category: newCategory,
      sourceEvidence: newEvidence.trim() || null,
      verificationStatus: newCategory === 'confirmed' && newEvidence.trim() ? 'confirmed' : 'needs_review',
      impactLevel: newImpact,
      scopeBucket: newBucket,
      dependencies: [],
      origin: 'user_edited',
    });
    setNewTitle('');
    setNewExplanation('');
    setNewEvidence('');
    setShowAddForm(false);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <Badge tone="neutral" dot>
              Project Insights
            </Badge>
            <span className="text-[12.5px] text-[#66708f]">{activeBrief.clientName}</span>
          </div>
          <h1 className="text-[26px] font-semibold text-[#171b3c]">{activeBrief.name}</h1>
          <p className="text-[14px] text-[#66708f] mt-1">
            See confirmed requirements, missing information, unclear details, and conflicting statements before starting work.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<SearchCheck className="h-4 w-4 text-[#7769d8]" />}
            onClick={() => navigate('/app/evidence')}
          >
            Requirement Sources
          </Button>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<HelpCircle className="h-4 w-4 text-[#7769d8]" />}
            onClick={() => navigate('/app/questions')}
          >
            Questions for Client ({activeBrief.questions.length})
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => navigate('/app/expectation-match')}
          >
            Design Alignment
          </Button>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Send className="h-4 w-4 text-[#b5aeff]" />}
            onClick={() => setShowPortalModal(true)}
          >
            Invite Client to Clarify Requirements
          </Button>
          <Button
            variant="lime"
            size="sm"
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={() => setShowAddForm((v) => !v)}
          >
            Add Requirement
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <Card padding="sm">
          <div className="text-[11.5px] font-medium text-[#66708f] inline-flex items-center gap-1">
            Project Readiness
            <HelpTip
              term="Project Readiness"
              explanation="Shows how much of your project is supported by clear client messages and answered questions."
            />
          </div>
          <div className="text-[22px] font-semibold text-[#171b3c] tabular-nums mt-1">
            {scores.readinessScore}/100
          </div>
        </Card>
        <Card padding="sm">
          <div className="text-[11.5px] font-medium text-[#66708f]">Confirmed</div>
          <div className="text-[22px] font-semibold text-[#18A957] tabular-nums mt-1">
            {scores.confirmedCount}
          </div>
        </Card>
        <Card padding="sm">
          <div className="text-[11.5px] font-medium text-[#66708f]">Unclear</div>
          <div className="text-[22px] font-semibold text-[#E6A23C] tabular-nums mt-1">
            {scores.unclearCount}
          </div>
        </Card>
        <Card padding="sm">
          <div className="text-[11.5px] font-medium text-[#66708f]">Missing</div>
          <div className="text-[22px] font-semibold text-[#D9534F] tabular-nums mt-1">
            {scores.missingCount}
          </div>
        </Card>
        <Card padding="sm" className="col-span-2 sm:col-span-1">
          <div className="text-[11.5px] font-medium text-[#66708f]">Contradictions & Risks</div>
          <div className="text-[22px] font-semibold text-[#171b3c] tabular-nums mt-1">
            {scores.unresolvedRisksCount}
            <span className="text-[12px] font-normal text-[#66708f] ml-1">open</span>
          </div>
        </Card>
      </div>

      {/* Collapsible Original Client Request */}
      <Card padding="md">
        <button
          type="button"
          onClick={() => setShowRawText((v) => !v)}
          className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
        >
          <div>
            <span className="text-[13.5px] font-semibold text-[#171b3c]">
              Original Unstructured Client Request
            </span>
            <span className="ml-2 text-[12px] text-[#66708f]">
              ({activeBrief.rawClientRequest.length} characters)
            </span>
          </div>
          {showRawText ? (
            <ChevronUp className="h-4 w-4 text-[#66708f]" />
          ) : (
            <ChevronDown className="h-4 w-4 text-[#66708f]" />
          )}
        </button>
        {showRawText && (
          <p className="mt-3 pt-3 border-t border-[#e6e9f7] text-[13.5px] text-[#414b70] leading-relaxed whitespace-pre-wrap font-mono">
            {activeBrief.rawClientRequest}
          </p>
        )}
      </Card>

      {/* Add Requirement Drawer */}
      {showAddForm && (
        <Card padding="lg" className="!border-[#7769d8]/45">
          <h2 className="text-[16px] font-semibold text-[#171b3c] mb-3">Add Requirement Manually</h2>
          <form onSubmit={handleAddSubmit} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Requirement title"
                className="h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                required
              />
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as RequirementItem['category'])}
                className="h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
              >
                  <option value="confirmed">Confirmed (Supported by Client Message)</option>
                  <option value="unclear">Unclear</option>
                  <option value="missing">Missing Information</option>
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={newImpact}
                    onChange={(e) => setNewImpact(e.target.value as ImpactLevel)}
                    className="h-9 px-2.5 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                  >
                    <option value="high">High Impact</option>
                    <option value="medium">Medium Impact</option>
                    <option value="low">Low Impact</option>
                  </select>
                  <select
                    value={newBucket}
                    onChange={(e) => setNewBucket(e.target.value as ScopeBucket)}
                    className="h-9 px-2.5 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                  >
                    <option value="must_have">Essential</option>
                    <option value="should_have">Important</option>
                    <option value="could_have">Nice to Have</option>
                    <option value="needs_clarification">Needs Discussion</option>
                  </select>
              </div>
            </div>
            <textarea
              rows={2}
              value={newExplanation}
              onChange={(e) => setNewExplanation(e.target.value)}
              placeholder="Detailed explanation of what needs to be built or clarified..."
              className="w-full p-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
              required
            />
            <input
              type="text"
              value={newEvidence}
              onChange={(e) => setNewEvidence(e.target.value)}
              placeholder="Exact supporting quote from client text (required if Confirmed)"
              className="w-full h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setShowAddForm(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm">
                Save Requirement
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'all', label: `All Requirements (${activeBrief.requirements.length})` },
            { id: 'confirmed', label: `Confirmed (${scores.confirmedCount})` },
            { id: 'unclear', label: `Unclear (${scores.unclearCount})` },
            { id: 'missing', label: `Missing (${scores.missingCount})` },
            { id: 'risks', label: `Contradictions & Risks (${activeBrief.risks.length})` },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`br-glass-btn px-3.5 py-1.5 rounded-xl text-[13px] font-medium cursor-pointer ${
              tab === item.id
                ? 'bg-gradient-to-r from-[#26264f] to-[#5148a9] text-white shadow-[0_6px_16px_rgba(81,72,169,0.22)]'
                : 'bg-white/65 border border-white/90 text-[#414b70] hover:bg-white hover:text-[#171b3c] shadow-[0_2px_10px_rgba(76,91,150,0.05)]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Contradiction Detective Section (shown on 'all' and 'risks') */}
      {(tab === 'all' || tab === 'risks') && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[17px] font-semibold text-[#171b3c] flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-[#D9534F]" />
              Contradiction Detective & Scope Risks
            </h2>
            <span className="text-[12px] text-[#66708f]">
              Detects conflicting clauses inside the client request
            </span>
          </div>

          {activeBrief.risks.length === 0 ? (
            <Card padding="md" className="!bg-[#EAF7F0]/90 !border-[#BCE6CE]">
              <div className="flex items-center gap-2.5 text-[13.5px] font-medium text-[#117A40]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                No contradictions or scope conflicts detected in this client request.
              </div>
            </Card>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {activeBrief.risks.map((risk) => (
                <Card
                  key={risk.id}
                  padding="md"
                  className={risk.resolved ? 'opacity-75' : '!border-[#F2C6C4]'}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={risk.resolved ? 'success' : risk.kind === 'contradiction' ? 'error' : 'warning'}>
                        {risk.resolved
                          ? 'Resolved'
                          : risk.kind === 'contradiction'
                          ? 'Contradiction'
                          : risk.kind === 'scope_risk'
                          ? 'Scope Risk'
                          : 'Dependency'}
                      </Badge>
                      <ImpactBadge level={risk.severity} />
                    </div>
                    <Button
                      variant={risk.resolved ? 'secondary' : 'primary'}
                      size="sm"
                      onClick={() => void toggleRiskResolved(activeBrief.id, risk.id)}
                    >
                      {risk.resolved ? 'Reopen' : 'Mark Resolved'}
                    </Button>
                  </div>

                  <h3 className="text-[15px] font-semibold text-[#171b3c] mt-2.5">{risk.title}</h3>
                  <p className="text-[13px] text-[#414b70] mt-1 leading-relaxed">{risk.description}</p>

                  {(risk.sourceEvidenceA || risk.sourceEvidenceB) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-3 pt-3 border-t border-[#e6e9f7]">
                      {risk.sourceEvidenceA && (
                        <div className="rounded-xl bg-[#FBEEED] border border-[#F2C6C4] p-2.5">
                          <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#A83834] mb-1">
                            Statement A
                          </div>
                          <p className="text-[12px] text-[#171b3c] italic">"{risk.sourceEvidenceA}"</p>
                        </div>
                      )}
                      {risk.sourceEvidenceB && (
                        <div className="rounded-xl bg-[#FDF5E8] border border-[#F4D9AC] p-2.5">
                          <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#9E6814] mb-1">
                            Statement B (Conflict)
                          </div>
                          <p className="text-[12px] text-[#171b3c] italic">"{risk.sourceEvidenceB}"</p>
                        </div>
                      )}
                    </div>
                  )}
                </Card>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Requirements List */}
      {tab !== 'risks' && (
        <section className="space-y-3">
          <h2 className="text-[17px] font-semibold text-[#171b3c]">
            Extracted Requirements ({filteredReqs.length})
          </h2>

          {filteredReqs.length === 0 ? (
            <EmptyState
              icon={<AlertTriangle className="h-5 w-5" />}
              title="No requirements in this category"
              description="Switch tabs above or add a requirement manually."
            />
          ) : (
            <div className="space-y-3">
              {filteredReqs.map((req) => {
                const isEditing = editingId === req.id;
                return (
                  <Card key={req.id} padding="md">
                    {isEditing ? (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          <input
                            type="text"
                            value={editDraft.title ?? ''}
                            onChange={(e) =>
                              setEditDraft((prev) => ({ ...prev, title: e.target.value }))
                            }
                            className="h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13.5px] font-medium text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                          />
                          <select
                            value={editDraft.category ?? req.category}
                            onChange={(e) =>
                              setEditDraft((prev) => ({
                                ...prev,
                                category: e.target.value as RequirementItem['category'],
                              }))
                            }
                            className="h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                          >
                            <option value="confirmed">Confirmed</option>
                            <option value="unclear">Unclear</option>
                            <option value="missing">Missing</option>
                          </select>
                          <div className="grid grid-cols-2 gap-2">
                            <select
                              value={editDraft.impactLevel ?? req.impactLevel}
                              onChange={(e) =>
                                setEditDraft((prev) => ({
                                  ...prev,
                                  impactLevel: e.target.value as ImpactLevel,
                                }))
                              }
                              className="h-9 px-2.5 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                            >
                              <option value="high">High</option>
                              <option value="medium">Medium</option>
                              <option value="low">Low</option>
                            </select>
                            <select
                              value={editDraft.scopeBucket ?? req.scopeBucket}
                              onChange={(e) =>
                                setEditDraft((prev) => ({
                                  ...prev,
                                  scopeBucket: e.target.value as ScopeBucket,
                                }))
                              }
                              className="h-9 px-2.5 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                            >
                              <option value="must_have">Essential</option>
                              <option value="should_have">Important</option>
                              <option value="could_have">Nice to Have</option>
                              <option value="needs_clarification">Needs Discussion</option>
                            </select>
                          </div>
                        </div>

                        <textarea
                          rows={2}
                          value={editDraft.explanation ?? ''}
                          onChange={(e) =>
                            setEditDraft((prev) => ({ ...prev, explanation: e.target.value }))
                          }
                          className="w-full p-2.5 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                        />

                        <div>
                          <label className="block text-[11.5px] font-semibold text-[#66708f] mb-1">
                            Original Client Message Quote (Required to Mark Confirmed)
                          </label>
                          <input
                            type="text"
                            value={editDraft.sourceEvidence ?? ''}
                            onChange={(e) =>
                              setEditDraft((prev) => ({ ...prev, sourceEvidence: e.target.value }))
                            }
                            placeholder="Exact phrase from client request..."
                            className="w-full h-9 px-3 rounded-xl bg-white/80 border border-[#d6dbf3] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8]"
                          />
                        </div>

                        <div className="flex justify-end gap-2">
                          <Button variant="ghost" size="sm" onClick={() => setEditingId(null)}>
                            Cancel
                          </Button>
                          <Button variant="primary" size="sm" onClick={() => void saveEdit(req.id)}>
                            Save Changes
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                        <div className="space-y-2 flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge
                              tone={
                                req.category === 'confirmed'
                                  ? 'success'
                                  : req.category === 'unclear'
                                  ? 'warning'
                                  : 'error'
                              }
                              dot
                            >
                              {req.category.charAt(0).toUpperCase() + req.category.slice(1)}
                            </Badge>
                            <VerificationBadge status={req.verificationStatus} />
                            <ImpactBadge level={req.impactLevel} />
                            <Badge tone="neutral">{SCOPE_BUCKET_LABELS[req.scopeBucket]}</Badge>
                            {req.evidenceSource === 'client_questionnaire' && (
                              <Badge tone="lime">Client Questionnaire</Badge>
                            )}
                          </div>

                          <h3 className="text-[15.5px] font-semibold text-[#171b3c]">{req.title}</h3>
                          <p className="text-[13.5px] text-[#414b70] leading-relaxed">
                            {req.explanation}
                          </p>

                          {req.sourceEvidence ? (
                            <div className="rounded-xl bg-[#f4f6ff]/85 border-l-4 border-[#18A957] px-3 py-2 text-[12.5px] text-[#414b70]">
                              <span className="font-semibold text-[#171b3c]">Original Client Message: </span>
                              "{req.sourceEvidence}"
                            </div>
                          ) : (
                            <div className="rounded-xl bg-[#FBEEED] border-l-4 border-[#D9534F] px-3 py-2 text-[12.5px] text-[#A83834]">
                              No matching quote found in client messages yet — needs client confirmation.
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <Button
                            variant="secondary"
                            size="sm"
                            leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                            onClick={() => startEdit(req)}
                          >
                            Edit
                          </Button>
                          <button
                            type="button"
                            onClick={() => void deleteRequirement(activeBrief.id, req.id)}
                            className="p-2 rounded-lg text-[#66708f] hover:text-[#D9534F] hover:bg-[#FBEEED] transition-colors cursor-pointer"
                            title="Delete requirement"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </section>
      )}

      <GenerateQuestionnaireModal
        brief={activeBrief}
        isOpen={showPortalModal}
        onClose={() => setShowPortalModal(false)}
      />
    </div>
  );
}
