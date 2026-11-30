const User = require('../models/User');
const requireAuth = require('../middleware/auth');

function extractToken(socket) {
  const authToken = socket.handshake.auth?.token;
  if (typeof authToken === 'string' && authToken.trim()) {
    return authToken.replace(/^Bearer\s+/i, '').trim();
  }
  const header = socket.handshake.headers?.authorization;
  if (typeof header === 'string' && header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  return null;
}

/**
 * Socket.io handshake middleware enforcing Clerk authentication (no guest access).
 * Attaches verified MongoDB user identity to socket.data.user.
 */
async function wsAuth(socket, next) {
  const token = extractToken(socket);
  if (!token) {
    return next(new Error('AUTH_REQUIRED'));
  }

  let clerkUserId;
  try {
    const payload = await requireAuth.verifySessionToken(token);
    clerkUserId = payload?.sub;
  } catch {
    return next(new Error('AUTH_INVALID'));
  }

  if (!clerkUserId) {
    return next(new Error('AUTH_INVALID'));
  }

  try {
    let user = await User.findOne({ clerkUserId });
    if (!user) {
      user = await requireAuth.syncUserFromClerk(clerkUserId);
    }
    if (!user) {
      return next(new Error('AUTH_INVALID'));
    }

    socket.data.user = {
      id: String(user._id),
      clerkUserId: user.clerkUserId,
      name: user.name,
    };
    return next();
  } catch (err) {
    console.error('wsAuth DB error:', err);
    return next(new Error('AUTH_ERROR'));
  }
}

module.exports = wsAuth;
