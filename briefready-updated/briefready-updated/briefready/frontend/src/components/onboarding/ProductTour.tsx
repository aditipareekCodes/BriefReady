import React, { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, Compass, Sparkles, X } from 'lucide-react';
import { GlassSpeechCallout, type CalloutPlacement } from './GlassSpeechCallout';

export interface TourStepDefinition {
  id: string;
  sectionLabel: string;
  heading: string;
  description: string;
  example?: string;
  targetSelectors: string[];
  preferredPlacement?: CalloutPlacement;
  requiresSidebar?: boolean;
}

const PRODUCT_TOUR_STEPS: TourStepDefinition[] = [
  {
    id: 'dashboard',
    sectionLabel: 'Dashboard',
    heading: "Let's get your project ready before you build.",
    description:
      'Your starting hub to see active projects, readiness scores, and open questions at a glance.',
    targetSelectors: ['[data-tour="dashboard"]'],
    preferredPlacement: 'right',
    requiresSidebar: true,
  },
  {
    id: 'my-projects',
    sectionLabel: 'My Projects',
    heading: 'View and switch between client projects.',
    description:
      'All of your client projects live here so you can check progress and readiness anytime.',
    targetSelectors: ['[data-tour="my-projects"]'],
    preferredPlacement: 'right',
    requiresSidebar: true,
  },
  {
    id: 'new-project',
    sectionLabel: '1 · Capture Request',
    heading: 'Start a project from client notes.',
    description:
      'Paste messy emails, chats, or call notes here to organize requirements right away.',
    targetSelectors: ['[data-tour="new-project"]'],
    preferredPlacement: 'right',
    requiresSidebar: true,
  },
  {
    id: 'project-insights',
    sectionLabel: '2 · Review Insights',
    heading: 'See what is clear and what is missing.',
    description:
      'Quickly spot confirmed requirements, unclear notes, missing details, and conflicting requests.',
    targetSelectors: ['[data-tour="project-insights"]'],
    preferredPlacement: 'right',
    requiresSidebar: true,
  },
  {
    id: 'requirement-sources',
    sectionLabel: '3 · Verify Sources',
    heading: 'Check original client messages.',
    description:
      'See the exact client quote supporting each requirement so nothing is guessed.',
    targetSelectors: ['[data-tour="requirement-sources"]'],
    preferredPlacement: 'right',
    requiresSidebar: true,
  },
  {
    id: 'open-decisions',
    sectionLabel: '4 · Spot Open Decisions',
    heading: 'Catch unanswered choices early.',
    description:
      'Confirm missing details with your client before design or development begins.',
    example:
      'The client asked for payments, but did not say which payment methods are needed.',
    targetSelectors: ['[data-tour="open-decisions"]'],
    preferredPlacement: 'right',
    requiresSidebar: true,
  },
  {
    id: 'questions-for-client',
    sectionLabel: '5 · Prepare Questions',
    heading: 'Turn gaps into clear client questions.',
    description:
      'Review and edit the prioritized questions you want your client to answer.',
    targetSelectors: ['[data-tour="questions-for-client"]'],
    preferredPlacement: 'right',
    requiresSidebar: true,
  },
  {
    id: 'client-sharing',
    sectionLabel: '6 · Send & Collect Replies',
    heading: 'Share a private link and view answers.',
    description:
      'Invite clients in Client Invitations and read their submitted replies in Client Responses.',
    targetSelectors: [
      '[data-tour="client-invitations"]',
      '[data-tour="client-responses"]',
    ],
    preferredPlacement: 'right',
    requiresSidebar: true,
  },
  {
    id: 'client-memory',
    sectionLabel: 'Client Memory',
    heading: 'Reuse approved preferences for returning clients.',
    description:
      'Store approved tech stacks or design rules per client and review suggestions before applying.',
    targetSelectors: ['[data-tour="client-memory"]'],
    preferredPlacement: 'right',
    requiresSidebar: true,
  },
  {
    id: 'meetings',
    sectionLabel: 'Meetings & Google Meet',
    heading: 'Schedule real clarification calls.',
    description:
      'Connect Google Calendar to book Google Meet sessions tied to open questions or scope updates.',
    targetSelectors: ['[data-tour="meetings"]'],
    preferredPlacement: 'right',
    requiresSidebar: true,
  },
  {
    id: 'clarification-tracker',
    sectionLabel: '7 · Confirm Answers',
    heading: 'Check whether replies settled the question.',
    description:
      'See which answers resolved an item and send quick follow-ups for vague replies.',
    targetSelectors: ['[data-tour="clarification-tracker"]'],
    preferredPlacement: 'right',
    requiresSidebar: true,
  },
  {
    id: 'change-tracker',
    sectionLabel: '8 · Track Changes',
    heading: 'Compare updates when scope shifts.',
    description:
      'Spot newly requested features, removed items, or changed expectations over time.',
    targetSelectors: ['[data-tour="change-tracker"]'],
    preferredPlacement: 'right',
    requiresSidebar: true,
  },
  {
    id: 'scope-priorities',
    sectionLabel: '9 · Set Priorities',
    heading: 'Agree on essential vs optional work.',
    description:
      'Sort features into Essential, Important, or Nice to Have so launch goals stay clear.',
    targetSelectors: ['[data-tour="scope-priorities"]'],
    preferredPlacement: 'right',
    requiresSidebar: true,
  },
  {
    id: 'design-alignment',
    sectionLabel: '10 · Align on Screens',
    heading: 'Preview layouts together early.',
    description:
      'Walk through interactive screen previews with your client so design expectations match.',
    targetSelectors: ['[data-tour="design-alignment"]'],
    preferredPlacement: 'right',
    requiresSidebar: true,
  },
  {
    id: 'project-readiness',
    sectionLabel: '11 · Check Readiness',
    heading: 'Confirm the project is ready to build.',
    description:
      'Get a final check across completeness, clarity, and settled client decisions.',
    targetSelectors: ['[data-tour="project-readiness"]'],
    preferredPlacement: 'right',
    requiresSidebar: true,
  },
  {
    id: 'final-brief',
    sectionLabel: '12 · Share Final Plan',
    heading: 'Export your Final Project Brief.',
    description:
      'Turn everything you clarified into a structured brief to guide work and share.',
    targetSelectors: ['[data-tour="final-project-brief"]'],
    preferredPlacement: 'right',
    requiresSidebar: true,
  },
  {
    id: 'settings',
    sectionLabel: 'Settings',
    heading: 'Adjust preferences or replay anytime.',
    description:
      'Manage workspace defaults, account security, or restart this Product Tour whenever needed.',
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
    const estimatedCardHeight = currentStep.example ? 236 : 192;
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
          className="fixed rounded-xl pointer-events-none transition-all duration-300 ease-out ring-2 ring-white/95 shadow-[0_0_0_9999px_rgba(18,22,52,0.38),0_0_28px_rgba(130,140,248,0.45)]"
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
          className="fixed left-1/2 top-1/2 z-[120] w-[400px] max-w-[calc(100vw-24px)] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-[26px] border border-white/80 p-7 text-center text-[#171B3C] shadow-[0_28px_70px_rgba(23,27,60,0.20),inset_0_1.5px_1px_rgba(255,255,255,0.96),inset_1px_0_1px_rgba(255,255,255,0.72),inset_0_-1px_1px_rgba(182,194,248,0.35)]"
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
            aria-label="Close"
            className="absolute right-4 top-4 z-20 inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-white/80 hover:text-[#171B3C] transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="relative z-10">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#6D72E8]/20 to-[#8C7AE6]/25 border border-white/80 text-[#5B52B8] shadow-xs">
              <CheckCircle2 className="h-6 w-6" />
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-md bg-white/80 border border-indigo-200/70 px-2.5 py-0.5 text-[11px] font-semibold text-[#5B52B8] mb-3">
              <Sparkles className="h-3 w-3" />
              <span>Tour Complete</span>
            </div>

            <h2
              id="briefready-tour-complete-heading"
              className="text-xl font-bold tracking-tight text-[#171B3C]"
            >
              You&apos;re ready to get started!
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#252B52]">
              Let&apos;s turn your next client conversation into a clear project plan.
            </p>

            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleFinishAction('create_project')}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#171B3C] px-4 py-2.5 text-sm font-semibold text-white shadow-[0_8px_20px_rgba(23,27,60,0.22)] hover:bg-[#232959] transition-colors cursor-pointer disabled:opacity-60"
              >
                <span>Create My First Project</span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleFinishAction('explore')}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/80 bg-white/60 backdrop-blur-md px-4 py-2.5 text-sm font-semibold text-[#171B3C] hover:bg-white/85 transition-colors cursor-pointer disabled:opacity-60"
              >
                <Compass className="h-4 w-4 text-[#5B52B8]" />
                <span>Explore Dashboard</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <GlassSpeechCallout
          stepNumber={stepIndex + 1}
          totalSteps={PRODUCT_TOUR_STEPS.length}
          sectionLabel={currentStep.sectionLabel}
          heading={currentStep.heading}
          description={currentStep.description}
          example={currentStep.example}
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
