import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createAdminRouter } from './routes/admin.routes.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { createMatchRouter } from './routes/match.routes.js';

export function createApp({
  allowedOrigins = env.allowedOrigins,
  authMiddleware,
  chatLimiterMiddleware,
  getDeliveryHooks,
  broadcast,
  chatService,
  aiService,
  getSimulatorStatus,
  getWsStats,
  getCommentaryStats,
} = {}) {
  const app = express();

  // Trust the first reverse-proxy hop (Render/Railway/Fly/Nginx) so express-rate-limit
  // reads real client IPs from X-Forwarded-For without sharing one bucket across users.
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet());

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  );

  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));

  // Root status endpoint for default platform probes + mandatory health endpoint
  app.get('/', (_req, res) => {
    res.status(200).json({ status: 'ok', service: 'krikbuzz-live-api', health: '/api/health' });
  });

  // Mandatory health endpoint — exact required response contract
  app.get('/api/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  app.use('/api/auth', createAuthRouter({ authMiddleware }));
  app.use(
    '/api/matches',
    createMatchRouter({
      authMiddleware,
      chatLimiterMiddleware,
      getDeliveryHooks,
      broadcast,
      chatService,
      aiService,
    })
  );
  app.use(
    '/api/admin',
    createAdminRouter({
      authMiddleware,
      getSimulatorStatus,
      getWsStats,
      getCommentaryStats,
    })
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export default createApp();
