/**
 * Node 6 — Itinerary Narrator Agent
 * Input:  state.validStops, state.orderedIndices, state.intent,
 *         state.durationMatrix, state.distanceMatrix
 * Output: state.itinerary (final ordered stop list with travel info + a brief description)
 *
 * Reorders stops by TSP result, computes leg distances/durations,
 * then asks Gemini to add a one-line reason/description for each stop.
 */

const llm = require('../../config/llm');
const { extractLlmText, parseLlmJson, invokeLlm } = require('../../utils/llm');
const { promptData, PROMPT_DATA_RULE } = require('../../utils/promptData');

const MAX_DESCRIPTION_LENGTH = 200;

async function itineraryNarrator(state) {
  const { validStops, orderedIndices, durationMatrix, distanceMatrix, intent } = state;

  // Build ordered stop list
  const orderedStops = orderedIndices
    .map((idx) => ({ idx, stop: validStops[idx] }))
    .filter((entry) => Boolean(entry.stop))
    .map(({ idx, stop }, position, arr) => {
      const prevIdx = position > 0 ? arr[position - 1].idx : null;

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
        originalIdx: idx,
        position,
        travelFromPrev,
      };
    });

  // Ask Gemini for a brief description of each stop in context of the trip
  const stopNames = orderedStops.map((s, i) => `${i + 1}. ${promptData(s.name)}`).join('\n');

  const prompt = `
You are a travel guide. For this ${intent.pace || 'normal'}-paced trip in ${promptData(intent.city)}, give a one-sentence description for each stop that explains why it matches the traveller's interests: ${(intent.categories || ['Mixed']).join(', ')}.

${PROMPT_DATA_RULE}

Stops in visit order:
${stopNames}

Return ONLY a valid JSON array of description strings (one per stop, same order):
["Description for stop 1", "Description for stop 2", ...]

Keep each description under 20 words. No markdown. No numbering in the strings.
`;

  let descriptions = orderedStops.map(() => '');
  try {
    const result = await invokeLlm(llm, prompt);
    const rawText = extractLlmText(result);
    const parsed = parseLlmJson(rawText, 'array');
    if (Array.isArray(parsed)) {
      descriptions = parsed;
    }
  } catch (err) {
    console.warn('Itinerary narrator Gemini description failed (using empty):', err.message);
  }

  const itinerary = orderedStops.map((stop, i) => ({
    ...stop,
    description: typeof descriptions[i] === 'string' ? descriptions[i].slice(0, MAX_DESCRIPTION_LENGTH) : '',
  }));

  return { itinerary };
}

module.exports = { itineraryNarrator };

