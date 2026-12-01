import type { Config } from 'jest';

const config: Config = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/src/'],
  testMatch: ['**/*.test.ts'],
  // Sets env vars before any module (incl. src/config/env.ts) is imported.
  setupFiles: ['<rootDir>/src/tests/helpers/setupEnv.ts'],
  // Starts an in-memory MongoDB per test file and cleans it between tests.
  setupFilesAfterEnv: ['<rootDir>/src/tests/helpers/setupDb.ts'],
  collectCoverageFrom: ['src/**/*.ts', '!src/tests/**', '!src/server.ts'],
  // First run downloads the mongod binary for mongodb-memory-server.
  testTimeout: 60000,
};

// CommonJS export so Node 24 can load this file natively (type stripping) in a "commonjs" package.
module.exports = config;
