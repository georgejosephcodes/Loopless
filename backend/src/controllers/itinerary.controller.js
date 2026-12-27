const { timeStringToMinutes } = require('../utils/time');
const { buildSchedule, ScheduleError } = require('../services/schedule.service');

const MAX_STOPS = 16;
const MAX_NAME_LENGTH = 200;

/**
 * 10. SMART ITINERARY ENDPOINT
 */
function itinerary(req, res) {
  const {
    optimizedRoute,
    durationMatrix,
    estimatedMatrix,
    startTime = '09:00',
    endTime = '18:00',
    stayMinutes = 60,
    stayMinutesByStop,
  } = req.body;

  if (!Array.isArray(optimizedRoute) || optimizedRoute.length === 0) {
    return res.status(400).json({
      error: 'An optimized route with at least one stop is required.',
    });
  }

  if (optimizedRoute.length > MAX_STOPS || !optimizedRoute.every((stop) => stop && typeof stop === 'object')) {
    return res.status(400).json({
      error: `The route must have 1-${MAX_STOPS} valid stops.`,
    });
  }

  if (!Array.isArray(durationMatrix) || !durationMatrix.length) {
    return res.status(400).json({
      error: 'A duration matrix is required. Please re-run Optimize Route first.',
    });
  }

  const startMinutes = timeStringToMinutes(startTime);
  const endMinutes = timeStringToMinutes(endTime);

  if (startMinutes == null || endMinutes == null) {
    return res.status(400).json({
      error: 'Trip start and end time must be in HH:MM format.',
    });
  }

  if (endMinutes <= startMinutes) {
    return res.status(400).json({
      error: 'Trip end time must be after trip start time.',
    });
  }

  const stay = Number(stayMinutes);
  if (!Number.isFinite(stay) || stay < 5 || stay > 1440) {
    return res.status(400).json({
      error: 'Stay duration must be a positive number, up to 24 hours.',
    });
  }

  let perStopStay;
  if (stayMinutesByStop && typeof stayMinutesByStop === 'object') {
    perStopStay = {};
    for (const [idx, val] of Object.entries(stayMinutesByStop)) {
      const num = Number(val);
      if (!Number.isFinite(num) || num < 5 || num > 1440) {
        return res.status(400).json({
          error: 'Each custom stay duration must be a positive number, up to 24 hours.',
        });
      }
      perStopStay[idx] = num;
    }
  }

  try {
    const result = buildSchedule({
      optimizedRoute: optimizedRoute.map(({ name, originalIdx }) => ({
        name: String(name ?? 'Stop').slice(0, MAX_NAME_LENGTH),
        originalIdx,
      })),
      durationMatrix,
      estimatedMatrix,
      startMinutes,
      endMinutes,
      stayMinutes: stay,
      stayMinutesByStop: perStopStay,
    });

    res.json({ itinerary: result });
  } catch (err) {
    if (err instanceof ScheduleError) return res.status(400).json({ error: err.message });
    console.error('Itinerary generation failed:', err.message);
    res.status(500).json({ error: 'Could not generate itinerary.' });
  }
}

module.exports = { itinerary };
