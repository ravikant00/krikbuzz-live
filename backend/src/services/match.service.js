import mongoose from 'mongoose';
import { supportsTransactions } from '../config/db.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { Ball } from '../models/Ball.js';
import { Match } from '../models/Match.js';
import { buildExplicitOutcome, generateBallOutcome } from '../simulator/ballGenerator.js';
import { applyDelivery, createInitialMatchState } from '../simulator/cricketEngine.js';
import { AppError } from '../utils/errors.js';
import {
  calculateRequiredRunRate,
  calculateRunRate,
  formatOvers,
  getPredictionTarget,
} from '../utils/scoring.js';
import { matchLock } from './matchLock.js';

export function formatBallEvent(ballDoc) {
  const b = typeof ballDoc.toObject === 'function' ? ballDoc.toObject() : ballDoc;
  return {
    type: 'ball',
    seq: b.seq,
    matchId: b.matchId,
    matchCycle: b.matchCycle,
    innings: b.innings,
    globalInnings: b.globalInnings,
    over: b.over,
    ballInOver: b.ballInOver,
    deliveryNumber: b.deliveryNumber,
    batter: b.batter,
    nonStriker: b.nonStriker,
    bowler: b.bowler,
    batterRuns: b.batterRuns,
    extraRuns: b.extraRuns,
    totalRuns: b.totalRuns,
    extraType: b.extraType ?? null,
    isLegal: b.isLegal,
    isWicket: b.isWicket,
    dismissalType: b.dismissalType ?? null,
    score: b.score,
    commentary: b.commentary ?? null,
    commentaryStatus: b.commentaryStatus ?? 'pending',
    commentarySource: b.commentarySource ?? null,
    committedAt: b.committedAt ? new Date(b.committedAt).toISOString() : new Date().toISOString(),
  };
}

export function formatMatchSummary(matchDoc) {
  const m = typeof matchDoc.toObject === 'function' ? matchDoc.toObject() : matchDoc;
  const overs = formatOvers(m.legalBalls);
  const runRate = calculateRunRate(m.runs, m.legalBalls);
  const requiredRunRate = calculateRequiredRunRate(m.target, m.runs, m.oversLimit, m.legalBalls);
  const runsRequired =
    m.currentInnings === 2 && m.target !== null ? Math.max(0, m.target - m.runs) : null;
  const ballsRemaining =
    m.currentInnings === 2 ? Math.max(0, m.oversLimit * 6 - m.legalBalls) : null;

  const strikerStat = m.battingStats?.find((s) => s.name === m.striker && s.team === m.battingTeam) || null;
  const nonStrikerStat =
    m.battingStats?.find((s) => s.name === m.nonStriker && s.team === m.battingTeam) || null;
  const bowlerStat =
    m.bowlingStats?.find((s) => s.name === m.currentBowler && s.team === m.bowlingTeam) || null;

  return {
    matchId: m.matchId,
    title: m.title,
    venue: m.venue,
    teamA: { name: m.teamA.name, shortName: m.teamA.shortName },
    teamB: { name: m.teamB.name, shortName: m.teamB.shortName },
    status: m.status,
    oversLimit: m.oversLimit,
    matchCycle: m.matchCycle,
    currentInnings: m.currentInnings,
    globalInnings: m.globalInnings,
    battingTeam: m.battingTeam,
    bowlingTeam: m.bowlingTeam,
    target: m.target,
    runs: m.runs,
    wickets: m.wickets,
    legalBalls: m.legalBalls,
    deliveryCount: m.deliveryCount,
    overs,
    runRate,
    requiredRunRate,
    runsRequired,
    ballsRemaining,
    currentOver: m.currentOver,
    currentOverLegalBalls: m.currentOverLegalBalls,
    currentOverRuns: m.currentOverRuns,
    currentOverStarted: m.currentOverStarted,
    lastSeq: m.lastSeq,
    striker: m.striker,
    nonStriker: m.nonStriker,
    currentBowler: m.currentBowler,
    strikerStat,
    nonStrikerStat,
    bowlerStat,
    recentBalls: m.recentBalls || [],
    previousInnings: (m.previousInnings || []).map((inn) => ({
      matchCycle: inn.matchCycle,
      innings: inn.innings,
      globalInnings: inn.globalInnings,
      battingTeam: inn.battingTeam,
      bowlingTeam: inn.bowlingTeam,
      runs: inn.runs,
      wickets: inn.wickets,
      overs: inn.overs,
      runRate: inn.runRate,
      result: inn.result,
      summary: inn.summary || [],
    })),
    lastResult: m.lastResult,
    predictionTarget: getPredictionTarget(m),
    updatedAt: m.updatedAt,
  };
}

export async function ensureDemoMatch({ oversLimit = env.DEMO_OVERS } = {}) {
  const existing = await Match.findOne({ matchId: 'demo' });
  if (existing) {
    return existing;
  }

  const initial = createInitialMatchState({ matchId: 'demo', oversLimit });
  try {
    return await Match.create(initial);
  } catch (err) {
    if (err?.code === 11000) {
      return Match.findOne({ matchId: 'demo' });
    }
    throw err;
  }
}

export async function listMatches() {
  const matches = await Match.find({}).sort({ matchId: 1 }).lean();
  return matches.map(formatMatchSummary);
}

