import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createApp } from './app.js';
import { connectDB, disconnectDB } from './config/db.js';
import { env, validateStartupEnv } from './config/env.js';
import { logger } from './config/logger.js';
import { createCommentaryQueue } from './services/commentaryQueue.js';
import { createInningsSummaryService } from './services/inningsSummary.service.js';
import { ensureDemoMatch } from './services/match.service.js';
import {
  getLeaderboard,
  settleOverPredictions,
  voidUnfinishedOverPredictions,
} from './services/prediction.service.js';
import { createSimulator } from './simulator/simulator.js';
import { createMatchWsHub } from './websocket/hub.js';

export function buildDeliveryHooks({ wsHub, commentaryQueue, inningsSummaryService }) {
  return {
    async onBallCommitted({ ballEvent, ballDoc, matchSummary }) {
      // Attach compact live scoreboard/prediction target state so browsers update
      // in-place without triggering a REST GET /matches/:id request per client per ball.
      const outbound = matchSummary
        ? {
            ...ballEvent,
            liveState: {
              battingTeam: matchSummary.battingTeam,
              bowlingTeam: matchSummary.bowlingTeam,
              striker: matchSummary.striker,
              nonStriker: matchSummary.nonStriker,
              currentBowler: matchSummary.currentBowler,
              strikerStat: matchSummary.strikerStat,
              nonStrikerStat: matchSummary.nonStrikerStat,
              bowlerStat: matchSummary.bowlerStat,
              target: matchSummary.target,
              runsRequired: matchSummary.runsRequired,
              ballsRemaining: matchSummary.ballsRemaining,
              requiredRunRate: matchSummary.requiredRunRate,
              currentOverRuns: matchSummary.currentOverRuns,
              currentOverStarted: matchSummary.currentOverStarted,
              oversLimit: matchSummary.oversLimit,
              lastResult: matchSummary.lastResult,
              predictionTarget: matchSummary.predictionTarget,
            },
          }
        : ballEvent;

      // Broadcast committed ball immediately — NEVER waits for AI commentary
      wsHub.broadcast(ballEvent.matchId, outbound);
      // Queue async AI commentary job outside the critical path
      commentaryQueue.enqueue(ballDoc);
    },

    async onOverCompleted({ matchId, globalInnings, over, overRuns }) {
      const settled = await settleOverPredictions({ matchId, globalInnings, over, overRuns });
      if (settled.length > 0) {
        wsHub.broadcast(matchId, {
          type: 'prediction_result',
          matchId,
          innings: settled[0].displayInnings,
          over,
          actualRuns: overRuns,
          actualBucket: settled[0].actualBucket,
          results: settled.map((p) => ({
            userId: p.userId.toString(),
            userName: p.userName,
            bucket: p.bucket,
            points: p.points,
          })),
        });

        const leaderboard = await getLeaderboard(matchId);
        wsHub.broadcast(matchId, {
          type: 'leaderboard',
          matchId,
          leaderboard,
        });
      }
    },

    async onUnfinishedOver({ matchId, globalInnings, over }) {
      const voidedCount = await voidUnfinishedOverPredictions({ matchId, globalInnings, over });
      if (voidedCount > 0) {
        logger.info('Voided pending predictions for unfinished final over', {
          matchId,
          globalInnings,
          over,
          voidedCount,
        });
      }
    },

    async onInningsCompleted({ matchId, inningsRecord, matchCompleted, newCycleStarted, matchSummary }) {
      // Queue non-blocking G2 AI innings summary (3 factual highlights)
      if (inningsSummaryService) {
        inningsSummaryService.enqueueInningsSummary(matchId, inningsRecord);
      } else {
        wsHub.broadcast(matchId, {
          type: 'innings_summary',
          matchId,
          innings: inningsRecord.innings,
          matchCycle: inningsRecord.matchCycle,
          battingTeam: inningsRecord.battingTeam,
          runs: inningsRecord.runs,
          wickets: inningsRecord.wickets,
          overs: inningsRecord.overs,
          runRate: inningsRecord.runRate,
          result: inningsRecord.result,
          matchCompleted,
        });
      }

      if (newCycleStarted) {
        wsHub.broadcast(matchId, {
          type: 'match_cycle',
          matchId,
          matchCycle: matchSummary.matchCycle,
          lastSeq: matchSummary.lastSeq,
          lastResult: matchSummary.lastResult,
        });
      }
    },
  };
}

async function bootstrap() {
  validateStartupEnv(env);
  await connectDB(env.MONGODB_URI);

  // Restore or create always-live demo match before starting HTTP/WS/Simulator
  await ensureDemoMatch({ oversLimit: env.DEMO_OVERS });

  let wsHub;
  let commentaryQueue;
  let simulator;
  let deliveryHooks = {};

  const app = createApp({
    allowedOrigins: env.allowedOrigins,
    getDeliveryHooks: () => deliveryHooks,
    broadcast: (matchId, event) => wsHub?.broadcast(matchId, event),
    getSimulatorStatus: () => simulator?.getStatus() ?? { running: false },
    getWsStats: () => wsHub?.getStats() ?? { totalConnections: 0, matches: {} },
    getCommentaryStats: () =>
      commentaryQueue?.getStats() ?? {
        queued: 0,
        active: 0,
        processedAI: 0,
        fallbackCount: 0,
        failedCount: 0,
      },
  });

  const server = http.createServer(app);
  wsHub = createMatchWsHub({ server, path: '/ws' });
  commentaryQueue = createCommentaryQueue({
    concurrency: 2,
    onCommentaryReady: (evt) => wsHub.broadcast(evt.matchId, evt),
  });
  const inningsSummaryService = createInningsSummaryService({
    onSummaryReady: (evt) => wsHub.broadcast(evt.matchId, evt),
  });
  deliveryHooks = buildDeliveryHooks({ wsHub, commentaryQueue, inningsSummaryService });

  simulator = createSimulator({
    matchId: 'demo',
    intervalMs: env.SIMULATOR_INTERVAL_MS,
    hooks: deliveryHooks,
  });

  // Recover any pending AI commentary jobs left over from a prior shutdown
  commentaryQueue.recoverPending().catch((err) => {
    logger.warn('Failed to recover pending commentary jobs', { error: err.message });
  });

  server.listen(env.PORT, () => {
    logger.info('Krikbuzz Live server started', {
      port: env.PORT,
      env: env.NODE_ENV,
      wsPath: '/ws',
      simulatorEnabled: env.SIMULATOR_ENABLED,
      simulatorIntervalMs: env.SIMULATOR_INTERVAL_MS,
      groqConfigured: Boolean(env.GROQ_API_KEY),
    });

    if (env.SIMULATOR_ENABLED && env.NODE_ENV !== 'test') {
      simulator.start();
    }
  });

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('Graceful shutdown initiated', { signal });

    simulator.stop();
    wsHub.close();

    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });

    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

const isMainModule =
  Boolean(process.argv[1]) &&
  import.meta.url.toLowerCase() === pathToFileURL(path.resolve(process.argv[1])).href.toLowerCase();

if (isMainModule) {
  bootstrap().catch((err) => {
    logger.error('Server startup failed', { error: err.message });
    process.exit(1);
  });
}
