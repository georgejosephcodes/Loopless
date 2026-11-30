/**
 * Adds cumulative distance to each stop and, for round-trip routes, appends
 * the return-to-start entry. `matrix` is in meters, indexed by each stop's
 * `originalIdx`. `estimatedMatrix` (optional, same shape) flags legs whose
 * distance/duration is a haversine estimate rather than a real ORS route.
 */
export function buildPathWithDistances(locations, matrix, totalDistanceKm, { mode = 'roundtrip', estimatedMatrix } = {}) {
  if (!locations.length) return [];

  if (!Array.isArray(matrix) || !matrix.length) {
    return locations.map((loc, i) => ({
      ...loc,
      accumulated: null,
      isStart: i === 0,
      isReturn: false,
      isEstimatedLeg: false,
    }));
  }

  let running = 0;
  const list = locations.map((loc, i) => {
    let isEstimatedLeg = false;
    if (i > 0) {
      const prevIdx = locations[i - 1].originalIdx;
      running += matrix[prevIdx]?.[loc.originalIdx] ?? 0;
      isEstimatedLeg = estimatedMatrix?.[prevIdx]?.[loc.originalIdx] === true;
    }
    return {
      ...loc,
      accumulated: (running / 1000).toFixed(2),
      isStart: i === 0,
      isReturn: false,
      isEstimatedLeg,
    };
  });

  if (mode !== 'oneway') {
    const lastIdx = locations[locations.length - 1].originalIdx;
    const startIdx = locations[0].originalIdx;
    list.push({
      ...locations[0],
      id: `${locations[0].id}-return`,
      accumulated: totalDistanceKm.toFixed(2),
      isStart: false,
      isReturn: true,
      isEstimatedLeg: estimatedMatrix?.[lastIdx]?.[startIdx] === true,
    });
  }
  return list;
}

/** Sums road travel seconds across consecutive stops (plus return leg for roundtrip). */
export function calcTotalDriveSeconds(locations, durationMatrix, mode = 'roundtrip') {
  if (!Array.isArray(durationMatrix) || !durationMatrix.length || !Array.isArray(locations) || locations.length < 2) {
    return 0;
  }
  let total = 0;
  for (let i = 1; i < locations.length; i++) {
    const prev = locations[i - 1]?.originalIdx;
    const curr = locations[i]?.originalIdx;
    total += durationMatrix[prev]?.[curr] ?? 0;
  }
  if (mode !== 'oneway') {
    const last = locations[locations.length - 1]?.originalIdx;
    const first = locations[0]?.originalIdx;
    total += durationMatrix[last]?.[first] ?? 0;
  }
  return total;
}

/** Formats seconds as compact drive duration string (e.g. '1h 24m'). */
export function formatDriveMins(totalSecs) {
  const mins = Math.round((totalSecs || 0) / 60);
  if (mins <= 0) return '—';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}
