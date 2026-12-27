/**
 * Node 1 — Intent & Constraints Parser
 * Input:  state.userPrompt
 * Output: state.intent, state.maxStops
 *
 * Uses Gemini to extract structured constraints from the user's NL description.
 */

const llm = require('../../config/llm');
const { extractLlmText, parseLlmJson, invokeLlm } = require('../../utils/llm');
const { promptData, PROMPT_DATA_RULE } = require('../../utils/promptData');

const CATEGORIES = ['Cafes', 'Historical', 'Nature', 'Shopping', 'Religious', 'Art', 'Food', 'Hidden Gems', 'Adventure', 'Nightlife', 'Mixed'];
const PACES = ['quick', 'normal', 'leisurely'];

const NEAR_ME_RE = /\b(near me|around me|nearby|my location|current location)\b/i;

function hasValidLocation(loc) {
  return Boolean(loc && Number.isFinite(Number(loc.lat)) && Number.isFinite(Number(loc.lng)));
}

async function intentParser(state) {
  const hasLoc = hasValidLocation(state.userLocation);
  const asksNearMe = NEAR_ME_RE.test(state.userPrompt || '');
  if (asksNearMe && !hasLoc) {
    return { error: 'Enable location access on the map or include a city name in your trip description.' };
  }

  const locationHint = hasLoc
    ? `\nThe user's current GPS location is: lat=${Number(state.userLocation.lat).toFixed(5)}, lng=${Number(state.userLocation.lng).toFixed(5)}. If the prompt says "near me", "around me", "nearby", "my location", "current location", or similar, set "useUserLocation": true, infer the nearest city/town name for "city", and use that city for "referenceLocation".`
    : '';

  const prompt = `
You are a travel intent extraction engine. Parse the user's travel description into a structured JSON object.

${PROMPT_DATA_RULE}

User description: ${promptData(state.userPrompt, 500)}${locationHint}

Extract:
- city: main destination city/region
- referenceLocation: specific landmark or main hub city as the anchor point (if the destination is a state/region like Goa or Kerala without a specific town, pick its main central hub e.g. "Panaji, Goa" or "Kochi, Kerala")
- radiusKm: search radius in km (number: preserve exact number if specified; otherwise default to 20 for a single city/neighborhood, or 60-80 for a state/region/island or multi-day trip like "3-day")
- useUserLocation: boolean (true ONLY if the prompt refers to the user's current/nearby location and GPS coordinates were provided; otherwise false)
- categories: array of interest types from: ${JSON.stringify(CATEGORIES)}
- pace: "quick" | "normal" | "leisurely" (default "normal")
- maxStops: number of stops requested (default 5, max 10)
- dayDuration: trip length hint in hours (default 8)

If the prompt is meaningless or no destination can be determined, return { "error": "INVALID_PROMPT" }.

Return ONLY valid JSON, no markdown, no explanation.
`;

  const result = await invokeLlm(llm, prompt);
  const rawText = extractLlmText(result);

  let intent;
  try {
    intent = parseLlmJson(rawText, 'object');
    if (!intent || typeof intent !== 'object' || Array.isArray(intent)) {
      throw new Error('Not an object');
    }
  } catch {
    throw new Error('Intent parser: failed to parse Gemini response as JSON');
  }

  if (intent.error === 'INVALID_PROMPT') {
    return { error: 'Could not understand your trip description. Please rephrase.' };
  }

  // The next prompts and the browser use these fields, so keep only what we expect.
  const shortText = (value) => (typeof value === 'string' ? value.trim().slice(0, 100) : '');
  const categories = Array.isArray(intent.categories) ? intent.categories.filter((c) => CATEGORIES.includes(c)) : [];
  intent = {
    city: shortText(intent.city),
    referenceLocation: shortText(intent.referenceLocation),
    radiusKm: intent.radiusKm,
    useUserLocation: intent.useUserLocation === true,
    categories: categories.length ? categories : ['Mixed'],
    pace: PACES.includes(intent.pace) ? intent.pace : 'normal',
    maxStops: intent.maxStops,
  };

  if (intent.useUserLocation && !hasLoc) {
    return { error: 'Enable location access on the map or include a city name in your trip description.' };
  }

  const hasAnchorName = Boolean(String(intent.referenceLocation || intent.city || '').trim());
  if (!intent.useUserLocation && !hasAnchorName) {
    return { error: 'Could not determine a destination. Please mention a city or enable location access.' };
  }

  if (intent.useUserLocation && !String(intent.city || '').trim()) {
    intent.city = 'near you';
  }

  const parsedRadius = Number(String(intent.radiusKm ?? '').replace(/[^\d.]/g, ''));
  intent.radiusKm = Number.isFinite(parsedRadius) && parsedRadius > 0
    ? Math.min(Math.max(parsedRadius, 1), 250)
    : 20;

  const maxStops = Math.min(Math.max(Number(intent.maxStops) || 5, 2), 10);

  return { intent, maxStops };
}

module.exports = { intentParser };

