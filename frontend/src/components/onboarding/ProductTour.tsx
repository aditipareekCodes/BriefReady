import React, { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, Compass, Sparkles, X } from 'lucide-react';
import { GlassSpeechCallout, type CalloutPlacement } from './GlassSpeechCallout';
import { useI18n, type TranslationKey } from '../../i18n';

export interface TourStepDefinition {
  id: string;
  sectionLabelKey: TranslationKey;
  headingKey: TranslationKey;
  descriptionKey: TranslationKey;
  exampleKey?: TranslationKey;
  targetSelectors: string[];
  preferredPlacement?: CalloutPlacement;
  requiresSidebar?: boolean;
}

const PRODUCT_TOUR_STEPS: TourStepDefinition[] = [
  {
    id: 'dashboard',
    sectionLabelKey: 'onboarding.dashboardSection',
    headingKey: 'onboarding.dashboardHeading',
    descriptionKey: 'onboarding.dashboardDescription',
    targetSelectors: ['[data-tour="dashboard"]'],
    preferredPlacement: 'right',
    requiresSidebar: true,
  },
  {
    id: 'my-projects',
    sectionLabelKey: 'onboarding.myProjectsSection',
    headingKey: 'onboarding.myProjectsHeading',
    descriptionKey: 'onboarding.myProjectsDescription',
    targetSelectors: ['[data-tour="my-projects"]'],
    preferredPlacement: 'right',
    requiresSidebar: true,
  },
  {
    id: 'new-project',
    sectionLabelKey: 'onboarding.newProjectSection',
    headingKey: 'onboarding.newProjectHeading',
    descriptionKey: 'onboarding.newProjectDescription',
    targetSelectors: ['[data-tour="new-project"]'],
    preferredPlacement: 'right',
    requiresSidebar: true,
  },
  {
    id: 'project-insights',
    sectionLabelKey: 'onboarding.projectInsightsSection',
    headingKey: 'onboarding.projectInsightsHeading',
    descriptionKey: 'onboarding.projectInsightsDescription',
    targetSelectors: ['[data-tour="project-insights"]'],
    preferredPlacement: 'right',
    requiresSidebar: true,
  },
  {
    id: 'requirement-sources',
    sectionLabelKey: 'onboarding.requirementSourcesSection',
    headingKey: 'onboarding.requirementSourcesHeading',
    descriptionKey: 'onboarding.requirementSourcesDescription',
    targetSelectors: ['[data-tour="requirement-sources"]'],
    preferredPlacement: 'right',
    requiresSidebar: true,
  },
  {
    id: 'open-decisions',
    sectionLabelKey: 'onboarding.openDecisionsSection',
    headingKey: 'onboarding.openDecisionsHeading',
    descriptionKey: 'onboarding.openDecisionsDescription',
    exampleKey: 'onboarding.openDecisionsExample',
    targetSelectors: ['[data-tour="open-decisions"]'],
    preferredPlacement: 'right',
    requiresSidebar: true,
  },
  {
    id: 'questions-for-client',
    sectionLabelKey: 'onboarding.questionsForClientSection',
    headingKey: 'onboarding.questionsForClientHeading',
    descriptionKey: 'onboarding.questionsForClientDescription',
    targetSelectors: ['[data-tour="questions-for-client"]'],
    preferredPlacement: 'right',
    requiresSidebar: true,
  },
  {
    id: 'client-sharing',
    sectionLabelKey: 'onboarding.clientSharingSection',
    headingKey: 'onboarding.clientSharingHeading',
    descriptionKey: 'onboarding.clientSharingDescription',
    targetSelectors: [
      '[data-tour="client-invitations"]',
      '[data-tour="client-responses"]',
    ],
    preferredPlacement: 'right',
    requiresSidebar: true,
  },
  {
    id: 'client-memory',
    sectionLabelKey: 'onboarding.clientMemorySection',
    headingKey: 'onboarding.clientMemoryHeading',
    descriptionKey: 'onboarding.clientMemoryDescription',
    targetSelectors: ['[data-tour="client-memory"]'],
    preferredPlacement: 'right',
    requiresSidebar: true,
  },
  {
    id: 'meetings',
    sectionLabelKey: 'onboarding.meetingsSection',
    headingKey: 'onboarding.meetingsHeading',
    descriptionKey: 'onboarding.meetingsDescription',
    targetSelectors: ['[data-tour="meetings"]'],
    preferredPlacement: 'right',
    requiresSidebar: true,
  },
  {
    id: 'clarification-tracker',
    sectionLabelKey: 'onboarding.clarificationTrackerSection',
    headingKey: 'onboarding.clarificationTrackerHeading',
    descriptionKey: 'onboarding.clarificationTrackerDescription',
    targetSelectors: ['[data-tour="clarification-tracker"]'],
    preferredPlacement: 'right',
    requiresSidebar: true,
  },
  {
    id: 'change-tracker',
    sectionLabelKey: 'onboarding.changeTrackerSection',
    headingKey: 'onboarding.changeTrackerHeading',
    descriptionKey: 'onboarding.changeTrackerDescription',
    targetSelectors: ['[data-tour="change-tracker"]'],
    preferredPlacement: 'right',
    requiresSidebar: true,
  },
  {
    id: 'scope-priorities',
    sectionLabelKey: 'onboarding.scopePrioritiesSection',
    headingKey: 'onboarding.scopePrioritiesHeading',
    descriptionKey: 'onboarding.scopePrioritiesDescription',
    targetSelectors: ['[data-tour="scope-priorities"]'],
    preferredPlacement: 'right',
    requiresSidebar: true,
  },
  {
    id: 'design-alignment',
    sectionLabelKey: 'onboarding.designAlignmentSection',
    headingKey: 'onboarding.designAlignmentHeading',
    descriptionKey: 'onboarding.designAlignmentDescription',
    targetSelectors: ['[data-tour="design-alignment"]'],
    preferredPlacement: 'right',
    requiresSidebar: true,
  },
  {
    id: 'project-readiness',
    sectionLabelKey: 'onboarding.projectReadinessSection',
    headingKey: 'onboarding.projectReadinessHeading',
    descriptionKey: 'onboarding.projectReadinessDescription',
    targetSelectors: ['[data-tour="project-readiness"]'],
    preferredPlacement: 'right',
    requiresSidebar: true,
  },
  {
    id: 'final-brief',
    sectionLabelKey: 'onboarding.finalBriefSection',
    headingKey: 'onboarding.finalBriefHeading',
    descriptionKey: 'onboarding.finalBriefDescription',
    targetSelectors: ['[data-tour="final-project-brief"]'],
    preferredPlacement: 'right',
    requiresSidebar: true,
  },
  {
    id: 'settings',
    sectionLabelKey: 'onboarding.settingsSection',
    headingKey: 'onboarding.settingsHeading',
    descriptionKey: 'onboarding.settingsDescription',
    targetSelectors: ['[data-tour="settings"]'],
    preferredPlacement: 'right',
    requiresSidebar: true,
  },
];

