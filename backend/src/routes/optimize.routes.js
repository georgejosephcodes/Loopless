const express = require('express');
const { optimizeLimiter } = require('../middleware/authRateLimiter');
const { optimizeRoute } = require('../controllers/optimize.controller');

const router = express.Router();

router.post('/optimize', optimizeLimiter, optimizeRoute);

module.exports = router;
