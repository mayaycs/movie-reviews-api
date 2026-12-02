import jwt from 'jsonwebtoken';
import request from 'supertest';
import { createApp } from '../../app';
import { User } from '../../models/user.model';

const app = createApp();
const credentials = { email: 'eliav@example.com', password: 'secret123' };

interface Tokens {
  accessToken: string;
  refreshToken: string;
}

async function registerUser(body = credentials): Promise<Tokens & { userId: string }> {
  const res = await request(app).post('/api/auth/register').send(body);
  expect(res.status).toBe(201);
  return { userId: res.body.user._id, accessToken: res.body.accessToken, refreshToken: res.body.refreshToken };
}

const refresh = (refreshToken: unknown) => request(app).post('/api/auth/refresh').send({ refreshToken });
const logout = (refreshToken: unknown) => request(app).post('/api/auth/logout').send({ refreshToken });
const me = (accessToken?: string) => {
  const req = request(app).get('/api/auth/me');
  return accessToken ? req.set('Authorization', `Bearer ${accessToken}`) : req;
};

describe('POST /api/auth/register', () => {
  it('201: creates the user and returns user (without password) + tokens', async () => {
    const res = await request(app).post('/api/auth/register').send(credentials);

    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ _id: expect.any(String), email: credentials.email });
    expect(res.body.user).not.toHaveProperty('password');
    expect(res.body.user).not.toHaveProperty('refreshTokens');
    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.refreshToken).toEqual(expect.any(String));
  });

  it('normalizes the email (trim + lowercase)', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: '  eliav@Example.COM ', password: 'secret123' });
    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe('eliav@example.com');
  });

  it('409: rejects a duplicate email (case-insensitive)', async () => {
    await registerUser();
    const res = await request(app)
      .post('/api/auth/register')
      .send({ ...credentials, email: 'ELIAV@Example.com' });
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/already registered/);
    expect(await User.countDocuments()).toBe(1);
  });

  it.each([
    ['missing body', {}],
    ['invalid email', { email: 'not-an-email', password: 'secret123' }],
    ['short password', { email: 'eliav@example.com', password: '123' }],
    ['password over 72 chars', { email: 'eliav@example.com', password: 'a'.repeat(73) }],
    ['non-string password', { email: 'eliav@example.com', password: 123456 }],
  ])('400: %s', async (_label, body) => {
    const res = await request(app).post('/api/auth/register').send(body);
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Validation failed');
  });
});

describe('POST /api/auth/login', () => {
  beforeEach(async () => {
    await registerUser();
  });

  it('200: returns tokens for valid credentials', async () => {
    const res = await request(app).post('/api/auth/login').send(credentials);
    expect(res.status).toBe(200);
    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.refreshToken).toEqual(expect.any(String));
    expect(res.body.user).not.toHaveProperty('password');
  });

  it('401: wrong password', async () => {
    const res = await request(app).post('/api/auth/login').send({ ...credentials, password: 'wrong-pass' });
    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Invalid email or password');
  });

  it('401: unknown email (same message, no user enumeration)', async () => {
    const res = await request(app).post('/api/auth/login').send({ ...credentials, email: 'nobody@example.com' });
    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Invalid email or password');
  });

  it('400: missing fields', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: credentials.email });
    expect(res.status).toBe(400);
  });
});

