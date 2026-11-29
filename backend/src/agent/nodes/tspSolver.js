/**
 * Node 5 — TSP Solver Tool
 * Input:  state.distanceMatrix, state.validStops
 * Output: state.orderedIndices (optimal visit order as index array)
 *
 * Calls the existing optimize controller logic (C++ Held-Karp binary)
 * by directly invoking the solver service instead of going through HTTP.
 */

const path = require('path');
const { spawnSync } = require('child_process');

// Resolve path to the compiled C++ solver binary (built at npm start)
const SOLVER_PATH = path.resolve(__dirname, '../../solver/tsp');

/**
 * Runs the C++ Held-Karp bitmask DP solver with the given NxN distance matrix.
 * Returns an array of ordered stop indices, or null on failure.
 */
function runTSPSolver(distanceMatrix) {
  const n = distanceMatrix.length;
  if (n <= 1) return distanceMatrix.map((_, i) => i);
  if (n === 2) return [0, 1];

  // Input format expected by tsp binary: first line = n, then n lines of n space-separated integers
  const rows = [String(n)];
  for (const row of distanceMatrix) {
    rows.push(row.map(v => Math.round(v ?? 999999999)).join(' '));
  }
  const stdin = rows.join('\n');

  const result = spawnSync(SOLVER_PATH, [], {
    input: stdin,
    encoding: 'utf8',
    timeout: 10000,
  });

  if (result.error || result.status !== 0) {
    console.error('TSP solver error:', result.stderr || result.error?.message);
    return null;
  }

  // Output: space-separated 0-based indices in optimal order
  const indices = result.stdout.trim().split(/\s+/).map(Number);
  if (indices.some(isNaN)) return null;
  return indices;
}

async function tspSolver(state) {
  const { distanceMatrix, validStops } = state;

  if (!distanceMatrix || !distanceMatrix.length) {
    // No matrix — just return natural order
    return { orderedIndices: validStops.map((_, i) => i) };
  }

  const orderedIndices = runTSPSolver(distanceMatrix);

  if (!orderedIndices) {
    // Fallback: natural order if solver fails
    console.warn('TSP solver failed, using natural order');
    return { orderedIndices: validStops.map((_, i) => i) };
  }

  return { orderedIndices };
}

module.exports = { tspSolver };

