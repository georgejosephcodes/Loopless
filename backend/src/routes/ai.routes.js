const express = require('express');
const { aiLimiter } = require('../middleware/authRateLimiter');
const { aiAutofill, aiPlan } = require('../controllers/ai.controller');

const router = express.Router();

router.post('/ai-autofill', aiLimiter, aiAutofill);
router.post('/ai-plan', aiLimiter, aiPlan);

module.exports = router;
