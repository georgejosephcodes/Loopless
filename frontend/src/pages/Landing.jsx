import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Compass, Route, CalendarClock, MapPin } from 'lucide-react';
import { useAuth } from '@clerk/react';
import AppBar from '../components/AppBar';
import Logo from '../components/Logo';
import './Landing.css';

const QUICK_PROMPTS = [
  '1-day heritage forts & cafes in Kochi',
  'Weekend temples & markets in Jaipur',
  'Coastal viewpoints & beaches in Goa',
];

/**
 * Interactive 3D perspective stage with subtle mouse-tracking tilt and specular sheen.
 */
function TiltStage({ children, defaultRx = 2, defaultRy = -4 }) {
  const cardRef = useRef(null);

  const handleMove = (e) => {
    const el = cardRef.current;
    if (!el || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const ry = (px - 0.5) * 9;
    const rx = (0.5 - py) * 7;
    el.style.setProperty('--rx', `${rx.toFixed(2)}deg`);
    el.style.setProperty('--ry', `${ry.toFixed(2)}deg`);
    el.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`);
    el.style.setProperty('--my', `${(py * 100).toFixed(1)}%`);
  };

  const handleLeave = () => {
    const el = cardRef.current;
    if (!el) return;
    el.style.setProperty('--rx', `${defaultRx}deg`);
    el.style.setProperty('--ry', `${defaultRy}deg`);
    el.style.setProperty('--mx', '50%');
    el.style.setProperty('--my', '35%');
  };

  return (
    <div className="tilt-stage" onMouseMove={handleMove} onMouseLeave={handleLeave}>
      <div
        ref={cardRef}
        className="tilt-card"
        style={{ '--rx': `${defaultRx}deg`, '--ry': `${defaultRy}deg` }}
      >
        <div className="tilt-sheen" aria-hidden="true" />
        {children}
      </div>
    </div>
  );
}

const HERO_STOPS = [
  { name: 'Fort Kochi Beach', coords: '9.9658° N', c: '#FF6B4A', fg: '#0B0E14', time: '09:00', stay: '60m', drive: '8m drive' },
  { name: 'Mattancherry Palace', coords: '9.9583° N', c: '#4D8BFF', fg: '#08101E', time: '10:08', stay: '60m', drive: '4m drive' },
  { name: 'Paradesi Synagogue', coords: '9.9575° N', c: '#2DD4BF', fg: '#061A17', time: '11:12', stay: '45m', drive: '11m drive' },
  { name: 'Marine Drive Walk', coords: '9.9772° N', c: '#FBBF24', fg: '#0B0E14', time: '12:08', stay: '60m', drive: null },
];

function RouteComparisonVisual() {
  const [frame, setFrame] = useState(1); // 0: Discover, 1: Optimize, 2: Schedule
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return undefined;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return undefined;
    }
    const id = window.setInterval(() => {
      setFrame((f) => (f + 1) % 3);
    }, 3800);
    return () => window.clearInterval(id);
  }, [paused]);

  const selectFrame = (idx) => {
    setPaused(true);
    setFrame(idx);
  };

  return (
    <TiltStage defaultRx={2} defaultRy={-4}>
      <div
        className="landing-showcase"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
      >
        <div className="frame-tabs" role="tablist" aria-label="Loopless workflow frames">
          {[
            { idx: 0, num: '01', label: 'Discover' },
            { idx: 1, num: '02', label: 'Optimize' },
            { idx: 2, num: '03', label: 'Schedule' },
          ].map((t) => {
            const active = frame === t.idx;
            return (
              <button
                key={t.idx}
                type="button"
                role="tab"
                aria-selected={active}
                className={`frame-tab${active ? ' is-active' : ''}`}
                onClick={() => selectFrame(t.idx)}
              >
                <span className="frame-tab-num">{t.num}</span>
                <span>{t.label}</span>
                {active && (
                  <span
                    key={`${frame}-${paused}`}
                    className={`frame-tab-progress${paused ? ' is-paused' : ''}`}
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>

        <div className="frame-stage">
          {frame === 0 && (
            <div key="f0" className="frame-pane">
              <div className="f1-prompt-box">
                <MapPin size={14} strokeWidth={2} style={{ color: 'var(--accent-ink)', flexShrink: 0 }} />
                <span>“1-day heritage forts &amp; cafes in Kochi”</span>
                <span className="f1-cursor" aria-hidden="true" />
              </div>
              <div className="f1-stops">
                {HERO_STOPS.map((st, i) => (
                  <div
                    key={st.name}
                    className="f1-stop-row"
                    style={{ animationDelay: `${i * 90}ms` }}
                  >
                    <div className="f1-stop-left">
                      <span className="f1-pin" style={{ background: st.c, color: st.fg }}>{i + 1}</span>
                      <span>{st.name}</span>
                    </div>
                    <span className="f1-gps">GPS verified</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {frame === 1 && (
            <div key="f1" className="frame-pane">
              <svg
                className="showcase-svg"
                viewBox="0 0 420 232"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                role="img"
                aria-label="Shortest driving loop connecting 5 stops"
              >
                <path
                  d="M74 162 L318 62 L132 58 L348 160 L224 192 Z"
                  stroke="rgba(255, 107, 74, 0.34)"
                  strokeWidth="2"
                  strokeDasharray="5 5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                <path
                  id="hero-shortest-loop"
                  className="showcase-path is-drawing"
                  d="M74 162 C82 110, 102 78, 132 58 C192 44, 266 44, 318 62 C344 92, 356 126, 348 160 C308 184, 268 194, 224 192 C168 192, 114 180, 74 162 Z"
                  stroke="#4D8BFF"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                <circle r="4.5" fill="#2DD4BF" stroke="#0D121C" strokeWidth="1.5">
                  <animateMotion dur="4.8s" repeatCount="indefinite" rotate="auto">
                    <mpath href="#hero-shortest-loop" />
                  </animateMotion>
                </circle>

                <text x="74" y="190" textAnchor="middle" fontSize="10" fill="#828EA3" fontFamily="var(--font-mono)">START</text>
                <text x="132" y="38" textAnchor="middle" fontSize="10" fill="#828EA3" fontFamily="var(--font-mono)">FORT</text>
                <text x="318" y="42" textAnchor="middle" fontSize="10" fill="#828EA3" fontFamily="var(--font-mono)">CAFE</text>
                <text x="348" y="188" textAnchor="middle" fontSize="10" fill="#828EA3" fontFamily="var(--font-mono)">HARBOR</text>
                <text x="224" y="218" textAnchor="middle" fontSize="10" fill="#828EA3" fontFamily="var(--font-mono)">MARKET</text>

                <g className="showcase-pin">
                  <circle cx="74" cy="162" r="14" fill="#FF6B4A" stroke="#0E131D" strokeWidth="3" />
                  <text x="74" y="166" textAnchor="middle" fontSize="12" fontWeight="700" fill="#0B0E14" fontFamily="var(--font-mono)">1</text>
                </g>
                <g className="showcase-pin">
                  <circle cx="318" cy="62" r="13" fill="#4D8BFF" stroke="#0E131D" strokeWidth="3" />
                  <text x="318" y="66" textAnchor="middle" fontSize="12" fontWeight="700" fill="#08101E" fontFamily="var(--font-mono)">2</text>
                </g>
                <g className="showcase-pin">
                  <circle cx="132" cy="58" r="13" fill="#2DD4BF" stroke="#0E131D" strokeWidth="3" />
                  <text x="132" y="62" textAnchor="middle" fontSize="12" fontWeight="700" fill="#061A17" fontFamily="var(--font-mono)">3</text>
                </g>
                <g className="showcase-pin">
                  <circle cx="348" cy="160" r="13" fill="#FBBF24" stroke="#0E131D" strokeWidth="3" />
                  <text x="348" y="164" textAnchor="middle" fontSize="12" fontWeight="700" fill="#0B0E14" fontFamily="var(--font-mono)">4</text>
                </g>
                <g className="showcase-pin">
                  <circle cx="224" cy="192" r="13" fill="#38BDF8" stroke="#0E131D" strokeWidth="3" />
                  <text x="224" y="196" textAnchor="middle" fontSize="12" fontWeight="700" fill="#08101E" fontFamily="var(--font-mono)">5</text>
                </g>
              </svg>
            </div>
          )}

          {frame === 2 && (
            <div key="f2" className="frame-pane">
              <div className="f3-timeline">
                {HERO_STOPS.map((st, i) => (
                  <React.Fragment key={st.name}>
                    <div className="f3-row" style={{ animationDelay: `${i * 80}ms` }}>
                      <span className="f3-time">{st.time}</span>
                      <span className="f1-pin" style={{ background: st.c, color: st.fg }}>{i + 1}</span>
                      <span className="f3-place truncate">{st.name}</span>
                      <span className="f3-stay">{st.stay} visit</span>
                    </div>
                    {st.drive && <div className="f3-drive-gap">↓ {st.drive}</div>}
                  </React.Fragment>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="showcase-metrics">
          <div className="showcase-metric">
            <span className="showcase-metric-label">Stage</span>
            <span className="showcase-metric-val" style={{ color: 'var(--accent-ink)' }}>
              {frame === 0 ? '4 stops verified' : frame === 1 ? 'Shortest loop' : 'Day 1 timed'}
            </span>
          </div>
          <div className="showcase-metric">
            <span className="showcase-metric-label">Distance</span>
            <span className="showcase-metric-val" style={{ color: 'var(--teal-ink)' }}>
              11.2 km
            </span>
          </div>
          <div className="showcase-metric">
            <span className="showcase-metric-label">Drive time</span>
            <span className="showcase-metric-val">23 min</span>
          </div>
        </div>
      </div>
    </TiltStage>
  );
}

const SIM_SCENARIOS = {
  4: {
    label: '4 stops',
    orders: '24 possible orders',
    manualDrive: '1h 10m driving',
    manualPct: 38,
    smartDrive: '46m driving',
    smartPct: 24,
    saved: '24 min saved',
    zigzagPath: 'M62 124 L318 48 L120 46 L278 134 Z',
    loopPath: 'M62 124 C74 78, 96 56, 120 46 C188 34, 258 36, 318 48 C326 84, 310 116, 278 134 C202 146, 126 142, 62 124 Z',
    pins: [
      { x: 62, y: 124, c: '#FF6B4A', fg: '#0B0E14' },
      { x: 120, y: 46, c: '#4D8BFF', fg: '#08101E' },
      { x: 318, y: 48, c: '#2DD4BF', fg: '#061A17' },
      { x: 278, y: 134, c: '#FBBF24', fg: '#0B0E14' },
    ],
  },
  7: {
    label: '7 stops',
    orders: '5,040 possible orders',
    manualDrive: '2h 05m driving',
    manualPct: 56,
    smartDrive: '1h 12m driving',
    smartPct: 31,
    saved: '53 min saved',
    zigzagPath: 'M52 124 L328 48 L110 42 L292 142 L192 34 L344 102 L144 136 Z',
    loopPath: 'M52 124 C64 76, 86 52, 110 42 C140 32, 168 32, 192 34 C244 36, 294 40, 328 48 C350 66, 354 86, 344 102 C332 122, 314 134, 292 142 C240 148, 190 144, 144 136 C106 134, 74 130, 52 124 Z',
    pins: [
      { x: 52, y: 124, c: '#FF6B4A', fg: '#0B0E14' },
      { x: 110, y: 42, c: '#4D8BFF', fg: '#08101E' },
      { x: 192, y: 34, c: '#2DD4BF', fg: '#061A17' },
      { x: 328, y: 48, c: '#FBBF24', fg: '#0B0E14' },
      { x: 344, y: 102, c: '#38BDF8', fg: '#08101E' },
      { x: 292, y: 142, c: '#FF6B4A', fg: '#0B0E14' },
      { x: 144, y: 136, c: '#4D8BFF', fg: '#08101E' },
    ],
  },
  10: {
    label: '10 stops',
    orders: '3,628,800 possible orders',
    manualDrive: '3h 15m driving',
    manualPct: 74,
    smartDrive: '1h 42m driving',
    smartPct: 38,
    saved: '1h 33m saved',
    zigzagPath: 'M46 120 L338 46 L94 40 L310 144 L170 28 L352 94 L126 138 L254 32 L212 144 L76 82 Z',
    loopPath: 'M46 120 C52 96, 62 88, 76 82 C82 58, 88 46, 94 40 C124 30, 148 28, 170 28 C202 28, 232 30, 254 32 C294 36, 324 40, 338 46 C356 64, 360 80, 352 94 C344 118, 330 134, 310 144 C272 150, 238 148, 212 144 C178 144, 150 142, 126 138 C86 134, 60 128, 46 120 Z',
    pins: [
      { x: 46, y: 120, c: '#FF6B4A', fg: '#0B0E14' },
      { x: 76, y: 82, c: '#4D8BFF', fg: '#08101E' },
      { x: 94, y: 40, c: '#2DD4BF', fg: '#061A17' },
      { x: 170, y: 28, c: '#FBBF24', fg: '#0B0E14' },
      { x: 254, y: 32, c: '#38BDF8', fg: '#08101E' },
      { x: 338, y: 46, c: '#FF6B4A', fg: '#0B0E14' },
      { x: 352, y: 94, c: '#4D8BFF', fg: '#08101E' },
      { x: 310, y: 144, c: '#2DD4BF', fg: '#061A17' },
      { x: 212, y: 144, c: '#FBBF24', fg: '#0B0E14' },
      { x: 126, y: 138, c: '#38BDF8', fg: '#08101E' },
    ],
  },
};

function RouteWasteSimulator() {
  const [stopCount, setStopCount] = useState(7);
  const s = SIM_SCENARIOS[stopCount];

  return (
    <TiltStage defaultRx={1.5} defaultRy={3}>
      <div className="detour-card">
        <div className="detour-head">
          <h3>How extra stops multiply driving time</h3>
          <div className="sim-tabs" role="group" aria-label="Sample stop count">
            {[4, 7, 10].map((n) => (
              <button
                key={n}
                type="button"
                className={`sim-tab${stopCount === n ? ' is-active' : ''}`}
                onClick={() => setStopCount(n)}
                aria-pressed={stopCount === n}
              >
                {n} stops
              </button>
            ))}
          </div>
        </div>

        <div className="detour-canvas">
          <svg
            viewBox="0 0 400 172"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            role="img"
            aria-label={`Route comparison across ${stopCount} stops`}
          >
            {/* Subtle city street blocks */}
            <path d="M24 58 H376 M24 114 H376 M114 14 V158 M218 14 V158 M318 14 V158" stroke="rgba(242,245,249,0.05)" strokeWidth="1" />

            {/* Unplanned zig-zag path */}
            <path
              d={s.zigzagPath}
              stroke="rgba(255, 107, 74, 0.36)"
              strokeWidth="1.8"
              strokeDasharray="4 4"
              strokeLinejoin="round"
            />

            {/* Optimized loop with animated draw & gliding tracer */}
            <path
              id={`sim-loop-${stopCount}`}
              key={stopCount}
              className="showcase-path is-drawing"
              d={s.loopPath}
              stroke="#4D8BFF"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            <circle r="4.5" fill="#2DD4BF" stroke="#0D121C" strokeWidth="1.5">
              <animateMotion dur="4.6s" repeatCount="indefinite" rotate="auto">
                <mpath href={`#sim-loop-${stopCount}`} />
              </animateMotion>
            </circle>

            {s.pins.map((p, idx) => (
              <g key={`${stopCount}-${idx}`} className="sim-pin" style={{ animationDelay: `${idx * 25}ms` }}>
                <circle cx={p.x} cy={p.y} r="9.5" fill={p.c} stroke="#0D121C" strokeWidth="2.2" />
                <text
                  x={p.x}
                  y={p.y + 3.5}
                  textAnchor="middle"
                  fontSize="9.5"
                  fontWeight="700"
                  fill={p.fg}
                  fontFamily="var(--font-mono)"
                >
                  {idx + 1}
                </text>
              </g>
            ))}
          </svg>
        </div>

        <div className="sim-bars">
          <div className="sim-bar-row">
            <div className="sim-bar-label">
              <span>Unplanned order (backtracking)</span>
              <strong style={{ color: 'var(--origin-ink)' }}>{s.manualDrive}</strong>
            </div>
            <div className="sim-track">
              <div className="sim-fill-drive" style={{ width: `${s.manualPct}%`, background: 'var(--origin)' }} />
            </div>
          </div>

          <div className="sim-bar-row">
            <div className="sim-bar-label">
              <span>Loopless order (drive vs. time at stops)</span>
              <strong style={{ color: 'var(--teal-ink)' }}>{s.smartDrive}</strong>
            </div>
            <div className="sim-track">
              <div className="sim-fill-drive" style={{ width: `${s.smartPct}%`, background: 'var(--accent)' }} />
              <div className="sim-fill-enjoy" style={{ width: `${100 - s.smartPct}%` }} />
            </div>
          </div>
        </div>

        <div className="detour-foot">
          <span className="sim-orders-pill">{s.orders}</span>
          <span className="sim-saved-pill">{s.saved} for sightseeing</span>
        </div>
        <div className="sim-disclaimer">
          *Illustrative city-trip scenario. Actual time saved depends on how far apart your stops are and local road layout.
        </div>
      </div>
    </TiltStage>
  );
}

const Landing = () => {
  const [tripNote, setTripNote] = useState('');
  const navigate = useNavigate();
  const { isSignedIn } = useAuth();
  const containerRef = useRef(null);

  useEffect(() => {
    const root = containerRef.current;
    if (!root || typeof IntersectionObserver === 'undefined') return undefined;
    const els = root.querySelectorAll('.reveal');
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  const launchStudio = (promptText = '') => {
    const trimmed = promptText.trim();
    navigate('/plan', trimmed ? { state: { initialPrompt: trimmed } } : undefined);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    launchStudio(tripNote);
  };

  return (
    <div className="page-shell">
      <AppBar
        left={(
          <>
            <Logo to="/" />
            <span className="nav-divider" aria-hidden="true" />
            <nav className="appbar-nav" aria-label="Primary">
              <Link to="/" className="nav-link is-active">Home</Link>
              <Link to="/plan" className="nav-link">Studio</Link>
              {isSignedIn && <Link to="/trips" className="nav-link">My trips</Link>}
            </nav>
          </>
        )}
        right={(
          <button type="button" className="btn btn-primary btn-sm" onClick={() => launchStudio()}>
            <Compass size={14} strokeWidth={1.75} />
            <span>Open Studio</span>
          </button>
        )}
      />

      <div className="page-scroll" ref={containerRef}>
        <div className="landing">
          <div className="landing-grid-bg" aria-hidden="true" />

          <div className="landing-inner">
            <section className="landing-hero">
              <div className="landing-copy">
                <h1 className="landing-title">
                  Plot every stop. Drive the shortest loop.
                </h1>

                <p className="landing-lead">
                  Add places yourself or describe your trip in plain words. Loopless checks real
                  roads and puts every stop in the shortest driving order.
                </p>

                <form className="landing-launcher" onSubmit={handleSubmit}>
                  <MapPin size={16} strokeWidth={1.75} className="landing-launcher-icon" aria-hidden="true" />
                  <input
                    type="text"
                    value={tripNote}
                    onChange={(e) => setTripNote(e.target.value)}
                    placeholder="Where to? e.g. 1-day cafes in Kochi…"
                    aria-label="Describe a trip"
                  />
                  <button type="submit" className="btn btn-accent">
                    <span>Find shortest path</span>
                    <ArrowRight size={15} strokeWidth={2} />
                  </button>
                </form>

                <div className="landing-prompts">
                  <span className="landing-prompt-label">Try:</span>
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      className="landing-prompt-chip"
                      onClick={() => launchStudio(q)}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>

              <RouteComparisonVisual />
            </section>

            {/* Open Editorial Telemetry + 3D River Detour Visual (No boxed container around stats) */}
            <section className="landing-section reveal" aria-labelledby="research-heading">
              <div className="landing-section-head">
                <h2 id="research-heading">Why guessing stop order costs you hours</h2>
                <span>What transportation research and road geometry tell us</span>
              </div>

              <div className="research-grid">
                <div className="research-ledger">
                  <div className="research-row">
                    <span className="research-figure" style={{ color: 'var(--accent-ink)' }}>
                      1.3×–1.4×
                    </span>
                    <div>
                      <strong>Roads are 30–40% longer than map lines</strong>
                      <p>
                        Urban transport studies measure the average driving path at 1.3× to 1.4×
                        the straight-line distance between two points — even before traffic.
                      </p>
                      <cite>Transportation geography circuity studies</cite>
                    </div>
                  </div>

                  <div className="research-row">
                    <span className="research-figure" style={{ color: 'var(--teal-ink)' }}>
                      303 min
                    </span>
                    <div>
                      <strong>Over 5 hours spent piecing trips together</strong>
                      <p>
                        Travelers browse an average of 141+ pages in the weeks before a trip trying
                        to figure out what is nearby and what fits into one day.
                      </p>
                      <cite>Expedia Group travel research</cite>
                    </div>
                  </div>

                  <div className="research-row">
                    <span className="research-figure" style={{ color: 'var(--amber-ink)' }}>
                      3.6M+
                    </span>
                    <div>
                      <strong>Ways to visit just 10 stops</strong>
                      <p>
                        Ten destinations can be ordered 3,628,800 different ways. Picking the order
                        by eye almost always backtracks across town.
                      </p>
                      <cite>Exact combinatorial math (10!)</cite>
                    </div>
                  </div>
                </div>

                <RouteWasteSimulator />
              </div>
            </section>

            {/* Connected Horizontal Pipeline Rail (No card grid) */}
            <section className="landing-section reveal" aria-labelledby="pipeline-heading">
              <div className="landing-section-head">
                <h2 id="pipeline-heading">How Loopless plans a route</h2>
                <span>Real driving times and distances between every stop</span>
              </div>

              <div className="pipeline-rail">
                <div className="pipeline-node">
                  <span className="pipeline-badge">
                    <MapPin size={13} strokeWidth={2} aria-hidden="true" />
                    01 · PICK STOPS
                  </span>
                  <h3>Real places on the map</h3>
                  <p>
                    Search landmarks yourself or write a quick trip note. Every suggested place is
                    verified on the map so nothing is made up.
                  </p>
                </div>

                <div className="pipeline-node">
                  <span className="pipeline-badge">
                    <Route size={13} strokeWidth={2} aria-hidden="true" />
                    02 · ORDER BY ROAD
                  </span>
                  <h3>No more zig-zagging</h3>
                  <p>
                    Loopless checks actual driving distances between all your stops and orders them
                    into the fastest loop or one-way path.
                  </p>
                </div>

                <div className="pipeline-node">
                  <span className="pipeline-badge">
                    <CalendarClock size={13} strokeWidth={2} aria-hidden="true" />
                    03 · SCHEDULE &amp; SHARE
                  </span>
                  <h3>Timed day-by-day plan</h3>
                  <p>
                    Set your daily start and end times, choose how long to spend at each stop, and
                    share a clean route link with friends.
                  </p>
                </div>
              </div>
            </section>

            {/* Open 2-Column Architectural Trip Modes + Unboxed Pull-Quote */}
            <section className="landing-section reveal" aria-labelledby="scenarios-heading">
              <div className="landing-section-head">
                <h2 id="scenarios-heading">Built for how people actually travel</h2>
                <span>Round-trip loops and fixed-endpoint drives</span>
              </div>

              <div className="modes-split">
                <article className="mode-col">
                  <svg className="mode-schematic" viewBox="0 0 260 54" fill="none" aria-hidden="true">
                    <path
                      d="M22 36 C48 8, 112 8, 146 24 C180 40, 224 14, 236 30 C246 44, 174 48, 120 44 C68 40, 38 46, 22 36 Z"
                      stroke="#4D8BFF"
                      strokeWidth="2.2"
                    />
                    <circle cx="22" cy="36" r="6" fill="#FF6B4A" stroke="#0B0E14" strokeWidth="2" />
                    <circle cx="92" cy="14" r="5" fill="#4D8BFF" stroke="#0B0E14" strokeWidth="2" />
                    <circle cx="176" cy="24" r="5" fill="#2DD4BF" stroke="#0B0E14" strokeWidth="2" />
                    <circle cx="236" cy="30" r="5" fill="#FBBF24" stroke="#0B0E14" strokeWidth="2" />
                  </svg>
                  <span className="badge badge-origin scene-tag">Round-trip loop</span>
                  <h3>Start and finish at your hotel or home</h3>
                  <p>
                    Drop in cafes, museums, and viewpoints around town. Loopless orders them into
                    one continuous loop so your last stop brings you right back where you started.
                  </p>
                </article>

                <article className="mode-col">
                  <svg className="mode-schematic" viewBox="0 0 260 54" fill="none" aria-hidden="true">
                    <path
                      d="M22 38 C72 10, 114 42, 164 20 C200 6, 222 24, 238 14"
                      stroke="#2DD4BF"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                    />
                    <circle cx="22" cy="38" r="6" fill="#FF6B4A" stroke="#0B0E14" strokeWidth="2" />
                    <circle cx="92" cy="24" r="5" fill="#4D8BFF" stroke="#0B0E14" strokeWidth="2" />
                    <circle cx="164" cy="20" r="5" fill="#FBBF24" stroke="#0B0E14" strokeWidth="2" />
                    <circle cx="238" cy="14" r="6" fill="#2DD4BF" stroke="#0B0E14" strokeWidth="2" />
                  </svg>
                  <span className="badge badge-accent scene-tag">One-way path</span>
                  <h3>Lock your pickup and final drop-off</h3>
                  <p>
                    Driving from the airport to your resort or between cities? Fix Stop 1 as your
                    start and the last stop as your destination — we optimize everything in between.
                  </p>
                </article>
              </div>

              <div className="landing-quote">
                <blockquote>
                  “You shouldn’t have to cross the same bridge three times in one afternoon just
                  because your pins looked close on a map.”
                </blockquote>
                <span>Loopless route design principle — real road distances before stop ordering</span>
              </div>
            </section>

            <section className="landing-cta-band reveal">
              <div>
                <h2>Ready to map your next trip?</h2>
                <p>Open the map workbench and plan up to 15 stops in seconds.</p>
              </div>
              <button type="button" className="btn btn-accent btn-lg" onClick={() => launchStudio()}>
                <span>Find shortest path</span>
                <ArrowRight size={16} strokeWidth={2} />
              </button>
            </section>

            <footer className="landing-footer">
              <Logo to="/" />
              <nav className="landing-footer-links" aria-label="Footer">
                <Link to="/plan">Route Studio</Link>
                {isSignedIn && <Link to="/trips">My trips</Link>}
                {!isSignedIn && <Link to="/sign-in">Sign in</Link>}
              </nav>
            </footer>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Landing;
