const { clerkMiddleware, getAuth, clerkClient, verifyToken } = require('@clerk/express');

/**
 * Drop-in replacement for the old custom JWT requireAuth middleware.
 * Attaches req.userId (MongoDB User._id string) after verifying the Clerk session token.
 * Falls back to syncing the user from Clerk API if the webhook has not arrived yet.
 */

const User = require('../models/User');
const { CLERK_SECRET_KEY, CLIENT_ORIGINS, IS_PROD } = require('../config/env');

// In production, accept only tokens issued to our own site.
const tokenRules = IS_PROD ? { authorizedParties: CLIENT_ORIGINS } : {};

// Clerk session verification middleware — validates the Bearer token from frontend.
const clerkAuth = clerkMiddleware(tokenRules);

async function verifySessionToken(token) {
  return verifyToken(token, { secretKey: CLERK_SECRET_KEY, ...tokenRules });
}

async function syncUserFromClerk(clerkUserId) {
  const clerkUser = await clerkClient.users.getUser(clerkUserId);
  if (!clerkUser) return null;

  const primary =
    clerkUser.emailAddresses?.find((e) => e.id === clerkUser.primaryEmailAddressId) ||
    clerkUser.emailAddresses?.[0];
  const email = primary?.emailAddress || `${clerkUserId}@clerk.local`;
  const name =
    `${clerkUser.firstName ?? ''} ${clerkUser.lastName ?? ''}`.trim() ||
    clerkUser.username ||
    email.split('@')[0];

  try {
    return await User.findOneAndUpdate(
      { clerkUserId },
      { clerkUserId, email, name },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    );
  } catch (err) {
    // A first visit sends several requests at once, and another one may have created the user.
    if (err.code === 11000) return User.findOne({ clerkUserId });
    throw err;
  }
}

async function requireAuth(req, res, next) {
  // Run Clerk's own middleware first to populate req.auth
  clerkAuth(req, res, async (err) => {
    if (err) return res.status(401).json({ error: 'Authentication required.' });

    const { userId: clerkUserId } = getAuth(req);
    if (!clerkUserId) return res.status(401).json({ error: 'Authentication required.' });

    try {
      let user = await User.findOne({ clerkUserId });
      if (!user) {
        user = await syncUserFromClerk(clerkUserId);
      }
      if (!user) return res.status(401).json({ error: 'User not found. Please sign in again.' });

      // Attach MongoDB _id (same field name as before so all controllers work unchanged)
      req.userId = String(user._id);
      next();
    } catch (dbErr) {
      console.error('requireAuth DB error:', dbErr);
      res.status(500).json({ error: 'Internal server error.' });
    }
  });
}

requireAuth.syncUserFromClerk = syncUserFromClerk;
requireAuth.verifySessionToken = verifySessionToken;

module.exports = requireAuth;
