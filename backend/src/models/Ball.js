import mongoose from 'mongoose';

const scoreSnapshotSchema = new mongoose.Schema(
  {
    runs: { type: Number, required: true, min: 0 },
    wickets: { type: Number, required: true, min: 0, max: 10 },
    overs: { type: String, required: true },
    legalBalls: { type: Number, required: true, min: 0 },
    runRate: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const ballSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true, trim: true },
    matchCycle: { type: Number, required: true, min: 1 },
    seq: { type: Number, required: true, min: 1 },
    innings: { type: Number, enum: [1, 2], required: true },
    globalInnings: { type: Number, required: true, min: 1 },
    over: { type: Number, required: true, min: 1 },
    ballInOver: { type: Number, required: true, min: 1, max: 6 },
    deliveryNumber: { type: Number, required: true, min: 1 },
    batter: { type: String, required: true },
    nonStriker: { type: String, required: true },
    bowler: { type: String, required: true },
    batterRuns: { type: Number, required: true, default: 0, min: 0 },
    extraRuns: { type: Number, required: true, default: 0, min: 0 },
    totalRuns: { type: Number, required: true, min: 0 },
    extraType: { type: String, enum: [null, 'wide', 'noball'], default: null },
    isLegal: { type: Boolean, required: true },
    isWicket: { type: Boolean, default: false },
    dismissalType: {
      type: String,
      enum: [null, 'bowled', 'caught', 'lbw', 'runout'],
      default: null,
    },
    score: { type: scoreSnapshotSchema, required: true },
    commentary: { type: String, default: null },
    commentaryStatus: {
      type: String,
      enum: ['pending', 'completed', 'fallback', 'failed'],
      default: 'pending',
    },
    commentarySource: {
      type: String,
      enum: [null, 'ai', 'fallback'],
      default: null,
    },
    commentaryAttempts: { type: Number, default: 0, min: 0 },
    commentaryLastError: { type: String, default: null },
    committedAt: { type: Date, default: Date.now },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Mandatory unique compound index for strictly increasing ball sequences per match
ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });
ballSchema.index({ matchId: 1, globalInnings: 1, over: 1 });
ballSchema.index({ commentaryStatus: 1, createdAt: 1 });

export const Ball = mongoose.models.Ball || mongoose.model('Ball', ballSchema);
