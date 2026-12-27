# Krikbuzz Live — System Architecture

## A. High-Level System Architecture

```mermaid
flowchart TB
  subgraph Client["React Frontend (Vite + Tailwind CSS)"]
    Pages["Pages (Home, Login, Signup, MatchCenter, AdminDashboard)"]
    MatchCtx["MatchContext (monotonic seq state, 60-ball window, localStorage offline cache)"]
    WsHook["useWebSocket (1 connection/match, exponential backoff, gap recovery)"]
    Axios["Axios API Client (Bearer JWT, normalized errors)"]
    Pages --> MatchCtx
    MatchCtx --> WsHook
    Pages --> Axios
  end

  subgraph Backend["Node.js + Express 5 + ws Server"]
    AuthMW["JWT Auth + requireAdmin Middleware"]
    RestAPI["Express REST Routes (/api/*)"]
    Lock["matchLock (Per-Match Serialized Queue)"]
    Simulator["Ball Simulator (recursive setTimeout 3000ms) + Pure Cricket Engine"]
    PredSvc["Prediction Service + Leaderboard Aggregation"]
    ChatSvc["Chat Service + Rolling 5/10s Limiter + Moderation Service"]
    WsHub["WebSocket Hub + Safe Reconnect Replay"]
    CommQ["Async Commentary Queue (concurrency 2) + Innings Summary Service"]
    AskSvc["Ask the Match Service (deterministic stats + grounding validator)"]
    Scaling["Optional G1 Scaling Bus / Redis Pub/Sub Adapter (scalingBus.js)"]

    RestAPI --> AuthMW
    RestAPI --> Lock
    RestAPI --> PredSvc
    RestAPI --> ChatSvc
    RestAPI --> AskSvc
    Simulator --> Lock
    PredSvc --> Lock
    Lock -->|Post-Commit| WsHub
    Lock -->|Post-Commit| CommQ
    WsHub -.->|Optional multi-node adapter| Scaling
  end

  subgraph Data["Persistence & AI Provider"]
    Mongo[("MongoDB Atlas\n(ACID Transactions + Unique Indexes)")]
    Groq["Groq Chat Completions API"]
    Redis[("Redis Pub/Sub\n(Optional G1 Adapter Only)")]
  end

  Axios -->|HTTPS / REST| RestAPI
  WsHook <-->|WSS / WS| WsHub
  AuthMW <--> Mongo
  Lock <--> Mongo
  PredSvc <--> Mongo
  ChatSvc <--> Mongo
  AskSvc <--> Mongo
  CommQ --> Groq
  AskSvc --> Groq
  ChatSvc --> Groq
  Scaling -.-> Redis
```

> **Note on Redis (G1):** A Redis-compatible pub/sub bridge and distributed leader-lock abstraction live in [backend/src/services/scalingBus.js](backend/src/services/scalingBus.js) and pass unit tests, while the active server entrypoint ([backend/src/server.js](backend/src/server.js)) currently runs in single-instance mode without wiring a live Redis client.

---

## B. Database Data Model

```mermaid
erDiagram
  USER {
    ObjectId _id PK
    string name
    string email UK
    string passwordHash
    string role
    date createdAt
    date updatedAt
  }

  MATCH {
    ObjectId _id PK
    string matchId UK
    string title
    string status
    number oversLimit
    number matchCycle
    number currentInnings
    number globalInnings
    string battingTeam
    string bowlingTeam
    number target
    number runs
    number wickets
    number legalBalls
    number currentOver
    boolean currentOverStarted
    number lastSeq
    string striker
    string nonStriker
    string currentBowler
  }

  BALL {
    ObjectId _id PK
    string matchId FK
    number matchCycle
    number seq
    number innings
    number globalInnings
    number over
    number ballInOver
    number deliveryNumber
    number batterRuns
    number extraRuns
    number totalRuns
    string extraType
    boolean isLegal
    boolean isWicket
    string commentary
    string commentaryStatus
    string commentarySource
    date committedAt
  }

  PREDICTION {
    ObjectId _id PK
    ObjectId userId FK
    string userName
    string matchId FK
    number innings
    number displayInnings
    number matchCycle
    number over
    string bucket
    string status
    number points
    number actualRuns
    string actualBucket
    date scoredAt
  }

  CHATMESSAGE {
    ObjectId _id PK
    string matchId FK
    ObjectId userId FK
    string userName
    string text
    string moderationStatus
    string moderationSource
    date createdAt
  }

  USER ||--o{ PREDICTION : "submits"
  USER ||--o{ CHATMESSAGE : "posts"
  MATCH ||--o{ BALL : "contains"
  MATCH ||--o{ PREDICTION : "scopes"
  MATCH ||--o{ CHATMESSAGE : "scopes"
```

