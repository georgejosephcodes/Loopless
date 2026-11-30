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

const HERO_STOPS = [
  { name: 'Fort Kochi Beach', coords: '9.9658° N', leg: 'Start', c: '#00FF85', fg: '#0D0D0D', time: '09:00', stay: '60m', drive: '8m drive', x: 74, y: 170, label: 'Start' },
  { name: 'Mattancherry Palace', coords: '9.9583° N', leg: '3.2 km', c: '#1E90FF', fg: '#0D0D0D', time: '10:08', stay: '60m', drive: '4m drive', x: 142, y: 62, label: 'Fort' },
  { name: 'Paradesi Synagogue', coords: '9.9575° N', leg: '1.4 km', c: '#FF0099', fg: '#FFFFFF', time: '11:12', stay: '45m', drive: '11m drive', x: 328, y: 58, label: 'Palace' },
  { name: 'Marine Drive Walk', coords: '9.9772° N', leg: '4.1 km', c: '#FFFFFF', fg: '#0D0D0D', time: '12:08', stay: '60m', drive: null, x: 386, y: 168, label: 'Harbor' },
];

const STAGE_LOOP_PATH =
  'M74 170 C92 110, 114 78, 142 62 C202 46, 268 44, 328 58 C362 86, 384 124, 386 168 C332 198, 264 206, 206 202 C148 198, 102 188, 74 170 Z';
const STAGE_ONEWAY_PATH =
  'M74 170 C96 108, 118 76, 142 62 C202 44, 268 44, 328 58 C360 88, 378 124, 386 168';
const STAGE_ZIGZAG_PATH = 'M74 170 L328 58 L142 62 L386 168';

