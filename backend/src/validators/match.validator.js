import { z } from 'zod';
import { PREDICTION_BUCKETS } from '../models/Prediction.js';

export const predictionSchema = z.object({
  innings: z.coerce.number().int().min(1).max(2),
  over: z.coerce.number().int().min(1).max(50),
  bucket: z.enum(PREDICTION_BUCKETS, {
    error: `Bucket must be one of: ${PREDICTION_BUCKETS.join(', ')}`,
  }),
});

export const simulateSchema = z
  .object({
    outcome: z
      .enum(['dot', 'single', 'double', 'triple', 'four', 'six', 'wicket', 'wide', 'noball'])
      .optional(),
  })
  .default({});

export const chatSchema = z.object({
  text: z
    .string({ error: 'Message text is required' })
    .trim()
    .min(1, 'Message cannot be empty')
    .max(500, 'Message must not exceed 500 characters'),
});

export const askSchema = z.object({
  question: z
    .string({ error: 'Question is required' })
    .trim()
    .min(2, 'Question is too short')
    .max(300, 'Question must not exceed 300 characters'),
});

export const ballsQuerySchema = z.object({
  since: z.coerce.number().int().min(0).default(0),
});
