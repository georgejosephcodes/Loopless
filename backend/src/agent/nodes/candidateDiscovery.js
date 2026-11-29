/**
 * Node 2 — Candidate Discovery Agent
 * Input:  state.intent, state.maxStops, state.rejectedNames (feedback from Node 3 retries)
 * Output: state.candidates (array of POI name strings)
 *
 * Asks Gemini for candidate POI names. On retry loops, it receives rejected
 * names and explicitly asks for replacements.
 */

const { GoogleGenerativeAI } = require('@google/generative-ai');
const { GEMINI_API_KEY } = require('../../config/env');

const genAI = new GoogleGenerativeAI(GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: 'gemini-2.0-flash' });

async function candidateDiscovery(state) {
  const { intent, maxStops, rejectedNames, validStops } = state;

  // How many more stops do we still need?
  const stillNeeded = maxStops - (validStops?.length ?? 0);
  // Ask for extra candidates to have buffer for geocoding failures
  const askFor = stillNeeded + Math.ceil(stillNeeded * 0.5);

  const rejectedNote = rejectedNames?.length
    ? `\n\nIMPORTANT: The following places were previously rejected (outside radius or failed geocoding). Do NOT suggest them again:\n${rejectedNames.map(n => `- ${n}`).join('\n')}\nSuggest ${stillNeeded} different replacements instead.`
    : '';

  const prompt = `
You are a local travel expert. Suggest real, visitable places for a trip.

Destination: ${intent.city}
Anchor point: ${intent.referenceLocation || intent.city}
Search radius: ${intent.radiusKm} km
Interests: ${(intent.categories || ['Mixed']).join(', ')}
Pace: ${intent.pace || 'normal'}
Need: ${askFor} candidate places (we will validate coordinates and may need extras)
${rejectedNote}

Rules:
- Only suggest real, existing places
- All places MUST be within ${intent.radiusKm} km of the anchor point
- Use full names for reliable geocoding (e.g. "Mattancherry Palace, Kochi" not "Mattancherry Palace")
- No duplicates
- No made-up places
- Prioritize well-known venues that geocode reliably

Return ONLY a valid JSON array of place name strings:
["Place 1, City", "Place 2, City", ...]

No markdown. No explanation.
`;

  const result = await model.generateContent(prompt);
  const rawText = result.response.text().replace(/```json/g, '').replace(/```/g, '').trim();

  let candidates;
  try {
    candidates = JSON.parse(rawText);
    if (!Array.isArray(candidates)) throw new Error('Not an array');
  } catch {
    throw new Error('Candidate discovery: failed to parse Gemini response as JSON array');
  }

  return { candidates };
}

module.exports = { candidateDiscovery };

