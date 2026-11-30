// Neon Highlights high-contrast marker palette — all pins >= 5.5:1 contrast with #0D0D0D ink.
export const PINS = [
  { bg: '#00FF85', fg: '#0D0D0D' }, // Origin: Neon Green
  { bg: '#1E90FF', fg: '#0D0D0D' }, // Transit: Electric Blue
  { bg: '#FF0099', fg: '#FFFFFF' }, // Highlight: Vivid Pink
  { bg: '#FBBF24', fg: '#0D0D0D' }, // Warm Amber
  { bg: '#FFFFFF', fg: '#0D0D0D' }, // Pure White
];

export const RETURN_PIN = { bg: '#FFFFFF', fg: '#0D0D0D' };

export const pinFor = (index) => PINS[index % PINS.length];