describe('POST /api/auth/refresh (rotation)', () => {
  it('200: issues a new pair, and the new access token works', async () => {
    const { refreshToken } = await registerUser();

    const res = await refresh(refreshToken);
    expect(res.status).toBe(200);
    expect(res.body.refreshToken).not.toBe(refreshToken);

    expect((await me(res.body.accessToken)).status).toBe(200);
  });

  it('the new refresh token can be rotated again (chain)', async () => {
    const { refreshToken: r1 } = await registerUser();
    const r2 = (await refresh(r1)).body.refreshToken;
    const r3 = await refresh(r2);
    expect(r3.status).toBe(200);
  });

  it('403: reusing an old refresh token revokes ALL sessions of the user', async () => {
    const { refreshToken: r1 } = await registerUser();
    const otherSession = (await request(app).post('/api/auth/login').send(credentials)).body.refreshToken;
    const r2 = (await refresh(r1)).body.refreshToken;

    const reuse = await refresh(r1);
    expect(reuse.status).toBe(403);
    expect(reuse.body.message).toMatch(/reuse detected/);

    // Both the legitimately rotated token and the unrelated session are now dead.
    expect((await refresh(r2)).status).toBe(403);
    expect((await refresh(otherSession)).status).toBe(403);
    const user = await User.findOne({ email: credentials.email });
    expect(user?.refreshTokens).toEqual([]);
  });

  it('401: invalid / tampered / wrong-type tokens', async () => {
    const { accessToken, refreshToken } = await registerUser();
    expect((await refresh('garbage')).status).toBe(401);
    expect((await refresh(`${refreshToken}x`)).status).toBe(401);
    expect((await refresh(accessToken)).status).toBe(401);
  });

  it('401: expired refresh token', async () => {
    const { userId } = await registerUser();
    const expired = jwt.sign({}, process.env.JWT_REFRESH_SECRET as string, { subject: userId, expiresIn: -10 });
    expect((await refresh(expired)).status).toBe(401);
  });

  it('400: missing refreshToken', async () => {
    expect((await refresh(undefined)).status).toBe(400);
    expect((await refresh(123)).status).toBe(400);
  });
});

describe('POST /api/auth/logout', () => {
  it('200: invalidates the given refresh token', async () => {
    const { refreshToken } = await registerUser();

    const res = await logout(refreshToken);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ message: 'Logged out successfully' });

    // A logged-out token can no longer be used to refresh (treated as reuse).
    expect((await refresh(refreshToken)).status).toBe(403);
  });

  it('only ends the given session, other sessions keep working', async () => {
    const { refreshToken: a } = await registerUser();
    const b = (await request(app).post('/api/auth/login').send(credentials)).body.refreshToken;

    expect((await logout(a)).status).toBe(200);
    expect((await refresh(b)).status).toBe(200);
  });

  it('401: logging out twice with the same token', async () => {
    const { refreshToken } = await registerUser();
    await logout(refreshToken);
    expect((await logout(refreshToken)).status).toBe(401);
  });

  it('401: invalid token / 400: missing token', async () => {
    expect((await logout('garbage')).status).toBe(401);
    expect((await logout(undefined)).status).toBe(400);
  });
});

describe('Protected route access (GET /api/auth/me via verifyAccessToken)', () => {
  it('200: valid access token -> returns the authenticated user', async () => {
    const { accessToken, userId } = await registerUser();
    const res = await me(accessToken);
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ _id: userId, email: credentials.email });
    expect(res.body.user).not.toHaveProperty('password');
  });

  it('401: no Authorization header', async () => {
    const res = await me();
    expect(res.status).toBe(401);
  });

  it('401: malformed Authorization header', async () => {
    const { accessToken } = await registerUser();
    expect((await request(app).get('/api/auth/me').set('Authorization', accessToken)).status).toBe(401);
    expect((await request(app).get('/api/auth/me').set('Authorization', `Basic ${accessToken}`)).status).toBe(401);
    expect((await request(app).get('/api/auth/me').set('Authorization', 'Bearer ')).status).toBe(401);
  });

  it('401: invalid, expired, or refresh token used as access token', async () => {
    const { refreshToken, userId } = await registerUser();
    const expired = jwt.sign({}, process.env.JWT_ACCESS_SECRET as string, { subject: userId, expiresIn: -10 });

    expect((await me('garbage')).status).toBe(401);
    expect((await me(expired)).status).toBe(401);
    expect((await me(refreshToken)).status).toBe(401);
  });

  it('404: valid token but the user was deleted', async () => {
    const { accessToken, userId } = await registerUser();
    await User.deleteOne({ _id: userId });
    expect((await me(accessToken)).status).toBe(404);
  });
});

describe('Swagger docs', () => {
  it('documents all auth endpoints', async () => {
    const res = await request(app).get('/api-docs.json');
    expect(Object.keys(res.body.paths)).toEqual(
      expect.arrayContaining([
        '/api/auth/register',
        '/api/auth/login',
        '/api/auth/refresh',
        '/api/auth/logout',
        '/api/auth/me',
      ]),
    );
    expect(res.body.paths['/api/auth/me'].get.security).toEqual([{ bearerAuth: [] }]);
  });
});
