import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import mysql from 'mysql2/promise';
import { buildPoolConfig, closePool, getPool } from '../config/db.js';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function initDatabase({ close = false } = {}) {
  // Ensure database exists when using discrete MySQL host/user/password settings
  if (!env.databaseUrl) {
    const adminConn = await mysql.createConnection(buildPoolConfig(false));
    try {
      await adminConn.query(
        `CREATE DATABASE IF NOT EXISTS \`${env.mysqlDatabase.replace(/`/g, '')}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
      );
      logger.info(`Database ensured: ${env.mysqlDatabase}`);
    } finally {
      await adminConn.end();
    }
  }

  const schemaPath = path.join(__dirname, 'schema.sql');
  const rawSql = await fs.readFile(schemaPath, 'utf8');

  // Execute each CREATE TABLE statement safely without requiring multipleStatements=true
  const statements = rawSql
    .split(/;\s*(?:\r?\n|$)/)
    .map((s) =>
      s
        .split(/\r?\n/)
        .filter((line) => !line.trim().startsWith('--'))
        .join('\n')
        .trim()
    )
    .filter(Boolean);

  const pool = getPool();
  for (const stmt of statements) {
    await pool.query(stmt);
  }

  logger.info(`Schema initialized (${statements.length} statements applied).`);
  if (close) {
    await closePool();
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  initDatabase({ close: true })
    .then(() => process.exit(0))
    .catch((err) => {
      logger.error('Database initialization failed', { err: err.message });
      process.exit(1);
    });
}
