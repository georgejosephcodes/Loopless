import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import DocsPage from '../components/DocsPage';

const STEP_MS = 6000;
const FLOW_MS = 1100; // matches the flowDot duration in Docs.css
const FLOW_W = 900;
const FLOW_H = 330;
const BOX_W = 210;
const BOX_H = 90;
const PLANNER_X = 345;
const ROW_Y = [0, 120, 240];

const BOXES = [
  { id: 'browser', label: 'Browser', sub: 'Where you describe the trip', x: 0, row: 0 },
  { id: 'redis', label: 'Redis', sub: 'Remembers road distances', x: 0, row: 1 },
  { id: 'solver', label: 'C++ solver', sub: 'Finds the shortest order', x: 0, row: 2 },
  { id: 'gemini', label: 'Gemini', sub: 'Suggests place names', x: 690, row: 0 },
  { id: 'geoapify', label: 'Geoapify', sub: 'Finds each place on the map', x: 690, row: 1 },
  { id: 'ors', label: 'OpenRouteService', sub: 'Measures the roads', x: 690, row: 2 },
];

const EMPTY = { text: 'Empty', kind: 'empty' };
const VERIFIED = { text: 'Verified', kind: 'verified' };
const MEASURED = { text: 'Measured', kind: 'verified' };
const ORDERED = [1, 3, 2, 4].map((n) => ({ text: `Visit ${n}`, kind: 'ordered' }));

// Each flow moves dots between one box and the planner; `toBox` reverses the direction.
// `turn: 1` starts a flow after the ones before it have arrived.
const STEPS = [
  {
    title: 'You describe a trip',
    text: 'You ask for four stops in one sentence. Gemini reads the city, the radius and the number of stops from it.',
    flows: [
      { box: 'browser', dots: ['request'] },
      { box: 'gemini', toBox: true, turn: 1, dots: ['request'] },
    ],
    slots: [EMPTY, EMPTY, EMPTY, EMPTY],
  },
  {
    title: 'Gemini suggests names',
    text: 'The planner needs four places, so it asks for six. Gemini sends names only. Coordinates come from the map service.',
    flows: [{ box: 'gemini', dots: ['request', 'request', 'request', 'request', 'request', 'request'] }],
    slots: [EMPTY, EMPTY, EMPTY, EMPTY],
  },
  {
    title: 'Every name is checked on the map',
    text: 'Geoapify looks up each name. In this example three are real and close enough. The other three are missing or too far away.',
    flows: [{ box: 'geoapify', dots: ['verified', 'rejected', 'verified', 'rejected', 'verified', 'rejected'] }],
    slots: [VERIFIED, VERIFIED, VERIFIED, EMPTY],
  },
  {
    title: 'The planner asks again',
    text: 'One place is still needed. Gemini gets the rejected names as a list to avoid and suggests two more. The first one passes.',
    flows: [
      { box: 'gemini', dots: ['request', 'request'] },
      { box: 'geoapify', turn: 1, dots: ['verified'] },
    ],
    slots: [VERIFIED, VERIFIED, VERIFIED, VERIFIED],
  },
  {
    title: 'Roads are measured',
    text: 'The planner looks for each pair of stops in Redis. If any pair is missing, OpenRouteService measures them all by road.',
    flows: [
      { box: 'redis', toBox: true, dots: ['request', 'request'] },
      { box: 'ors', turn: 1, dots: ['verified', 'verified', 'verified', 'verified'] },
    ],
    slots: [MEASURED, MEASURED, MEASURED, MEASURED],
  },
  {
    title: 'The solver finds the order',
    text: 'The C++ solver returns the shortest loop through all four stops. The result is exact for the distances it receives.',
    flows: [{ box: 'solver', dots: ['ordered'] }],
    slots: ORDERED,
  },
  {
    title: 'The route reaches your browser',
    text: 'Gemini writes a short note for each stop while OpenRouteService returns the road line. Then the full route goes to the map.',
    flows: [
      { box: 'gemini', dots: ['request'] },
      { box: 'ors', dots: ['verified'] },
      { box: 'browser', toBox: true, turn: 1, dots: ['ordered', 'ordered', 'ordered', 'ordered'] },
    ],
    slots: ORDERED,
  },
];

const DOT_KEY = [
  ['request', 'Request or name'],
  ['verified', 'Place or road checked'],
  ['rejected', 'Rejected name'],
  ['ordered', 'Finished route'],
];

