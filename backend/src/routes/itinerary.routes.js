const express = require('express');
const { scheduleLimiter } = require('../middleware/authRateLimiter');
const { itinerary } = require('../controllers/itinerary.controller');

const router = express.Router();

router.post('/itinerary', scheduleLimiter, itinerary);

module.exports = router;
