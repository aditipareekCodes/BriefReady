import { useId } from 'react';
import { Languages } from 'lucide-react';
import { LANGUAGES, LANGUAGE_NATIVE_NAMES, isLanguage, useI18n } from '../../i18n';

interface LanguageSwitcherProps {
  /** Visually show the "Language" label next to the control (it is always available to screen readers). */
  showLabel?: boolean;
  className?: string;
}

/**
 * Global language selector. Uses a native <select> so it is fully keyboard and screen-reader accessible.
 * Language names are shown in their own script so users can always find their language.
 */
export function LanguageSwitcher({ showLabel = false, className = '' }: LanguageSwitcherProps) {
  const { language, setLanguage, t } = useI18n();
  const id = useId();

  return (
    <div className={`inline-flex items-center gap-1.5 ${className}`}>
      <label
        htmlFor={id}
        className={showLabel ? 'text-[12px] font-medium text-[#303653]' : 'sr-only'}
      >
        {t('common.language')}
      </label>
      <div className="relative inline-flex items-center">
        <Languages
          className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#7769d8]"
          aria-hidden="true"
        />
        <select
          id={id}
          value={language}
          title={t('common.changeLanguage')}
          onChange={(e) => {
            if (isLanguage(e.target.value)) setLanguage(e.target.value);
          }}
          className="br-glass-btn appearance-none rounded-xl border border-[#d5daf0] bg-white/78 py-1.5 pl-8 pr-7 text-[12.5px] font-medium text-[#171b3c] shadow-[0_4px_14px_rgba(76,91,150,0.08)] hover:bg-white hover:border-[#8e82e9] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7769d8] focus-visible:ring-offset-1 cursor-pointer"
        >
          {LANGUAGES.map((code) => (
            <option key={code} value={code} lang={code}>
              {LANGUAGE_NATIVE_NAMES[code]}
            </option>
          ))}
        </select>
        <svg
          aria-hidden="true"
          viewBox="0 0 12 12"
          className="pointer-events-none absolute right-2.5 h-2.5 w-2.5 text-[#66708f]"
        >
          <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </div>
    </div>
  );
}
