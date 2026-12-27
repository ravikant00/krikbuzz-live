# Krikbuzz Live — Real-Time AI-Powered Cricket Match Centre

## Project overview

Krikbuzz Live is a mobile-first MERN stack cricket match centre built for low-latency real-time streaming, concurrency-safe over predictions, moderated fan chat, and grounded AI assistance. A persistent Node.js simulator drives an always-live match (`demo`) every 3 seconds, persists every delivery atomically in MongoDB, fans out live events over native WebSockets (`ws`) with race-free missed-ball replay, and enriches deliveries asynchronously through the Groq API without blocking live updates.

## Live links

- **Deployed frontend:** Not yet publicly deployed (runs locally at `http://localhost:5173`; Vercel SPA config prepared in `frontend/vercel.json`)
- **Backend API:** Not yet publicly deployed (runs locally at `http://localhost:5000/api/health`)
- **GitHub repository:** Not yet initialized/pushed (`git init` and remote push pending user action; visibility and creation date unverified until pushed)

## Features

- **Authentication & Role-Based Access Control (M1):** JWT authentication with `bcryptjs` password hashing, authoritative MongoDB role lookup on protected routes, rate-limited auth endpoints, and environment-driven admin seeding (`npm run seed:admin`).
- **Always-Live Cricket Engine & Simulator (M2):** Pure cricket rules engine supporting dots, singles, doubles, triples, fours, sixes, wickets, wides, no-balls, strike rotation, 6-legal-ball overs, 2nd-innings target chases, continuous match cycles, and permanent monotonic sequence numbers (`seq`) for match ID `demo`.
- **Native WebSocket Streaming & Reconnect Replay (M3):** Single-port `/ws` hub with match-scoped subscriptions, 30s ping/pong heartbeat, backpressure disconnects, high-water-mark buffer-then-query replay, and client exponential backoff + sequence gap recovery.
- **Over Predictions & Live Leaderboard (M4):** Upcoming 1-based over run-bucket predictions (`0-5`, `6-10`, `11+`), locked atomically on the first delivery (including wides/no-balls) through `matchLock`, idempotent settlement (`10 / 3 / 0` points), voiding for unfinished final overs, and live ranked leaderboard updates.
- **Moderated Fan Chat (M5):** Authenticated match chat with HTML/XSS sanitization, atomic rolling 5-messages-per-10-seconds rate limiting (`429`), English/Hindi/Hinglish screening, and fail-closed Groq AI moderation (`422` on abuse, `503` on provider failure).
- **Grounded AI Services (M6 + G2):** Non-blocking async commentary queue (`ai` vs `fallback` metadata), grounded Ask-the-Match Q&A backed by deterministic JavaScript match statistics and numeric validation, plus async 3-highlight innings summaries (`G2`).
- **Responsive Dashboard & Progressive Enhancements (M7 + Bonus 1 & 3):** Dark-navy and cricket-green mobile-first interface, offline scorecard caching (`manifest.webmanifest`, `sw.js`, explicit last-known offline banner), optional Web Speech microphone input for Ask-the-Match, and server-protected Admin Console (`/admin`).

## Technology stack

- **Frontend:** React 19, Vite 8, Tailwind CSS v4 (`@tailwindcss/vite`), React Router DOM 7, Axios, Native Browser WebSocket API, Lucide React.
- **Backend:** Node.js 22, Express 5, Mongoose 9 (MongoDB Atlas), `ws`, JSON Web Tokens (`jsonwebtoken`), `bcryptjs`, Zod 4, `helmet`, `cors`, `express-rate-limit`.
- **AI Provider:** Groq Chat Completions API (`GROQ_MODEL`, tested with `openai/gpt-oss-20b`).
- **Testing:** Vitest 5, Supertest, ESLint 10, custom 50-client WebSocket load-test script (`backend/tests/load/wsLoadTest.js`).

## Local setup

1. **Prerequisites:** Node.js `>= 20` (tested on `v22.19.0`), npm `>= 10`, a MongoDB Atlas (or local replica-set/standalone) URI, and a Groq API key.
2. **Clone the repository:**
   ```powershell
   git clone <YOUR_GITHUB_REPO_URL>
   cd Krikbuzz
   ```
