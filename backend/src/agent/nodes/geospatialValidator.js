/**
 * Node 3 — Geospatial Validator Tool
 * Input:  state.candidates, state.intent, state.validStops (accumulates across retries)
 * Output: state.validStops (appended), state.rejectedNames (fed back to Node 2 on retry)
 *
 * - Geocodes each candidate via Photon
 * - Filters by Haversine radius
 * - Deduplicates by coordinate
 * - Returns split of valid / rejected for the conditional edge
 */

const { geocodePlace } = require('../../services/geocode.service');
const { haversineDistance } = require('../../utils/geo');

async function geospatialValidator(state) {
  const {
    candidates,
    intent,
    validStops: existingValid = [],
    rejectedNames: existingRejected = [],
  } = state;

  const radiusKm = Number(intent.radiusKm) || 20;

  const anchorQuery = String(intent.referenceLocation || intent.city || '').trim();
  const hasLoc = Boolean(
    state.userLocation &&
    Number.isFinite(Number(state.userLocation.lat)) &&
    Number.isFinite(Number(state.userLocation.lng))
  );
  // Use browser GPS directly when prompt requested "near me", otherwise geocode the anchor
  const anchor = intent.useUserLocation && hasLoc
    ? { lat: Number(state.userLocation.lat), lng: Number(state.userLocation.lng) }
    : (anchorQuery ? await geocodePlace(anchorQuery) : null);
  if (!anchor) {
    const message = anchorQuery
      ? `Could not find "${anchorQuery}" on the map. Try a nearby city or landmark in India.`
      : 'Enable location access or include a city name in your trip description.';
    throw Object.assign(new Error(message), { expose: true });
  }

  const usedCoords = new Set(
    existingValid.map(s => `${Number(s.lat).toFixed(4)},${Number(s.lng).toFixed(4)}`)
  );
  const usedNames = new Set(
    existingValid.map(s => String(s.name || '').split(',')[0].trim().toLowerCase()).filter(Boolean)
  );

  const newValid = [];
  const rejectedSet = new Set(existingRejected);

  for (const candidateName of candidates) {
    // Skip if we already have enough stops
    if (existingValid.length + newValid.length >= state.maxStops) break;

    const candidateBase = String(candidateName || '').split(',')[0].trim().toLowerCase();
    if (!candidateBase || usedNames.has(candidateBase)) continue;

    const geocoded = await geocodePlace(candidateName);
    if (!geocoded) {
      rejectedSet.add(candidateName);
      continue;
    }

    const { lat, lng, formatted } = geocoded;
    const distance = haversineDistance(
      Number(anchor.lat), Number(anchor.lng),
      Number(lat),        Number(lng)
    );

    if (distance > radiusKm) {
      rejectedSet.add(candidateName);
      continue;
    }

    const coordKey = `${Number(lat).toFixed(4)},${Number(lng).toFixed(4)}`;
    const displayName = formatted || candidateName;
    const baseName = String(displayName).split(',')[0].trim().toLowerCase();
    if (usedCoords.has(coordKey) || (baseName && usedNames.has(baseName))) continue;
    usedCoords.add(coordKey);
    usedNames.add(candidateBase);
    if (baseName) usedNames.add(baseName);

    newValid.push({
      name: displayName,
      lat,
      lng,
      reason: '',
    });
  }

  return {
    validStops: [...existingValid, ...newValid],
    rejectedNames: Array.from(rejectedSet),
  };
}

module.exports = { geospatialValidator };

