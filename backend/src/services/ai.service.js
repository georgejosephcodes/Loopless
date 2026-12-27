const llm = require('../config/llm');
const { extractLlmText, parseLlmJson, invokeLlm } = require('../utils/llm');
const { promptData, PROMPT_DATA_RULE, cleanNames } = require('../utils/promptData');
const CATEGORY_MAP = require('../constants/categories');
const { norm, haversineDistance } = require('../utils/geo');
const { geocodePlace } = require('./geocode.service');
const { getCache, setCache } = require('./cache.service');

/**
 * 6. AI AUTOFILL LOGIC
 */
async function getAIAutofillPlaces({ startPlace, lat, lng, radiusKm, maxStops, category }) {
  try {
    if (!Object.hasOwn(CATEGORY_MAP, category)) category = 'Mixed';
    const cacheKey = `ai:${startPlace}:${norm(lat)},${norm(lng)}:${radiusKm}:${maxStops}:${category}`;

    const cached = await getCache(cacheKey);

    if (cached) {
      return JSON.parse(cached);
    }

    const categoryPrompt = CATEGORY_MAP[category];

    // Ask Gemini for nearby place names only
    const prompt = `
You are an expert local travel planner.

${PROMPT_DATA_RULE}

Starting from: ${promptData(startPlace)}
Coordinates: ${lat}, ${lng}
Maximum radius: ${radiusKm} km
Category focus: ${categoryPrompt}
Number of places needed: ${maxStops}

Rules:
- Suggest ONLY real existing places
- All places MUST realistically be within ${radiusKm} km
- Prioritize geographic closeness
- Prioritize relevance to category
- No duplicates
- No fake places
- Prefer well-known accurate names for geocoding

Return ONLY valid JSON array:
["Place 1", "Place 2", "Place 3"]

No markdown.
No explanation.
`;
    const geminiResult = await invokeLlm(llm, prompt);
    const rawText = extractLlmText(geminiResult);

    let suggestedPlaces = [];

    try {
      // A few extra names replace the ones the map service cannot find.
      suggestedPlaces = cleanNames(parseLlmJson(rawText, 'array'), maxStops * 2);
    } catch {
      console.error('Gemini JSON parse failed:', rawText);
      return [];
    }

    const verifiedPlaces = [];
    const usedCoords = new Set();

    for (const placeName of suggestedPlaces) {
      const geocoded = await geocodePlace(placeName);
      if (!geocoded) continue;

      const { lat: placeLat, lng: placeLng, formatted } = geocoded;

      // Radius filter
      const distance = haversineDistance(
        Number(lat),
        Number(lng),
        Number(placeLat),
        Number(placeLng)
      );

      if (distance > radiusKm) continue;

      // Duplicate coordinate filter
      const coordKey = `${Number(placeLat).toFixed(4)},${Number(placeLng).toFixed(4)}`;

      if (usedCoords.has(coordKey)) continue;

      usedCoords.add(coordKey);

      verifiedPlaces.push({
        name: formatted || placeName,
        lat: placeLat,
        lng: placeLng,
      });

      if (verifiedPlaces.length >= maxStops) break;
    }
    // An empty list often means the geocoder was down. Do not keep that for 7 days.
    if (verifiedPlaces.length) {
      await setCache(cacheKey, 604800, JSON.stringify(verifiedPlaces));
    }

    return verifiedPlaces;

  } catch (err) {
    console.error('AI Autofill failed:', err.message);
    return [];
  }
}

module.exports = { getAIAutofillPlaces };
