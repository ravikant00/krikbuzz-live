import { calculateRunRate, formatOvers } from '../utils/scoring.js';
import { DEFAULT_TEAMS } from './ballGenerator.js';

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function getTeamByName(state, teamName) {
  return state.teamA.name === teamName ? state.teamA : state.teamB;
}

function findOrCreateBatterStat(stats, name, team) {
  let entry = stats.find((item) => item.name === name && item.team === team);
  if (!entry) {
    entry = { name, team, runs: 0, balls: 0, fours: 0, sixes: 0, isOut: false, dismissal: null };
    stats.push(entry);
  }
  return entry;
}

function findOrCreateBowlerStat(stats, name, team) {
  let entry = stats.find((item) => item.name === name && item.team === team);
  if (!entry) {
    entry = { name, team, legalBalls: 0, runsConceded: 0, wickets: 0, wides: 0, noBalls: 0 };
    stats.push(entry);
  }
  return entry;
}

function getBowlerPool(bowlingTeam) {
  // Use lower-order/all-rounder bowlers (last 5 players)
  return bowlingTeam.players.slice(6);
}

function formatShortLabel(outcome) {
  if (outcome.isWicket) return 'W';
  if (outcome.extraType === 'wide') return outcome.extraRuns > 1 ? `${outcome.extraRuns}Wd` : 'Wd';
  if (outcome.extraType === 'noball') {
    return outcome.batterRuns > 0 ? `${outcome.batterRuns}Nb` : 'Nb';
  }
  if (outcome.batterRuns === 0) return '•';
  return String(outcome.batterRuns);
}

function formatDismissalText(dismissalType, bowler) {
  switch (dismissalType) {
    case 'bowled':
      return `b ${bowler}`;
    case 'caught':
      return `c field b ${bowler}`;
    case 'lbw':
      return `lbw b ${bowler}`;
    case 'runout':
      return 'run out';
    default:
      return `out b ${bowler}`;
  }
}

export function createInningsLineup(battingTeam, bowlingTeam) {
  const bowlers = getBowlerPool(bowlingTeam);
  const striker = battingTeam.players[0];
  const nonStriker = battingTeam.players[1];
  const currentBowler = bowlers[0];

  return {
    striker,
    nonStriker,
    currentBowler,
    nextBatterIndex: 2,
    nextBowlerIndex: 1,
    battingStats: [
      { name: striker, team: battingTeam.name, runs: 0, balls: 0, fours: 0, sixes: 0, isOut: false, dismissal: null },
      { name: nonStriker, team: battingTeam.name, runs: 0, balls: 0, fours: 0, sixes: 0, isOut: false, dismissal: null },
    ],
    bowlingStats: [
      { name: currentBowler, team: bowlingTeam.name, legalBalls: 0, runsConceded: 0, wickets: 0, wides: 0, noBalls: 0 },
    ],
  };
}

export function createInitialMatchState({
  matchId = 'demo',
  oversLimit = 10,
  matchCycle = 1,
  lastSeq = 0,
  globalInnings = 1,
  teamA = DEFAULT_TEAMS.teamA,
  teamB = DEFAULT_TEAMS.teamB,
  previousInnings = [],
  lastResult = null,
} = {}) {
  const battingTeamObj = clone(teamA);
  const bowlingTeamObj = clone(teamB);
  const lineup = createInningsLineup(battingTeamObj, bowlingTeamObj);

  return {
    matchId,
    title: `${battingTeamObj.name} vs ${bowlingTeamObj.name}`,
    venue: 'Krikbuzz Arena',
    teamA: battingTeamObj,
    teamB: bowlingTeamObj,
    status: 'live',
    oversLimit,
    matchCycle,
    currentInnings: 1,
    globalInnings,
    battingTeam: battingTeamObj.name,
    bowlingTeam: bowlingTeamObj.name,
    target: null,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    deliveryCount: 0,
    currentOver: 1,
    currentOverLegalBalls: 0,
    currentOverRuns: 0,
    currentOverDeliveries: 0,
    currentOverStarted: false,
    lastSeq,
    ...lineup,
    recentBalls: [],
    previousInnings: clone(previousInnings),
    lastResult,
  };
}

/**
 * Pure cricket scoring engine.
 * Applies a single delivery outcome to a match state without mutating the input.
 *
 * Strictly guarantees:
 * - Wides & no-balls increment seq and deliveryCount, NOT legalBalls or currentOverLegalBalls.
 * - First delivery of an over (including wide or no-ball) sets currentOverStarted = true.
 * - Only 6 legal deliveries complete an over.
 * - `seq` never resets across innings or demo match cycles.
 */