### Key Relationships, Indexes & Uniqueness Constraints

- **`User` (`users`):** Unique `{ email: 1 }` with lowercase trimming. `passwordHash` uses `select: false` and is stripped in `toJSON` / `toObject`. Default `role` is `'fan'`; public signup ignores any client-supplied role.
- **`Match` (`matches`):** Unique `{ matchId: 1 }` supporting the literal string `'demo'` (not an ObjectId). Maintains `lastSeq` monotonically across innings and demo match cycles, plus `globalInnings` (incremented every innings across cycles) and `currentOverStarted` for atomic prediction locking.
- **`Ball` (`balls`):**
  - Unique compound index `{ matchId: 1, seq: 1 }` guarantees strictly increasing, duplicate-free delivery numbers.
  - `{ matchId: 1, globalInnings: 1, over: 1 }` supports over totals and Ask-the-Match queries.
  - `{ commentaryStatus: 1, createdAt: 1 }` allows pending AI commentary recovery after restarts.
- **`Prediction` (`predictions`):**
  - Unique compound index `{ userId: 1, matchId: 1, innings: 1, over: 1 }` prevents duplicate submissions even under concurrent requests. Here `innings` stores `match.globalInnings` (unique across repeated demo cycles) while `displayInnings` stores `1` or `2` for UI display.
  - `{ matchId: 1, status: 1, innings: 1, over: 1 }` and `{ matchId: 1, status: 1, userId: 1 }` accelerate settlement and leaderboard aggregation.
- **`ChatMessage` (`chatmessages`):** Stores only approved messages (`moderationStatus: 'approved'`). Index `{ matchId: 1, createdAt: -1 }` serves bounded match chat history efficiently.

---

## C. Application Data Flows

### 1. Ball Generation, Persistence & WebSocket Broadcasting
1. `simulator.js` triggers `processDelivery('demo')` via recursive `setTimeout` (never overlapping `setInterval`). Admin `POST /api/matches/:id/simulate` invokes the exact same function.
2. `matchLock.runExclusive(matchId, ...)` acquires a per-match FIFO promise lock.
3. `cricketEngine.applyDelivery(matchDoc, outcome)` computes the next `seq`, updates legal vs. delivery counters, flips `currentOverStarted = true` on the first delivery (even a wide or no-ball), and resolves over/innings/cycle transitions.
4. `match.service.js` commits both the new `Ball` document and updated `Match` document inside a MongoDB Atlas transaction (`session.withTransaction`).
5. Strictly after the transaction commits, `server.js` broadcasts the `ball` JSON event (including `broadcastAt` and compact `liveState`) **once** through `wsHub.broadcast`, then enqueues asynchronous commentary generation.

### 2. WebSocket Disconnection & Ordered Replay
1. On `ws://host/ws?matchId=demo&since=N`, [hub.js](backend/src/websocket/hub.js) validates `matchId` and `since`, registers the socket in `mode = 'replay'` with a bounded `ballBuffer`, and calls `executeSafeReplay` in [replay.js](backend/src/websocket/replay.js).
2. The server reads `highWaterMark = match.lastSeq` from MongoDB and queries stored balls with `since < seq <= highWaterMark` sorted ascending.
3. Historical deliveries are sent in order while any concurrent live commits enter `ballBuffer`.
4. Once historical frames finish, `ballBuffer` is deduplicated (`seq <= lastSentBallSeq`), sorted, and drained synchronously before flipping `client.mode = 'live'` in the same event-loop turn (no `await` gap).
5. On the client, `useWebSocket.js` reconnects with exponential backoff (`1s` to `15s`), drops duplicate `seq`, and calls `GET /api/matches/:id/balls?since=` if a sequence gap is ever detected.

