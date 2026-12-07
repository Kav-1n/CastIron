import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from './support/test';

/**
 * B4a deliverable 12 (ARCHITECTURE §12): the service worker's data caching, against the production build.
 *
 * - Build check: the precache manifest in `dist/sw.js` lists the data bundles (`data/*.json`) but no UPC shard
 *   (`data/upc/**`), and the build injected the UPC release of `public/data/manifest.json`.
 * - In the browser, once the worker controls the page: navigations to `/data/*` and `/api/*` get the real response,
 *   not the app shell, and a UPC shard is cached in `upc-<release>`.
 */

const DIST = join(process.cwd(), 'apps', 'web', 'dist');

interface DataManifest {
  readonly upc: { readonly release: string; readonly baseUrl: string };
}

function readManifest(): DataManifest {
  return JSON.parse(readFileSync(join(DIST, 'data', 'manifest.json'), 'utf8')) as DataManifest;
}

test.describe('service worker data caching', () => {
  test('the precache lists data/*.json but no UPC shard, and the release is injected', () => {
    const sw = readFileSync(join(DIST, 'sw.js'), 'utf8');
    const urls = [...sw.matchAll(/"url":"([^"]+)"/g)].map((match) => match[1] ?? '');
    expect(urls).toContain('index.html');
    expect(urls).toContain('data/manifest.json');
    for (const bundle of ['foods-generic', 'exercises', 'words', 'blocklist']) {
      expect(
        urls.some((url) => new RegExp(`^data/${bundle}\\.[0-9a-f]{12}\\.json$`).test(url)),
        bundle,
      ).toBe(true);
    }
    expect(urls.filter((url) => url.startsWith('data/upc/'))).toEqual([]);

    const { release } = readManifest().upc;
    // The minifier may emit the injected string with any quote character.
    expect(['"', "'", '`'].some((q) => sw.includes(`${q}${release}${q}`))).toBe(true);
  });

  test('navigations to /data and /api bypass the shell; UPC shards cache per release', async ({
    page,
    browserName,
  }) => {
    test.setTimeout(60_000);
    const { release, baseUrl } = readManifest().upc;
    await page.goto('/today');
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await expect
      .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
      .toBe(true);
    // Let the idle catalog load settle before navigating away so WebKit does not abort an in-flight
    // service-worker fetch mid-unload ("Fetch API cannot load ... due to access control checks.").
    await page.waitForLoadState('networkidle');

    // A path the shell owns is answered with the precached index.html.
    const shell = await page.goto('/progress');
    expect(shell?.headers()['content-type']).toContain('text/html');
    await page.waitForLoadState('networkidle');

    // Navigating to a JSON file opens the browser's JSON viewer. WebKit's viewer applies an inline stylesheet that the
    // app's CSP (sent with every response) refuses, which the CSP guard would report, so these two navigations run
    // in Chromium only. The denylist itself is unit tested in `db/dataRoutes.test.ts`.
    if (browserName === 'chromium') {
      const manifest = await page.goto('/data/manifest.json');
      expect(manifest?.headers()['content-type']).toContain('json');
      expect(JSON.parse((await manifest?.text()) ?? '') as DataManifest).toMatchObject({
        upc: { release },
      });

      const health = await page.goto('/api/health');
      expect(health?.headers()['content-type']).toContain('json');

      // Return to a shell page controlled by the service worker after leaving for the JSON routes.
      await page.goto('/today');
      await page.waitForLoadState('networkidle');
    }

    await expect
      .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
      .toBe(true);
    const shardUrl = `${baseUrl}000.json`;
    const status = await page.evaluate(async (url) => {
      const response = await fetch(url);
      await response.json();
      return response.status;
    }, shardUrl);
    expect(status).toBe(200);
    // The worker writes the cache entry in the fetch event's waitUntil, which may finish after the response.
    await expect
      .poll(() =>
        page.evaluate(async (url) => {
          const names = await caches.keys();
          const hits = await Promise.all(
            names.map(async (name) => ((await (await caches.open(name)).match(url)) ? name : null)),
          );
          return {
            upcCaches: names.filter((name) => name.startsWith('upc-')),
            holders: hits.filter((name) => name !== null),
          };
        }, shardUrl),
      )
      .toEqual({ upcCaches: [`upc-${release}`], holders: [`upc-${release}`] });
  });
});
