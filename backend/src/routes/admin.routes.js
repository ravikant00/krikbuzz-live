import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/requireAdmin.js';
import { getMatchById } from '../services/match.service.js';

export function createAdminRouter({
  authMiddleware = requireAuth,
  getSimulatorStatus = () => ({ running: false }),
  getWsStats = () => ({ totalConnections: 0, matches: {} }),
  getCommentaryStats = () => ({ queued: 0, active: 0, processedAI: 0, fallbackCount: 0, failedCount: 0 }),
} = {}) {
  const router = Router();

  router.get('/status', authMiddleware, requireAdmin, async (_req, res, next) => {
    try {
      let demoMatch = null;
      try {
        demoMatch = await getMatchById('demo');
      } catch {
        demoMatch = null;
      }

      return res.status(200).json({
        serverTime: new Date().toISOString(),
        uptimeSeconds: Math.round(process.uptime()),
        simulator: getSimulatorStatus(),
        websocket: getWsStats(),
        commentaryQueue: getCommentaryStats(),
        demoMatch,
      });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
