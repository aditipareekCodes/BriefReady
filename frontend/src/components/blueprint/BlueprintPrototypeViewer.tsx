import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Edit3,
  Laptop,
  Play,
  Plus,
  Smartphone,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type {
  BlueprintElement,
  BlueprintFeedbackAction,
  BlueprintFeedbackItem,
  BlueprintLayoutType,
  BlueprintScreen,
  ClientBlueprintFeedbackItemInput,
  ProductBlueprint,
} from '../../types/brief';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { PrototypeScreenCanvas } from './PrototypeScreenCanvas';
import {
  ExpectationStatusBadge,
  MutualAgreementBadge,
  OriginBadge,
} from './blueprintBadges';
import { useI18n, type TranslationKey } from '../../i18n';

const FEEDBACK_ACTION_KEYS: Record<BlueprintFeedbackAction, TranslationKey> = {
  confirm: 'blueprint.actionConfirm',
  modify: 'blueprint.actionModify',
  reject: 'blueprint.actionReject',
  remove_element: 'blueprint.actionRemoveElement',
  request_new_screen: 'blueprint.actionRequestNewScreen',
  request_new_element: 'blueprint.actionRequestNewElement',
};

const LAYOUT_TYPE_KEYS: Record<BlueprintLayoutType, TranslationKey> = {
  landing: 'blueprint.layoutLanding',
  catalog: 'blueprint.layoutCatalog',
  detail: 'blueprint.layoutDetail',
  form: 'blueprint.layoutForm',
  booking: 'blueprint.layoutBooking',
  checkout: 'blueprint.layoutCheckout',
  dashboard: 'blueprint.layoutDashboard',
  workflow: 'blueprint.layoutWorkflow',
  settings: 'blueprint.layoutSettings',
};

interface BlueprintPrototypeViewerProps {
  projectName: string;
  blueprint: Pick<
    ProductBlueprint,
    | 'version'
    | 'generationMode'
    | 'productTypeLabel'
    | 'summary'
    | 'disclaimer'
    | 'userRoles'
    | 'userJourneys'
    | 'screens'
  >;
  viewerRole: 'freelancer' | 'client';
  clientDraftFeedback?: ClientBlueprintFeedbackItemInput[];
  submittedFeedback?: BlueprintFeedbackItem[];
  onClientFeedbackChange?: (items: ClientBlueprintFeedbackItemInput[]) => void;
  onFreelancerEditScreen?: (
    screenId: string,
    patch: { title?: string; purpose?: string; expectationStatus?: BlueprintScreen['expectationStatus'] }
  ) => Promise<void>;
}

