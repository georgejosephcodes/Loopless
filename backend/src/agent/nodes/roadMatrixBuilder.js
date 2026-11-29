/**
 * Node 4 — Road Matrix Builder Tool
 * Input:  state.validStops
 * Output: state.distanceMatrix, state.durationMatrix, state.estimatedMatrix
 *
 * Reuses the existing ORS service (which already handles caching + haversine fallback).
 */

const { getORSMatrices } = require('../../services/ors.service');

async function roadMatrixBuilder(state) {
  const { validStops } = state;

  const { distanceMatrix, durationMatrix, estimatedMatrix } = await getORSMatrices(validStops);

  return { distanceMatrix, durationMatrix, estimatedMatrix };
}

module.exports = { roadMatrixBuilder };

