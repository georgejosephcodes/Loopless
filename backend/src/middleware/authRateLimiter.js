const { rateLimit } = require('express-rate-limit');
const { RedisStore } = require('rate-limit-redis');
const redisClient = require('../config/redis');

const build = (prefix, windowMs, max, error) =>
  rateLimit({
    store: new RedisStore({
      prefix,
      sendCommand: (...args) => redisClient.sendCommand(args),
    }),
    windowMs,
    max,
    message: { error },
    standardHeaders: true,
    legacyHeaders: false,
  });

// Public share link reads.
const sharedLimiter = build('rl:shared:', 60 * 1000, 60, 'Too many requests. Please slow down.');

// AI endpoints (LangGraph SSE, autofill, itinerary): protect Gemini + Geoapify quota.
const aiLimiter = build('rl:ai:', 15 * 60 * 1000, 15, 'AI rate limit reached. Please wait 15 minutes.');

// Place search autocomplete proxy.
const geocodeLimiter = build('rl:geo:', 60 * 1000, 60, 'Too many search requests. Please slow down.');

module.exports = { sharedLimiter, aiLimiter, geocodeLimiter };
