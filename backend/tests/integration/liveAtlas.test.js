import http from 'node:http';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { createApp } from '../../src/app.js';
import { connectDB, disconnectDB, supportsTransactions } from '../../src/config/db.js';
import { env } from '../../src/config/env.js';
import { Ball, ChatMessage, Match, Prediction, User } from '../../src/models/index.js';
import { buildDeliveryHooks } from '../../src/server.js';
import { ensureDemoMatch } from '../../src/services/match.service.js';
import { settleOverPredictions } from '../../src/services/prediction.service.js';
import { createMatchWsHub } from '../../src/websocket/hub.js';

function deriveIsolatedTestUri(uri) {
  if (!uri) return '';
  const url = new URL(uri);
  url.pathname = '/krikbuzz_live_test';
  return url.toString();
}

const TEST_DB_URI = deriveIsolatedTestUri(env.MONGODB_URI);
const hasLiveUri = Boolean(TEST_DB_URI);

describe.skipIf(!hasLiveUri)('Live MongoDB Atlas End-to-End Integration (isolated krikbuzz_live_test)', () => {
  let app;
  let server;
  let wsHub;
  let port;
  let fanToken;
  let fan2Token;
  let adminToken;
  let fanUserId;

  const mockCommentaryQueue = {
    enqueue: () => true,
    getStats: () => ({ queued: 0, active: 0, processedAI: 0, fallbackCount: 0, failedCount: 0 }),
  };

  beforeAll(async () => {
    await connectDB(TEST_DB_URI);
    // Clean only the isolated test DB
    await mongoose.connection.db.dropDatabase();
    await Promise.all([
      User.syncIndexes(),
      Match.syncIndexes(),
      Ball.syncIndexes(),
      Prediction.syncIndexes(),
      ChatMessage.syncIndexes(),
    ]);

    await ensureDemoMatch({ oversLimit: 2 });

    let deliveryHooks = {};
    app = createApp({
      allowedOrigins: ['http://localhost:5173'],
      getDeliveryHooks: () => deliveryHooks,
      broadcast: (matchId, event) => wsHub?.broadcast(matchId, event),
      getSimulatorStatus: () => ({ running: false }),
      getWsStats: () => wsHub?.getStats() ?? { totalConnections: 0, matches: {} },
      getCommentaryStats: () => mockCommentaryQueue.getStats(),
    });

    server = http.createServer(app);
    wsHub = createMatchWsHub({ server, path: '/ws' });
    deliveryHooks = buildDeliveryHooks({ wsHub, commentaryQueue: mockCommentaryQueue });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    port = server.address().port;

    // Seed isolated admin account directly inside krikbuzz_live_test
    const adminHash = await bcrypt.hash('TestAdminPass123!', 10);
    await User.create({
      name: 'Test Admin',
      email: 'admin-test@krikbuzz.local',
      passwordHash: adminHash,
      role: 'admin',
    });
  }, 30_000);

  afterAll(async () => {
    wsHub?.close();
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === 'krikbuzz_live_test') {
      await mongoose.connection.db.dropDatabase();
    }
    await disconnectDB();
  }, 30_000);

  it('confirms Atlas replica set transactions are enabled on krikbuzz_live_test', () => {
    expect(mongoose.connection.name).toBe('krikbuzz_live_test');
    expect(supportsTransactions()).toBe(true);
  });

  it('M1: signup ignores role="admin", prevents duplicate email, login & RBAC work', async () => {
    const signup1 = await request(app).post('/api/auth/signup').send({
      name: 'Fan One',
      email: 'fan1@krikbuzz.local',
      password: 'StrongPassword123',
      role: 'admin', // MUST be ignored!
    });
    expect(signup1.status).toBe(201);
    expect(signup1.body.token).toBeTruthy();
    expect(signup1.body.user.role).toBe('fan');
    expect(signup1.body.user.passwordHash).toBeUndefined();
    fanToken = signup1.body.token;
    fanUserId = signup1.body.user.id;

    // Duplicate email -> 409
    const dup = await request(app).post('/api/auth/signup').send({
      name: 'Fan Dup',
      email: 'FAN1@krikbuzz.local',
      password: 'StrongPassword123',
    });
    expect(dup.status).toBe(409);

    // Second fan
    const signup2 = await request(app).post('/api/auth/signup').send({
      name: 'Fan Two',
      email: 'fan2@krikbuzz.local',
      password: 'StrongPassword123',
    });
    expect(signup2.status).toBe(201);
    fan2Token = signup2.body.token;

    // Invalid login -> 401
    const badLogin = await request(app).post('/api/auth/login').send({
      email: 'fan1@krikbuzz.local',
      password: 'WrongPassword',
    });
    expect(badLogin.status).toBe(401);

    // Admin login -> 200
    const adminLogin = await request(app).post('/api/auth/login').send({
      email: 'admin-test@krikbuzz.local',
      password: 'TestAdminPass123!',
    });
    expect(adminLogin.status).toBe(200);
    expect(adminLogin.body.user.role).toBe('admin');
    adminToken = adminLogin.body.token;

    // Fan rejected on admin endpoints -> 403
    const fanSim = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({});
    expect(fanSim.status).toBe(403);
  });

  it('M4: accepts prediction before over, blocks concurrent duplicates, locks after wide, settles idempotently', async () => {
    // Concurrent duplicate submission by Fan One for Innings 1, Over 1 -> exactly ONE 201 and ONE 409
    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/matches/demo/predictions')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({ innings: 1, over: 1, bucket: '6-10' }),
      request(app)
        .post('/api/matches/demo/predictions')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({ innings: 1, over: 1, bucket: '0-5' }),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([201, 409]);

    // First delivery is a WIDE -> must lock Over 1 immediately without increasing legalBalls!
    const wideRes = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ outcome: 'wide' });
    expect(wideRes.status).toBe(200);
    expect(wideRes.body.ball.seq).toBe(1);
    expect(wideRes.body.ball.extraType).toBe('wide');
    expect(wideRes.body.ball.score.legalBalls).toBe(0);

    // Late prediction by Fan Two for Over 1 after the wide -> MUST be rejected (409)!
    const lateRes = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan2Token}`)
      .send({ innings: 1, over: 1, bucket: '6-10' });
    expect(lateRes.status).toBe(409);

    // Fan Two predicts Over 2 (allowed while Over 1 is active) -> 201
    const ov2Res = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan2Token}`)
      .send({ innings: 1, over: 2, bucket: '0-5' });
    expect(ov2Res.status).toBe(201);

    // Complete Over 1 with 6 legal deliveries: 1 four + 5 dots = 1(wd) + 4 = 5 runs (bucket 0-5!)
    // Since Fan One predicted either 6-10 (3 pts) or 0-5 (10 pts), both award exact/adjacent points!
    await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ outcome: 'four' });
    for (let i = 0; i < 5; i++) {
      await request(app)
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ outcome: 'dot' });
    }

    // Attempt double-settlement idempotency check!
    const doubleSettle = await settleOverPredictions({
      matchId: 'demo',
      globalInnings: 1,
      over: 1,
      overRuns: 5,
    });
    expect(doubleSettle).toHaveLength(0);

    // Verify leaderboard reflects persisted Atlas scored predictions
    const lb = await request(app).get('/api/matches/demo/leaderboard');
    expect(lb.status).toBe(200);
    expect(lb.body.leaderboard).toHaveLength(1);
    expect(lb.body.leaderboard[0].userId).toBe(fanUserId);
    expect(lb.body.leaderboard[0].rank).toBe(1);
    expect([3, 10]).toContain(lb.body.leaderboard[0].totalPoints);
  });

  it('M2/M3/M6: REST replay, grounded Ask-the-Match, and real Atlas WebSocket replay match exactly', async () => {
    // 7 balls committed so far (1 wide + 1 four + 5 dots)
    const ballsRes = await request(app).get('/api/matches/demo/balls?since=2');
    expect(ballsRes.status).toBe(200);
    expect(ballsRes.body.balls.map((b) => b.seq)).toEqual([3, 4, 5, 6, 7]);

    const matchRes = await request(app).get('/api/matches/demo');
    expect(matchRes.status).toBe(200);
    expect(matchRes.body.match.runs).toBe(5);
    expect(matchRes.body.match.overs).toBe('1.0');
    expect(matchRes.body.match.lastSeq).toBe(7);

    // Grounded Ask-the-Match (no Groq key -> verified deterministic template from Atlas data)
    const askRes = await request(app)
      .post('/api/matches/demo/ask')
      .send({ question: 'What is the current score?' });
    expect(askRes.status).toBe(200);
    expect(askRes.body.answer).toContain('5/0');
    expect(askRes.body.answer).toContain('1.0');

    // WebSocket replay from since=3 MUST deliver [4, 5, 6, 7] in strict ascending order
    const replayed = await new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=3`);
      const seqs = [];
      const timer = setTimeout(() => {
        ws.close();
        reject(new Error(`Timed out waiting for replay; received ${JSON.stringify(seqs)}`));
      }, 5000);

      ws.on('message', (data) => {
        const evt = JSON.parse(data.toString());
        if (evt.type === 'ball') {
          seqs.push(evt.seq);
          if (seqs.length === 4) {
            clearTimeout(timer);
            ws.close();
            resolve(seqs);
          }
        }
      });
      ws.on('error', reject);
    });
    expect(replayed).toEqual([4, 5, 6, 7]);
  });

  it('M3: 50 simultaneous WebSocket clients receive live Atlas delivery with 0 loss & <1000ms latency', async () => {
    const clients = [];
    const receivedSeqs = [];

    await new Promise((resolve, reject) => {
      let opened = 0;
      for (let i = 0; i < 50; i++) {
        const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=7`);
        clients.push(ws);
        ws.on('open', () => {
          opened += 1;
          if (opened === 50) resolve();
        });
        ws.on('message', (raw) => {
          const recvAt = Date.now();
          const evt = JSON.parse(raw.toString());
          if (evt.type === 'ball' && evt.seq === 8) {
            receivedSeqs.push(recvAt - Date.parse(evt.committedAt));
          }
        });
        ws.on('error', reject);
      }
    });

    // Trigger ball #8 through Express -> matchLock -> Atlas transaction -> WS hub broadcast!
    const simRes = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ outcome: 'six' });
    expect(simRes.status).toBe(200);
    expect(simRes.body.ball.seq).toBe(8);

    await new Promise((resolve, reject) => {
      const start = Date.now();
      const iv = setInterval(() => {
        if (receivedSeqs.length === 50) {
          clearInterval(iv);
          resolve();
        } else if (Date.now() - start > 3000) {
          clearInterval(iv);
          reject(new Error(`Only ${receivedSeqs.length}/50 clients received seq 8`));
        }
      }, 15);
    });

    const maxLatency = Math.max(...receivedSeqs);
    expect(receivedSeqs).toHaveLength(50);
    expect(maxLatency).toBeLessThan(1000);

    for (const ws of clients) ws.close();
  });
});
