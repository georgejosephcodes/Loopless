<div align="center">

<h1>Loopless</h1>

<p><strong>Agentic trip planning × exact real-road route optimization.</strong></p>

<p>
  <img alt="React 19 · Vite 7" src="https://img.shields.io/badge/frontend-React_19_·_Vite_7-0D0D0D?style=flat-square&labelColor=141416&color=007A3D">
  <img alt="Express 5 · LangGraph" src="https://img.shields.io/badge/backend-Express_5_·_LangGraph-0D0D0D?style=flat-square&labelColor=141416&color=0D66CC">
  <img alt="C++ Held-Karp TSP" src="https://img.shields.io/badge/solver-C++_Held--Karp_(n≤16)-0D0D0D?style=flat-square&labelColor=141416&color=007A3D">
  <img alt="Tests 81/81 passing" src="https://img.shields.io/badge/tests-81%2F81_passing-0D0D0D?style=flat-square&labelColor=141416&color=007A3D">
</p>

<p>
  <a href="#system-architecture">Architecture</a> ·
  <a href="#agentic-planning-pipeline">Agent Pipeline</a> ·
  <a href="#real-time-sync--auth">Real-Time Sync</a> ·
  <a href="#core-engineering">Core Engineering</a> ·
  <a href="#quick-start">Quick Start</a> ·
  <a href="#reference">Reference</a> ·
  <a href="#testing--benchmarks">Benchmarks</a>
</p>

</div>

---

Loopless turns a plain-language trip idea into a verified, shortest-distance road itinerary with live collaborative planning. It pairs a 6-node **LangGraph** planning agent with deterministic **Photon** GPS validation, **OpenRouteService** road matrices, a compiled **C++ Held-Karp TSP solver**, timed multi-day scheduling, and **Clerk-authenticated Socket.io** trip rooms.

| Pillar | What It Does |
| :--- | :--- |
| **Agentic Discovery** | Interactive `/plan` workspace, `"near me"` GPS autofill (`POST /api/ai-autofill`), and streaming natural-language planning (`POST /api/ai-plan`) with live SSE step events. |
| **Exact Optimization** | Real OpenRouteService driving matrices fed to a native `g++ -O3` Held-Karp solver (`n ≤ 16`) supporting round-trip cycles and fixed-endpoint one-way paths, plus code-computed day-by-day timetables (`POST /api/itinerary`). |
| **Live Collaboration** | MongoDB trip snapshots, public read-only `/shared/:token` links, Svix-synced Clerk auth, and Redis-backed Socket.io rooms with moderation and instant `trip:updated` / `share:revoked` sync. |

---

## System Architecture

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/diagrams/architecture-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/diagrams/architecture-light.svg">
    <img alt="Loopless System Architecture" src="docs/diagrams/architecture-dark.svg" width="900">
  </picture>
</p>

