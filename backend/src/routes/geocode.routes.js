const express = require('express');
const { geocodeLimiter } = require('../middleware/authRateLimiter');
const geocodeService = require('../services/geocode.service');

const router = express.Router();

router.get('/autocomplete', geocodeLimiter, async (req, res) => {
  const text = String(req.query.text ?? '').trim();
  if (text.length < 2 || text.length > 120) {
    return res.status(400).json({ error: 'Search query must be 2-120 characters.' });
  }
  try {
    const results = await geocodeService.autocompletePlaces(text);
    res.json({ results });
  } catch (err) {
    console.error('Autocomplete failed:', err.message);
    res.status(503).json({ error: 'Place search is temporarily unavailable.' });
  }
});

module.exports = router;

