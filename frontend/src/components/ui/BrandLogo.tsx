interface BrandLogoProps {
  inverted?: boolean;
  showTagline?: boolean;
  size?: 'sm' | 'md';
}

export function BrandLogo({ inverted = false, showTagline = false, size = 'md' }: BrandLogoProps) {
  const markSize = size === 'sm' ? 'text-[26px]' : 'text-[31px]';
  const titleSize = size === 'sm' ? 'text-[17px]' : 'text-[19px]';

  return (
    <div className="inline-flex items-center gap-2 select-none">
      <span
        className={`${markSize} leading-none font-bold ${
          inverted ? 'text-[#a9a2f0]' : 'text-[#796be0]'
        }`}
        aria-hidden="true"
      >
        ✳
      </span>
      <div className="leading-tight">
        <div
          className={`${titleSize} font-bold tracking-[-0.03em] ${
            inverted ? 'text-white' : 'text-[#20264a]'
          }`}
        >
          Brief<span className={inverted ? 'text-[#a9a2f0]' : 'text-[#7769d8]'}>Ready</span>
        </div>
        {showTagline && (
          <div className={`text-[11px] font-medium ${inverted ? 'text-[#b5bce0]' : 'text-[#66708f]'}`}>
            Clarity Before Code.
          </div>
        )}
      </div>
    </div>
  );
}
