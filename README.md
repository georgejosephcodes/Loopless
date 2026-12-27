# Loopless

**Agentic Trip Planning × Real-World Road-Network Optimization**

Loopless combines natural-language destination discovery, deterministic GPS validation, real road-network routing, exact combinatorial TSP optimization, day-by-day itinerary scheduling, and real-time collaborative trip rooms into one end-to-end web application.

---

## Key Capabilities

- **Trip Planner (`/plan`)**: Interactive map workspace with Photon place search, browser GPS + radius HUD, drag-and-drop and button stop reordering, round-trip or fixed-endpoint one-way modes, and live draft syncing for saved trips.
- **6-Node Agentic Planner (`POST /api/ai-plan`)**: Real `@langchain/langgraph` `StateGraph` (`Annotation.Root` + conditional retry edges) backed by `@langchain/google-genai` with live Server-Sent Events (SSE) streaming, `"near me"` GPS anchoring, C++ TSP optimization, and precomputed road polyline geometry.
- **AI Nearby Autofill (`POST /api/ai-autofill`)**: Single-call category discovery around an anchor stop with Photon validation and Haversine radius filtering.
- **Exact C++ Held-Karp TSP Solver (`backend/src/solver/tsp.cpp`)**: Compiled native binary (`g++ -O3`) solving exact shortest round-trip cycles and fixed-endpoint one-way paths over real OpenRouteService road distances ($n \le 16$).
- **Smart Day-by-Day Itinerary (`POST /api/itinerary`)**: Exact timetable, calculated in code, that respects daily active windows, per-stop visit durations, drive times, and multi-day rollovers.
- **Collaborative Trip Chat & Live Sync**: Clerk-authenticated Socket.io rooms backed by `@socket.io/redis-adapter` for cross-instance Pub/Sub, admin moderation (`kick`, `ban`, `unban`, `clear`), and instant `trip:updated` / `share:revoked` updates on `/shared/:token`.
- **Clerk Authentication & Trip Persistence**: `@clerk/react` frontend + `@clerk/express` JWT verification, Svix-verified Clerk webhook user sync, MongoDB trip snapshots, and public read-only share links.

---

## System Architecture

```mermaid
flowchart TB
    User["User Browser (React 19 + Vite 7)"]

    subgraph FE["Frontend Pages"]
        Landing["Landing (/)"]
        Planner["Trip Planner (/plan)"]
        Result["Optimized Route (/result)"]
        Itinerary["Smart Itinerary (/itinerary)"]
        Trips["My Trips (/trips)"]
        Shared["Shared Trip (/shared/:token)"]
        Docs["System + Engineering (/system, /engineering)"]
        Chat["TripChat Drawer (Socket.io Client)"]
    end

    subgraph BE["Express 5 + Node.js Backend"]
        API["REST API (/api/*)"]
        Agent["Agent Graph (POST /api/ai-plan SSE)"]
        WS["Socket.io Server + Clerk WS Auth"]
        Webhook["Clerk Webhook (/api/webhooks/clerk, Svix)"]
        TSP["C++ Held-Karp Binary (src/solver/tsp)"]
    end

    subgraph Data["Data & Messaging"]
        Mongo[("MongoDB\nUsers · Trips · ChatMessages")]
        Redis[("Redis\nCache · Rate Limits · Pub/Sub Adapter")]
    end

    subgraph External["External APIs"]
        Clerk["Clerk Auth"]
        Gemini["Gemini (LangChain @langchain/google-genai)"]
        Geo["Photon Geocoding"]
        ORS["OpenRouteService\nMatrix + Directions GeoJSON"]
    end

    User --> FE
    FE <-->|"HTTPS / Bearer JWT"| Clerk
    Clerk -->|"Svix Signed Events"| Webhook
    Webhook --> Mongo

    Planner -->|"POST /api/ai-plan (SSE)"| Agent
    Planner -->|"POST /api/ai-autofill"| API
    Planner -->|"POST /api/optimize"| API
    Result -->|"POST /api/itinerary"| API
    Planner & Result & Itinerary & Trips -->|"CRUD + Share"| API
    Shared -->|"GET /api/shared/:token"| API
    Chat <-->|"WebSocket + JWT"| WS

    Agent --> Gemini
    Agent --> Geo
    Agent --> ORS
    Agent --> TSP

    API --> Gemini
    API --> Geo
    API --> ORS
    API --> TSP

    API <--> Mongo
    API <--> Redis
    WS <--> Mongo
    WS <-->|"Redis Pub/Sub"| Redis
```

---

## Agentic Planning Flow (`POST /api/ai-plan`)

When a user describes a trip in plain language (for example, `"1-day heritage temples and cafes in Kochi within 15 km"` or `"Best cafes near me"`), `runPlanGraph` in `backend/src/agent/graph.js` streams progress over SSE (`step: 1..6` and final `step: 99`):

