const { clerkMiddleware, getAuth } = require('@clerk/express');

/**
 * Drop-in replacement for the old custom JWT requireAuth middleware.
 * Attaches req.userId (MongoDB User._id string) after verifying the Clerk session token.
 */

const User = require('../models/User');

// Clerk session verification middleware — validates the Bearer token from frontend.
const clerkAuth = clerkMiddleware();

async function requireAuth(req, res, next) {
  // Run Clerk's own middleware first to populate req.auth
  clerkAuth(req, res, async (err) => {
    if (err) return res.status(401).json({ error: 'Authentication required.' });

    const { userId: clerkUserId } = getAuth(req);
    if (!clerkUserId) return res.status(401).json({ error: 'Authentication required.' });

    try {
      // Look up the MongoDB user by their Clerk ID
      const user = await User.findOne({ clerkUserId });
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

module.exports = requireAuth;
