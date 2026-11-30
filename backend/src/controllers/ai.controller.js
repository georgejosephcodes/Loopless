const { getAIAutofillPlaces } = require('../services/ai.service');
const { runPlanGraph } = require('../agent/graph');
const { initSSE } = require('../agent/stream');

/**
 * POST /api/ai-autofill
 * Mode A helper: user typed a city/anchor + category → get suggested stops to add manually.
 * No LangGraph — single Gemini call + geocoding (fast).
 */
async function aiAutofill(req, res) {
  const {
    startPlace,
    lat,
    lng,
    radiusKm = 25,
    maxStops = 5,
    category = 'Mixed',
  } = req.body;

  if (!startPlace || lat == null || lng == null) {
    return res.status(400).json({ error: 'Starting place, latitude, and longitude are required.' });
  }

  const places = await getAIAutofillPlaces({ startPlace, lat, lng, radiusKm, maxStops, category });

  if (!places.length) {
    return res.status(500).json({ error: 'Could not generate autofill places.' });
  }

  res.json({ places });
}

/**
 * POST /api/ai-plan
 * Mode B: natural language → full LangGraph agentic graph → SSE stream.
 *
 * Streams step-by-step progress events, then emits the final result.
 * Frontend connects via EventSource or fetch with ReadableStream.
 *
 * SSE event shape: { step, status, label, data? }
 * Final event: { step: 99, status: "done", data: { places, distanceMatrix, ... } }
 */
async function aiPlan(req, res) {
  const { prompt, userLocation } = req.body;

  if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
    return res.status(400).json({ error: 'A trip description is required.' });
  }

  // Start SSE stream
  initSSE(res);

  // Handle client disconnect gracefully (listen on res, not req — req closes once body is read)
  res.on('close', () => {
    if (!res.writableEnded) res.end();
  });

  // Run the full agentic graph (streams events internally, closes res when done)
  await runPlanGraph(prompt.trim(), res, userLocation ?? null);
}

module.exports = { aiAutofill, aiPlan };