### 3. Prediction Submission, Locking & Scoring
1. `POST /api/matches/:id/predictions` acquires the same `matchLock` used by delivery processing.
2. Server validates `match.status === 'live'`, active `innings === match.currentInnings`, and `over === getPredictionTarget(match).over`. Any over whose first delivery (including a wide or no-ball) has begun is rejected with `409`.
3. Unique index `{ userId, matchId, innings, over }` rejects concurrent duplicate requests with `409`.
4. When the 6th legal ball completes an over, `settleOverPredictions` settles each pending prediction atomically via `Prediction.findOneAndUpdate({ _id, status: 'pending' }, ...)` awarding `10` (exact bucket), `3` (adjacent), or `0` (miss) points.
5. If an innings terminates mid-over (all out or target chased), `voidUnfinishedOverPredictions` marks pending predictions on that incomplete over as `'void'` rather than scoring incomplete data.

### 4. Leaderboard Calculation
`getLeaderboard(matchId)` runs a MongoDB aggregation pipeline over `Prediction` documents with `{ matchId, status: 'scored' }`, summing `points` and exact matches per user and sorting deterministically by `totalPoints DESC`, `correctPredictions DESC`, `totalScoredPredictions ASC`, `userName ASC`, and `_id ASC`. Updated leaderboards broadcast automatically after over settlement.

### 5. Fan Chat Moderation
1. Authenticated users pass through `chatRateLimiter` (`createRollingWindowLimiter`: max 5 attempts per rolling 10s window; 6th returns `429`).
2. `sanitize.js` strips HTML tags/control characters and screens obvious English, Hindi, and Hinglish profanity deterministically.
3. `moderation.service.js` sends untrusted text JSON to Groq expecting `{ allowed, reason }`. Flagged messages return `422` and are never persisted or broadcast. If Groq fails or returns invalid JSON, moderation fails closed with `503`.

### 6. Asynchronous AI Commentary
`onBallCommitted` immediately broadcasts the `ball` with `commentaryStatus: 'pending'` and enqueues the ball in `commentaryQueue.js` (concurrency `2`). When Groq succeeds, `Ball` is updated with `commentarySource: 'ai'` and a `commentary` WebSocket event (`ballSeq`) updates the frontend card in place. When Groq is unavailable or rate-limited (`429`), `groqClient.js` fails fast after cooldown/bounded retries and stores a deterministic fact-based line with `commentarySource: 'fallback'`.

### 7. Grounded AI Question Answering
`askMatch` in [ai.service.js](backend/src/services/ai.service.js) filters prompt-injection attempts and unsupported general-knowledge questions first, computes exact match statistics in JavaScript from read-only allowlisted `Match` and `Ball` queries, constructs a verified template answer, and passes only verified facts to Groq. Every numeric token in the LLM output is checked against the verified numbers in context; if any unverified number appears or Groq fails, the verified deterministic template is returned.

---

## D. Architectural Decisions & Trade-Offs

