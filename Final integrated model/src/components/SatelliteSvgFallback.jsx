import { TRANSPARENT_SATELLITE_FRAME } from '../config';

/**
 * Crisp static thin-line monochrome SVG satellite used as ErrorBoundary /
 * WebGL-unavailable / Suspense fallback without pulling Three.js into main bundle.
 */
export function SatelliteSvgFallback({ label = 'WIREFRAME FALLBACK' }) {
  return (
    <div
      className={`flex h-full w-full flex-col items-center justify-center p-6 ${
        TRANSPARENT_SATELLITE_FRAME ? 'bg-transparent' : 'bg-black'
      }`}
    >
      <svg
        viewBox="0 0 320 260"
        className="h-auto w-full max-w-[260px] text-white"
        aria-label="Satellite wireframe fallback illustration"
      >
        <ellipse
          cx="160"
          cy="130"
          rx="132"
          ry="44"
          transform="rotate(-18 160 130)"
          fill="none"
          stroke="#2A2A2A"
          strokeWidth="1"
          strokeDasharray="3 4"
        />
        <rect x="18" y="102" width="88" height="56" fill="#0A0A0A" stroke="#FFFFFF" strokeWidth="1" />
        <line x1="40" y1="102" x2="40" y2="158" stroke="#6B6B6B" strokeWidth="0.7" />
        <line x1="62" y1="102" x2="62" y2="158" stroke="#6B6B6B" strokeWidth="0.7" />
        <line x1="84" y1="102" x2="84" y2="158" stroke="#6B6B6B" strokeWidth="0.7" />
        <line x1="18" y1="130" x2="106" y2="130" stroke="#6B6B6B" strokeWidth="0.7" />
        <line x1="106" y1="130" x2="130" y2="130" stroke="#FFFFFF" strokeWidth="1.5" />
        <rect x="214" y="102" width="88" height="56" fill="#0A0A0A" stroke="#FFFFFF" strokeWidth="1" />
        <line x1="236" y1="102" x2="236" y2="158" stroke="#6B6B6B" strokeWidth="0.7" />
        <line x1="258" y1="102" x2="258" y2="158" stroke="#6B6B6B" strokeWidth="0.7" />
        <line x1="280" y1="102" x2="280" y2="158" stroke="#6B6B6B" strokeWidth="0.7" />
        <line x1="214" y1="130" x2="302" y2="130" stroke="#6B6B6B" strokeWidth="0.7" />
        <line x1="190" y1="130" x2="214" y2="130" stroke="#FFFFFF" strokeWidth="1.5" />
        <rect x="130" y="96" width="60" height="68" fill="#111111" stroke="#FFFFFF" strokeWidth="1.5" />
        <line x1="130" y1="118" x2="190" y2="118" stroke="#6B6B6B" strokeWidth="0.8" />
        <line x1="130" y1="142" x2="190" y2="142" stroke="#6B6B6B" strokeWidth="0.8" />
        <circle cx="160" cy="130" r="9" fill="#000000" stroke="#FFFFFF" strokeWidth="1" />
        <circle cx="160" cy="130" r="3" fill="#FFFFFF" />
        <line x1="160" y1="96" x2="160" y2="66" stroke="#FFFFFF" strokeWidth="1.2" />
        <path d="M138 56 Q160 76 182 56" fill="none" stroke="#FFFFFF" strokeWidth="1.4" />
        <line x1="160" y1="64" x2="160" y2="44" stroke="#A3A3A3" strokeWidth="1" />
        <circle cx="160" cy="43" r="2" fill="#FFFFFF" />
        <line x1="142" y1="96" x2="130" y2="54" stroke="#A3A3A3" strokeWidth="0.9" />
        <polygon points="142,164 150,164 153,178 139,178" fill="#1A1A1A" stroke="#FFFFFF" strokeWidth="1" />
        <polygon points="170,164 178,164 181,178 167,178" fill="#1A1A1A" stroke="#FFFFFF" strokeWidth="1" />
      </svg>
      <span className="mt-4 font-mono text-micro uppercase tracking-[0.12em] text-silver">
        {label}
      </span>
    </div>
  );
}
