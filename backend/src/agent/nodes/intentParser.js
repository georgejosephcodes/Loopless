/**
 * Node 1 — Intent & Constraints Parser
 * Input:  state.userPrompt
 * Output: state.intent, state.maxStops
 *
 * Uses Gemini to extract structured constraints from the user's NL description.
 */

const { GoogleGenerativeAI } = require('@google/generative-ai');
const { GEMINI_API_KEY } = require('../../config/env');

const genAI = new GoogleGenerativeAI(GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: 'gemini-2.0-flash' });

async function intentParser(state) {
  const prompt = `
You are a travel intent extraction engine. Parse the user's travel description into a structured JSON object.

User description: "${state.userPrompt}"

Extract:
- city: main destination city/region
- referenceLocation: specific landmark or neighborhood as the anchor point (use city if not specified)
- radiusKm: search radius in km (number, default 20 if not specified)
- categories: array of interest types from: ["Cafes", "Historical", "Nature", "Shopping", "Religious", "Art", "Food", "Hidden Gems", "Adventure", "Nightlife", "Mixed"]
- pace: "quick" | "normal" | "leisurely" (default "normal")
- maxStops: number of stops requested (default 5, max 10)
- dayDuration: trip length hint in hours (default 8)

If the prompt is meaningless or no destination can be determined, return { "error": "INVALID_PROMPT" }.

Return ONLY valid JSON, no markdown, no explanation.
`;

  const result = await model.generateContent(prompt);
  const rawText = result.response.text().replace(/```json/g, '').replace(/```/g, '').trim();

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

