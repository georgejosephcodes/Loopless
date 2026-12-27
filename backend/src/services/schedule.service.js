const { minutesToTimeString } = require('../utils/time');

// Same limit as a saved trip, see utils/tripSnapshot.js.
const MAX_ROWS = 200;

class ScheduleError extends Error {}

/**
 * 9. ITINERARY SCHEDULER
 *
 * Puts the solved stop order into days, using only the daily hours.
 * - A drive or visit that does not fit today starts the next morning.
 * - A drive or visit longer than a whole day uses the rest of today and continues on the next days.
 */
function buildSchedule({
  optimizedRoute,
  durationMatrix,
  estimatedMatrix,
  startMinutes,
  endMinutes,
  stayMinutes,
  stayMinutesByStop,
}) {
  const dayLength = endMinutes - startMinutes;
  const rows = [];
  let day = 1;
  let clock = startMinutes;

  const nextDay = () => {
    day += 1;
    clock = startMinutes;
  };
  const addRow = (row) => {
    if (rows.length >= MAX_ROWS) throw new ScheduleError('This trip needs too many days. Use longer daily hours.');
    rows.push({ day, isTravelDay: false, isStayDay: false, estimatedTravel: false, travelMinutes: 0, stayMinutes: 0, ...row });
  };

  optimizedRoute.forEach((stop, i) => {
    const from = optimizedRoute[i - 1]?.originalIdx;
    const seconds = Number(durationMatrix[from]?.[stop.originalIdx]);
    const estimatedTravel = estimatedMatrix?.[from]?.[stop.originalIdx] === true;
    let travel = seconds > 0 && Number.isFinite(seconds) ? Math.round(seconds / 60) : 0;
    let stay = stayMinutesByStop?.[stop.originalIdx] ?? stayMinutes;

    if (travel <= dayLength && clock + travel > endMinutes) nextDay();
    while (clock + travel > endMinutes) {
      const today = endMinutes - clock;
      if (today > 0) {
        addRow({ place: `Traveling to ${stop.name}`, arrival: null, departure: null, travelMinutes: today, isTravelDay: true, estimatedTravel });
        travel -= today;
      }
      nextDay();
    }
    clock += travel;

    if (clock === endMinutes || (stay <= dayLength && clock + stay > endMinutes)) nextDay();
    let isFirstRow = true;
    while (stay > 0) {
      const today = Math.min(stay, endMinutes - clock);
      addRow({
        place: isFirstRow ? stop.name : `Staying at ${stop.name}`,
        arrival: minutesToTimeString(clock),
        departure: minutesToTimeString(clock + today),
        stayMinutes: today,
        ...(isFirstRow ? { travelMinutes: travel, estimatedTravel } : { isStayDay: true }),
      });
      clock += today;
      stay -= today;
      isFirstRow = false;
      if (stay > 0) nextDay();
    }
  });

  return rows;
}

module.exports = { buildSchedule, ScheduleError };
