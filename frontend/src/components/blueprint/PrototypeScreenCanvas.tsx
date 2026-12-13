import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  CreditCard,
  Filter,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
  Edit3,
  Check,
} from 'lucide-react';
import type {
  BlueprintElement,
  BlueprintFeedbackAction,
  BlueprintScreen,
} from '../../types/brief';
import { ExpectationStatusBadge, OriginBadge } from './blueprintBadges';
import { useI18n } from '../../i18n';

interface PrototypeScreenCanvasProps {
  projectName: string;
  screen: BlueprintScreen;
  allScreens: BlueprintScreen[];
  viewerRole: 'freelancer' | 'client';
  simulatedCartCount: number;
  selectedCatalogItem: Record<string, string> | null;
  onSelectCatalogItem: (item: Record<string, string>) => void;
  onAddSimulatedCartItem: () => void;
  onNavigate: (targetScreenId: string) => void;
  onNotifySim: (msg: string) => void;
  getElementFeedbackAction?: (elId: string) => BlueprintFeedbackAction | undefined;
  onClientElementAction?: (
    el: BlueprintElement,
    action: 'confirm' | 'modify' | 'remove_element'
  ) => void;
}

export function PrototypeScreenCanvas({
  projectName,
  screen,
  allScreens,
  viewerRole,
  simulatedCartCount,
  selectedCatalogItem,
  onSelectCatalogItem,
  onAddSimulatedCartItem,
  onNavigate,
  onNotifySim,
  getElementFeedbackAction,
  onClientElementAction,
}: PrototypeScreenCanvasProps) {
  const { t } = useI18n();
  const [searchTerm, setSearchTerm] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('All');
  const [activeTabIdx, setActiveTabIdx] = useState(0);
  const [selectedOptionMap, setSelectedOptionMap] = useState<Record<string, string>>({});
  const [formInputText, setFormInputText] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [activeWorkflowStep, setActiveWorkflowStep] = useState(1);

  const sampleItems = screen.sampleData?.items ?? [];
  const categories = useMemo(() => {
    const cats = new Set<string>(['All']);
    for (const it of sampleItems) {
      if (it.category) cats.add(it.category);
    }
    return Array.from(cats);
  }, [sampleItems]);

  const filteredItems = useMemo(() => {
    return sampleItems.filter((it) => {
      if (activeCategory !== 'All' && it.category !== activeCategory) return false;
      if (!searchTerm.trim()) return true;
      const q = searchTerm.trim().toLowerCase();
      return Object.values(it).some((v) => String(v).toLowerCase().includes(q));
    });
  }, [sampleItems, activeCategory, searchTerm]);

  const findNextScreen = (preferredSlugHints: string[]): string | undefined => {
    for (const hint of preferredSlugHints) {
      const found = allScreens.find(
        (s) => s.id !== screen.id && (s.slug.includes(hint) || s.title.toLowerCase().includes(hint))
      );
      if (found) return found.id;
    }
    const nextIdx = allScreens.findIndex((s) => s.id === screen.id) + 1;
    return allScreens[nextIdx]?.id;
  };

  const renderElementControls = (el: BlueprintElement) => {
    const clientAct = getElementFeedbackAction?.(el.id);
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 mt-2 border-t border-[#e6e9f7]">
        <div className="flex flex-wrap items-center gap-1.5">
          <OriginBadge origin={el.origin} viewerRole={viewerRole} />
          <ExpectationStatusBadge status={el.expectationStatus} />
        </div>
        {viewerRole === 'client' && onClientElementAction && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onClientElementAction(el, 'confirm');
              }}
              className={`px-2 py-0.5 rounded-md text-[11px] font-medium border cursor-pointer transition-colors ${
                clientAct === 'confirm'
                  ? 'bg-[#18A957] text-white border-[#18A957]'
                  : 'bg-white text-[#171b3c] border-[#d5daf0] hover:bg-[#EAF7F0]'
              }`}
            >
              <Check className="h-3 w-3 inline mr-0.5" />
              {t('common.confirm')}
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onClientElementAction(el, 'modify');
              }}
              className={`px-2 py-0.5 rounded-md text-[11px] font-medium border cursor-pointer transition-colors ${
                clientAct === 'modify'
                  ? 'bg-[#20254b] text-white border-[#7769d8]'
                  : 'bg-white text-[#171b3c] border-[#d5daf0] hover:bg-[#eef1ff]/75'
              }`}
            >
              <Edit3 className="h-3 w-3 inline mr-0.5" />
              {t('blueprint.actionModify')}
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onClientElementAction(el, 'remove_element');
              }}
              className={`px-2 py-0.5 rounded-md text-[11px] font-medium border cursor-pointer transition-colors ${
                clientAct === 'remove_element' || clientAct === 'reject'
                  ? 'bg-[#A83834] text-white border-[#A83834]'
                  : 'bg-white text-[#A83834] border-[#F2C6C4] hover:bg-[#FBEEED]'
              }`}
            >
              <Trash2 className="h-3 w-3 inline mr-0.5" />
              {t('common.remove')}
            </button>
          </div>
        )}
      </div>
    );
  };

  const handleSimulatedSubmit = (e: React.FormEvent, targetId?: string | null) => {
    e.preventDefault();
    setFormError(null);
    if (screen.layoutType === 'form' && !formInputText.trim() && Object.keys(selectedOptionMap).length === 0) {
      setFormError(t('blueprint.simValidationError'));
      return;
    }
    const nextId = targetId || findNextScreen(['confirm', 'track', 'pass', 'overview', 'home']);
    onNotifySim(t('blueprint.simActionCompleted'));
    if (nextId) onNavigate(nextId);
  };

  const visibleItem = selectedCatalogItem ?? sampleItems[0];

  return (
    <div className="bg-white rounded-b-xl border border-[#d5daf0] overflow-hidden">
      {/* Simulated App Top Bar inside Canvas */}
      <div className="px-4 sm:px-5 py-3 bg-[#20254b] text-white flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="h-6 w-6 rounded-md bg-[#20254b] text-white font-bold text-[12px] flex items-center justify-center">
            {projectName.slice(0, 1).toUpperCase()}
          </div>
          <span className="text-[13.5px] font-semibold tracking-tight">{projectName}</span>
          <span className="text-[11px] px-1.5 py-0.5 rounded bg-white/12 text-[#b4bce0]">
            {screen.title}
          </span>
        </div>
        <div className="flex items-center gap-2 text-[11.5px]">
          {simulatedCartCount > 0 && (
            <button
              type="button"
              onClick={() => {
                const checkoutId = findNextScreen(['checkout', 'booking', 'confirm']);
                if (checkoutId) onNavigate(checkoutId);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#20254b] text-white font-semibold cursor-pointer"
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              <span>{t('blueprint.simulatedSelection', { count: simulatedCartCount })}</span>
            </button>
          )}
          <span className="text-[#b4bce0] hidden sm:inline">{t('blueprint.simulatedAppPreview')}</span>
        </div>
      </div>

      {/* Screen Purpose + Source Transparency Header */}
      <div className="px-4 sm:px-5 py-3 bg-[#eef1ff]/75 border-b border-[#e6e9f7] flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12.5px] text-[#303653]">{screen.purpose}</p>
        <div className="flex flex-wrap items-center gap-1.5">
          <OriginBadge origin={screen.origin} viewerRole={viewerRole} />
          <ExpectationStatusBadge status={screen.expectationStatus} />
        </div>
      </div>

      {/* Realistic Layout Canvas Body */}
      <div className="p-4 sm:p-6 space-y-5 bg-[#f8f9ff]">
        {/* LANDING / HERO LAYOUT */}
        {screen.layoutType === 'landing' && (
          <div className="space-y-5">
            <div className="rounded-xl br-glass-dark text-white p-5 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-2 max-w-xl">
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-[#c8c4f5]">
                  <Sparkles className="h-3 w-3" />
                  {t('blueprint.interactiveScopePrototype')}
                </span>
                <h3 className="text-[20px] sm:text-[22px] font-semibold leading-snug text-white">
                  {screen.sampleData?.headline || screen.title}
                </h3>
                <p className="text-[13px] text-[#b4bce0]">{screen.purpose}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const target =
                    screen.elements.find((e) => e.targetScreenId)?.targetScreenId ||
                    findNextScreen(['catalog', 'browse', 'list', 'schedule']);
                  if (target) onNavigate(target);
                }}
                className="br-glass-btn inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#20254b] text-white text-[13px] font-semibold shrink-0 cursor-pointer"
              >
                <span>{t('blueprint.exploreMainWorkflow')}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>

            {sampleItems.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {sampleItems.slice(0, 3).map((item, idx) => (
                  <div
                    key={idx}
                    onClick={() => {
                      onSelectCatalogItem(item);
                      const detailId = findNextScreen(['detail', 'catalog', 'schedule']);
                      if (detailId) onNavigate(detailId);
                    }}
                    className="rounded-lg bg-white border border-[#d5daf0] p-4 hover:border-[#8e82e9] transition-colors cursor-pointer space-y-1"
                  >
                    <div className="text-[13.5px] font-semibold text-[#171b3c]">{item.title}</div>
                    {item.subtitle && <div className="text-[12px] text-[#66708f]">{item.subtitle}</div>}
                    <div className="pt-2 flex items-center justify-between text-[12px] font-medium">
                      <span className="text-[#171b3c]">{item.status || item.price || t('blueprint.fallbackPreview')}</span>
                      <span className="text-[#171b3c]">{t('blueprint.openArrow')}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* CATALOG / LISTING LAYOUT */}
        {screen.layoutType === 'catalog' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-2.5 sm:items-center justify-between">
              <div className="relative flex-1 max-w-md">
                <Search className="h-3.5 w-3.5 text-[#66708f] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder={t('blueprint.searchSimulatedItems')}
                  className="w-full h-9 pl-8 pr-3 rounded-lg bg-white border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Filter className="h-3.5 w-3.5 text-[#66708f] mr-1" />
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setActiveCategory(cat)}
                    className={`px-2.5 py-1 rounded-lg text-[12px] font-medium cursor-pointer transition-colors ${
                      activeCategory === cat
                        ? 'bg-[#20254b] text-white'
                        : 'bg-white border border-[#d5daf0] text-[#303653] hover:border-[#8e82e9]'
                    }`}
                  >
                    {cat === 'All' ? t('common.all') : cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {filteredItems.map((item, idx) => (
                <div
                  key={item.id || idx}
                  className="rounded-lg bg-white border border-[#d5daf0] p-4 flex flex-col justify-between gap-3 hover:border-[#8e82e9] transition-colors"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-[#66708f]">
                        {item.category || t('blueprint.fallbackSample')}
                      </span>
                      <span className="text-[11px] px-2 py-0.5 rounded bg-[#EAF7F0] text-[#117A40] font-medium">
                        {item.stock || t('blueprint.fallbackAvailable')}
                      </span>
                    </div>
                    <h4 className="text-[14px] font-semibold text-[#171b3c] mt-1.5">{item.title}</h4>
                    {item.subtitle && <p className="text-[12px] text-[#66708f] mt-0.5">{item.subtitle}</p>}
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-[#e6e9f7]">
                    <span className="text-[13.5px] font-semibold text-[#171b3c]">{item.price || '—'}</span>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectCatalogItem(item);
                        const detailId =
                          screen.elements.find((e) => e.targetScreenId)?.targetScreenId ||
                          findNextScreen(['detail', 'booking', 'form']);
                        if (detailId) onNavigate(detailId);
                      }}
                      className="br-glass-btn px-3 py-1 rounded-lg bg-[#20254b] text-white text-[12px] font-semibold cursor-pointer"
                    >
                      {t('common.viewDetails')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* DETAIL LAYOUT */}
        {screen.layoutType === 'detail' && (
          <div className="rounded-lg bg-white border border-[#d5daf0] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#66708f]">
                  {t('blueprint.simulatedItemDetail')}
                </span>
                <h3 className="text-[19px] font-semibold text-[#171b3c] mt-1">
                  {visibleItem?.title || screen.title}
                </h3>
                <p className="text-[13px] text-[#66708f] mt-1">
                  {visibleItem?.subtitle || screen.purpose}
                </p>
              </div>
              <div className="text-right">
                <div className="text-[18px] font-semibold text-[#171b3c]">
                  {visibleItem?.price || visibleItem?.status || t('common.statusReady')}
                </div>
                <div className="text-[11.5px] text-[#18A957]">{visibleItem?.stock || t('blueprint.fallbackInPrototype')}</div>
              </div>
            </div>

            <div className="flex gap-2 border-b border-[#e6e9f7] pb-2">
              {[t('blueprint.tabOverviewOptions'), t('blueprint.tabHistoryActivity')].map((tabLabel, i) => (
                <button
                  key={tabLabel}
                  type="button"
                  onClick={() => setActiveTabIdx(i)}
                  className={`px-3 py-1 rounded-lg text-[12.5px] font-medium cursor-pointer ${
                    activeTabIdx === i
                      ? 'bg-[#20254b] text-white'
                      : 'text-[#66708f] hover:bg-[#eef1ff]/75'
                  }`}
                >
                  {tabLabel}
                </button>
              ))}
            </div>

            {activeTabIdx === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="text-[13px] text-[#303653]">
                  {t('blueprint.selectOptionsHint')}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onAddSimulatedCartItem();
                    onNotifySim(t('blueprint.addedToSelection', { title: visibleItem?.title || screen.title }));
                    const nextId =
                      screen.elements.find((e) => e.targetScreenId)?.targetScreenId ||
                      findNextScreen(['checkout', 'booking', 'form']);
                    if (nextId) onNavigate(nextId);
                  }}
                  className="br-glass-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#20254b] text-white text-[13px] font-semibold cursor-pointer"
                >
                  <span>{t('blueprint.selectAndContinue')}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div className="rounded-lg bg-[#eef1ff]/75 border border-[#e6e9f7] p-3 text-[12.5px] text-[#66708f]">
                {t('blueprint.simulatedPastActivity')}
              </div>
            )}
          </div>
        )}

        {/* FORM / BOOKING / CHECKOUT LAYOUT */}
        {(screen.layoutType === 'form' ||
          screen.layoutType === 'booking' ||
          screen.layoutType === 'checkout') && (
          <form
            onSubmit={(e) =>
              handleSimulatedSubmit(
                e,
                screen.elements.find((el) => el.targetScreenId)?.targetScreenId
              )
            }
            className="rounded-lg bg-white border border-[#d5daf0] p-5 space-y-4 max-w-2xl"
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#e6e9f7]">
              <div className="flex items-center gap-2 text-[15px] font-semibold text-[#171b3c]">
                <CreditCard className="h-4 w-4 text-[#171b3c]" />
                <span>{t('blueprint.simulatedInputTitle', { title: screen.title })}</span>
              </div>
              <span className="text-[11px] px-2 py-0.5 rounded bg-[#FFFBEB] text-[#92400E] font-medium">
                {t('blueprint.sandboxOnly')}
              </span>
            </div>

            {formError && (
              <div className="rounded-lg bg-[#FBEEED] border border-[#F2C6C4] px-3 py-2 text-[12.5px] text-[#A83834]">
                {formError}
              </div>
            )}

            {screen.elements
              .filter((el) => el.elementType === 'form_field')
              .map((el) => (
                <div key={el.id} className="space-y-1.5">
                  <label className="block text-[12.5px] font-semibold text-[#171b3c]">
                    {el.label}
                  </label>
                  {el.options.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {el.options.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() =>
                            setSelectedOptionMap((prev) => ({ ...prev, [el.id]: opt }))
                          }
                          className={`px-3 py-1.5 rounded-lg text-[12.5px] border cursor-pointer transition-colors ${
                            selectedOptionMap[el.id] === opt
                              ? 'bg-[#20254b] text-white border-white/20'
                              : 'bg-[#eef1ff]/75 text-[#171b3c] border-[#d5daf0] hover:border-[#8e82e9]'
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              ))}

            <div>
              <label className="block text-[12.5px] font-semibold text-[#171b3c] mb-1">
                {t('blueprint.notesInstructions')}
              </label>
              <input
                type="text"
                value={formInputText}
                onChange={(e) => setFormInputText(e.target.value)}
                placeholder={t('blueprint.notesPlaceholder')}
                className="w-full h-9 px-3 rounded-lg bg-[#eef1ff]/75 border border-[#d5daf0] text-[13px] text-[#171b3c] focus:outline-none focus:bg-white focus:border-[#7769d8] focus:shadow-[0_0_0_3px_rgba(119,105,216,0.14)]"
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-[11.5px] text-[#66708f]">
                {t('blueprint.noRealPayments')}
              </span>
              <button
                type="submit"
                className="br-glass-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#20254b] text-white text-[13px] font-semibold cursor-pointer"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>{t('blueprint.submitSimulatedFlow')}</span>
              </button>
            </div>
          </form>
        )}

        {/* DASHBOARD / SETTINGS LAYOUT */}
        {(screen.layoutType === 'dashboard' || screen.layoutType === 'settings') && (
          <div className="space-y-4">
            {screen.sampleData?.metrics && screen.sampleData.metrics.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {screen.sampleData.metrics.map((m, idx) => (
                  <div key={idx} className="rounded-lg bg-white border border-[#d5daf0] p-4">
                    <div className="text-[11.5px] text-[#66708f]">{t('blueprint.metricSimulated', { label: m.label })}</div>
                    <div className="text-[22px] font-semibold text-[#171b3c] mt-1">{m.value}</div>
                  </div>
                ))}
              </div>
            )}
            {sampleItems.length > 0 && (
              <div className="rounded-lg bg-white border border-[#d5daf0] overflow-hidden">
                <div className="px-4 py-2.5 bg-[#eef1ff]/75 border-b border-[#e6e9f7] text-[12px] font-semibold text-[#171b3c]">
                  {t('blueprint.simulatedOperationalRecords')}
                </div>
                <div className="divide-y divide-[#e6e9f7]">
                  {sampleItems.map((it, idx) => (
                    <div
                      key={idx}
                      className="px-4 py-3 flex items-center justify-between gap-3 text-[13px]"
                    >
                      <div>
                        <div className="font-medium text-[#171b3c]">{it.title}</div>
                        {it.subtitle && <div className="text-[12px] text-[#66708f]">{it.subtitle}</div>}
                      </div>
                      <span className="px-2 py-0.5 rounded bg-[#eef1ff]/75 text-[11.5px] font-medium text-[#171b3c]">
                        {it.status || it.stock || it.price || t('common.statusActive')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* WORKFLOW / TRACKING LAYOUT */}
        {screen.layoutType === 'workflow' && (
          <div className="rounded-lg bg-white border border-[#d5daf0] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[15px] font-semibold text-[#171b3c]">{screen.title}</h3>
              <span className="text-[11.5px] text-[#66708f]">{t('blueprint.clickStageToSimulate')}</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(screen.sampleData?.steps ?? [
                t('blueprint.stepInitiated'),
                t('common.statusInProgress'),
                t('common.statusReady'),
                t('common.statusCompleted'),
              ]).map(
                (stepLabel, idx) => (
                  <button
                    key={stepLabel}
                    type="button"
                    onClick={() => {
                      setActiveWorkflowStep(idx);
                      onNotifySim(t('blueprint.workflowStageChanged', { stage: stepLabel }));
                    }}
                    className={`p-3 rounded-lg border text-left transition-all cursor-pointer ${
                      idx <= activeWorkflowStep
                        ? 'bg-[#20254b] text-white border-white/20'
                        : 'bg-[#eef1ff]/75 text-[#66708f] border-[#d5daf0]'
                    }`}
                  >
                    <div className="text-[10.5px] opacity-75">{t('blueprint.stageNumber', { number: idx + 1 })}</div>
                    <div className="text-[12.5px] font-semibold mt-0.5">{stepLabel}</div>
                  </button>
                )
              )}
            </div>
          </div>
        )}

        {/* Screen Interactive Elements Inspector & Source Controls */}
        <div className="space-y-2.5 pt-2 border-t border-[#e6e9f7]">
          <div className="text-[11.5px] font-semibold uppercase tracking-wider text-[#66708f]">
            {t('blueprint.componentsOnScreen', { count: screen.elements.length })}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {screen.elements.map((el) => (
              <div
                key={el.id}
                className={`rounded-lg border p-3.5 bg-white transition-colors ${
                  el.expectationStatus === 'rejected'
                    ? 'border-[#F2C6C4] bg-[#FBEEED]/40 opacity-75'
                    : 'border-[#d5daf0]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[13px] font-semibold text-[#171b3c]">{el.label}</div>
                    <p className="text-[12px] text-[#66708f] mt-0.5">{el.description}</p>
                    {el.sourceQuote && (
                      <p className="text-[11px] text-[#117A40] mt-1 italic">
                        {t('blueprint.evidence')} &ldquo;{el.sourceQuote}&rdquo;
                      </p>
                    )}
                    {el.confidenceNote && el.origin === 'ai_suggested' && (
                      <p className="text-[11px] text-[#92400E] mt-1">{el.confidenceNote}</p>
                    )}
                  </div>
                  {el.targetScreenId && (
                    <button
                      type="button"
                      onClick={() => onNavigate(el.targetScreenId!)}
                      className="px-2.5 py-1 rounded-lg bg-[#eef1ff]/75 hover:bg-[#20254b] hover:text-white text-[11.5px] font-semibold text-[#171b3c] shrink-0 transition-colors cursor-pointer"
                    >
                      {t('blueprint.navigateArrow')}
                    </button>
                  )}
                </div>
                {renderElementControls(el)}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
