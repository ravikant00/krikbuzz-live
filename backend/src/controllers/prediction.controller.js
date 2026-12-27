import {
  getLeaderboard,
  getUserPredictions,
  submitPrediction,
} from '../services/prediction.service.js';
import { Match } from '../models/Match.js';
import { AppError } from '../utils/errors.js';

export function createPredictionController() {
  return {
    async create(req, res, next) {
      try {
        const { innings, over, bucket } = req.validatedBody;
        const prediction = await submitPrediction({
          matchId: req.params.id,
          user: req.user,
          innings,
          over,
          bucket,
        });
        return res.status(201).json({ prediction });
      } catch (err) {
        return next(err);
      }
    },

    async leaderboard(req, res, next) {
      try {
        const exists = await Match.exists({ matchId: req.params.id });
        if (!exists) {
          throw new AppError(404, `Match '${req.params.id}' not found`);
        }
        const leaderboard = await getLeaderboard(req.params.id);
        return res.status(200).json({ leaderboard });
      } catch (err) {
        return next(err);
      }
    },

    async mine(req, res, next) {
      try {
        const predictions = await getUserPredictions(req.params.id, req.user.id);
        return res.status(200).json({ predictions });
      } catch (err) {
        return next(err);
      }
    },
  };
}