/** Start x, end x and y of the line between a box and the planner, in the direction of travel. */
function flowLine({ box, toBox }) {
  const { x, row } = BOXES.find((b) => b.id === box);
  const isLeft = x < PLANNER_X;
  const boxEdge = isLeft ? x + BOX_W : x;
  const plannerEdge = isLeft ? PLANNER_X : PLANNER_X + BOX_W;
  const [start, end] = toBox ? [plannerEdge, boxEdge] : [boxEdge, plannerEdge];
  return { start, end, y: ROW_Y[row] + BOX_H / 2 };
}

const place = (x, y, w, h) => ({
  left: `${(x / FLOW_W) * 100}%`,
  top: `${(y / FLOW_H) * 100}%`,
  width: `${(w / FLOW_W) * 100}%`,
  height: `${(h / FLOW_H) * 100}%`,
});

function FlowDots({ flow }) {
  const { start, end, y } = flowLine(flow);
  const count = flow.dots.length;
  const wait = (flow.turn ?? 0) * FLOW_MS;
  return flow.dots.map((kind, i) => {
    const travelled = ((end - start) * (i + 1)) / (count + 1);
    return (
      <circle
        key={i}
        className={`flow-dot is-${kind}`}
        r="6"
        cx={start + travelled}
        cy={y}
        style={{ '--from': `${-travelled}px`, animationDelay: `${wait + (count - 1 - i) * 90}ms` }}
      />
    );
  });
}

