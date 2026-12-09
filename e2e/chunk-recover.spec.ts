import type { Page, Route } from '@playwright/test';
import { expect, test } from './support/test';

/**
 * K44: a lazy chunk whose download is cut by a passing network drop recovers by itself. `quietChunk` imports it once
 * more when its grace period ends and the browser is online again, so the card renders without its error boundary and
 * without a `console.error` from React. (Blocked chunks that stay blocked still end on "Try again": chunk-unload,
 * muscle-map, nutrition-today NU-1 and shell B8 cover that.)
 *
 * The cut itself is logged by the browser ("Failed to load resource"); only those lines, for the app's own files, are allowed. An "Importing a module script failed" or "Failed to fetch dynamically imported module" error
 * fails the test through the default console guard.
 */

// page.route can't see requests a service worker makes, and a cached chunk would never be cut: keep the worker out.
test.use({ serviceWorkers: 'block' });

const NUTRITION_CHUNK = /\/assets\/NutritionCard-[\w-]+\.js(?:\?.*)?$/;

async function openToday(page: Page): Promise<void> {
  await page.goto('/today');
  await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible({
    timeout: 15_000,
  });
}

test.describe('K44 a cut chunk download recovers by itself', () => {
  test.describe('a card chunk cut', () => {
    test.use({
      allowedConsoleErrors: [
        /^console\.error: Failed to load resource: [^(]*\(https?:\/\/[^/]+\/assets\/NutritionCard-[\w-]+\.js:/,
      ],
    });

    test('the Nutrition card chunk download is cut: the card still renders', async ({ page }) => {
      // Every request for the chunk in the first second fails: WebKit's modulepreload (when it sends one) and the
      // import's own fetch, which is what the import waits for in both browsers. The one re-import comes a grace
      // (1.5 s) after the failure, so it lands after the cut ends.
      let requests = 0;
      let cutUntil = 0;
      await page.route(NUTRITION_CHUNK, async (route: Route) => {
        requests += 1;
        if (cutUntil === 0) cutUntil = Date.now() + 1_000;
        if (Date.now() < cutUntil) {
          await route.abort('internetdisconnected');
          return;
        }
        await route.continue();
      });
      await openToday(page);
      await expect(page.getByTestId('nutrition-card')).toBeVisible({ timeout: 15_000 });
      await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
      expect(requests).toBeGreaterThanOrEqual(2);
    });
  });

  test.describe('the network drops and comes back', () => {
    // Going offline cuts every app request in flight, not only the chunk the test waits for: the other chunks and
    // styles, a Figtree font file still downloading, and the boot step's idle catalog check (`/data/manifest.json`,
    // which never rejects and runs again on the next start). The drop has to start while the first load is still
    // fetching, so those requests can't be settled first without moving it. Only these "Failed to load resource" lines
    // are allowed; a module or script error still fails the test.
    test.use({
      allowedConsoleErrors: [
        /^console\.error: Failed to load resource: [^(]*\(https?:\/\/[^/]+\/(?:assets\/[\w-]+\.(?:js|css|woff2)|data\/manifest\.json):/,
      ],
    });

    test('offline for a second while the Nutrition card chunk downloads: every card renders', async ({
      page,
      context,
      browserName,
    }) => {
      // Going offline also cuts the cards' shared dependencies. WebKit keeps a failed module fetch in its module map
      // for the life of the document, so a card whose dependency was cut cannot load again without a reload there
      // (whatwg/html#6768). The HTML spec no longer caches such failures (whatwg/html#10327, "Don't cache HTTP errors
      // in the module map"); WebKit tracks implementing it as bug 319492. The test above covers WebKit's
      // recoverable case, a cut card chunk.
      test.skip(
        browserName === 'webkit',
        'WebKit keeps failed dependency fetches in its module map (see the comment).',
      );
      let requests = 0;
      let cutUntil = 0;
      let reconnect: ReturnType<typeof setTimeout> | undefined;
      await page.route(NUTRITION_CHUNK, async (route: Route) => {
        requests += 1;
        if (cutUntil === 0) {
          cutUntil = Date.now() + 1_000;
          await context.setOffline(true);
          reconnect = setTimeout(() => {
            reconnect = undefined;
            context.setOffline(false).catch(() => undefined);
          }, 1_000);
        }
        if (Date.now() < cutUntil) {
          await route.abort('internetdisconnected');
          return;
        }
        await route.continue();
      });
      try {
        await openToday(page);
        await expect(page.getByTestId('nutrition-card')).toBeVisible({ timeout: 15_000 });
        expect(requests).toBeGreaterThanOrEqual(2);
        // The other cards cut by the same drop came back too. A failed re-import would show its error card two grace
        // periods (2 x 1.5 s) after the cut, so look again once that has surely passed.
        await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
        await page.waitForTimeout(3_500);
        await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
      } finally {
        // A test that ends inside the drop must not leave the timer to fire against a closed context.
        if (reconnect !== undefined) clearTimeout(reconnect);
      }
    });
  });
});
