# Krikbuzz Live — Technical Interview Walkthrough

Direct code references for every core architectural question.

## 1. How does a reconnecting fan receive missed balls?
- Browser hook [useWebSocket.js](file:///d:/Krikbuzz/frontend/src/hooks/useWebSocket.js) tracks the highest applied ball sequence in `lastSeqRef` (and mirrors it to `sessionStorage`).
- On reconnect, it opens `ws://.../ws?matchId=demo&since=<lastSeq>`.
- Server hub [hub.js](file:///d:/Krikbuzz/backend/src/websocket/hub.js) validates `matchId` and `since`, then invokes `executeSafeReplay` in [replay.js](file:///d:/Krikbuzz/backend/src/websocket/replay.js), which queries MongoDB for every ball with `since < seq <= highWaterMark` sorted ascending and sends them before switching to live streaming.

## 2. How is the replay/live race condition prevented?
In [replay.js](file:///d:/Krikbuzz/backend/src/websocket/replay.js):
1. The reconnecting socket is registered immediately in `mode = 'replay'` **before** any `await`.
2. Any live `ball` broadcast arriving during the DB lookup is pushed into `client.ballBuffer` instead of sent early.
3. After sending historical balls up to `highWaterMark`, the server synchronously deduplicates (`item.seq <= client.lastSentBallSeq`), sorts `ballBuffer`, drains it, and flips `client.mode = 'live'` in the **same event-loop turn** with no `await` in between.

## 3. How are sequence numbers generated?
In [cricketEngine.js](file:///d:/Krikbuzz/backend/src/simulator/cricketEngine.js) (`applyDelivery`), `nextSeq = state.lastSeq + 1` runs inside `matchLock.runExclusive(matchId, ...)` ([matchLock.js](file:///d:/Krikbuzz/backend/src/services/matchLock.js)). MongoDB enforces `{ matchId: 1, seq: 1 }` **unique** ([Ball.js](file:///d:/Krikbuzz/backend/src/models/Ball.js)). `lastSeq` never resets across innings or demo match cycles.

## 4. Why are wides and no-balls handled separately?
A wide or no-ball is a real event fans must receive and replay (so it gets a new `seq`, increments `deliveryCount`, and locks the over), **but** it does not count toward the 6 legal balls required to complete an over (`legalBalls` and `currentOverLegalBalls` stay unchanged).

## 5. How is the run rate calculated?
In [scoring.js](file:///d:/Krikbuzz/backend/src/utils/scoring.js):
- `formatOvers(legalBalls)` returns `${Math.floor(legalBalls / 6)}.${legalBalls % 6}` (never decimal math).
- `calculateRunRate(totalRuns, legalBalls)` returns `legalBalls === 0 ? 0 : totalRuns / (legalBalls / 6)`. So 30 runs after 15 legal balls = `2.3` overs and `12.00` run rate.

## 6. How are late predictions rejected?
`submitPrediction` in [prediction.service.js](file:///d:/Krikbuzz/backend/src/services/prediction.service.js) runs inside the **exact same `matchLock` queue** as `processDelivery`. It re-reads authoritative `Match` state from MongoDB and checks `getPredictionTarget(match)`. Because even a wide or no-ball sets `currentOverStarted = true`, predictions for that over immediately return HTTP `409`.

## 7. How are duplicate predictions prevented?
Two layers:
1. Application check inside `matchLock`.
2. MongoDB unique compound index `{ userId: 1, matchId: 1, innings: 1, over: 1 }` ([Prediction.js](file:///d:/Krikbuzz/backend/src/models/Prediction.js)), where `innings` stores the monotonic `globalInnings` ID so repeated demo cycles never collide. Duplicate key error `11000` maps cleanly to HTTP `409`.

## 8. How are prediction points awarded only once?
`settleOverPredictions` in [prediction.service.js](file:///d:/Krikbuzz/backend/src/services/prediction.service.js) uses an atomic conditional update: `Prediction.findOneAndUpdate({ _id: pred._id, status: 'pending' }, { $set: { status: 'scored', ... } })`. A second concurrent call matches zero documents.

## 9. Why does AI commentary not block the live feed?
In [server.js](file:///d:/Krikbuzz/backend/src/server.js) (`buildDeliveryHooks`), `onBallCommitted` broadcasts the `ball` event immediately with `commentary: null, commentaryStatus: 'pending'`, and then calls `commentaryQueue.enqueue(ballDoc)` ([commentaryQueue.js](file:///d:/Krikbuzz/backend/src/services/commentaryQueue.js)). The queue runs asynchronously with bounded concurrency (`2`) and emits a separate `commentary` event keyed by `ballSeq` once ready.

## 10. How does Ask the Match prevent hallucinations?
In [ai.service.js](file:///d:/Krikbuzz/backend/src/services/ai.service.js):
1. Prompt-injection patterns and unsupported questions are caught before calling the LLM.
2. Deterministic JavaScript computes exact statistics from read-only allowlisted MongoDB queries.
3. A verified template answer is constructed in JS.
4. If the LLM is called, every numeric token in its response is validated against the numeric whitelist from the verified context; any unverified number triggers fallback to the verified template answer.

## 11. How is AI moderation implemented?
In [moderation.service.js](file:///d:/Krikbuzz/backend/src/services/moderation.service.js):
1. Stage 1: deterministic screening for obvious English, Hindi, and Hinglish abuse ([sanitize.js](file:///d:/Krikbuzz/backend/src/utils/sanitize.js)).
2. Stage 2: Groq structured JSON classification (`{ allowed, reason }`) treating message text strictly as untrusted data.
3. **Fail-closed:** if Groq is unconfigured, times out, or returns invalid JSON, the server returns HTTP `503` and never publishes unmoderated text. Flagged messages return HTTP `422`.

## 12. How does authentication work?
[auth.controller.js](file:///d:/Krikbuzz/backend/src/controllers/auth.controller.js) hashes passwords with `bcryptjs` (cost 10), forces `role: 'fan'` on public signup, and signs JWTs with `JWT_SECRET` and `JWT_EXPIRES_IN`. `User` strips `passwordHash` via `select: false` and `toJSON`/`toObject` transforms.

## 13. How are admin roles enforced?
[auth.js](file:///d:/Krikbuzz/backend/src/middleware/auth.js) verifies the Bearer JWT and re-fetches the authoritative `User` record from MongoDB on every request. [requireAdmin.js](file:///d:/Krikbuzz/backend/src/middleware/requireAdmin.js) enforces `req.user.role === 'admin'` (`403` otherwise). Admin creation uses [seedAdmin.js](file:///d:/Krikbuzz/backend/scripts/seedAdmin.js) driven strictly by environment variables.

## 14. What happens if MongoDB becomes unavailable?
- Startup fails fast before starting the simulator if MongoDB cannot connect.
- Runtime DB writes fail without advancing `lastSeq` or broadcasting uncommitted deliveries.
- API requests return safe `500` JSON errors without leaking credentials or stack traces.

## 15. What happens if the Groq API becomes unavailable?
- The live match simulator and WebSocket stream continue unaffected.
- Commentary falls back cleanly to deterministic fact-based text tagged with `commentarySource: 'fallback'`.
- Ask-the-Match returns verified deterministic template answers.
- Fan chat moderation fails closed (`503`) so unsafe content is never silently approved.

## 16. What happens if the server restarts?
- `ensureDemoMatch()` restores `matchId: 'demo'` and its persisted `lastSeq`, score, innings, and player stats from MongoDB.
- `commentaryQueue.recoverPending()` re-queues any balls still in `commentaryStatus: 'pending'`.
- Connected browser clients automatically reconnect with exponential backoff and `?since=<lastSeq>` to receive every missed ball.

## 17. What fails first when 100,000 fans connect?
*(Note: The project has been load-tested at **50 simultaneous clients** in self-test mode — it is NOT claimed to support 100,000 clients on a single node.)*
At 100,000 concurrent WebSocket connections on one process, bottlenecks hit in roughly this order:
1. **OS file descriptors & socket memory**: 100k TLS + TCP + `ws` buffers consume several GB of RAM.
2. **Reconnect storms (thundering herd)**: simultaneous reconnects after a drop hammer MongoDB with 100k replay queries at once.
3. **Single-threaded broadcast loop & outbound bandwidth**: copying even a 500-byte JSON frame 100k times per ball = 50 MB per delivery (100+ Mbps sustained just for 3s ticks) and blocks the event loop.
4. **Slow-client backpressure**: buffered outbound frames spike heap memory unless dropped quickly (we enforce a 1 MB `bufferedAmount` cap).
5. **Cloud platform connection/CPU limits**.

## 18. How would Redis and horizontal scaling improve performance?
- Deploy a **single dedicated simulator** (or Redis distributed leader lock) writing authoritatively to MongoDB and publishing committed events to **Redis pub/sub**.
- Run multiple stateless WebSocket gateway nodes (each holding e.g. 5k–10k connections behind a load balancer).
- Share chat rolling-window rate limits (Redis Lua script / sorted set) and replay caching across nodes.
- Add jittered exponential backoff + CDN/edge caching for `GET /balls?since=` to survive reconnect storms. MongoDB remains the authoritative durable store.
