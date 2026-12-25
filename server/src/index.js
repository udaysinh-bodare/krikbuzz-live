import http from 'http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { closePool, checkDbHealth } from './config/db.js';
import { eventBroker } from './config/redis.js';
import { initDatabase } from './database/initDb.js';
import { seedDatabase } from './database/seed.js';
import { createWsHub } from './websocket/wsHub.js';
import { matchSimulator } from './simulator/matchSimulator.js';
import { logger } from './utils/logger.js';

async function bootstrap() {
  // 1. Initialize optional Redis Pub/Sub broker (falls back cleanly to in-process memory)
  await eventBroker.init();

  // 2. Ensure schema & seed data exist (allows zero-manual-DB-editing demo startup!)
  const dbCheck = await checkDbHealth();
  if (dbCheck.status === 'connected') {
    await initDatabase({ close: false });
    await seedDatabase({ close: false });
  } else {
    logger.warn('MySQL not yet reachable with current env config; attempting initDatabase...', {
      message: dbCheck.message,
    });
    try {
      await initDatabase({ close: false });
      await seedDatabase({ close: false });
    } catch (err) {
      logger.error('Could not initialize MySQL database. Verify MYSQL_* or DATABASE_URL in .env.', {
        err: err.message,
      });
      throw err;
    }
  }

  // 3. Create Express app + native HTTP server + WebSocket Hub on /ws
  const app = createApp();
  const server = http.createServer(app);
  const wsHub = createWsHub({ server });
  app.locals.wsHub = wsHub;

  // 4. Start listening
  server.listen(env.port, () => {
    logger.info(`Krikbuzz Live API listening on http://localhost:${env.port}`);
    logger.info(`WebSocket endpoint ready at ws://localhost:${env.port}/ws?matchId=${env.simulatorMatchId}`);

    if (env.simulatorEnabled && env.simulatorAutoStart) {
      matchSimulator.start(env.simulatorMatchId, env.simulatorIntervalMs);
    }
  });

  // 5. Graceful shutdown
  const shutdown = async (signal) => {
    logger.info(`Received ${signal}. Shutting down gracefully...`);
    matchSimulator.stopAll();
    await wsHub.close();
    await new Promise((resolve) => server.close(() => resolve()));
    await eventBroker.close();
    await closePool();
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  logger.error('Fatal startup error', { err: err.message });
  process.exit(1);
});
