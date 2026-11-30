const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const testEnv = require('./helpers/testEnv');

let app;
let redisClient;

before(async () => {
  ({ app, redisClient } = await testEnv.start());
});

beforeEach(async () => {
  await testEnv.reset(redisClient);
});

after(async () => {
  await testEnv.stop(redisClient);
});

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