function HowItWorks() {
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(
    () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  const isLast = step === STEPS.length - 1;
  const running = playing && !isLast;

  useEffect(() => {
    if (!running) return undefined;
    const timer = window.setTimeout(() => setStep(step + 1), STEP_MS);
    return () => window.clearTimeout(timer);
  }, [running, step]);

  const goTo = (next) => {
    setPlaying(false);
    setStep(next);
  };

  const togglePlay = () => {
    if (isLast) setStep(0);
    setPlaying(!running);
  };

  const { title, text, flows, slots } = STEPS[step];
  const busy = new Set(flows.map((f) => f.box));
  // A stop changes when the last dots arrive, not when the step starts.
  const arrival = (Math.max(...flows.map((f) => f.turn ?? 0)) + 1) * FLOW_MS;
  const before = STEPS[step - 1]?.slots ?? slots;

  return (
    <section className="docs-section" aria-labelledby="how-heading">
      <h2 id="how-heading">How it works: one sentence, four stops</h2>

      <div className="flow-head">
        <div className="flow-copy" aria-live={running ? 'off' : 'polite'}>
          <span>Step {step + 1} of {STEPS.length}</span>
          <h3>{title}</h3>
          <p>{text}</p>
        </div>
        <div className="flow-controls">
          <button type="button" className="btn btn-secondary" disabled={step === 0} onClick={() => goTo(step - 1)}>
            Back
          </button>
          <button type="button" className="btn btn-secondary" disabled={isLast} onClick={() => goTo(step + 1)}>
            Next
          </button>
          <button type="button" className="btn btn-primary flow-play" onClick={togglePlay}>
            {running ? 'Pause' : isLast ? 'Replay' : 'Play'}
          </button>
        </div>
      </div>

      <div className="docs-scroll-x" tabIndex={0} role="region" aria-label="Planner diagram">
        <div className="flow-map" style={{ aspectRatio: `${FLOW_W} / ${FLOW_H}` }}>
          <svg viewBox={`0 0 ${FLOW_W} ${FLOW_H}`} fill="none" aria-hidden="true">
            {BOXES.map(({ id }) => {
              const { start, end, y } = flowLine({ box: id });
              return (
                <path key={id} d={`M${start} ${y} H${end}`} className={`flow-line${busy.has(id) ? ' is-busy' : ''}`} />
              );
            })}
            {/* Keyed by step so the dots move again each time the step changes. */}
            <g key={step}>
              {flows.map((flow) => <FlowDots key={flow.box} flow={flow} />)}
            </g>
          </svg>

          {BOXES.map((b) => (
            <div
              key={b.id}
              className={`flow-box${busy.has(b.id) ? ' is-busy' : ''}`}
              style={place(b.x, ROW_Y[b.row], BOX_W, BOX_H)}
            >
              <strong>{b.label}</strong>
              <span>{b.sub}</span>
            </div>
          ))}
          <div className="flow-box is-busy" style={place(PLANNER_X, 0, BOX_W, FLOW_H)}>
            <strong>AI planner</strong>
            <span>Runs the steps in order</span>
            <ul className="flow-slots" aria-label="The four stops in this example">
              {slots.map((slot, i) => (
                <li
                  key={`${step}-${i}`}
                  className={`flow-slot is-${slot.kind}${slot.text !== before[i].text ? ' is-new' : ''}`}
                  style={{ animationDelay: `${arrival}ms` }}
                >
                  {slot.text}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      <div className="docs-legend">
        <strong>Dots</strong>
        {DOT_KEY.map(([kind, label]) => (
          <span key={kind}><i className={`legend-dot is-${kind}`} />{label}</span>
        ))}
      </div>
      <p className="docs-after">
        For every part, file and failure case, open the <Link to="/system">system map</Link>.
      </p>
    </section>
  );
}

const HEADLINES = [
  ['16', 'stops in the largest route'],
  ['27.95 ms', 'mean time to solve it'],
  ['35.8', 'of those solved per second'],
];

const BENCHMARKS = [
  ['Solver, 4 stops', '500 solves', '147.7', '6.77 ms mean'],
  ['Solver, 12 stops', '100 solves', '125.6', '7.96 ms mean'],
  ['Solver, 16 stops', '20 solves', '35.8', '27.95 ms mean'],
  ['Health check', '50 connections, 10 s', '20,408.4', '2.00 ms median'],
  ['Save a trip', '50 connections, 10 s', '1,811.3', '26.00 ms median'],
  ['List saved trips', '50 connections, 10 s', '114.4', '457.00 ms median'],
];

function Measured() {
  return (
    <section className="docs-section" aria-labelledby="measured-heading">
      <h2 id="measured-heading">Measured: an exact 16-stop route</h2>
      <p className="docs-note">
        Results from the project README, run on one local machine. They are not live, and your
        machine will give different numbers.
      </p>

      <dl className="docs-figures">
        {HEADLINES.map(([value, label]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>

      <div className="docs-scroll-x" tabIndex={0} role="region" aria-label="Benchmark results">
        <table className="docs-table">
          <thead>
            <tr>
              <th scope="col">Test</th>
              <th scope="col">Load</th>
              <th scope="col">Per second</th>
              <th scope="col">Time</th>
            </tr>
          </thead>
          <tbody>
            {BENCHMARKS.map(([name, load, rate, time]) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                <td>{load}</td>
                <td>{rate}</td>
                <td>{time}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="docs-small">
        Solver times include starting a new process each time. The API tests used in-memory
        databases. Calls to Gemini, Geoapify and OpenRouteService are not part of any number here.
      </p>
    </section>
  );
}

const DB_COMPARISON = [
  ['Save a trip', 'One atomic write to one document', 'A transaction across several tables', 'MongoDB'],
  ['Open a trip', 'One document holds the whole trip', 'Joins for stops, distances and schedule', 'MongoDB'],
  ['Delete a trip and its chat', 'Two writes, so a crash between them can leave messages behind', 'One delete with a foreign key cascade', 'SQL'],
  ['Report across many trips', 'Possible, but harder to write', 'What SQL is made for', 'SQL'],
];

function DatabaseDecision() {
  return (
    <section className="docs-section" aria-labelledby="database-heading">
      <h2 id="database-heading">Key decision: MongoDB instead of SQL</h2>
      <div className="docs-prose">
        <p>
          Loopless stores users, trips and chat messages in MongoDB. The reason is the shape of a
          trip: stops, distance tables, a road line and a schedule that are saved and opened
          together. As SQL rows, one large trip could need more than 2,000. Here it is one document.
        </p>
        <p>
          No query in the app joins or searches inside trips. It finds them by owner, by id or by
          share link.
        </p>
      </div>

      <div className="docs-scroll-x" tabIndex={0} role="region" aria-label="MongoDB and SQL compared">
        <table className="docs-table is-text">
          <thead>
            <tr>
              <th scope="col">Task</th>
              <th scope="col">MongoDB, used here</th>
              <th scope="col">SQL tables</th>
              <th scope="col">Better fit</th>
            </tr>
          </thead>
          <tbody>
            {DB_COMPARISON.map(([task, mongo, sql, better]) => (
              <tr key={task}>
                <th scope="row">{task}</th>
                <td>{mongo}</td>
                <td>{sql}</td>
                <td>{better}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="docs-prose">
        <h3>Why not move to PostgreSQL now?</h3>
        <p>
          PostgreSQL could keep the whole trip in one JSONB column, and it would work well. But
          moving means rewriting the models, queries and tests, and no feature would work better
          for it.
        </p>
        <h3>What would change this decision</h3>
        <p>
          Shared team accounts, billing or reports across trips. Those need links between many
          records and strict rules, and there PostgreSQL would be the better choice.
        </p>
        <p className="docs-small">Reasoning. This repository has no benchmark of the two databases.</p>
      </div>
    </section>
  );
}

const REASONS = [
  {
    title: 'Why the order is exact',
    body: [
      'A loop of 16 stops has more than 1.3 trillion possible orders. Held-Karp reuses the best answer for each group of visited stops, so it needs about 17 million steps and still finds the shortest one.',
      'The price is growth: each extra stop more than doubles the work. That is why the solver stops at 16 and the Studio at 15.',
    ],
    basis: 'Measured. 16 stops took 27.95 ms on average.',
  },
  {
    title: 'Why the solver is a separate program',
    body: [
      'The API starts a small C++ program for each route and sends it the distance table. If it crashes or takes over 10 seconds, the API keeps running.',
      'The cost is a few milliseconds to start it. A route request from the Studio leaves the API free during that time. The AI planner does not: it blocks its server process until the solver ends.',
    ],
    basis: 'Reasoning. This repository has no benchmark of a solver inside Node.js.',
  },
  {
    title: 'Why the AI never sets coordinates',
    body: [
      'A language model can invent a place or put a real one in the wrong city. A route built on that would look correct and be useless.',
      'So Gemini only suggests names. Each one is looked up on a map and measured from the centre of the search. Names that fail are replaced.',
    ],
    basis: 'Tested. One test rejects a suggestion and expects the planner to ask for a replacement.',
  },
  {
    title: 'Why distances are stored by pair',
    body: [
      'Redis keeps one entry for each pair of stops, for 30 days. If you remove a stop, or switch between a loop and a one-way trip, every pair is already known.',
      'Adding a new stop still measures the whole table again, because the road service is asked for all pairs at once.',
    ],
    basis: 'Tested. A second request for the same stops is answered from Redis.',
  },
  {
    title: 'Why some distances are estimates',
    body: [
      'Sometimes there is no road result between two stops. Loopless then uses the straight-line distance × 1.3 and a speed of 50 km/h, and marks that pair as an estimate.',
      'Estimates are kept for 1 hour instead of 30 days, so a real distance can soon replace them.',
    ],
    basis: 'Tested. A missing pair is filled with an estimate and marked.',
  },
  {
    title: 'Why live updates go through Redis',
    body: [
      'Two people on the same trip may be connected to different API servers. Redis passes each message on, so both receive it.',
      'A missed message loses no data. Trips and chat messages are saved in MongoDB before they are sent.',
    ],
    basis: 'Reasoning. The tests check live updates on one server, not across several.',
  },
  {
    title: 'Why Redis is not the main database',
    body: [
      'Redis holds data that can be lost: distances, AI answers and request counts. Each entry has an end time and can be made again.',
      'MongoDB holds what cannot be made again: accounts, saved trips and chat. Emptying Redis makes the next requests slower, but no trip is lost.',
    ],
    basis: 'Reasoning. It follows from what each store holds in the code.',
  },
  {
    title: 'Why planner progress is a one-way stream',
    body: [
      'The AI planner takes several steps, so the server sends an event as each one starts and ends. Only the server needs to talk, so a plain HTTP stream is enough and no socket is opened.',
      'Closing the planner window closes the stream. The server sees this and stops the remaining steps, which saves AI and map calls.',
    ],
    basis: 'Tested. One test reads the stream and expects all six steps. Closing it early has no test.',
  },
];

const Engineering = () => (
  <DocsPage
    title="Engineering"
    lead="Why Loopless is built this way. Each reason below says whether it is measured, tested or reasoned."
  >
    <HowItWorks />
    <Measured />
    <DatabaseDecision />
    <div className="docs-reasons">
      <h2>More design decisions</h2>
      {REASONS.map(({ title, body, basis }) => (
        <section key={title} className="docs-reason">
          <h3>{title}</h3>
          <div>
            {body.map((p) => <p key={p}>{p}</p>)}
            <p className="docs-small">{basis}</p>
          </div>
        </section>
      ))}
    </div>
  </DocsPage>
);

export default Engineering;
