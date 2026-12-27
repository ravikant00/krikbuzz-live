import {
  getBallsSince,
  getMatchById,
  getScorecard,
  listMatches,
  processDelivery,
} from '../services/match.service.js';

export function createMatchController({ getDeliveryHooks = () => ({}) } = {}) {
  return {
    async list(_req, res, next) {
      try {
        const matches = await listMatches();
        return res.status(200).json({ matches });
      } catch (err) {
        return next(err);
      }
    },

    async getOne(req, res, next) {
      try {
        const match = await getMatchById(req.params.id);
        return res.status(200).json({ match });
      } catch (err) {
        return next(err);
      }
    },

    async scorecard(req, res, next) {
      try {
        const data = await getScorecard(req.params.id);
        return res.status(200).json(data);
      } catch (err) {
        return next(err);
      }
    },

    async balls(req, res, next) {
      try {
        const { since } = req.validatedQuery;
        const balls = await getBallsSince(req.params.id, since);
        // Exact required contract shape: { "balls": [] }
        return res.status(200).json({ balls });
      } catch (err) {
        return next(err);
      }
    },

    async simulate(req, res, next) {
      try {
        const { outcome } = req.validatedBody || {};
        const result = await processDelivery(req.params.id, {
          forcedOutcome: outcome || null,
          hooks: getDeliveryHooks(),
        });
        return res.status(200).json({
          ball: result.ball,
          match: result.match,
        });
      } catch (err) {
        return next(err);
      }
    },
  };
}
