/**
 * LangGraph Agent Graph — Loopless Trip Planner
 *
 * Graph flow:
 *   intentParser → candidateDiscovery → geospatialValidator
 *     ↑ (retry if not enough valid stops, max 3 retries)     ↓
 *                                               roadMatrixBuilder → tspSolver → itineraryNarrator → END
 *
 * Each node is passed the full state and returns a partial update.
 * The SSE writer (res) is threaded through so each node can emit step progress.
 */

const { createInitialState } = require('./state');
const { sendStep, sendError, sendDone } = require('./stream');

const { intentParser }        = require('./nodes/intentParser');
const { candidateDiscovery }  = require('./nodes/candidateDiscovery');
const { geospatialValidator } = require('./nodes/geospatialValidator');
const { roadMatrixBuilder }   = require('./nodes/roadMatrixBuilder');
const { tspSolver }           = require('./nodes/tspSolver');
const { itineraryNarrator }   = require('./nodes/itineraryNarrator');
const { getORSRouteGeometry } = require('../services/ors.service');

const MAX_RETRIES = 3;

/**
 * Run the full agentic planning graph, streaming SSE step events to res.
 *
 * @param {string} userPrompt - The user's natural language trip description
 * @param {import('express').Response} res - Express response (SSE stream)
 */
async function runPlanGraph(userPrompt, res, userLocation = null) {
  let state = createInitialState(userPrompt, userLocation);

  try {
    // ── Node 1: Intent Parser ──────────────────────────────────────────────
    sendStep(res, 1, 'active', 'Parsing your trip description...');
    const intentUpdate = await intentParser(state);
    state = { ...state, ...intentUpdate };

    if (state.error) return sendError(res, state.error);

    sendStep(res, 1, 'done', 'Intent parsed', {
      city: state.intent.city,
      radius: `${state.intent.radiusKm} km`,
      categories: state.intent.categories,
      maxStops: state.maxStops,
    });

    // ── Nodes 2 + 3: Discovery → Validation loop ──────────────────────────
    while (state.validStops.length < state.maxStops && state.retryCount <= MAX_RETRIES) {
      const isRetry = state.retryCount > 0;
      const discoveryLabel = isRetry
        ? `Finding ${state.maxStops - state.validStops.length} replacement stops (attempt ${state.retryCount + 1})...`
        : 'Discovering candidate places...';

      // Node 2
      sendStep(res, 2, 'active', discoveryLabel);
      const discoveryUpdate = await candidateDiscovery(state);
      state = { ...state, ...discoveryUpdate };
      sendStep(res, 2, 'done', `${state.candidates.length} candidates found`);

      // Node 3
      sendStep(res, 3, 'active', 'Validating GPS coordinates via Geoapify...');
      const validatorUpdate = await geospatialValidator(state);
      state = { ...state, ...validatorUpdate };
      sendStep(res, 3, 'done',
        `${state.validStops.length}/${state.maxStops} stops validated`,
        { validCount: state.validStops.length, rejectedCount: state.rejectedNames.length }
      );

      if (state.validStops.length >= state.maxStops) break;

      state = { ...state, retryCount: state.retryCount + 1 };

      if (state.retryCount > MAX_RETRIES) {
        // Not enough stops but hit retry limit — continue with what we have
        if (state.validStops.length < 2) {
          return sendError(res, 'Could not find enough valid places for this trip. Try a broader radius or different location.');
        }
        break;
      }
    }

    // ── Node 4: Road Matrix ────────────────────────────────────────────────
    sendStep(res, 4, 'active', 'Building road distance matrix via OpenRouteService...');
    const matrixUpdate = await roadMatrixBuilder(state);
    state = { ...state, ...matrixUpdate };
    sendStep(res, 4, 'done', `${state.validStops.length}×${state.validStops.length} distance matrix ready`);

    // ── Node 5: TSP Solver ─────────────────────────────────────────────────
    sendStep(res, 5, 'active', 'Solving optimal route with C++ Held-Karp TSP solver...');
    const tspUpdate = await tspSolver(state);
    state = { ...state, ...tspUpdate };
    sendStep(res, 5, 'done', 'Optimal route computed');

    // ── Node 6: Itinerary Narrator + Road Polyline Geometry ────────────────
    sendStep(res, 6, 'active', 'Generating itinerary descriptions...');
    const orderedStopsForGeometry = state.orderedIndices.map((idx) => state.validStops[idx]).filter(Boolean);
    const closedLoop = orderedStopsForGeometry.length >= 2
      ? [...orderedStopsForGeometry, orderedStopsForGeometry[0]]
      : orderedStopsForGeometry;

    const [narratorUpdate, routeGeometry] = await Promise.all([
      itineraryNarrator(state),
      closedLoop.length >= 2 ? getORSRouteGeometry(closedLoop) : Promise.resolve([]),
    ]);
    state = { ...state, ...narratorUpdate };
    sendStep(res, 6, 'done', 'Itinerary ready');

    // ── DONE: Send final result ────────────────────────────────────────────
    sendDone(res, {
      places: state.itinerary,          // ordered stops with lat/lng/originalIdx/description
      validStops: state.validStops,     // raw validated stops (for optimize re-run)
      distanceMatrix: state.distanceMatrix,
      durationMatrix: state.durationMatrix,
      estimatedMatrix: state.estimatedMatrix,
      orderedIndices: state.orderedIndices,
      distance: ((state.totalDistanceMetres || 0) / 1000).toFixed(2),
      routeGeometry: Array.isArray(routeGeometry) ? routeGeometry : [],
      intent: state.intent,
    });

  } catch (err) {
    console.error('Agent graph error:', err);
    sendError(res, err.message || 'Agent planning failed. Please try again.');
  }
}

module.exports = { runPlanGraph };