interface HighlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface ProductTourProps {
  open: boolean;
  onComplete: (nextAction: 'create_project' | 'explore') => Promise<void> | void;
  onDismiss: () => Promise<void> | void;
  onRequireMobileSidebar?: (open: boolean) => void;
}

function measureVisibleTarget(selectors: string[]): HighlightRect | null {
  let minTop = Infinity;
  let minLeft = Infinity;
  let maxBottom = -Infinity;
  let maxRight = -Infinity;
  let found = 0;

  for (const selector of selectors) {
    const candidates = Array.from(document.querySelectorAll(selector));
    for (const el of candidates) {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        minTop = Math.min(minTop, rect.top);
        minLeft = Math.min(minLeft, rect.left);
        maxBottom = Math.max(maxBottom, rect.bottom);
        maxRight = Math.max(maxRight, rect.right);
        found += 1;
        break;
      }
    }
  }

  if (found === 0 || !Number.isFinite(minTop)) return null;
  const pad = 6;
  return {
    top: Math.max(4, minTop - pad),
    left: Math.max(4, minLeft - pad),
    width: maxRight - minLeft + pad * 2,
    height: maxBottom - minTop + pad * 2,
  };
}

function scrollFirstVisibleTarget(selectors: string[]) {
  for (const selector of selectors) {
    const candidates = Array.from(document.querySelectorAll(selector));
    for (const el of candidates) {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        return;
      }
    }
  }
}

