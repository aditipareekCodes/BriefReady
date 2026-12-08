interface ScoreBarProps {
  value: number;
  max?: number;
  tone?: 'auto-readiness' | 'auto-debt' | 'lime' | 'dark';
  showLabel?: boolean;
  height?: 'sm' | 'md';
}

export function ScoreBar({
  value,
  max = 100,
  tone = 'auto-readiness',
  showLabel = false,
  height = 'sm',
}: ScoreBarProps) {
  const pct = Math.max(0, Math.min(100, Math.round((value / max) * 100)));

  let barColor = 'bg-[#26264f]';
  if (tone === 'lime') {
    barColor = 'bg-gradient-to-r from-[#7769d8] to-[#98a9f5]';
  } else if (tone === 'auto-readiness') {
    barColor = pct >= 80 ? 'bg-[#18A957]' : pct >= 60 ? 'bg-[#E6A23C]' : 'bg-[#D9534F]';
  } else if (tone === 'auto-debt') {
    barColor = pct <= 25 ? 'bg-[#18A957]' : pct <= 50 ? 'bg-[#E6A23C]' : 'bg-[#D9534F]';
  }

  const hClass = height === 'sm' ? 'h-1.5' : 'h-2';

  return (
    <div className="flex items-center gap-2.5 w-full">
      <div className={`flex-1 ${hClass} rounded-full bg-[#e6e9f8] overflow-hidden`}>
        <div
          className={`${hClass} rounded-full transition-all duration-300 ${barColor}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      {showLabel && (
        <span className="text-[12px] font-medium tabular-nums text-[#171b3c] w-8 text-right">
          {pct}%
        </span>
      )}
    </div>
  );
}
