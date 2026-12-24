"use client";

export function JudasPrismArt() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden select-none"
    >
      <svg
        viewBox="0 0 1600 900"
        fill="none"
        preserveAspectRatio="xMidYMid slice"
        className="h-full w-full opacity-90"
      >
        <defs>
          <radialGradient id="judas-gold" cx="74%" cy="42%" r="45%">
            <stop offset="0%" stopColor="#f5b700" stopOpacity="0.20" />
            <stop offset="48%" stopColor="#b45309" stopOpacity="0.07" />
            <stop offset="100%" stopColor="#07080d" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="judas-cyan" cx="62%" cy="32%" r="36%">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#07080d" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="judas-blade" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0" />
            <stop offset="32%" stopColor="#38bdf8" stopOpacity="0.55" />
            <stop offset="62%" stopColor="#ffffff" stopOpacity="0.78" />
            <stop offset="100%" stopColor="#f5b700" stopOpacity="0" />
          </linearGradient>
        </defs>

        <rect width="1600" height="900" fill="url(#judas-gold)" />
        <rect width="1600" height="900" fill="url(#judas-cyan)" />

        {/* BN254 Elliptic Orbitals */}
        <circle cx="1180" cy="400" r="245" stroke="rgba(56,189,248,0.12)" strokeWidth="1" />
        <circle
          cx="1180"
          cy="400"
          r="355"
          stroke="rgba(245,183,0,0.08)"
          strokeWidth="1"
          strokeDasharray="3 10"
        />
        <circle cx="1180" cy="400" r="490" stroke="rgba(255,255,255,0.04)" strokeWidth="1" />

        {/* M-of-N Multisig Triangle */}
        <polygon
          points="1180,210 1345,495 1015,495"
          stroke="rgba(245,183,0,0.34)"
          strokeWidth="1.5"
        />
        <polygon
          points="1180,268 1295,468 1065,468"
          stroke="rgba(245,183,0,0.14)"
          strokeWidth="1"
        />
        <circle cx="1180" cy="210" r="10" fill="#07080d" stroke="#f5b700" strokeWidth="2" />
        <circle cx="1345" cy="495" r="10" fill="#07080d" stroke="#f5b700" strokeWidth="2" />
        <circle cx="1015" cy="495" r="10" fill="#07080d" stroke="#38bdf8" strokeWidth="2" />

        {/* Prism Betrayal Cut */}
        <line x1="880" y1="670" x2="1490" y2="120" stroke="url(#judas-blade)" strokeWidth="1.8" />
      </svg>
    </div>
  );
}
