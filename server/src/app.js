import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { checkDbHealth } from './config/db.js';
import { eventBroker } from './config/redis.js';
import { matchSimulator } from './simulator/matchSimulator.js';
import { getActiveAiProvider } from './services/aiService.js';
import authRoutes from './routes/authRoutes.js';
import matchRoutes from './routes/matchRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

export function createApp() {
  const app = express();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  app.use(
    cors({
      origin(origin, callback) {
        // Allow requests with no origin (curl, mobile apps, tests, Postman)
        if (!origin) return callback(null, true);
        if (env.corsOrigins.includes('*') || env.corsOrigins.includes(origin)) {
          return callback(null, true);
        }
        // Allow Vercel preview subdomains if configured origin ends with .vercel.app
        if (origin.endsWith('.vercel.app') && env.corsOrigins.some((o) => o.endsWith('.vercel.app'))) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', async (_req, res) => {
    const db = await checkDbHealth();
    res.status(200).json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      db: db.status,
      simulator: matchSimulator.getStatus(),
      broker: eventBroker.getStatus(),
      aiProvider: getActiveAiProvider(),
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/matches', matchRoutes);
  app.use('/api/admin', adminRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
