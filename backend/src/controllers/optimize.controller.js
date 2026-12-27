const { getORSMatrices, getORSRouteGeometry, buildEstimatedMatrices } = require('../services/ors.service');
const { solveRoute } = require('../services/solver.service');

const MAX_LOCATIONS = 16;

/**
 * 5. OPTIMIZE ENDPOINT
 */
async function optimizeRoute(req, res) {
  const { locations: rawLocations, mode = 'roundtrip', startIdx, endIdx } = req.body;

  if (!Array.isArray(rawLocations) || rawLocations.length < 2) {
    return res.status(400).json({ error: 'Minimum 2 locations required.' });
  }
  if (rawLocations.length > MAX_LOCATIONS) {
    return res.status(400).json({ error: `Maximum ${MAX_LOCATIONS} locations allowed.` });
  }

  const locations = rawLocations.map((l) => ({ ...l, lat: Number(l?.lat), lng: Number(l?.lng) }));
  const hasValidCoords = locations.every(({ lat, lng }) => (
    Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180
  ));
  if (!hasValidCoords) {
    return res.status(400).json({ error: 'Each location needs valid lat and lng coordinates.' });
  }

  const n = locations.length;
  const isOneWay = mode === 'oneway';

  if (isOneWay) {
    const validStart = Number.isInteger(startIdx) && startIdx >= 0 && startIdx < n;
    const validEnd = Number.isInteger(endIdx) && endIdx >= 0 && endIdx < n;
    if (!validStart || !validEnd || startIdx === endIdx) {
      return res.status(400).json({ error: 'One-way mode requires distinct start and end stops.' });
    }
  }

  const controller = new AbortController();
  res.on('close', () => controller.abort());

  const orsMatrices = await getORSMatrices(locations);
  // Without road data, answer with straight-line estimates. The app marks them as estimated.
  const { distanceMatrix, durationMatrix, estimatedMatrix } = orsMatrices.distanceMatrix
    ? orsMatrices
    : buildEstimatedMatrices(locations);

  let solved;
  try {
    solved = await solveRoute(distanceMatrix, {
      ...(isOneWay ? { oneWay: true, startIdx, endIdx } : {}),
      signal: controller.signal,
    });
  } catch (err) {
    if (controller.signal.aborted) return undefined;
    console.error('C++ solver error:', err.message);
    return err.status === 503
      ? res.status(503).json({ error: 'Route optimizer is busy. Try again in a moment.' })
      : res.status(500).json({ error: 'Optimization engine failed.' });
  }

  const { indices, totalDistanceMetres } = solved;
  const orderedLocations = indices.map((i) => locations[i]);
  if (!isOneWay) {
    // Round trip: close the loop back to the start for map/geometry purposes.
    orderedLocations.push(locations[indices[0]]);
  }

  res.json({
    path: indices.map((i) => ({ ...locations[i], originalIdx: i })),
    distance: (totalDistanceMetres / 1000).toFixed(2),
    mode: isOneWay ? 'oneway' : 'roundtrip',
    matrix: distanceMatrix,
    durationMatrix,
    estimatedMatrix,
    routeGeometry: await getORSRouteGeometry(orderedLocations),
  });
}

module.exports = { optimizeRoute };
