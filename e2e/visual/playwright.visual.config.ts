import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';
import rootConfig from '../../playwright.config';

/**
 * Q3-0 screenshot capture (`docs/qa/Q3-capture.md`). Not part of CI: the root config's `testMatch` is Playwright's
 * default (`*.spec.ts` / `*.test.ts`), so it never picks up these `*.visual.ts` files.
 *
 * Run (after `npm run build`; more than one file is a heavy run, AGENTS.md "Server CPU rules"):
 *   scripts/heavy.sh timeout 3600 npx playwright test -c e2e/visual/playwright.visual.config.ts
 * One area:  ... --grep @food   (or @shell, @train, @body; @readme with Q3_README=1 for the README set)
 *
 * Paths in a Playwright config resolve from the config's own folder, so `testDir`, `outputDir` and the webServer
 * `cwd` are set explicitly; the webServer itself (command, port from E2E_PORT, env) is the root config's.
 */
const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..', '..');

const rootWebServer = rootConfig.webServer;
if (rootWebServer === undefined || Array.isArray(rootWebServer)) {
  throw new Error('playwright.visual.config.ts expects the root config to define one webServer');
}

export default defineConfig({
  ...rootConfig,
  testDir: here,
  testMatch: '*.visual.ts',
  outputDir: join(repoRoot, 'test-results', 'visual'),
  // The capture writes images, not assertions on pixels; the list reporter is enough and keeps the root
  // `playwright-report/` of a normal E2E run untouched.
  reporter: [['list']],
  globalTeardown: join(here, 'support', 'teardown.ts'),
  use: {
    ...rootConfig.use,
    trace: 'off',
    screenshot: 'off',
    video: 'off',
    // Determinism (Q3 deliverable 1): Q1's UTC pinning, US English formats, no motion.
    timezoneId: 'UTC',
    locale: 'en-US',
    reducedMotion: 'reduce',
    // A capture never needs the service worker; blocking it keeps `/sw.js` checks out of the pictures (K37).
    serviceWorkers: 'block',
  },
  projects: [
    {
      name: 'iphone-webkit',
      use: {
        ...devices['iPhone 15 Pro'],
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
        // WebKit's screenshot path injects a <style> that the app's CSP refuses (even with `caret: 'initial'` and
        // `animations: 'allow'`; `e2e/fixtures/nutrition/shots.ts`), and the console guard rightly fails on that
        // report. The capture only takes pictures, so this project bypasses CSP; the E2E suite keeps testing the
        // CSP on WebKit, and desktop Chromium captures with the CSP on.
        bypassCSP: true,
      },
      // WebKit is 3-4 times slower than Chromium under load (K24) and each test takes several pictures.
      timeout: 240_000,
    },
    {
      name: 'desktop-chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
      timeout: 120_000,
    },
  ],
  webServer: { ...rootWebServer, cwd: repoRoot },
});
