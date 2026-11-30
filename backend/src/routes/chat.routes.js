const express = require('express');
const requireAuth = require('../middleware/auth');
const ctrl = require('../controllers/chat.controller');

const router = express.Router();

router.use(requireAuth);
router.get('/:tripId/history', ctrl.getHistory);
router.delete('/:tripId/history', ctrl.clearHistory);

module.exports = router;

