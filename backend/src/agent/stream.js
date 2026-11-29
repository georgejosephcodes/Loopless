/**
 * SSE (Server-Sent Events) helper.
 * Writes structured step-progress events to the response stream.
 *
 * Event shape (JSON-stringified):
 * {
 *   step:   1-6,
 *   status: "done" | "active" | "pending" | "error",
 *   label:  string,          // human-readable step name
 *   data?:  any              // optional payload (e.g. parsed intent, final places)
 * }
 */

function initSSE(res) {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no'); // disable nginx buffering
  res.flushHeaders();
}

function sendEvent(res, payload) {
  if (res.writableEnded) return;
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

function sendStep(res, step, status, label, data) {
  sendEvent(res, { step, status, label, ...(data !== undefined ? { data } : {}) });
}

function sendError(res, message) {
  sendEvent(res, { step: 0, status: 'error', label: message });
  if (!res.writableEnded) res.end();
}

function sendDone(res, data) {
  sendEvent(res, { step: 99, status: 'done', label: 'Complete', data });
  if (!res.writableEnded) res.end();
}

module.exports = { initSSE, sendStep, sendError, sendDone };