```mermaid
flowchart TD
    Start(["User Prompt + Optional userLocation"]) --> N1["Node 1: intentParser\nExtract city, anchor, radiusKm (1-250), categories, maxStops (2-10), useUserLocation"]
    N1 -->|"Missing city or missing GPS for near-me"| Err1(["SSE step 0: error"])
    N1 -->|"Valid intent"| N2["Node 2: candidateDiscovery\nGemini suggests POIs, avoiding validStops and rejectedNames"]
    N2 --> N3["Node 3: geospatialValidator\nPhoton geocode + Haversine radius filter + coord/name dedup"]
    N3 -->|"validStops < maxStops and retryCount <= 3\n(accumulate rejectedNames)"| N2
    N3 -->|"Hit retry limit with < 2 stops"| Err2(["SSE step 0: error"])
    N3 -->|"Enough validStops (or >= 2 after retries)"| N4["Node 4: roadMatrixBuilder\nORS driving-car N×N matrix (Haversine fallback if ORS unavailable)"]
    N4 --> N5["Node 5: tspSolver\nSpawn C++ Held-Karp binary for exact round-trip order"]
    N5 --> N6["Node 6: itineraryNarrator + ORS Directions\nParallel stop descriptions + road polyline geometry"]
    N6 --> Done(["SSE step 99: done\nplaces, matrices, distance, routeGeometry"])
```

### Key Safeguards in the Agent Pipeline

- **Prompt & parameter guardrails**: `POST /api/ai-plan` enforces non-empty text `<= 500` characters (enforced in both `NaturalPlanModal` and `ai.controller.js`); `intentParser` rejects unparseable/unanchored prompts, clamps `maxStops` (`2..10`) and `radiusKm` (`1..250`), and requires GPS for `"near me"` requests.
- **Prompt injection limits**: User and map text enters prompts as quoted data, AI answers are reduced to expected fields and lengths, and the model has no tools or access to private data.
- **No AI coordinate hallucination**: Every candidate place name is resolved via Photon and verified within `radiusKm` using Haversine distance (`R = 6371 km`) before entering routing; retry loops are capped at `MAX_RETRIES = 3`.
- **Duplicate prevention**: `geospatialValidator` deduplicates by rounded coordinates (`toFixed(4)`) and normalized primary name; `Planner.jsx` shares `isSamePlace(a, b)` across manual additions, AI autofill, and NL imports.
- **Request timeouts & cancellation**: `invokeLlm` enforces a `20s` `AbortSignal` + race timeout on Gemini calls; Photon (`8s`) and OpenRouteService (`12s`) use bounded Axios timeouts; the C++ solver runs asynchronously with a `10s` limit and at most 4 processes at once (`n <= 16`). Closing the modal aborts the SSE stream, so no further nodes start.
- **Resilient road matrix**: If OpenRouteService is unavailable, `roadMatrixBuilder` and `POST /api/optimize` compute an estimated Haversine matrix (`1.3×` road factor, `50 km/h` assumed speed) flagged in `estimatedMatrix`.
- **Zero-redundancy `View route`**: `graph.js` returns `distance`, `originalIdx`, matrices, and full `routeGeometry` (`geometry_simplify: false`), allowing `/plan` to open `/result` without firing a duplicate `POST /api/optimize` call.

---

## Core Flows & Algorithms

### 1. Exact C++ TSP Solver (`backend/src/solver/tsp.cpp`)

The Node.js backend compiles `tsp.cpp` (`g++ -O3`) on `prestart` / `predev` / `pretest` via `backend/scripts/build-solver.js` and invokes the binary with an $N \times N$ integer metre matrix over `stdin`:

- **Round-trip (`mode = 0`)**: Exact Held-Karp bitmask DP cycle returning to `startNode`.
- **One-way (`mode = 1`)**: Exact shortest Hamiltonian path starting at `startNode` and ending at `endNode` (base case returns `INF` if final node $\neq$ `endNode`).
- **Complexity**: $O(n^2 \cdot 2^n)$ time and $O(n \cdot 2^n)$ memory, capped at `16` stops (`dist[16][16]`, `memo[1<<16][16]`).

### 2. Collaborative Room & Live Read-Only Sync