3. **Install dependencies:**
   ```powershell
   npm --prefix backend install
   npm --prefix frontend install
   ```
4. **Configure environment variables:**
   ```powershell
   Copy-Item backend\.env.example backend\.env
   Copy-Item frontend\.env.example frontend\.env
   ```
   Fill in `MONGODB_URI`, `JWT_SECRET` (32+ random characters), `GROQ_API_KEY`, `GROQ_MODEL`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` in `backend/.env`.
5. **Connect MongoDB & seed accounts:**
   ```powershell
   npm run seed:demo
   npm run seed:admin
   ```
6. **Verify the AI provider:** Ensure `GROQ_API_KEY` and `GROQ_MODEL` (e.g., `openai/gpt-oss-20b`) match an active model in your Groq account.
7. **Start the backend:**
   ```powershell
   npm run dev:backend
   ```
   *(Or run backend + frontend together with `npm run dev`.)*
8. **Start the frontend:**
   ```powershell
   npm run dev:frontend
   ```
   Open `http://localhost:5173`.
9. **Run the tests:**
   ```powershell
   npm --prefix backend test
   npm --prefix frontend run lint
   npm --prefix frontend run build
   ```

## Environment variables

See [backend/.env.example](backend/.env.example) and [frontend/.env.example](frontend/.env.example) for templates. Never commit real `.env` files.

### Backend (`backend/.env`)
| Variable | Purpose | Requirement |
|---|---|---|
| `PORT` | HTTP and WebSocket listen port (default `5000`) | Optional (defaults to `5000`) |
| `NODE_ENV` | Runtime mode (`development`, `test`, `production`) | Optional (defaults to `development`) |
| `MONGODB_URI` | MongoDB Atlas or local connection string | **Mandatory** |
| `JWT_SECRET` | Secret key for signing/verifying JWTs (min 32 chars in production) | **Mandatory** |
| `JWT_EXPIRES_IN` | JWT expiration window (default `7d`) | Optional |
| `CLIENT_URL` | Allowed CORS frontend origin(s), comma-separated | Mandatory in production |
| `GROQ_API_KEY` | Groq API key for commentary, moderation, and Ask-the-Match | Mandatory for live AI & chat |
| `GROQ_MODEL` | Groq model ID available on your account (e.g. `openai/gpt-oss-20b`) | Optional (defaults in `env.js`) |
| `SIMULATOR_INTERVAL_MS` | Delay between automatic demo deliveries in ms (`3000`) | Optional |
| `SIMULATOR_ENABLED` | Enable/disable background simulator loop (`true`/`false`) | Optional |
| `DEMO_OVERS` | Overs per innings for the `demo` match (`10`) | Optional |
| `ADMIN_EMAIL` | Admin account email used by `npm run seed:admin` | Mandatory for seeding admin |
| `ADMIN_NAME` | Admin display name used by `npm run seed:admin` | Optional |
| `ADMIN_PASSWORD` | Admin password (`>= 10` chars) used by `npm run seed:admin` | Mandatory for seeding admin |
| `REDIS_URL` | Redis connection string reserved for optional G1 horizontal scaling | Optional |

### Frontend (`frontend/.env`)
| Variable | Purpose | Requirement |
|---|---|---|
| `VITE_API_URL` | Backend REST base URL (e.g. `http://localhost:5000/api`) | **Mandatory** |
| `VITE_WS_URL` | Backend WebSocket URL (e.g. `ws://localhost:5000/ws`) | **Mandatory** |

## Test login credentials

Run `npm run seed:demo` against your configured MongoDB database to create or reset this dedicated non-privileged evaluator fan account:

| Role | Email | Password |
|---|---|---|
| Fan | `fan.demo@krikbuzz.local` | `DemoFanPass123!` |

