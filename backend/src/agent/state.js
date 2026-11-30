/**
 * TripPlanState — shared state object passed between every LangGraph node.
 * Each node reads from it and returns a partial update (only the keys it changed).
 */

/**
 * @typedef {Object} TripPlanState
 * @property {string}   userPrompt          - Raw NL input from the user
 * @property {{lat: number, lng: number}|null} userLocation - Browser GPS coords if available
 * @property {Object}   intent              - Parsed intent: { city, referenceLocation, radiusKm, categories, pace }
 * @property {Array}    candidates          - POI names suggested by Gemini (strings)
 * @property {Array}    validStops          - Geocoded + radius-filtered stops [{ name, lat, lng, reason }]
 * @property {Array}    rejectedNames       - Names that failed geocoding or were outside radius (fed back to Node 2)
 * @property {number}   retryCount          - How many times Node 2→3 has looped
 * @property {number}   maxStops            - Target stop count (from intent)
 * @property {number[][]} distanceMatrix    - NxN road distances in metres
 * @property {number[][]} durationMatrix    - NxN road durations in seconds
 * @property {boolean[][]} estimatedMatrix  - NxN flags for estimated (non-ORS) cells
 * @property {number[]}   orderedIndices    - TSP result: stop indices in optimal visit order
 * @property {Array}    itinerary           - Final narrated itinerary rows from Node 6
 * @property {string[]} sseEvents           - SSE payloads already emitted (for replay on reconnect)
 * @property {string}   error               - Set if any node hits an unrecoverable error
 */

/** @returns {TripPlanState} */
function createInitialState(userPrompt, userLocation = null) {
  return {
    userPrompt,
    userLocation,
    intent: null,
    candidates: [],
    validStops: [],
    rejectedNames: [],
    retryCount: 0,
    maxStops: 6,
    distanceMatrix: [],
    durationMatrix: [],
    estimatedMatrix: [],
    orderedIndices: [],
    itinerary: [],
    sseEvents: [],
    error: null,
  };
}

module.exports = { createInitialState };

