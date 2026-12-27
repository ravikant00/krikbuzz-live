/**
 * Real-time WebSocket 50-client fan-out load test script.
 *
 * Usage:
 *   WS_URL=ws://localhost:5000/ws?matchId=demo&since=0 CLIENTS=50 DURATION_MS=20000 node tests/load/wsLoadTest.js
 *
 * Also runnable in self-contained local benchmark mode (verifies hub fan-out without MongoDB):
 *   SELF_TEST=true CLIENTS=50 node tests/load/wsLoadTest.js
 */
import http from 'node:http';
import { WebSocket } from 'ws';
import { createMatchWsHub } from '../../src/websocket/hub.js';

const CLIENTS = Number(process.env.CLIENTS) || 50;
const DURATION_MS = Number(process.env.DURATION_MS) || 18_000;
const SELF_TEST = process.env.SELF_TEST === 'true';

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, idx)];
}

async function runLoadTest({ wsUrl, durationMs, reconnectTest = true, emitFn = null }) {
  const clients = [];
  const stats = clients; // alias
  const uniqueLiveSeqs = new Set();

  let connectedCount = 0;

  await new Promise((resolve, reject) => {
    let settled = false;
    const timeout = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve();
      }
    }, 10_000);

    for (let i = 0; i < CLIENTS; i++) {
      const state = {
        id: i,
        ws: null,
        connected: false,
        seen: new Set(),
        lastSeq: -1,
        duplicates: 0,
        orderingErrors: 0,
        latencies: [],
        endToEndLatencies: [],
        liveCount: 0,
        replayCount: 0,
        initialConnectAt: Date.now(),
      };
      clients.push(state);

      const ws = new WebSocket(wsUrl);
      state.ws = ws;

      ws.on('open', () => {
        state.connected = true;
        connectedCount += 1;
        if (connectedCount === CLIENTS && !settled) {
          settled = true;
          clearTimeout(timeout);
          resolve();
        }
      });

      ws.on('message', (raw) => {
        const recvAt = Date.now();
        let evt;
        try {
          evt = JSON.parse(raw.toString());
        } catch {
          return;
        }
        if (evt?.type !== 'ball' || !Number.isInteger(evt.seq)) return;

        if (state.seen.has(evt.seq)) {
          state.duplicates += 1;
          return;
        }
        if (state.lastSeq !== -1 && evt.seq <= state.lastSeq) {
          state.orderingErrors += 1;
        }
        state.seen.add(evt.seq);
        state.lastSeq = evt.seq;
        uniqueLiveSeqs.add(evt.seq);
        state.liveCount += 1;

        if (evt.broadcastAt || evt.committedAt) {
          const latency = recvAt - Date.parse(evt.broadcastAt || evt.committedAt);
          if (Number.isFinite(latency) && latency >= 0) {
            state.latencies.push(latency);
          }
        }
        if (evt.committedAt) {
          const e2e = recvAt - Date.parse(evt.committedAt);
          if (Number.isFinite(e2e) && e2e >= 0) {
            state.endToEndLatencies.push(e2e);
          }
        }
      });

      ws.on('error', (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          reject(err);
        }
      });
    }
  });

  if (emitFn) {
    await emitFn();
  } else {
    await new Promise((r) => setTimeout(r, durationMs));
  }

  // Wait briefly for in-flight frames
  await new Promise((r) => setTimeout(r, 300));

  const expectedPerClient = uniqueLiveSeqs.size;
  const expectedTotal = expectedPerClient * connectedCount;
  let actualTotal = 0;
  let missingTotal = 0;
  let duplicateTotal = 0;
  let orderingErrorTotal = 0;
  const allLatencies = [];
  const allE2ELatencies = [];

  for (const c of stats) {
    actualTotal += c.liveCount;
    duplicateTotal += c.duplicates;
    orderingErrorTotal += c.orderingErrors;
    for (const seq of uniqueLiveSeqs) {
      if (!c.seen.has(seq)) missingTotal += 1;
    }
    allLatencies.push(...c.latencies);
    allE2ELatencies.push(...c.endToEndLatencies);
  }

  allLatencies.sort((a, b) => a - b);
  allE2ELatencies.sort((a, b) => a - b);
  const avgLatency =
    allLatencies.length > 0
      ? Number((allLatencies.reduce((a, b) => a + b, 0) / allLatencies.length).toFixed(2))
      : 0;
  const p95Latency = percentile(allLatencies, 95);
  const maxLatency = allLatencies.length > 0 ? allLatencies[allLatencies.length - 1] : 0;
  const avgE2ELatency =
    allE2ELatencies.length > 0
      ? Number((allE2ELatencies.reduce((a, b) => a + b, 0) / allE2ELatencies.length).toFixed(2))
      : 0;
  const maxE2ELatency =
    allE2ELatencies.length > 0 ? allE2ELatencies[allE2ELatencies.length - 1] : 0;

  // Close all live clients
  for (const c of clients) {
    try {
      c.ws.close();
    } catch {
      // ignore
    }
  }

  // Optional reconnect replay verification (reported separately from live fan-out latency)
  let replayResult = null;
  if (reconnectTest && uniqueLiveSeqs.size >= 3) {
    const seqs = Array.from(uniqueLiveSeqs).sort((a, b) => a - b);
    const resumeSince = seqs[0];
    const expectedReplay = seqs.slice(1);
    const baseUrl = new URL(wsUrl);
    baseUrl.searchParams.set('since', String(resumeSince));

    const replayStart = Date.now();
    const replayed = await new Promise((resolve) => {
      const received = [];
      const ws = new WebSocket(baseUrl.toString());
      ws.on('message', (raw) => {
        const evt = JSON.parse(raw.toString());
        if (evt.type === 'ball') {
          received.push(evt.seq);
          if (received.length >= expectedReplay.length) {
            ws.close();
            resolve(received);
          }
        }
      });
      setTimeout(() => {
        ws.close();
        resolve(received);
      }, 3000);
    });
    const replayDurationMs = Date.now() - replayStart;

    // During a live continuously-running match, an extra newer ball may arrive right after replay.
    // Validate that the prefix matches the exact expected missed balls in ascending order!
    const prefix = replayed.slice(0, expectedReplay.length);
    const exactMatch =
      prefix.length === expectedReplay.length &&
      prefix.every((s, idx) => s === expectedReplay[idx]);
    replayResult = {
      resumeSince,
      expectedCount: expectedReplay.length,
      receivedCount: replayed.length,
      exactOrderMatch: exactMatch,
      replayDurationMs,
    };
  }

  return {
    connectedClients: connectedCount,
    uniqueLiveDeliveries: expectedPerClient,
    expectedMessages: expectedTotal,
    actualMessages: actualTotal,
    missingMessages: missingTotal,
    duplicateMessages: duplicateTotal,
    orderingErrors: orderingErrorTotal,
    avgLatencyMs: avgLatency,
    p95LatencyMs: p95Latency,
    maxLatencyMs: maxLatency,
    avgDbPlusFanOutMs: avgE2ELatency,
    maxDbPlusFanOutMs: maxE2ELatency,
    reconnectionRecovery: replayResult,
    meetsTarget:
      connectedCount >= 50 &&
      missingTotal === 0 &&
      duplicateTotal === 0 &&
      orderingErrorTotal === 0 &&
      maxLatency < 1000,
  };
}

