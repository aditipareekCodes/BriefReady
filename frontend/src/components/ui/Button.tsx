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
  primary: 'br-btn-glass br-btn-primary',
  lime: 'br-btn-glass br-btn-accent font-semibold',
  secondary: 'br-btn-glass br-btn-secondary',
  ghost: 'br-btn-glass br-btn-ghost',
  danger: 'br-btn-glass br-btn-danger',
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
      className={`inline-flex items-center justify-center font-medium cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...props}
    >
      {leftIcon && <span className="relative z-10 shrink-0 flex items-center">{leftIcon}</span>}
      <span className="relative z-10">{children}</span>
      {rightIcon && <span className="relative z-10 shrink-0 flex items-center">{rightIcon}</span>}
    </button>
  );
}
