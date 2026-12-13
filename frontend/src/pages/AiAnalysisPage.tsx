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
import { useI18n, type TranslationKey } from '../i18n';
import type { ImpactLevel, ProjectBrief, RequirementItem, ScopeBucket } from '../types/brief';

const SCOPE_BUCKET_LABEL_KEYS: Record<ScopeBucket, TranslationKey> = {
  must_have: 'analysis.scopeEssential',
  should_have: 'analysis.scopeImportant',
  could_have: 'analysis.scopeNiceToHave',
  needs_clarification: 'analysis.scopeNeedsDiscussion',
};

const CATEGORY_LABEL_KEYS: Record<RequirementItem['category'], TranslationKey> = {
  confirmed: 'common.statusConfirmed',
  unclear: 'common.statusUnclear',
  missing: 'common.statusMissing',
};

type FilterTab = 'all' | 'confirmed' | 'unclear' | 'missing' | 'risks';

export function AiAnalysisPage() {
  const { activeBrief } = useBriefStore();
  if (!activeBrief) return null;
  return <AiAnalysisInner activeBrief={activeBrief} />;
}

function AiAnalysisInner({ activeBrief }: { activeBrief: ProjectBrief }) {
  const navigate = useNavigate();
  const { t } = useI18n();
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
      showToast(t('analysis.errTitleEmpty'), 'error');
      return;
    }
    if (editDraft.category === 'confirmed' && !editDraft.sourceEvidence?.trim()) {
      showToast(t('analysis.warnConfirmedNeedsQuote'), 'warning');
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
      showToast(t('analysis.errTitleAndExplanation'), 'error');
      return;
    }
    if (newCategory === 'confirmed' && !newEvidence.trim()) {
      showToast(t('analysis.warnNoQuoteAddedUnclear'), 'warning');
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
              {t('analysis.projectInsights')}
            </Badge>
            <span className="text-[12.5px] text-[#6D6C6B]">{activeBrief.clientName}</span>
          </div>
          <h1 className="text-[26px] font-semibold text-[#0C0A08]">{activeBrief.name}</h1>
          <p className="text-[14px] text-[#6D6C6B] mt-1">
            {t('analysis.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<SearchCheck className="h-4 w-4 text-[#0C0A08]" />}
            onClick={() => navigate('/app/evidence')}
          >
            {t('analysis.requirementSources')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<HelpCircle className="h-4 w-4 text-[#0C0A08]" />}
            onClick={() => navigate('/app/questions')}
          >
            {t('analysis.questionsForClient', { count: activeBrief.questions.length })}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => navigate('/app/expectation-match')}
          >
            {t('analysis.designAlignment')}
          </Button>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Send className="h-4 w-4 text-[#E4F222]" />}
            onClick={() => setShowPortalModal(true)}
          >
            {t('analysis.inviteClient')}
          </Button>
          <Button
            variant="lime"
            size="sm"
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={() => setShowAddForm((v) => !v)}
          >
            {t('analysis.addRequirement')}
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <Card padding="sm">
          <div className="text-[11.5px] font-medium text-[#6D6C6B] inline-flex items-center gap-1">
            {t('analysis.projectReadiness')}
            <HelpTip
              term={t('analysis.projectReadiness')}
              explanation={t('analysis.projectReadinessHelp')}
            />
          </div>
          <div className="text-[22px] font-semibold text-[#0C0A08] tabular-nums mt-1">
            {scores.readinessScore}/100
          </div>
        </Card>
        <Card padding="sm">
          <div className="text-[11.5px] font-medium text-[#6D6C6B]">{t('common.statusConfirmed')}</div>
          <div className="text-[22px] font-semibold text-[#18A957] tabular-nums mt-1">
            {scores.confirmedCount}
          </div>
        </Card>
        <Card padding="sm">
          <div className="text-[11.5px] font-medium text-[#6D6C6B]">{t('common.statusUnclear')}</div>
          <div className="text-[22px] font-semibold text-[#E6A23C] tabular-nums mt-1">
            {scores.unclearCount}
          </div>
        </Card>
        <Card padding="sm">
          <div className="text-[11.5px] font-medium text-[#6D6C6B]">{t('common.statusMissing')}</div>
          <div className="text-[22px] font-semibold text-[#D9534F] tabular-nums mt-1">
            {scores.missingCount}
          </div>
        </Card>
        <Card padding="sm" className="col-span-2 sm:col-span-1">
          <div className="text-[11.5px] font-medium text-[#6D6C6B]">{t('analysis.contradictionsRisks')}</div>
          <div className="text-[22px] font-semibold text-[#0C0A08] tabular-nums mt-1">
            {scores.unresolvedRisksCount}
            <span className="text-[12px] font-normal text-[#6D6C6B] ml-1">{t('analysis.open')}</span>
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
            <span className="text-[13.5px] font-semibold text-[#0C0A08]">
              {t('analysis.originalRequest')}
            </span>
            <span className="ml-2 text-[12px] text-[#6D6C6B]">
              {t('analysis.characterCount', { count: activeBrief.rawClientRequest.length })}
            </span>
          </div>
          {showRawText ? (
            <ChevronUp className="h-4 w-4 text-[#6D6C6B]" />
          ) : (
            <ChevronDown className="h-4 w-4 text-[#6D6C6B]" />
          )}
        </button>
        {showRawText && (
          <p className="mt-3 pt-3 border-t border-[#E5E2DF] text-[13.5px] text-[#4B4947] leading-relaxed whitespace-pre-wrap font-mono">
            {activeBrief.rawClientRequest}
          </p>
        )}
      </Card>

      {/* Add Requirement Drawer */}
      {showAddForm && (
        <Card padding="lg" className="!border-[#1A1919]/45">
          <h2 className="text-[16px] font-semibold text-[#0C0A08] mb-3">{t('analysis.addManuallyTitle')}</h2>
          <form onSubmit={handleAddSubmit} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder={t('analysis.titlePlaceholder')}
                className="h-9 px-3 rounded-lg bg-white border border-[#D2CECB] text-[13px] text-[#0C0A08] focus:outline-none focus:bg-white focus:border-[#1A1919]"
                required
              />
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as RequirementItem['category'])}
                className="h-9 px-3 rounded-lg bg-white border border-[#D2CECB] text-[13px] text-[#0C0A08] focus:outline-none focus:bg-white focus:border-[#1A1919]"
              >
                  <option value="confirmed">{t('analysis.categoryConfirmedSupported')}</option>
                  <option value="unclear">{t('common.statusUnclear')}</option>
                  <option value="missing">{t('analysis.categoryMissingInfo')}</option>
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={newImpact}
                    onChange={(e) => setNewImpact(e.target.value as ImpactLevel)}
                    className="h-9 px-2.5 rounded-lg bg-white border border-[#D2CECB] text-[13px] text-[#0C0A08] focus:outline-none focus:bg-white focus:border-[#1A1919]"
                  >
                    <option value="high">{t('analysis.impactHigh')}</option>
                    <option value="medium">{t('analysis.impactMedium')}</option>
                    <option value="low">{t('analysis.impactLow')}</option>
                  </select>
                  <select
                    value={newBucket}
                    onChange={(e) => setNewBucket(e.target.value as ScopeBucket)}
                    className="h-9 px-2.5 rounded-lg bg-white border border-[#D2CECB] text-[13px] text-[#0C0A08] focus:outline-none focus:bg-white focus:border-[#1A1919]"
                  >
                    <option value="must_have">{t('analysis.scopeEssential')}</option>
                    <option value="should_have">{t('analysis.scopeImportant')}</option>
                    <option value="could_have">{t('analysis.scopeNiceToHave')}</option>
                    <option value="needs_clarification">{t('analysis.scopeNeedsDiscussion')}</option>
                  </select>
              </div>
            </div>
            <textarea
              rows={2}
              value={newExplanation}
              onChange={(e) => setNewExplanation(e.target.value)}
              placeholder={t('analysis.explanationPlaceholder')}
              className="w-full p-3 rounded-lg bg-white border border-[#D2CECB] text-[13px] text-[#0C0A08] focus:outline-none focus:bg-white focus:border-[#1A1919]"
              required
            />
            <input
              type="text"
              value={newEvidence}
              onChange={(e) => setNewEvidence(e.target.value)}
              placeholder={t('analysis.evidencePlaceholder')}
              className="w-full h-9 px-3 rounded-lg bg-white border border-[#D2CECB] text-[13px] text-[#0C0A08] focus:outline-none focus:bg-white focus:border-[#1A1919]"
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setShowAddForm(false)}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" variant="primary" size="sm">
                {t('analysis.saveRequirement')}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'all', label: t('analysis.tabAll', { count: activeBrief.requirements.length }) },
            { id: 'confirmed', label: t('analysis.tabConfirmed', { count: scores.confirmedCount }) },
            { id: 'unclear', label: t('analysis.tabUnclear', { count: scores.unclearCount }) },
            { id: 'missing', label: t('analysis.tabMissing', { count: scores.missingCount }) },
            { id: 'risks', label: t('analysis.tabRisks', { count: activeBrief.risks.length }) },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`br-glass-btn px-3.5 py-1.5 rounded-lg text-[13px] font-medium cursor-pointer ${
              tab === item.id
                ? 'bg-[#1A1919] text-white'
                : 'bg-white border border-[#E5E2DF] text-[#4B4947] hover:bg-white hover:text-[#0C0A08]'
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
            <h2 className="text-[17px] font-semibold text-[#0C0A08] flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-[#D9534F]" />
              {t('analysis.contradictionTitle')}
            </h2>
            <span className="text-[12px] text-[#6D6C6B]">
              {t('analysis.contradictionHint')}
            </span>
          </div>

          {activeBrief.risks.length === 0 ? (
            <Card padding="md" className="!bg-[#EAF7F0]/90 !border-[#BCE6CE]">
              <div className="flex items-center gap-2.5 text-[13.5px] font-medium text-[#117A40]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                {t('analysis.noContradictions')}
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
                          ? t('analysis.riskResolved')
                          : risk.kind === 'contradiction'
                          ? t('analysis.riskContradiction')
                          : risk.kind === 'scope_risk'
                          ? t('analysis.riskScopeRisk')
                          : t('analysis.riskDependency')}
                      </Badge>
                      <ImpactBadge level={risk.severity} />
                    </div>
                    <Button
                      variant={risk.resolved ? 'secondary' : 'primary'}
                      size="sm"
                      onClick={() => void toggleRiskResolved(activeBrief.id, risk.id)}
                    >
                      {risk.resolved ? t('analysis.reopen') : t('analysis.markResolved')}
                    </Button>
                  </div>

                  <h3 className="text-[15px] font-semibold text-[#0C0A08] mt-2.5">{risk.title}</h3>
                  <p className="text-[13px] text-[#4B4947] mt-1 leading-relaxed">{risk.description}</p>

                  {(risk.sourceEvidenceA || risk.sourceEvidenceB) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-3 pt-3 border-t border-[#E5E2DF]">
                      {risk.sourceEvidenceA && (
                        <div className="rounded-lg bg-[#FBEEED] border border-[#F2C6C4] p-2.5">
                          <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#A83834] mb-1">
                            {t('analysis.statementA')}
                          </div>
                          <p className="text-[12px] text-[#0C0A08] italic">"{risk.sourceEvidenceA}"</p>
                        </div>
                      )}
                      {risk.sourceEvidenceB && (
                        <div className="rounded-lg bg-[#FDF5E8] border border-[#F4D9AC] p-2.5">
                          <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#9E6814] mb-1">
                            {t('analysis.statementB')}
                          </div>
                          <p className="text-[12px] text-[#0C0A08] italic">"{risk.sourceEvidenceB}"</p>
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
          <h2 className="text-[17px] font-semibold text-[#0C0A08]">
            {t('analysis.extractedRequirements', { count: filteredReqs.length })}
          </h2>

          {filteredReqs.length === 0 ? (
            <EmptyState
              icon={<AlertTriangle className="h-5 w-5" />}
              title={t('analysis.emptyTitle')}
              description={t('analysis.emptyDescription')}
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
                            className="h-9 px-3 rounded-lg bg-white border border-[#D2CECB] text-[13.5px] font-medium text-[#0C0A08] focus:outline-none focus:bg-white focus:border-[#1A1919]"
                          />
                          <select
                            value={editDraft.category ?? req.category}
                            onChange={(e) =>
                              setEditDraft((prev) => ({
                                ...prev,
                                category: e.target.value as RequirementItem['category'],
                              }))
                            }
                            className="h-9 px-3 rounded-lg bg-white border border-[#D2CECB] text-[13px] text-[#0C0A08] focus:outline-none focus:bg-white focus:border-[#1A1919]"
                          >
                            <option value="confirmed">{t('common.statusConfirmed')}</option>
                            <option value="unclear">{t('common.statusUnclear')}</option>
                            <option value="missing">{t('common.statusMissing')}</option>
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
                              className="h-9 px-2.5 rounded-lg bg-white border border-[#D2CECB] text-[13px] text-[#0C0A08] focus:outline-none focus:bg-white focus:border-[#1A1919]"
                            >
                              <option value="high">{t('common.levelHigh')}</option>
                              <option value="medium">{t('common.levelMedium')}</option>
                              <option value="low">{t('common.levelLow')}</option>
                            </select>
                            <select
                              value={editDraft.scopeBucket ?? req.scopeBucket}
                              onChange={(e) =>
                                setEditDraft((prev) => ({
                                  ...prev,
                                  scopeBucket: e.target.value as ScopeBucket,
                                }))
                              }
                              className="h-9 px-2.5 rounded-lg bg-white border border-[#D2CECB] text-[13px] text-[#0C0A08] focus:outline-none focus:bg-white focus:border-[#1A1919]"
                            >
                              <option value="must_have">{t('analysis.scopeEssential')}</option>
                              <option value="should_have">{t('analysis.scopeImportant')}</option>
                              <option value="could_have">{t('analysis.scopeNiceToHave')}</option>
                              <option value="needs_clarification">{t('analysis.scopeNeedsDiscussion')}</option>
                            </select>
                          </div>
                        </div>

                        <textarea
                          rows={2}
                          value={editDraft.explanation ?? ''}
                          onChange={(e) =>
                            setEditDraft((prev) => ({ ...prev, explanation: e.target.value }))
                          }
                          className="w-full p-2.5 rounded-lg bg-white border border-[#D2CECB] text-[13px] text-[#0C0A08] focus:outline-none focus:bg-white focus:border-[#1A1919]"
                        />

                        <div>
                          <label className="block text-[11.5px] font-semibold text-[#6D6C6B] mb-1">
                            {t('analysis.quoteLabel')}
                          </label>
                          <input
                            type="text"
                            value={editDraft.sourceEvidence ?? ''}
                            onChange={(e) =>
                              setEditDraft((prev) => ({ ...prev, sourceEvidence: e.target.value }))
                            }
                            placeholder={t('analysis.quotePlaceholder')}
                            className="w-full h-9 px-3 rounded-lg bg-white border border-[#D2CECB] text-[13px] text-[#0C0A08] focus:outline-none focus:bg-white focus:border-[#1A1919]"
                          />
                        </div>

                        <div className="flex justify-end gap-2">
                          <Button variant="ghost" size="sm" onClick={() => setEditingId(null)}>
                            {t('common.cancel')}
                          </Button>
                          <Button variant="primary" size="sm" onClick={() => void saveEdit(req.id)}>
                            {t('common.saveChanges')}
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
                              {t(CATEGORY_LABEL_KEYS[req.category])}
                            </Badge>
                            <VerificationBadge status={req.verificationStatus} />
                            <ImpactBadge level={req.impactLevel} />
                            <Badge tone="neutral">{t(SCOPE_BUCKET_LABEL_KEYS[req.scopeBucket])}</Badge>
                            {req.evidenceSource === 'client_questionnaire' && (
                              <Badge tone="lime">{t('analysis.clientQuestionnaire')}</Badge>
                            )}
                          </div>

                          <h3 className="text-[15.5px] font-semibold text-[#0C0A08]">{req.title}</h3>
                          <p className="text-[13.5px] text-[#4B4947] leading-relaxed">
                            {req.explanation}
                          </p>

                          {req.sourceEvidence ? (
                            <div className="rounded-lg bg-[#F4F2F0] border-l-4 border-[#18A957] px-3 py-2 text-[12.5px] text-[#4B4947]">
                              <span className="font-semibold text-[#0C0A08]">{t('analysis.originalMessage')} </span>
                              "{req.sourceEvidence}"
                            </div>
                          ) : (
                            <div className="rounded-lg bg-[#FBEEED] border-l-4 border-[#D9534F] px-3 py-2 text-[12.5px] text-[#A83834]">
                              {t('analysis.noQuoteYet')}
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
                            {t('common.edit')}
                          </Button>
                          <button
                            type="button"
                            onClick={() => void deleteRequirement(activeBrief.id, req.id)}
                            className="p-2 rounded-lg text-[#6D6C6B] hover:text-[#D9534F] hover:bg-[#FBEEED] transition-colors cursor-pointer"
                            title={t('analysis.deleteRequirement')}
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
