import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ quiet: true });

/**
 * A positive integer followed by a unit: s (seconds), m (minutes), h (hours)
 * or d (days), e.g. `3600s`, `15m`, `12h`, `7d`. A strict subset of what
 * jsonwebtoken accepts, so a typo fails at startup instead of on first login.
 */
export const DURATION_REGEX = /^[1-9]\d*[smhd]$/;

const duration = (name: string, fallback: string) =>
  z
    .string()
    .trim()
    .regex(DURATION_REGEX, `${name} must be a duration like 3600s, 15m, 12h or 7d`)
    .default(fallback);

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    MONGO_URI: z.string().min(1, 'MONGO_URI is required'),
    JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET must be at least 16 characters'),
    JWT_REFRESH_SECRET: z.string().min(16, 'JWT_REFRESH_SECRET must be at least 16 characters'),
    JWT_ACCESS_EXPIRES_IN: duration('JWT_ACCESS_EXPIRES_IN', '15m'),
    JWT_REFRESH_EXPIRES_IN: duration('JWT_REFRESH_EXPIRES_IN', '7d'),
  })
  // Access and refresh tokens are told apart by their secret: if both were the
  // same, a refresh token would be accepted as an access token (and vice versa).
  .refine((e) => e.JWT_ACCESS_SECRET !== e.JWT_REFRESH_SECRET, {
    path: ['JWT_REFRESH_SECRET'],
    message: 'JWT_REFRESH_SECRET must be different from JWT_ACCESS_SECRET',
  });

export type Env = z.infer<typeof envSchema>;

/**
 * Validates a raw environment object. Throws a readable error listing every
 * invalid/missing variable so misconfiguration fails fast at startup.
 */
export function parseEnv(source: NodeJS.ProcessEnv): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment variables:\n${details}`);
  }
  return result.data;
}

export const env: Env = parseEnv(process.env);