function RouteComparisonVisual() {
  const [frame, setFrame] = useState(1); // 0: Discover, 1: Optimize, 2: Schedule
  const [mode, setMode] = useState('roundtrip'); // 'roundtrip' | 'oneway'
  const [paused, setPaused] = useState(false);
  const [hoveredIdx, setHoveredIdx] = useState(null);

  useEffect(() => {
    if (paused) return undefined;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return undefined;
    }
    const id = window.setInterval(() => {
      setFrame((f) => (f + 1) % 3);
    }, 4200);
    return () => window.clearInterval(id);
  }, [paused]);

  const selectFrame = (idx) => {
    setPaused(true);
    setFrame(idx);
  };

  const isOneway = mode === 'oneway';
  const activePath = isOneway ? STAGE_ONEWAY_PATH : STAGE_LOOP_PATH;
  const routeStroke = isOneway ? '#00FF85' : '#1E90FF';

  return (
    <div
      className="stage-frame hero-stagger hero-stagger-5"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => {
        setPaused(false);
        setHoveredIdx(null);
      }}
    >
      <div className="stage-topbar">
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

        <div className="stage-mode-group">
          <span className="stage-coords hide-mobile">9.9658° N · 76.2421° E</span>
          <div className="segmented" role="group" aria-label="Preview route mode">
            <span
              className="segmented-thumb"
              aria-hidden="true"
              style={{ transform: isOneway ? 'translateX(100%)' : 'translateX(0)' }}
            />
            <button
              type="button"
              className={`segmented-btn${!isOneway ? ' is-active' : ''}`}
              onClick={() => setMode('roundtrip')}
              aria-pressed={!isOneway}
            >
              Round trip
            </button>
            <button
              type="button"
              className={`segmented-btn${isOneway ? ' is-active' : ''}`}
              onClick={() => setMode('oneway')}
              aria-pressed={isOneway}
            >
              One-way
            </button>
          </div>
        </div>
      </div>

      <div className="stage-grid">
        <div className="stage-rail">
          {frame === 0 && (
            <div key="f0" className="frame-pane">
              <div className="stage-pane-head">
                <strong>Verified places</strong>
                <span className="num">4 stops</span>
              </div>
              <div className="f1-prompt-box">
                <MapPin size={14} strokeWidth={1.75} style={{ color: 'var(--neon)', flexShrink: 0 }} />
                <span>“1-day heritage forts &amp; cafes in Kochi”</span>
              </div>
              <div className="f1-stops">
                {HERO_STOPS.map((st, i) => (
                  <div
                    key={st.name}
                    className={`f1-stop-row${hoveredIdx === i ? ' is-hovered' : ''}`}
                    style={{ animationDelay: `${i * 55}ms` }}
                    onMouseEnter={() => setHoveredIdx(i)}
                    onMouseLeave={() => setHoveredIdx(null)}
                  >
                    <div className="f1-stop-left">
                      <span className="f1-pin" style={{ background: st.c, color: st.fg }}>{i + 1}</span>
                      <span className="truncate">{st.name}</span>
                    </div>
                    <span className="f1-gps">{st.coords}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {frame === 1 && (
            <div key="f1" className="frame-pane">
              <div className="stage-pane-head">
                <strong>{isOneway ? 'Shortest one-way path' : 'Shortest road loop'}</strong>
                <span className="num">{isOneway ? '8.7 km' : '11.2 km'}</span>
              </div>
              <div className="f1-stops">
                {HERO_STOPS.map((st, i) => (
                  <div
                    key={st.name}
                    className={`f1-stop-row${hoveredIdx === i ? ' is-hovered' : ''}`}
                    style={{ animationDelay: `${i * 55}ms` }}
                    onMouseEnter={() => setHoveredIdx(i)}
                    onMouseLeave={() => setHoveredIdx(null)}
                  >
                    <div className="f1-stop-left">
                      <span className="f1-pin" style={{ background: st.c, color: st.fg }}>{i + 1}</span>
                      <span className="truncate">{st.name}</span>
                    </div>
                    <span className="f1-gps">{st.leg}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {frame === 2 && (
            <div key="f2" className="frame-pane">
              <div className="stage-pane-head">
                <strong>Day 1 schedule</strong>
                <span className="num">09:00 – 13:08</span>
              </div>
              <div className="f3-timeline">
                {HERO_STOPS.map((st, i) => (
                  <div
                    key={st.name}
                    className={`f3-row${hoveredIdx === i ? ' is-hovered' : ''}`}
                    style={{ animationDelay: `${i * 55}ms` }}
                    onMouseEnter={() => setHoveredIdx(i)}
                    onMouseLeave={() => setHoveredIdx(null)}
                  >
                    <span className="f3-time">{st.time}</span>
                    <span className="f1-pin" style={{ background: st.c, color: st.fg }}>{i + 1}</span>
                    <span className="f3-place truncate">{st.name}</span>
                    <span className="f3-stay">{st.stay}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="stage-rail-foot">
            <span>Hover any stop to inspect on map</span>
            <span className="num">ORS road matrix</span>
          </div>
        </div>

        <div className="stage-canvas">
          <svg
            className="showcase-svg"
            viewBox="0 0 460 236"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            role="img"
            aria-label={`Shortest ${isOneway ? 'one-way path' : 'driving loop'} connecting 4 stops`}
          >
            {/* Subtle cartographic street grid */}
            <path
              d="M28 74 H432 M28 148 H432 M136 18 V218 M256 18 V218 M366 18 V218"
              stroke="rgba(255, 255, 255, 0.045)"
              strokeWidth="1"
            />

            {/* Unplanned zig-zag comparison */}
            <path
              d={STAGE_ZIGZAG_PATH}
              stroke="rgba(255, 0, 153, 0.36)"
              strokeWidth="1.6"
              strokeDasharray="4 4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Optimized road path */}
            <path
              id="hero-shortest-loop"
              key={`${frame}-${mode}`}
              className="showcase-path is-drawing"
              d={activePath}
              stroke={routeStroke}
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            <circle r="4.5" fill="#00FF85" stroke="#08080A" strokeWidth="1.5">
              <animateMotion key={mode} dur="4.8s" repeatCount="indefinite" rotate="auto">
                <mpath href="#hero-shortest-loop" />
              </animateMotion>
            </circle>

            {HERO_STOPS.map((st, idx) => {
              const isHov = hoveredIdx === idx;
              return (
                <g
                  key={st.name}
                  className={`stage-pin-group${isHov ? ' is-hovered' : ''}`}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                >
                  <text
                    x={st.x}
                    y={st.y < 100 ? st.y - 20 : st.y + 28}
                    textAnchor="middle"
                    fontSize="10.5"
                    fill={isHov ? '#FAFAFA' : '#84848E'}
                    fontFamily="var(--font-mono)"
                  >
                    {st.label}
                  </text>
                  <g className="stage-pin-ring">
                    <circle
                      cx={st.x}
                      cy={st.y}
                      r={isHov ? 15 : 13}
                      fill={st.c}
                      stroke="#060608"
                      strokeWidth="3"
                    />
                    <text
                      x={st.x}
                      y={st.y + 4}
                      textAnchor="middle"
                      fontSize="11.5"
                      fontWeight="600"
                      fill={st.fg}
                      fontFamily="var(--font-mono)"
                    >
                      {idx + 1}
                    </text>
                  </g>
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      <div className="showcase-metrics">
        <div className="showcase-metric">
          <span className="showcase-metric-label">Stage</span>
          <span className="showcase-metric-val">
            {frame === 0 ? '4 stops verified' : frame === 1 ? 'Order solved' : 'Day 1 timed'}
          </span>
        </div>
        <div className="showcase-metric">
          <span className="showcase-metric-label">Route mode</span>
          <span className="showcase-metric-val">{isOneway ? 'One-way path' : 'Round-trip loop'}</span>
        </div>
        <div className="showcase-metric">
          <span className="showcase-metric-label">Distance</span>
          <span className="showcase-metric-val">{isOneway ? '8.7 km' : '11.2 km'}</span>
        </div>
        <div className="showcase-metric">
          <span className="showcase-metric-label">Drive time</span>
          <span className="showcase-metric-val">{isOneway ? '18 min' : '23 min'}</span>
        </div>
      </div>
    </div>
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
      { x: 62, y: 124, c: '#00FF85', fg: '#0D0D0D' },
      { x: 120, y: 46, c: '#1E90FF', fg: '#0D0D0D' },
      { x: 318, y: 48, c: '#FF0099', fg: '#FFFFFF' },
      { x: 278, y: 134, c: '#FFFFFF', fg: '#0D0D0D' },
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
      { x: 52, y: 124, c: '#00FF85', fg: '#0D0D0D' },
      { x: 110, y: 42, c: '#1E90FF', fg: '#0D0D0D' },
      { x: 192, y: 34, c: '#FF0099', fg: '#FFFFFF' },
      { x: 328, y: 48, c: '#FBBF24', fg: '#0D0D0D' },
      { x: 344, y: 102, c: '#FFFFFF', fg: '#0D0D0D' },
      { x: 292, y: 142, c: '#00FF85', fg: '#0D0D0D' },
      { x: 144, y: 136, c: '#1E90FF', fg: '#0D0D0D' },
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
      { x: 46, y: 120, c: '#00FF85', fg: '#0D0D0D' },
      { x: 76, y: 82, c: '#1E90FF', fg: '#0D0D0D' },
      { x: 94, y: 40, c: '#FF0099', fg: '#FFFFFF' },
      { x: 170, y: 28, c: '#FBBF24', fg: '#0D0D0D' },
      { x: 254, y: 32, c: '#FFFFFF', fg: '#0D0D0D' },
      { x: 338, y: 46, c: '#00FF85', fg: '#0D0D0D' },
      { x: 352, y: 94, c: '#1E90FF', fg: '#0D0D0D' },
      { x: 310, y: 144, c: '#FF0099', fg: '#FFFFFF' },
      { x: 212, y: 144, c: '#FBBF24', fg: '#0D0D0D' },
      { x: 126, y: 138, c: '#FFFFFF', fg: '#0D0D0D' },
    ],
  },
};

function RouteWasteSimulator() {
  const [stopCount, setStopCount] = useState(7);
  const s = SIM_SCENARIOS[stopCount];

  return (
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
          <path d="M24 58 H376 M24 114 H376 M114 14 V158 M218 14 V158 M318 14 V158" stroke="rgba(255,255,255,0.05)" strokeWidth="1" />

          <path
            d={s.zigzagPath}
            stroke="rgba(255, 0, 153, 0.36)"
            strokeWidth="1.8"
            strokeDasharray="4 4"
            strokeLinejoin="round"
          />

          <path
            id={`sim-loop-${stopCount}`}
            key={stopCount}
            className="showcase-path is-drawing"
            d={s.loopPath}
            stroke="#1E90FF"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          <circle r="4.5" fill="#00FF85" stroke="#08080A" strokeWidth="1.5">
            <animateMotion dur="4.6s" repeatCount="indefinite" rotate="auto">
              <mpath href={`#sim-loop-${stopCount}`} />
            </animateMotion>
          </circle>

          {s.pins.map((p, idx) => (
            <g key={`${stopCount}-${idx}`} className="sim-pin" style={{ animationDelay: `${idx * 30}ms` }}>
              <circle cx={p.x} cy={p.y} r="9.5" fill={p.c} stroke="#060608" strokeWidth="2.2" />
              <text
                x={p.x}
                y={p.y + 3.5}
                textAnchor="middle"
                fontSize="9.5"
                fontWeight="600"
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
            <strong>{s.manualDrive}</strong>
          </div>
          <div className="sim-track">
            <div className="sim-fill-drive" style={{ width: `${s.manualPct}%`, background: 'var(--origin)' }} />
          </div>
        </div>

        <div className="sim-bar-row">
          <div className="sim-bar-label">
            <span>Loopless order (drive vs. time at stops)</span>
            <strong>{s.smartDrive}</strong>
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
        Illustrative city-trip scenario. Actual time saved depends on stop spacing and road layout.
      </div>
    </div>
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
      { threshold: 0.1 }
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
            <Compass size={14} strokeWidth={1.5} />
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
                <span className="landing-eyebrow hero-stagger hero-stagger-1">
                  Road-matrix route optimizer · Up to 15 stops
                </span>

                <h1 className="landing-title hero-stagger hero-stagger-2">
                  Plot every stop.<br />Drive the shortest loop.
                </h1>

                <p className="landing-lead hero-stagger hero-stagger-3">
                  Add places yourself or describe your trip in plain words. Loopless checks real
                  road distances and puts every stop in the shortest driving order.
                </p>

                <form className="landing-launcher hero-stagger hero-stagger-4" onSubmit={handleSubmit}>
                  <MapPin size={16} strokeWidth={1.5} className="landing-launcher-icon" aria-hidden="true" />
                  <input
                    type="text"
                    value={tripNote}
                    onChange={(e) => setTripNote(e.target.value)}
                    placeholder="Where to, e.g. 1-day cafes in Kochi"
                    aria-label="Describe a trip"
                  />
                  <button type="submit" className="btn btn-primary">
                    <span>Find shortest path</span>
                    <ArrowRight size={15} strokeWidth={1.5} />
                  </button>
                </form>

                <div className="landing-prompts hero-stagger hero-stagger-4">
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

            {/* Research & Detour Simulator in Hairline Architectural Frame */}
            <section className="landing-section reveal" aria-labelledby="research-heading">
              <div className="landing-section-head">
                <h2 id="research-heading">Why guessing stop order costs you hours</h2>
                <span>What transportation research and road geometry tell us</span>
              </div>

              <div className="research-grid">
                <div className="research-ledger">
                  <div className="research-row">
                    <span className="research-figure" style={{ color: 'var(--neon)' }}>1.3×–1.4×</span>
                    <div>
                      <strong>Roads are 30–40% longer than map lines</strong>
                      <p>
                        Urban transport studies measure the average driving path at 1.3× to 1.4×
                        the straight-line distance between two points, even before traffic.
                      </p>
                      <cite>Transportation geography circuity studies</cite>
                    </div>
                  </div>

                  <div className="research-row">
                    <span className="research-figure" style={{ color: 'var(--accent)' }}>303 min</span>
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
                    <span className="research-figure">3.6M+</span>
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

            {/* Hairline 3-Column Bento Pipeline */}
            <section className="landing-section reveal" aria-labelledby="pipeline-heading">
              <div className="landing-section-head">
                <h2 id="pipeline-heading">How Loopless plans a route</h2>
                <span>Real driving times and distances between every stop</span>
              </div>

              <div className="pipeline-rail">
                <div className="pipeline-node">
                  <div className="pipeline-step-head">
                    <span className="pipeline-num">01 · Pick stops</span>
                    <MapPin size={16} strokeWidth={1.5} aria-hidden="true" />
                  </div>
                  <h3>Real places on the map</h3>
                  <p>
                    Search landmarks yourself or write a quick trip note. Every suggested place is
                    verified on the map so nothing is made up.
                  </p>
                </div>

                <div className="pipeline-node">
                  <div className="pipeline-step-head">
                    <span className="pipeline-num">02 · Order by road</span>
                    <Route size={16} strokeWidth={1.5} aria-hidden="true" />
                  </div>
                  <h3>No more zig-zagging</h3>
                  <p>
                    Loopless checks actual driving distances between all your stops and orders them
                    into the fastest loop or one-way path.
                  </p>
                </div>

                <div className="pipeline-node">
                  <div className="pipeline-step-head">
                    <span className="pipeline-num">03 · Schedule and share</span>
                    <CalendarClock size={16} strokeWidth={1.5} aria-hidden="true" />
                  </div>
                  <h3>Timed day-by-day plan</h3>
                  <p>
                    Set your daily start and end times, choose how long to spend at each stop, and
                    share a clean route link with friends.
                  </p>
                </div>
              </div>
            </section>

            {/* Hairline 2-Column Architectural Trip Modes + Unboxed Pull-Quote */}
            <section className="landing-section reveal" aria-labelledby="scenarios-heading">
              <div className="landing-section-head">
                <h2 id="scenarios-heading">Built for how people actually travel</h2>
                <span>Round-trip loops and fixed-endpoint drives</span>
              </div>

              <div className="modes-split">
                <article className="mode-col">
                  <svg className="mode-schematic" viewBox="0 0 260 54" fill="none" aria-hidden="true">
                    <path
                      className="mode-schematic-path"
                      d="M22 36 C48 8, 112 8, 146 24 C180 40, 224 14, 236 30 C246 44, 174 48, 120 44 C68 40, 38 46, 22 36 Z"
                      stroke="#1E90FF"
                      strokeWidth="2.2"
                    />
                    <circle cx="22" cy="36" r="6" fill="#00FF85" stroke="#141416" strokeWidth="2" />
                    <circle cx="92" cy="14" r="5" fill="#1E90FF" stroke="#141416" strokeWidth="2" />
                    <circle cx="176" cy="24" r="5" fill="#FF0099" stroke="#141416" strokeWidth="2" />
                    <circle cx="236" cy="30" r="5" fill="#FFFFFF" stroke="#141416" strokeWidth="2" />
                  </svg>
                  <span className="scene-tag">Round-trip loop</span>
                  <h3>Start and finish at your hotel or home</h3>
                  <p>
                    Drop in cafes, museums, and viewpoints around town. Loopless orders them into
                    one continuous loop so your last stop brings you right back where you started.
                  </p>
                </article>

                <article className="mode-col">
                  <svg className="mode-schematic" viewBox="0 0 260 54" fill="none" aria-hidden="true">
                    <path
                      className="mode-schematic-path"
                      d="M22 38 C72 10, 114 42, 164 20 C200 6, 222 24, 238 14"
                      stroke="#00FF85"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                    />
                    <circle cx="22" cy="38" r="6" fill="#00FF85" stroke="#141416" strokeWidth="2" />
                    <circle cx="92" cy="24" r="5" fill="#1E90FF" stroke="#141416" strokeWidth="2" />
                    <circle cx="164" cy="20" r="5" fill="#FF0099" stroke="#141416" strokeWidth="2" />
                    <circle cx="238" cy="14" r="6" fill="#FFFFFF" stroke="#141416" strokeWidth="2" />
                  </svg>
                  <span className="scene-tag">One-way path</span>
                  <h3>Lock your pickup and final drop-off</h3>
                  <p>
                    Driving from the airport to your resort or between cities? Fix Stop 1 as your
                    start and the last stop as your destination so we optimize everything in between.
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
                <p>Open the map workbench and plan up to 15 stops in seconds</p>
              </div>
              <button type="button" className="btn btn-primary btn-lg" onClick={() => launchStudio()}>
                <span>Find shortest path</span>
                <ArrowRight size={16} strokeWidth={1.5} />
              </button>
            </section>

            <footer className="landing-footer">
              <Logo to="/" />
              <nav className="landing-footer-links" aria-label="Footer">
                <Link to="/plan">Studio</Link>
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
