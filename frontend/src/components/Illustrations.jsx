import React from 'react';

/**
 * Custom Neon-Dark SVG illustrations for error and empty states.
 */

export const LostCompassIllustration = () => (
  <svg
    width="200"
    height="148"
    viewBox="0 0 200 148"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <rect x="24" y="18" width="152" height="110" rx="16" fill="#1B1B1E" stroke="rgba(255,255,255,0.14)" />
    <path d="M24 54H176M24 90H176M62 18V128M100 18V128M138 18V128" stroke="rgba(255,255,255,0.06)" strokeWidth="1" />

    <path
      d="M44 102 C 42 74, 72 72, 74 88 C 76 102, 54 100, 62 76 C 72 48, 108 42, 120 58"
      stroke="#1E90FF"
      strokeWidth="3"
      strokeLinecap="round"
      strokeDasharray="6 6"
    />

    <circle cx="44" cy="102" r="7" fill="#00FF85" stroke="#141416" strokeWidth="2.5" />

    <g transform="translate(116, 40)">
      <ellipse cx="22" cy="70" rx="14" ry="4" fill="rgba(0,0,0,0.55)" />
      <path
        d="M22 4 C10.4 4 1 13.4 1 25 C1 39.5 22 64 22 64 C22 64 43 39.5 43 25 C43 13.4 33.6 4 22 4 Z"
        fill="#1E90FF"
        stroke="#FFFFFF"
        strokeWidth="2.2"
      />
      <circle cx="22" cy="24" r="13" fill="#141416" />
      <path d="M15 21 L19 25 M19 21 L15 25" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M25 21 L29 25 M29 21 L25 25" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M17 30 Q19.5 28 22 30 T27 30" stroke="#00FF85" strokeWidth="1.8" strokeLinecap="round" fill="none" />
    </g>

    <g transform="translate(152, 22)">
      <rect x="0" y="0" width="26" height="22" rx="8" fill="#FF0099" stroke="#0D0D0D" strokeWidth="2" />
      <path d="M6 20 L3 26 L11 21" fill="#FF0099" />
      <text x="13" y="15" textAnchor="middle" fontSize="13" fontWeight="700" fill="#FFFFFF" fontFamily="var(--font-mono)">?</text>
    </g>

    <circle cx="44" cy="40" r="3" fill="#00FF85" />
    <path d="M158 104 L166 96 M166 104 L158 96" stroke="#FF0099" strokeWidth="2.2" strokeLinecap="round" />
  </svg>
);

export const EmptyAtlasIllustration = () => (
  <svg
    width="200"
    height="144"
    viewBox="0 0 200 144"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <path d="M28 34 L76 22 L76 112 L28 124 Z" fill="#1B1B1E" stroke="rgba(255,255,255,0.16)" strokeWidth="1.8" strokeLinejoin="round" />
    <path d="M76 22 L124 34 L124 124 L76 112 Z" fill="#141416" stroke="rgba(255,255,255,0.16)" strokeWidth="1.8" strokeLinejoin="round" />
    <path d="M124 34 L172 22 L172 112 L124 124 Z" fill="#1B1B1E" stroke="rgba(255,255,255,0.16)" strokeWidth="1.8" strokeLinejoin="round" />

    <path
      d="M48 92 C60 54, 92 52, 102 74 C112 96, 144 92, 152 56"
      stroke="#00FF85"
      strokeWidth="3"
      strokeLinecap="round"
      strokeDasharray="6 6"
    />

    <g transform="translate(36, 62)">
      <path
        d="M12 0 C5.4 0 0 5.4 0 12 C0 20 12 31 12 31 C12 31 24 20 24 12 C24 5.4 18.6 0 12 0 Z"
        fill="#00FF85"
        stroke="#FFFFFF"
        strokeWidth="1.8"
      />
      <circle cx="12" cy="11.5" r="4" fill="#0D0D0D" />
    </g>

    <g transform="translate(140, 26)">
      <path
        d="M12 0 C5.4 0 0 5.4 0 12 C0 20 12 31 12 31 C12 31 24 20 24 12 C24 5.4 18.6 0 12 0 Z"
        fill="#1E90FF"
        stroke="#FFFFFF"
        strokeWidth="1.8"
      />
      <circle cx="12" cy="11.5" r="4" fill="#0D0D0D" />
    </g>

    <circle cx="100" cy="74" r="10" fill="#141416" stroke="#FF0099" strokeWidth="2" />
    <path d="M100 68 L103 74 L100 80 L97 74 Z" fill="#FF0099" />
  </svg>
);

export const BrokenLinkIllustration = () => (
  <svg
    width="180"
    height="132"
    viewBox="0 0 180 132"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <rect x="20" y="18" width="140" height="96" rx="16" fill="#1B1B1E" stroke="rgba(255,255,255,0.14)" />
    <path d="M44 74 C58 52, 74 52, 82 64" stroke="#1E90FF" strokeWidth="3" strokeLinecap="round" strokeDasharray="5 5" />
    <path d="M98 72 C108 82, 124 80, 136 58" stroke="#FF0099" strokeWidth="3" strokeLinecap="round" strokeDasharray="5 5" />
    <path d="M86 54 L90 46 M94 56 L100 50 M88 78 L84 86" stroke="#00FF85" strokeWidth="2.2" strokeLinecap="round" />
    <circle cx="44" cy="74" r="7" fill="#1E90FF" stroke="#FFFFFF" strokeWidth="2" />
    <circle cx="136" cy="58" r="7" fill="#FF0099" stroke="#FFFFFF" strokeWidth="2" />
  </svg>
);