| Decision | Reason | Trade-Off |
|---|---|---|
| MongoDB + Mongoose vs. SQL | Match documents embed batting/bowling stats and recent balls cleanly in one atomic document update alongside append-only `Ball` logs. | Requires explicit compound indexes and Atlas replica-set transactions to enforce cross-document uniqueness and atomicity. |
| Native `ws` vs. Polling or Socket.IO | Assessment contract specifies a standard `WS /ws?matchId=<id>&since=<seq>` endpoint; `ws` avoids Socket.IO protocol overhead and stays lightweight. | Custom room management, heartbeat ping/pong, and reconnect replay must be implemented manually in `hub.js` and `replay.js`. |
| JWT Auth + DB Role Lookup | Stateless client storage across reloads while `requireAuth` re-reads authoritative user roles from MongoDB so demotions take effect immediately. | One indexed primary-key user lookup per authenticated HTTP request instead of pure stateless claims. |
| Persistent Monotonic `seq` & `globalInnings` | Keeping `seq` and `globalInnings` strictly increasing across demo match cycles prevents replay collisions and prediction index conflicts. | UI displays `displayInnings` (`1` or `2`) separately while database keys track `globalInnings`. |
| MongoDB Transactions + Unique Indexes | Atlas replica-set transactions update `Match` and insert `Ball` atomically, while unique indexes serve as a final invariant guard. | Slight per-ball write latency (~190 ms cross-region to Atlas) compared to unacknowledged in-memory state. |
| Single-Instance `matchLock` + `setTimeout` Simulator | Eliminates concurrent tick overlap and prediction/delivery race conditions with zero external coordinator dependencies. | Limits horizontal multi-node write scaling until a distributed lock + Redis pub/sub coordinator (G1) is wired into `server.js`. |
| Asynchronous AI Commentary Queue | Keeps slow or failing LLM API calls completely off the 3-second ball commit and WebSocket broadcast critical path. | Commentary briefly displays a pending spinner (~0.5–1.5s) before updating in place via `commentary` events. |
| Deterministic JS Stats for Ask-the-Match | Prevents arithmetic hallucinations by computing runs, overs, top scorers, and boundaries in JavaScript before invoking the LLM. | Only pre-supported statistical intents are answered; open-ended trivia questions are intentionally refused. |
| Optional Redis Pub/Sub Adapter (G1) | `scalingBus.js` decouples event fan-out and leader locking so multiple WebSocket nodes can share committed events while MongoDB remains authoritative. | Adds operational infrastructure (Redis) if enabled; currently implemented as a standalone adapter module awaiting live Redis wiring in `server.js`. |

---

## E. Scalability & Failure Handling

- **50 Simultaneous Clients (Tested):** Live load test against the running Atlas-backed server connected **50 clients**, delivered **200/200 messages** with **0 missing**, **0 duplicate**, **0 out-of-order**, **5.47 ms average / 14 ms max** server fan-out latency, and **3/3 exact reconnect replay in 150 ms**. Single-serialization per broadcast (`JSON.stringify` called once in `hub.js`) keeps CPU overhead low.
- **100,000 Concurrent Users (Theoretical Bottlenecks — Not Load-Tested):** A single Node.js process cannot sustain 100k sockets due to per-socket TCP/TLS memory, OS file-descriptor limits, single-threaded outbound frame copy bandwidth, slow-client buffer growth, and MongoDB reconnect storms when thousands of clients query `/balls?since=` simultaneously.
- **How Redis Horizontal Scaling Helps:** Deploy one leader-locked simulator writing to MongoDB, publish committed events via Redis pub/sub to multiple stateless WebSocket gateway nodes, share rate-limit counters in Redis, and serve reconnect replay caches while keeping MongoDB authoritative.
- **Disconnected Client Recovery:** `useWebSocket.js` buffers cursor progress, reconnects with exponential backoff, receives server-side high-water-mark replay before live transition, and falls back to `GET /api/matches/:id/balls?since=` on any sequence gap.
- **Database & AI Failures:** If MongoDB fails at startup, the server exits before launching the simulator; failed writes never advance `lastSeq` or broadcast. If Groq times out or hits `429` rate limits, `groqClient.js` applies a 60s cooldown circuit-breaker: commentary uses deterministic fallback (`source: 'fallback'`), Ask-the-Match uses verified templates, and chat moderation fails closed (`503`) so unmoderated text is never published.
- **Duplicate & State Inconsistency Prevention:** `matchLock` serializes state transitions, MongoDB unique indexes enforce uniqueness at storage level, `hub.js` deduplicates by `seq`, and `MatchContext.jsx` ignores stale REST responses whose `lastSeq < localLastSeq`.
