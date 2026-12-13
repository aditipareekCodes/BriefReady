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
        className="inline-flex h-4.5 w-4.5 items-center justify-center rounded-full text-[#727b99] hover:text-[#5148a9] hover:bg-[#eef0ff] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7769d8]/50 transition-colors cursor-pointer"
      >
        <HelpCircle className="h-3.5 w-3.5" />
      </button>

      {open && (
        <span
          role="tooltip"
          className={`pointer-events-none absolute bottom-full mb-2 z-[70] w-64 rounded-xl border border-white/90 px-3 py-2.5 text-left text-xs leading-relaxed text-[#171b3c] shadow-[0_14px_34px_rgba(77,89,145,0.18)] backdrop-blur-xl ${alignClass}`}
          style={{
            background:
              'linear-gradient(155deg, rgba(255, 255, 255, 0.94) 0%, rgba(235, 240, 255, 0.92) 55%, rgba(226, 232, 255, 0.90) 100%)',
          }}
        >
          {term && (
            <span className="block font-semibold text-[#171b3c] mb-0.5">{term}</span>
          )}
          <span className="block font-normal text-[#515a7c]">{explanation}</span>
        </span>
      )}
    </span>
  );
};
