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
    'bg-[#1A1919] text-white border border-[#1A1919] hover:bg-[#2C2A2A] active:bg-[#0C0A08]',
  lime:
    'bg-[#E4F222] text-[#0C0A08] border border-[#D4E21A] hover:bg-[#D9E81A] font-semibold',
  secondary:
    'bg-white text-[#0C0A08] border border-[#D2CECB] hover:bg-[#EEECE8] hover:border-[#B9B4B0]',
  ghost:
    'bg-transparent text-[#6D6C6B] border border-transparent hover:bg-[#EEECE8] hover:text-[#0C0A08]',
  danger:
    'bg-[#D9534F] text-white border border-[#D9534F] hover:bg-[#C64541]',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-[13px] rounded-md gap-1.5',
  md: 'h-9 px-3.5 text-[13.5px] rounded-lg gap-2',
  lg: 'h-11 px-5 text-[14px] rounded-lg gap-2',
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
      className={`inline-flex items-center justify-center font-medium transition-colors duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...props}
    >
      {leftIcon && <span className="shrink-0 flex items-center">{leftIcon}</span>}
      <span>{children}</span>
      {rightIcon && <span className="shrink-0 flex items-center">{rightIcon}</span>}
    </button>
  );
}
