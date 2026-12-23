import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import DocsPage from '../components/DocsPage';

const VIEW_W = 674;
const VIEW_H = 560;
const NODE_W = 180;
const NODE_H = 56;
const COL_X = [30, 260, 490];
const rowY = (row) => 2 + row * 100;

const NODES = {
  sockets: {
    label: 'Socket.io rooms',
    col: 0,
    row: 0,
    what: 'Carries trip chat and tells open viewers when a trip changes.',
    why: 'People on a shared link see a new route without reloading the page.',
    receives: 'A Clerk session token, chat messages and saved trip changes',
    produces: 'Messages, the participant list and trip updates for one room',
    fails: 'A connection without a valid token is refused. Signed-out visitors can still read the shared trip, but without chat or live updates.',
    source: ['backend/src/socket/index.js', 'backend/src/socket/chatHandler.js'],
  },
  browser: {
    label: 'Browser',
    col: 1,
    row: 0,
    what: 'Shows the map, the stop list, the finished route and the schedule.',
    why: 'You choose and check the stops here. API keys for places, roads and AI stay on the server.',
    receives: 'Routes, planner progress, schedules and live trip updates',
    produces: 'Stops, trip descriptions and saved trips',
    fails: 'Closing the planner window ends the stream, and the server stops the remaining steps.',
    source: ['frontend/src/pages/Planner.jsx', 'frontend/src/lib/aiPlanStream.js'],
  },
  redis: {
    label: 'Redis',
    col: 0,
    row: 1,
    what: 'Keeps road distances, AI answers and request counts, and passes socket messages between servers.',
    why: 'Repeated routes need no new call to the road service, and limits hold across several API servers.',
    receives: 'Distances for each pair of stops, schedules, search results and counters',
    produces: 'Cached values until their time runs out',
    fails: 'Every rate-limited request needs Redis, so routing, search and AI calls fail or wait. Your own saved trips still open.',
    source: ['backend/src/services/cache.service.js', 'backend/src/config/redis.js'],
  },
  limits: {
    label: 'Sign-in and limits',
    col: 1,
    row: 1,
    what: 'Checks who is asking for private data and how often public endpoints are used.',
    why: 'Saved trips belong to one owner. Routing and AI calls use services with quotas.',
    receives: 'A Clerk token for trips and chat, or a public request',
    produces: 'A known user, or a request that is within its limit',
    fails: 'A missing token gets a 401. Too many requests get a 429: the limits are 10 routes and 15 AI calls in 15 minutes.',
    source: [
      'backend/src/middleware/auth.js',
      'backend/src/middleware/rateLimiter.js',
      'backend/src/middleware/authRateLimiter.js',
    ],
  },
  mongo: {
    label: 'MongoDB',
    col: 0,
    row: 2,
    what: 'Stores users, saved trips and chat messages.',
    why: 'A saved trip keeps its stops, distances and road line, so it opens without being solved again.',
    receives: 'Checked trip snapshots, chat messages and user changes from Clerk',
    produces: 'Trips for their owner, and read-only trips for a share link',
    fails: 'A save that fails returns an error, and no update is sent to viewers.',
    source: ['backend/src/models/Trip.js', 'backend/src/utils/tripSnapshot.js'],
  },
  handlers: {
    label: 'API handlers',
    col: 1,
    row: 2,
    what: 'Checks each request and sends it to the part that does the work.',
    why: 'Bad input stops here, before it costs a call to another service.',
    receives: 'Stops, a trip description, a route to schedule or a trip to save',
    produces: 'JSON answers, or a stream of progress events for the AI planner',
    fails: 'Bad coordinates, fewer than 2 stops or more than 16 stops get a 400 with a reason.',
    source: ['backend/src/app.js', 'backend/src/controllers/'],
  },
  scheduler: {
    label: 'Itinerary scheduler',
    col: 2,
    row: 2,
    what: 'Turns a solved route into arrival and departure times for each day.',
    why: 'The stop order is already fixed. Gemini only fits it into your daily hours.',
    receives: 'The ordered stops, drive times, daily hours and time at each stop',
    produces: 'One row for each stop, long drive or overnight stay',
    fails: 'If Gemini fails or returns rows in the wrong shape, the API answers 503 and nothing is cached.',
    source: ['backend/src/services/geminiItinerary.service.js'],
  },
  geoapify: {
    label: 'Geoapify',
    col: 0,
    row: 3,
    what: 'Turns a place name into coordinates.',
    why: 'Coordinates come from a map service and never from the AI model.',
    receives: 'A place name or search text',
    produces: 'Latitude, longitude and a full address',
    fails: 'A name it cannot find within 8 seconds is rejected, and the planner asks for another.',
    source: ['backend/src/services/geocode.service.js'],
  },
  agent: {
    label: 'AI planner',
    col: 1,
    row: 3,
    what: 'Runs six steps that turn one sentence into a finished route.',
    why: 'Each step has one job and reports its progress, so a bad suggestion can be replaced without starting again.',
    receives: 'A description of up to 500 characters and, if you allow it, your location',
    produces: 'Checked stops, their order, short descriptions and the road line',
    fails: 'It asks for replacements up to 3 times. With fewer than 2 valid places after that, it stops and says why.',
    source: ['backend/src/agent/graph.js', 'backend/src/agent/nodes/'],
  },
  gemini: {
    label: 'Gemini',
    col: 2,
    row: 3,
    what: 'Reads the trip description, suggests places and writes the schedule.',
    why: 'It is good at language. It does not decide coordinates, distances or stop order.',
    receives: 'A prompt with the limits it must follow',
    produces: 'JSON that the server checks before use',
    fails: 'A call is stopped after 20 seconds. Text that is not valid JSON is refused.',
    source: ['backend/src/config/llm.js', 'backend/src/utils/llm.js'],
  },
  matrix: {
    label: 'Road matrix',
    col: 1,
    row: 4,
    what: 'Builds a table with the driving distance and time between every two stops.',
    why: 'Two pins can look close and still be far apart by road.',
    receives: 'Coordinates for 2 to 16 stops',
    produces: 'Distances in metres, times in seconds and a mark on each estimate',
    fails: 'A pair with no road result gets an estimate: straight line × 1.3, at 50 km/h. If the whole road service is down, the AI planner estimates every pair, but the Studio’s own route request returns an error.',
    source: ['backend/src/services/ors.service.js', 'backend/src/agent/nodes/roadMatrixBuilder.js'],
  },
  ors: {
    label: 'OpenRouteService',
    col: 2,
    row: 4,
    what: 'Measures real driving routes on OpenStreetMap roads.',
    why: 'It gives both the distances for the solver and the line drawn on the map.',
    receives: 'All stops for the table, then the ordered stops for the line',
    produces: 'Driving distances, driving times and road coordinates',
    fails: 'Each call is stopped after 12 seconds. Road matrix and Road line describe what happens next.',
    source: ['backend/src/services/ors.service.js'],
  },
  solver: {
    label: 'C++ solver',
    col: 1,
    row: 5,
    what: 'Finds the shortest order for the stops, as a loop or between two fixed ends.',
    why: 'It uses the Held-Karp method, which gives the exact best order for the table it receives.',
    receives: 'The distance table, the start and, for one-way trips, the end',
    produces: 'The total distance and the order of the stops',
    fails: 'It is stopped after 10 seconds. The Studio then shows an error, and the AI planner keeps the original order.',
    source: ['backend/src/solver/tsp.cpp', 'backend/src/controllers/optimize.controller.js'],
  },
  line: {
    label: 'Road line',
    col: 2,
    row: 5,
    what: 'Gets the road shape that the map draws through the ordered stops.',
    why: 'The line on the map follows real streets instead of jumping between pins.',
    receives: 'The stops in their solved order',
    produces: 'A list of points along the road',
    fails: 'If the full line fails, it tries each leg alone. A leg that still fails is drawn as a straight line.',
    source: ['backend/src/services/ors.service.js'],
  },
};

