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
  default: 'bg-[#EEECE8] text-[#0C0A08]',
  success: 'bg-[#EAF7F0] text-[#18A957]',
  warning: 'bg-[#FDF5E8] text-[#C8841E]',
  error: 'bg-[#FBEEED] text-[#D9534F]',
  lime: 'bg-[#E4F222] text-[#0C0A08]',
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
        <span className="text-[12.5px] font-medium text-[#6D6C6B] leading-snug">{label}</span>
        <div
          className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${ACCENT_ICON_BG[accent]}`}
        >
          {icon}
        </div>
      </div>

      <div>
        <div className="flex items-baseline gap-1.5">
          <span className="text-[28px] font-semibold tracking-tight leading-none text-[#0C0A08] tabular-nums">
            {value}
          </span>
          {unit && <span className="text-[13px] font-medium text-[#6D6C6B]">{unit}</span>}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#EEECE8]">
        <span className="text-[12px] text-[#6D6C6B] truncate">{subtitle}</span>
        {badge}
      </div>
    </Card>
  );
}
