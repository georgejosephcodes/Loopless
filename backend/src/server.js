const http = require('http');
const mongoose = require('mongoose');
const app = require('./app');
const connectDb = require('./config/db');
const redisClient = require('./config/redis');
const { PORT } = require('./config/env');
const { initSocket } = require('./socket');

const SHUTDOWN_TIMEOUT_MS = 10000;

/** Stops taking requests, lets running ones finish, then closes the databases. */
function stopOnSignal(io) {
  let stopping = false;
  const stop = async (signal) => {
    if (stopping) return;
    stopping = true;
    console.log(`${signal} received, shutting down.`);
    setTimeout(() => {
      console.error('Shutdown took too long, exiting now.');
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS).unref();

    io._closing = true;
    await io.close(); // Also closes the HTTP server.
    await io.closeAdapterClients?.();
    await mongoose.disconnect();
    if (redisClient.isReady) await redisClient.quit();
    process.exit(0);
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

/**
 * 11. START SERVER
 */
connectDb()
  .then(async () => {
    const server = http.createServer(app);
    const io = await initSocket(server, { app });
    stopOnSignal(io);

    server.listen(PORT, () => {
      console.log(`🚀 Optimizer online on port ${PORT}`);
    });
    server.on('error', (err) => {
      console.error(
        err.code === 'EADDRINUSE'
          ? `CRITICAL: Port ${PORT} is already in use. Stop the other process (an old backend or Docker container?) or change PORT.`
          : err
      );
      process.exit(1);
    });
  })
  .catch((err) => {
    console.error('CRITICAL: Startup failed. Check MONGODB_URI and other .env values.', err);
    process.exit(1);
  });
