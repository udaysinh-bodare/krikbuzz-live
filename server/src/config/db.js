import mysql from 'mysql2/promise';
import { env } from './env.js';

let pool = null;

export function buildPoolConfig(includeDatabase = true) {
  if (env.databaseUrl) {
    const parsed = new URL(env.databaseUrl);
    const sslParam = parsed.searchParams.get('ssl');
    const needsSsl = env.mysqlSsl || (sslParam && sslParam !== 'false');
    const config = {
      host: parsed.hostname,
      port: Number(parsed.port || 3306),
      user: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
      waitForConnections: true,
      connectionLimit: env.mysqlPoolSize,
      queueLimit: 0,
      enableKeepAlive: true,
      keepAliveInitialDelay: 10000,
      decimalNumbers: true,
      multipleStatements: false,
      allowPublicKeyRetrieval: true,
    };
    if (includeDatabase) {
      const dbName = parsed.pathname.replace(/^\//, '');
      if (dbName) config.database = dbName;
    }
    if (needsSsl) {
      config.ssl = { rejectUnauthorized: true };
    }
    return config;
  }

  const config = {
    host: env.mysqlHost,
    port: env.mysqlPort,
    user: env.mysqlUser,
    password: env.mysqlPassword,
    waitForConnections: true,
    connectionLimit: env.mysqlPoolSize,
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000,
    decimalNumbers: true,
    multipleStatements: false,
    allowPublicKeyRetrieval: true,
  };
  if (includeDatabase) {
    config.database = env.mysqlDatabase;
  }
  if (env.mysqlSsl) {
    config.ssl = { rejectUnauthorized: true };
  }
  return config;
}

export function getPool() {
  if (!pool) {
    pool = mysql.createPool(buildPoolConfig(true));
  }
  return pool;
}

export async function query(sql, params = []) {
  const [rows] = await getPool().execute(sql, params);
  return rows;
}

export async function withTransaction(fn) {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    try {
      await conn.rollback();
    } catch {
      // Ignore rollback error if connection dropped
    }
    throw err;
  } finally {
    conn.release();
  }
}

/**
 * Executes a read-only MVCC consistent snapshot transaction (InnoDB REPEATABLE READ)
 * so multiple SELECTs (e.g., matches + balls) always observe the exact same point-in-time state
 * without taking locks that could block the live ball simulator.
 */
export async function withConsistentSnapshot(fn) {
  const conn = await getPool().getConnection();
  try {
    await conn.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    await conn.query('START TRANSACTION WITH CONSISTENT SNAPSHOT');
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    try {
      await conn.rollback();
    } catch {
      // Ignore rollback error if connection dropped
    }
    throw err;
  } finally {
    conn.release();
  }
}

export async function checkDbHealth() {
  try {
    await query('SELECT 1 AS ok');
    return { status: 'connected' };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

export async function closePool() {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

/**
 * Allows integration tests to inject a dedicated pool or reset the pool cleanly.
 */
export function setPool(customPool) {
  pool = customPool;
}
