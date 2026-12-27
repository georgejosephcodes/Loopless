const axios = require('axios');
const { sha1Hex } = require('../utils/hashing');
const { withRetry } = require('../utils/retry');
const { getCache, setCache } = require('./cache.service');

const AUTOCOMPLETE_TTL_SECONDS = 86400;

// Photon: free OpenStreetMap search without an API key.
// shortcut: public server has fair-use limits and no uptime guarantee, self-host Photon for real traffic
async function searchPhoton(text, limit) {
  const res = await withRetry(() => axios.get(
    `https://photon.komoot.io/api/?q=${encodeURIComponent(text)}&limit=${limit}&countrycode=IN`,
    { timeout: 8000 }
  ));
  return (res.data?.features || []).map(({ properties: p = {}, geometry }) => {
    const street = [p.housenumber, p.street].filter(Boolean).join(' ');
    const name = p.name || street || p.city || 'Unknown';
    const parts = [name, street, p.district, p.city, p.state, p.country].filter(Boolean);
    return {
      name,
      formatted: [...new Set(parts)].join(', '),
      lat: Number(geometry?.coordinates?.[1]),
      lng: Number(geometry?.coordinates?.[0]),
    };
  }).filter((place) => Number.isFinite(place.lat) && Number.isFinite(place.lng));
}

/**
 * Shared geocoding helper, limited to India. Returns { lat, lng, formatted } or null
 * if the place could not be resolved. Reused by AI Autofill and AI Plan.
 */
async function geocodePlace(placeName) {
  try {
    const [place] = await searchPhoton(placeName, 1);
    if (!place) return null;
    return { lat: place.lat, lng: place.lng, formatted: place.formatted };
  } catch (geoErr) {
    console.error(`Photon failed for ${placeName}:`, geoErr.message);
    return null;
  }
}

/**
 * India-only place autocomplete, cached in Redis to limit calls to Photon.
 */
async function autocompletePlaces(text) {
  const q = String(text || '').trim();
  const cacheKey = `ac:in:${sha1Hex(q.toLowerCase())}`;

  try {
    const cached = await getCache(cacheKey);
    if (cached) return JSON.parse(cached);
  } catch (err) {
    console.error('Autocomplete cache read failed:', err.message);
  }

  const places = await searchPhoton(q, 6);
  const results = places.map(({ name, formatted, lat, lng }) => ({ name, subtitle: formatted, lat, lng }));

  try {
    await setCache(cacheKey, AUTOCOMPLETE_TTL_SECONDS, JSON.stringify(results));
  } catch (err) {
    console.error('Autocomplete cache write failed:', err.message);
  }

  return results;
}

module.exports = { geocodePlace, autocompletePlaces };
