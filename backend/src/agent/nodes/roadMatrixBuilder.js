/**
 * Node 4 — Road Matrix Builder Tool
 * Input:  state.validStops
 * Output: state.distanceMatrix, state.durationMatrix, state.estimatedMatrix
 *
 * Reuses the existing ORS service (which already handles caching + haversine fallback).
 */

const { getORSMatrices, buildEstimatedMatrices } = require('../../services/ors.service');

async function roadMatrixBuilder(state) {
  const { validStops } = state;

  const { distanceMatrix, durationMatrix, estimatedMatrix } = await getORSMatrices(validStops);
  if (Array.isArray(distanceMatrix) && Array.isArray(durationMatrix)) {
    return { distanceMatrix, durationMatrix, estimatedMatrix };
  }

  console.warn('Road matrix builder: ORS unavailable, using Haversine fallback matrix');
  return buildEstimatedMatrices(validStops);
}

module.exports = { roadMatrixBuilder };
