import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

/**
 * Helper invoked by `scripts/perf/lighthouse.ts` to seed an already-launched `chrome-launcher`
 * Chromium instance over CDP using Q1's helpers (`e2e/support/records.ts` + `e2e/a11y/helpers.ts`)
 * and prime the Workbox service worker before Lighthouse's warm runs (`disableStorageReset: true`).
 *
 * Uses Vite's `ssrLoadModule` to load extensionless Playwright TypeScript modules under Node 26.
 */

const baseUrl = process.argv[2];
const cdpPort = process.argv[3];
if (!baseUrl || !cdpPort) {
  console.error('Usage: node e2e/perf/seed-warm-profile.ts <baseUrl> <cdpPort>');
  process.exit(1);
}

const vite = await createServer({
  configFile: false,
  logLevel: 'error',
  server: { middlewareMode: true, ws: false },
  optimizeDeps: { noDiscovery: true },
});

try {
  const recordsMod = (await vite.ssrLoadModule(
    join(process.cwd(), 'e2e', 'support', 'records.ts'),
  )) as {
    localDay: () => string;
    seedJourney: (page: import('@playwright/test').Page, data: unknown) => Promise<unknown>;
  };
  const helpersMod = (await vite.ssrLoadModule(
    join(process.cwd(), 'e2e', 'a11y', 'helpers.ts'),
  )) as {
    buildLoadedA11yDataset: (today: string, opts?: { includeActiveWorkout?: boolean }) => unknown;
  };

  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`);
  try {
    const context = browser.contexts()[0];
    if (!context) throw new Error('No default context on CDP browser');
    const page = await context.newPage();
    try {
      const today = recordsMod.localDay();
      // Default CDP context has no Playwright `baseURL`; wrap `goto` so `seedRecords('/__e2e/seed.html')` resolves cleanly.
      const origGoto = page.goto.bind(page);
      const wrappedPage = new Proxy(page, {
        get(target, prop, receiver) {
          if (prop === 'goto') {
            return (url: string, opts?: Parameters<typeof page.goto>[1]) =>
              origGoto(url.startsWith('/') ? `${baseUrl}${url}` : url, opts);
          }
          const value: unknown = Reflect.get(target, prop, receiver);
          return typeof value === 'function' ? (value.bind(target) as unknown) : value;
        },
      });
      await recordsMod.seedJourney(
        wrappedPage,
        helpersMod.buildLoadedA11yDataset(today, { includeActiveWorkout: false }),
      );
      await page.unrouteAll({ behavior: 'ignoreErrors' });
      await origGoto(`${baseUrl}/today`, { waitUntil: 'networkidle' });
      await page.locator('h1').first().waitFor({ state: 'visible', timeout: 25_000 });
      await page.evaluate(async () => {
        if ('serviceWorker' in navigator) {
          await navigator.serviceWorker.ready;
        }
      });
      await origGoto(`${baseUrl}/today`, { waitUntil: 'networkidle' });
      await page.locator('h1').first().waitFor({ state: 'visible', timeout: 25_000 });
    } finally {
      await page.close();
    }
  } finally {
    await browser.close();
  }
} finally {
  await vite.close();
}
