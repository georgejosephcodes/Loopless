/**
 * Node 2 — Candidate Discovery Agent
 * Input:  state.intent, state.maxStops, state.rejectedNames (feedback from Node 3 retries)
 * Output: state.candidates (array of POI name strings)
 *
 * Asks Gemini for candidate POI names. On retry loops, it receives rejected
 * names and explicitly asks for replacements.
 */

const llm = require('../../config/llm');
const { extractLlmText, parseLlmJson, invokeLlm } = require('../../utils/llm');
const { promptData, PROMPT_DATA_RULE, cleanNames } = require('../../utils/promptData');

async function candidateDiscovery(state) {
  const { intent, maxStops, rejectedNames, validStops } = state;

  // How many more stops do we still need?
  const stillNeeded = Math.max(1, maxStops - (validStops?.length ?? 0));
  // Ask for extra candidates to have buffer for geocoding failures
  const askFor = Math.min(stillNeeded + Math.ceil(stillNeeded * 0.5), 15);

  const alreadyPicked = (validStops || []).map((s) => s.name).filter(Boolean);
  const avoidList = [...alreadyPicked, ...(rejectedNames || [])];
  const rejectedNote = avoidList.length
    ? `\n\nIMPORTANT: Do NOT suggest any of these places again (already selected, outside radius, or failed geocoding):\n${avoidList.map((n) => `- ${promptData(n)}`).join('\n')}\nSuggest ${stillNeeded} different replacements instead.`
    : '';

  const prompt = `
You are a local travel expert. Suggest real, visitable places for a trip.

${PROMPT_DATA_RULE}

Destination: ${promptData(intent.city)}
Anchor point: ${promptData(intent.referenceLocation || intent.city)}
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

  const result = await invokeLlm(llm, prompt);
  const rawText = extractLlmText(result);

  let candidates;
  try {
    candidates = parseLlmJson(rawText, 'array');
    if (!Array.isArray(candidates)) throw new Error('Not an array');
  } catch {
    throw new Error('Candidate discovery: failed to parse Gemini response as JSON array');
  }

  const seen = new Set(avoidList.map((n) => String(n).split(',')[0].trim().toLowerCase()).filter(Boolean));
  const cleaned = [];
  for (const name of cleanNames(candidates, askFor)) {
    const base = name.split(',')[0].trim().toLowerCase();
    if (!base || seen.has(base)) continue;
    seen.add(base);
    cleaned.push(name);
  }

  return { candidates: cleaned };
}

module.exports = { candidateDiscovery };