export const ProductTour: React.FC<ProductTourProps> = (props) => {
  if (!props.open) return null;
  return <ProductTourInner {...props} />;
};

const ProductTourInner: React.FC<ProductTourProps> = ({
  onComplete,
  onDismiss,
  onRequireMobileSidebar,
}) => {
  const { t } = useI18n();
  const [stepIndex, setStepIndex] = useState(0);
  const [showCompletionPanel, setShowCompletionPanel] = useState(false);
  const [targetRect, setTargetRect] = useState<HighlightRect | null>(null);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));
  const [isSaving, setIsSaving] = useState(false);

  const currentStep = PRODUCT_TOUR_STEPS[stepIndex] ?? PRODUCT_TOUR_STEPS[0];
  const isMobile = viewport.width < 1024;

  // Manage mobile sidebar visibility when highlighting sidebar items
  useEffect(() => {
    if (!onRequireMobileSidebar) return;
    if (showCompletionPanel) {
      onRequireMobileSidebar(false);
      return;
    }
    if (isMobile) {
      onRequireMobileSidebar(Boolean(currentStep.requiresSidebar));
    }
  }, [showCompletionPanel, isMobile, currentStep, onRequireMobileSidebar]);

  const recomputeRect = useCallback(() => {
    if (showCompletionPanel) {
      setTargetRect(null);
      return;
    }
    setViewport({
      width: window.innerWidth,
      height: window.innerHeight,
    });
    const rect = measureVisibleTarget(currentStep.targetSelectors);
    setTargetRect(rect);
  }, [showCompletionPanel, currentStep]);

  useLayoutEffect(() => {
    if (showCompletionPanel) return;

    const timer = window.setTimeout(() => {
      scrollFirstVisibleTarget(currentStep.targetSelectors);
      recomputeRect();
    }, 90);

    const settleTimer = window.setTimeout(recomputeRect, 280);

    window.addEventListener('resize', recomputeRect);
    window.addEventListener('scroll', recomputeRect, true);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(settleTimer);
      window.removeEventListener('resize', recomputeRect);
      window.removeEventListener('scroll', recomputeRect, true);
    };
  }, [showCompletionPanel, currentStep, recomputeRect]);

  const handleDismiss = useCallback(async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      onRequireMobileSidebar?.(false);
      await onDismiss();
    } finally {
      setIsSaving(false);
    }
  }, [isSaving, onDismiss, onRequireMobileSidebar]);

  const handleFinishAction = useCallback(
    async (action: 'create_project' | 'explore') => {
      if (isSaving) return;
      setIsSaving(true);
      try {
        onRequireMobileSidebar?.(false);
        await onComplete(action);
      } finally {
        setIsSaving(false);
      }
    },
    [isSaving, onComplete, onRequireMobileSidebar]
  );

  // Keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        void handleDismiss();
      } else if (!showCompletionPanel && e.key === 'ArrowRight') {
        if (stepIndex < PRODUCT_TOUR_STEPS.length - 1) {
          setStepIndex((i) => i + 1);
        } else {
          setShowCompletionPanel(true);
        }
      } else if (!showCompletionPanel && e.key === 'ArrowLeft' && stepIndex > 0) {
        setStepIndex((i) => i - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showCompletionPanel, stepIndex, handleDismiss]);

  const calloutLayout = useMemo<{
    placement: CalloutPlacement;
    style: React.CSSProperties;
    tailOffsetPx: number;
  }>(() => {
    if (isMobile) {
      return {
        placement: 'center',
        style: {},
        tailOffsetPx: 28,
      };
    }

    const cardWidth = 324;
    const estimatedCardHeight = currentStep.exampleKey ? 236 : 192;
    const gap = 20;
    const margin = 16;

    if (!targetRect) {
      return {
        placement: 'center',
        style: {
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
        },
        tailOffsetPx: 28,
      };
    }

    const targetCenterY = targetRect.top + targetRect.height / 2;
    const targetCenterX = targetRect.left + targetRect.width / 2;
    // Always clear the entire 248px sidebar cleanly when highlighting sidebar items
    const sidebarRightBound = currentStep.requiresSidebar
      ? Math.max(targetRect.left + targetRect.width, 252)
      : targetRect.left + targetRect.width;
    const spaceRight = viewport.width - sidebarRightBound - gap - margin;
    const spaceAbove = targetRect.top - gap - margin;
    const spaceBelow = viewport.height - (targetRect.top + targetRect.height) - gap - margin;

    if (spaceRight >= cardWidth) {
      const left = sidebarRightBound + gap;
      const top = Math.min(
        Math.max(margin, targetCenterY - estimatedCardHeight * 0.45),
        viewport.height - estimatedCardHeight - margin
      );
      const tailOffsetPx = Math.min(
        Math.max(24, targetCenterY - top),
        estimatedCardHeight - 24
      );
      return {
        placement: 'right',
        style: { top: `${top}px`, left: `${left}px` },
        tailOffsetPx,
      };
    }

    if (spaceAbove >= estimatedCardHeight) {
      const left = Math.min(
        Math.max(margin, targetCenterX - cardWidth / 2),
        viewport.width - cardWidth - margin
      );
      const top = Math.max(margin, targetRect.top - estimatedCardHeight - gap);
      const tailOffsetPx = Math.min(
        Math.max(28, targetCenterX - left),
        cardWidth - 28
      );
      return {
        placement: 'top',
        style: { top: `${top}px`, left: `${left}px` },
        tailOffsetPx,
      };
    }

    if (spaceBelow >= estimatedCardHeight) {
      const left = Math.min(
        Math.max(margin, targetCenterX - cardWidth / 2),
        viewport.width - cardWidth - margin
      );
      const top = targetRect.top + targetRect.height + gap;
      const tailOffsetPx = Math.min(
        Math.max(28, targetCenterX - left),
        cardWidth - 28
      );
      return {
        placement: 'bottom',
        style: { top: `${top}px`, left: `${left}px` },
        tailOffsetPx,
      };
    }

    return {
      placement: 'center',
      style: {
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
      },
      tailOffsetPx: 28,
    };
  }, [isMobile, targetRect, viewport, currentStep]);

  return (
    <div className="fixed inset-0 z-[110] pointer-events-auto">
      {/* Subtle dimmed overlay with clean cutout around highlighted UI element */}
      {targetRect && !showCompletionPanel ? (
        <div
          aria-hidden="true"
          className="fixed rounded-lg pointer-events-none transition-all duration-300 ease-out ring-2 ring-white/95 shadow-[0_0_0_9999px_rgba(12,10,8,0.45),0_0_0_3px_rgba(228,242,34,0.9)]"
          style={{
            top: `${targetRect.top}px`,
            left: `${targetRect.left}px`,
            width: `${targetRect.width}px`,
            height: `${targetRect.height}px`,
          }}
        />
      ) : (
        <div
          aria-hidden="true"
          className="fixed inset-0 bg-[#121634]/38 backdrop-blur-[2px] transition-opacity duration-300"
        />
      )}

      {/* Interactive blocker beneath callout so underlying clicks don't accidentally navigate */}
      <div
        aria-hidden="true"
        className="fixed inset-0"
        onClick={(e) => e.stopPropagation()}
      />

      {showCompletionPanel ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="briefready-tour-complete-heading"
          className="fixed left-1/2 top-1/2 z-[120] w-[400px] max-w-[calc(100vw-24px)] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-[26px] border border-[#E5E2DF] p-7 text-center text-[#0C0A08]"
          style={{
            background:
              'linear-gradient(135deg, rgba(255, 255, 255, 0.54) 0%, rgba(235, 243, 255, 0.42) 50%, rgba(224, 224, 255, 0.40) 100%)',
            backdropFilter: 'blur(28px) saturate(195%)',
            WebkitBackdropFilter: 'blur(28px) saturate(195%)',
          }}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[inherit]"
            style={{
              background:
                'linear-gradient(122deg, rgba(255, 255, 255, 0.56) 0%, rgba(255, 255, 255, 0.14) 30%, rgba(255, 255, 255, 0) 56%, rgba(222, 232, 255, 0.22) 100%)',
            }}
          />
          <button
            type="button"
            onClick={() => void handleFinishAction('explore')}
            disabled={isSaving}
            aria-label={t('common.close')}
            className="absolute right-4 top-4 z-20 inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-[#F4F2F0] hover:text-[#0C0A08] transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="relative z-10">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-[#EEECE8] border border-[#E5E2DF] text-[#0C0A08] shadow-xs">
              <CheckCircle2 className="h-6 w-6" />
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-md bg-white border border-indigo-200/70 px-2.5 py-0.5 text-[11px] font-semibold text-[#0C0A08] mb-3">
              <Sparkles className="h-3 w-3" />
              <span>{t('onboarding.tourComplete')}</span>
            </div>

            <h2
              id="briefready-tour-complete-heading"
              className="text-xl font-bold tracking-tight text-[#0C0A08]"
            >
              {t('onboarding.readyHeading')}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#0C0A08]">
              {t('onboarding.readyDescription')}
            </p>

            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleFinishAction('create_project')}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#1A1919] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#232959] transition-colors cursor-pointer disabled:opacity-60"
              >
                <span>{t('onboarding.createFirstProject')}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleFinishAction('explore')}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#E5E2DF] bg-white px-4 py-2.5 text-sm font-semibold text-[#0C0A08] hover:bg-[#F4F2F0] transition-colors cursor-pointer disabled:opacity-60"
              >
                <Compass className="h-4 w-4 text-[#0C0A08]" />
                <span>{t('onboarding.exploreDashboard')}</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <GlassSpeechCallout
          stepNumber={stepIndex + 1}
          totalSteps={PRODUCT_TOUR_STEPS.length}
          sectionLabel={t(currentStep.sectionLabelKey)}
          heading={t(currentStep.headingKey)}
          description={t(currentStep.descriptionKey)}
          example={currentStep.exampleKey ? t(currentStep.exampleKey) : undefined}
          placement={calloutLayout.placement}
          tailOffsetPx={calloutLayout.tailOffsetPx}
          positionStyle={calloutLayout.style}
          isMobileSheet={isMobile}
          canGoBack={stepIndex > 0}
          isLastStep={stepIndex === PRODUCT_TOUR_STEPS.length - 1}
          isSaving={isSaving}
          onBack={() => setStepIndex((i) => Math.max(0, i - 1))}
          onNext={() => {
            if (stepIndex < PRODUCT_TOUR_STEPS.length - 1) {
              setStepIndex((i) => i + 1);
            } else {
              setShowCompletionPanel(true);
            }
          }}
          onSkip={() => void handleDismiss()}
          onClose={() => void handleDismiss()}
        />
      )}
    </div>
  );
};
