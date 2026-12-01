import crypto from 'crypto';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../config/env';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export interface TokenPayload {
  userId: string;
}

function sign(userId: string, secret: string, expiresIn: string): string {
  return jwt.sign({}, secret, {
    subject: userId,
    // A unique id guarantees two tokens issued in the same second still differ.
    jwtid: crypto.randomUUID(),
    expiresIn: expiresIn as SignOptions['expiresIn'],
  });
}

/** Returns the payload, or null if the token is malformed, expired, or wrongly signed. */
function verify(token: string, secret: string): TokenPayload | null {
  try {
    const decoded = jwt.verify(token, secret);
    if (typeof decoded === 'string' || typeof decoded.sub !== 'string') return null;
    return { userId: decoded.sub };
  } catch {
    return null;
  }
}

export function generateTokens(userId: string): TokenPair {
  return {
    accessToken: sign(userId, env.JWT_ACCESS_SECRET, env.JWT_ACCESS_EXPIRES_IN),
    refreshToken: sign(userId, env.JWT_REFRESH_SECRET, env.JWT_REFRESH_EXPIRES_IN),
  };
}

export function verifyAccessToken(token: string): TokenPayload | null {
  return verify(token, env.JWT_ACCESS_SECRET);
}

export function verifyRefreshToken(token: string): TokenPayload | null {
  return verify(token, env.JWT_REFRESH_SECRET);
}

/** Refresh tokens are stored hashed so a DB leak doesn't expose usable tokens. */
export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}