For admin testing (`/admin` and `POST /api/matches/:id/simulate`), configure your own private `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `backend/.env` and run `npm run seed:admin`. No privileged production admin passwords are stored in the repository.

## Feature status

| Requirement | Feature | Status |
|---|---|---|
| M1 | Authentication and roles | Completed and tested |
| M2 | Live feed and scoring | Completed and tested |
| M3 | WebSocket and reconnect replay | Completed and tested |
| M4 | Predictions and leaderboard | Completed and tested |
| M5 | Fan chat and AI moderation | Completed and tested |
| M6 | AI commentary and grounded Q&A | Completed and tested |
| M7 | Product quality and responsiveness | Implemented but not fully tested |
| G1 | Redis horizontal scaling | Partially implemented |
| G2 | AI innings summary | Completed and tested |

*Note on M7 and G1:* Frontend builds and lints cleanly (`0` errors/warnings) and was exercised against the live backend, but does not yet include an automated React Testing Library suite. For G1, `backend/src/services/scalingBus.js` implements and unit-tests the event bus, leader lock, and Redis pub/sub bridge, while `server.js` runs in single-instance mode without a live Redis connection.

## API documentation

All mandatory endpoints preserve exact route names and payload keys (see [docs/API.md](docs/API.md) for full details):

| Method & Path | Auth | Required Response Contract |
|---|---|---|
| `GET /api/health` | Public | `{"status":"ok"}` |
| `POST /api/auth/signup` | Public (rate-limited) | `{"token":"JWT_TOKEN","user":{"id","name","email","role":"fan"}}` |
| `POST /api/auth/login` | Public (rate-limited) | `{"token":"JWT_TOKEN","user":{"id","name","email","role"}}` |
| `GET /api/matches` | Public | `{"matches":[...]}` (includes `demo`) |
| `GET /api/matches/:id/balls?since=<seq>` | Public | `{"balls":[...]}` (all deliveries with `seq > since`, sorted ascending) |
| `POST /api/matches/:id/predictions` | Bearer JWT | `201` `{"prediction":{...}}`; buckets `0-5`, `6-10`, `11+`; `409` if locked or duplicate |
| `GET /api/matches/:id/leaderboard` | Public | `{"leaderboard":[{"rank","userId","userName","totalPoints","correctPredictions","totalScoredPredictions"}]}` |
| `POST /api/matches/:id/chat` | Bearer JWT | `201` `{"message":{...}}`; `422` `{"allowed":false,"reason"}` on abuse; `429` after 5/10s; `503` if AI unavailable |
| `POST /api/matches/:id/ask` | Public (rate-limited) | `{"answer":"Answer based on match data"}` |
| `POST /api/matches/:id/simulate` | Bearer JWT + Admin | `{"ball":{...},"match":{...}}` |
| `WS /ws?matchId=<id>&since=<seq>` | Public | Replays missed balls then streams `{"type":"ball","seq":1,...}` + async `commentary`, `chat`, `leaderboard`, `prediction_result`, `innings_summary`, `match_cycle` |

## Testing

```powershell
# 1. Backend unit, contract, and live Atlas integration tests (41/41 passed)
npm --prefix backend test

# 2. Live 50-client WebSocket load test (against running server)
$env:WS_URL="ws://127.0.0.1:5000/ws?matchId=demo&since=217"; $env:CLIENTS="50"; $env:DURATION_MS="12000"; npm --prefix backend run load:ws

# 3. Frontend lint and production build
npm --prefix frontend run lint
npm --prefix frontend run build
```

Observed results:
- **Backend Vitest + Supertest:** `8 passed (8)` files, `41 passed (41)` tests in `14.38s` (`0` warnings), including isolated MongoDB Atlas replica-set transaction tests (`krikbuzz_live_test`), concurrent prediction race tests (`[201, 409]`), first-delivery wide locking, idempotent settlement, and contract validation.
- **Live 50-Client Atlas WS Load Test (from `seq #217`):** `50` connected clients, `200/200` messages delivered, `0` missing, `0` duplicate, `0` ordering errors, `5.47 ms` average / `14 ms` max server fan-out latency (`broadcastAt`), `191.22 ms` average / `218 ms` max DB-plus-fan-out latency (`committedAt`), and `3/3` exact reconnect replay in `150 ms`.
- **Frontend Lint & Build:** `0` ESLint errors/warnings; production bundle built in `1.22s` (`400.60 kB` JS / `123.81 kB` gzip).

See [docs/TESTING.md](docs/TESTING.md) and [docs/PROJECT_GUIDE.md](docs/PROJECT_GUIDE.md) for detailed logs and walkthroughs.

## AI usage log

