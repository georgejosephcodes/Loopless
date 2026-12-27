const express = require('express');
const requireAuth = require('../middleware/auth');
const { userLimiter } = require('../middleware/authRateLimiter');
const ctrl = require('../controllers/chat.controller');

const router = express.Router();

router.use(requireAuth);
router.use(userLimiter);
router.get('/:tripId/history', ctrl.getHistory);
router.delete('/:tripId/history', ctrl.clearHistory);

module.exports = router;

