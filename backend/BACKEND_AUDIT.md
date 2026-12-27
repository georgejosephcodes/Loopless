# Backend audit

Audit date: 27 December 2026. Scope: `backend/`, `docker-compose.yml`.

## Already implemented correctly

- Clerk tokens are verified on every trip and chat request, and on every socket connection.
- Each trip query includes the owner, so another user gets 404. Tests now cover read, update, delete, share and unshare.
- Share tokens are 128-bit random values. Revoking a link removes viewers from the live room.
- Socket moderation needs the admin role, and bans are checked again for every message.
- Webhook signatures are verified on the raw body. Svix rejects old timestamps, and repeated events give the same result.
- Trip snapshots are checked field by field, with size limits.
- Gemini, Photon and OpenRouteService calls have timeouts.
- Chat history uses a cursor and an index.

## Findings and fixes

### Critical security issues

None found.

### High priority

| Problem | Fix |
|---|---|
| AI planning kept calling Gemini after the user closed it | The plan stops when the client leaves |
| AI errors sent provider messages to the browser | Safe messages only; details stay in the server log |
| Behind a proxy, all visitors shared one rate limit | `TRUST_PROXY_HOPS`, 1 by default in production |
| With Redis down, requests waited without an answer | The cache is skipped. Free endpoints keep working and paid AI endpoints answer 503 |
| Axios and other packages had known vulnerabilities | Updated. `npm audit --omit=dev` reports 0 |
| A missing solver binary could crash the server | The error is handled and answered with 500 |
| Two accounts without an email made the Clerk webhook fail | Each gets a unique placeholder |
| Public links stayed active after their owner was deleted | Sharing is turned off |
| MongoDB and Redis in Docker Compose were open to the local network without a password | They listen on `127.0.0.1` only |

### Security hardening

- Trip and chat requests are limited to 300 per minute per user. Socket events are limited to 40 per 5 seconds.
- In production, Clerk tokens must be issued to an origin in `CLIENT_ORIGIN`.
- Security headers are set, and `X-Powered-By` is removed.
- Empty or malformed bodies get 400 and not 500.
- Prompt injection: user and map text enters AI prompts as quoted data with a rule not to follow it. AI answers are reduced to expected fields and lengths, and at most 15 names per round are looked up. The model has no tools, keys or private data, so a successful injection can only produce strange suggestions for the person who sent it.

### Performance

| Problem | Fix |
|---|---|
| The AI planner ran the solver with `spawnSync`, which blocked all other requests | One shared asynchronous solver: 4 at a time, 10-second limit, stops on disconnect |
| The trip list built full Mongoose documents | Plain objects (`lean`) |
| The trip list sorted in memory | Index on `owner` and `updatedAt` |
| In an OpenRouteService outage, route lines could wait for 17 timeouts in a row | One attempt, then straight lines |

Benchmark on the same machine, 50 connections for 10 seconds:

| Endpoint | Before | After |
|---|---|---|
| `GET /api/trips` (200 trips) | 76 req/s, 663 ms median | 346 req/s, 141 ms median |
| `POST /api/trips` | 748 req/s, 62 ms median | 1,021 req/s, 46 ms median |
| `GET /api/health` | 10,143 req/s | 9,426 req/s |

This was one run each. Differences of about 10% are noise.

### Reliability

- `/api/optimize` answers with marked estimates when road data is not available. It answered 500 before.
- Failed calls to Photon and to the OpenRouteService distance matrix are retried once, after a short random delay. Timeouts are not retried.
- An empty autofill result is no longer cached for 7 days.
- Sharing twice at the same time returns the same link.
- The server finishes running requests on `SIGTERM`, then closes MongoDB and Redis.

### Observability

- `GET /api/health` shows that the process runs. `GET /api/ready` also checks MongoDB and Redis.
- Each request writes one JSON line with ID, method, route pattern, status and duration. URLs are left out because they can hold share tokens.

### Maintainability

- The solver code existed twice and is now one service.
- The day-by-day schedule is calculated in code. Gemini made mistakes with the times, for example 3 days for a trip that needs 2.
- The Dockerfile has a production image that runs without root access.

## Not added

- **Zod:** the backend does not use it, and the existing checks cover each input.
- **Pino and Sentry:** one JSON line per request is enough at this size.
- **Queues, Kafka, sharding, replicas:** no workload needs them.

## Database changes

- New index: `trips { owner: 1, updatedAt: -1 }`. Mongoose creates it at startup.
- The old single-field indexes `trips.owner_1` and `chatmessages.tripId_1` are no longer needed. Existing databases keep them until someone drops them by hand. They do no harm.
- No stored field changed.

## Manual setup for deployment

1. Set `NODE_ENV=production`. Without it, any `localhost` page may call the API.
2. Set `CLIENT_ORIGIN` to the exact frontend address. Sign-in fails if it is wrong.
3. Set `TRUST_PROXY_HOPS` if the host uses more than one proxy.
4. Set a spending limit for Gemini in Google Cloud.
5. Turn on backups in MongoDB Atlas, or run `mongodump --uri "$MONGODB_URI" --archive=backup.gz --gzip`. Restore with `mongorestore --uri "$MONGODB_URI" --archive=backup.gz --gzip`. Test a restore once.

## Remaining risks

- AI planning, autofill and route optimization work without sign-in. They are limited by IP address only.
- When two people edit the same trip at the same time, the last save wins.
- An open socket stays connected after its Clerk session ends.
- When a client leaves, the Gemini call that is already running still finishes (20 seconds at most).
- Trips of a deleted user stay in the database, without a public link.
- The trip list shows the newest 200 trips.
- The load test tool (`autocannon`) has known vulnerabilities. It is a development package and is not in the production image.
- There is no staging environment and no CI.

## Checks

- 81 backend tests pass.
- Startup, `/api/ready` and shutdown were checked against real MongoDB and Redis servers.
- `explain` shows that the trip list reads 200 documents through the new index to return 200.
- The Docker images were not built during this audit.