export async function getMatchById(matchId) {
  const match = await Match.findOne({ matchId }).lean();
  if (!match) {
    throw new AppError(404, `Match '${matchId}' not found`);
  }
  return formatMatchSummary(match);
}

export async function getScorecard(matchId) {
  const match = await Match.findOne({ matchId }).lean();
  if (!match) {
    throw new AppError(404, `Match '${matchId}' not found`);
  }

  return {
    matchId: match.matchId,
    title: match.title,
    matchCycle: match.matchCycle,
    currentInnings: {
      innings: match.currentInnings,
      globalInnings: match.globalInnings,
      battingTeam: match.battingTeam,
      bowlingTeam: match.bowlingTeam,
      runs: match.runs,
      wickets: match.wickets,
      legalBalls: match.legalBalls,
      overs: formatOvers(match.legalBalls),
      runRate: calculateRunRate(match.runs, match.legalBalls),
      target: match.target,
      battingStats: match.battingStats || [],
      bowlingStats: (match.bowlingStats || []).map((b) => ({
        ...b,
        overs: formatOvers(b.legalBalls),
        economy: calculateRunRate(b.runsConceded, b.legalBalls),
      })),
    },
    previousInnings: (match.previousInnings || []).slice(-4).reverse().map((inn) => ({
      ...inn,
      bowlingStats: (inn.bowlingStats || []).map((b) => ({
        ...b,
        overs: formatOvers(b.legalBalls),
        economy: calculateRunRate(b.runsConceded, b.legalBalls),
      })),
    })),
    lastResult: match.lastResult,
  };
}

export async function getBallsSince(matchId, since = 0) {
  const exists = await Match.exists({ matchId });
  if (!exists) {
    throw new AppError(404, `Match '${matchId}' not found`);
  }

  const balls = await Ball.find({
    matchId,
    seq: { $gt: since },
  })
    .sort({ seq: 1 })
    .lean();

  return balls.map(formatBallEvent);
}

export async function getBallsRange(matchId, since, highWaterMark) {
  const balls = await Ball.find({
    matchId,
    seq: { $gt: since, $lte: highWaterMark },
  })
    .sort({ seq: 1 })
    .lean();

  return balls.map(formatBallEvent);
}

export async function processDelivery(matchId, { forcedOutcome = null, hooks = {} } = {}) {
  return matchLock.runExclusive(matchId, async () => {
    const matchDoc = await Match.findOne({ matchId }).lean();
    if (!matchDoc) {
      throw new AppError(404, `Match '${matchId}' not found`);
    }

    const outcome = forcedOutcome ? buildExplicitOutcome(forcedOutcome) : generateBallOutcome();
    const { nextState, ball, events } = applyDelivery(matchDoc, outcome);

    let persistedBall;
    let persistedMatch;

    if (supportsTransactions()) {
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          const [createdBall] = await Ball.create([ball], { session });
          const updatedMatch = await Match.findOneAndUpdate(
            { matchId },
            { $set: nextState },
            { returnDocument: 'after', session }
          );
          persistedBall = createdBall;
          persistedMatch = updatedMatch;
        });
      } finally {
        await session.endSession();
      }
    } else {
      // Standalone MongoDB fallback: persist Ball FIRST (unique index prevents duplicates),
      // then update Match state. Side effects happen strictly after both succeed.
      persistedBall = await Ball.create(ball);
      try {
        persistedMatch = await Match.findOneAndUpdate(
          { matchId },
          { $set: nextState },
          { returnDocument: 'after' }
        );
      } catch (err) {
        logger.error('Failed to update match after ball insert', {
          matchId,
          seq: ball.seq,
          error: err.message,
        });
        throw err;
      }
    }

    const ballEvent = formatBallEvent(persistedBall);
    const matchSummary = formatMatchSummary(persistedMatch);

    // Side effects STRICTLY AFTER successful DB commit (never inside transaction)
    if (hooks.onBallCommitted) {
      try {
        await hooks.onBallCommitted({ ballEvent, matchSummary, ballDoc: persistedBall, events });
      } catch (err) {
        logger.error('onBallCommitted hook failed', { matchId, seq: ballEvent.seq, error: err.message });
      }
    }

    if (events.overCompleted && hooks.onOverCompleted) {
      try {
        await hooks.onOverCompleted({
          matchId,
          globalInnings: events.completedGlobalInnings,
          over: events.overNumber,
          overRuns: events.overRuns,
        });
      } catch (err) {
        logger.error('onOverCompleted hook failed', { matchId, error: err.message });
      }
    }

    if (events.unfinishedFinalOver && hooks.onUnfinishedOver) {
      try {
        await hooks.onUnfinishedOver({
          matchId,
          globalInnings: events.unfinishedFinalOver.globalInnings,
          over: events.unfinishedFinalOver.over,
        });
      } catch (err) {
        logger.error('onUnfinishedOver hook failed', { matchId, error: err.message });
      }
    }

    if (events.inningsCompleted && hooks.onInningsCompleted) {
      try {
        await hooks.onInningsCompleted({
          matchId,
          inningsRecord: events.previousInningsRecord,
          matchCompleted: events.matchCompleted,
          newCycleStarted: events.newCycleStarted,
          matchSummary,
        });
      } catch (err) {
        logger.error('onInningsCompleted hook failed', { matchId, error: err.message });
      }
    }

    return { ball: ballEvent, match: matchSummary, events };
  });
}
