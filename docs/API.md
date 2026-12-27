# Krikbuzz Live — API & WebSocket Contract

## Mandatory REST API Routes

### 1. Health Check
- `GET /api/health` (public)
- Response `200`:
```json
{ "status": "ok" }
```

### 2. Authentication
- `POST /api/auth/signup` (public, rate-limited)
  - Body: `{ "name": "Cricket Fan", "email": "fan@example.com", "password": "StrongPassword123" }`
  - Note: Any `role` field in body is ignored; role is always `"fan"`.
  - Response `201`:
  ```json
  {
    "token": "JWT_TOKEN",
    "user": { "id": "...", "name": "Cricket Fan", "email": "fan@example.com", "role": "fan" }
  }
  ```
  - Errors: `400` validation error, `409` duplicate email, `429` rate limit.

- `POST /api/auth/login` (public, rate-limited)
  - Body: `{ "email": "fan@example.com", "password": "StrongPassword123" }`
  - Response `200`: Same `{ token, user }` shape as signup.
  - Errors: `400` validation error, `401` invalid credentials, `429` rate limit.

### 3. Matches & Deliveries
- `GET /api/matches` (public)
  - Returns match list including always-live `demo` match with current score, overs, runRate, status, and eligible prediction target.

- `GET /api/matches/:id` (public, additional)
  - Returns detailed match snapshot including eligible prediction over, locking state, recent balls, striker/nonStriker/bowler, and target/required run rate.

- `GET /api/matches/:id/scorecard` (public, additional)
  - Returns full batting and bowling tables for current and previous innings.

- `GET /api/matches/:id/balls?since=0` (public)
  - Returns **every** stored ball where `seq > since`, sorted ascending by `seq` (no silent truncation).
  - Response `200`:
  ```json
  { "balls": [] }
  ```

### 4. Admin Simulation
- `POST /api/matches/:id/simulate` (auth + `admin` role required)
  - Optional body: `{ "outcome": "four" | "six" | "wicket" | "wide" | "noball" | "dot" | "single" | "double" | "triple" }` (if omitted, generates realistic random outcome).
  - Uses the exact same serialized match lock and cricket engine as the auto simulator.
  - Response `200`: `{ "ball": { ... }, "match": { ... } }`
  - Errors: `401` unauthenticated, `403` non-admin, `404` unknown match.

### 5. Predictions & Leaderboard
- `POST /api/matches/:id/predictions` (auth required)
  - Body: `{ "innings": 1, "over": 2, "bucket": "6-10" }`
  - Valid buckets: `"0-5"`, `"6-10"`, `"11+"`
  - Uses 1-based over numbering. Accepts upcoming eligible over before its first delivery (including wides/no-balls).
  - Response `201`: `{ "prediction": { ... } }`
  - Errors: `400` invalid input/ineligible over/inactive innings, `401` unauthenticated, `409` duplicate prediction or over already locked.

- `GET /api/matches/:id/predictions/me` (auth required, additional)
  - Returns authenticated user's predictions and results for the match.

- `GET /api/matches/:id/leaderboard` (public)
  - Returns deterministic ranked leaderboard computed from persisted scored predictions:
  ```json
  {
    "leaderboard": [
      {
        "rank": 1,
        "userId": "...",
        "userName": "...",
        "totalPoints": 23,
        "correctPredictions": 2,
        "totalScoredPredictions": 3
      }
    ]
  }
  ```

### 6. Moderated Fan Chat
- `POST /api/matches/:id/chat` (auth required)
  - Rate limit: 5 attempts per user per rolling 10-second window (6th returns `429`).
  - Body: `{ "text": "What an amazing boundary!" }`
  - Response `201`: `{ "message": { ... } }`
  - Errors: `400` empty/too long, `401` unauthenticated, `422` abusive/rejected content (`{ "allowed": false, "reason": "..." }`), `429` rate limit exceeded, `503` moderation service temporarily unavailable (fail-closed).

- `GET /api/matches/:id/chat?limit=50` (public, additional)
  - Returns bounded recent approved chat history sorted chronologically.

### 7. Grounded AI Assistant
- `POST /api/matches/:id/ask` (public, rate-limited)
  - Body: `{ "question": "Who is the top scorer?" }`
  - Response `200`:
  ```json
  { "answer": "Arjun Sharma is the top scorer with 42 runs." }
  ```
  - Insufficient data response:
  ```json
  { "answer": "I don't have enough match data to answer that question." }
  ```

### 8. Admin Status (additional)
- `GET /api/admin/status` (auth + `admin` role required)
  - Returns simulator status, connected WS client count, commentary queue metrics, and active match summary.

## WebSocket Contract

- URL: `ws://localhost:5000/ws?matchId=demo&since=0`
- Auth: Not required for read-only match streaming.
- Parameters:
  - `matchId`: required (defaults to `'demo'` if omitted? Strict validation: reject invalid characters or unknown matchId with close code `1008`).
  - `since`: non-negative integer (default `0`).

### Event Types
1. `ball` — committed delivery (sent immediately, never waits for AI commentary):
```json
{
  "type": "ball",
  "seq": 42,
  "matchId": "demo",
  "matchCycle": 1,
  "innings": 1,
  "globalInnings": 1,
  "over": 6,
  "ballInOver": 3,
  "deliveryNumber": 3,
  "batter": "Arjun Sharma",
  "nonStriker": "Vikram Rao",
  "bowler": "Rahul Verma",
  "batterRuns": 4,
  "extraRuns": 0,
  "totalRuns": 4,
  "extraType": null,
  "isLegal": true,
  "isWicket": false,
  "dismissalType": null,
  "score": { "runs": 67, "wickets": 2, "overs": "5.3", "legalBalls": 33, "runRate": 12.18 },
  "commentary": null,
  "commentaryStatus": "pending",
  "commentarySource": null,
  "committedAt": "2026-12-26T10:00:00.000Z"
}
```
2. `commentary` — async update linked via `ballSeq` (never creates a new ball `seq`):
```json
{ "type": "commentary", "matchId": "demo", "ballSeq": 42, "text": "...", "status": "completed", "source": "ai" }
```
3. `prediction_result` — settled prediction notification for an over.
4. `leaderboard` — updated leaderboard snapshot after settlement.
5. `chat` — newly approved fan chat message.
6. `innings_summary` — completed innings recap with verified highlights.
7. `match_cycle` — emitted when a completed demo match starts a new cycle (while `seq` keeps increasing).
