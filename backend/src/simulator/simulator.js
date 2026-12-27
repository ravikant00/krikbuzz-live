import { logger } from '../config/logger.js';
import { processDelivery } from '../services/match.service.js';

/**
 * Single-instance recursive setTimeout simulator.
 * Never uses overlapping setInterval; guarantees at most one active loop.
 */
export function createSimulator({
  matchId = 'demo',
  intervalMs = 3000,
  hooks = {},
  deliverFn = processDelivery,
} = {}) {
  let running = false;
  let ticking = false;
  let timer = null;
  let lastTickAt = null;
  let lastError = null;
  let totalGenerated = 0;

  async function runTick() {
    if (!running || ticking) return;
    ticking = true;
    try {
      await deliverFn(matchId, { hooks });
      totalGenerated += 1;
      lastTickAt = new Date().toISOString();
      lastError = null;
    } catch (err) {
      lastError = err.message;
      logger.error('Simulator tick failed', { matchId, error: err.message });
    } finally {
      ticking = false;
      if (running) {
        timer = setTimeout(runTick, intervalMs);
        timer.unref?.();
      }
    }
  }

  function start() {
    if (running) {
      logger.warn('Simulator start ignored — already running', { matchId });
      return false;
    }
    running = true;
    logger.info('Match simulator started', { matchId, intervalMs });
    timer = setTimeout(runTick, intervalMs);
    timer.unref?.();
    return true;
  }

  function stop() {
    running = false;
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    logger.info('Match simulator stopped', { matchId, totalGenerated });
  }

  function getStatus() {
    return {
      matchId,
      running,
      ticking,
      intervalMs,
      totalGenerated,
      lastTickAt,
      lastError,
    };
  }

  return { start, stop, getStatus, runTick };
}
