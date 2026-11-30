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

test('REST chat history enforces auth, shareToken, and ban rules; DELETE clears history', async () => {
  const ChatMessage = require('../src/models/ChatMessage');
  const Trip = require('../src/models/Trip');
  const { user: owner, token: ownerToken } = await testEnv.createClerkUser('rest-owner', { name: 'Owner' });
  const { user: member, token: memberToken } = await testEnv.createClerkUser('rest-member', { name: 'Member' });
  const { user: banned, token: bannedToken } = await testEnv.createClerkUser('rest-banned', { name: 'Banned' });

  const trip = await Trip.create({
    owner: owner._id,
    title: 'REST Trip',
    snapshot: { locations: [{ name: 'A', lat: 10, lng: 76 }, { name: 'B', lat: 10.1, lng: 76.1 }], totalDistanceKm: 4, mode: 'roundtrip' },
    isShared: true,
    shareToken: 'tok_rest',
    bannedUsers: [{ userId: banned._id, name: banned.name }],
  });
  const tripId = String(trip._id);
  await ChatMessage.create({ tripId, senderId: owner._id, senderName: 'Owner', senderRole: 'admin', text: 'Msg 1' });
  await ChatMessage.create({ tripId, senderId: member._id, senderName: 'Member', senderRole: 'member', text: 'Msg 2' });

  const unauth = await request(app).get(`/api/chat/${tripId}/history`);
  assert.equal(unauth.status, 401);

  const ownerRes = await request(app)
    .get(`/api/chat/${tripId}/history`)
    .set('Authorization', `Bearer ${ownerToken}`);
  assert.equal(ownerRes.status, 200);
  assert.equal(ownerRes.body.messages.length, 2);

  const memberRes = await request(app)
    .get(`/api/chat/${tripId}/history?shareToken=tok_rest`)
    .set('Authorization', `Bearer ${memberToken}`);
  assert.equal(memberRes.status, 200);
  assert.equal(memberRes.body.messages.length, 2);

  const bannedRes = await request(app)
    .get(`/api/chat/${tripId}/history?shareToken=tok_rest`)
    .set('Authorization', `Bearer ${bannedToken}`);
  assert.equal(bannedRes.status, 403);

  const forbiddenClear = await request(app)
    .delete(`/api/chat/${tripId}/history`)
    .set('Authorization', `Bearer ${memberToken}`);
  assert.equal(forbiddenClear.status, 404);

  const adminSock = await connectAuthSocket(ownerToken);
  try {
    const jP = waitForEvent(adminSock, 'room-joined');
    adminSock.emit('join-room', { tripId });
    await jP;

    const clearedP = waitForEvent(adminSock, 'chat-cleared');
    const clearRes = await request(app)
      .delete(`/api/chat/${tripId}/history`)
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(clearRes.status, 204);
    await clearedP;
    assert.equal(await ChatMessage.countDocuments({ tripId }), 0);
  } finally {
    adminSock.close();
  }
});

