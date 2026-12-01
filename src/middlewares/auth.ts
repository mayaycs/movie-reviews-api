import type { RequestHandler } from 'express';
import { verifyAccessToken as verifyToken } from '../services/token.service';
import { AppError } from '../utils/AppError';

/**
 * Requires `Authorization: Bearer <accessToken>`. On success sets
 * `req.user = { userId }`; otherwise responds 401 via the error handler.
 */
export const verifyAccessToken: RequestHandler = (req, _res, next) => {
  const header = req.headers.authorization;
  const [scheme, token] = header?.split(' ') ?? [];
  if (scheme !== 'Bearer' || !token) {
    return next(AppError.unauthorized('Missing or malformed Authorization header'));
  }

  const payload = verifyToken(token);
  if (!payload) {
    return next(AppError.unauthorized('Invalid or expired access token'));
  }

  req.user = { userId: payload.userId };
  return next();
};
