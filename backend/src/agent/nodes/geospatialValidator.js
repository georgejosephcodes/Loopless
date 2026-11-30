/**
 * Node 3 — Geospatial Validator Tool
 * Input:  state.candidates, state.intent, state.validStops (accumulates across retries)
 * Output: state.validStops (appended), state.rejectedNames (fed back to Node 2 on retry)
 *
 * - Geocodes each candidate via Geoapify
 * - Filters by Haversine radius
 * - Deduplicates by coordinate
 * - Returns split of valid / rejected for the conditional edge
 */

const { geocodePlace } = require('../../services/geocode.service');
const { haversineDistance, norm } = require('../../utils/geo');

async function geospatialValidator(state) {
  const { candidates, intent, validStops: existingValid = [] } = state;

  const radiusKm = Number(intent.radiusKm) || 20;

  // Use browser GPS directly when prompt requested "near me", otherwise geocode the anchor
  const anchor = intent.useUserLocation && state.userLocation
    ? { lat: Number(state.userLocation.lat), lng: Number(state.userLocation.lng) }
    : await geocodePlace(intent.referenceLocation || intent.city);
  if (!anchor) {
    throw new Error(`Geospatial validator: could not geocode anchor "${intent.referenceLocation || intent.city}"`);
  }

  const usedCoords = new Set(
    existingValid.map(s => `${Number(s.lat).toFixed(4)},${Number(s.lng).toFixed(4)}`)
  );

  const newValid = [];
  const rejectedNames = [];

  for (const candidateName of candidates) {
    // Skip if we already have enough stops
    if (existingValid.length + newValid.length >= state.maxStops) break;

    const geocoded = await geocodePlace(candidateName);
    if (!geocoded) {
      rejectedNames.push(candidateName);
      continue;
    }

    const { lat, lng, formatted } = geocoded;
    const distance = haversineDistance(
      Number(anchor.lat), Number(anchor.lng),
      Number(lat),        Number(lng)
    );

    if (distance > radiusKm) {
      rejectedNames.push(candidateName);
      continue;
    }

    const coordKey = `${Number(lat).toFixed(4)},${Number(lng).toFixed(4)}`;
    if (usedCoords.has(coordKey)) continue;
    usedCoords.add(coordKey);

    newValid.push({
      name: formatted || candidateName,
      lat,
      lng,
      reason: '',
    });
  }

  return {
    validStops: [...existingValid, ...newValid],
    rejectedNames,
  };
}

module.exports = { geospatialValidator };

