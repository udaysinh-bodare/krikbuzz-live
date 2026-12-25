import { ZodError } from 'zod';
import { AppError } from '../utils/AppError.js';
import { logger } from '../utils/logger.js';

export function notFoundHandler(req, _res, next) {
  next(new AppError(404, `Route not found: ${req.method} ${req.originalUrl}`));
}

export function errorHandler(err, _req, res, _next) {
  if (err instanceof ZodError) {
    const details = err.issues.map((i) => ({
      field: i.path.join('.'),
      message: i.message,
    }));
    return res.status(400).json({
      error: details[0]?.message || 'Validation error',
      details,
    });
  }

  if (err instanceof AppError) {
    const body = { error: err.message };
    if (err.details !== undefined) body.details = err.details;
    return res.status(err.statusCode).json(body);
  }

  // MySQL duplicate entry safety net
  if (err?.code === 'ER_DUP_ENTRY') {
    return res.status(409).json({ error: 'Resource already exists.' });
  }

  logger.error('Unhandled server error', {
    message: err?.message,
    code: err?.code,
    stack: process.env.NODE_ENV === 'production' ? undefined : err?.stack,
  });

  return res.status(500).json({
    error: process.env.NODE_ENV === 'production' ? 'Internal server error' : err?.message || 'Internal server error',
  });
}

export function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
