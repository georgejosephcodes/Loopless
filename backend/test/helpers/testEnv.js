const crypto = require('crypto');
const http = require('http');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { RedisMemoryServer } = require('redis-memory-server');

const TEST_CLERK_WEBHOOK_SECRET = `whsec_${crypto.randomBytes(24).toString('base64')}`;
const TEST_TOKEN_PREFIX = 'clerk-test:';

let mongod;
let redisServer;

const defaultOrsImpl = () => ({
  getORSMatrices: async () => ({ distanceMatrix: null, durationMatrix: null, estimatedMatrix: null }),
  getORSRouteGeometry: async () => [],
});
let orsImpl = defaultOrsImpl();

const defaultGeocodeImpl = async () => null;
let geocodeImpl = defaultGeocodeImpl;

// Tests set this to control what the optimize endpoint's distance lookup
// returns, without ever hitting the real ORS API.
function setOrsMock(overrides) {
  orsImpl = { ...defaultOrsImpl(), ...overrides };
}

function setGeocodeMock(fn) {
  geocodeImpl = fn || defaultGeocodeImpl;
}

// config/env.js reads process.env once, at first require -- these must be
// set before anything under src/ is required, or the app will try to talk
// to the real Mongo/Redis/Clerk config from backend/.env instead of the
// disposable in-memory instances started here.
async function start() {
  mongod = await MongoMemoryServer.create();
  redisServer = new RedisMemoryServer();

  process.env.MONGODB_URI = mongod.getUri();
  process.env.REDIS_URL = `redis://${await redisServer.getHost()}:${await redisServer.getPort()}`;
  process.env.CLERK_SECRET_KEY = 'sk_test_mock_secret';
  process.env.CLERK_WEBHOOK_SECRET = TEST_CLERK_WEBHOOK_SECRET;
  process.env.GEMINI_API_KEY = 'test-gemini-key';
  process.env.SEED_DEMO_USER = 'false';
  process.env.NODE_ENV = 'test';

  await mongoose.connect(process.env.MONGODB_URI);

  // Patch @clerk/express before app.js / middleware/auth.js destructure it so
  // tests can pass "Bearer clerk-test:<clerkUserId>" without hitting Clerk APIs.
  const clerkExpress = require('@clerk/express');
  clerkExpress.clerkMiddleware = () => (req, _res, next) => {
    const header = req.headers.authorization || '';
    req._testClerkUserId = header.startsWith(`Bearer ${TEST_TOKEN_PREFIX}`)
      ? header.slice(`Bearer ${TEST_TOKEN_PREFIX}`.length)
      : null;
    next();
  };
  clerkExpress.getAuth = (req) => ({ userId: req._testClerkUserId || null });
  clerkExpress.clerkClient.users.getUser = async (id) => (
    id === 'user_autosync'
      ? {
          id: 'user_autosync',
          firstName: 'Auto',
          lastName: 'Synced',
          primaryEmailAddressId: 'em_1',
          emailAddresses: [{ id: 'em_1', emailAddress: 'autosync@example.com' }],
        }
      : null
  );

  // Patch verifySessionToken on middleware/auth because @clerk/express re-exports
  // verifyToken via a non-configurable getter that ignores direct assignment.
  const requireAuth = require('../../src/middleware/auth');
  requireAuth.verifySessionToken = async (token) => {
    if (typeof token === 'string' && token.startsWith(TEST_TOKEN_PREFIX)) {
      const sub = token.slice(TEST_TOKEN_PREFIX.length);
      if (sub) return { sub };
    }
    throw new Error('Invalid test token');
  };

  // optimize.controller.js destructures ors.service's exports at require
  // time -- patching them AFTER app.js is required would be too late, since
  // the controller would already hold the original function references.
  const orsService = require('../../src/services/ors.service');
  orsService.getORSMatrices = (...args) => orsImpl.getORSMatrices(...args);
  orsService.getORSRouteGeometry = (...args) => orsImpl.getORSRouteGeometry(...args);

  const geocodeService = require('../../src/services/geocode.service');
  geocodeService.geocodePlace = (...args) => geocodeImpl(...args);

  const app = require('../../src/app');
  const redisClient = require('../../src/config/redis');
  if (!redisClient.isOpen) {
    await new Promise((resolve) => redisClient.once('ready', resolve));
  }

  return { app, redisClient };
}

/**
 * Creates a MongoDB user with a Clerk ID and returns a matching test bearer token.
 */
async function createClerkUser(suffix, { name = 'Test User', email } = {}) {
  const User = require('../../src/models/User');
  const clerkUserId = `user_test_${suffix}`;
  const user = await User.create({
    clerkUserId,
    name,
    email: email || `user-${suffix}@example.com`,
  });
  return {
    user,
    clerkUserId,
    token: `${TEST_TOKEN_PREFIX}${clerkUserId}`,
  };
}

async function reset(redisClient) {
  const collections = mongoose.connection.collections;
  await Promise.all(Object.values(collections).map((c) => c.deleteMany({})));
  await redisClient.flushAll();
  orsImpl = defaultOrsImpl();
  geocodeImpl = defaultGeocodeImpl;
}

async function stop(redisClient) {
  await mongoose.disconnect();
  await mongod.stop();
  await redisClient.quit();
  await redisServer.stop();
}

async function startSocketServer(app, redisClient) {
  const { initSocket } = require('../../src/socket');
  const server = http.createServer(app);
  const io = await initSocket(server, { app, redisClient });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    server,
    io,
    port,
    url: `http://127.0.0.1:${port}`,
    close: async () => {
      io._closing = true;
      await new Promise((resolve) => io.close(() => resolve()));
      await new Promise((resolve) => setTimeout(resolve, 25));
      if (io.closeAdapterClients) await io.closeAdapterClients();
      if (server.listening) {
        await new Promise((resolve) => server.close(() => resolve()));
      }
    },
  };
}

module.exports = {
  start,
  startSocketServer,
  reset,
  stop,
  setOrsMock,
  setGeocodeMock,
  createClerkUser,
  TEST_CLERK_WEBHOOK_SECRET,
  TEST_TOKEN_PREFIX,
};
