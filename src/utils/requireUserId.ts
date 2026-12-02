import type { Request } from 'express';
import { AppError } from './AppError';

/** Returns the authenticated user's id set by `verifyAccessToken` (401 if absent). */
export function requireUserId(req: Request<unknown, unknown, unknown, unknown>): string {
  if (!req.user) throw AppError.unauthorized();
  return req.user.userId;
}
