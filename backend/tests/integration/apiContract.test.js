import jwt from 'jsonwebtoken';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { createAuthMiddleware } from '../../src/middleware/auth.js';
import { Ball } from '../../src/models/Ball.js';
import { Match } from '../../src/models/Match.js';
import { Prediction } from '../../src/models/Prediction.js';
import { User } from '../../src/models/User.js';

const SECRET = 'contract-test-secret-key-minimum-32-chars!!';

describe('Section 7 — Mandatory API Contract Verification', () => {
  it('verifies exact paths, param validation, and mandatory JSON response shapes', async () => {
    const fanToken = jwt.sign({ sub: 'fan-1' }, SECRET, { expiresIn: '1h' });
    const adminToken = jwt.sign({ sub: 'admin-1' }, SECRET, { expiresIn: '1h' });

    const authMiddleware = createAuthMiddleware({
      jwtSecret: SECRET,
      getUserById: async (id) => {
        if (id === 'fan-1') return { id: 'fan-1', name: 'Fan', email: 'f@x.com', role: 'fan' };
        if (id === 'admin-1') return { id: 'admin-1', name: 'Admin', email: 'a@x.com', role: 'admin' };
        return null;
      },
    });

    const mockChatService = {
      postMessage: vi.fn(async ({ rawText }) => ({
        accepted: true,
        message: { id: 'chat-1', matchId: 'demo', userName: 'Fan', text: rawText, createdAt: new Date() },
      })),
      getRecentMessages: vi.fn().mockResolvedValue([]),
    };

    const mockAiService = {
      askMatch: vi.fn().mockResolvedValue({ answer: 'Mumbai Mavericks are 10/0 in 1.0 overs.' }),
    };

    const app = createApp({
      authMiddleware,
      chatService: mockChatService,
      aiService: mockAiService,
    });

    // 1. GET /api/health -> {"status":"ok"}
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body).toEqual({ status: 'ok' });

    // 2. Reject invalid matchId parameter cleanly (NoSQL / malformed id protection)
    const badMatch = await request(app).get('/api/matches/$invalid/balls');
    expect(badMatch.status).toBe(400);

    // 3. POST /api/auth/signup & login validation error handling -> 400
    const badSignup = await request(app).post('/api/auth/signup').send({ email: 'bad' });
    expect(badSignup.status).toBe(400);
    const badLogin = await request(app).post('/api/auth/login').send({ email: 'bad' });
    expect(badLogin.status).toBe(400);

    // 4. GET /api/matches & GET /api/matches/:id/balls?since=<seq> -> {"balls":[]}
    const matchFindSpy = vi.spyOn(Match, 'find').mockReturnValue({
      sort: () => ({
        lean: async () => [
          {
            matchId: 'demo',
            title: 'Mumbai Mavericks vs Delhi Titans',
            teamA: { name: 'Mumbai Mavericks', shortName: 'MM' },
            teamB: { name: 'Delhi Titans', shortName: 'DT' },
            status: 'live',
            oversLimit: 10,
            matchCycle: 1,
            currentInnings: 1,
            globalInnings: 1,
            battingTeam: 'Mumbai Mavericks',
            bowlingTeam: 'Delhi Titans',
            target: null,
            runs: 0,
            wickets: 0,
            legalBalls: 0,
            deliveryCount: 0,
            currentOver: 1,
            currentOverLegalBalls: 0,
            currentOverRuns: 0,
            currentOverStarted: false,
            lastSeq: 0,
            striker: 'Arjun Sharma',
            nonStriker: 'Vikram Rao',
            currentBowler: 'Manav Arora',
            battingStats: [],
            bowlingStats: [],
            recentBalls: [],
            previousInnings: [],
            lastResult: null,
          },
        ],
      }),
    });
    const matchExistsSpy = vi.spyOn(Match, 'exists').mockResolvedValue({ _id: '1' });
    const ballFindSpy = vi.spyOn(Ball, 'find').mockReturnValue({
      sort: () => ({
        lean: async () => [],
      }),
    });
    const predAggSpy = vi.spyOn(Prediction, 'aggregate').mockResolvedValue([]);

    try {
      const matchesRes = await request(app).get('/api/matches');
      expect(matchesRes.status).toBe(200);
      expect(matchesRes.body.matches[0].matchId).toBe('demo');

      const ballsRes = await request(app).get('/api/matches/demo/balls?since=0');
      expect(ballsRes.status).toBe(200);
      expect(ballsRes.body).toEqual({ balls: [] });

      // 5. GET /api/matches/:id/leaderboard
      const lbRes = await request(app).get('/api/matches/demo/leaderboard');
      expect(lbRes.status).toBe(200);
      expect(lbRes.body).toEqual({ leaderboard: [] });

      // 6. POST /api/matches/:id/predictions rejects invalid bucket -> 400
      const badPred = await request(app)
        .post('/api/matches/demo/predictions')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({ innings: 1, over: 1, bucket: 'invalid' });
      expect(badPred.status).toBe(400);

      // 7. POST /api/matches/:id/chat -> 201
      const chatRes = await request(app)
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({ text: 'Great match!' });
      expect(chatRes.status).toBe(201);
      expect(chatRes.body.message).toBeDefined();

      // 8. POST /api/matches/:id/ask -> {"answer": "..."}
      const askRes = await request(app)
        .post('/api/matches/demo/ask')
        .send({ question: 'What is the current score?' });
      expect(askRes.status).toBe(200);
      expect(askRes.body).toHaveProperty('answer');

      // 9. POST /api/matches/:id/simulate rejects fan (403) and invalid outcome (400 for admin)
      const simFan = await request(app)
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({});
      expect(simFan.status).toBe(403);

      const simBadOutcome = await request(app)
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ outcome: 'superover' });
      expect(simBadOutcome.status).toBe(400);

      // Unused User spy check prevents accidental model warning
      expect(User.modelName).toBe('User');
    } finally {
      matchFindSpy.mockRestore();
      matchExistsSpy.mockRestore();
      ballFindSpy.mockRestore();
      predAggSpy.mockRestore();
    }
  });
});
