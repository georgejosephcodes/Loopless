/**
 * Node 1 — Intent & Constraints Parser
 * Input:  state.userPrompt
 * Output: state.intent, state.maxStops
 *
 * Uses Gemini to extract structured constraints from the user's NL description.
 */

const llm = require('../../config/llm');
const { extractLlmText } = require('../../utils/llm');

async function intentParser(state) {
  const locationHint = state.userLocation
    ? `\nThe user's current GPS location is: lat=${state.userLocation.lat.toFixed(5)}, lng=${state.userLocation.lng.toFixed(5)}. If the prompt says "near me", "around me", "my location", "current location", or similar, set "useUserLocation": true, infer the nearest city/town name for "city", and use that city for "referenceLocation".`
    : '';

  const prompt = `
You are a travel intent extraction engine. Parse the user's travel description into a structured JSON object.

User description: "${state.userPrompt}"${locationHint}

Extract:
- city: main destination city/region
- referenceLocation: specific landmark or main hub city as the anchor point (if the destination is a state/region like Goa or Kerala without a specific town, pick its main central hub e.g. "Panaji, Goa" or "Kochi, Kerala")
- radiusKm: search radius in km (number: preserve exact number if specified; otherwise default to 20 for a single city/neighborhood, or 60-80 for a state/region/island or multi-day trip like "3-day")
- useUserLocation: boolean (true ONLY if the prompt refers to the user's current/nearby location and GPS coordinates were provided; otherwise false)
- categories: array of interest types from: ["Cafes", "Historical", "Nature", "Shopping", "Religious", "Art", "Food", "Hidden Gems", "Adventure", "Nightlife", "Mixed"]
- pace: "quick" | "normal" | "leisurely" (default "normal")
- maxStops: number of stops requested (default 5, max 10)
- dayDuration: trip length hint in hours (default 8)

If the prompt is meaningless or no destination can be determined, return { "error": "INVALID_PROMPT" }.

Return ONLY valid JSON, no markdown, no explanation.
`;

  const result = await llm.invoke(prompt);
  const rawText = extractLlmText(result);

  let intent;
  try {
    intent = JSON.parse(rawText);
  } catch {
    throw new Error('Intent parser: failed to parse Gemini response as JSON');
  }

  if (intent.error === 'INVALID_PROMPT') {
    return { error: 'Could not understand your trip description. Please rephrase.' };
  }

  const maxStops = Math.min(Math.max(Number(intent.maxStops) || 5, 2), 10);

  return { intent, maxStops };
}

module.exports = { intentParser };

