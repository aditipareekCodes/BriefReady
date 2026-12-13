import React, { useEffect, useRef, useState } from 'react';
import { HelpCircle } from 'lucide-react';
import { useI18n } from '../../i18n';

interface HelpTipProps {
  term?: string;
  explanation: string;
  className?: string;
  align?: 'left' | 'center' | 'right';
}

export const HelpTip: React.FC<HelpTipProps> = ({
  term,
  explanation,
  className = '',
  align = 'center',
}) => {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const alignClass =
    align === 'left'
      ? 'left-0'
      : align === 'right'
        ? 'right-0'
        : 'left-1/2 -translate-x-1/2';

  return (
    <span
      ref={containerRef}
      className={`relative inline-flex items-center align-middle ${className}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        aria-label={term ? t('ui.helpFor', { term }) : t('common.moreInfo')}
        aria-expanded={open}
        className="inline-flex h-4.5 w-4.5 items-center justify-center rounded-full text-slate-400 hover:text-[#0C0A08] hover:bg-indigo-50/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/50 transition-colors cursor-pointer"
      >
        <HelpCircle className="h-3.5 w-3.5" />
      </button>

      {open && (
        <span
          role="tooltip"
          className={`pointer-events-none absolute bottom-full mb-2 z-[70] w-64 rounded-lg border border-[#E5E2DF] px-3 py-2.5 text-left text-xs leading-relaxed text-[#0C0A08] shadow-[0_14px_34px_rgba(12,10,8,0.12)] ${alignClass}`}
          style={{
            background:
              'linear-gradient(155deg, rgba(255, 255, 255, 0.94) 0%, rgba(235, 240, 255, 0.92) 55%, rgba(226, 232, 255, 0.90) 100%)',
          }}
        >
          {term && (
            <span className="block font-semibold text-[#0C0A08] mb-0.5">{term}</span>
          )}
          <span className="block font-normal text-slate-600">{explanation}</span>
        </span>
      )}
    </span>
  );
};
