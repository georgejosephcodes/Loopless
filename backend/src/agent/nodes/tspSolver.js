/**
 * Node 5 — TSP Solver Tool
 * Input:  state.distanceMatrix, state.validStops
 * Output: state.orderedIndices (optimal visit order as index array)
 *
 * Shares the C++ Held-Karp solver service with POST /api/optimize.
 */

const { solveRoute } = require('../../services/solver.service');

function sumRoundTripDistance(distanceMatrix, indices) {
  let total = 0;
  for (let i = 0; i < indices.length; i++) {
    const from = indices[i];
    const to = indices[(i + 1) % indices.length];
    total += Number(distanceMatrix?.[from]?.[to] ?? 0);
  }
  return total;
}

async function tspSolver(state, signal) {
  const { distanceMatrix, validStops } = state;

  if (!distanceMatrix || !distanceMatrix.length) {
    return { orderedIndices: validStops.map((_, i) => i), totalDistanceMetres: 0 };
  }

  try {
    const { indices, totalDistanceMetres } = await solveRoute(distanceMatrix, { signal });
    return { orderedIndices: indices, totalDistanceMetres };
  } catch (err) {
    console.warn('TSP solver failed, using natural order:', err.message);
    const natural = validStops.map((_, i) => i);
    return { orderedIndices: natural, totalDistanceMetres: sumRoundTripDistance(distanceMatrix, natural) };
  }
}

module.exports = { tspSolver };
