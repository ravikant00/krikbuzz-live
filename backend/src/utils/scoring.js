export const BUCKET_ORDER = ['0-5', '6-10', '11+'];

/**
 * Formats cricket overs strictly from legal balls (never as decimal math).
 * Example: 15 legal balls => "2.3"
 */
export function formatOvers(legalBalls) {
  const safeBalls = Math.max(0, Math.floor(Number(legalBalls) || 0));
  const completedOvers = Math.floor(safeBalls / 6);
  const remainingBalls = safeBalls % 6;
  return `${completedOvers}.${remainingBalls}`;
}

/**
 * Calculates cricket run rate using legalBalls / 6.
 * Example: 30 runs after 15 legal balls => 12.00
 */
export function calculateRunRate(totalRuns, legalBalls) {
  const safeBalls = Math.max(0, Number(legalBalls) || 0);
  if (safeBalls === 0) return 0;
  const safeRuns = Math.max(0, Number(totalRuns) || 0);
  return Number((safeRuns / (safeBalls / 6)).toFixed(2));
}

export function calculateRequiredRunRate(target, currentRuns, oversLimit, legalBalls) {
  if (!target || target <= 0) return null;
  const runsNeeded = target - currentRuns;
  if (runsNeeded <= 0) return 0;
  const ballsRemaining = oversLimit * 6 - legalBalls;
  if (ballsRemaining <= 0) return null;
  return Number((runsNeeded / (ballsRemaining / 6)).toFixed(2));
}

export function getBucketForRuns(runs) {
  const safeRuns = Math.max(0, Number(runs) || 0);
  if (safeRuns <= 5) return '0-5';
  if (safeRuns <= 10) return '6-10';
  return '11+';
}

/**
 * Scoring matrix:
 * Exact bucket = 10 points
 * Adjacent bucket = 3 points
 * Non-adjacent bucket = 0 points
 */
export function calculatePredictionPoints(predictedBucket, actualBucket) {
  const predIndex = BUCKET_ORDER.indexOf(predictedBucket);
  const actualIndex = BUCKET_ORDER.indexOf(actualBucket);
  if (predIndex === -1 || actualIndex === -1) return 0;
  const diff = Math.abs(predIndex - actualIndex);
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}

/**
 * Computes the currently eligible upcoming prediction target so the frontend never guesses.
 * - If currentOver has NOT started (no deliveries including wides/no-balls), currentOver is eligible.
 * - If currentOver HAS started, next over (currentOver + 1) is eligible if within oversLimit.
 */
export function getPredictionTarget(match) {
  if (!match) {
    return null;
  }

  const oversLimit = match.oversLimit || 10;
  const currentOver = match.currentOver || 1;
  const currentOverStarted = Boolean(match.currentOverStarted);

  if (match.status !== 'live') {
    return {
      innings: match.globalInnings,
      displayInnings: match.currentInnings,
      over: currentOver,
      locked: true,
      eligible: false,
      currentOver,
      currentOverStarted,
      reason: 'Match is not live',
    };
  }

  if (!currentOverStarted && currentOver <= oversLimit) {
    return {
      innings: match.globalInnings,
      displayInnings: match.currentInnings,
      over: currentOver,
      locked: false,
      eligible: true,
      currentOver,
      currentOverStarted: false,
      reason: `Predictions open for Over ${currentOver}`,
    };
  }

  const nextOver = currentOver + 1;
  if (nextOver <= oversLimit) {
    return {
      innings: match.globalInnings,
      displayInnings: match.currentInnings,
      over: nextOver,
      locked: false,
      eligible: true,
      currentOver,
      currentOverStarted: true,
      reason: `Over ${currentOver} locked. Predictions open for Over ${nextOver}`,
    };
  }

  return {
    innings: match.globalInnings,
    displayInnings: match.currentInnings,
    over: currentOver,
    locked: true,
    eligible: false,
    currentOver,
    currentOverStarted: true,
    reason: `Final over (Over ${currentOver}) has already started`,
  };
}
