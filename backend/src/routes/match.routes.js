import { Router } from 'express';
import { createAskController } from '../controllers/ask.controller.js';
import { createChatController } from '../controllers/chat.controller.js';
import { createMatchController } from '../controllers/match.controller.js';
import { createPredictionController } from '../controllers/prediction.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { askLimiter, chatRateLimiter } from '../middleware/rateLimiter.js';
import { requireAdmin } from '../middleware/requireAdmin.js';
import { validateBody, validateQuery } from '../middleware/validate.js';
import {
  askSchema,
  ballsQuerySchema,
  chatSchema,
  predictionSchema,
  simulateSchema,
} from '../validators/match.validator.js';

export function createMatchRouter({
  authMiddleware = requireAuth,
  chatLimiterMiddleware = chatRateLimiter.middleware,
  getDeliveryHooks = () => ({}),
  broadcast = () => {},
  chatService,
  aiService,
} = {}) {
  const router = Router();

  router.param('id', (_req, res, next, id) => {
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) {
      return res.status(400).json({ error: 'Invalid match ID format' });
    }
    return next();
  });

  const matchController = createMatchController({ getDeliveryHooks });
  const predictionController = createPredictionController();
  const chatController = createChatController({ chatService, broadcast });
  const askController = createAskController({ aiService });

  // Match read routes
  router.get('/', matchController.list);
  router.get('/:id', matchController.getOne);
  router.get('/:id/scorecard', matchController.scorecard);
  router.get('/:id/balls', validateQuery(ballsQuerySchema), matchController.balls);

  // Admin simulation route
  router.post(
    '/:id/simulate',
    authMiddleware,
    requireAdmin,
    validateBody(simulateSchema),
    matchController.simulate
  );

  // Predictions & Leaderboard routes
  router.post(
    '/:id/predictions',
    authMiddleware,
    validateBody(predictionSchema),
    predictionController.create
  );
  router.get('/:id/predictions/me', authMiddleware, predictionController.mine);
  router.get('/:id/leaderboard', predictionController.leaderboard);

  // Real-time fan chat routes (auth + rolling 5/10s rate limit + moderation)
  router.post(
    '/:id/chat',
    authMiddleware,
    chatLimiterMiddleware,
    validateBody(chatSchema),
    chatController.post
  );
  router.get('/:id/chat', chatController.history);

  // Grounded AI Ask-the-Match route
  router.post('/:id/ask', askLimiter, validateBody(askSchema), askController.ask);

  return router;
}
