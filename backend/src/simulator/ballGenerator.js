export const DEFAULT_TEAMS = {
  teamA: {
    name: 'Mumbai Mavericks',
    shortName: 'MM',
    players: [
      'Arjun Sharma',
      'Vikram Rao',
      'Kabir Nair',
      'Rohan Mehta',
      'Dev Patel',
      'Karan Joshi',
      'Siddharth Iyer',
      'Nikhil Verma',
      'Pranav Kulkarni',
      'Harsh Deshmukh',
      'Ankit Bhatia',
    ],
  },
  teamB: {
    name: 'Delhi Titans',
    shortName: 'DT',
    players: [
      'Aarav Singh',
      'Rishabh Malhotra',
      'Rahul Verma',
      'Ishaan Kapoor',
      'Varun Khanna',
      'Yash Gupta',
      'Manav Arora',
      'Tarun Sethi',
      'Aditya Mishra',
      'Deepak Chawla',
      'Kunal Tiwari',
    ],
  },
};

export const DISMISSAL_TYPES = ['bowled', 'caught', 'lbw', 'runout'];

/**
 * Normalizes an explicit outcome name (used by tests & optional admin /simulate override).
 */
export function buildExplicitOutcome(outcomeName) {
  switch (outcomeName) {
    case 'dot':
      return { batterRuns: 0, extraRuns: 0, extraType: null, isLegal: true, isWicket: false, dismissalType: null };
    case 'single':
      return { batterRuns: 1, extraRuns: 0, extraType: null, isLegal: true, isWicket: false, dismissalType: null };
    case 'double':
      return { batterRuns: 2, extraRuns: 0, extraType: null, isLegal: true, isWicket: false, dismissalType: null };
    case 'triple':
      return { batterRuns: 3, extraRuns: 0, extraType: null, isLegal: true, isWicket: false, dismissalType: null };
    case 'four':
      return { batterRuns: 4, extraRuns: 0, extraType: null, isLegal: true, isWicket: false, dismissalType: null };
    case 'six':
      return { batterRuns: 6, extraRuns: 0, extraType: null, isLegal: true, isWicket: false, dismissalType: null };
    case 'wicket':
      return { batterRuns: 0, extraRuns: 0, extraType: null, isLegal: true, isWicket: true, dismissalType: 'caught' };
    case 'wide':
      return { batterRuns: 0, extraRuns: 1, extraType: 'wide', isLegal: false, isWicket: false, dismissalType: null };
    case 'noball':
      return { batterRuns: 0, extraRuns: 1, extraType: 'noball', isLegal: false, isWicket: false, dismissalType: null };
    default:
      throw new Error(`Unsupported delivery outcome: ${outcomeName}`);
  }
}

/**
 * Generates a realistic cricket delivery outcome without combining incompatible events.
 */
export function generateBallOutcome(rng = Math.random) {
  const roll = rng();

  if (roll < 0.28) {
    return { batterRuns: 0, extraRuns: 0, extraType: null, isLegal: true, isWicket: false, dismissalType: null };
  }
  if (roll < 0.56) {
    return { batterRuns: 1, extraRuns: 0, extraType: null, isLegal: true, isWicket: false, dismissalType: null };
  }
  if (roll < 0.68) {
    return { batterRuns: 2, extraRuns: 0, extraType: null, isLegal: true, isWicket: false, dismissalType: null };
  }
  if (roll < 0.71) {
    return { batterRuns: 3, extraRuns: 0, extraType: null, isLegal: true, isWicket: false, dismissalType: null };
  }
  if (roll < 0.83) {
    return { batterRuns: 4, extraRuns: 0, extraType: null, isLegal: true, isWicket: false, dismissalType: null };
  }
  if (roll < 0.9) {
    return { batterRuns: 6, extraRuns: 0, extraType: null, isLegal: true, isWicket: false, dismissalType: null };
  }
  if (roll < 0.95) {
    const dismissalType = DISMISSAL_TYPES[Math.floor(rng() * DISMISSAL_TYPES.length)];
    return { batterRuns: 0, extraRuns: 0, extraType: null, isLegal: true, isWicket: true, dismissalType };
  }
  if (roll < 0.98) {
    return { batterRuns: 0, extraRuns: 1, extraType: 'wide', isLegal: false, isWicket: false, dismissalType: null };
  }

  // No-ball with optional compatible batter runs (no dismissal)
  const nbBatterRoll = rng();
  let nbRuns = 0;
  if (nbBatterRoll > 0.85) nbRuns = 4;
  else if (nbBatterRoll > 0.6) nbRuns = 1;
  else if (nbBatterRoll > 0.45) nbRuns = 2;
  return {
    batterRuns: nbRuns,
    extraRuns: 1,
    extraType: 'noball',
    isLegal: false,
    isWicket: false,
    dismissalType: null,
  };
}
