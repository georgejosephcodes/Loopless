const { Annotation } = require('@langchain/langgraph');

const replace = (fallback) =>
  Annotation({
    reducer: (_, next) => next,
    default: fallback,
  });

/**
 * LangGraph state schema for the 6-node Loopless trip planning pipeline.
 */
const TripPlanAnnotation = Annotation.Root({
  userPrompt: replace(() => ''),
  userLocation: replace(() => null),
  intent: replace(() => null),
  candidates: replace(() => []),
  validStops: replace(() => []),
  rejectedNames: replace(() => []),
  retryCount: replace(() => 0),
  maxStops: replace(() => 6),
  distanceMatrix: replace(() => []),
  durationMatrix: replace(() => []),
  estimatedMatrix: replace(() => []),
  orderedIndices: replace(() => []),
  totalDistanceMetres: replace(() => 0),
  itinerary: replace(() => []),
  routeGeometry: replace(() => []),
  error: replace(() => null),
});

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
    totalDistanceMetres: 0,
    itinerary: [],
    routeGeometry: [],
    error: null,
  };
}

module.exports = { TripPlanAnnotation, createInitialState };
