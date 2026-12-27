import http from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { createMatchWsHub } from '../../src/websocket/hub.js';

function createMockBall(matchId, seq) {
  return {
    type: 'ball',
    seq,
    matchId,
    innings: 1,
    over: Math.floor((seq - 1) / 6) + 1,
    ballInOver: ((seq - 1) % 6) + 1,
    batter: 'Arjun Sharma',
    bowler: 'Rahul Verma',
    batterRuns: 1,
    extraRuns: 0,
    totalRuns: 1,
    isLegal: true,
    isWicket: false,
    score: { runs: seq, wickets: 0, overs: `0.${seq % 6}`, legalBalls: seq, runRate: 6 },
    commentary: null,
    commentaryStatus: 'pending',
    committedAt: new Date().toISOString(),
  };
}

function connectClient(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const messages = [];
    ws.on('message', (data) => messages.push(JSON.parse(data.toString())));
    ws.once('open', () => resolve({ ws, messages }));
    ws.once('error', reject);
  });
}

function waitForCount(messages, expectedCount, timeoutMs = 2000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const timer = setInterval(() => {
      if (messages.length >= expectedCount) {
        clearInterval(timer);
        resolve(messages);
      } else if (Date.now() - start > timeoutMs) {
        clearInterval(timer);
        reject(new Error(`Timed out waiting for ${expectedCount} messages; got ${messages.length}`));
      }
    }, 10);
  });
}

describe('Phase 5 — WebSocket hub & race-free reconnect replay', () => {
  let server;
  let hub;

  afterEach(async () => {
    hub?.close();
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    hub = null;
    server = null;
  });

  it('replays missed balls in strict order and atomically transitions with concurrent live balls', async () => {
    const store = [];
    for (let s = 1; s <= 55; s++) {
      store.push(createMockBall('demo', s));
    }

    let releaseQuery;
    const queryGate = new Promise((resolve) => {
      releaseQuery = resolve;
    });

    server = http.createServer();
    hub = createMatchWsHub({
      server,
      matchExists: async (id) => id === 'demo',
      getHighWaterMark: async () => 55,
      getBallsRange: async (_id, since, hwm) => {
        // Pause historical query to simulate concurrent live commits during replay!
        await queryGate;
        return store.filter((b) => b.seq > since && b.seq <= hwm);
      },
    });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;

    // Client reconnects with since=50 while balls 56, 57, 58 commit during the DB query!
    const { ws, messages } = await connectClient(`ws://127.0.0.1:${port}/ws?matchId=demo&since=50`);

    // Wait briefly so client enters replay mode, then emit live events 55 (duplicate!), 56, 57
    await new Promise((r) => setTimeout(r, 30));
    hub.broadcast('demo', createMockBall('demo', 55)); // duplicate of high-water mark ball
    hub.broadcast('demo', createMockBall('demo', 56));
    hub.broadcast('demo', createMockBall('demo', 57));

    // Release DB query (returns 51..55)
    releaseQuery();

    // Emit ball 58 right after transition
    await new Promise((r) => setTimeout(r, 30));
    hub.broadcast('demo', createMockBall('demo', 58));

    await waitForCount(messages, 8);
    expect(messages.map((m) => m.seq)).toEqual([51, 52, 53, 54, 55, 56, 57, 58]);
    expect(messages.every((m) => m.type === 'ball')).toBe(true);
    ws.close();
  });

  it('isolates broadcasts strictly by matchId', async () => {
    server = http.createServer();
    hub = createMatchWsHub({
      server,
      matchExists: async (id) => id === 'demo' || id === 'other',
      getHighWaterMark: async () => 0,
      getBallsRange: async () => [],
    });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;

    const demoClient = await connectClient(`ws://127.0.0.1:${port}/ws?matchId=demo&since=0`);
    const otherClient = await connectClient(`ws://127.0.0.1:${port}/ws?matchId=other&since=0`);

    await new Promise((r) => setTimeout(r, 30));
    hub.broadcast('demo', createMockBall('demo', 1));
    hub.broadcast('other', createMockBall('other', 99));

    await waitForCount(demoClient.messages, 1);
    await waitForCount(otherClient.messages, 1);

    expect(demoClient.messages.map((m) => m.seq)).toEqual([1]);
    expect(otherClient.messages.map((m) => m.seq)).toEqual([99]);

    demoClient.ws.close();
    otherClient.ws.close();
  });

  it('rejects invalid since parameter with close code 1008', async () => {
    server = http.createServer();
    hub = createMatchWsHub({
      server,
      matchExists: async () => true,
      getHighWaterMark: async () => 0,
      getBallsRange: async () => [],
    });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;

    const closeCode = await new Promise((resolve) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=-5`);
      ws.once('close', (code) => resolve(code));
    });

    expect(closeCode).toBe(1008);
  });
});
