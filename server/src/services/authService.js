import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query } from '../config/db.js';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

function signToken(user) {
  return jwt.sign(
    { sub: user.id, email: user.email, role: user.role },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
}

function sanitizeUser(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
  };
}

export async function signupFan({ name, email, password }) {
  const normalizedEmail = email.trim().toLowerCase();
  const normalizedName = name.trim();

  const existing = await query('SELECT id FROM users WHERE email = ?', [normalizedEmail]);
  if (existing.length > 0) {
    throw new AppError(409, 'An account with this email already exists.');
  }

  const passwordHash = await bcrypt.hash(password, 10);
  // Public signup ALWAYS assigns role = 'fan'. Never trust client-provided roles.
  const result = await query(
    'INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)',
    [normalizedName, normalizedEmail, passwordHash, 'fan']
  );

  const user = {
    id: result.insertId,
    name: normalizedName,
    email: normalizedEmail,
    role: 'fan',
  };

  return {
    token: signToken(user),
    user,
  };
}

export async function loginUser({ email, password }) {
  const normalizedEmail = email.trim().toLowerCase();
  const rows = await query(
    'SELECT id, name, email, password, role FROM users WHERE email = ?',
    [normalizedEmail]
  );

  if (rows.length === 0) {
    throw new AppError(401, 'Invalid email or password.');
  }

  const userRow = rows[0];
  const valid = await bcrypt.compare(password, userRow.password);
  if (!valid) {
    throw new AppError(401, 'Invalid email or password.');
  }

  const user = sanitizeUser(userRow);
  return {
    token: signToken(user),
    user,
  };
}

export async function getUserProfile(userId) {
  const [userRows] = await Promise.all([
    query('SELECT id, name, email, role, created_at FROM users WHERE id = ?', [userId]),
  ]);
  if (userRows.length === 0) {
    throw new AppError(404, 'User not found.');
  }
  const [statsRows, predictions] = await Promise.all([
    query(
      `SELECT
         COUNT(*) AS total_predictions,
         COALESCE(SUM(CASE WHEN scored_at IS NOT NULL THEN 1 ELSE 0 END), 0) AS scored_predictions,
         COALESCE(SUM(CASE WHEN points = 10 THEN 1 ELSE 0 END), 0) AS exact_hits,
         COALESCE(SUM(CASE WHEN points = 3 THEN 1 ELSE 0 END), 0) AS adjacent_hits,
         COALESCE(SUM(COALESCE(points, 0)), 0) AS total_points,
         (SELECT COUNT(*) FROM chats WHERE user_id = ?) AS total_chats
       FROM predictions
       WHERE user_id = ?`,
      [userId, userId]
    ),
    query(
      `SELECT p.id, p.match_id, m.title AS match_title, p.innings, p.over_number, p.bucket,
              p.points, p.actual_runs, p.scored_at, p.created_at
       FROM predictions p
       INNER JOIN matches m ON m.id = p.match_id
       WHERE p.user_id = ?
       ORDER BY p.id DESC
       LIMIT 30`,
      [userId]
    ),
  ]);

  const u = userRows[0];
  const s = statsRows[0] || {};
  return {
    user: {
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      createdAt: u.created_at instanceof Date ? u.created_at.toISOString() : u.created_at,
    },
    stats: {
      totalPredictions: Number(s.total_predictions || 0),
      scoredPredictions: Number(s.scored_predictions || 0),
      exactHits: Number(s.exact_hits || 0),
      adjacentHits: Number(s.adjacent_hits || 0),
      totalPoints: Number(s.total_points || 0),
      totalChats: Number(s.total_chats || 0),
    },
    recentPredictions: predictions.map((p) => ({
      id: p.id,
      matchId: p.match_id,
      matchTitle: p.match_title,
      innings: Number(p.innings),
      over: Number(p.over_number),
      bucket: p.bucket,
      points: p.points === null ? null : Number(p.points),
      actualRuns: p.actual_runs === null ? null : Number(p.actual_runs),
      scoredAt: p.scored_at instanceof Date ? p.scored_at.toISOString() : p.scored_at,
      createdAt: p.created_at instanceof Date ? p.created_at.toISOString() : p.created_at,
    })),
  };
}
