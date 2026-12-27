import { Router } from 'express';
import { getMe, login, signup } from '../controllers/auth.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { authLimiter } from '../middleware/rateLimiter.js';
import { validateBody } from '../middleware/validate.js';
import { loginSchema, signupSchema } from '../validators/auth.validator.js';

export function createAuthRouter({ authMiddleware = requireAuth } = {}) {
  const router = Router();

  router.post('/signup', authLimiter, validateBody(signupSchema), signup);
  router.post('/login', authLimiter, validateBody(loginSchema), login);
  router.get('/me', authMiddleware, getMe);

  return router;
}

export default createAuthRouter();
