/**
 * Node 6 — Itinerary Narrator Agent
 * Input:  state.validStops, state.orderedIndices, state.intent,
 *         state.durationMatrix, state.distanceMatrix
 * Output: state.itinerary (final ordered stop list with travel info + a brief description)
 *
 * Reorders stops by TSP result, computes leg distances/durations,
 * then asks Gemini to add a one-line reason/description for each stop.
 */

const { GoogleGenerativeAI } = require('@google/generative-ai');
const { GEMINI_API_KEY } = require('../../config/env');

const genAI = new GoogleGenerativeAI(GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: 'gemini-2.0-flash' });

async function itineraryNarrator(state) {
  const { validStops, orderedIndices, durationMatrix, distanceMatrix, intent } = state;

  // Build ordered stop list
  const orderedStops = orderedIndices.map((idx, position) => {
    const stop = validStops[idx];
    const prevIdx = position > 0 ? orderedIndices[position - 1] : null;

    const travelFromPrev = prevIdx !== null && durationMatrix?.[prevIdx]?.[idx] != null
      ? {
          durationSecs: durationMatrix[prevIdx][idx],
          distanceMetres: distanceMatrix?.[prevIdx]?.[idx] ?? 0,
        }
      : null;

    return {
      name: stop.name,
      lat: stop.lat,
      lng: stop.lng,
      position,
      travelFromPrev,
    };
  });

  // Ask Gemini for a brief description of each stop in context of the trip
  const stopNames = orderedStops.map((s, i) => `${i + 1}. ${s.name}`).join('\n');

  const prompt = `
You are a travel guide. For this ${intent.pace || 'normal'}-paced trip in ${intent.city}, give a one-sentence description for each stop that explains why it matches the traveller's interests: ${(intent.categories || ['Mixed']).join(', ')}.

Stops in visit order:
${stopNames}

Return ONLY a valid JSON array of description strings (one per stop, same order):
["Description for stop 1", "Description for stop 2", ...]

Keep each description under 20 words. No markdown. No numbering in the strings.
`;

  let descriptions = orderedStops.map(() => '');
  try {
    const result = await model.generateContent(prompt);
    const rawText = result.response.text().replace(/```json/g, '').replace(/```/g, '').trim();
    const parsed = JSON.parse(rawText);
    if (Array.isArray(parsed)) {
      descriptions = parsed;
    }
  } catch (err) {
    console.warn('Itinerary narrator Gemini description failed (using empty):', err.message);
  }

  const itinerary = orderedStops.map((stop, i) => ({
    ...stop,
    description: descriptions[i] || '',
  }));

  return { itinerary };
}

module.exports = { itineraryNarrator };

