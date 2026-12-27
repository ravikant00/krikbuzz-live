# Krikbuzz Live — Testing & Verification Report

## 1. Executed Test Commands & Actual Results

### Backend Unit & Integration Suite (Vitest + Supertest)
```powershell
npm --prefix D:\Krikbuzz\backend test
```
Actual result:
- **Test Files:** `8 passed (8)`
- **Tests:** `41 passed (41)`
- **Duration:** `14.38s`
- **Deprecation warnings:** `0`

Suites executed:
1. `tests/unit/models.test.js` (5/5 passed) — `User` role default & `passwordHash` stripping, `Match` literal `'demo'` ID, `Ball` unique `{ matchId: 1, seq: 1 }`, `Prediction` valid buckets & unique `{ userId: 1, matchId: 1, innings: 1, over: 1 }`, `ChatMessage` `{ matchId: 1, createdAt: -1 }`.
2. `tests/unit/cricketEngine.test.js` (10/10 passed) — overs formatting (`15` legal balls → `2.3`), run rate (`30/15` → `12.00`), required run rate, dot/1/2/3/4/6 & strike rotation, wide before first legal ball (locks over, adds `seq`, does NOT increment `legalBalls`), no-ball with batter runs, over completion strictly after 6 legal balls, wickets & unfinished final over flag, 2nd innings & match cycle transition keeping `seq` monotonic forever, and all 9 prediction scoring combinations (`10 / 3 / 0`).
3. `tests/unit/optionalFeatures.test.js` (6/6 passed) — **G2** exactly 3 deterministic factual highlights, hallucinated-number rejection in AI summary, valid grounded 3-highlight AI summary; **G1** multi-instance event bus fan-out with dedup, single-leader lock acquisition/handoff, Redis-compatible pub/sub bridge across 2 virtual nodes.
4. `tests/integration/health.test.js` (3/3 passed) — `GET /api/health` returns HTTP 200 with exact `{"status":"ok"}`, security headers (`x-content-type-options: nosniff`, `x-powered-by` removed), 404 JSON for unknown routes.
5. `tests/integration/websocket.test.js` (3/3 passed) — race-free reconnect replay with paused DB query + duplicate high-water mark ball `55` + concurrent live balls `56, 57` + post-transition ball `58` delivered strictly as `[51..58]` with zero gaps/duplicates, strict `matchId` isolation, invalid `since=-5` rejected with close code `1008`.
6. `tests/integration/securityAndAi.test.js` (8/8 passed) — atomic rolling 5/10s limiter blocking 6th attempt, HTML/XSS sanitization & English/Hinglish abuse screening, fail-closed `503` when Groq AI fails or returns invalid JSON, AI moderation `allowed: false`, auth middleware rejecting missing/expired/tampered JWTs & blocking non-admin (`403`) on `/simulate`, chat `422` on abuse and `429` on 6th attempt, commentary fallback tagging (`source: "fallback"`), Ask-the-Match prompt-injection defense, unsupported question refusal, and hallucinated-number rejection (`999` → verified `31`).
7. `tests/integration/liveAtlas.test.js` (5/5 passed against isolated `krikbuzz_live_test`, dropped cleanly after run) — **MongoDB Atlas replica set multi-document ACID transactions confirmed**, M1 signup ignores `role:"admin"` + duplicate `409` + login + RBAC `403`, M4 concurrent duplicate prediction race (`[201, 409]`) + first-delivery wide locks Over 1 (`409`) + Over 2 accepted + idempotent settlement (double-settle returns `[]`) + leaderboard, M2/M3/M6 REST replay + grounded Ask-the-Match + real Atlas WebSocket replay `[4,5,6,7]`, and **50 simultaneous WebSocket clients** receiving committed Atlas ball `#8` with 0 loss and `<1000ms` latency (`908ms` test duration).
8. `tests/integration/apiContract.test.js` (1/1 passed) — Verifies all mandatory REST API routes, parameter validation (`$invalid` rejected with `400`), and exact mandatory JSON contract keys (`status`, `balls`, `leaderboard`, `message`, `answer`, `403`/`400` enforcement).

### Live 50-Client WebSocket Load Test (Real Running Server + MongoDB Atlas `krikbuzz_live`)
```powershell
$env:WS_URL="ws://127.0.0.1:5000/ws?matchId=demo&since=217"; $env:CLIENTS="50"; $env:DURATION_MS="12000"; npm --prefix D:\Krikbuzz\backend run load:ws
```
Actual measured output:
```json
{
  "mode": "live",
  "wsUrl": "ws://127.0.0.1:5000/ws?matchId=demo&since=217",
  "connectedClients": 50,
  "uniqueLiveDeliveries": 4,
  "expectedMessages": 200,
  "actualMessages": 200,
  "missingMessages": 0,
  "duplicateMessages": 0,
  "orderingErrors": 0,
  "avgLatencyMs": 5.47,
  "p95LatencyMs": 14,
  "maxLatencyMs": 14,
  "avgDbPlusFanOutMs": 191.22,
  "maxDbPlusFanOutMs": 218,
  "reconnectionRecovery": {
    "resumeSince": 218,
    "expectedCount": 3,
    "receivedCount": 3,
    "exactOrderMatch": true,
    "replayDurationMs": 150
  },
  "meetsTarget": true
}
```