AI coding assistance was used throughout scaffolding, boilerplate generation (Express route wiring, Zod schemas, React Tailwind dashboard panels), and automated test authoring, with every module reviewed, run, and adjusted locally.

| Technical area | Challenge | AI assistance | Developer review and verification |
|---|---|---|---|
| WebSocket reconnection and missed-ball replay | Preventing missed or out-of-order deliveries when new balls commit concurrently during historical MongoDB queries. | Suggested the register-buffer-first, high-water-mark query, and single-turn synchronous drain pattern in `replay.js` and `hub.js`. | Verified with paused-query concurrency tests (`websocket.test.js` delivering `[51..58]`) and live Atlas replay (`liveAtlas.test.js`). |
| Database consistency and race conditions | Maintaining monotonic `seq` across cycles and atomic `Ball` + `Match` updates without blocking the event loop on failed writes. | Generated `matchLock.js` FIFO queue and transaction-with-fallback wrapper in `match.service.js`. | Tested against live MongoDB Atlas replica set (`supportsTransactions() === true`) and fixed Mongoose 9 `{ returnDocument: 'after' }` option warnings. |
| Prediction locking and concurrency | Stopping predictions from sneaking past an over's first delivery (including wides/no-balls) and preventing double-scoring. | Proposed sharing `matchLock` between `processDelivery` and `submitPrediction`, using `globalInnings` in the unique index, and conditional `status: 'pending'` settlement. | Verified via concurrent `Promise.all` tests (`[201, 409]`), first-delivery wide lock tests, and double-settlement idempotency assertions on Atlas. |
| Cricket scoring edge cases | Keeping wides and no-balls out of legal ball counts and overs math (`2.3`, not `2.5`) while rotating strike and innings cleanly. | Implemented pure state transitions in `cricketEngine.js` and math helpers in `scoring.js`. | Verified all 10 unit test cases covering dots, runs, wides before first legal ball, no-ball + 4, 6-legal-ball over completion, wickets, unfinished overs, and cycles. |
| AI grounding and hallucination prevention | Preventing Groq LLM arithmetic fabrication, prompt injection, and worker stalls during `429` rate-limit windows. | Designed deterministic JavaScript context calculation + numeric whitelist check in `ai.service.js` and fail-closed `moderation.service.js`. | Live smoke test on `openai/gpt-oss-20b` caught empty responses on `maxTokens: 60` and 14-minute `retry-after` stalls; tuned `reasoning_effort: 'low'` and added a 60s cooldown circuit-breaker in `groqClient.js`. |
| WebSocket load testing | Measuring pure server fan-out delay separately from cross-region Atlas transaction commit latency. | Authored `tests/load/wsLoadTest.js` and `hub.js` timestamping. | Initial live Atlas run showed `2291 ms` max because `committedAt` included DB commit time; added `broadcastAt` right before serialization and verified `14 ms` max fan-out latency. |
| Initial page load scalability | Avoiding downloading 600+ historical balls (`336 KB`) on every initial browser open as the demo match runs indefinitely. | Identified unbounded `since=0` fetch in `MatchContext.jsx`. | Changed initial load to fetch `match` first and request `since = lastSeq - 60`, cutting initial payload by 90% (`336 KB` to `33.5 KB`) while keeping `/balls?since=0` untruncated. |

## Known limitations

- **Not yet publicly deployed or pushed to GitHub:** Live Vercel/Render URLs, public incognito verification, and GitHub repo visibility/creation history remain pending manual setup.
- **Groq free-tier rate limits:** Continuous 3-second simulator traffic can exhaust free-tier token limits (`429`); when in cooldown, commentary switches to deterministic fallback lines (`source: 'fallback'`) and fan chat intentionally fails closed (`503`).
- **Frontend automated component tests:** Verified via ESLint (`0` errors/warnings), Vite production build, and live API/WS checks rather than an automated React Testing Library suite.
- **Single-instance runtime:** `server.js` runs in single-process mode (`scalingBus.js` Redis horizontal scaling is an untested-against-live-Redis adapter; Bonus 2 Web Push notifications are not implemented).
- **Credential rotation recommended:** Any MongoDB, Groq, or admin credentials shared during development should be rotated before final submission.
