import mongoose from 'mongoose';

const teamSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    shortName: { type: String, required: true, trim: true },
    players: { type: [String], default: [] },
  },
  { _id: false }
);

const batterStatSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    team: { type: String, required: true },
    runs: { type: Number, default: 0, min: 0 },
    balls: { type: Number, default: 0, min: 0 },
    fours: { type: Number, default: 0, min: 0 },
    sixes: { type: Number, default: 0, min: 0 },
    isOut: { type: Boolean, default: false },
    dismissal: { type: String, default: null },
  },
  { _id: false }
);

const bowlerStatSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    team: { type: String, required: true },
    legalBalls: { type: Number, default: 0, min: 0 },
    runsConceded: { type: Number, default: 0, min: 0 },
    wickets: { type: Number, default: 0, min: 0 },
    wides: { type: Number, default: 0, min: 0 },
    noBalls: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const recentBallSchema = new mongoose.Schema(
  {
    seq: { type: Number, required: true },
    over: { type: Number, required: true },
    ballInOver: { type: Number, required: true },
    label: { type: String, required: true },
    totalRuns: { type: Number, required: true },
    extraType: { type: String, enum: [null, 'wide', 'noball'], default: null },
    isWicket: { type: Boolean, default: false },
    isLegal: { type: Boolean, default: true },
  },
  { _id: false }
);

const inningsResultSchema = new mongoose.Schema(
  {
    matchCycle: { type: Number, required: true },
    innings: { type: Number, required: true },
    globalInnings: { type: Number, required: true },
    battingTeam: { type: String, required: true },
    bowlingTeam: { type: String, required: true },
    runs: { type: Number, required: true },
    wickets: { type: Number, required: true },
    legalBalls: { type: Number, required: true },
    overs: { type: String, required: true },
    runRate: { type: Number, required: true },
    target: { type: Number, default: null },
    result: { type: String, default: null },
    battingStats: { type: [batterStatSchema], default: [] },
    bowlingStats: { type: [bowlerStatSchema], default: [] },
    summary: { type: [String], default: [] },
    completedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const matchSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      match: [/^[a-zA-Z0-9_-]+$/, 'Invalid matchId format'],
    },
    title: { type: String, required: true, trim: true },
    venue: { type: String, default: 'Krikbuzz Arena' },
    teamA: { type: teamSchema, required: true },
    teamB: { type: teamSchema, required: true },
    status: {
      type: String,
      enum: ['live', 'completed'],
      default: 'live',
      required: true,
    },
    oversLimit: { type: Number, default: 10, min: 1, max: 50 },
    matchCycle: { type: Number, default: 1, min: 1 },
    currentInnings: { type: Number, enum: [1, 2], default: 1 },
    globalInnings: { type: Number, default: 1, min: 1 },
    battingTeam: { type: String, required: true },
    bowlingTeam: { type: String, required: true },
    target: { type: Number, default: null },
    runs: { type: Number, default: 0, min: 0 },
    wickets: { type: Number, default: 0, min: 0, max: 10 },
    legalBalls: { type: Number, default: 0, min: 0 },
    deliveryCount: { type: Number, default: 0, min: 0 },
    currentOver: { type: Number, default: 1, min: 1 },
    currentOverLegalBalls: { type: Number, default: 0, min: 0, max: 5 },
    currentOverRuns: { type: Number, default: 0, min: 0 },
    currentOverDeliveries: { type: Number, default: 0, min: 0 },
    currentOverStarted: { type: Boolean, default: false },
    lastSeq: { type: Number, default: 0, min: 0 },
    striker: { type: String, required: true },
    nonStriker: { type: String, required: true },
    currentBowler: { type: String, required: true },
    nextBatterIndex: { type: Number, default: 2 },
    nextBowlerIndex: { type: Number, default: 1 },
    battingStats: { type: [batterStatSchema], default: [] },
    bowlingStats: { type: [bowlerStatSchema], default: [] },
    recentBalls: { type: [recentBallSchema], default: [] },
    previousInnings: { type: [inningsResultSchema], default: [] },
    lastResult: { type: String, default: null },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

export const Match = mongoose.models.Match || mongoose.model('Match', matchSchema);