// Keys are "from-to" node ids; a path lights up every node its edges name.
const EDGES = {
  'browser-limits': 'M350 58 V102',
  'limits-redis': 'M260 130 H210',
  'limits-handlers': 'M350 158 V202',
  'handlers-mongo': 'M260 230 H210',
  'handlers-sockets': 'M260 216 H224 V44 H210',
  'handlers-scheduler': 'M440 230 H490',
  'handlers-agent': 'M350 258 V302',
  'handlers-matrix': 'M440 244 H465 V416 H440',
  'sockets-browser': 'M210 30 H260',
  'sockets-redis': 'M120 58 V102',
  'sockets-mongo': 'M30 30 H12 V230 H30',
  'scheduler-gemini': 'M580 258 V302',
  'agent-gemini': 'M440 330 H490',
  'agent-geoapify': 'M260 330 H210',
  'agent-matrix': 'M350 358 V402',
  'matrix-redis': 'M260 430 H242 V144 H210',
  'matrix-ors': 'M440 430 H490',
  'matrix-solver': 'M350 458 V502',
  'solver-line': 'M440 530 H490',
  'line-ors': 'M580 502 V458',
};

const LIMITED_EDGES = ['browser-limits', 'limits-redis', 'limits-handlers'];
const SOLVE_EDGES = ['matrix-redis', 'matrix-ors', 'matrix-solver', 'solver-line', 'line-ors'];