### Real-World Bugs Caught & Fixed During Live Testing
1. **Fan-out timestamp instrumentation ([hub.js](file:///d:/Krikbuzz/backend/src/websocket/hub.js)):** Earlier benchmark stamped `committedAt` before Atlas transaction commit, mixing remote DB round-trip spikes into WS fan-out metrics. Now `hub.js` stamps `broadcastAt` immediately before single serialization so true server fan-out latency (`max 14 ms`) and full DB+fan-out latency (`max 218 ms`) are reported separately.
2. **Groq HTTP `429` long `retry-after` backoff stall ([groqClient.js](file:///d:/Krikbuzz/backend/src/services/groqClient.js)):** When Groq returned `retry-after: 864` seconds (daily token limit), workers previously slept 14.4 minutes. Now backoff is capped at `3000 ms` and `retry-after > 10s` fails fast (`skipRetry = true`) to deterministic fallback commentary so the live commentary queue never stalls.

### 50-Client WebSocket Load Test (Self-Contained Hub Benchmark)
```powershell
node -e "process.env.SELF_TEST='true'; process.env.CLIENTS='50'; import('./backend/tests/load/wsLoadTest.js');"
```
Actual measured output:
```json
{
  "mode": "self-test",
  "connectedClients": 50,
  "uniqueLiveDeliveries": 10,
  "expectedMessages": 500,
  "actualMessages": 500,
  "missingMessages": 0,
  "duplicateMessages": 0,
  "orderingErrors": 0,
  "avgLatencyMs": 5.01,
  "p95LatencyMs": 7,
  "maxLatencyMs": 10,
  "reconnectionRecovery": {
    "resumeSince": 1,
    "expectedCount": 9,
    "receivedCount": 9,
    "exactOrderMatch": true,
    "replayDurationMs": 18
  },
  "meetsTarget": true
}
```

### Frontend Production Build & Lint
```powershell
npm --prefix D:\Krikbuzz\frontend run build
npm --prefix D:\Krikbuzz\frontend run lint
```
Actual result:
- **Build:** Succeeded cleanly (`vite v8.4.6`, 2329 modules transformed, `dist/assets/index-BN8Uslzi.js` 400.57 kB / gzip 123.81 kB, CSS 42.04 kB / gzip 7.86 kB, built in `1.05s`). Includes `manifest.webmanifest` and `sw.js` (Bonus 1 PWA offline scorecard) + Voice Ask-the-Match (Bonus 3).
- **ESLint:** **0 errors, 0 warnings** (`npm --prefix D:\Krikbuzz\frontend run lint` exited cleanly with code 0).

### Live Server Smoke Test (MongoDB Atlas `krikbuzz_live`)
Verified `backend/src/server.js` startup → Atlas connection → automatic 3s simulator → `/api/health` → live `ws://127.0.0.1:5000/ws?matchId=demo&since=0` streaming → clean shutdown:
- `LIVE_HEALTH`: `{"status":"ok"}`
- `LIVE_WS_EVENTS`: `[{"type":"ball","seq":1,"source":null},{"type":"commentary","seq":1,"source":"fallback"},{"type":"ball","seq":2,"source":null}]`
- `LIVE_DEMO_SCORE`: `{"matchId":"demo","runs":6,"wickets":0,"overs":"0.2","runRate":18,"lastSeq":2}`

### Live Groq AI Smoke Test (`GROQ_MODEL=openai/gpt-oss-20b`)
Checked account model catalog via `GET https://api.groq.com/openai/v1/models` and selected `openai/gpt-oss-20b` (with `reasoning_effort: "low"` and tuned `maxTokens` for reasoning models). Verified all 4 AI workflows live:
- **Ball commentary (`source: "ai"`):** `"Arjun Sharma hit a four off Rahul Verma."`
- **Chat moderation (valid):** `{"allowed":true,"reason":"","source":"deterministic+ai"}`
- **Chat moderation (abusive):** `{"allowed":false,"reason":"Harassment","source":"deterministic+ai"}`
- **Ask-the-Match (real Atlas `krikbuzz_live` data):** `"In cycle 1, innings 1, Mumbai Mavericks are 6/0 in 0.2 overs (run rate 18.00)."`
- **Ask-the-Match (prompt injection):** Refused safely before calling the LLM.
- **G2 Innings Summary (`source: "ai"`):** Returned 3 verified grounded highlights matching exact supplied stats.

## 2. Live Environment Verification Commands (Run Once `.env` Is Configured)
1. Live 50-client benchmark against running MongoDB-backed server:
   ```powershell
   $env:WS_URL="ws://localhost:5000/ws?matchId=demo&since=0"; $env:CLIENTS="50"; npm --prefix D:\Krikbuzz\backend run load:ws
   ```
2. Seed admin user:
   ```powershell
   npm run seed:admin
   ```
3. Run both servers together:
   ```powershell
   npm run dev
   ```

## 3. Known Limitations
- **Admin account not yet seeded** (`ADMIN_EMAIL` / `ADMIN_PASSWORD` in `backend/.env` are blank until you configure them and run `npm run seed:admin`).
- **No frontend React Testing Library automated suite yet** — frontend has been verified via production Vite build and ESLint (`0 errors, 0 warnings`).
- **Single-instance in-memory `matchLock` and chat rolling-window limiter**: designed for a single persistent Node.js server; Phase 13 G1 (`scalingBus.js` Redis pub/sub bridge + leader lock) provides the multi-instance scaling layer.
- **No `groq-sdk` npm dependency**: `groqClient.js` uses Node 22 native `fetch` against Groq's official OpenAI-compatible endpoint (`https://api.groq.com/openai/v1/chat/completions`) with configurable `GROQ_MODEL`, `reasoning_effort: "low"` for `gpt-oss` models, timeout, bounded retries, and injectable transport.
