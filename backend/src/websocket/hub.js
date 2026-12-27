import { WebSocket, WebSocketServer } from 'ws';
import { logger } from '../config/logger.js';
import { Match } from '../models/Match.js';
import { getBallsRange as defaultGetBallsRange } from '../services/match.service.js';
import { bufferAuxEvent, bufferBallEvent, executeSafeReplay } from './replay.js';

const MATCH_ID_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;
const MAX_BUFFERED_BYTES = 1024 * 1024; // 1 MB backpressure limit per slow client

export function parseWsParams(requestUrl) {
  const url = new URL(requestUrl || '/ws', 'http://localhost');
  const matchId = (url.searchParams.get('matchId') || '').trim();
  const sinceRaw = url.searchParams.get('since');

  if (!matchId || !MATCH_ID_PATTERN.test(matchId)) {
    return { valid: false, reason: 'Invalid or missing matchId query parameter' };
  }

  let since = 0;
  if (sinceRaw !== null && sinceRaw !== '') {
    if (!/^\d+$/.test(sinceRaw)) {
      return { valid: false, reason: 'since query parameter must be a non-negative integer' };
    }
    since = Number.parseInt(sinceRaw, 10);
    if (!Number.isSafeInteger(since) || since < 0) {
      return { valid: false, reason: 'since query parameter is out of range' };
    }
  }

  return { valid: true, matchId, since };
}