- **Clerk-only sockets**: `wsAuth.js` verifies the Clerk session token on every Socket.io handshake (no guest chat access; signed-out viewers on `/shared/:token` still view the trip read-only and see a sign-in prompt in the chat drawer).
- **Text-only messages**: Validated trimmed strings (`1..1000` chars), persisted in MongoDB (`ChatMessage`), and rate-limited per socket.
- **Admin moderation & room lifecycle**: Owners join via `{ tripId }` as `'admin'`; signed-in shared viewers join via `{ shareToken }` as `'member'`. Admins can `kick-user`, `ban-user` (persisted on `Trip.bannedUsers`, never exposed by `GET /api/shared/:token`), `unban-user`, `clear-chat`, and choose **keep** or **delete** chat history when revoking sharing (`DELETE /api/trips/:id/share?deleteChat=true|false`).
- **Live route sync**: Saving or updating a trip (`PUT /api/trips/:id`) broadcasts `trip:updated` to all viewers in `trip:${id}`; revoking sharing or deleting the trip emits `share:revoked` and evicts non-owner sockets across nodes via `@socket.io/redis-adapter`.

### 3. Map Rendering & Google Maps Export

- **Dark and light vector map (`Map.jsx`)**: Renders OpenFreeMap styles (OpenStreetMap data) with MapLibre GL, with a toggle between a black map and a bluish-white one. No client-side API key is needed.
- **Google Maps export (`mapsExport.js`)**: Generates `https://www.google.com/maps/dir/?api=1` URLs from exact ordered `lat,lng` coordinates in round-trip or one-way mode (subject to Google Maps's 9-waypoint URL limit).

---

## Redis Caching & Rate Limiting

| Prefix / Limiter | Purpose | TTL / Window |
|---|---|---|
| `dist:<lat1>,<lng1>:<lat2>,<lng2>` / `dur:...` | Real ORS pair distance (m) & duration (s) | 30 days (`2592000s`) |
| `distEst:...` / `durEst:...` | Haversine fallback pair estimate | 1 hour (`3600s`) |
| `ai:<start>:<lat>,<lng>:<r>:<max>:<cat>` | `POST /api/ai-autofill` verified places | 7 days (`604800s`) |
| `ac:in:<sha1>` | `GET /api/geocode/autocomplete` results | 24 hours (`86400s`) |
| `rl:opt:` (`optimizeLimiter`) | `POST /api/optimize` | 10 requests / 15 min |
| `rl:ai:` (`aiLimiter`) | `/api/ai-plan`, `/api/ai-autofill` | 15 requests / 15 min |
| `rl:sched:` (`scheduleLimiter`) | `POST /api/itinerary` | 60 requests / 60 sec |
| `rl:shared:` (`GET /api/shared/:token`) | Public share link reads | 60 requests / 60 sec |
| `rl:geo:` (`geocodeLimiter`) | `GET /api/geocode/autocomplete` | 60 requests / 60 sec |
| `rl:user:` (`userLimiter`) | `/api/trips`, `/api/chat`, per signed-in user | 300 requests / 60 sec |

Without Redis, the cache is skipped and free endpoints keep working. AI endpoints answer `503`, so an outage cannot remove their limit.

---

## API & Socket Reference

### REST Endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Health check (`{ status: "ok" }`) |
| `GET` | `/api/ready` | Public | `200` when MongoDB and Redis answer, `503` otherwise |
| `GET` | `/api/geocode/autocomplete` | Public (rate-limited) | Proxies Photon place search (OpenStreetMap data, no API key) |
| `POST` | `/api/webhooks/clerk` | Svix signature | Upserts/deletes MongoDB `User` (`user.created/updated/deleted`) |
| `POST` | `/api/optimize` | Public (rate-limited) | ORS matrix + C++ Held-Karp TSP + ORS GeoJSON polyline |
| `POST` | `/api/ai-autofill` | Public (rate-limited) | Single-call nearby POI suggestions + Photon/Haversine filter |
| `POST` | `/api/ai-plan` | Public (rate-limited) | 6-node LangGraph `StateGraph` planner over SSE (`<= 500`-char prompt) |
| `POST` | `/api/itinerary` | Public (rate-limited) | Day-by-day schedule from the solved order and road times |
| `GET/POST` | `/api/trips` | Clerk JWT | List caller's trips / create trip snapshot |
| `GET/PUT/DELETE` | `/api/trips/:id` | Clerk JWT (owner) | Read, update (emits `trip:updated`), or delete trip + chat |
| `POST/DELETE` | `/api/trips/:id/share` | Clerk JWT (owner) | Enable or revoke sharing (`?deleteChat=true\|false`) |
| `GET` | `/api/shared/:token` | Public (rate-limited) | Read-only shared trip (`bannedUsers` excluded) |
| `GET/DELETE` | `/api/chat/:tripId/history` | Clerk JWT | Paginated room messages / admin clear history |

### Socket.io Events

- **Client → Server**: `join-room`, `send-message`, `kick-user`, `ban-user`, `unban-user`, `clear-chat`
- **Server → Client**: `room-joined`, `participants-updated`, `new-message`, `room-kicked`, `room-banned`, `banned-users-updated`, `chat-cleared`, `trip:updated`, `share:revoked`, `room-error`

---

## Project Structure

```text
Loopless/
├── docker-compose.yml              # mongo:7, redis:7-alpine, backend (5000), frontend (5174)
├── backend/
│   ├── scripts/build-solver.js     # Compiles src/solver/tsp.cpp -> src/solver/tsp
│   ├── loadtest/                   # solver-bench.js and http-bench.js (autocannon)
│   ├── test/                       # node --test integration suite (81 tests)
│   └── src/
│       ├── app.js                  # Express 5 app, CORS, webhooks, REST routes
│       ├── server.js               # HTTP server + Socket.io initialization
│       ├── agent/                  # graph.js, state.js, stream.js, nodes/*
│       ├── config/                 # db.js, env.js, llm.js, redis.js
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

---

## Local Setup

### Prerequisites

- **Node.js 20+** and **g++** (required to compile `backend/src/solver/tsp.cpp`)
- **Docker + Docker Compose** (optional, includes MongoDB 7 and Redis 7)
- API keys / accounts: **Clerk** (`CLERK_SECRET_KEY`, `CLERK_WEBHOOK_SECRET`, `VITE_CLERK_PUBLISHABLE_KEY`), **Google Gemini** (`GEMINI_API_KEY`), and **OpenRouteService** (`ORS_API_KEY`).

### Environment Variables

Copy the example files and fill in your credentials (never commit `.env` files):

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

- **`backend/.env`**: `GEMINI_API_KEY`, `ORS_API_KEY`, `REDIS_URL`, `PORT` (`5000`), `MONGODB_URI`, `CLIENT_ORIGIN` (`http://localhost:5173`), `CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `CLERK_WEBHOOK_SECRET`, and optional `GEMINI_MODEL` (defaults to `gemini-3.5-flash-lite`) and `TRUST_PROXY_HOPS` (proxies in front of the server, `1` by default in production).
- **`frontend/.env`**: `VITE_API_URL` (`http://localhost:5000`) and `VITE_CLERK_PUBLISHABLE_KEY`.

### Option A — Docker Compose

```bash
docker compose up --build -d
```

- Frontend: `http://localhost:5174`
- Backend API & Socket.io: `http://localhost:5000`
- Local MongoDB (`27018:27017`) and Redis (`6381:6379`) start automatically inside Compose.

> Ensure `CLIENT_ORIGIN` in `backend/.env` includes `http://localhost:5174` (outside production, all `localhost` ports are also allowed by CORS).

### Option B — Run Without Docker

```bash
# Terminal 1 — Backend (compiles C++ solver automatically via predev)
cd backend
npm install
npm run dev

# Terminal 2 — Frontend
cd frontend
npm install
npm run dev
```

- Frontend: `http://localhost:5173`
- Backend: `http://localhost:5000`

---

## Testing & Benchmarks

### Automated Tests & Frontend Build

Backend tests run with Node's built-in test runner against `mongodb-memory-server` and `redis-memory-server`, mocking Clerk, Photon, ORS, and Gemini while executing the real compiled C++ TSP binary and Socket.io Redis adapter:

```bash
cd backend && npm test
cd frontend && npm run lint && npm run build
```

See [`frontend/FRONTEND_AUDIT.md`](frontend/FRONTEND_AUDIT.md) for the frontend audit and [`backend/BACKEND_AUDIT.md`](backend/BACKEND_AUDIT.md) for the backend audit.

- **Backend suite (`npm test`)**: `81/81` passing across `auth`, `chat`, `ai-plan`, `geocode`, `hardening`, `itinerary`, `optimize`, `ors`, `share`, and `trips`.
- **Frontend (`npm run lint && npm run build`)**: `0` ESLint errors and clean Vite production bundle.

### Benchmarks (`cd backend && npm run bench`)

Measured locally with `solver-bench.js` (subprocess spawn per solve) and `http-bench.js` (50 concurrent connections, 10s per endpoint, in-memory Mongo/Redis, mocked ORS). HTTP rows reflect the latest post-audit run recorded in [`backend/BACKEND_AUDIT.md`](backend/BACKEND_AUDIT.md):

| Benchmark | Target | Throughput / Latency |
|---|---|---|
| C++ Held-Karp Solver (`n = 4`) | 500 iterations | `147.7` solves/sec · `6.77 ms` mean |
| C++ Held-Karp Solver (`n = 12`) | 100 iterations | `125.6` solves/sec · `7.96 ms` mean |
| C++ Held-Karp Solver (`n = 16`) | 20 iterations | `35.8` solves/sec · `27.95 ms` mean |
| `GET /api/health` | 50 conns, 10s | `9,426` req/sec |
| `POST /api/trips` | 50 conns, 10s | `1,021` req/sec · `46 ms` p50 |
| `GET /api/trips` (200 trips) | 50 conns, 10s | `346` req/sec · `141 ms` p50 |

---

## License

See [LICENSE](LICENSE).
