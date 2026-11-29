// Night Atlas high-contrast marker palette — all pins >= 5.5:1 contrast with dark ink.
export const PINS = [
  { bg: '#FF6B4A', fg: '#0B0E14' }, // Origin: Signal Vermilion
  { bg: '#4D8BFF', fg: '#08101E' }, // Transit Cobalt
  { bg: '#2DD4BF', fg: '#061A17' }, // Discovery Teal
  { bg: '#FBBF24', fg: '#0B0E14' }, // Luminous Amber
  { bg: '#38BDF8', fg: '#08101E' }, // Sky Cyan
];

export const RETURN_PIN = { bg: '#F2F5F9', fg: '#0B0E14' };

export const pinFor = (index) => PINS[index % PINS.length];
