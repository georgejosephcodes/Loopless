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

function waitForEvent(socket, event, timeoutMs = 2000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for "${event}"`)), timeoutMs);
    socket.once(event, (data) => {
      clearTimeout(timer);
      resolve(data);
    });
  });
}

async function connectAuthSocket(token) {
  const socket = connectSocket(token);
  await new Promise((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', reject);
  });
  return socket;
}

async function createSharedTrip(suffix = 'room') {
  const Trip = require('../src/models/Trip');
  const { user: owner, token: ownerToken } = await testEnv.createClerkUser(`owner-${suffix}`, { name: 'Admin Alice' });
  const trip = await Trip.create({
    owner: owner._id,
    title: 'Goa Coast',
    snapshot: {
      locations: [
        { name: 'Baga', lat: 15.55, lng: 73.75 },
        { name: 'Chapora', lat: 15.6, lng: 73.73 },
      ],
      totalDistanceKm: 9.2,
      mode: 'roundtrip',
    },
    isShared: true,
    shareToken: `share_${suffix}`,
  });
  return { owner, ownerToken, trip, tripId: String(trip._id), shareToken: trip.shareToken };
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

test('owner joins via tripId as admin and non-owner cannot join via raw tripId', async () => {
  const { ownerToken, tripId } = await createSharedTrip('authz');
  const { token: otherToken } = await testEnv.createClerkUser('non-owner', { name: 'Bob' });

  const adminSock = await connectAuthSocket(ownerToken);
  const memberSock = await connectAuthSocket(otherToken);
  try {
    const joinedPromise = waitForEvent(adminSock, 'room-joined');
    adminSock.emit('join-room', { tripId });
    const joined = await joinedPromise;
    assert.equal(joined.tripId, tripId);
    assert.equal(joined.role, 'admin');
    assert.equal(joined.participants.length, 1);

    const errPromise = waitForEvent(memberSock, 'room-error');
    memberSock.emit('join-room', { tripId });
    const err = await errPromise;
    assert.equal(err.code, 'FORBIDDEN');
  } finally {
    adminSock.close();
    memberSock.close();
  }
});

test('signed-in member joins via shareToken and exchanges text-only messages', async () => {
  const ChatMessage = require('../src/models/ChatMessage');
  const { ownerToken, tripId, shareToken } = await createSharedTrip('msg');
  const { token: memberToken } = await testEnv.createClerkUser('member-msg', { name: 'Bob' });

  const adminSock = await connectAuthSocket(ownerToken);
  const memberSock = await connectAuthSocket(memberToken);
  try {
    const p1 = waitForEvent(adminSock, 'room-joined');
    adminSock.emit('join-room', { tripId });
    await p1;

    const p2 = waitForEvent(memberSock, 'room-joined');
    const pUpdated = waitForEvent(adminSock, 'participants-updated');
    memberSock.emit('join-room', { shareToken });
    const joined = await p2;
    assert.equal(joined.role, 'member');
    const updated = await pUpdated;
    assert.equal(updated.participants.length, 2);

    const msgPromiseAdmin = waitForEvent(adminSock, 'new-message');
    const msgPromiseMember = waitForEvent(memberSock, 'new-message');
    memberSock.emit('send-message', { tripId, text: '  Meet at 9am!  ' });
    const [mAdmin, mMember] = await Promise.all([msgPromiseAdmin, msgPromiseMember]);
    assert.equal(mAdmin.text, 'Meet at 9am!');
    assert.equal(mMember.senderRole, 'member');
    assert.equal(mMember.senderName, 'Bob');

    for (const badPayload of [
      { tripId, text: '   ' },
      { tripId, text: { file: 'x.png' } },
      { tripId, text: Buffer.from('audio') },
      { tripId, text: 'a'.repeat(1001) },
    ]) {
      const errP = waitForEvent(memberSock, 'room-error');
      memberSock.emit('send-message', badPayload);
      const err = await errP;
      assert.equal(err.code, 'INVALID_MESSAGE');
    }

    const stored = await ChatMessage.find({ tripId });
    assert.equal(stored.length, 1);
  } finally {
    adminSock.close();
    memberSock.close();
  }
});

test('multi-tab member deduplicates participants and kick/ban evicts all tabs', async () => {
  const { ownerToken, tripId, shareToken } = await createSharedTrip('multitab');
  const { user: bob, token: bobToken } = await testEnv.createClerkUser('bob-tabs', { name: 'Bob' });

  const adminSock = await connectAuthSocket(ownerToken);
  const tab1 = await connectAuthSocket(bobToken);
  const tab2 = await connectAuthSocket(bobToken);
  try {
    const jAdmin = waitForEvent(adminSock, 'room-joined');
    adminSock.emit('join-room', { tripId });
    await jAdmin;

    const j1 = waitForEvent(tab1, 'room-joined');
    tab1.emit('join-room', { shareToken });
    await j1;

    const j2 = waitForEvent(tab2, 'room-joined');
    tab2.emit('join-room', { shareToken });
    const joined2 = await j2;
    assert.equal(joined2.participants.length, 2);

    const k1 = waitForEvent(tab1, 'room-kicked');
    const k2 = waitForEvent(tab2, 'room-kicked');
    const sysMsgP = waitForEvent(adminSock, 'new-message');
    adminSock.emit('kick-user', { tripId, targetUserId: String(bob._id) });
    await Promise.all([k1, k2]);
    const sysMsg = await sysMsgP;
    assert.equal(sysMsg.type, 'system');

    // Kicked user can rejoin
    const rejoinP = waitForEvent(tab1, 'room-joined');
    tab1.emit('join-room', { shareToken });
    const rejoined = await rejoinP;
    assert.equal(rejoined.role, 'member');
  } finally {
    adminSock.close();
    tab1.close();
    tab2.close();
  }
});

test('non-admin cannot moderate; admin ban blocks rejoin and unban restores access; clear-chat wipes messages', async () => {
  const ChatMessage = require('../src/models/ChatMessage');
  const { ownerToken, tripId, shareToken } = await createSharedTrip('mod');
  const { user: bob, token: bobToken } = await testEnv.createClerkUser('bob-mod', { name: 'Bob' });
  const { user: carol, token: carolToken } = await testEnv.createClerkUser('carol-mod', { name: 'Carol' });

  const adminSock = await connectAuthSocket(ownerToken);
  const bobSock = await connectAuthSocket(bobToken);
  const carolSock = await connectAuthSocket(carolToken);
  try {
    const jA = waitForEvent(adminSock, 'room-joined');
    adminSock.emit('join-room', { tripId });
    await jA;

    const jB = waitForEvent(bobSock, 'room-joined');
    bobSock.emit('join-room', { shareToken });
    await jB;

    const jC = waitForEvent(carolSock, 'room-joined');
    carolSock.emit('join-room', { shareToken });
    await jC;

    for (const [ev, payload] of [
      ['kick-user', { tripId, targetUserId: String(carol._id) }],
      ['ban-user', { tripId, targetUserId: String(carol._id) }],
      ['unban-user', { tripId, targetUserId: String(carol._id) }],
      ['clear-chat', { tripId }],
    ]) {
      const errP = waitForEvent(bobSock, 'room-error');
      bobSock.emit(ev, payload);
      const err = await errP;
      assert.equal(err.code, 'FORBIDDEN');
    }

    const bannedP = waitForEvent(bobSock, 'room-banned');
    const banListP = waitForEvent(adminSock, 'banned-users-updated');
    adminSock.emit('ban-user', { tripId, targetUserId: String(bob._id) });
    await bannedP;
    const { bannedUsers } = await banListP;
    assert.equal(bannedUsers.length, 1);
    assert.equal(String(bannedUsers[0].userId), String(bob._id));

    const blockedP = waitForEvent(bobSock, 'room-error');
    bobSock.emit('join-room', { shareToken });
    const blocked = await blockedP;
    assert.equal(blocked.code, 'BANNED');

    const unbanP = waitForEvent(adminSock, 'banned-users-updated');
    adminSock.emit('unban-user', { tripId, targetUserId: String(bob._id) });
    const afterUnban = await unbanP;
    assert.equal(afterUnban.bannedUsers.length, 0);

    const rejoinP = waitForEvent(bobSock, 'room-joined');
    bobSock.emit('join-room', { shareToken });
    await rejoinP;

    const clearedAdmin = waitForEvent(adminSock, 'chat-cleared');
    const clearedCarol = waitForEvent(carolSock, 'chat-cleared');
    adminSock.emit('clear-chat', { tripId });
    await Promise.all([clearedAdmin, clearedCarol]);
    assert.equal(await ChatMessage.countDocuments({ tripId }), 0);
  } finally {
    adminSock.close();
    bobSock.close();
    carolSock.close();
  }
});