async function main() {
  if (SELF_TEST) {
    const store = [];
    let lastSeq = 0;
    const server = http.createServer();
    const hub = createMatchWsHub({
      server,
      matchExists: async (id) => id === 'demo',
      getHighWaterMark: async () => lastSeq,
      getBallsRange: async (_id, since, hwm) =>
        store.filter((b) => b.seq > since && b.seq <= hwm),
    });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;
    const wsUrl = `ws://127.0.0.1:${port}/ws?matchId=demo&since=0`;

    try {
      const report = await runLoadTest({
        wsUrl,
        durationMs: 2000,
        emitFn: async () => {
          for (let i = 1; i <= 10; i++) {
            lastSeq = i;
            const ball = {
              type: 'ball',
              seq: i,
              matchId: 'demo',
              innings: 1,
              over: Math.floor((i - 1) / 6) + 1,
              ballInOver: ((i - 1) % 6) + 1,
              batter: 'Arjun Sharma',
              bowler: 'Rahul Verma',
              batterRuns: 4,
              extraRuns: 0,
              totalRuns: 4,
              isLegal: true,
              isWicket: false,
              score: { runs: i * 4, wickets: 0, overs: `0.${i % 6}`, legalBalls: i, runRate: 24 },
              commentary: null,
              commentaryStatus: 'pending',
              committedAt: new Date().toISOString(),
            };
            store.push(ball);
            hub.broadcast('demo', ball);
            await new Promise((r) => setTimeout(r, 120));
          }
        },
      });
      console.log(JSON.stringify({ mode: 'self-test', ...report }, null, 2));
      process.exitCode = report.meetsTarget ? 0 : 1;
    } finally {
      hub.close();
      await new Promise((resolve) => server.close(resolve));
    }
    return;
  }

  const wsUrl = process.env.WS_URL || 'ws://localhost:5000/ws?matchId=demo&since=0';
  const report = await runLoadTest({ wsUrl, durationMs: DURATION_MS });
  console.log(JSON.stringify({ mode: 'live', wsUrl, ...report }, null, 2));
  process.exitCode = report.meetsTarget ? 0 : 1;
}

main().catch((err) => {
  console.error('Load test failed:', err.message);
  process.exit(1);
});
