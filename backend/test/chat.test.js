const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { io: ioClient } = require('socket.io-client');
const testEnv = require('./helpers/testEnv');

let app;
let redisClient;
let socketCtx;

before(async () => {
  ({ app, redisClient } = await testEnv.start());
  socketCtx = await testEnv.startSocketServer(app, redisClient);
});

beforeEach(async () => {
  await testEnv.reset(redisClient);
});

after(async () => {
  if (socketCtx) await socketCtx.close();
  await testEnv.stop(redisClient);
});

function connectSocket(token) {
  return ioClient(socketCtx.url, {
    auth: token ? { token } : {},
    reconnection: false,
    transports: ['websocket'],
  });
}

test('ChatMessage validates text length and Trip hides bannedUsers from getShared', async () => {
  const ChatMessage = require('../src/models/ChatMessage');
  const Trip = require('../src/models/Trip');
  const { user } = await testEnv.createClerkUser('model-owner', { name: 'Owner' });
  const { user: banned } = await testEnv.createClerkUser('model-banned', { name: 'Banned' });

  const trip = await Trip.create({
    owner: user._id,
    title: 'Kochi Loop',
    snapshot: {
      locations: [
        { name: 'A', lat: 10, lng: 76 },
        { name: 'B', lat: 10.1, lng: 76.1 },
      ],
      totalDistanceKm: 5,
      mode: 'roundtrip',
    },
    isShared: true,
    shareToken: 'tok_model_test',
    bannedUsers: [{ userId: banned._id, name: banned.name }],
  });

  await assert.rejects(() =>
    ChatMessage.create({
      tripId: trip._id,
      senderId: user._id,
      senderName: 'Owner',
      senderRole: 'admin',
      text: 'x'.repeat(1001),
    })
  );

  const msg = await ChatMessage.create({
    tripId: trip._id,
    senderId: user._id,
    senderName: 'Owner',
    senderRole: 'admin',
    text: 'Hello!',
  });
  assert.equal(msg.type, 'message');

  const sharedRes = await request(app).get('/api/shared/tok_model_test');
  assert.equal(sharedRes.status, 200);
  assert.equal(sharedRes.body.bannedUsers, undefined);
});

test('Socket.io rejects unauthenticated connections (no guests)', async () => {
  const client = connectSocket(null);
  const err = await new Promise((resolve) => client.once('connect_error', resolve));
  assert.equal(err.message, 'AUTH_REQUIRED');
  client.close();
});

test('Socket.io rejects invalid Clerk tokens', async () => {
  const client = connectSocket('bad-token');
  const err = await new Promise((resolve) => client.once('connect_error', resolve));
  assert.equal(err.message, 'AUTH_INVALID');
  client.close();
});

test('Socket.io accepts valid Clerk tokens and sets io on app', async () => {
  const { token } = await testEnv.createClerkUser('ws-valid', { name: 'Valid User' });
  const client = connectSocket(token);
  await new Promise((resolve, reject) => {
    client.once('connect', resolve);
    client.once('connect_error', reject);
  });
  assert.ok(app.get('io'));
  client.close();
});

