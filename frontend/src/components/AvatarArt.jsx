import React from 'react';

const BG_PALETTES = [
  { bg: '#13316E', ring: '#4D8BFF', star: '#82B1FF' },
  { bg: '#0B4D44', ring: '#2DD4BF', star: '#5EEAD4' },
  { bg: '#6E2618', ring: '#FF6B4A', star: '#FF947A' },
  { bg: '#1B2538', ring: '#38BDF8', star: '#7DD3FC' },
  { bg: '#5C3409', ring: '#FBBF24', star: '#FCD34D' },
];

const SKIN_TONES = ['#F6CFA6', '#E5B27A', '#C98A55', '#8F5A34', '#FADBC0'];
const JACKET_COLORS = ['#4D8BFF', '#2DD4BF', '#FF6B4A', '#FBBF24', '#38BDF8'];
const HAIR_COLORS = ['#141821', '#3B281E', '#6B3F28', '#D97706', '#2A3342'];

function pick(arr, seed, salt) {
  const n = Math.abs((seed * 2654435761 + salt * 1013904223) | 0);
  return arr[n % arr.length];
}

function pickIndex(len, seed, salt) {
  const n = Math.abs((seed * 2654435761 + salt * 1013904223) | 0);
  return n % len;
}

/**
 * Procedural cartoon explorer SVG avatar (in-memory seed, non-persistent).
 */
