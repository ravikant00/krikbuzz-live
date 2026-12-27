import { describe, expect, it } from 'vitest';
import { buildExplicitOutcome } from '../../src/simulator/ballGenerator.js';
import { applyDelivery, createInitialMatchState } from '../../src/simulator/cricketEngine.js';
import {
  calculatePredictionPoints,
  calculateRequiredRunRate,
  calculateRunRate,
  formatOvers,
  getBucketForRuns,
  getPredictionTarget,
} from '../../src/utils/scoring.js';

describe('Phase 4 — Cricket scoring engine & calculations', () => {
  it('formats overs strictly from legal balls (never decimal math)', () => {
    expect(formatOvers(0)).toBe('0.0');
    expect(formatOvers(5)).toBe('0.5');
    expect(formatOvers(6)).toBe('1.0');
    expect(formatOvers(15)).toBe('2.3');
  });

  it('calculates run rate accurately including 30 runs after 15 legal balls = 12.00', () => {
    expect(calculateRunRate(0, 0)).toBe(0);
    expect(calculateRunRate(10, 0)).toBe(0);
    expect(calculateRunRate(30, 15)).toBe(12);
    expect(calculateRunRate(67, 33)).toBe(12.18);
  });

  it('calculates required run rate accurately', () => {
    expect(calculateRequiredRunRate(null, 0, 10, 0)).toBeNull();
    expect(calculateRequiredRunRate(100, 70, 10, 48)).toBe(15);
    expect(calculateRequiredRunRate(100, 100, 10, 48)).toBe(0);
  });

  it('handles dot, single, double, triple, four, six and strike rotation', () => {
    let state = createInitialMatchState({ oversLimit: 2 });
    const openingStriker = state.striker;
    const openingNonStriker = state.nonStriker;

    // Dot ball — strike unchanged
    let res = applyDelivery(state, buildExplicitOutcome('dot'));
    expect(res.ball.seq).toBe(1);
    expect(res.ball.totalRuns).toBe(0);
    expect(res.ball.isLegal).toBe(true);
    expect(res.nextState.striker).toBe(openingStriker);
    expect(res.nextState.currentOverStarted).toBe(true);

    // Single — strike rotates
    res = applyDelivery(res.nextState, buildExplicitOutcome('single'));
    expect(res.ball.seq).toBe(2);
    expect(res.nextState.runs).toBe(1);
    expect(res.nextState.striker).toBe(openingNonStriker);

    // Four — strike unchanged
    res = applyDelivery(res.nextState, buildExplicitOutcome('four'));
    expect(res.ball.batterRuns).toBe(4);
    expect(res.nextState.runs).toBe(5);
    expect(res.nextState.striker).toBe(openingNonStriker);

    // Six — strike unchanged
    res = applyDelivery(res.nextState, buildExplicitOutcome('six'));
    expect(res.ball.batterRuns).toBe(6);
    expect(res.nextState.runs).toBe(11);
    expect(res.nextState.striker).toBe(openingNonStriker);

    // Triple — strike rotates back
    res = applyDelivery(res.nextState, buildExplicitOutcome('triple'));
    expect(res.nextState.runs).toBe(14);
    expect(res.nextState.striker).toBe(openingStriker);
    expect(res.nextState.legalBalls).toBe(5);
    expect(res.nextState.battingStats.find((b) => b.name === openingNonStriker).fours).toBe(1);
    expect(res.nextState.battingStats.find((b) => b.name === openingNonStriker).sixes).toBe(1);
  });

  it('handles wides before first legal ball: locks over, adds run + seq, does NOT increment legalBalls', () => {
    const state = createInitialMatchState({ oversLimit: 2 });
    const res = applyDelivery(state, buildExplicitOutcome('wide'));

    expect(res.ball.seq).toBe(1);
    expect(res.ball.extraType).toBe('wide');
    expect(res.ball.extraRuns).toBe(1);
    expect(res.ball.batterRuns).toBe(0);
    expect(res.ball.isLegal).toBe(false);
    expect(res.nextState.runs).toBe(1);
    expect(res.nextState.legalBalls).toBe(0);
    expect(res.nextState.currentOverLegalBalls).toBe(0);
    expect(res.nextState.deliveryCount).toBe(1);
    expect(res.nextState.currentOverStarted).toBe(true);
    expect(res.nextState.currentOver).toBe(1);
    expect(res.events.overCompleted).toBe(false);

    // Prediction target should immediately shift to over 2!
    const target = getPredictionTarget(res.nextState);
    expect(target.over).toBe(2);
    expect(target.currentOverStarted).toBe(true);
  });

  it('handles no-ball with batter runs without incrementing legalBalls or completing an over', () => {
    let state = createInitialMatchState({ oversLimit: 2 });
    for (let i = 0; i < 5; i++) {
      state = applyDelivery(state, buildExplicitOutcome('dot')).nextState;
    }
    expect(state.currentOverLegalBalls).toBe(5);

    const nbRes = applyDelivery(state, {
      batterRuns: 4,
      extraRuns: 1,
      extraType: 'noball',
      isLegal: false,
      isWicket: false,
    });
    expect(nbRes.ball.seq).toBe(6);
    expect(nbRes.ball.totalRuns).toBe(5);
    expect(nbRes.ball.isLegal).toBe(false);
    expect(nbRes.nextState.runs).toBe(5);
    expect(nbRes.nextState.legalBalls).toBe(5);
    expect(nbRes.nextState.currentOver).toBe(1);
    expect(nbRes.events.overCompleted).toBe(false);
  });

  it('completes over strictly after 6 legal balls (ignoring wides & no-balls) and rotates bowler & strike', () => {
    let state = createInitialMatchState({ oversLimit: 3 });
    const openingBowler = state.currentBowler;

    // 1 wide + 1 no-ball + 6 dots = 8 deliveries, 6 legal balls
    state = applyDelivery(state, buildExplicitOutcome('wide')).nextState;
    state = applyDelivery(state, buildExplicitOutcome('noball')).nextState;
    for (let i = 0; i < 5; i++) {
      state = applyDelivery(state, buildExplicitOutcome('dot')).nextState;
    }
    expect(state.currentOver).toBe(1);

    const finalBall = applyDelivery(state, buildExplicitOutcome('dot'));
    expect(finalBall.ball.seq).toBe(8);
    expect(finalBall.ball.score.overs).toBe('1.0');
    expect(finalBall.events.overCompleted).toBe(true);
    expect(finalBall.events.overNumber).toBe(1);
    expect(finalBall.events.overRuns).toBe(2);
    expect(finalBall.nextState.currentOver).toBe(2);
    expect(finalBall.nextState.currentOverLegalBalls).toBe(0);
    expect(finalBall.nextState.currentOverStarted).toBe(false);
    expect(finalBall.nextState.currentBowler).not.toBe(openingBowler);
  });

  it('handles wickets, brings in next batter, and completes innings at 10 wickets with unfinished final over flag', () => {
    let state = createInitialMatchState({ oversLimit: 5 });
    let lastRes;
    for (let i = 0; i < 10; i++) {
      lastRes = applyDelivery(state, buildExplicitOutcome('wicket'));
      state = lastRes.nextState;
    }

    expect(lastRes.events.inningsCompleted).toBe(true);
    expect(lastRes.events.unfinishedFinalOver).toEqual({ globalInnings: 1, over: 2 });
    expect(state.currentInnings).toBe(2);
    expect(state.globalInnings).toBe(2);
    expect(state.target).toBe(1);
    expect(state.lastSeq).toBe(10);
  });

  it('transitions across 2nd innings and new match cycle while preserving monotonic seq forever', () => {
    let state = createInitialMatchState({ oversLimit: 1 });
    // Innings 1: 6 balls (1 four + 5 dots = 4 runs)
    state = applyDelivery(state, buildExplicitOutcome('four')).nextState;
    for (let i = 0; i < 5; i++) {
      state = applyDelivery(state, buildExplicitOutcome('dot')).nextState;
    }
    expect(state.currentInnings).toBe(2);
    expect(state.globalInnings).toBe(2);
    expect(state.target).toBe(5);
    expect(state.lastSeq).toBe(6);

    // Innings 2: chase target in 1 ball with a six!
    const winRes = applyDelivery(state, buildExplicitOutcome('six'));
    expect(winRes.events.inningsCompleted).toBe(true);
    expect(winRes.events.matchCompleted).toBe(true);
    expect(winRes.events.newCycleStarted).toBe(true);
    expect(winRes.events.resultText).toContain('won by 10 wickets');
    expect(winRes.nextState.matchCycle).toBe(2);
    expect(winRes.nextState.currentInnings).toBe(1);
    expect(winRes.nextState.globalInnings).toBe(3);
    expect(winRes.nextState.lastSeq).toBe(7);
    expect(winRes.nextState.target).toBeNull();
  });

  it('scores every prediction bucket combination accurately', () => {
    expect(getBucketForRuns(0)).toBe('0-5');
    expect(getBucketForRuns(5)).toBe('0-5');
    expect(getBucketForRuns(6)).toBe('6-10');
    expect(getBucketForRuns(10)).toBe('6-10');
    expect(getBucketForRuns(11)).toBe('11+');
    expect(getBucketForRuns(24)).toBe('11+');

    expect(calculatePredictionPoints('0-5', '0-5')).toBe(10);
    expect(calculatePredictionPoints('0-5', '6-10')).toBe(3);
    expect(calculatePredictionPoints('0-5', '11+')).toBe(0);
    expect(calculatePredictionPoints('6-10', '0-5')).toBe(3);
    expect(calculatePredictionPoints('6-10', '6-10')).toBe(10);
    expect(calculatePredictionPoints('6-10', '11+')).toBe(3);
    expect(calculatePredictionPoints('11+', '0-5')).toBe(0);
    expect(calculatePredictionPoints('11+', '6-10')).toBe(3);
    expect(calculatePredictionPoints('11+', '11+')).toBe(10);
  });
});
