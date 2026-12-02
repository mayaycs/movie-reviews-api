import bcrypt from 'bcrypt';
import { User } from '../../models/user.model';
import * as authService from '../../services/auth.service';
import { generateTokens, hashToken } from '../../services/token.service';
import { AppError } from '../../utils/AppError';

const credentials = { email: 'eliav@example.com', password: 'secret123' };

async function expectAppError(promise: Promise<unknown>, statusCode: number): Promise<void> {
  await expect(promise).rejects.toBeInstanceOf(AppError);
  await expect(promise).rejects.toMatchObject({ statusCode });
}

describe('auth.service', () => {
  describe('register', () => {
    it('stores a bcrypt hash, never the plain password', async () => {
      await authService.register(credentials);
      const stored = await User.findOne({ email: credentials.email });
      expect(stored?.password).not.toBe(credentials.password);
      expect(await bcrypt.compare(credentials.password, stored?.password ?? '')).toBe(true);
    });

    it('returns a public user without password or refresh tokens', async () => {
      const { user } = await authService.register(credentials);
      expect(user.email).toBe(credentials.email);
      expect(user).not.toHaveProperty('password');
      expect(user).not.toHaveProperty('refreshTokens');
    });

    it('stores the issued refresh token hashed', async () => {
      const { refreshToken } = await authService.register(credentials);
      const stored = await User.findOne({ email: credentials.email });
      expect(stored?.refreshTokens).toEqual([hashToken(refreshToken)]);
    });

    it('throws 409 on duplicate email', async () => {
      await authService.register(credentials);
      await expectAppError(authService.register(credentials), 409);
    });
  });

  describe('login', () => {
    beforeEach(async () => {
      await authService.register(credentials);
    });

    it('adds a new session on each login', async () => {
      await authService.login(credentials);
      const stored = await User.findOne({ email: credentials.email });
      expect(stored?.refreshTokens).toHaveLength(2);
    });

    it('throws 401 on wrong password or unknown email', async () => {
      await expectAppError(authService.login({ ...credentials, password: 'wrong-pass' }), 401);
      await expectAppError(authService.login({ ...credentials, email: 'nobody@example.com' }), 401);
    });

    it('still runs a bcrypt comparison for an unknown email (no timing leak)', async () => {
      const compareSpy = jest.spyOn(bcrypt, 'compare');
      try {
        await expectAppError(authService.login({ ...credentials, email: 'nobody@example.com' }), 401);
        expect(compareSpy).toHaveBeenCalled();
        // Compared against a real bcrypt hash, not an empty string.
        expect(compareSpy.mock.calls[0][1]).toMatch(/^\$2[aby]\$10\$/);
      } finally {
        compareSpy.mockRestore();
      }
    });

    it(`keeps at most ${authService.MAX_SESSIONS} sessions, dropping the oldest`, async () => {
      // register() already started session #1.
      const logins = [];
      for (let i = 0; i < authService.MAX_SESSIONS + 2; i++) {
        logins.push(await authService.login(credentials));
      }
      const stored = await User.findOne({ email: credentials.email });
      expect(stored?.refreshTokens).toHaveLength(authService.MAX_SESSIONS);
      // The newest sessions are the ones kept, in order.
      expect(stored?.refreshTokens).toEqual(logins.slice(-authService.MAX_SESSIONS).map((t) => hashToken(t.refreshToken)));
    });
  });

  describe('refresh', () => {
    it('rotates: removes the old token hash and stores the new one', async () => {
      const { refreshToken: oldToken } = await authService.register(credentials);
      const { refreshToken: newToken } = await authService.refresh(oldToken);
      const stored = await User.findOne({ email: credentials.email });
      expect(stored?.refreshTokens).toEqual([hashToken(newToken)]);
    });

    it('throws 401 for an invalid token', async () => {
      await expectAppError(authService.refresh('garbage'), 401);
    });

    it('throws 403 and revokes all sessions when a used token is replayed', async () => {
      const { refreshToken: first } = await authService.register(credentials);
      await authService.login(credentials); // second, unrelated session
      await authService.refresh(first);

      await expectAppError(authService.refresh(first), 403);
      const stored = await User.findOne({ email: credentials.email });
      expect(stored?.refreshTokens).toEqual([]);
    });

    it('lets only one of two concurrent refreshes with the same token succeed', async () => {
      const { refreshToken } = await authService.register(credentials);
      const results = await Promise.allSettled([
        authService.refresh(refreshToken),
        authService.refresh(refreshToken),
      ]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    });
  });

  describe('logout', () => {
    it('removes only the given session', async () => {
      const { refreshToken: a } = await authService.register(credentials);
      const { refreshToken: b } = await authService.login(credentials);
      await authService.logout(a);
      const stored = await User.findOne({ email: credentials.email });
      expect(stored?.refreshTokens).toEqual([hashToken(b)]);
    });

    it('throws 401 for an invalid or inactive token', async () => {
      await expectAppError(authService.logout('garbage'), 401);
      const { user } = await authService.register(credentials);
      const neverStored = generateTokens(user._id.toString()).refreshToken;
      await expectAppError(authService.logout(neverStored), 401);
    });
  });

  describe('getUserById', () => {
    it('throws 404 for a missing user', async () => {
      await expectAppError(authService.getUserById('665f1c2e8b3e4a0012345678'), 404);
    });
  });
});
