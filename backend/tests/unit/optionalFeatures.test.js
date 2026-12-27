import { describe, expect, it, vi } from 'vitest';
import {
  buildDeterministicInningsHighlights,
  createInningsSummaryService,
} from '../../src/services/inningsSummary.service.js';
import {
  createEventBus,
  createLeaderLock,
  createRedisPubSubBridge,
} from '../../src/services/scalingBus.js';

const sampleInnings = {
  matchCycle: 1,
  innings: 1,
  globalInnings: 1,
  battingTeam: 'Mumbai Mavericks',
  bowlingTeam: 'Delhi Titans',
  runs: 94,
  wickets: 4,
  legalBalls: 60,
  overs: '10.0',
  runRate: 9.4,
  result: null,
  battingStats: [
    { name: 'Arjun Sharma', runs: 48, balls: 26, fours: 6, sixes: 2 },
    { name: 'Vikram Rao', runs: 22, balls: 18, fours: 2, sixes: 0 },
  ],
  bowlingStats: [
    { name: 'Rahul Verma', legalBalls: 18, runsConceded: 24, wickets: 3 },
    { name: 'Yash Gupta', legalBalls: 12, runsConceded: 16, wickets: 1 },
  ],
};

describe('Phase 13 — G2 AI Innings Summary & G1 Horizontal Scaling', () => {
  it('builds exactly 3 deterministic factual highlights from stored innings stats', () => {
    const highlights = buildDeterministicInningsHighlights(sampleInnings);
    expect(highlights).toHaveLength(3);
    expect(highlights[0]).toContain('Arjun Sharma');
    expect(highlights[0]).toContain('48');
    expect(highlights[1]).toContain('Rahul Verma');
    expect(highlights[1]).toContain('3');
    expect(highlights[2]).toContain('94/4');
  });

  it('rejects hallucinated numbers in AI innings summary and falls back to verified highlights', async () => {
    const hallucinatingGroq = {
      isConfigured: () => true,
      chatCompletion: vi.fn().mockResolvedValue(
        JSON.stringify({
          highlights: [
            'Arjun Sharma smashed 150 runs.', // 150 is fabricated!
            'Rahul Verma took 3 wickets.',
            'Team scored 94/4.',
          ],
        })
      ),
    };

    const svc = createInningsSummaryService({ groqClient: hallucinatingGroq });
    const res = await svc.generateHighlights(sampleInnings);
    expect(res.source).toBe('fallback');
    expect(res.highlights).toHaveLength(3);
    expect(res.highlights[0]).toContain('48');
    expect(res.highlights[0]).not.toContain('150');
  });

  it('accepts valid grounded 3-highlight AI innings summary', async () => {
    const validGroq = {
      isConfigured: () => true,
      chatCompletion: vi.fn().mockResolvedValue(
        JSON.stringify({
          highlights: [
            'Arjun Sharma led Mumbai Mavericks with 48 runs.',
            'Rahul Verma claimed 3 wickets for 24 runs.',
            'Mumbai Mavericks finished at 94/4 in 10.0 overs.',
          ],
        })
      ),
    };

    const svc = createInningsSummaryService({ groqClient: validGroq });
    const res = await svc.generateHighlights(sampleInnings);
    expect(res.source).toBe('ai');
    expect(res.highlights).toHaveLength(3);
  });

  it('event bus fans out to two backend instances and deduplicates duplicate ball seq', () => {
    const bus = createEventBus();
    const instanceA = [];
    const instanceB = [];

    bus.subscribe((env) => instanceA.push(env.event.seq));
    bus.subscribe((env) => instanceB.push(env.event.seq));

    expect(bus.publish('demo', { type: 'ball', seq: 1 })).toBe(true);
    expect(bus.publish('demo', { type: 'ball', seq: 1 })).toBe(false); // duplicate dropped
    expect(bus.publish('demo', { type: 'ball', seq: 2 })).toBe(true);

    expect(instanceA).toEqual([1, 2]);
    expect(instanceB).toEqual([1, 2]);
  });

  it('leader lock enforces exactly one active simulator and hands off cleanly on release', async () => {
    const locks = new Map();
    const acquireRemote = async (key, owner, ttlMs) => {
      const existing = locks.get(key);
      if (existing && existing.owner !== owner && existing.expiresAt > Date.now()) {
        return false;
      }
      locks.set(key, { owner, expiresAt: Date.now() + ttlMs });
      return true;
    };
    const releaseRemote = async (key, owner) => {
      if (locks.get(key)?.owner === owner) locks.delete(key);
    };

    const nodeA = createLeaderLock({ acquireRemote, releaseRemote, instanceId: 'node-A' });
    const nodeB = createLeaderLock({ acquireRemote, releaseRemote, instanceId: 'node-B' });

    expect(await nodeA.tryAcquire('sim:demo')).toBe(true);
    expect(await nodeB.tryAcquire('sim:demo')).toBe(false);

    await nodeA.release('sim:demo');
    expect(await nodeB.tryAcquire('sim:demo')).toBe(true);
  });

  it('Redis pub/sub bridge delivers committed events across two virtual nodes with deduplication', async () => {
    const listeners = [];
    const pubClient = {
      publish: async (channel, payload) => {
        for (const fn of listeners) fn(channel, payload);
      },
    };
    const makeSubClient = () => ({
      subscribe: async () => {},
      on: (event, fn) => {
        if (event === 'message') listeners.push(fn);
      },
    });

    const bridgeA = createRedisPubSubBridge({ pubClient, subClient: makeSubClient() });
    const bridgeB = createRedisPubSubBridge({ pubClient, subClient: makeSubClient() });
    await bridgeA.init();
    await bridgeB.init();

    const receivedA = [];
    const receivedB = [];
    bridgeA.subscribe((env) => receivedA.push(env.event.seq));
    bridgeB.subscribe((env) => receivedB.push(env.event.seq));

    await bridgeA.publish('demo', { type: 'ball', seq: 42 });
    await bridgeA.publish('demo', { type: 'ball', seq: 43 });

    expect(receivedA).toEqual([42, 43]);
    expect(receivedB).toEqual([42, 43]);
  });
});
