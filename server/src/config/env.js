import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load server/.env first, falling back to root .env
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const parseOrigins = (raw) => {
  if (!raw) return ['http://localhost:5173', 'http://127.0.0.1:5173'];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
};

export const env = {
  port: Number(process.env.PORT || 5000),
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: (process.env.NODE_ENV || 'development') === 'production',
  corsOrigins: parseOrigins(process.env.CORS_ORIGINS || process.env.CLIENT_ORIGIN),

  // Database
  databaseUrl: process.env.DATABASE_URL || '',
  mysqlHost: process.env.MYSQL_HOST || '127.0.0.1',
  mysqlPort: Number(process.env.MYSQL_PORT || 3306),
  mysqlUser: process.env.MYSQL_USER || 'root',
  mysqlPassword: process.env.MYSQL_PASSWORD || '',
  mysqlDatabase: process.env.MYSQL_DATABASE || 'krikbuzz_live',
  mysqlPoolSize: Number(process.env.MYSQL_POOL_SIZE || 15),
  mysqlSsl: String(process.env.MYSQL_SSL || 'false').toLowerCase() === 'true',

  // Auth
  jwtSecret: process.env.JWT_SECRET || 'dev-only-krikbuzz-secret-change-in-production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',

  // Seed Accounts
  adminName: process.env.ADMIN_NAME || 'Match Admin',
  adminEmail: (process.env.ADMIN_EMAIL || 'admin@krikbuzz.live').toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD || 'ChangeMeAdmin!2026',

  demoFanName: process.env.DEMO_FAN_NAME || 'Rohit Fan',
  demoFanEmail: (process.env.DEMO_FAN_EMAIL || 'fan@krikbuzz.live').toLowerCase(),
  demoFanPassword: process.env.DEMO_FAN_PASSWORD || 'ChangeMeFan!2026',

  // Simulator
  simulatorEnabled: String(process.env.SIMULATOR_ENABLED ?? 'true').toLowerCase() !== 'false',
  simulatorAutoStart: String(process.env.SIMULATOR_AUTO_START ?? 'true').toLowerCase() !== 'false',
  simulatorMatchId: process.env.SIMULATOR_MATCH_ID || 'demo',
  simulatorIntervalMs: Math.max(500, Number(process.env.SIMULATOR_INTERVAL_MS || 3000)),
  simulatorMatchOvers: Math.max(2, Number(process.env.SIMULATOR_MATCH_OVERS || 20)),
  simulatorRestartDelayMs: Math.max(3000, Number(process.env.SIMULATOR_RESTART_DELAY_MS || 15000)),

  // AI
  aiProvider: (process.env.AI_PROVIDER || 'auto').toLowerCase(),
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-2.0-flash',
  groqApiKey: process.env.GROQ_API_KEY || '',
  groqModel: process.env.GROQ_MODEL || 'llama-3.1-8b-instant',
  aiTimeoutMs: Number(process.env.AI_TIMEOUT_MS || 5000),

  // Redis (optional G1)
  redisUrl: process.env.REDIS_URL || '',
};

if (env.isProd && env.jwtSecret === 'dev-only-krikbuzz-secret-change-in-production') {
  throw new Error('JWT_SECRET must be set to a secure random value in production.');
}
