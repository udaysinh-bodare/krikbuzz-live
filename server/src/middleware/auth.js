import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import { query } from '../config/db.js';

export function extractBearerToken(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  return null;
}

export async function requireAuth(req, _res, next) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return next(new AppError(401, 'Authentication required. Please sign in.'));
    }

    let payload;
    try {
      payload = jwt.verify(token, env.jwtSecret);
    } catch {
      return next(new AppError(401, 'Invalid or expired authentication token.'));
    }

    const rows = await query('SELECT id, name, email, role FROM users WHERE id = ?', [payload.sub]);
    if (rows.length === 0) {
      return next(new AppError(401, 'User account no longer exists.'));
    }

    req.user = rows[0];
    return next();
  } catch (err) {
    return next(err);
  }
}

export async function optionalAuth(req, _res, next) {
  try {
    const token = extractBearerToken(req);
    if (!token) return next();
    try {
      const payload = jwt.verify(token, env.jwtSecret);
      const rows = await query('SELECT id, name, email, role FROM users WHERE id = ?', [payload.sub]);
      if (rows.length > 0) req.user = rows[0];
    } catch {
      // ignore invalid optional token
    }
    return next();
  } catch (err) {
    return next(err);
  }
}

export function requireRole(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError(401, 'Authentication required.'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(new AppError(403, 'Forbidden: insufficient permissions for this action.'));
    }
    return next();
  };
}