const AvatarArt = ({ seed = 42, size = 34 }) => {
  const palette = pick(BG_PALETTES, seed, 1);
  const skin = pick(SKIN_TONES, seed, 2);
  const jacket = pick(JACKET_COLORS, seed, 3);
  const hair = pick(HAIR_COLORS, seed, 4);
  const hatStyle = pickIndex(5, seed, 5); // 0: beanie, 1: cap, 2: headphones, 3: bucket/explorer, 4: hair swoop
  const eyeStyle = pickIndex(4, seed, 6); // 0: bright, 1: glasses, 2: shades, 3: wink

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      style={{ display: 'block' }}
    >
      {/* Night atlas backdrop + subtle topo orbit */}
      <rect width="40" height="40" rx="20" fill={palette.bg} />
      <circle cx="20" cy="20" r="16" stroke={palette.ring} strokeOpacity="0.28" strokeWidth="1" strokeDasharray="3 3" />
      <circle cx="8.5" cy="10" r="1.2" fill={palette.star} fillOpacity="0.8" />
      <circle cx="32" cy="11.5" r="1" fill={palette.star} fillOpacity="0.7" />

      {/* Shoulders / explorer jacket */}
      <path d="M8 40 C9.5 31.5, 14 29, 20 29 C26 29, 30.5 31.5, 32 40 Z" fill={jacket} />
      <path d="M16.5 29.5 L20 34.5 L23.5 29.5" stroke="#0B0E14" strokeOpacity="0.35" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />

      {/* Neck & Ears */}
      <rect x="17.2" y="25" width="5.6" height="5.5" rx="2.5" fill={skin} />
      <circle cx="11.5" cy="20" r="2.2" fill={skin} />
      <circle cx="28.5" cy="20" r="2.2" fill={skin} />

      {/* Head */}
      <rect x="12" y="11.5" width="16" height="15.5" rx="7.8" fill={skin} />

      {/* Hair / Headwear */}
      {hatStyle === 0 && (
        <>
          <circle cx="20" cy="7.5" r="2.6" fill={palette.star} />
          <path d="M11.5 16 C11.8 10.2, 15.4 8, 20 8 C24.6 8, 28.2 10.2, 28.5 16 Z" fill={palette.ring} />
          <rect x="11" y="14.2" width="18" height="3.2" rx="1.6" fill="#0B0E14" fillOpacity="0.35" />
        </>
      )}
      {hatStyle === 1 && (
        <>
          <path d="M12 15.5 C12 10, 15.5 8, 20 8 C24.5 8, 28 10, 28 15.5 Z" fill={palette.ring} />
          <path d="M11.5 15 H31.5 C31.5 16.5, 29 17.2, 26 17.2 H11.5 Z" fill={palette.star} />
        </>
      )}
      {hatStyle === 2 && (
        <>
          <path d="M12 16 C12 10.5, 16 8.5, 20.5 8.5 C25 8.5, 28 11, 28 15.5 C25.5 13, 15 13, 12 16 Z" fill={hair} />
          <path d="M10.5 19.5 C10.5 11.5, 14.5 7.5, 20 7.5 C25.5 7.5, 29.5 11.5, 29.5 19.5" stroke={palette.star} strokeWidth="2.2" strokeLinecap="round" />
          <rect x="8.8" y="17" width="3.2" height="6" rx="1.6" fill={palette.ring} />
          <rect x="28" y="17" width="3.2" height="6" rx="1.6" fill={palette.ring} />
        </>
      )}
      {hatStyle === 3 && (
        <>
          <path d="M13 14.5 C13.5 10, 16 8.5, 20 8.5 C24 8.5, 26.5 10, 27 14.5 Z" fill="#1E293B" />
          <ellipse cx="20" cy="14.6" rx="11" ry="2.2" fill={palette.ring} />
        </>
      )}
      {hatStyle === 4 && (
        <path
          d="M11.8 16.5 C11.5 11, 15 7.8, 20.2 8 C24.5 8.2, 28.5 10.8, 28.2 16 C26.2 13.5, 23 12.2, 19.5 13 C16.5 13.6, 13.8 14.8, 11.8 16.5 Z"
          fill={hair}
        />
      )}

      {/* Eyes / Eyewear */}
      {eyeStyle === 0 && (
        <>
          <circle cx="16.4" cy="19.2" r="1.35" fill="#11161F" />
          <circle cx="23.6" cy="19.2" r="1.35" fill="#11161F" />
          <circle cx="16.9" cy="18.7" r="0.45" fill="#FFFFFF" />
          <circle cx="24.1" cy="18.7" r="0.45" fill="#FFFFFF" />
        </>
      )}
      {eyeStyle === 1 && (
        <>
          <circle cx="16.4" cy="19.2" r="1.1" fill="#11161F" />
          <circle cx="23.6" cy="19.2" r="1.1" fill="#11161F" />
          <circle cx="16.2" cy="19.2" r="2.7" stroke="#0B0E14" strokeWidth="1.2" />
          <circle cx="23.8" cy="19.2" r="2.7" stroke="#0B0E14" strokeWidth="1.2" />
          <path d="M18.9 19.2 H21.1" stroke="#0B0E14" strokeWidth="1.2" />
        </>
      )}
      {eyeStyle === 2 && (
        <>
          <rect x="13.2" y="17.2" width="5.8" height="4" rx="1.6" fill="#0B0E14" />
          <rect x="21" y="17.2" width="5.8" height="4" rx="1.6" fill="#0B0E14" />
          <path d="M19 18.8 H21" stroke="#0B0E14" strokeWidth="1.4" />
          <path d="M14.2 18.2 L16.2 18.2" stroke="#FFFFFF" strokeOpacity="0.45" strokeWidth="0.9" strokeLinecap="round" />
          <path d="M22 18.2 L24 18.2" stroke="#FFFFFF" strokeOpacity="0.45" strokeWidth="0.9" strokeLinecap="round" />
        </>
      )}
      {eyeStyle === 3 && (
        <>
          <circle cx="16.4" cy="19.2" r="1.35" fill="#11161F" />
          <circle cx="16.9" cy="18.7" r="0.45" fill="#FFFFFF" />
          <path d="M22 19.3 Q23.6 18 25.2 19.3" stroke="#11161F" strokeWidth="1.5" strokeLinecap="round" fill="none" />
        </>
      )}

      {/* Friendly smile */}
      <path d="M17.5 22.8 Q20 24.8 22.5 22.8" stroke="#11161F" strokeWidth="1.4" strokeLinecap="round" fill="none" />
    </svg>
  );
};

export default AvatarArt;

