import { logger } from '../config/logger.js';

export function notFoundHandler(req, res) {
  res.status(404).json({
    error: 'Route not found',
    path: req.originalUrl,
  });
}

export function errorHandler(err, req, res, _next) {
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON request body' });
  }

  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request payload is too large' });
  }

  if (err?.code === 11000) {
    return res.status(409).json({
      error: 'A record with the provided unique value already exists',
    });
  }

  if (err?.name === 'CastError') {
    return res.status(400).json({ error: 'Invalid identifier format' });
  }

  if (err?.name === 'ValidationError' && err.errors) {
    const messages = Object.values(err.errors).map((e) => e.message);
    return res.status(400).json({
      error: 'Validation failed',
      details: messages,
    });
  }

  if (err?.name === 'JsonWebTokenError' || err?.name === 'TokenExpiredError') {
    return res.status(401).json({ error: 'Invalid or expired authentication token' });
  }

  const statusCode = Number.isInteger(err?.statusCode) ? err.statusCode : 500;
  const isServerError = statusCode >= 500;

  if (isServerError) {
    logger.error('Unhandled request error', {
      method: req.method,
      path: req.originalUrl,
      statusCode,
      error: err?.message,
    });
  }

  const response = {
    error: isServerError && !err?.isOperational ? 'Internal server error' : err?.message || 'Request failed',
  };

  if (err?.details && !isServerError) {
    response.details = err.details;
  }

  return res.status(statusCode).json(response);
}