const PATHS = [
  {
    id: 'route',
    label: 'Find a route',
    text: 'Your stops are checked, measured by road, put in the shortest order and drawn on the map.',
    edges: [...LIMITED_EDGES, 'handlers-matrix', ...SOLVE_EDGES],
  },
  {
    id: 'ai',
    label: 'AI plan',
    text: 'Gemini suggests names, Geoapify finds them, and the same road table and solver set the order.',
    edges: [...LIMITED_EDGES, 'handlers-agent', 'agent-gemini', 'agent-geoapify', 'agent-matrix', ...SOLVE_EDGES],
  },
  {
    id: 'schedule',
    label: 'Schedule',
    text: 'The solved order goes to Gemini, which adds days and times without moving any stop.',
    edges: [...LIMITED_EDGES, 'handlers-scheduler', 'scheduler-gemini'],
  },
  {
    id: 'save',
    label: 'Save a trip',
    text: 'Clerk confirms who you are, then the trip is checked and stored under your account.',
    edges: ['browser-limits', 'limits-handlers', 'handlers-mongo'],
  },
  {
    id: 'live',
    label: 'Live updates',
    text: 'A saved change or chat message reaches everyone in the trip’s room, through Redis if they are on another server.',
    edges: ['handlers-sockets', 'sockets-redis', 'sockets-mongo', 'sockets-browser'],
  },
];

const DETAILS = [
  ['Why it exists', 'why'],
  ['Receives', 'receives'],
  ['Produces', 'produces'],
  ['When something fails', 'fails'],
];

