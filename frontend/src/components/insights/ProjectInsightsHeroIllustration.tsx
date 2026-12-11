export function ProjectInsightsHeroIllustration() {
  return (
    <div
      className="relative w-full max-w-[430px] mx-auto select-none pointer-events-none"
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 460 270"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-auto overflow-visible"
      >
        <defs>
          {/* Ambient background glows */}
          <radialGradient id="heroGlowPurple" cx="50%" cy="48%" r="50%">
            <stop offset="0%" stopColor="#9c90f2" stopOpacity="0.28" />
            <stop offset="60%" stopColor="#c7cef9" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#f5f6ff" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="heroGlowBlue" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#b9d0ff" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#f5f6ff" stopOpacity="0" />
          </radialGradient>

          {/* Soft 3D card & surface gradients */}
          <linearGradient id="glassCardGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.96" />
            <stop offset="100%" stopColor="#eef0ff" stopOpacity="0.88" />
          </linearGradient>
          <linearGradient id="sweaterGrad" x1="0.2" y1="0" x2="0.8" y2="1">
            <stop offset="0%" stopColor="#897ce8" />
            <stop offset="55%" stopColor="#6c5ec9" />
            <stop offset="100%" stopColor="#4f44a3" />
          </linearGradient>
          <linearGradient id="skinGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f9d4be" />
            <stop offset="100%" stopColor="#ebb89c" />
          </linearGradient>
          <linearGradient id="hairGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#2c3163" />
            <stop offset="100%" stopColor="#171b3c" />
          </linearGradient>
          <linearGradient id="laptopLidGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#f5f7ff" />
            <stop offset="100%" stopColor="#cfd6f5" />
          </linearGradient>
          <linearGradient id="laptopGlowGrad" x1="0.5" y1="1" x2="0.5" y2="0">
            <stop offset="0%" stopColor="#8d80eb" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#8d80eb" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="deskGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#dce1fa" stopOpacity="0.25" />
            <stop offset="50%" stopColor="#c5cdf5" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#dce1fa" stopOpacity="0.25" />
          </linearGradient>
          <linearGradient id="chartBarPurple" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#8c7fe8" />
            <stop offset="100%" stopColor="#6557c4" />
          </linearGradient>
          <linearGradient id="chartBarMint" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#44ce82" />
            <stop offset="100%" stopColor="#18A957" />
          </linearGradient>

          <filter id="softCardShadow" x="-18%" y="-18%" width="136%" height="145%">
            <feDropShadow dx="0" dy="8" stdDeviation="10" floodColor="#4c5b96" floodOpacity="0.12" />
          </filter>
          <filter id="personShadow" x="-15%" y="-15%" width="130%" height="135%">
            <feDropShadow dx="0" dy="10" stdDeviation="8" floodColor="#3b437a" floodOpacity="0.14" />
          </filter>
        </defs>

        {/* Ambient lavender & periwinkle atmosphere */}
        <ellipse cx="235" cy="140" rx="185" ry="118" fill="url(#heroGlowPurple)" />
        <ellipse cx="145" cy="105" rx="110" ry="75" fill="url(#heroGlowBlue)" />

        {/* Subtle decorative orbit ring */}
        <ellipse
          cx="232"
          cy="146"
          rx="168"
          ry="92"
          stroke="#b9c0ee"
          strokeOpacity="0.35"
          strokeWidth="1.2"
          strokeDasharray="5 6"
        />

        {/* Floating Top-Left Card: Requirement Checklist */}
        <g filter="url(#softCardShadow)" transform="translate(22, 24)">
          <rect
            width="136"
            height="84"
            rx="16"
            fill="url(#glassCardGrad)"
            stroke="#ffffff"
            strokeWidth="1.5"
          />
          {/* Card header dot & label bar */}
          <circle cx="18" cy="18" r="4" fill="#7769d8" />
          <rect x="28" y="15" width="54" height="6" rx="3" fill="#c7cdf0" />

          {/* Checklist item 1 (confirmed) */}
          <rect x="14" y="31" width="14" height="14" rx="4.5" fill="#e4f7ec" />
          <path
            d="M17.8 38.2L20.1 40.5L24.5 35.8"
            stroke="#18A957"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <rect x="35" y="35" width="76" height="6" rx="3" fill="#4f5885" fillOpacity="0.72" />

          {/* Checklist item 2 (confirmed) */}
          <rect x="14" y="50" width="14" height="14" rx="4.5" fill="#e4f7ec" />
          <path
            d="M17.8 57.2L20.1 59.5L24.5 54.8"
            stroke="#18A957"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <rect x="35" y="54" width="60" height="6" rx="3" fill="#7c85ab" fillOpacity="0.6" />

          {/* Progress pill */}
          <rect x="14" y="70" width="108" height="5" rx="2.5" fill="#e7eaf8" />
          <rect x="14" y="70" width="76" height="5" rx="2.5" fill="#7769d8" />
        </g>

        {/* Floating Top-Right Card: Analytics Chart */}
        <g filter="url(#softCardShadow)" transform="translate(298, 18)">
          <rect
            width="136"
            height="92"
            rx="16"
            fill="url(#glassCardGrad)"
            stroke="#ffffff"
            strokeWidth="1.5"
          />
          <rect x="16" y="15" width="48" height="6" rx="3" fill="#b7bfeb" />
          <rect x="96" y="13" width="24" height="10" rx="5" fill="#e4f7ec" />
          <circle cx="103" cy="18" r="2.2" fill="#18A957" />
          <rect x="108" y="16.5" width="8" height="3" rx="1.5" fill="#18A957" />

          {/* Mini bar chart */}
          <rect x="18" y="56" width="12" height="22" rx="4" fill="#d9def8" />
          <rect x="36" y="44" width="12" height="34" rx="4" fill="url(#chartBarPurple)" />
          <rect x="54" y="50" width="12" height="28" rx="4" fill="#f3c46b" />
          <rect x="72" y="34" width="12" height="44" rx="4" fill="url(#chartBarMint)" />
          <rect x="90" y="40" width="12" height="38" rx="4" fill="url(#chartBarPurple)" />
          <rect x="108" y="29" width="12" height="49" rx="4" fill="url(#chartBarMint)" />
        </g>

        {/* Floating Mid-Right Card: Calendar / Schedule */}
        <g filter="url(#softCardShadow)" transform="translate(342, 126)">
          <rect
            width="92"
            height="74"
            rx="15"
            fill="url(#glassCardGrad)"
            stroke="#ffffff"
            strokeWidth="1.5"
          />
          <path
            d="M0 15C0 6.71573 6.71573 0 15 0H77C85.2843 0 92 6.71573 92 15V22H0V15Z"
            fill="#7769d8"
            fillOpacity="0.88"
          />
          <circle cx="24" cy="11" r="2.5" fill="#ffffff" fillOpacity="0.9" />
          <circle cx="68" cy="11" r="2.5" fill="#ffffff" fillOpacity="0.9" />
          {/* Calendar grid */}
          <rect x="15" y="32" width="12" height="10" rx="3" fill="#e6e9f9" />
          <rect x="32" y="32" width="12" height="10" rx="3" fill="#e6e9f9" />
          <rect x="49" y="32" width="12" height="10" rx="3" fill="#7769d8" />
          <rect x="66" y="32" width="12" height="10" rx="3" fill="#e6e9f9" />

          <rect x="15" y="48" width="12" height="10" rx="3" fill="#e6e9f9" />
          <rect x="32" y="48" width="12" height="10" rx="3" fill="#e4f7ec" />
          <rect x="49" y="48" width="12" height="10" rx="3" fill="#e6e9f9" />
          <rect x="66" y="48" width="12" height="10" rx="3" fill="#faecd2" />
        </g>

        {/* Floating Mid-Left Pill: Task / Insight Tag */}
        <g filter="url(#softCardShadow)" transform="translate(18, 146)">
          <rect
            width="106"
            height="42"
            rx="14"
            fill="url(#glassCardGrad)"
            stroke="#ffffff"
            strokeWidth="1.5"
          />
          <circle cx="21" cy="21" r="9" fill="#ece9ff" />
          <path
            d="M21 15.8L22.3 19.7L26.2 21L22.3 22.3L21 26.2L19.7 22.3L15.8 21L19.7 19.7L21 15.8Z"
            fill="#7769d8"
          />
          <rect x="37" y="14" width="52" height="5.5" rx="2.75" fill="#3a426e" fillOpacity="0.75" />
          <rect x="37" y="23.5" width="36" height="4.5" rx="2.25" fill="#9aa2c6" />
        </g>

        {/* Small floating accent orbs */}
        <circle cx="176" cy="48" r="5" fill="#b7adf8" fillOpacity="0.65" />
        <circle cx="275" cy="52" r="3.5" fill="#89a8f5" fillOpacity="0.65" />
        <circle cx="320" cy="134" r="4" fill="#9de0bd" fillOpacity="0.7" />

        {/* Desk Surface */}
        <rect x="70" y="232" width="320" height="8" rx="4" fill="url(#deskGrad)" />
        <ellipse cx="230" cy="243" rx="135" ry="7" fill="#9fa9dd" fillOpacity="0.2" />

        {/* Minimalist Desk Plant (Right side of desk) */}
        <g transform="translate(324, 198)">
          <path d="M12 18C12 10 17 4 21 2C21 9 18 15 12 18Z" fill="#70cc9c" />
          <path d="M12 18C7 13 3 9 2 4C8 6 12 12 12 18Z" fill="#91deb5" />
          <path d="M4 18H20L18 34H6L4 18Z" fill="#e8ecff" stroke="#cfd6f5" strokeWidth="1.2" />
        </g>

        {/* Pastel Ceramic Mug (Left side of desk) */}
        <g transform="translate(114, 206)">
          <path
            d="M4 4C4 2.89543 4.89543 2 6 2H22C23.1046 2 24 2.89543 24 4V20C24 23.3137 21.3137 26 18 26H10C6.68629 26 4 23.3137 4 20V4Z"
            fill="#ffffff"
            stroke="#d2d8f6"
            strokeWidth="1.3"
          />
          <path
            d="M24 7H27C29.2091 7 31 8.79086 31 11V13C31 15.2091 29.2091 17 27 17H24"
            stroke="#c6cef2"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path
            d="M11 -3C10 -6 12 -8 11 -11"
            stroke="#b5aeff"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeOpacity="0.7"
          />
          <path
            d="M17 -2C16 -5 18 -7 17 -10"
            stroke="#b5aeff"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeOpacity="0.55"
          />
        </g>

        {/* Person Working at Laptop (Central Hero Subject) */}
        <g filter="url(#personShadow)">
          {/* Soft Chair Backrest behind person */}
          <rect
            x="176"
            y="128"
            width="92"
            height="96"
            rx="24"
            fill="#dfe4fb"
            stroke="#ffffff"
            strokeWidth="1.5"
          />

          {/* Torso / Sweater */}
          <path
            d="M168 232C168 189 190 164 222 164C254 164 276 189 276 232H168Z"
            fill="url(#sweaterGrad)"
          />
          {/* Collar accent */}
          <path
            d="M206 166C212 175 232 175 238 166"
            stroke="#dbd6ff"
            strokeWidth="3.5"
            strokeLinecap="round"
          />

          {/* Neck */}
          <rect x="213" y="144" width="18" height="24" rx="8" fill="url(#skinGrad)" />

          {/* Head */}
          <circle cx="222" cy="122" r="27" fill="url(#skinGrad)" />

          {/* Hair (Modern soft curved silhouette) */}
          <path
            d="M195 120C195 101 207 89 224 89C241 89 251 102 250 119C246 111 238 106 227 106C213 106 203 111 195 120Z"
            fill="url(#hairGrad)"
          />
          <path
            d="M203 97C210 92 222 91 232 94"
            stroke="#6f66c9"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeOpacity="0.45"
          />

          {/* Subtle friendly eyes & smile */}
          <circle cx="213" cy="123" r="2.2" fill="#232852" />
          <circle cx="231" cy="123" r="2.2" fill="#232852" />
          <path
            d="M217 132C220 135 224 135 227 132"
            stroke="#b5765c"
            strokeWidth="2"
            strokeLinecap="round"
          />
          {/* Soft blush */}
          <circle cx="206" cy="129" r="3.8" fill="#ee9c8c" fillOpacity="0.35" />
          <circle cx="238" cy="129" r="3.8" fill="#ee9c8c" fillOpacity="0.35" />

          {/* Arms reaching to laptop */}
          <path
            d="M174 198C171 214 179 224 194 224H205"
            stroke="#5e50ba"
            strokeWidth="16"
            strokeLinecap="round"
          />
          <path
            d="M270 198C273 214 265 224 250 224H239"
            stroke="#5e50ba"
            strokeWidth="16"
            strokeLinecap="round"
          />
          {/* Hands */}
          <circle cx="204" cy="224" r="6" fill="#f2c5aa" />
          <circle cx="240" cy="224" r="6" fill="#f2c5aa" />
        </g>

        {/* Soft ambient light from laptop screen */}
        <polygon points="175,180 269,180 295,126 149,126" fill="url(#laptopGlowGrad)" />

        {/* Sleek Laptop */}
        <g transform="translate(166, 174)">
          {/* Laptop Screen Back */}
          <rect
            x="6"
            y="0"
            width="100"
            height="56"
            rx="9"
            fill="url(#laptopLidGrad)"
            stroke="#ffffff"
            strokeWidth="1.6"
          />
          {/* BriefReady emblem on lid */}
          <circle cx="56" cy="28" r="8" fill="#7769d8" fillOpacity="0.16" />
          <path
            d="M56 22.5L57.5 26.5L61.5 28L57.5 29.5L56 33.5L54.5 29.5L50.5 28L54.5 26.5L56 22.5Z"
            fill="#7769d8"
          />
          {/* Laptop Base */}
          <rect
            x="0"
            y="54"
            width="112"
            height="6"
            rx="3"
            fill="#bfc7ee"
          />
        </g>
      </svg>
    </div>
  );
}
