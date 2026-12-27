const { rateLimit } = require('express-rate-limit');
const { RedisStore } = require('rate-limit-redis');
const redisClient = require('../config/redis');

function createStore(prefix) {
  const store = new RedisStore({
    prefix,
    sendCommand: async (...args) => {
      // Fail now. The client would otherwise hold the request until Redis is back.
      if (!redisClient.isReady) {
        throw Object.assign(new Error('Redis is not ready.'), { status: 503 });
      }
      return redisClient.sendCommand(args);
    },
  });
  // The store loads its scripts before Redis connects. It loads them again on first use.
  store.incrementScriptSha.catch(() => {});
  store.getScriptSha.catch(() => {});
  return store;
}

const build = (prefix, windowMs, max, error, options = {}) =>
  rateLimit({
    store: createStore(prefix),
    windowMs,
    max,
    message: { error },
    standardHeaders: true,
    legacyHeaders: false,
    // Without Redis, keep serving requests that cost no money.
    passOnStoreError: true,
    ...options,
  });

// Public share link reads.
const sharedLimiter = build('rl:shared:', 60 * 1000, 60, 'Too many requests. Please slow down.');

// AI endpoints (LangGraph SSE, autofill): protect Gemini + Photon quota.
// These answer 503 without Redis, so an outage cannot remove the spending limit.
const aiLimiter = build('rl:ai:', 15 * 60 * 1000, 15, 'AI rate limit reached. Please wait 15 minutes.', {
  passOnStoreError: false,
});

// Place search autocomplete proxy.
const geocodeLimiter = build('rl:geo:', 60 * 1000, 60, 'Too many search requests. Please slow down.');

// Day-by-day schedules: only a small calculation.
const scheduleLimiter = build('rl:sched:', 60 * 1000, 60, 'Too many requests. Please slow down.');

// Route optimization: protects ORS quota and CPU.
const optimizeLimiter = build('rl:opt:', 15 * 60 * 1000, 10, 'Optimization limit reached. Please wait 15 minutes.');

// Saved trips and chat history, per signed-in user. Use after requireAuth.
// TRIPS_RATE_LIMIT exists for the load test.
const userLimiter = build(
  'rl:user:',
  60 * 1000,
  Number(process.env.TRIPS_RATE_LIMIT) || 300,
  'Too many requests. Please slow down.',
  { keyGenerator: (req) => req.userId }
);

module.exports = { sharedLimiter, aiLimiter, geocodeLimiter, scheduleLimiter, optimizeLimiter, userLimiter };
