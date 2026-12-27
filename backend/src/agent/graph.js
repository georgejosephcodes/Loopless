/**
 * LangGraph Agent Graph — Loopless Trip Planner
 *
 * Graph flow:
 *   START → intentParser → candidateDiscovery → geospatialValidator
 *                             ↑ (retry if validStops < maxStops, max 3 retries)
 *                                                   ↓
 *                          roadMatrixBuilder → tspSolver → itineraryNarrator → END
 */

const { StateGraph, START, END } = require('@langchain/langgraph');
const { TripPlanAnnotation, createInitialState } = require('./state');
const { sendStep, sendError, sendDone } = require('./stream');

const { intentParser } = require('./nodes/intentParser');
const { candidateDiscovery } = require('./nodes/candidateDiscovery');
const { geospatialValidator } = require('./nodes/geospatialValidator');
const { roadMatrixBuilder } = require('./nodes/roadMatrixBuilder');
const { tspSolver } = require('./nodes/tspSolver');
const { itineraryNarrator } = require('./nodes/itineraryNarrator');
const { getORSRouteGeometry } = require('../services/ors.service');

const MAX_RETRIES = 3;

const getRes = (config) => config?.configurable?.res;
const emitStep = (config, step, status, label, data) => {
  const res = getRes(config);
  if (res && !res.writableEnded && !res.destroyed) {
    sendStep(res, step, status, label, data);
  }
};

function buildPlanGraph() {
  const graph = new StateGraph(TripPlanAnnotation)
    .addNode('intentParser', async (state, config) => {
      emitStep(config, 1, 'active', 'Parsing your trip description...');
      const update = await intentParser(state);
      if (!update.error && update.intent) {
        emitStep(config, 1, 'done', 'Intent parsed', {
          city: update.intent.city,
          radius: `${update.intent.radiusKm} km`,
          categories: update.intent.categories,
          maxStops: update.maxStops,
        });
      }
      return update;
    })
    .addNode('candidateDiscovery', async (state, config) => {
      const isRetry = state.retryCount > 0;
      const label = isRetry
        ? `Finding ${state.maxStops - state.validStops.length} replacement stops (attempt ${state.retryCount + 1})...`
        : 'Discovering candidate places...';
      emitStep(config, 2, 'active', label);
      const update = await candidateDiscovery(state);
      emitStep(config, 2, 'done', `${update.candidates.length} candidates found`);
      return update;
    })
    .addNode('geospatialValidator', async (state, config) => {
      emitStep(config, 3, 'active', 'Validating GPS coordinates via Photon...');
      const update = await geospatialValidator(state);
      emitStep(
        config,
        3,
        'done',
        `${update.validStops.length}/${state.maxStops} stops validated`,
        { validCount: update.validStops.length, rejectedCount: update.rejectedNames.length }
      );

      if (update.validStops.length >= state.maxStops) {
        return update;
      }

      const nextRetry = state.retryCount + 1;
      if (nextRetry > MAX_RETRIES && update.validStops.length < 2) {
        return {
          ...update,
          retryCount: nextRetry,
          error: 'Could not find enough valid places for this trip. Try a broader radius or different location.',
        };
      }
      return { ...update, retryCount: nextRetry };
    })
    .addNode('roadMatrixBuilder', async (state, config) => {
      emitStep(config, 4, 'active', 'Building road distance matrix via OpenRouteService...');
      const update = await roadMatrixBuilder(state);
      emitStep(config, 4, 'done', `${state.validStops.length}×${state.validStops.length} distance matrix ready`);
      return update;
    })
    .addNode('tspSolver', async (state, config) => {
      emitStep(config, 5, 'active', 'Solving optimal route with C++ Held-Karp TSP solver...');
      const update = await tspSolver(state, config?.signal);
      emitStep(config, 5, 'done', 'Optimal route computed');
      return update;
    })
    .addNode('itineraryNarrator', async (state, config) => {
      emitStep(config, 6, 'active', 'Generating itinerary descriptions...');
      const orderedStops = state.orderedIndices.map((idx) => state.validStops[idx]).filter(Boolean);
      const closedLoop = orderedStops.length >= 2 ? [...orderedStops, orderedStops[0]] : orderedStops;

      const [narratorUpdate, routeGeometry] = await Promise.all([
        itineraryNarrator(state),
        closedLoop.length >= 2 ? getORSRouteGeometry(closedLoop) : Promise.resolve([]),
      ]);
      emitStep(config, 6, 'done', 'Itinerary ready');
      return {
        ...narratorUpdate,
        routeGeometry: Array.isArray(routeGeometry) ? routeGeometry : [],
      };
    })
    .addEdge(START, 'intentParser')
    .addConditionalEdges('intentParser', (state) => (state.error ? END : 'candidateDiscovery'))
    .addEdge('candidateDiscovery', 'geospatialValidator')
    .addConditionalEdges('geospatialValidator', (state) => {
      if (state.error) return END;
      if (state.validStops.length < state.maxStops && state.retryCount <= MAX_RETRIES) {
        return 'candidateDiscovery';
      }
      return 'roadMatrixBuilder';
    })
    .addEdge('roadMatrixBuilder', 'tspSolver')
    .addEdge('tspSolver', 'itineraryNarrator')
    .addEdge('itineraryNarrator', END);

  return graph.compile();
}

const planGraph = buildPlanGraph();

/**
 * Run the LangGraph planning pipeline, streaming SSE step events to res.
 */
async function runPlanGraph(userPrompt, res, userLocation = null) {
  const controller = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) controller.abort();
  };
  res.on('close', onClose);

  try {
    const finalState = await planGraph.invoke(createInitialState(userPrompt, userLocation), {
      signal: controller.signal,
      configurable: { res },
    });

    if (controller.signal.aborted || res.writableEnded || res.destroyed) return;

    if (finalState.error) {
      sendError(res, finalState.error);
      return;
    }

    sendDone(res, {
      places: finalState.itinerary,
      validStops: finalState.validStops,
      distanceMatrix: finalState.distanceMatrix,
      durationMatrix: finalState.durationMatrix,
      estimatedMatrix: finalState.estimatedMatrix,
      orderedIndices: finalState.orderedIndices,
      distance: ((finalState.totalDistanceMetres || 0) / 1000).toFixed(2),
      routeGeometry: Array.isArray(finalState.routeGeometry) ? finalState.routeGeometry : [],
      intent: finalState.intent,
    });
  } catch (err) {
    if (err?.name === 'AbortError' || controller.signal.aborted || res.writableEnded || res.destroyed) {
      return;
    }
    console.error('Agent graph error:', err);
    // Other messages can hold provider URLs and details, so only marked ones reach the user.
    if (err.expose) sendError(res, err.message);
    else if (/429|quota/i.test(err.message)) sendError(res, 'AI quota exceeded. Please try again in a few minutes.');
    else sendError(res, 'Agent planning failed. Please try again.');
  } finally {
    res.off('close', onClose);
  }
}

module.exports = { runPlanGraph, planGraph };