test('PUT /api/trips/:id broadcasts trip:updated; revokeShare respects deleteChat; delete cleans up', async () => {
  const ChatMessage = require('../src/models/ChatMessage');
  const { owner, ownerToken, tripId, shareToken } = await createSharedTrip('sync');
  const { token: memberToken } = await testEnv.createClerkUser('sync-member', { name: 'Viewer' });

  await ChatMessage.create({ tripId, senderId: owner._id, senderName: owner.name, senderRole: 'admin', text: 'Keep or delete?' });

  const memberSock = await connectAuthSocket(memberToken);
  try {
    const jP = waitForEvent(memberSock, 'room-joined');
    memberSock.emit('join-room', { shareToken });
    await jP;

    const updatedP = waitForEvent(memberSock, 'trip:updated');
    const putRes = await request(app)
      .put(`/api/trips/${tripId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ title: 'Goa Updated' });
    assert.equal(putRes.status, 200);
    const updated = await updatedP;
    assert.equal(updated.title, 'Goa Updated');

    // Revoke with deleteChat=false preserves messages and evicts member
    const revokedP = waitForEvent(memberSock, 'share:revoked');
    const revKeep = await request(app)
      .delete(`/api/trips/${tripId}/share?deleteChat=false`)
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(revKeep.status, 204);
    await revokedP;
    assert.equal(await ChatMessage.countDocuments({ tripId }), 1);

    // Re-enable share, member rejoins, revoke with deleteChat=true deletes messages
    const reShare = await request(app)
      .post(`/api/trips/${tripId}/share`)
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(reShare.status, 200);

    const jP2 = waitForEvent(memberSock, 'room-joined');
    memberSock.emit('join-room', { shareToken: reShare.body.shareToken });
    await jP2;

    const revokedP2 = waitForEvent(memberSock, 'share:revoked');
    const revDel = await request(app)
      .delete(`/api/trips/${tripId}/share?deleteChat=true`)
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(revDel.status, 204);
    await revokedP2;
    assert.equal(await ChatMessage.countDocuments({ tripId }), 0);

    // Delete trip cleans up any remaining messages
    await ChatMessage.create({ tripId, senderId: owner._id, senderName: owner.name, senderRole: 'admin', text: 'Bye' });
    const delRes = await request(app)
      .delete(`/api/trips/${tripId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(delRes.status, 204);
    assert.equal(await ChatMessage.countDocuments({ tripId }), 0);
  } finally {
    memberSock.close();
  }
});

test('null or non-object socket payloads emit room-error without crashing server', async () => {
  const { ownerToken, tripId } = await createSharedTrip('nullpayload');
  const adminSock = await connectAuthSocket(ownerToken);
  try {
    const jP = waitForEvent(adminSock, 'room-joined');
    adminSock.emit('join-room', { tripId });
    await jP;

    for (const ev of ['send-message', 'kick-user', 'ban-user', 'unban-user', 'clear-chat']) {
      const errP = waitForEvent(adminSock, 'room-error');
      adminSock.emit(ev, null);
      const err = await errP;
      assert.ok(err.code);
    }
  } finally {
    adminSock.close();
  }
});

test('participants-updated excludes evicted users immediately and evicted sockets cannot send messages', async () => {
  const { ownerToken, tripId, shareToken } = await createSharedTrip('evict-roster');
  const { user: bob, token: bobToken } = await testEnv.createClerkUser('bob-evict', { name: 'Bob' });

  const adminSock = await connectAuthSocket(ownerToken);
  const bobSock = await connectAuthSocket(bobToken);
  try {
    const jA = waitForEvent(adminSock, 'room-joined');
    adminSock.emit('join-room', { tripId });
    await jA;

    const jB = waitForEvent(bobSock, 'room-joined');
    const pOnJoin = waitForEvent(adminSock, 'participants-updated');
    bobSock.emit('join-room', { shareToken });
    await Promise.all([jB, pOnJoin]);

    const pAfterKick = waitForEvent(adminSock, 'participants-updated');
    const kickedP = waitForEvent(bobSock, 'room-kicked');
    adminSock.emit('kick-user', { tripId, targetUserId: String(bob._id) });
    const [, rosterAfterKick] = await Promise.all([kickedP, pAfterKick]);
    assert.equal(rosterAfterKick.participants.length, 1);
    assert.ok(rosterAfterKick.participants.every((p) => p.userId !== String(bob._id)));

    const sendErrP = waitForEvent(bobSock, 'room-error');
    bobSock.emit('send-message', { tripId, text: 'Ghost message' });
    const sendErr = await sendErrP;
    assert.equal(sendErr.code, 'NOT_IN_ROOM');

    const jB2 = waitForEvent(bobSock, 'room-joined');
    const pOnRejoin = waitForEvent(adminSock, 'participants-updated');
    bobSock.emit('join-room', { shareToken });
    await Promise.all([jB2, pOnRejoin]);

    const pAfterRevoke = waitForEvent(adminSock, 'participants-updated');
    const revokedP = waitForEvent(bobSock, 'share:revoked');
    const revRes = await request(app)
      .delete(`/api/trips/${tripId}/share?deleteChat=false`)
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(revRes.status, 204);
    const [, rosterAfterRevoke] = await Promise.all([revokedP, pAfterRevoke]);
    assert.equal(rosterAfterRevoke.participants.length, 1);
    assert.ok(rosterAfterRevoke.participants.every((p) => p.userId !== String(bob._id)));
  } finally {
    adminSock.close();
    bobSock.close();
  }
});

test('Studio draft trip with 0 stops can be created, shared, and live-updated with stops', async () => {
  const { token: ownerToken } = await testEnv.createClerkUser('studio-owner', { name: 'Studio Owner' });
  const { token: viewerToken } = await testEnv.createClerkUser('studio-viewer', { name: 'Studio Viewer' });

  const createRes = await request(app)
    .post('/api/trips')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ title: 'Draft Trip', snapshot: { locations: [], totalDistanceKm: 0, mode: 'roundtrip' } });
  assert.equal(createRes.status, 201);
  const tripId = createRes.body.id;

  const shareRes = await request(app)
    .post(`/api/trips/${tripId}/share`)
    .set('Authorization', `Bearer ${ownerToken}`);
  assert.equal(shareRes.status, 200);

  const viewerSock = await connectAuthSocket(viewerToken);
  try {
    const jP = waitForEvent(viewerSock, 'room-joined');
    viewerSock.emit('join-room', { shareToken: shareRes.body.shareToken });
    await jP;

    const updatedP = waitForEvent(viewerSock, 'trip:updated');
    const putRes = await request(app)
      .put(`/api/trips/${tripId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        snapshot: {
          locations: [{ name: 'Fort Kochi', lat: 9.9658, lng: 76.2421 }],
          totalDistanceKm: 0,
          mode: 'roundtrip',
        },
      });
    assert.equal(putRes.status, 200);
    const updated = await updatedP;
    assert.equal(updated.snapshot.locations.length, 1);
    assert.equal(updated.snapshot.locations[0].name, 'Fort Kochi');
  } finally {
    viewerSock.close();
  }
});

