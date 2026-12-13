import React from 'react';

type BadgeTone = 'neutral' | 'success' | 'warning' | 'error' | 'dark' | 'lime';

interface BadgeProps {
  tone?: BadgeTone;
  dot?: boolean;
  children: React.ReactNode;
  className?: string;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: 'bg-[#EEECE8] text-[#0C0A08] border-[#D2CECB]',
  success: 'bg-[#EAF7F0] text-[#117A40] border-[#BCE6CE]',
  warning: 'bg-[#FDF5E8] text-[#9E6814] border-[#F4D9AC]',
  error: 'bg-[#FBEEED] text-[#A83834] border-[#F2C6C4]',
  dark: 'bg-[#1A1919] text-white border-[#1A1919]',
  lime: 'bg-[#E4F222] text-[#0C0A08] border-[#D4E21A]',
};

const DOT_CLASSES: Record<BadgeTone, string> = {
  neutral: 'bg-[#6D6C6B]',
  success: 'bg-[#18A957]',
  warning: 'bg-[#E6A23C]',
  error: 'bg-[#D9534F]',
  dark: 'bg-[#E4F222]',
  lime: 'bg-[#0C0A08]',
};

export function Badge({ tone = 'neutral', dot = false, children, className = '' }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-[11.5px] font-medium rounded-md border leading-5 whitespace-nowrap ${TONE_CLASSES[tone]} ${className}`}
    >
      {dot && <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${DOT_CLASSES[tone]}`} />}
      {children}
    </span>
  );
}
