import jwt from 'jsonwebtoken';
import {
  generateTokens,
  hashToken,
  verifyAccessToken,
  verifyRefreshToken,
} from '../../services/token.service';

const userId = '665f1c2e8b3e4a0012345678';

describe('token.service', () => {
  it('generates an access/refresh pair that each verify with their own secret', () => {
    const { accessToken, refreshToken } = generateTokens(userId);
    expect(verifyAccessToken(accessToken)).toEqual({ userId });
    expect(verifyRefreshToken(refreshToken)).toEqual({ userId });
  });

  it('does not accept an access token as a refresh token (and vice versa)', () => {
    const { accessToken, refreshToken } = generateTokens(userId);
    expect(verifyRefreshToken(accessToken)).toBeNull();
    expect(verifyAccessToken(refreshToken)).toBeNull();
  });

  it('issues unique tokens even when generated in the same instant', () => {
    const a = generateTokens(userId);
    const b = generateTokens(userId);
    expect(a.refreshToken).not.toBe(b.refreshToken);
    expect(a.accessToken).not.toBe(b.accessToken);
  });

  it('returns null for garbage, expired, or subject-less tokens', () => {
    const secret = process.env.JWT_ACCESS_SECRET as string;
    expect(verifyAccessToken('not-a-jwt')).toBeNull();
    expect(verifyAccessToken(jwt.sign({ sub: userId }, secret, { expiresIn: -10 }))).toBeNull();
    expect(verifyAccessToken(jwt.sign({ foo: 'bar' }, secret))).toBeNull();
  });

  it('hashes tokens deterministically without returning the original', () => {
    expect(hashToken('abc')).toBe(hashToken('abc'));
    expect(hashToken('abc')).not.toBe('abc');
    expect(hashToken('abc')).toMatch(/^[a-f0-9]{64}$/);
  });
});
