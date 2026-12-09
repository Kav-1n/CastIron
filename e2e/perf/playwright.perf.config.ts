import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
import baseConfig from '../../playwright.config';

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(THIS_DIR, '../..');

const baseWebServer = Array.isArray(baseConfig.webServer)
  ? baseConfig.webServer[0]
  : baseConfig.webServer;

/**
 * Dedicated Playwright configuration for manual Q4 performance specs (`e2e/perf/*.perf.ts`).
 *
 * Keeps the root config's webServer and three projects (`desktop-chromium`, `iphone-webkit`,
 * `desktop-webkit`), never runs in `npm run e2e` / CI, sets `testDir`, `outputDir`, and
 * `webServer.cwd` explicitly, and runs with 1 worker to prevent cross-worker CPU contention.
 */
export default defineConfig({
  ...baseConfig,
  testDir: THIS_DIR,
  testMatch: '*.perf.ts',
  outputDir: join(REPO_ROOT, 'test-results', 'q4-playwright'),
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  ...(baseWebServer
    ? {
        webServer: {
          ...baseWebServer,
          cwd: REPO_ROOT,
        },
      }
    : {}),
});
