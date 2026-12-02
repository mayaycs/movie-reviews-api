import { parseEnv } from '../../config/env';

const valid = {
  MONGO_URI: 'mongodb://localhost:27017/movies',
  JWT_ACCESS_SECRET: 'a'.repeat(16),
  JWT_REFRESH_SECRET: 'b'.repeat(16),
};

describe('parseEnv', () => {
  it('applies defaults for optional variables', () => {
    const env = parseEnv(valid);
    expect(env).toMatchObject({
      NODE_ENV: 'development',
      PORT: 3000,
      JWT_ACCESS_EXPIRES_IN: '15m',
      JWT_REFRESH_EXPIRES_IN: '7d',
    });
  });

  it('coerces PORT to a number', () => {
    expect(parseEnv({ ...valid, PORT: '8080' }).PORT).toBe(8080);
  });

  it('throws when MONGO_URI is missing', () => {
    const { MONGO_URI: _omit, ...rest } = valid;
    expect(() => parseEnv(rest)).toThrow(/MONGO_URI/);
  });

  it('throws when JWT secrets are too short', () => {
    expect(() => parseEnv({ ...valid, JWT_ACCESS_SECRET: 'short' })).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('throws when the access and refresh secrets are identical', () => {
    const same = 'x'.repeat(32);
    expect(() => parseEnv({ ...valid, JWT_ACCESS_SECRET: same, JWT_REFRESH_SECRET: same })).toThrow(
      /JWT_REFRESH_SECRET: JWT_REFRESH_SECRET must be different from JWT_ACCESS_SECRET/,
    );
  });

  it.each(['3600s', '15m', '12h', '7d', ' 30m '])('accepts the duration %p', (value) => {
    const env = parseEnv({ ...valid, JWT_ACCESS_EXPIRES_IN: value, JWT_REFRESH_EXPIRES_IN: value });
    expect(env.JWT_ACCESS_EXPIRES_IN).toBe(value.trim());
    expect(env.JWT_REFRESH_EXPIRES_IN).toBe(value.trim());
  });

  it.each(['15mins', '15', 'abc', '0m', '-5m', '1.5h', '7 d', '1w', ''])('rejects the duration %p', (value) => {
    expect(() => parseEnv({ ...valid, JWT_ACCESS_EXPIRES_IN: value })).toThrow(/JWT_ACCESS_EXPIRES_IN/);
    expect(() => parseEnv({ ...valid, JWT_REFRESH_EXPIRES_IN: value })).toThrow(/JWT_REFRESH_EXPIRES_IN/);
  });

  it('throws on invalid NODE_ENV and PORT', () => {
    expect(() => parseEnv({ ...valid, NODE_ENV: 'staging' })).toThrow(/NODE_ENV/);
    expect(() => parseEnv({ ...valid, PORT: 'abc' })).toThrow(/PORT/);
  });
});
