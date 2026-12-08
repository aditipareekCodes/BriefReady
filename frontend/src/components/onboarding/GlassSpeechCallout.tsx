import React from 'react';
import { ArrowLeft, ArrowRight, Sparkles, X } from 'lucide-react';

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
        className="relative overflow-visible rounded-[inherit] border border-white/80 text-[#171B3C] shadow-[0_24px_56px_rgba(23,27,60,0.18),0_6px_20px_rgba(119,105,216,0.14),inset_0_1.5px_1px_rgba(255,255,255,0.96),inset_1px_0_1px_rgba(255,255,255,0.72),inset_0_-1px_1px_rgba(182,194,248,0.35)]"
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
              <span className="inline-flex items-center gap-1 rounded-md bg-white/65 border border-white/80 px-2 py-0.5 text-[11px] font-semibold text-[#4B42A3] shadow-xs backdrop-blur-md">
                <Sparkles className="h-3 w-3 shrink-0" />
                <span>
                  {stepNumber} of {totalSteps}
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
              aria-label="Exit tutorial"
              title="Exit tutorial"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#414B70] hover:bg-white/60 hover:text-[#171B3C] transition-colors cursor-pointer disabled:opacity-50"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Progress bar */}
          <div className="mb-3 h-1.5 w-full overflow-hidden rounded-full bg-white/45 border border-white/50">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#6D72E8] to-[#8C7AE6] transition-all duration-300 ease-out"
              style={{ width: `${progressPercent}%` }}
            />
          </div>

          {/* Content */}
          <h3
            id="briefready-tour-heading"
            className="text-[15.5px] font-bold leading-snug tracking-tight text-[#171B3C]"
          >
            {heading}
          </h3>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#252B52]">
            {description}
          </p>

          {example && (
            <div className="mt-2.5 rounded-xl border border-white/75 bg-white/45 backdrop-blur-md px-3 py-2 text-[12px] leading-relaxed text-[#252B52]">
              <span className="font-semibold text-[#4B42A3]">Example: </span>
              <span>{example}</span>
            </div>
          )}

          {/* Footer actions */}
          <div className="mt-3.5 pt-3 border-t border-white/55 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onSkip}
              disabled={isSaving}
              className="text-xs font-medium text-[#475078] hover:text-[#171B3C] transition-colors cursor-pointer disabled:opacity-50"
            >
              Skip Tutorial
            </button>

            <div className="flex items-center gap-2">
              {canGoBack && (
                <button
                  type="button"
                  onClick={onBack}
                  disabled={isSaving}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/80 bg-white/55 backdrop-blur-md px-2.5 py-1.5 text-xs font-semibold text-[#171B3C] hover:bg-white/80 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back
                </button>
              )}
              <button
                type="button"
                onClick={onNext}
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#171B3C] px-3.5 py-1.5 text-xs font-semibold text-white shadow-[0_6px_16px_rgba(23,27,60,0.22)] hover:bg-[#232959] transition-colors cursor-pointer disabled:opacity-60"
              >
                <span>{isLastStep ? 'Finish' : 'Next'}</span>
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
        className="absolute -bottom-[7px] h-3.5 w-3.5 -translate-x-1/2 rotate-45 border-r border-b border-white/85 shadow-[2px_2px_6px_rgba(23,27,60,0.08)]"
      />
    );
  }

  if (placement === 'bottom') {
    // Bubble sits below target -> tail emerges from top edge pointing up
    return (
      <span
        aria-hidden="true"
        style={{ ...baseStyle, left: `${offsetPx}px` }}
        className="absolute -top-[7px] h-3.5 w-3.5 -translate-x-1/2 rotate-45 border-l border-t border-white/85"
      />
    );
  }

  if (placement === 'right') {
    // Bubble sits right of sidebar item -> tail emerges from left edge pointing left
    return (
      <span
        aria-hidden="true"
        style={{ ...baseStyle, top: `${offsetPx}px` }}
        className="absolute -left-[7px] h-3.5 w-3.5 -translate-y-1/2 rotate-45 border-l border-b border-white/85"
      />
    );
  }

  if (placement === 'left') {
    return (
      <span
        aria-hidden="true"
        style={{ ...baseStyle, top: `${offsetPx}px` }}
        className="absolute -right-[7px] h-3.5 w-3.5 -translate-y-1/2 rotate-45 border-r border-t border-white/85"
      />
    );
  }

  return null;
};
