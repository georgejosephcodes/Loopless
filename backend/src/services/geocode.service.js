const axios = require('axios');
const { GEOAPIFY_API_KEY } = require('../config/env');
const { sha1Hex } = require('../utils/hashing');
const { getCache, setCache } = require('./cache.service');

const AUTOCOMPLETE_TTL_SECONDS = 86400;

/**
 * Shared Geoapify geocoding helper. Returns { lat, lng, formatted } or null
 * if the place could not be resolved. Reused by AI Autofill and AI Plan.
 */
async function geocodePlace(placeName) {
  try {
    const geoRes = await axios.get(
      `https://api.geoapify.com/v1/geocode/search?text=${encodeURIComponent(
        placeName
      )}&limit=1&apiKey=${GEOAPIFY_API_KEY}`,
      { timeout: 8000 }
    );

    const feature = geoRes.data.features?.[0];
    if (!feature) return null;

    return {
      lat: feature.properties.lat,
      lng: feature.properties.lon,
      formatted: feature.properties.formatted || placeName,
    };
  } catch (geoErr) {
    console.error(`Geoapify failed for ${placeName}:`, geoErr.message);
    return null;
  }
}

/**
 * Proxies place autocomplete through the backend so GEOAPIFY_API_KEY stays off the client.
 * Falls back to OpenStreetMap Nominatim when GEOAPIFY_API_KEY is unset.
 */
async function autocompletePlaces(text) {
  const q = String(text || '').trim();
  const cacheKey = `ac:${sha1Hex(q.toLowerCase())}`;

  try {
    const cached = await getCache(cacheKey);
    if (cached) return JSON.parse(cached);
  } catch (err) {
    console.error('Autocomplete cache read failed:', err.message);
  }

  let parsed = [];
  if (GEOAPIFY_API_KEY) {
    const res = await axios.get(
      `https://api.geoapify.com/v1/geocode/autocomplete?text=${encodeURIComponent(q)}&limit=6&apiKey=${GEOAPIFY_API_KEY}`,
      { timeout: 8000 }
    );
    parsed = (res.data?.features || []).map((f) => ({
      name: f.properties?.name || f.properties?.formatted?.split(',')[0] || 'Unknown',
      subtitle: f.properties?.formatted || '',
      lat: Number(f.properties?.lat),
      lng: Number(f.properties?.lon),
    }));
  } else {
    const res = await axios.get(
      `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(q)}&limit=6`,
      { headers: { 'User-Agent': 'Loopless/1.0' }, timeout: 8000 }
    );
    parsed = (Array.isArray(res.data) ? res.data : []).map((item) => {
      const parts = String(item.display_name || '').split(',').map((s) => s.trim());
      return {
        name: item.name || parts[0] || 'Unknown',
        subtitle: item.display_name || '',
        lat: Number(item.lat),
        lng: Number(item.lon),
      };
    });
  }

  const results = parsed.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));

  try {
    await setCache(cacheKey, AUTOCOMPLETE_TTL_SECONDS, JSON.stringify(results));
  } catch (err) {
    console.error('Autocomplete cache write failed:', err.message);
  }

  return results;
}

module.exports = { geocodePlace, autocompletePlaces };
