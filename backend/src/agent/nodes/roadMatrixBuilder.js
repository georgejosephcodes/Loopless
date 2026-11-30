/**
 * Node 4 — Road Matrix Builder Tool
 * Input:  state.validStops
 * Output: state.distanceMatrix, state.durationMatrix, state.estimatedMatrix
 *
 * Reuses the existing ORS service (which already handles caching + haversine fallback).
 */

const { getORSMatrices, estimateDistanceAndDuration } = require('../../services/ors.service');

function buildFallbackMatrices(stops) {
  const n = stops.length;
  const distanceMatrix = Array.from({ length: n }, () => Array(n).fill(0));
  const durationMatrix = Array.from({ length: n }, () => Array(n).fill(0));
  const estimatedMatrix = Array.from({ length: n }, () => Array(n).fill(false));

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const { distanceM, durationS } = estimateDistanceAndDuration(stops[i], stops[j]);
      distanceMatrix[i][j] = distanceM;
      durationMatrix[i][j] = durationS;
      estimatedMatrix[i][j] = true;
    }
  }
  return { distanceMatrix, durationMatrix, estimatedMatrix };
}

async function roadMatrixBuilder(state) {
  const { validStops } = state;

  const { distanceMatrix, durationMatrix, estimatedMatrix } = await getORSMatrices(validStops);
  if (Array.isArray(distanceMatrix) && Array.isArray(durationMatrix)) {
    return { distanceMatrix, durationMatrix, estimatedMatrix };
  }

  console.warn('Road matrix builder: ORS unavailable, using Haversine fallback matrix');
  return buildFallbackMatrices(validStops);
}

module.exports = { roadMatrixBuilder };

