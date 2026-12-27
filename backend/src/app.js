const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');

const { CLIENT_ORIGINS, IS_PROD, TRUST_PROXY_HOPS } = require('./config/env');

const redisClient = require('./config/redis');
const requestLog = require('./middleware/requestLog');

const optimizeRoutes = require('./routes/optimize.routes');
const aiRoutes = require('./routes/ai.routes');
const itineraryRoutes = require('./routes/itinerary.routes');
const webhookRoutes = require('./routes/webhook.routes');
const tripsRoutes = require('./routes/trips.routes');
const sharedRoutes = require('./routes/shared.routes');
const chatRoutes = require('./routes/chat.routes');
const geocodeRoutes = require('./routes/geocode.routes');

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', TRUST_PROXY_HOPS);

app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    ...(IS_PROD ? { 'Strict-Transport-Security': 'max-age=31536000' } : {}),
  });
  next();
});

// Liveness: the process answers.
app.get('/api/health', (req, res) => res.status(200).json({ status: 'ok' }));

// Readiness: the databases answer too.
app.get('/api/ready', (req, res) => {
  const mongo = mongoose.connection.readyState === 1;
  const redis = redisClient.isReady;
  res.status(mongo && redis ? 200 : 503).json({ mongo, redis });
});

app.use(requestLog);

// Outside production any localhost port is allowed: Vite moves to 5174+ when 5173 is taken.
const LOCAL_DEV_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
app.use(
  cors({
    origin: (origin, cb) =>
      cb(null, !origin || CLIENT_ORIGINS.includes(origin) || (!IS_PROD && LOCAL_DEV_ORIGIN.test(origin))),
    credentials: true,
  })
);

// Webhook must be mounted BEFORE express.json() — needs raw body for svix verification
app.use('/api/webhooks', webhookRoutes);

// Mounted before the global JSON parser: it installs its own larger body limit.
app.use('/api/trips', tripsRoutes);

app.use(express.json());
// Express leaves the body undefined when a request has none.
app.use((req, res, next) => {
  req.body ??= {};
  next();
});

app.use('/api/shared', sharedRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/geocode', geocodeRoutes);
app.use('/api', optimizeRoutes);
app.use('/api', aiRoutes);
app.use('/api', itineraryRoutes);

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Payload too large.' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON.' });
  console.error(`Request ${req.id} failed:`, err.stack || err);
  if (res.headersSent) return res.end();
  if (err.status === 503) return res.status(503).json({ error: 'Service temporarily unavailable. Try again shortly.' });
  res.status(500).json({ error: 'Internal server error.' });
});

module.exports = app;
