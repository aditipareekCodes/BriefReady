import React from 'react';

type BadgeTone = 'neutral' | 'success' | 'warning' | 'error' | 'dark' | 'lime';

interface BadgeProps {
  tone?: BadgeTone;
  dot?: boolean;
  children: React.ReactNode;
  className?: string;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: 'bg-[#eef1ff]/90 text-[#171b3c] border-[#d5daf0]',
  success: 'bg-[#e4f7ec] text-[#117A40] border-[#BCE6CE]',
  warning: 'bg-[#FDF5E8] text-[#9E6814] border-[#F4D9AC]',
  error: 'bg-[#FBEEED] text-[#A83834] border-[#F2C6C4]',
  dark: 'bg-[#20254b] text-white border-[#394078]',
  lime: 'bg-[#ece9ff] text-[#5148a9] border-[#c8c4f5]',
};

const DOT_CLASSES: Record<BadgeTone, string> = {
  neutral: 'bg-[#66708f]',
  success: 'bg-[#18A957]',
  warning: 'bg-[#E6A23C]',
  error: 'bg-[#D9534F]',
  dark: 'bg-[#a599ff]',
  lime: 'bg-[#7769d8]',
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
