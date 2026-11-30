const express = require('express');
const { aiLimiter } = require('../middleware/authRateLimiter');
const { itinerary } = require('../controllers/itinerary.controller');

const router = express.Router();

router.post('/itinerary', aiLimiter, itinerary);

module.exports = router;