export function createMatchWsHub({
  server,
  path = '/ws',
  maxPayload = 16 * 1024,
  maxConnections = 2000,
  heartbeatIntervalMs = 30_000,
  matchExists = async (matchId) => Boolean(await Match.exists({ matchId })),
  getHighWaterMark = async (matchId) => {
    const doc = await Match.findOne({ matchId }).select('lastSeq').lean();
    return doc?.lastSeq ?? 0;
  },
  getBallsRange = defaultGetBallsRange,
} = {}) {
  const wss = new WebSocketServer({
    server,
    path,
    maxPayload,
  });

  // Map<matchId, Set<Client>>
  const rooms = new Map();
  let totalConnections = 0;

  function addClientToRoom(matchId, client) {
    let set = rooms.get(matchId);
    if (!set) {
      set = new Set();
      rooms.set(matchId, set);
    }
    set.add(client);
    totalConnections += 1;
  }

  function removeClient(client) {
    if (client.removed) return;
    client.removed = true;
    client.closed = true;
    const set = rooms.get(client.matchId);
    if (set) {
      set.delete(client);
      if (set.size === 0) {
        rooms.delete(client.matchId);
      }
    }
    totalConnections = Math.max(0, totalConnections - 1);
  }

  function sendSerialized(client, serialized) {
    if (client.closed) return false;
    const ws = client.socket;
    if (ws.readyState !== WebSocket.OPEN) return false;

    if (ws.bufferedAmount > MAX_BUFFERED_BYTES) {
      logger.warn('Closing slow WebSocket client due to backpressure', {
        matchId: client.matchId,
        bufferedAmount: ws.bufferedAmount,
      });
      removeClient(client);
      try {
        ws.close(1013, 'Slow consumer; reconnect to replay missed deliveries');
      } catch {
        ws.terminate();
      }
      return false;
    }

    try {
      ws.send(serialized);
      return true;
    } catch (err) {
      logger.warn('WebSocket send failed', { matchId: client.matchId, error: err.message });
      removeClient(client);
      return false;
    }
  }

  /**
   * Broadcasts an event to all clients subscribed to `matchId`.
   * Serializes the payload ONCE per broadcast regardless of client count.
   */
  function broadcast(matchId, event) {
    const clients = rooms.get(matchId);
    if (!clients || clients.size === 0) return 0;

    let serialized;
    try {
      // Stamp server-side fan-out timestamp immediately before serialization so live
      // WebSocket fan-out latency is measured accurately separate from DB commit latency.
      const outbound =
        event?.type === 'ball'
          ? { ...event, broadcastAt: new Date().toISOString() }
          : event;
      serialized = JSON.stringify(outbound);
    } catch (err) {
      logger.error('Failed to serialize WebSocket broadcast payload', {
        matchId,
        type: event?.type,
        error: err.message,
      });
      return 0;
    }

    const isBall = event?.type === 'ball' && Number.isInteger(event?.seq);
    let sentCount = 0;

    for (const client of Array.from(clients)) {
      if (client.closed) {
        removeClient(client);
        continue;
      }

      if (client.mode === 'replay') {
        if (isBall) {
          bufferBallEvent(client, event.seq, serialized);
        } else {
          bufferAuxEvent(client, serialized);
        }
        continue;
      }

      if (isBall) {
        if (event.seq <= client.lastSentBallSeq) {
          continue;
        }
        if (sendSerialized(client, serialized)) {
          client.lastSentBallSeq = event.seq;
          sentCount += 1;
        }
      } else if (sendSerialized(client, serialized)) {
        sentCount += 1;
      }
    }

    return sentCount;
  }

  wss.on('connection', async (socket, req) => {
    if (totalConnections >= maxConnections) {
      socket.close(1013, 'Server connection limit reached');
      return;
    }

    const params = parseWsParams(req.url);
    if (!params.valid) {
      socket.close(1008, params.reason);
      return;
    }

    const { matchId, since } = params;

    // Register immediately in replay mode BEFORE async validation/query so no live balls
    // generated during setup are lost!
    const client = {
      socket,
      matchId,
      mode: 'replay',
      lastSentBallSeq: since,
      ballBuffer: [],
      auxBuffer: [],
      isAlive: true,
      closed: false,
      removed: false,
    };

    socket.on('pong', () => {
      client.isAlive = true;
    });

    socket.on('close', () => {
      removeClient(client);
    });

    socket.on('error', (err) => {
      logger.warn('WebSocket client error', { matchId, error: err.message });
      removeClient(client);
    });

    addClientToRoom(matchId, client);

    try {
      const exists = await matchExists(matchId);
      if (!exists) {
        removeClient(client);
        if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
          socket.close(1008, `Match '${matchId}' not found`);
        }
        return;
      }
    } catch (err) {
      logger.error('WebSocket match lookup failed', { matchId, error: err.message });
      removeClient(client);
      if (socket.readyState === WebSocket.OPEN) {
        socket.close(1011, 'Unable to validate match');
      }
      return;
    }

    if (client.closed) return;

    await executeSafeReplay({
      client,
      matchId,
      since,
      getHighWaterMark,
      getBallsRange,
      sendSerialized,
    });
  });

  // Ping/pong heartbeat to detect and clean up dead connections
  const heartbeat = setInterval(() => {
    for (const set of rooms.values()) {
      for (const client of Array.from(set)) {
        if (client.socket.readyState !== WebSocket.OPEN) {
          removeClient(client);
          continue;
        }
        if (!client.isAlive) {
          logger.info('Terminating unresponsive WebSocket client', { matchId: client.matchId });
          removeClient(client);
          client.socket.terminate();
          continue;
        }
        client.isAlive = false;
        try {
          client.socket.ping();
        } catch {
          removeClient(client);
        }
      }
    }
  }, heartbeatIntervalMs);
  heartbeat.unref?.();

  function getStats() {
    const byMatch = {};
    for (const [matchId, set] of rooms.entries()) {
      byMatch[matchId] = set.size;
    }
    return {
      totalConnections,
      matches: byMatch,
    };
  }

  function close() {
    clearInterval(heartbeat);
    for (const set of rooms.values()) {
      for (const client of Array.from(set)) {
        removeClient(client);
        try {
          client.socket.close(1001, 'Server shutting down');
        } catch {
          client.socket.terminate();
        }
      }
    }
    wss.close();
  }

  return { wss, broadcast, getStats, close };
}
