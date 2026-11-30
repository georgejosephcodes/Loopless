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
 * Returns { indices, totalDistanceMetres } or null on failure.
 */
function runTSPSolver(distanceMatrix) {
  const n = distanceMatrix.length;
  if (n <= 1) return { indices: distanceMatrix.map((_, i) => i), totalDistanceMetres: 0 };
  if (n === 2) {
    const d01 = Number(distanceMatrix[0]?.[1] ?? 0);
    const d10 = Number(distanceMatrix[1]?.[0] ?? 0);
    return { indices: [0, 1], totalDistanceMetres: d01 + d10 };
  }
  if (n > 16) return null;

  // Input format expected by tsp binary: "n startNode mode endNode", then n rows of n integers
  const rows = [`${n} 0 0 -1`];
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

  // Output format: line 0 = total distance, line 1 = space-separated 0-based indices
  const lines = result.stdout.trim().split('\n');
  if (lines.length < 2) return null;
  const totalDistanceMetres = Number(lines[0].trim());
  const indices = lines[1].trim().split(/\s+/).map(Number);
  if (indices.length !== n || indices.some(isNaN) || !Number.isFinite(totalDistanceMetres)) return null;
  return { indices, totalDistanceMetres };
}

function sumRoundTripDistance(distanceMatrix, indices) {
  let total = 0;
  for (let i = 0; i < indices.length; i++) {
    const from = indices[i];
    const to = indices[(i + 1) % indices.length];
    total += Number(distanceMatrix?.[from]?.[to] ?? 0);
  }
  return total;
}

async function tspSolver(state) {
  const { distanceMatrix, validStops } = state;

  if (!distanceMatrix || !distanceMatrix.length) {
    return { orderedIndices: validStops.map((_, i) => i), totalDistanceMetres: 0 };
  }

  const solved = runTSPSolver(distanceMatrix);

  if (!solved) {
    console.warn('TSP solver failed, using natural order');
    const natural = validStops.map((_, i) => i);
    return { orderedIndices: natural, totalDistanceMetres: sumRoundTripDistance(distanceMatrix, natural) };
  }

  return { orderedIndices: solved.indices, totalDistanceMetres: solved.totalDistanceMetres };
}

module.exports = { tspSolver };

