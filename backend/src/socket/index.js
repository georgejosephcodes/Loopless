const { Server } = require('socket.io');
const { createAdapter } = require('@socket.io/redis-adapter');
const { CLIENT_ORIGINS, IS_PROD } = require('../config/env');
const defaultRedisClient = require('../config/redis');
const wsAuth = require('./wsAuth');
const { registerChatHandlers } = require('./chatHandler');

const LOCAL_DEV_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;

async function initSocket(httpServer, { app, redisClient = defaultRedisClient, useRedisAdapter = true } = {}) {
  const io = new Server(httpServer, {
    // The largest valid event is a 1000-character message.
    maxHttpBufferSize: 16 * 1024,
    cors: {
      origin: (origin, cb) =>
        cb(null, !origin || CLIENT_ORIGINS.includes(origin) || (!IS_PROD && LOCAL_DEV_ORIGIN.test(origin))),
      credentials: true,
    },
  });

  if (useRedisAdapter && redisClient) {
    try {
      const pubClient = redisClient.duplicate();
      const subClient = redisClient.duplicate();
      pubClient.on('error', (err) => console.error('Socket Redis pubClient error:', err.message));
      subClient.on('error', (err) => console.error('Socket Redis subClient error:', err.message));
      await Promise.all([pubClient.connect(), subClient.connect()]);
      io.adapter(createAdapter(pubClient, subClient));
      io.closeAdapterClients = async () => {
        io._closing = true;
        await Promise.allSettled([
          pubClient.isOpen ? pubClient.quit() : Promise.resolve(),
          subClient.isOpen ? subClient.quit() : Promise.resolve(),
        ]);
      };
    } catch (err) {
      console.error('Socket Redis adapter disabled (falling back to local memory):', err.message);
    }
  }

  io.use(wsAuth);
  io.on('connection', (socket) => registerChatHandlers(io, socket));

  if (app) {
    app.set('io', io);
  }

  return io;
}

module.exports = { initSocket };
