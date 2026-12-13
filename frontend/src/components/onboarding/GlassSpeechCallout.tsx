import React from 'react';
import { ArrowLeft, ArrowRight, Sparkles, X } from 'lucide-react';
import { useI18n } from '../../i18n';

export type CalloutPlacement = 'right' | 'left' | 'top' | 'bottom' | 'center';

export interface GlassSpeechCalloutProps {
  stepNumber: number;
  totalSteps: number;
  sectionLabel: string;
  heading: string;
  description: string;
  example?: string;
  placement: CalloutPlacement;
  tailOffsetPx?: number;
  positionStyle?: React.CSSProperties;
  isMobileSheet?: boolean;
  canGoBack: boolean;
  isLastStep: boolean;
  isSaving?: boolean;
  onBack: () => void;
  onNext: () => void;
  onSkip: () => void;
  onClose: () => void;
}

export const GlassSpeechCallout: React.FC<GlassSpeechCalloutProps> = ({
  stepNumber,
  totalSteps,
  sectionLabel,
  heading,
  description,
  example,
  placement,
  tailOffsetPx = 28,
  positionStyle,
  isMobileSheet = false,
  canGoBack,
  isLastStep,
  isSaving = false,
  onBack,
  onNext,
  onSkip,
  onClose,
}) => {
  const { t } = useI18n();
  const progressPercent = Math.round((stepNumber / totalSteps) * 100);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="briefready-tour-heading"
      style={positionStyle}
      className={`pointer-events-auto transition-all duration-300 ease-out ${
        isMobileSheet
          ? 'fixed inset-x-3 bottom-3 z-[120] max-h-[48vh] overflow-y-auto rounded-[24px]'
          : 'fixed z-[120] w-[324px] max-w-[calc(100vw-24px)] rounded-[22px]'
      }`}
    >
      <div
        className="relative overflow-visible rounded-[inherit] border border-[#E5E2DF] text-[#0C0A08]"
        style={{
          background:
            'linear-gradient(135deg, rgba(255, 255, 255, 0.50) 0%, rgba(235, 243, 255, 0.36) 48%, rgba(224, 224, 255, 0.34) 100%)',
          backdropFilter: 'blur(28px) saturate(195%)',
          WebkitBackdropFilter: 'blur(28px) saturate(195%)',
        }}
      >
        {/* Subtle top-left glass specular shine layer */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit]"
          style={{
            background:
              'linear-gradient(122deg, rgba(255, 255, 255, 0.56) 0%, rgba(255, 255, 255, 0.14) 30%, rgba(255, 255, 255, 0) 56%, rgba(222, 232, 255, 0.22) 100%)',
          }}
        />

        {/* Subtle speech-bubble triangular tail connected to highlighted target */}
        {!isMobileSheet && placement !== 'center' && (
          <TailPointer placement={placement} offsetPx={tailOffsetPx} />
        )}

        <div className="relative z-10 p-4 sm:p-4.5">
          {/* Header row: Step indicator + Exit */}
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex items-center gap-1 rounded-md bg-white border border-[#E5E2DF] px-2 py-0.5 text-[11px] font-semibold text-[#4B42A3] shadow-xs">
                <Sparkles className="h-3 w-3 shrink-0" />
                <span>
                  {t('onboarding.stepOf', { current: stepNumber, total: totalSteps })}
                </span>
              </span>
              <span className="truncate text-[11px] font-semibold text-[#3C446B]">
                {sectionLabel}
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              aria-label={t('onboarding.exitTutorial')}
              title={t('onboarding.exitTutorial')}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#4B4947] hover:bg-[#F4F2F0] hover:text-[#0C0A08] transition-colors cursor-pointer disabled:opacity-50"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Progress bar */}
          <div className="mb-3 h-1.5 w-full overflow-hidden rounded-full bg-white border border-[#E5E2DF]">
            <div
              className="h-full rounded-full bg-[#1A1919] transition-all duration-300 ease-out"
              style={{ width: `${progressPercent}%` }}
            />
          </div>

          {/* Content */}
          <h3
            id="briefready-tour-heading"
            className="text-[15.5px] font-bold leading-snug tracking-tight text-[#0C0A08]"
          >
            {heading}
          </h3>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#0C0A08]">
            {description}
          </p>

          {example && (
            <div className="mt-2.5 rounded-lg border border-[#E5E2DF] bg-white px-3 py-2 text-[12px] leading-relaxed text-[#0C0A08]">
              <span className="font-semibold text-[#4B42A3]">{t('onboarding.examplePrefix')} </span>
              <span>{example}</span>
            </div>
          )}

          {/* Footer actions */}
          <div className="mt-3.5 pt-3 border-t border-[#E5E2DF] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onSkip}
              disabled={isSaving}
              className="text-xs font-medium text-[#475078] hover:text-[#0C0A08] transition-colors cursor-pointer disabled:opacity-50"
            >
              {t('onboarding.skipTutorial')}
            </button>

            <div className="flex items-center gap-2">
              {canGoBack && (
                <button
                  type="button"
                  onClick={onBack}
                  disabled={isSaving}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E5E2DF] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0C0A08] hover:bg-[#F4F2F0] transition-colors cursor-pointer disabled:opacity-50"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  {t('common.back')}
                </button>
              )}
              <button
                type="button"
                onClick={onNext}
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1A1919] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#232959] transition-colors cursor-pointer disabled:opacity-60"
              >
                <span>{isLastStep ? t('onboarding.finish') : t('common.next')}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const TailPointer: React.FC<{ placement: CalloutPlacement; offsetPx: number }> = ({
  placement,
  offsetPx,
}) => {
  // Tail renders as a subtle rotated frosted diamond seamlessly matching the speech bubble border
  const baseStyle: React.CSSProperties = {
    background: 'rgba(241, 246, 255, 0.58)',
    backdropFilter: 'blur(20px) saturate(180%)',
    WebkitBackdropFilter: 'blur(20px) saturate(180%)',
  };

  if (placement === 'top') {
    // Bubble sits above target -> tail emerges from bottom edge pointing down (matches reference shape)
    return (
      <span
        aria-hidden="true"
        style={{ ...baseStyle, left: `${offsetPx}px` }}
        className="absolute -bottom-[7px] h-3.5 w-3.5 -translate-x-1/2 rotate-45 border-r border-b border-[#E5E2DF]"
      />
    );
  }

  if (placement === 'bottom') {
    // Bubble sits below target -> tail emerges from top edge pointing up
    return (
      <span
        aria-hidden="true"
        style={{ ...baseStyle, left: `${offsetPx}px` }}
        className="absolute -top-[7px] h-3.5 w-3.5 -translate-x-1/2 rotate-45 border-l border-t border-[#E5E2DF]"
      />
    );
  }

  if (placement === 'right') {
    // Bubble sits right of sidebar item -> tail emerges from left edge pointing left
    return (
      <span
        aria-hidden="true"
        style={{ ...baseStyle, top: `${offsetPx}px` }}
        className="absolute -left-[7px] h-3.5 w-3.5 -translate-y-1/2 rotate-45 border-l border-b border-[#E5E2DF]"
      />
    );
  }

  if (placement === 'left') {
    return (
      <span
        aria-hidden="true"
        style={{ ...baseStyle, top: `${offsetPx}px` }}
        className="absolute -right-[7px] h-3.5 w-3.5 -translate-y-1/2 rotate-45 border-r border-t border-[#E5E2DF]"
      />
    );
  }

  return null;
};
