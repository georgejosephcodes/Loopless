const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { Webhook } = require('svix');
const testEnv = require('./helpers/testEnv');

let app;
let redisClient;
let User;

before(async () => {
  ({ app, redisClient } = await testEnv.start());
  User = require('../src/models/User');
});

beforeEach(async () => {
  await testEnv.reset(redisClient);
});

after(async () => {
  await testEnv.stop(redisClient);
});

function signWebhookPayload(payloadObj) {
  const body = JSON.stringify(payloadObj);
  const msgId = `msg_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const timestamp = new Date();
  const wh = new Webhook(testEnv.TEST_CLERK_WEBHOOK_SECRET);
  const signature = wh.sign(msgId, timestamp, body);
  return {
    body,
    headers: {
      'Content-Type': 'application/json',
      'svix-id': msgId,
      'svix-timestamp': String(Math.floor(timestamp.getTime() / 1000)),
      'svix-signature': signature,
    },
  };
}

test('GET /api/health returns ok', async () => {
  const res = await request(app).get('/api/health');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { status: 'ok' });
});

test('protected route rejects requests without a Clerk token', async () => {
  const res = await request(app).get('/api/trips');
  assert.equal(res.status, 401);
});

test('protected route rejects a Clerk user missing from MongoDB and Clerk', async () => {
  const res = await request(app)
    .get('/api/trips')
    .set('Authorization', `Bearer ${testEnv.TEST_TOKEN_PREFIX}user_unsynced`);
  assert.equal(res.status, 401);
});

test('protected route auto-syncs a Clerk user on first request when missing from MongoDB', async () => {
  const res = await request(app)
    .get('/api/trips')
    .set('Authorization', `Bearer ${testEnv.TEST_TOKEN_PREFIX}user_autosync`);
  assert.equal(res.status, 200);
  const synced = await User.findOne({ clerkUserId: 'user_autosync' });
  assert.ok(synced);
  assert.equal(synced.email, 'autosync@example.com');
});

test('protected route succeeds when Clerk user exists in MongoDB', async () => {
  const { token } = await testEnv.createClerkUser('verified');
  const res = await request(app)
    .get('/api/trips')
    .set('Authorization', `Bearer ${token}`);
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.trips, []);
});

test('POST /api/webhooks/clerk rejects requests missing svix headers', async () => {
  const res = await request(app)
    .post('/api/webhooks/clerk')
    .send({ type: 'user.created', data: { id: 'user_1' } });
  assert.equal(res.status, 400);
});

test('POST /api/webhooks/clerk rejects invalid svix signatures', async () => {
  const res = await request(app)
    .post('/api/webhooks/clerk')
    .set('svix-id', 'msg_bad')
    .set('svix-timestamp', String(Math.floor(Date.now() / 1000)))
    .set('svix-signature', 'v1,invalidsignature')
    .send({ type: 'user.created', data: { id: 'user_1' } });
  assert.equal(res.status, 400);
});

test('Clerk webhook user.created upserts MongoDB user and allows auth', async () => {
  const { body, headers } = signWebhookPayload({
    type: 'user.created',
    data: {
      id: 'user_clerk_123',
      first_name: 'Ada',
      last_name: 'Lovelace',
      email_addresses: [{ email_address: 'ada@example.com' }],
    },
  });

  const whRes = await request(app).post('/api/webhooks/clerk').set(headers).send(body);
  assert.equal(whRes.status, 200);
  assert.deepEqual(whRes.body, { received: true });

  const user = await User.findOne({ clerkUserId: 'user_clerk_123' });
  assert.ok(user);
  assert.equal(user.name, 'Ada Lovelace');
  assert.equal(user.email, 'ada@example.com');

  const tripsRes = await request(app)
    .get('/api/trips')
    .set('Authorization', `Bearer ${testEnv.TEST_TOKEN_PREFIX}user_clerk_123`);
  assert.equal(tripsRes.status, 200);
});

test('Clerk webhook user.updated updates existing MongoDB user', async () => {
  await User.create({ clerkUserId: 'user_clerk_upd', name: 'Old Name', email: 'old@example.com' });

  const { body, headers } = signWebhookPayload({
    type: 'user.updated',
    data: {
      id: 'user_clerk_upd',
      first_name: 'New',
      last_name: 'Name',
      email_addresses: [{ email_address: 'new@example.com' }],
    },
  });

  const whRes = await request(app).post('/api/webhooks/clerk').set(headers).send(body);
  assert.equal(whRes.status, 200);

  const user = await User.findOne({ clerkUserId: 'user_clerk_upd' });
  assert.equal(user.name, 'New Name');
  assert.equal(user.email, 'new@example.com');
});

test('Clerk webhook user.deleted removes MongoDB user', async () => {
  await User.create({ clerkUserId: 'user_clerk_del', name: 'Del User', email: 'del@example.com' });

  const { body, headers } = signWebhookPayload({
    type: 'user.deleted',
    data: { id: 'user_clerk_del' },
  });

  const whRes = await request(app).post('/api/webhooks/clerk').set(headers).send(body);
  assert.equal(whRes.status, 200);

  const user = await User.findOne({ clerkUserId: 'user_clerk_del' });
  assert.equal(user, null);
});
