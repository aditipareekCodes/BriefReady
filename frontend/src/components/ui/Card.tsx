import React from 'react';

interface CardProps {
  children: React.ReactNode;
  dark?: boolean;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  className?: string;
}

const PADDING_CLASSES = {
  none: '',
  sm: 'p-4',
  md: 'p-5',
  lg: 'p-6',
};

export function Card({ children, dark = false, padding = 'md', className = '' }: CardProps) {
  return (
    <div
      className={`rounded-xl border transition-colors ${
        dark
          ? 'bg-[#1A1919] border-[#2E2C2A] text-white'
          : 'bg-white border-[#D2CECB] text-[#0C0A08] shadow-[0_1px_2px_rgba(12,10,8,0.03)]'
      } ${PADDING_CLASSES[padding]} ${className}`}
    >
      {children}
    </div>
  );
}