function Architecture() {
  const [selected, setSelected] = useState('matrix');
  const [pathId, setPathId] = useState(null);

  const node = NODES[selected];
  const path = PATHS.find((p) => p.id === pathId);
  const activeEdges = path?.edges ?? [];
  const activeNodes = new Set(activeEdges.flatMap((id) => id.split('-')));
  // Active lines are drawn last so they stay on top where lines cross.
  const drawnEdges = [
    ...Object.keys(EDGES).filter((id) => !activeEdges.includes(id)),
    ...activeEdges,
  ];

  return (
    <section className="docs-section" aria-labelledby="architecture-heading">
      <div className="docs-head">
        <h2 id="architecture-heading">Architecture</h2>
        <div className="arch-paths" role="group" aria-label="Paths through the system">
          {PATHS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`arch-path${p.id === pathId ? ' is-active' : ''}`}
              aria-pressed={p.id === pathId}
              onClick={() => setPathId(p.id === pathId ? null : p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>
      <p className="docs-note arch-caption" aria-live="polite">
        {path ? path.text : 'Choose a path to follow it through the system.'}
      </p>
      <div className="docs-legend">
        <strong>Lines</strong>
        <span><i className="legend-line" />Calls or sends to</span>
        <span><i className="legend-line is-active" />The path you chose</span>
      </div>

      <div className="arch-grid">
        <div className="docs-scroll-x" tabIndex={0} role="region" aria-label="Architecture diagram">
          <div className="arch-map" style={{ aspectRatio: `${VIEW_W} / ${VIEW_H}` }}>
            <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} fill="none" aria-hidden="true">
              <defs>
                {['idle', 'active'].map((kind) => (
                  <marker
                    key={kind}
                    id={`arch-arrow-${kind}`}
                    viewBox="0 0 8 8"
                    refX="8"
                    refY="4"
                    markerWidth="8"
                    markerHeight="8"
                    markerUnits="userSpaceOnUse"
                    orient="auto"
                  >
                    <path d="M0 0 L8 4 L0 8 Z" className={`arch-arrow is-${kind}`} />
                  </marker>
                ))}
              </defs>
              {drawnEdges.map((id) => {
                const active = activeEdges.includes(id);
                return (
                  <path
                    key={id}
                    d={EDGES[id]}
                    className={`arch-edge${active ? ' is-active' : ''}`}
                    markerEnd={`url(#arch-arrow-${active ? 'active' : 'idle'})`}
                  />
                );
              })}
            </svg>
            {Object.entries(NODES).map(([id, n]) => (
              <button
                key={id}
                type="button"
                className={`arch-node${activeNodes.has(id) ? ' is-on-path' : ''}${id === selected ? ' is-selected' : ''}`}
                aria-pressed={id === selected}
                aria-controls="arch-detail"
                onClick={() => setSelected(id)}
                style={{
                  left: `${(COL_X[n.col] / VIEW_W) * 100}%`,
                  top: `${(rowY(n.row) / VIEW_H) * 100}%`,
                  width: `${(NODE_W / VIEW_W) * 100}%`,
                  height: `${(NODE_H / VIEW_H) * 100}%`,
                }}
              >
                {n.label}
              </button>
            ))}
          </div>
        </div>

        <div className="arch-detail" id="arch-detail" aria-live="polite">
          <h3>{node.label}</h3>
          <p>{node.what}</p>
          <dl>
            {DETAILS.map(([label, key]) => (
              <div key={key}>
                <dt>{label}</dt>
                <dd>{node[key]}</dd>
              </div>
            ))}
            <div>
              <dt>Source</dt>
              {node.source.map((file) => <dd key={file}><code>{file}</code></dd>)}
            </div>
          </dl>
        </div>
      </div>
    </section>
  );
}

function PlaceLife() {
  return (
    <section className="docs-section" aria-labelledby="life-heading">
      <h2 id="life-heading">Life of a suggested place</h2>
      <p className="docs-note">
        A place from the AI planner must pass a map check before it can join a route. The numbers
        are limits set in the code. To see it happen, describe a trip in the{' '}
        <Link to="/plan">Studio</Link>.
      </p>

      <div className="life">
        <div className="life-state is-suggested">
          <strong>Up to 15</strong>
          <span>Names suggested</span>
        </div>
        <div className="life-step">
          <strong>Find and measure</strong>
          <i className="life-arrow" aria-hidden="true" />
          <code>geospatialValidator.js</code>
          <span>Must exist and be inside the radius</span>
        </div>
        <div className="life-state is-verified">
          <strong>2 to 10</strong>
          <span>Places verified</span>
        </div>
        <div className="life-step">
          <strong>Put in order</strong>
          <i className="life-arrow" aria-hidden="true" />
          <code>tspSolver.js</code>
          <span>Shortest loop by road</span>
        </div>
        <div className="life-state is-ordered">
          <strong>1</strong>
          <span>Route</span>
        </div>
        <div className="life-return">
          <i className="life-return-line" aria-hidden="true" />
          <strong>Not found or too far</strong>
          <code>candidateDiscovery.js</code>
          <span>The name goes on a list to avoid, and Gemini suggests another. This repeats up to 3 times.</span>
        </div>
      </div>
    </section>
  );
}

const System = () => (
  <DocsPage
    title="System"
    lead="Gemini suggests, the map services check and the solver decides. Choose a part to see what it does and how it fails."
  >
    <Architecture />
    <PlaceLife />
  </DocsPage>
);

export default System;
