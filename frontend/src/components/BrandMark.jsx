export default function BrandMark({ size = 'md', className = '' }) {
  const dims =
    size === 'lg'
      ? 'w-20 h-20 rounded-3xl'
      : size === 'sm'
      ? 'w-8 h-8 rounded-lg'
      : 'w-11 h-11 rounded-xl';

  return (
    <div
      className={`relative shrink-0 overflow-hidden bg-walnut-2 border border-gold/45 shadow-[0_8px_20px_-8px_rgba(217,164,65,0.45)] flex items-center justify-center ${dims} ${className}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 64 64" fill="none" className="w-full h-full">
        <defs>
          <linearGradient id="kxGoldGrad" x1="10" y1="8" x2="54" y2="56" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F8EBCB" />
            <stop offset="50%" stopColor="#D9A441" />
            <stop offset="100%" stopColor="#B67E1E" />
          </linearGradient>
          <radialGradient id="kxGlow" cx="30%" cy="22%" r="70%">
            <stop offset="0%" stopColor="#D9A441" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#2A1A12" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="64" height="64" fill="url(#kxGlow)" />
        <rect
          x="4.5"
          y="4.5"
          width="55"
          height="55"
          rx="11.5"
          stroke="#D9A441"
          strokeOpacity="0.32"
          strokeWidth="1.25"
        />
        {/* Geometric K */}
        <path
          d="M16.5 18V46M16.5 32.5L31 18M23.5 25.5L33.5 46"
          stroke="url(#kxGoldGrad)"
          strokeWidth="4.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Signature X */}
        <path
          d="M38.5 22.5L49.5 41.5M49.5 22.5L38.5 41.5"
          stroke="#F8EBCB"
          strokeWidth="4"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}
