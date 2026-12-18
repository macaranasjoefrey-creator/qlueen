export function QlueenLogo({ className = 'w-9 h-9' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="QLUEEN AI Logo"
    >
      <defs>
        <linearGradient id="qlueenGrad" x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#8B5CF6" />
          <stop offset="100%" stopColor="#EC4899" />
        </linearGradient>
      </defs>
      <rect x="3" y="3" width="42" height="42" rx="12" fill="#181820" stroke="url(#qlueenGrad)" strokeWidth="2" />
      <path
        d="M17 14L20.5 18L24 12.5L27.5 18L31 14L29.5 21H18.5L17 14Z"
        fill="url(#qlueenGrad)"
      />
      <circle cx="24" cy="29.5" r="8.5" stroke="url(#qlueenGrad)" strokeWidth="2.5" />
      <path d="M22.2 26.5L27.5 29.5L22.2 32.5V26.5Z" fill="#FFFFFF" />
      <path d="M29 34.5L34 39" stroke="url(#qlueenGrad)" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

export function HeroCinemaIllustration() {
  return (
    <svg
      viewBox="0 0 520 220"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="w-full h-full object-cover"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="heroPrism" x1="40" y1="20" x2="480" y2="200" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#8B5CF6" stopOpacity="0.32" />
          <stop offset="50%" stopColor="#EC4899" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0.06" />
        </linearGradient>
        <linearGradient id="filmEdge" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#8B5CF6" stopOpacity="0.6" />
          <stop offset="100%" stopColor="#EC4899" stopOpacity="0.6" />
        </linearGradient>
      </defs>
      <rect width="520" height="220" fill="#111118" />
      <circle cx="380" cy="95" r="140" fill="url(#heroPrism)" />
      <g transform="rotate(-10 350 110)">
        <rect x="210" y="34" width="290" height="148" rx="14" fill="#181820" stroke="url(#filmEdge)" strokeWidth="1.5" />
        <rect x="226" y="48" width="76" height="54" rx="6" fill="#232332" />
        <rect x="312" y="48" width="76" height="54" rx="6" fill="#28213B" />
        <rect x="398" y="48" width="84" height="54" rx="6" fill="#2C1D33" />
        <rect x="226" y="114" width="256" height="52" rx="8" fill="#12121A" stroke="#2D2D3D" />
        <path d="M244 140H464" stroke="#8B5CF6" strokeWidth="2" strokeDasharray="6 6" />
        <circle cx="320" cy="140" r="6" fill="#EC4899" />
      </g>
      <circle cx="195" cy="112" r="32" fill="#181820" stroke="url(#filmEdge)" strokeWidth="2" />
      <path d="M188 99L210 112L188 125V99Z" fill="#FFFFFF" />
    </svg>
  );
}

export function CreationModeArt({ mode }: { mode: 'text' | 'image' | 'video' }) {
  if (mode === 'text') {
    return (
      <svg viewBox="0 0 120 72" fill="none" className="w-24 h-14 shrink-0" aria-hidden="true">
        <rect x="8" y="10" width="68" height="52" rx="8" fill="#111118" stroke="#8B5CF6" strokeOpacity="0.45" />
        <path d="M20 26H62M20 36H52M20 46H40" stroke="#A1A1AA" strokeWidth="2.5" strokeLinecap="round" />
        <rect x="64" y="24" width="46" height="34" rx="7" fill="#1E1B2E" stroke="#EC4899" strokeOpacity="0.6" />
        <path d="M83 35L94 41L83 47V35Z" fill="#FFFFFF" />
      </svg>
    );
  }
  if (mode === 'image') {
    return (
      <svg viewBox="0 0 120 72" fill="none" className="w-24 h-14 shrink-0" aria-hidden="true">
        <rect x="10" y="12" width="62" height="48" rx="8" fill="#111118" stroke="#8B5CF6" strokeOpacity="0.5" />
        <circle cx="28" cy="28" r="5" fill="#EC4899" />
        <path d="M16 52L32 36L44 46L54 34L66 52H16Z" fill="#8B5CF6" fillOpacity="0.45" />
        <path d="M78 36H104M97 29L105 36L97 43" stroke="#EC4899" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 120 72" fill="none" className="w-24 h-14 shrink-0" aria-hidden="true">
      <rect x="10" y="14" width="44" height="44" rx="8" fill="#111118" stroke="#8B5CF6" strokeOpacity="0.5" />
      <rect x="66" y="14" width="44" height="44" rx="8" fill="#1E1B2E" stroke="#EC4899" strokeOpacity="0.6" />
      <path d="M27 29L39 36L27 43V29Z" fill="#A1A1AA" />
      <path d="M83 29L95 36L83 43V29Z" fill="#FFFFFF" />
      <path d="M56 36H64" stroke="#EC4899" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}
