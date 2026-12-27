const mongoose = require('mongoose');
const Trip = require('../models/Trip');
const User = require('../models/User');
const ChatMessage = require('../models/ChatMessage');

const MAX_MESSAGE_LENGTH = 1000;
const HISTORY_LIMIT = 100;
const RATE_WINDOW_MS = 5000;
const RATE_MAX_MESSAGES = 12;
const RATE_MAX_EVENTS = 40;

const tripRoomName = (tripId) => `trip:${tripId}`;
const userRoomName = (tripId, userId) => `trip:${tripId}:user:${userId}`;
const asObject = (val) => (val && typeof val === 'object' && !Array.isArray(val) ? val : {});

function serializeMessage(doc) {
  return {
    id: String(doc._id),
    tripId: String(doc.tripId),
    senderId: doc.senderId ? String(doc.senderId) : null,
    senderName: doc.senderName,
    senderRole: doc.senderRole,
    type: doc.type,
    text: doc.text,
    createdAt: doc.createdAt,
  };
}

function serializeBannedUsers(trip) {
  return (trip?.bannedUsers || []).map((b) => ({
    userId: String(b.userId),
    name: b.name || 'User',
    bannedAt: b.bannedAt,
  }));
}

async function getParticipants(io, tripId, { excludeSocketId = null, excludeUserIds = [] } = {}) {
  const id = String(tripId);
  const excluded = new Set(excludeUserIds.map(String));
  const sockets = await io.in(tripRoomName(id)).fetchSockets();
  const byUser = new Map();

  for (const s of sockets) {
    if (excludeSocketId && s.id === excludeSocketId) continue;
    const u = s.data?.user;
    if (!u?.id || excluded.has(u.id)) continue;
    if (s.data?.room?.tripId !== id) continue;
    const role = s.data.room.role === 'admin' ? 'admin' : 'member';
    const existing = byUser.get(u.id);
    if (!existing || role === 'admin') {
      byUser.set(u.id, { userId: u.id, name: u.name, role });
    }
  }

  return Array.from(byUser.values()).sort((a, b) => {
    if (a.role === b.role) return a.name.localeCompare(b.name);
    return a.role === 'admin' ? -1 : 1;
  });
}

function emitRoomError(socket, code, message) {
  socket.emit('room-error', { code, message });
}

