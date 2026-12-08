import React from 'react';

type ButtonVariant = 'primary' | 'lime' | 'secondary' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'text-white border border-white/20 bg-gradient-to-br from-[#26264f] to-[#151936] shadow-[0_6px_16px_rgba(81,72,169,0.22),inset_0_1px_0_rgba(255,255,255,0.24)] hover:from-[#5148a9] hover:to-[#20254b] hover:shadow-[0_10px_26px_rgba(105,91,216,0.34),0_0_20px_rgba(137,124,255,0.26),inset_0_1px_0_rgba(255,255,255,0.34)]',
  lime:
    'text-white border border-white/25 bg-gradient-to-br from-[#7769d8] to-[#5148a9] shadow-[0_6px_18px_rgba(119,105,216,0.26),inset_0_1px_0_rgba(255,255,255,0.35)] hover:from-[#8375e6] hover:to-[#5e54bd] hover:shadow-[0_11px_28px_rgba(119,105,216,0.38),0_0_22px_rgba(162,150,255,0.32),inset_0_1px_0_rgba(255,255,255,0.45)] font-semibold',
  secondary:
    'text-[#171b3c] border border-white/90 bg-white/62 shadow-[0_4px_14px_rgba(76,91,150,0.08),inset_0_1px_0_rgba(255,255,255,0.95)] hover:bg-white/88 hover:border-[#b7b0f0] hover:shadow-[0_9px_22px_rgba(115,105,216,0.16),inset_0_1px_0_rgba(255,255,255,1)]',
  ghost:
    'bg-transparent text-[#515a7c] border border-transparent hover:bg-white/65 hover:border-white/80 hover:text-[#171b3c] hover:shadow-[0_4px_12px_rgba(76,91,150,0.08)]',
  danger:
    'bg-gradient-to-br from-[#e25a56] to-[#c4423e] text-white border border-white/25 shadow-[0_6px_16px_rgba(217,83,79,0.22),inset_0_1px_0_rgba(255,255,255,0.28)] hover:from-[#eb6460] hover:to-[#cf4b47] hover:shadow-[0_10px_24px_rgba(217,83,79,0.32),inset_0_1px_0_rgba(255,255,255,0.35)]',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-[13px] rounded-lg gap-1.5',
  md: 'h-9 px-3.5 text-[13.5px] rounded-xl gap-2',
  lg: 'h-11 px-5 text-[14px] rounded-xl gap-2',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  leftIcon,
  rightIcon,
  className = '',
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      className={`br-glass-btn inline-flex items-center justify-center font-medium cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...props}
    >
      {leftIcon && <span className="shrink-0 flex items-center">{leftIcon}</span>}
      <span>{children}</span>
      {rightIcon && <span className="shrink-0 flex items-center">{rightIcon}</span>}
    </button>
  );
}
