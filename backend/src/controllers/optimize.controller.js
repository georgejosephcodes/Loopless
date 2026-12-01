const path = require('path');
const { execFile } = require('child_process');
const { getORSMatrices, getORSRouteGeometry } = require('../services/ors.service');

const MAX_LOCATIONS = 16;

/**
 * 5. OPTIMIZE ENDPOINT
 */
async function optimizeRoute(req, res) {
  const { locations, mode = 'roundtrip', startIdx, endIdx } = req.body;

  if (!Array.isArray(locations) || locations.length < 2) {
    return res.status(400).json({ error: 'Minimum 2 locations required.' });
  }
  if (locations.length > MAX_LOCATIONS) {
    return res.status(400).json({ error: `Maximum ${MAX_LOCATIONS} locations allowed.` });
  }

  const hasValidCoords = locations.every((l) => {
    const lat = Number(l?.lat);
    const lng = Number(l?.lng);
    return Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
  });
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

  const { distanceMatrix: matrix, durationMatrix, estimatedMatrix } = await getORSMatrices(locations);

  if (!matrix) {
    return res.status(500).json({ error: 'Failed to retrieve distance data.' });
  }

  const solverStart = isOneWay ? startIdx : 0;
  const solverModeFlag = isOneWay ? 1 : 0;
  const solverEnd = isOneWay ? endIdx : -1;
  let inputData = `${n} ${solverStart} ${solverModeFlag} ${solverEnd}\n`;

  matrix.forEach((row) => {
    inputData += row.join(' ') + '\n';
  });

  const SOLVER_PATH = path.join(__dirname, '..', 'solver', 'tsp');

  const child = execFile(SOLVER_PATH, { timeout: 10000 }, async (error, stdout) => {
    if (error) {
      console.error('C++ Solver Error:', error);
      return res.status(500).json({ error: 'Optimization engine failed.' });
    }

    try {
      const lines = stdout.trim().split('\n');
      if (lines.length < 2) {
        return res.status(500).json({ error: 'Invalid solver output.' });
      }

      const indices = lines[1].trim().split(/\s+/).map(Number);
      if (indices.length !== n || indices.some((i) => !Number.isInteger(i) || i < 0 || i >= n)) {
        return res.status(500).json({ error: 'Invalid solver output.' });
      }

      const optimizedPath = indices.map((i) => ({
        ...locations[i],
        originalIdx: i,
      }));

      const orderedLocations = indices.map((i) => locations[i]);
      if (!isOneWay) {
        // Round trip: close the loop back to the start for map/geometry purposes.
        orderedLocations.push(locations[indices[0]]);
      }

      const routeGeometry = await getORSRouteGeometry(orderedLocations);

      res.json({
        path: optimizedPath,
        distance: (Number(lines[0]) / 1000).toFixed(2),
        mode: isOneWay ? 'oneway' : 'roundtrip',
        matrix,
        durationMatrix,
        estimatedMatrix,
        routeGeometry,
      });
    } catch (err) {
      console.error('Optimize response error:', err);
      res.status(500).json({ error: 'Optimization engine failed.' });
    }
  });

  child.stdin.write(inputData);
  child.stdin.end();
}

module.exports = { optimizeRoute };
