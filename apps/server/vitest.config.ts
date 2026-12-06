import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    name: 'server',
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // The D1 suites start a local workerd through wrangler's getPlatformProxy in beforeAll.
    hookTimeout: 60_000,
    testTimeout: 30_000,
  },
});
