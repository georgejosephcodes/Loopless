const TRANSIENT_STATUS = new Set([429, 502, 503, 504]);
const TRANSIENT_CODES = new Set(['ECONNRESET', 'ECONNREFUSED', 'EAI_AGAIN', 'ENETUNREACH']);

/**
 * Retries an axios call that only reads data, when the failure is likely to pass.
 * Timeouts are not retried, because the user has already waited.
 */
async function withRetry(call, retries = 1) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await call();
    } catch (err) {
      const isTransient = err.response
        ? TRANSIENT_STATUS.has(err.response.status)
        : TRANSIENT_CODES.has(err.code);
      if (!isTransient || attempt >= retries) throw err;
      const delayMs = 300 * 2 ** attempt * (1 + Math.random());
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

module.exports = { withRetry };
