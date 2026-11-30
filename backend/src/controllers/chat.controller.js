const mongoose = require('mongoose');
const Trip = require('../models/Trip');
const ChatMessage = require('../models/ChatMessage');
const { serializeMessage, tripRoomName } = require('../socket/chatHandler');

exports.getHistory = async (req, res) => {
  const { tripId } = req.params;
  if (!mongoose.isValidObjectId(tripId)) {
    return res.status(404).json({ error: 'Trip not found.' });
  }

  const trip = await Trip.findById(tripId, 'owner isShared shareToken bannedUsers');
  if (!trip) {
    return res.status(404).json({ error: 'Trip not found.' });
  }

  const isOwner = String(trip.owner) === req.userId;
  if (!isOwner) {
    const token = typeof req.query.shareToken === 'string' ? req.query.shareToken.trim() : '';
    if (!trip.isShared || !token || token !== trip.shareToken) {
      return res.status(403).json({ error: 'Not authorized to read this chat.' });
    }
    const isBanned = (trip.bannedUsers || []).some((b) => String(b.userId) === req.userId);
    if (isBanned) {
      return res.status(403).json({ error: 'You have been banned from this trip chat room.' });
    }
  }

  const parsedLimit = Number.parseInt(req.query.limit, 10);
  const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 100) : 50;

  const query = { tripId: trip._id };
  if (req.query.before) {
    const beforeDate = new Date(String(req.query.before));
    if (Number.isNaN(beforeDate.getTime())) {
      return res.status(400).json({ error: 'Invalid before cursor.' });
    }
    query.createdAt = { $lt: beforeDate };
  }

  const docs = await ChatMessage.find(query)
    .sort({ createdAt: -1 })
    .limit(limit + 1);

  const hasMore = docs.length > limit;
  const messages = docs.slice(0, limit).reverse().map(serializeMessage);

  res.json({ messages, hasMore });
};

exports.clearHistory = async (req, res) => {
  const { tripId } = req.params;
  if (!mongoose.isValidObjectId(tripId)) {
    return res.status(404).json({ error: 'Trip not found.' });
  }

  const trip = await Trip.findOne({ _id: tripId, owner: req.userId }, '_id');
  if (!trip) {
    return res.status(404).json({ error: 'Trip not found.' });
  }

  await ChatMessage.deleteMany({ tripId: trip._id });
  req.app?.get('io')?.to(tripRoomName(String(trip._id))).emit('chat-cleared', { tripId: String(trip._id) });

  res.status(204).end();
};

