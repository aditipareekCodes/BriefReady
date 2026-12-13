import React from 'react';
import { Card } from './Card';

interface MetricCardProps {
  label: string;
  value: string | number;
  unit?: string;
  subtitle: string;
  icon: React.ReactNode;
  accent?: 'default' | 'success' | 'warning' | 'error' | 'lime';
  badge?: React.ReactNode;
}

const ACCENT_ICON_BG: Record<NonNullable<MetricCardProps['accent']>, string> = {
  default: 'bg-[#eef1ff] text-[#5148a9] border border-[#d6dcf5]',
  success: 'bg-[#e4f7ec] text-[#18A957] border border-[#BCE6CE]',
  warning: 'bg-[#FDF5E8] text-[#C8841E] border border-[#F4D9AC]',
  error: 'bg-[#FBEEED] text-[#D9534F] border border-[#F2C6C4]',
  lime: 'bg-gradient-to-br from-[#8e82e9] to-[#6356c7] text-white shadow-[0_6px_14px_rgba(119,105,216,0.28)]',
};

export function MetricCard({
  label,
  value,
  unit,
  subtitle,
  icon,
  accent = 'default',
  badge,
}: MetricCardProps) {
  return (
    <Card padding="md" className="flex flex-col justify-between gap-3">
      <div className="flex items-start justify-between gap-2">
        <span className="text-[12.5px] font-medium text-[#66708f] leading-snug">{label}</span>
        <div
          className={`h-8 w-8 rounded-xl flex items-center justify-center shrink-0 ${ACCENT_ICON_BG[accent]}`}
        >
          {icon}
        </div>
      </div>

      <div>
        <div className="flex items-baseline gap-1.5">
          <span className="text-[28px] font-semibold tracking-tight leading-none text-[#171b3c] tabular-nums">
            {value}
          </span>
          {unit && <span className="text-[13px] font-medium text-[#66708f]">{unit}</span>}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#e6e9f7]">
        <span className="text-[12px] text-[#66708f] truncate">{subtitle}</span>
        {badge}
      </div>
    </Card>
  );
}