<sub>Sources: <a href="docs/diagrams/architecture-dark.html">dark HTML</a> · <a href="docs/diagrams/architecture-light.html">light HTML</a> — stamped at commit <code>b1d5ec9</code>. External services (Clerk, Gemini, Photon, OpenRouteService) and the Svix webhook (mounted inside Express 5 <code>/api/*</code>) are grouped for readability.</sub>

---

## Agentic Planning Pipeline

When a user enters a prompt such as *"1-day heritage temples and cafes in Kochi within 15 km"* or *"Best cafes near me"*, `runPlanGraph` in `backend/src/agent/graph.js` streams progress over Server-Sent Events (`step: 1..6`, finishing at `step: 99` or exiting at `step: 0`):

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/diagrams/agent-pipeline-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/diagrams/agent-pipeline-light.svg">
    <img alt="6-Node Agentic Planning Pipeline" src="docs/diagrams/agent-pipeline-dark.svg" width="900">
  </picture>
</p>

<sub>Sources: <a href="docs/diagrams/agent-pipeline-dark.html">dark HTML</a> · <a href="docs/diagrams/agent-pipeline-light.html">light HTML</a>. Built on <code>@langchain/langgraph</code> <code>StateGraph</code> with <code>Annotation.Root</code> and conditional retry edges.</sub>

### Pipeline Safeguards

- **Input & injection bounds**: Prompts are capped at `500` chars (`NaturalPlanModal` and `ai.controller.js`); `intentParser` clamps `maxStops` (`2..10`) and `radiusKm` (`1..250`), requires GPS for `"near me"` requests, and treats user/map text strictly as quoted data (no tool access).
- **Zero hallucinated coordinates**: Every suggested place is geocoded via Photon and checked within `radiusKm` using Haversine distance (`R = 6371 km`); retries cap at `MAX_RETRIES = 3`, and duplicates are filtered by rounded coordinates (`toFixed(4)`) and normalized primary name.
- **Timeouts & cancellation**: `invokeLlm` enforces a `20s` `AbortSignal` + race timeout on Gemini calls; Photon (`8s`) and ORS (`12s`) use bounded Axios timeouts; the C++ solver runs asynchronously with a `10s` cap and max 4 concurrent processes (`n ≤ 16`). Closing the modal aborts the SSE stream immediately.
- **Graceful fallback & zero duplicate requests**: If ORS is unavailable, `roadMatrixBuilder` and `POST /api/optimize` fall back to a Haversine estimate (`1.3×` road factor, `50 km/h` assumed speed) flagged via `estimatedMatrix`. Final `step: 99` payloads include `distance`, `originalIdx`, matrices, and full `routeGeometry` (`geometry_simplify: false`), so `/result` opens without re-calling `/api/optimize`.

---

## Real-Time Sync & Auth

Every WebSocket connection is Clerk-authenticated (no guest chat access), and room broadcasts travel through `@socket.io/redis-adapter` so live route updates and share revocations apply across server instances:

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/diagrams/realtime-sync-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/diagrams/realtime-sync-light.svg">
    <img alt="Real-Time Auth, Live Sync & Share Revocation" src="docs/diagrams/realtime-sync-dark.svg" width="900">
  </picture>
</p>

<sub>Sources: <a href="docs/diagrams/realtime-sync-dark.html">dark HTML</a> · <a href="docs/diagrams/realtime-sync-light.html">light HTML</a>. Derived from <code>wsAuth.js</code>, <code>chatHandler.js</code>, and <code>trips.controller.js</code> at commit <code>b1d5ec9</code>.</sub>

### Key Design Decisions

- **Read-only access decoupled from chat**: Signed-out users can still view `/shared/:token` via `GET /api/shared/:token` (`bannedUsers` excluded), while `wsAuth.js` rejects unauthenticated Socket.io handshakes (`AUTH_REQUIRED` / `AUTH_INVALID`).
- **Defense in depth on bans & revocation**: `Trip.bannedUsers` is checked both on `join-room` and on every `send-message`; revoking sharing calls `local.socketsLeave` and `socketsLeave` across nodes so evicted sockets lose access immediately.
- **Keep-or-delete chat lifecycle**: `DELETE /api/trips/:id/share?deleteChat=true|false` lets owners choose whether message history survives revocation while emitting `share:revoked` to every non-owner socket.

---

## Core Engineering

### 1. Exact C++ Held-Karp TSP Solver (`backend/src/solver/tsp.cpp`)

Compiled automatically with `g++ -O3` on `prestart` / `predev` / `pretest` via `backend/scripts/build-solver.js`, reading an `N × N` integer metre matrix over `stdin`:

- **Round-trip (`mode = 0`)**: Exact Held-Karp bitmask DP cycle returning to `startNode`.
- **One-way (`mode = 1`)**: Exact shortest Hamiltonian path from `startNode` to `endNode` (base case returns `INF` if the final node ≠ `endNode`).
- **Complexity**: $O(n^2 \cdot 2^n)$ time and $O(n \cdot 2^n)$ memory, capped at `16` stops (`dist[16][16]`, `memo[1<<16][16]`).

### 2. Collaborative Rooms & Live Sync

- **Clerk-only sockets**: `wsAuth.js` verifies the Clerk session token on every Socket.io handshake. Signed-out viewers can still browse `/shared/:token` read-only and see a sign-in prompt in the chat drawer.
- **Moderation & lifecycle**: Owners join via `{ tripId }` as `'admin'`; signed-in viewers join via `{ shareToken }` as `'member'`. Text-only messages (`1..1000` chars) persist in MongoDB (`ChatMessage`) with per-socket rate limits. Admins can `kick-user`, `ban-user` (persisted on `Trip.bannedUsers`, stripped from `GET /api/shared/:token`), `unban-user`, `clear-chat`, and keep or delete history on share revocation (`DELETE /api/trips/:id/share?deleteChat=true|false`).
- **Cross-node broadcast**: `PUT /api/trips/:id` emits `trip:updated` to room `trip:${id}`; revocation or deletion emits `share:revoked` and evicts non-owner sockets across instances via `@socket.io/redis-adapter`.

### 3. Vector Maps & Google Maps Export

- **OpenFreeMap + MapLibre GL (`Map.jsx`)**: Dark/light vector map toggle using OpenStreetMap data — no client-side map API key required.
- **Google Maps export (`mapsExport.js`)**: Builds `https://www.google.com/maps/dir/?api=1` URLs from exact ordered `lat,lng` coordinates in round-trip or one-way mode (plain external navigation link — no Google Maps API key or SDK; subject to Google Maps's 9-waypoint URL limit).

### Key Engineering Decisions

- **Async bounded C++ solver (`MAX_ACTIVE = 4`) over `spawnSync`** — avoids blocking the Node event loop during solves (`27.95 ms` mean at `n = 16`, `10s` timeout, stops on client abort).
- **Deterministic code scheduler over Gemini** — Gemini miscalculated multi-day durations (e.g., 3 days for a 2-day trip), so `POST /api/itinerary` computes exact timetables in code from solved road durations.
- **Photon + Haversine grounding over LLM coordinates** — prevents hallucinated places and lat/lngs from reaching routing (`MAX_RETRIES = 3`, rounded `toFixed(4)` deduplication).
- **Fail-closed `503` on paid AI routes vs. fail-open on free routes** — if Redis goes down, caching skips and free endpoints stay up, while `/api/ai-plan` and `/api/ai-autofill` return `503` so spending limits can never vanish.
- **`lean()` + compound index `{ owner: 1, updatedAt: -1 }`** — cut `GET /api/trips` (200 trips) median latency from **663 ms → 141 ms** (**76 → 346 req/s**) in local benchmarks.
- **Single-attempt ORS polyline fallback** — avoids cascading `17` sequential leg timeouts during an ORS outage, degrading to straight segments with an explicit flag.

---

## Quick Start

### Prerequisites

- **Node.js 20+** and **g++** (compiles `backend/src/solver/tsp.cpp`)
- **Docker + Docker Compose** (optional — bundles MongoDB 7 and Redis 7)
- Accounts / keys: **Clerk** (`CLERK_SECRET_KEY`, `CLERK_WEBHOOK_SECRET`, `VITE_CLERK_PUBLISHABLE_KEY`), **Google Gemini** (`GEMINI_API_KEY`), **OpenRouteService** (`ORS_API_KEY`)

### 1. Configure Environment

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

- **`backend/.env`**: `GEMINI_API_KEY`, `ORS_API_KEY`, `REDIS_URL`, `PORT` (`5000`), `MONGODB_URI`, `CLIENT_ORIGIN` (`http://localhost:5173`), `CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `CLERK_WEBHOOK_SECRET`, plus optional `GEMINI_MODEL` (defaults to `gemini-3.5-flash-lite`) and `TRUST_PROXY_HOPS` (`1` by default in production).
- **`frontend/.env`**: `VITE_API_URL` (`http://localhost:5000`), `VITE_CLERK_PUBLISHABLE_KEY`.

### 2. Run

<table>
<tr>
<th width="50%">Option A — Docker Compose</th>
<th width="50%">Option B — Local Dev</th>
</tr>
<tr>
<td valign="top">

```bash
docker compose up --build -d
```

- Frontend: `http://localhost:5174`
- Backend & Socket.io: `http://localhost:5000`
- MongoDB (`27018:27017`) & Redis (`6381:6379`)

<sub>Ensure <code>CLIENT_ORIGIN</code> includes <code>http://localhost:5174</code> (all <code>localhost</code> ports are allowed outside production).</sub>

</td>
<td valign="top">

```bash
# Terminal 1 — Backend (builds C++ solver)
cd backend && npm install && npm run dev

# Terminal 2 — Frontend
cd frontend && npm install && npm run dev
```

- Frontend: `http://localhost:5173`
- Backend: `http://localhost:5000`

</td>
</tr>
</table>

---

## Reference

<details>
<summary><b>Redis Caching & Rate Limiting</b></summary>

<br>

| Prefix / Limiter | Purpose | TTL / Window |
| :--- | :--- | :--- |
| `dist:<lat1>,<lng1>:<lat2>,<lng2>` / `dur:...` | Real ORS pair distance (m) & duration (s) | 30 days (`2592000s`) |
| `distEst:...` / `durEst:...` | Haversine fallback pair estimate | 1 hour (`3600s`) |
| `ai:<start>:<lat>,<lng>:<r>:<max>:<cat>` | `POST /api/ai-autofill` verified places | 7 days (`604800s`) |
| `ac:in:<sha1>` | `GET /api/geocode/autocomplete` results | 24 hours (`86400s`) |
| `rl:opt:` (`optimizeLimiter`) | `POST /api/optimize` | 10 req / 15 min |
| `rl:ai:` (`aiLimiter`) | `/api/ai-plan`, `/api/ai-autofill` | 15 req / 15 min |
| `rl:sched:` (`scheduleLimiter`) | `POST /api/itinerary` | 60 req / 60 sec |
| `rl:shared:` | `GET /api/shared/:token` | 60 req / 60 sec |
| `rl:geo:` (`geocodeLimiter`) | `GET /api/geocode/autocomplete` | 60 req / 60 sec |
| `rl:user:` (`userLimiter`) | `/api/trips`, `/api/chat` (per signed-in user) | 300 req / 60 sec |

Without Redis, caching is skipped and free endpoints continue working; AI endpoints return `503` so an outage never disables rate limits.

</details>

<details>
<summary><b>REST API & Socket.io Events</b></summary>

<br>

### REST Endpoints

| Method | Path | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Liveness check (`{ status: "ok" }`) |
| `GET` | `/api/ready` | Public | `200` when MongoDB and Redis answer, `503` otherwise |
| `GET` | `/api/geocode/autocomplete` | Public (RL) | Proxies Photon place search (no API key) |
| `POST` | `/api/webhooks/clerk` | Svix sig | Upserts/deletes MongoDB `User` (`user.created/updated/deleted`) |
| `POST` | `/api/optimize` | Public (RL) | ORS matrix + C++ Held-Karp TSP + ORS GeoJSON polyline |
| `POST` | `/api/ai-autofill` | Public (RL) | Single-call nearby POI suggestions + Photon/Haversine filter |
| `POST` | `/api/ai-plan` | Public (RL) | 6-node LangGraph `StateGraph` planner over SSE (`≤ 500` chars) |
| `POST` | `/api/itinerary` | Public (RL) | Day-by-day schedule from solved order and road times |
| `GET/POST` | `/api/trips` | Clerk JWT | List caller's trips / create trip snapshot |
| `GET/PUT/DELETE` | `/api/trips/:id` | Clerk JWT (owner) | Read, update (emits `trip:updated`), or delete trip + chat |
| `POST/DELETE` | `/api/trips/:id/share` | Clerk JWT (owner) | Enable or revoke sharing (`?deleteChat=true\|false`) |
| `GET` | `/api/shared/:token` | Public (RL) | Read-only shared trip (`bannedUsers` excluded) |
| `GET/DELETE` | `/api/chat/:tripId/history` | Clerk JWT | Paginated room messages / admin clear history |

### Socket.io Events

- **Client → Server**: `join-room`, `send-message`, `kick-user`, `ban-user`, `unban-user`, `clear-chat`
- **Server → Client**: `room-joined`, `participants-updated`, `new-message`, `room-kicked`, `room-banned`, `banned-users-updated`, `chat-cleared`, `trip:updated`, `share:revoked`, `room-error`

</details>

<details>
<summary><b>Project Structure</b></summary>

<br>

```text
Loopless/
├── docker-compose.yml              # mongo:7, redis:7-alpine, backend (5000), frontend (5174)
├── docs/diagrams/                  # Exported light/dark SVGs + editable HTML sources
├── backend/
│   ├── scripts/build-solver.js     # Compiles src/solver/tsp.cpp -> src/solver/tsp
│   ├── loadtest/                   # solver-bench.js and http-bench.js (autocannon)
│   ├── test/                       # node --test integration suite (81 tests)
│   └── src/
│       ├── app.js                  # Express 5 app, CORS, webhooks, REST routes
│       ├── server.js               # HTTP server + Socket.io initialization
│       ├── agent/                  # graph.js, state.js, stream.js, nodes/*
│       ├── config/                 # db.js, env.js, llm.js, redis.js
│       ├── constants/              # categories.js
│       ├── controllers/            # ai, chat, itinerary, optimize, trips, webhook
│       ├── middleware/             # auth.js (Clerk + auto-sync), rate limiters, request log
│       ├── models/                 # User.js, Trip.js, ChatMessage.js
│       ├── routes/                 # Express routers
│       ├── services/               # ai, cache, geocode, ors, schedule, solver
│       ├── socket/                 # index.js (Redis adapter), wsAuth.js, chatHandler.js
│       ├── solver/                 # tsp.cpp
│       └── utils/                  # geo, hashing, llm, promptData, retry, time, tripSnapshot
└── frontend/
    └── src/
        ├── App.jsx                 # ClerkProvider, routes, SSO callback
        ├── constants/              # pins.js
        ├── hooks/useTripChat.js    # Socket.io chat + live route sync hook
        ├── lib/                    # api.js, aiPlanStream.js, authRedirect.js
        ├── pages/                  # Landing, Planner, Result, SmartItinerary, MyTrips, SharedTrip,
        │                           # System, Engineering
        ├── components/             # AppBar, Map, BucketList, RouteStops, ItineraryView,
        │                           # SearchBar, TripChat, SaveShareButtons, WorkspaceDock, SiteNav,
        │                           # SiteFooter, DocsPage, modals/*
        ├── styles/                 # tokens.css, base.css, layout.css, components.css
        └── utils/                  # mapsExport.js, route.js, timeOptions.js
```

</details>

---

## Testing & Benchmarks

```bash
cd backend && npm test
cd frontend && npm run lint && npm run build
cd backend && npm run bench
```

Backend integration tests run with Node's built-in test runner against `mongodb-memory-server` and `redis-memory-server`, mocking Clerk, Photon, ORS, and Gemini while running the real compiled C++ TSP binary and Socket.io Redis adapter.

- **Backend (`npm test`)**: `81/81` passing across `auth`, `chat`, `ai-plan`, `geocode`, `hardening`, `itinerary`, `optimize`, `ors`, `share`, and `trips`.
- **Frontend (`npm run lint && npm run build`)**: `0` ESLint errors and clean Vite production bundle.
- **Audits**: [`frontend/FRONTEND_AUDIT.md`](frontend/FRONTEND_AUDIT.md) · [`backend/BACKEND_AUDIT.md`](backend/BACKEND_AUDIT.md)

| Benchmark | Target | Throughput / Latency |
| :--- | :--- | :--- |
| C++ Held-Karp Solver (`n = 4`) | 500 iterations | `147.7` solves/sec · `6.77 ms` mean |
| C++ Held-Karp Solver (`n = 12`) | 100 iterations | `125.6` solves/sec · `7.96 ms` mean |
| C++ Held-Karp Solver (`n = 16`) | 20 iterations | `35.8` solves/sec · `27.95 ms` mean |
| `GET /api/health` | 50 conns, 10s | `9,426` req/sec |
| `POST /api/trips` | 50 conns, 10s | `1,021` req/sec · `46 ms` p50 |
| `GET /api/trips` (200 trips) | 50 conns, 10s | `346` req/sec · `141 ms` p50 |

<sub>HTTP figures reflect the post-audit run recorded in <a href="backend/BACKEND_AUDIT.md">backend/BACKEND_AUDIT.md</a> (50 concurrent connections, 10s per endpoint, in-memory Mongo/Redis, mocked ORS).</sub>

---

<p align="center">
  <sub>© George Joseph. All rights reserved.</sub>
</p>
