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
      className={`rounded-2xl transition-all duration-200 ${
        dark
          ? 'br-glass-dark text-white'
          : 'br-glass-card text-[#171b3c]'
      } ${PADDING_CLASSES[padding]} ${className}`}
    >
      {children}
    </div>
  );
}
