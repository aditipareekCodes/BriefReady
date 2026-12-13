import { useI18n } from '../../i18n';
interface BrandLogoProps {
  inverted?: boolean;
  showTagline?: boolean;
  size?: 'sm' | 'md';
}

export function BrandLogo({ inverted = false, showTagline = false, size = 'md' }: BrandLogoProps) {
  const { t } = useI18n();
  const boxSize = size === 'sm' ? 'h-7 w-7' : 'h-8 w-8';
  const titleSize = size === 'sm' ? 'text-[15px]' : 'text-[16px]';

  return (
    <div className="flex items-center gap-2.5 select-none">
      <div
        className={`${boxSize} rounded-xl flex items-center justify-center shrink-0 ${
          inverted
            ? 'bg-gradient-to-br from-[#8e82e9] to-[#6356c7] text-white shadow-[0_6px_16px_rgba(119,105,216,0.38)]'
            : 'bg-gradient-to-br from-[#26264f] to-[#5148a9] text-[#d5d0ff] shadow-[0_6px_16px_rgba(81,72,169,0.24)]'
        }`}
      >
        <svg
          width="17"
          height="17"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M5 4.5C5 3.67157 5.67157 3 6.5 3H14.5L19 7.5V19.5C19 20.3284 18.3284 21 17.5 21H6.5C5.67157 21 5 20.3284 5 19.5V4.5Z"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M9 12.5L11.2 14.7L15.5 10"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      <div className="leading-tight">
        <div
          className={`${titleSize} font-bold tracking-tight ${
            inverted ? 'text-white' : 'text-[#20264a]'
          }`}
        >
          Brief<span className={inverted ? 'text-[#c8c4f5]' : 'text-[#7769d8]'}>Ready</span>
        </div>
        {showTagline && (
          <div className={`text-[11px] font-medium ${inverted ? 'text-[#b4bce0]' : 'text-[#66708f]'}`}>
            {t('ui.tagline')}
          </div>
        )}
      </div>
    </div>
  );
}
