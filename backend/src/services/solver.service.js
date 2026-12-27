const path = require('path');
const { execFile } = require('child_process');

const SOLVER_PATH = path.join(__dirname, '..', 'solver', 'tsp');
const SOLVER_TIMEOUT_MS = 10000;
const MAX_ACTIVE = 4;
const MAX_WAITING = 50;
const UNREACHABLE = 999999999;

let active = 0;
const waiting = [];

async function acquireSlot() {
  if (active < MAX_ACTIVE) {
    active += 1;
    return;
  }
  if (waiting.length >= MAX_WAITING) {
    throw Object.assign(new Error('Too many routes are being solved.'), { status: 503 });
  }
  await new Promise((resolve) => waiting.push(resolve));
}

// Hands the slot to the next waiting call, so `active` only drops when nobody waits.
function releaseSlot() {
  const next = waiting.shift();
  if (next) next();
  else active -= 1;
}

function runSolver(input, signal) {
  return new Promise((resolve, reject) => {
    const child = execFile(
      SOLVER_PATH,
      { timeout: SOLVER_TIMEOUT_MS, killSignal: 'SIGKILL', signal },
      (err, stdout) => (err ? reject(err) : resolve(stdout))
    );
    // A solver that fails to start or dies early breaks the pipe. The callback above reports it.
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}

/**
 * Finds the shortest order with the C++ Held-Karp solver (at most 16 stops).
 * Resolves to { indices, totalDistanceMetres }. Rejects on failure, timeout or abort.
 */
async function solveRoute(matrix, { oneWay = false, startIdx = 0, endIdx = -1, signal } = {}) {
  const n = matrix.length;
  if (n < 1 || n > 16) throw new Error(`Solver supports 1-16 stops, got ${n}.`);

  const rows = matrix.map((row) => row.map((v) => Math.round(v ?? UNREACHABLE)).join(' '));
  const input = `${n} ${startIdx} ${oneWay ? 1 : 0} ${endIdx}\n${rows.join('\n')}\n`;

  await acquireSlot();
  let stdout;
  try {
    stdout = await runSolver(input, signal);
  } finally {
    releaseSlot();
  }

  const [distanceLine = '', orderLine = ''] = stdout.trim().split('\n');
  const totalDistanceMetres = Number(distanceLine);
  const indices = orderLine.trim().split(/\s+/).map(Number);
  const isValid =
    distanceLine !== '' &&
    Number.isFinite(totalDistanceMetres) &&
    indices.length === n &&
    new Set(indices).size === n &&
    indices.every((i) => Number.isInteger(i) && i >= 0 && i < n);
  if (!isValid) throw new Error('Solver returned invalid output.');

  return { indices, totalDistanceMetres };
}

module.exports = { solveRoute };
