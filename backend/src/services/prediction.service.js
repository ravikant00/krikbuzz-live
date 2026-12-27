import { Match } from '../models/Match.js';
import { Prediction } from '../models/Prediction.js';
import { AppError } from '../utils/errors.js';
import {
  calculatePredictionPoints,
  getBucketForRuns,
  getPredictionTarget,
} from '../utils/scoring.js';
import { matchLock } from './matchLock.js';

export async function submitPrediction({ matchId, user, innings, over, bucket }) {
  // Coordinate strictly with simulator delivery lock so a prediction can never slip
  // past the first delivery (including a wide or no-ball) of its target over.
  return matchLock.runExclusive(matchId, async () => {
    const match = await Match.findOne({ matchId }).lean();
    if (!match) {
      throw new AppError(404, `Match '${matchId}' not found`);
    }

    if (match.status !== 'live') {
      throw new AppError(409, 'Predictions are closed because the match is not live');
    }

    if (innings !== match.currentInnings) {
      throw new AppError(
        400,
        `Predictions are only accepted for the active innings (Innings ${match.currentInnings})`
      );
    }

    const target = getPredictionTarget(match);
    if (!target || !target.eligible) {
      throw new AppError(409, target?.reason || 'No upcoming over is currently open for predictions');
    }

    if (over < target.over) {
      throw new AppError(
        409,
        `Predictions are locked for Over ${over} because it has already started or completed`
      );
    }

    if (over > target.over) {
      throw new AppError(
        400,
        `Predictions can only be submitted for the next eligible over (Over ${target.over})`
      );
    }

    const existing = await Prediction.findOne({
      userId: user.id,
      matchId,
      innings: match.globalInnings,
      over,
    }).lean();

    if (existing) {
      throw new AppError(409, `You have already submitted a prediction for Over ${over}`);
    }

    try {
      const prediction = await Prediction.create({
        userId: user.id,
        userName: user.name,
        matchId,
        innings: match.globalInnings,
        displayInnings: match.currentInnings,
        matchCycle: match.matchCycle,
        over,
        bucket,
        status: 'pending',
        points: 0,
      });

      return prediction.toJSON();
    } catch (err) {
      if (err?.code === 11000) {
        throw new AppError(409, `You have already submitted a prediction for Over ${over}`);
      }
      throw err;
    }
  });
}

/**
 * Idempotently settles all pending predictions for a completed over.
 * Conditional update `{ _id, status: 'pending' }` guarantees points are awarded at most once.
 */
export async function settleOverPredictions({ matchId, globalInnings, over, overRuns }) {
  const actualBucket = getBucketForRuns(overRuns);
  const now = new Date();

  const pendingPredictions = await Prediction.find({
    matchId,
    innings: globalInnings,
    over,
    status: 'pending',
  }).lean();

  const settled = [];

  for (const pred of pendingPredictions) {
    const points = calculatePredictionPoints(pred.bucket, actualBucket);
    const updated = await Prediction.findOneAndUpdate(
      { _id: pred._id, status: 'pending' },
      {
        $set: {
          status: 'scored',
          points,
          actualRuns: overRuns,
          actualBucket,
          scoredAt: now,
        },
      },
      { returnDocument: 'after' }
    );

    if (updated) {
      settled.push(updated.toJSON());
    }
  }

  return settled;
}

/**
 * Voids pending predictions for an unfinished final over (e.g. team all out or target chased mid-over).
 */
export async function voidUnfinishedOverPredictions({ matchId, globalInnings, over }) {
  const result = await Prediction.updateMany(
    {
      matchId,
      innings: globalInnings,
      over,
      status: 'pending',
    },
    {
      $set: {
        status: 'void',
        points: 0,
        scoredAt: new Date(),
      },
    }
  );
  return result.modifiedCount || 0;
}

/**
 * Computes deterministic match leaderboard directly from persisted scored predictions.
 * Tie-breaking: totalPoints DESC, correctPredictions DESC, totalScoredPredictions ASC, userName ASC, userId ASC.
 */
export async function getLeaderboard(matchId) {
  const rows = await Prediction.aggregate([
    { $match: { matchId, status: 'scored' } },
    {
      $group: {
        _id: '$userId',
        userName: { $last: '$userName' },
        totalPoints: { $sum: '$points' },
        correctPredictions: {
          $sum: { $cond: [{ $eq: ['$points', 10] }, 1, 0] },
        },
        totalScoredPredictions: { $sum: 1 },
      },
    },
    {
      $sort: {
        totalPoints: -1,
        correctPredictions: -1,
        totalScoredPredictions: 1,
        userName: 1,
        _id: 1,
      },
    },
    { $limit: 100 },
  ]);

  return rows.map((row, index) => ({
    rank: index + 1,
    userId: row._id.toString(),
    userName: row.userName,
    totalPoints: row.totalPoints,
    correctPredictions: row.correctPredictions,
    totalScoredPredictions: row.totalScoredPredictions,
  }));
}

export async function getUserPredictions(matchId, userId) {
  const docs = await Prediction.find({ matchId, userId })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  return docs.map((doc) => ({
    id: doc._id.toString(),
    matchId: doc.matchId,
    innings: doc.displayInnings,
    globalInnings: doc.innings,
    matchCycle: doc.matchCycle,
    over: doc.over,
    bucket: doc.bucket,
    status: doc.status,
    points: doc.points,
    actualRuns: doc.actualRuns,
    actualBucket: doc.actualBucket,
    createdAt: doc.createdAt,
    scoredAt: doc.scoredAt,
  }));
}
