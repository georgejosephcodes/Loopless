const redisClient = require('../config/redis');

// The cache is optional: when Redis is down, act as if nothing is cached.
// Checking isReady matters because the client would otherwise queue commands until it reconnects.
async function orFallback(command, fallback) {
  if (!redisClient.isReady) return fallback;
  try {
    return await command();
  } catch (err) {
    console.error('Redis cache error:', err.message);
    return fallback;
  }
}

async function getCache(key) {
  return orFallback(() => redisClient.get(key), null);
}

async function mGetCache(keys) {
  if (!keys.length) return [];
  return orFallback(() => redisClient.mGet(keys), keys.map(() => null));
}

async function setCache(key, ttlSeconds, value) {
  return orFallback(() => redisClient.setEx(key, ttlSeconds, value), null);
}

module.exports = { getCache, mGetCache, setCache, redisClient };