function isRateLimited(socket, key, max) {
  const now = Date.now();
  const recent = (socket.data[key] || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  const isOver = recent.length >= max;
  if (!isOver) recent.push(now);
  socket.data[key] = recent;
  return isOver;
}

function requireAdminInRoom(socket, tripId) {
  const id = String(tripId || '');
  const inRoom =
    socket.data.room?.tripId === id &&
    socket.data.room?.role === 'admin' &&
    socket.rooms.has(tripRoomName(id));

  if (!inRoom) {
    emitRoomError(socket, 'FORBIDDEN', 'Only the room admin can perform this action.');
    return false;
  }
  return true;
}

async function leaveCurrentRoom(io, socket) {
  const prev = socket.data.room;
  if (!prev?.tripId) return;

  const prevTripRoom = tripRoomName(prev.tripId);
  const prevUserRoom = userRoomName(prev.tripId, socket.data.user.id);
  socket.data.room = null;
  await socket.leave(prevTripRoom);
  await socket.leave(prevUserRoom);

  const participants = await getParticipants(io, prev.tripId);
  io.to(prevTripRoom).emit('participants-updated', { participants });
}

async function resolveTripForJoin(user, payload) {
  const { tripId, shareToken } = asObject(payload);
  if (typeof tripId === 'string' && mongoose.isValidObjectId(tripId)) {
    const trip = await Trip.findById(tripId);
    if (!trip) return { error: ['NOT_FOUND', 'Trip not found.'] };
    if (String(trip.owner) !== user.id) {
      return { error: ['FORBIDDEN', 'Only the trip owner can open this room directly.'] };
    }
    return { trip, role: 'admin' };
  }

  if (typeof shareToken === 'string' && shareToken.trim()) {
    const trip = await Trip.findOne({ shareToken: shareToken.trim(), isShared: true });
    if (!trip) return { error: ['NOT_FOUND', 'Shared trip not found or sharing is off.'] };
    const role = String(trip.owner) === user.id ? 'admin' : 'member';
    return { trip, role };
  }

  return { error: ['NOT_FOUND', 'A valid tripId or shareToken is required.'] };
}

async function evictUserFromRoom(io, tripId, targetUserId, eventName, message) {
  const tripRoom = tripRoomName(tripId);
  const targetUserRoom = userRoomName(tripId, targetUserId);
  const targetSockets = await io.in(targetUserRoom).fetchSockets();

  let targetName = null;
  for (const s of targetSockets) {
    if (!targetName && s.data?.user?.name) targetName = s.data.user.name;
    if (s.data?.room?.tripId === String(tripId)) {
      s.data.room = null;
    }
  }

  io.to(targetUserRoom).emit(eventName, { tripId: String(tripId), message });
  io.in(targetUserRoom).local.socketsLeave([tripRoom, targetUserRoom]);
  io.in(targetUserRoom).socketsLeave([tripRoom, targetUserRoom]);

  return targetName;
}

async function resolveTargetName(targetUserId, fallbackName) {
  if (fallbackName) return fallbackName;
  const user = await User.findById(targetUserId, 'name');
  return user?.name || 'User';
}

async function persistAndBroadcastSystemMessage(io, tripId, text) {
  const doc = await ChatMessage.create({
    tripId,
    senderName: 'System',
    senderRole: 'system',
    type: 'system',
    text,
  });
  io.to(tripRoomName(tripId)).emit('new-message', serializeMessage(doc));
}

function registerChatHandlers(io, socket) {
  const { user } = socket.data;

  // Every event reads the database, so limit joins and moderation too.
  socket.use((_event, next) => {
    if (isRateLimited(socket, 'eventTimestamps', RATE_MAX_EVENTS)) {
      emitRoomError(socket, 'RATE_LIMITED', 'Too many actions. Please slow down.');
      return;
    }
    next();
  });

  socket.on('join-room', async (payload) => {
    try {
      const { trip, role, error } = await resolveTripForJoin(user, payload);
      if (error) {
        emitRoomError(socket, error[0], error[1]);
        return;
      }

      const tripId = String(trip._id);
      const isBanned =
        role !== 'admin' && (trip.bannedUsers || []).some((b) => String(b.userId) === user.id);
      if (isBanned) {
        emitRoomError(socket, 'BANNED', 'You have been banned from this trip chat room.');
        return;
      }

      if (socket.data.room?.tripId && socket.data.room.tripId !== tripId) {
        await leaveCurrentRoom(io, socket);
      }

      const tripRoom = tripRoomName(tripId);
      const userRoom = userRoomName(tripId, user.id);
      socket.data.room = { tripId, role };
      await socket.join(tripRoom);
      await socket.join(userRoom);

      const historyDocs = await ChatMessage.find({ tripId })
        .sort({ createdAt: -1 })
        .limit(HISTORY_LIMIT);
      const messages = historyDocs.reverse().map(serializeMessage);
      const participants = await getParticipants(io, tripId);

      socket.emit('room-joined', {
        tripId,
        selfUserId: user.id,
        role,
        participants,
        messages,
        ...(role === 'admin' ? { bannedUsers: serializeBannedUsers(trip) } : {}),
      });

      io.to(tripRoom).emit('participants-updated', { participants });
    } catch (err) {
      console.error('join-room error:', err);
      emitRoomError(socket, 'ROOM_ERROR', 'Could not join trip chat room.');
    }
  });

  socket.on('send-message', async (payload) => {
    try {
      const { tripId, text } = asObject(payload);
      const id = typeof tripId === 'string' ? tripId : '';
      if (!id || socket.data.room?.tripId !== id || !socket.rooms.has(tripRoomName(id))) {
        emitRoomError(socket, 'NOT_IN_ROOM', 'Join the trip chat room before sending messages.');
        return;
      }

      if (typeof text !== 'string') {
        emitRoomError(socket, 'INVALID_MESSAGE', 'Only text messages are allowed.');
        return;
      }
      const trimmed = text.trim();
      if (!trimmed || trimmed.length > MAX_MESSAGE_LENGTH) {
        emitRoomError(
          socket,
          'INVALID_MESSAGE',
          `Message must be between 1 and ${MAX_MESSAGE_LENGTH} characters.`
        );
        return;
      }

      if (isRateLimited(socket, 'msgTimestamps', RATE_MAX_MESSAGES)) {
        emitRoomError(socket, 'RATE_LIMITED', 'Slow down — sending messages too quickly.');
        return;
      }

      const trip = await Trip.findById(id, 'owner isShared bannedUsers');
      if (!trip) {
        emitRoomError(socket, 'NOT_FOUND', 'Trip no longer exists.');
        return;
      }

      const role = String(trip.owner) === user.id ? 'admin' : 'member';
      if (role !== 'admin') {
        if (!trip.isShared) {
          emitRoomError(socket, 'FORBIDDEN', 'Sharing has been turned off for this trip.');
          return;
        }
        if ((trip.bannedUsers || []).some((b) => String(b.userId) === user.id)) {
          emitRoomError(socket, 'BANNED', 'You have been banned from this trip chat room.');
          return;
        }
      }

      const doc = await ChatMessage.create({
        tripId: id,
        senderId: user.id,
        senderName: user.name,
        senderRole: role,
        type: 'message',
        text: trimmed,
      });

      io.to(tripRoomName(id)).emit('new-message', serializeMessage(doc));
    } catch (err) {
      console.error('send-message error:', err);
      emitRoomError(socket, 'MESSAGE_ERROR', 'Could not send message.');
    }
  });

  socket.on('kick-user', async (payload) => {
    try {
      const { tripId, targetUserId } = asObject(payload);
      const id = typeof tripId === 'string' ? tripId : '';
      if (!requireAdminInRoom(socket, id)) return;
      if (typeof targetUserId !== 'string' || !mongoose.isValidObjectId(targetUserId) || targetUserId === user.id) {
        emitRoomError(socket, 'INVALID_TARGET', 'Cannot kick this user.');
        return;
      }

      const targetId = targetUserId;
      const activeName = await evictUserFromRoom(
        io,
        id,
        targetId,
        'room-kicked',
        'You were removed from this chat room by the admin.'
      );
      const targetName = await resolveTargetName(targetId, activeName);
      await persistAndBroadcastSystemMessage(io, id, `${targetName} was removed from the room by the admin.`);

      const participants = await getParticipants(io, id, { excludeUserIds: [targetId] });
      io.to(tripRoomName(id)).emit('participants-updated', { participants });
    } catch (err) {
      console.error('kick-user error:', err);
      emitRoomError(socket, 'MODERATION_ERROR', 'Could not remove user.');
    }
  });

  socket.on('ban-user', async (payload) => {
    try {
      const { tripId, targetUserId } = asObject(payload);
      const id = typeof tripId === 'string' ? tripId : '';
      if (!requireAdminInRoom(socket, id)) return;
      if (typeof targetUserId !== 'string' || !mongoose.isValidObjectId(targetUserId) || targetUserId === user.id) {
        emitRoomError(socket, 'INVALID_TARGET', 'Cannot ban this user.');
        return;
      }

      const targetId = targetUserId;
      const activeName = await evictUserFromRoom(
        io,
        id,
        targetId,
        'room-banned',
        'You have been banned from this trip chat room by the admin.'
      );
      const targetName = await resolveTargetName(targetId, activeName);

      // Atomic guard avoids duplicate ban entries/system notices on rapid clicks.
      const updatedTrip = await Trip.findOneAndUpdate(
        { _id: id, 'bannedUsers.userId': { $ne: targetId } },
        { $push: { bannedUsers: { userId: targetId, name: targetName } } },
        { returnDocument: 'after' }
      );

      let tripForList = updatedTrip;
      if (updatedTrip) {
        await persistAndBroadcastSystemMessage(io, id, `${targetName} was banned from the room by the admin.`);
      } else {
        tripForList = await Trip.findById(id, 'bannedUsers');
        if (!tripForList) {
          emitRoomError(socket, 'NOT_FOUND', 'Trip not found.');
          return;
        }
      }

      const participants = await getParticipants(io, id, { excludeUserIds: [targetId] });
      io.to(tripRoomName(id)).emit('participants-updated', { participants });
      io.to(userRoomName(id, user.id)).emit('banned-users-updated', {
        bannedUsers: serializeBannedUsers(tripForList),
      });
    } catch (err) {
      console.error('ban-user error:', err);
      emitRoomError(socket, 'MODERATION_ERROR', 'Could not ban user.');
    }
  });

  socket.on('unban-user', async (payload) => {
    try {
      const { tripId, targetUserId } = asObject(payload);
      const id = typeof tripId === 'string' ? tripId : '';
      if (!requireAdminInRoom(socket, id)) return;
      if (typeof targetUserId !== 'string' || !mongoose.isValidObjectId(targetUserId)) {
        emitRoomError(socket, 'INVALID_TARGET', 'Invalid user.');
        return;
      }

      const targetId = targetUserId;
      const trip = await Trip.findByIdAndUpdate(
        id,
        { $pull: { bannedUsers: { userId: targetId } } },
        { returnDocument: 'after' }
      );
      if (!trip) {
        emitRoomError(socket, 'NOT_FOUND', 'Trip not found.');
        return;
      }

      io.to(userRoomName(id, user.id)).emit('banned-users-updated', {
        bannedUsers: serializeBannedUsers(trip),
      });
    } catch (err) {
      console.error('unban-user error:', err);
      emitRoomError(socket, 'MODERATION_ERROR', 'Could not unban user.');
    }
  });

  socket.on('clear-chat', async (payload) => {
    try {
      const { tripId } = asObject(payload);
      const id = typeof tripId === 'string' ? tripId : '';
      if (!requireAdminInRoom(socket, id)) return;

      await ChatMessage.deleteMany({ tripId: id });
      io.to(tripRoomName(id)).emit('chat-cleared', { tripId: id });
    } catch (err) {
      console.error('clear-chat error:', err);
      emitRoomError(socket, 'MODERATION_ERROR', 'Could not clear chat.');
    }
  });

  socket.on('disconnecting', async () => {
    try {
      if (io._closing) return;
      const room = socket.data.room;
      if (!room?.tripId) return;
      const participants = await getParticipants(io, room.tripId, { excludeSocketId: socket.id });
      io.to(tripRoomName(room.tripId)).emit('participants-updated', { participants });
    } catch (err) {
      if (err?.name !== 'ClientClosedError' && err?.message !== 'The client is closed') {
        console.error('disconnecting handler error:', err);
      }
    }
  });
}

module.exports = {
  registerChatHandlers,
  serializeMessage,
  getParticipants,
  tripRoomName,
  userRoomName,
};
