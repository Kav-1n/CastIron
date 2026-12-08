import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Each project owns its environment (core/server: node, web: jsdom).
    projects: ['packages/core', 'apps/server', 'apps/web', 'tools/data'],
    // Build-server rule (owner, 2026-12-07): one run never takes the whole shared machine (AGENTS.md, "Server CPU
    // rules"). `--maxWorkers=N` on the command line overrides it.
    maxWorkers: 2,
    coverage: {
      provider: 'v8',
      include: ['packages/*/src/**/*.{ts,tsx}', 'apps/*/src/**/*.{ts,tsx}'],
      exclude: [
        '**/*.test.{ts,tsx}',
        '**/test/**',
        // Declarations and compile-time proofs only.
        '**/*.typecheck.ts',
        // fast-check arbitraries for tests (B1); never imported by production code.
        'packages/core/src/testing/**',
        // Process entry points and the service worker run only in a browser/server process; the E2E suite
        // (Playwright against the production build) is what exercises them.
        'apps/web/src/main.tsx',
        'apps/web/src/sw.ts',
        'apps/server/src/node.ts',
        'apps/server/src/worker.ts',
      ],
      reporter: ['text-summary', 'text', 'html'],
      reportsDirectory: 'coverage',
      // ADR-0002 §3: core >= 90% lines, web >= 70% lines; core/sync >= 90% branches (ARCHITECTURE §14).
      thresholds: {
        'packages/core/src/**': { lines: 90 },
        'packages/core/src/sync/**': { branches: 90 },
        'apps/web/src/**': { lines: 70 },
        'apps/web/src/db/**': { lines: 90, branches: 85 },
        'apps/web/src/features/onboarding/**': { lines: 80 },
        'apps/web/src/features/targets/**': { lines: 80 },
        'apps/web/src/features/body/**': { lines: 80 },
        'apps/web/src/features/training/**': { lines: 80 },
        'apps/web/src/features/nutrition/**': { lines: 80 },
        'apps/web/src/features/progress/**': { lines: 80 },
        'apps/web/src/features/settings/**': { lines: 80 },
        'apps/web/src/features/account/**': { lines: 80 },
        'apps/web/src/sync/**': { lines: 90, branches: 85 },
      },
    },
  },
});
