import mongoose from 'mongoose';

export const PREDICTION_BUCKETS = ['0-5', '6-10', '11+'];
export const PREDICTION_STATUSES = ['pending', 'scored', 'void'];

const predictionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    userName: {
      type: String,
      required: true,
      trim: true,
    },
    matchId: {
      type: String,
      required: true,
      trim: true,
    },
    // Unique monotonic innings identifier across repeated demo match cycles
    innings: {
      type: Number,
      required: true,
      min: 1,
    },
    // Display innings (1 or 2) for UI rendering
    displayInnings: {
      type: Number,
      enum: [1, 2],
      required: true,
    },
    matchCycle: {
      type: Number,
      required: true,
      min: 1,
    },
    // 1-based over number
    over: {
      type: Number,
      required: true,
      min: 1,
    },
    bucket: {
      type: String,
      enum: PREDICTION_BUCKETS,
      required: true,
    },
    status: {
      type: String,
      enum: PREDICTION_STATUSES,
      default: 'pending',
      required: true,
    },
    points: {
      type: Number,
      default: 0,
      min: 0,
    },
    actualRuns: {
      type: Number,
      default: null,
    },
    actualBucket: {
      type: String,
      enum: [null, ...PREDICTION_BUCKETS],
      default: null,
    },
    scoredAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    toJSON: {
      transform(_doc, ret) {
        ret.id = ret._id?.toString();
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Mandatory unique compound index preventing duplicate predictions per user/match/innings/over
predictionSchema.index({ userId: 1, matchId: 1, innings: 1, over: 1 }, { unique: true });
predictionSchema.index({ matchId: 1, status: 1, innings: 1, over: 1 });
predictionSchema.index({ matchId: 1, status: 1, userId: 1 });

export const Prediction =
  mongoose.models.Prediction || mongoose.model('Prediction', predictionSchema);