export function BlueprintPrototypeViewer({
  projectName,
  blueprint,
  viewerRole,
  clientDraftFeedback = [],
  submittedFeedback = [],
  onClientFeedbackChange,
  onFreelancerEditScreen,
}: BlueprintPrototypeViewerProps) {
  const { t } = useI18n();
  const feedbackActionLabel = (action: BlueprintFeedbackAction) =>
    FEEDBACK_ACTION_KEYS[action] ? t(FEEDBACK_ACTION_KEYS[action]) : action;
  const layoutTypeLabel = (layout: BlueprintLayoutType) =>
    LAYOUT_TYPE_KEYS[layout] ? t(LAYOUT_TYPE_KEYS[layout]) : layout;
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [activeRoleId, setActiveRoleId] = useState<string>(
    blueprint.userRoles[0]?.id ?? ''
  );
  const [navHistory, setNavHistory] = useState<string[]>(() =>
    blueprint.screens[0]?.id ? [blueprint.screens[0].id] : []
  );
  const [historyIndex, setHistoryIndex] = useState(0);
  const [simNotice, setSimNotice] = useState<string | null>(null);
  const [simCartCount, setSimCartCount] = useState(0);
  const [selectedCatalogItem, setSelectedCatalogItem] = useState<Record<string, string> | null>(
    null
  );

  // Client interactive customization modal / drawer state
  const [customTarget, setCustomTarget] = useState<{
    targetType: 'screen' | 'element' | 'new_screen' | 'new_element';
    targetId?: string;
    screenId?: string;
    targetTitle: string;
    action: BlueprintFeedbackAction;
  } | null>(null);
  const [customTitle, setCustomTitle] = useState('');
  const [customProposed, setCustomProposed] = useState('');
  const [customExplanation, setCustomExplanation] = useState('');
  const [customLayout, setCustomLayout] = useState<BlueprintLayoutType>('form');

  // Freelancer quick inline edit state
  const [editingScreen, setEditingScreen] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editPurpose, setEditPurpose] = useState('');

  useEffect(() => {
    if (blueprint.userRoles.length > 0 && !blueprint.userRoles.some((r) => r.id === activeRoleId)) {
      setActiveRoleId(blueprint.userRoles[0].id);
    }
    if (blueprint.screens.length > 0 && navHistory.length === 0) {
      setNavHistory([blueprint.screens[0].id]);
      setHistoryIndex(0);
    }
  }, [blueprint.userRoles, blueprint.screens, activeRoleId, navHistory.length]);

  const roleScreens = useMemo(() => {
    if (!activeRoleId) return blueprint.screens;
    const filtered = blueprint.screens.filter(
      (s) => s.roleIds.length === 0 || s.roleIds.includes(activeRoleId)
    );
    return filtered.length > 0 ? filtered : blueprint.screens;
  }, [blueprint.screens, activeRoleId]);

  const activeScreenId = navHistory[historyIndex] ?? roleScreens[0]?.id ?? '';
  const activeScreen =
    blueprint.screens.find((s) => s.id === activeScreenId) ?? roleScreens[0] ?? blueprint.screens[0];

  const roleJourneys = useMemo(
    () => blueprint.userJourneys.filter((j) => !activeRoleId || j.roleId === activeRoleId),
    [blueprint.userJourneys, activeRoleId]
  );

  const navigateTo = (screenId: string) => {
    if (!screenId || screenId === activeScreenId) return;
    const nextHist = [...navHistory.slice(0, historyIndex + 1), screenId];
    setNavHistory(nextHist);
    setHistoryIndex(nextHist.length - 1);
  };

  const handleRoleSwitch = (roleId: string) => {
    setActiveRoleId(roleId);
    const role = blueprint.userRoles.find((r) => r.id === roleId);
    const target = role?.entryScreenId || blueprint.screens.find((s) => s.roleIds.includes(roleId))?.id;
    if (target) navigateTo(target);
  };

  const notifySim = (msg: string) => {
    setSimNotice(msg);
    window.setTimeout(() => setSimNotice(null), 3200);
  };

  const upsertClientFeedback = (entry: ClientBlueprintFeedbackItemInput) => {
    if (!onClientFeedbackChange) return;
    const next = clientDraftFeedback.filter(
      (item) =>
        !(
          item.targetType === entry.targetType &&
          item.targetId === entry.targetId &&
          item.targetType !== 'new_screen' &&
          item.targetType !== 'new_element'
        )
    );
    onClientFeedbackChange([...next, entry]);
  };

  const getFeedbackForTarget = (
    targetType: 'screen' | 'element',
    targetId: string
  ): BlueprintFeedbackAction | undefined => {
    const draft = clientDraftFeedback.find(
      (f) => f.targetType === targetType && f.targetId === targetId
    );
    if (draft) return draft.clientAction;
    const sub = submittedFeedback.find(
      (f) => f.targetType === targetType && f.targetId === targetId
    );
    return sub?.clientAction;
  };

  const openCustomForm = (
    targetType: 'screen' | 'element' | 'new_screen' | 'new_element',
    action: BlueprintFeedbackAction,
    targetTitle: string,
    targetId?: string,
    screenId?: string
  ) => {
    setCustomTarget({ targetType, action, targetTitle, targetId, screenId });
    setCustomTitle(targetType === 'new_screen' || targetType === 'new_element' ? '' : targetTitle);
    setCustomProposed('');
    setCustomExplanation('');
  };

  const handleSubmitCustomForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customTarget) return;
    const titleVal =
      customTarget.targetType === 'new_screen' || customTarget.targetType === 'new_element'
        ? customTitle.trim()
        : customTarget.targetTitle;
    if (!titleVal) return;

    upsertClientFeedback({
      targetType: customTarget.targetType,
      targetId: customTarget.targetId,
      screenId: customTarget.screenId,
      targetTitle: titleVal,
      clientAction: customTarget.action,
      proposedChange: customProposed.trim() || undefined,
      clientExplanation: customExplanation.trim() || undefined,
      requestedRoleId: activeRoleId || undefined,
      requestedLayoutType:
        customTarget.targetType === 'new_screen' ? customLayout : undefined,
    });
    setCustomTarget(null);
  };

  if (!activeScreen) {
    return (
      <Card padding="lg" className="text-center text-[13.5px] text-[#66708f]">
        {t('blueprint.noScreens')}
      </Card>
    );
  }

  const activeScreenClientAction = getFeedbackForTarget('screen', activeScreen.id);

  return (
    <div className="space-y-4">
      {/* Prototype Toolbar: Roles, Viewport Switcher, Generation Mode Notice */}
      <Card padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="dark">{blueprint.productTypeLabel}</Badge>
            <Badge tone={blueprint.generationMode === 'gemini' ? 'lime' : 'neutral'}>
              <span className="inline-flex items-center gap-1">
                <Sparkles className="h-3 w-3" />
                {blueprint.generationMode === 'gemini'
                  ? t('blueprint.modeGemini')
                  : t('blueprint.modeDeterministic')}
                {' · '}v{blueprint.version}
              </span>
            </Badge>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setViewport('desktop')}
              className={`br-glass-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[12px] font-medium border cursor-pointer ${
                viewport === 'desktop'
                  ? 'bg-[#20254b] text-white border-white/20'
                  : 'bg-white text-[#303653] border-[#d5daf0] hover:bg-white'
              }`}
            >
              <Laptop className="h-3.5 w-3.5" />
              {t('blueprint.desktop')}
            </button>
            <button
              type="button"
              onClick={() => setViewport('mobile')}
              className={`br-glass-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[12px] font-medium border cursor-pointer ${
                viewport === 'mobile'
                  ? 'bg-[#20254b] text-white border-white/20'
                  : 'bg-white text-[#303653] border-[#d5daf0] hover:bg-white'
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" />
              {t('blueprint.mobile')}
            </button>
          </div>
        </div>

        {/* Role Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#e6e9f7]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11.5px] font-semibold uppercase tracking-wider text-[#66708f] mr-1">
              {t('blueprint.userRole')}
            </span>
            {blueprint.userRoles.map((role) => (
              <button
                key={role.id}
                type="button"
                onClick={() => handleRoleSwitch(role.id)}
                className={`br-glass-btn px-3 py-1 rounded-lg text-[12px] font-medium cursor-pointer ${
                  activeRoleId === role.id
                    ? 'bg-[#20254b] text-white font-semibold'
                    : 'bg-white border border-[#d5daf0] text-[#303653] hover:bg-white'
                }`}
              >
                {role.name}
              </button>
            ))}
          </div>

          <div className="text-[11.5px] text-[#66708f] flex items-center gap-1">
            <AlertTriangle className="h-3.5 w-3.5 text-[#B45309]" />
            <span>{blueprint.disclaimer}</span>
          </div>
        </div>

        {/* User Journeys Quick Player */}
        {roleJourneys.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#e6e9f7] text-[12px]">
            <span className="font-semibold text-[#171b3c] inline-flex items-center gap-1">
              <Play className="h-3 w-3 text-[#18A957]" />
              {t('blueprint.journeys')}
            </span>
            {roleJourneys.map((j) => (
              <div key={j.id} className="flex flex-wrap items-center gap-1">
                {j.steps.map((st, idx) => (
                  <React.Fragment key={`${j.id}-${st.screenId}-${idx}`}>
                    <button
                      type="button"
                      onClick={() => navigateTo(st.screenId)}
                      className={`px-2 py-0.5 rounded-lg border text-[11.5px] cursor-pointer transition-colors ${
                        activeScreen.id === st.screenId
                          ? 'bg-[#20254b] text-white border-white/20'
                          : 'bg-white text-[#303653] border-[#d5daf0] hover:border-[#8e82e9]'
                      }`}
                    >
                      {idx + 1}. {st.screenTitle}
                    </button>
                    {idx < j.steps.length - 1 && <span className="text-[#727b99]">→</span>}
                  </React.Fragment>
                ))}
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Main Viewer Split: Screen Navigation + Responsive Device Frame */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Screen Navigation Rail */}
        <Card padding="sm" className="lg:col-span-3 space-y-2">
          <div className="px-2 py-1 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#66708f]">
              {t('blueprint.screensCount', { count: roleScreens.length })}
            </span>
            {viewerRole === 'client' && onClientFeedbackChange && (
              <button
                type="button"
                onClick={() =>
                  openCustomForm('new_screen', 'request_new_screen', t('blueprint.newScreenRequest'))
                }
                className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#171b3c] hover:text-[#171b3c] hover:underline cursor-pointer"
              >
                <Plus className="h-3 w-3" />
                {t('blueprint.addScreen')}
              </button>
            )}
          </div>

          <div className="space-y-1">
            {roleScreens.map((sc) => {
              const clientAct = getFeedbackForTarget('screen', sc.id);
              const isSelected = sc.id === activeScreen.id;
              return (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => navigateTo(sc.id)}
                  className={`w-full text-left px-3 py-2.5 rounded-lg border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-[#20254b] text-white border-white/20'
                      : 'bg-white text-[#171b3c] border-[#e6e9f7] hover:bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-medium truncate">{sc.title}</span>
                    {clientAct ? (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#20254b] text-white font-semibold uppercase">
                        {feedbackActionLabel(clientAct)}
                      </span>
                    ) : (
                      <span
                        className={`h-2 w-2 rounded-full shrink-0 ${
                          sc.expectationStatus === 'confirmed'
                            ? 'bg-[#18A957]'
                            : sc.expectationStatus === 'modified' || sc.expectationStatus === 'suggested'
                            ? 'bg-[#E6A23C]'
                            : sc.expectationStatus === 'rejected'
                            ? 'bg-[#D9534F]'
                            : 'bg-[#b4bce0]'
                        }`}
                      />
                    )}
                  </div>
                  <div
                    className={`text-[11px] mt-0.5 ${
                      isSelected ? 'text-[#b4bce0]' : 'text-[#66708f]'
                    }`}
                  >
                    {layoutTypeLabel(sc.layoutType)} ·{' '}
                    {sc.origin === 'ai_suggested'
                      ? t('blueprint.originAiSuggestionShort')
                      : sc.origin === 'client_requested'
                      ? t('blueprint.originClientRequested')
                      : t('blueprint.originRequirementBacked')}
                  </div>
                </button>
              );
            })}
          </div>
        </Card>

        {/* Browser / Mobile Frame */}
        <div className="lg:col-span-9 space-y-3">
          {/* Browser Chrome + Back/Forward */}
          <div
            className={`mx-auto transition-all duration-200 ${
              viewport === 'mobile' ? 'max-w-[400px]' : 'w-full'
            }`}
          >
            <div className="rounded-t-xl bg-[#eef1ff]/75 border border-b-0 border-[#d5daf0] px-3 py-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={historyIndex <= 0}
                  onClick={() => setHistoryIndex((i) => Math.max(0, i - 1))}
                  className="p-1 rounded-lg hover:bg-white disabled:opacity-40 cursor-pointer text-[#171b3c]"
                  aria-label={t('blueprint.backInPrototype')}
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={historyIndex >= navHistory.length - 1}
                  onClick={() =>
                    setHistoryIndex((i) => Math.min(navHistory.length - 1, i + 1))
                  }
                  className="p-1 rounded-lg hover:bg-white disabled:opacity-40 cursor-pointer text-[#171b3c]"
                  aria-label={t('blueprint.forwardInPrototype')}
                >
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="flex-1 mx-2 px-3 py-1 rounded-lg bg-white border border-[#d5daf0] text-[11.5px] font-mono text-[#66708f] truncate">
                prototype://{projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}/{activeScreen.slug}
              </div>
              <span className="text-[11px] font-medium text-[#66708f]">
                {viewport === 'mobile' ? t('blueprint.mobileViewport') : t('blueprint.desktop')}
              </span>
            </div>

            {simNotice && (
              <div className="bg-[#EAF7F0] border-x border-[#d5daf0] px-4 py-2 text-[12px] font-medium text-[#117A40]">
                {simNotice}
              </div>
            )}

            <PrototypeScreenCanvas
              projectName={projectName}
              screen={activeScreen}
              allScreens={blueprint.screens}
              viewerRole={viewerRole}
              simulatedCartCount={simCartCount}
              selectedCatalogItem={selectedCatalogItem}
              onSelectCatalogItem={setSelectedCatalogItem}
              onAddSimulatedCartItem={() => setSimCartCount((c) => c + 1)}
              onNavigate={navigateTo}
              onNotifySim={notifySim}
              getElementFeedbackAction={(elId) => getFeedbackForTarget('element', elId)}
              onClientElementAction={
                viewerRole === 'client' && onClientFeedbackChange
                  ? (el: BlueprintElement, act) => {
                      if (act === 'confirm') {
                        upsertClientFeedback({
                          targetType: 'element',
                          targetId: el.id,
                          screenId: activeScreen.id,
                          targetTitle: el.label,
                          clientAction: 'confirm',
                        });
                        notifySim(t('blueprint.elementConfirmedNotice', { label: el.label }));
                      } else {
                        openCustomForm('element', act, el.label, el.id, activeScreen.id);
                      }
                    }
                  : undefined
              }
            />
          </div>

          {/* Role-Appropriate Review / Inspection Footer */}
          <Card padding="md" className="space-y-3">
            {viewerRole === 'client' && onClientFeedbackChange ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-[13.5px] font-semibold text-[#171b3c]">
                      {t('blueprint.expectationCheck', { title: activeScreen.title })}
                    </div>
                    <p className="text-[12px] text-[#66708f]">
                      {activeScreen.origin === 'ai_suggested'
                        ? t('blueprint.aiScreenHint')
                        : t('blueprint.screenHint')}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant={activeScreenClientAction === 'confirm' ? 'lime' : 'secondary'}
                      leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                      onClick={() => {
                        upsertClientFeedback({
                          targetType: 'screen',
                          targetId: activeScreen.id,
                          screenId: activeScreen.id,
                          targetTitle: activeScreen.title,
                          clientAction: 'confirm',
                        });
                        notifySim(t('blueprint.screenConfirmedNotice', { title: activeScreen.title }));
                      }}
                    >
                      {t('blueprint.confirmScreen')}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                      onClick={() =>
                        openCustomForm(
                          'screen',
                          'modify',
                          activeScreen.title,
                          activeScreen.id,
                          activeScreen.id
                        )
                      }
                    >
                      {t('blueprint.modifyScreen')}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      leftIcon={<XCircle className="h-3.5 w-3.5 text-[#A83834]" />}
                      onClick={() =>
                        openCustomForm(
                          'screen',
                          'reject',
                          activeScreen.title,
                          activeScreen.id,
                          activeScreen.id
                        )
                      }
                    >
                      {t('blueprint.rejectScreen')}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      leftIcon={<Plus className="h-3.5 w-3.5" />}
                      onClick={() =>
                        openCustomForm(
                          'new_element',
                          'request_new_element',
                          t('blueprint.missingElement'),
                          undefined,
                          activeScreen.id
                        )
                      }
                    >
                      {t('blueprint.requestMissingElement')}
                    </Button>
                  </div>
                </div>

                {/* Inline Client Customization Editor */}
                {customTarget && (
                  <form
                    onSubmit={handleSubmitCustomForm}
                    className="rounded-lg bg-[#eef1ff]/75 border border-[#d5daf0] p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-semibold text-[#171b3c]">
                        {customTarget.action === 'request_new_screen'
                          ? t('blueprint.requestNewScreenTitle')
                          : customTarget.action === 'request_new_element'
                          ? t('blueprint.requestMissingFeatureTitle', { title: activeScreen.title })
                          : customTarget.action === 'reject'
                          ? t('blueprint.rejectTarget', { title: customTarget.targetTitle })
                          : t('blueprint.modifyTarget', { title: customTarget.targetTitle })}
                      </span>
                      <button
                        type="button"
                        onClick={() => setCustomTarget(null)}
                        className="text-[12px] text-[#66708f] hover:text-[#171b3c] cursor-pointer"
                      >
                        {t('common.cancel')}
                      </button>
                    </div>

                    {(customTarget.targetType === 'new_screen' ||
                      customTarget.targetType === 'new_element') && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          type="text"
                          value={customTitle}
                          onChange={(e) => setCustomTitle(e.target.value)}
                          placeholder={
                            customTarget.targetType === 'new_screen'
                              ? t('blueprint.newScreenNamePlaceholder')
                              : t('blueprint.missingFeaturePlaceholder')
                          }
                          className="h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                          required
                        />
                        {customTarget.targetType === 'new_screen' && (
                          <select
                            value={customLayout}
                            onChange={(e) => setCustomLayout(e.target.value as BlueprintLayoutType)}
                            className="h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                          >
                            <option value="dashboard">{t('blueprint.layoutOptionDashboard')}</option>
                            <option value="catalog">{t('blueprint.layoutOptionCatalog')}</option>
                            <option value="detail">{t('blueprint.layoutOptionDetail')}</option>
                            <option value="form">{t('blueprint.layoutOptionForm')}</option>
                            <option value="workflow">{t('blueprint.layoutOptionWorkflow')}</option>
                          </select>
                        )}
                      </div>
                    )}

                    {customTarget.action === 'modify' && (
                      <input
                        type="text"
                        value={customProposed}
                        onChange={(e) => setCustomProposed(e.target.value)}
                        placeholder={t('blueprint.proposedChangePlaceholder')}
                        className="w-full h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                      />
                    )}

                    <textarea
                      rows={2}
                      value={customExplanation}
                      onChange={(e) => setCustomExplanation(e.target.value)}
                      placeholder={t('blueprint.explanationPlaceholder')}
                      className="w-full p-2.5 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                    />

                    <div className="flex justify-end">
                      <Button type="submit" variant="lime" size="sm">
                        {t('blueprint.saveExpectationNote')}
                      </Button>
                    </div>
                  </form>
                )}
              </>
            ) : (
              /* Freelancer Screen Metadata & Quick Edit Controls */
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <OriginBadge origin={activeScreen.origin} viewerRole="freelancer" />
                    <ExpectationStatusBadge status={activeScreen.expectationStatus} />
                    <MutualAgreementBadge
                      clientConfirmed={activeScreen.clientConfirmed}
                      freelancerApproved={activeScreen.freelancerApproved}
                    />
                  </div>
                  {onFreelancerEditScreen && (
                    <Button
                      size="sm"
                      variant="secondary"
                      leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                      onClick={() => {
                        setEditTitle(activeScreen.title);
                        setEditPurpose(activeScreen.purpose);
                        setEditingScreen((v) => !v);
                      }}
                    >
                      {editingScreen ? t('blueprint.closeEditor') : t('blueprint.editScreen')}
                    </Button>
                  )}
                </div>

                {activeScreen.sourceQuote && (
                  <div className="text-[12.5px] text-[#303653]">
                    <strong>{t('blueprint.verifiedSourceQuote')}</strong> &ldquo;{activeScreen.sourceQuote}&rdquo;
                  </div>
                )}

                {editingScreen && onFreelancerEditScreen && (
                  <div className="rounded-lg bg-[#eef1ff]/75 border border-[#d5daf0] p-3.5 space-y-2.5">
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="w-full h-9 px-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                    />
                    <textarea
                      rows={2}
                      value={editPurpose}
                      onChange={(e) => setEditPurpose(e.target.value)}
                      className="w-full p-2.5 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                    />
                    <div className="flex justify-end gap-2">
                      <Button
                        size="sm"
                        variant="lime"
                        onClick={async () => {
                          await onFreelancerEditScreen(activeScreen.id, {
                            title: editTitle.trim(),
                            purpose: editPurpose.trim(),
                          });
                          setEditingScreen(false);
                        }}
                      >
                        {t('blueprint.saveFreelancerEdit')}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