export function applyDelivery(inputState, rawOutcome) {
  const state = clone(inputState);

  const extraType = rawOutcome.extraType ?? null;
  const isWide = extraType === 'wide';
  const isNoBall = extraType === 'noball';
  const isLegal = isWide || isNoBall ? false : rawOutcome.isLegal !== false;
  const batterRuns = isWide ? 0 : Math.max(0, Number(rawOutcome.batterRuns) || 0);
  const extraRuns = isWide || isNoBall ? Math.max(1, Number(rawOutcome.extraRuns) || 1) : Math.max(0, Number(rawOutcome.extraRuns) || 0);
  const totalRuns = batterRuns + extraRuns;
  const isWicket = !isWide && !isNoBall && Boolean(rawOutcome.isWicket);
  const dismissalType = isWicket ? rawOutcome.dismissalType || 'bowled' : null;

  const outcome = { batterRuns, extraRuns, extraType, isLegal, isWicket, dismissalType };

  const activeInnings = state.currentInnings;
  const activeGlobalInnings = state.globalInnings;
  const activeMatchCycle = state.matchCycle;
  const activeOver = state.currentOver;
  const activeBatter = state.striker;
  const activeNonStriker = state.nonStriker;
  const activeBowler = state.currentBowler;

  const nextSeq = state.lastSeq + 1;
  const deliveryNumber = state.currentOverDeliveries + 1;
  const ballInOver = Math.min(6, state.currentOverLegalBalls + 1);

  // Any delivery (even wide/no-ball) locks predictions for this over
  state.currentOverStarted = true;
  state.lastSeq = nextSeq;
  state.deliveryCount += 1;
  state.currentOverDeliveries = deliveryNumber;
  state.currentOverRuns += totalRuns;
  state.runs += totalRuns;

  const batterStat = findOrCreateBatterStat(state.battingStats, activeBatter, state.battingTeam);
  const bowlerStat = findOrCreateBowlerStat(state.bowlingStats, activeBowler, state.bowlingTeam);

  if (!isWide) {
    batterStat.runs += batterRuns;
    if (isLegal) {
      batterStat.balls += 1;
    }
    if (batterRuns === 4) batterStat.fours += 1;
    if (batterRuns === 6) batterStat.sixes += 1;
  }

  bowlerStat.runsConceded += totalRuns;
  if (isWide) bowlerStat.wides += 1;
  if (isNoBall) bowlerStat.noBalls += 1;

  if (isLegal) {
    state.legalBalls += 1;
    state.currentOverLegalBalls += 1;
    bowlerStat.legalBalls += 1;
  }

  if (isWicket) {
    state.wickets += 1;
    batterStat.isOut = true;
    batterStat.dismissal = formatDismissalText(dismissalType, activeBowler);
    if (dismissalType !== 'runout') {
      bowlerStat.wickets += 1;
    }
  }

  // Score snapshot IMMEDIATELY after this delivery (before any innings transition resets display counters)
  const scoreSnapshot = {
    runs: state.runs,
    wickets: state.wickets,
    overs: formatOvers(state.legalBalls),
    legalBalls: state.legalBalls,
    runRate: calculateRunRate(state.runs, state.legalBalls),
  };

  const committedAt = new Date();
  const ball = {
    matchId: state.matchId,
    matchCycle: activeMatchCycle,
    seq: nextSeq,
    innings: activeInnings,
    globalInnings: activeGlobalInnings,
    over: activeOver,
    ballInOver,
    deliveryNumber,
    batter: activeBatter,
    nonStriker: activeNonStriker,
    bowler: activeBowler,
    batterRuns,
    extraRuns,
    totalRuns,
    extraType,
    isLegal,
    isWicket,
    dismissalType,
    score: scoreSnapshot,
    commentary: null,
    commentaryStatus: 'pending',
    commentarySource: null,
    commentaryAttempts: 0,
    commentaryLastError: null,
    committedAt,
  };

  state.recentBalls = [
    ...state.recentBalls,
    {
      seq: nextSeq,
      over: activeOver,
      ballInOver,
      label: formatShortLabel(outcome),
      totalRuns,
      extraType,
      isWicket,
      isLegal,
    },
  ].slice(-12);

  // Determine events and transitions
  const events = {
    overCompleted: false,
    overNumber: null,
    overRuns: null,
    completedGlobalInnings: activeGlobalInnings,
    inningsCompleted: false,
    matchCompleted: false,
    newCycleStarted: false,
    previousInningsRecord: null,
    unfinishedFinalOver: null,
    resultText: null,
  };

  const battingTeamObj = getTeamByName(state, state.battingTeam);
  const bowlingTeamObj = getTeamByName(state, state.bowlingTeam);

  // Bring in new batter after wicket if innings continues
  if (isWicket && state.wickets < 10) {
    const incomingBatter = battingTeamObj.players[state.nextBatterIndex];
    if (incomingBatter) {
      state.striker = incomingBatter;
      state.nextBatterIndex += 1;
      findOrCreateBatterStat(state.battingStats, incomingBatter, state.battingTeam);
    }
  } else if (!isWide && batterRuns % 2 === 1) {
    // Rotate strike on odd batter runs (1 or 3)
    const temp = state.striker;
    state.striker = state.nonStriker;
    state.nonStriker = temp;
  }

  const maxLegalBalls = state.oversLimit * 6;
  const targetReached = state.currentInnings === 2 && state.target !== null && state.runs >= state.target;
  const allOut = state.wickets >= 10;
  const oversFinished = state.legalBalls >= maxLegalBalls;

  // Over completion check (only after 6 legal balls!)
  if (state.currentOverLegalBalls === 6) {
    events.overCompleted = true;
    events.overNumber = activeOver;
    events.overRuns = state.currentOverRuns;

    state.currentOver += 1;
    state.currentOverLegalBalls = 0;
    state.currentOverRuns = 0;
    state.currentOverDeliveries = 0;
    state.currentOverStarted = false;

    // Rotate strike at end of over
    const temp = state.striker;
    state.striker = state.nonStriker;
    state.nonStriker = temp;

    // Rotate bowler for next over
    const bowlers = getBowlerPool(bowlingTeamObj);
    const nextBowler = bowlers[state.nextBowlerIndex % bowlers.length];
    state.nextBowlerIndex += 1;
    state.currentBowler = nextBowler;
    findOrCreateBowlerStat(state.bowlingStats, nextBowler, state.bowlingTeam);
  }

  // Innings completion check
  if (targetReached || allOut || oversFinished) {
    events.inningsCompleted = true;

    // If innings ended before completing the active over, mark unfinished final over for voiding
    if (!events.overCompleted && state.currentOverStarted) {
      events.unfinishedFinalOver = {
        globalInnings: activeGlobalInnings,
        over: activeOver,
      };
    }

    let resultText = null;
    if (state.currentInnings === 2) {
      events.matchCompleted = true;
      if (state.runs >= state.target) {
        const wicketsLeft = Math.max(0, 10 - state.wickets);
        resultText = `${state.battingTeam} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? '' : 's'}`;
      } else if (state.runs === state.target - 1) {
        resultText = 'Match tied';
      } else {
        const runsMargin = state.target - 1 - state.runs;
        resultText = `${state.bowlingTeam} won by ${runsMargin} run${runsMargin === 1 ? '' : 's'}`;
      }
      events.resultText = resultText;
      state.lastResult = resultText;
    }

    const summaryRecord = {
      matchCycle: activeMatchCycle,
      innings: activeInnings,
      globalInnings: activeGlobalInnings,
      battingTeam: state.battingTeam,
      bowlingTeam: state.bowlingTeam,
      runs: state.runs,
      wickets: state.wickets,
      legalBalls: state.legalBalls,
      overs: scoreSnapshot.overs,
      runRate: scoreSnapshot.runRate,
      target: state.target,
      result: resultText,
      battingStats: clone(state.battingStats),
      bowlingStats: clone(state.bowlingStats),
      summary: [],
      completedAt: committedAt,
    };

    events.previousInningsRecord = summaryRecord;
    state.previousInnings = [...state.previousInnings, summaryRecord].slice(-10);

    if (state.currentInnings === 1) {
      // Transition to 2nd innings (preserve lastSeq!)
      const nextBattingObj = bowlingTeamObj;
      const nextBowlingObj = battingTeamObj;
      const lineup = createInningsLineup(nextBattingObj, nextBowlingObj);

      state.target = state.runs + 1;
      state.currentInnings = 2;
      state.globalInnings = activeGlobalInnings + 1;
      state.battingTeam = nextBattingObj.name;
      state.bowlingTeam = nextBowlingObj.name;
      state.runs = 0;
      state.wickets = 0;
      state.legalBalls = 0;
      state.deliveryCount = 0;
      state.currentOver = 1;
      state.currentOverLegalBalls = 0;
      state.currentOverRuns = 0;
      state.currentOverDeliveries = 0;
      state.currentOverStarted = false;
      state.recentBalls = [];
      Object.assign(state, lineup);
    } else {
      // Demo match completed -> start a new match cycle cleanly while NEVER resetting lastSeq
      events.newCycleStarted = true;
      const nextCycle = activeMatchCycle + 1;
      const nextBattingObj = state.teamA;
      const nextBowlingObj = state.teamB;
      const lineup = createInningsLineup(nextBattingObj, nextBowlingObj);

      state.matchCycle = nextCycle;
      state.currentInnings = 1;
      state.globalInnings = activeGlobalInnings + 1;
      state.battingTeam = nextBattingObj.name;
      state.bowlingTeam = nextBowlingObj.name;
      state.target = null;
      state.runs = 0;
      state.wickets = 0;
      state.legalBalls = 0;
      state.deliveryCount = 0;
      state.currentOver = 1;
      state.currentOverLegalBalls = 0;
      state.currentOverRuns = 0;
      state.currentOverDeliveries = 0;
      state.currentOverStarted = false;
      state.recentBalls = [];
      Object.assign(state, lineup);
    }
  }

  return { nextState: state, ball, events };
}
