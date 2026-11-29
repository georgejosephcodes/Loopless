const express = require('express');
const { handleClerkWebhook } = require('../controllers/webhook.controller');

const router = express.Router();

/**
 * Raw body needed for svix signature verification.
 * Must be mounted BEFORE express.json() in app.js.
 */
router.post(
  '/clerk',
  express.raw({ type: 'application/json' }),
  (req, res, next) => {
    // Expose raw buffer as req.rawBody for the controller
    req.rawBody = req.body;
    next();
  },
  handleClerkWebhook
);

module.exports = router;

