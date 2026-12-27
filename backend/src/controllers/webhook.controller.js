const { Webhook } = require('svix');
const Trip = require('../models/Trip');
const User = require('../models/User');
const { CLERK_WEBHOOK_SECRET } = require('../config/env');

/**
 * POST /api/webhooks/clerk
 * Receives Clerk user lifecycle events and keeps MongoDB in sync.
 * Registered in Clerk dashboard → Webhooks → user.created, user.updated, user.deleted
 */
exports.handleClerkWebhook = async (req, res) => {
  const svixId        = req.headers['svix-id'];
  const svixTimestamp = req.headers['svix-timestamp'];
  const svixSignature = req.headers['svix-signature'];

  if (!svixId || !svixTimestamp || !svixSignature) {
    return res.status(400).json({ error: 'Missing svix headers.' });
  }

  // Verify the webhook signature using the raw body (svix v2 verify() throws on mismatch and returns void)
  let event;
  try {
    const wh = new Webhook(CLERK_WEBHOOK_SECRET);
    const payload = Buffer.isBuffer(req.rawBody)
      ? req.rawBody.toString('utf8')
      : String(req.rawBody ?? '');
    wh.verify(payload, {
      'svix-id': svixId,
      'svix-timestamp': svixTimestamp,
      'svix-signature': svixSignature,
    });
    event = JSON.parse(payload);
  } catch (err) {
    console.error('Clerk webhook verification failed:', err.message);
    return res.status(400).json({ error: 'Invalid webhook signature.' });
  }

  const { type, data } = event;

  try {
    if (type === 'user.created' || type === 'user.updated') {
      const clerkUserId = data.id;
      const emails      = data.email_addresses ?? [];
      const primary     = emails.find((e) => e.id === data.primary_email_address_id) ?? emails[0];
      // Accounts without an email still need a unique value here.
      const email       = primary?.email_address || `${clerkUserId}@clerk.local`;
      const firstName   = data.first_name ?? '';
      const lastName    = data.last_name ?? '';
      const name        = `${firstName} ${lastName}`.trim() || email.split('@')[0];

      await User.findOneAndUpdate(
        { clerkUserId },
        { clerkUserId, email, name },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
      );
    }

    if (type === 'user.deleted') {
      const user = await User.findOneAndDelete({ clerkUserId: data.id });
      // Public links must stop working when their owner is gone.
      if (user) {
        await Trip.updateMany({ owner: user._id }, { $set: { isShared: false }, $unset: { shareToken: 1 } });
      }
    }
  } catch (err) {
    console.error('Clerk webhook DB error:', err);
    return res.status(500).json({ error: 'Internal server error.' });
  }

  res.status(200).json({ received: true });
};

