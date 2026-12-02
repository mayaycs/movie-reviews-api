import bcrypt from 'bcrypt';
import { User, type PublicUser, type UserDocument } from '../models/user.model';
import type { LoginInput, RegisterInput } from '../schemas/auth.schema';
import { AppError } from '../utils/AppError';
import { generateTokens, hashToken, verifyRefreshToken, type TokenPair } from './token.service';

const SALT_ROUNDS = 10;

/**
 * Max concurrent sessions (stored refresh tokens) per user. When exceeded the
 * oldest session is dropped, so the array can never grow unbounded.
 */
export const MAX_SESSIONS = 10;

export interface AuthResult extends TokenPair {
  user: PublicUser;
}

// Hash compared against when the email is unknown, so login takes the same
// time whether or not the user exists. Computed lazily, once.
let dummyHashPromise: Promise<string> | undefined;
function getDummyHash(): Promise<string> {
  dummyHashPromise ??= bcrypt.hash('dummy-password-for-timing-safety', SALT_ROUNDS);
  return dummyHashPromise;
}

export function toPublicUser(user: UserDocument): PublicUser {
  return {
    _id: user._id,
    email: user.email,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

/**
 * Issues a fresh token pair and records the refresh token as a new session,
 * keeping only the newest MAX_SESSIONS (atomic `$push` + `$slice`).
 */
async function startSession(userId: string): Promise<TokenPair> {
  const tokens = generateTokens(userId);
  await User.updateOne(
    { _id: userId },
    { $push: { refreshTokens: { $each: [hashToken(tokens.refreshToken)], $slice: -MAX_SESSIONS } } },
  );
  return tokens;
}

export async function register({ email, password }: RegisterInput): Promise<AuthResult> {
  if (await User.exists({ email })) {
    throw AppError.conflict('Email is already registered');
  }
  // A concurrent registration can still hit the unique index; the error
  // handler maps that duplicate-key error to 409 as well.
  const user = await User.create({ email, password: await bcrypt.hash(password, SALT_ROUNDS) });
  const tokens = await startSession(user.id);
  return { user: toPublicUser(user), ...tokens };
}

export async function login({ email, password }: LoginInput): Promise<AuthResult> {
  const user = await User.findOne({ email });
  // Always run bcrypt (against a dummy hash for unknown emails) and use the same
  // message for both failures, so neither the response nor its timing reveals
  // whether the email is registered.
  const passwordMatches = await bcrypt.compare(password, user?.password ?? (await getDummyHash()));
  if (!user || !passwordMatches) {
    throw AppError.unauthorized('Invalid email or password');
  }
  const tokens = await startSession(user.id);
  return { user: toPublicUser(user), ...tokens };
}

/**
 * Refresh Token Rotation: the presented token is consumed and a new pair is
 * issued. If a validly-signed token is no longer on record it has already been
 * used (or logged out), which signals theft — every session of that user is
 * revoked so the attacker's copy dies too.
 */
export async function refresh(refreshToken: string): Promise<TokenPair> {
  const payload = verifyRefreshToken(refreshToken);
  if (!payload) {
    throw AppError.unauthorized('Invalid or expired refresh token');
  }

  // Atomic check-and-remove: of two concurrent requests with the same token,
  // only one can match, so a token can never be rotated twice.
  const tokenHash = hashToken(refreshToken);
  const consumed = await User.findOneAndUpdate(
    { _id: payload.userId, refreshTokens: tokenHash },
    { $pull: { refreshTokens: tokenHash } },
  );

  if (!consumed) {
    await User.updateOne({ _id: payload.userId }, { $set: { refreshTokens: [] } });
    throw AppError.forbidden('Refresh token reuse detected; all sessions have been revoked');
  }

  return startSession(payload.userId);
}

export async function logout(refreshToken: string): Promise<void> {
  const payload = verifyRefreshToken(refreshToken);
  if (!payload) {
    throw AppError.unauthorized('Invalid or expired refresh token');
  }
  const tokenHash = hashToken(refreshToken);
  const result = await User.updateOne(
    { _id: payload.userId, refreshTokens: tokenHash },
    { $pull: { refreshTokens: tokenHash } },
  );
  if (result.modifiedCount === 0) {
    throw AppError.unauthorized('Refresh token is not active');
  }
}

export async function getUserById(userId: string): Promise<PublicUser> {
  const user = await User.findById(userId);
  if (!user) {
    throw AppError.notFound('User not found');
  }
  return toPublicUser(user);
}
