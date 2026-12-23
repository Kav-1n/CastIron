import type { Route } from '@playwright/test';
import { returningSettings, seedJourney } from './support/records';
import { expect, test } from './support/test';

/**
 * WARM-START: a first visit must not depend on a card chunk to work offline. WebKit holds the window `load` event while
 * a dynamic import is pending, and the service worker registers after `load`, so a chunk imported ahead of its card
 * (`app/preloadToday.ts`) that never answers would keep the worker from registering. Only a page a worker already
 * controls preloads.
 */

// page.route doesn't see the worker's own precache requests in WebKit, so the worker installs while the page's
// request is held.
test.use({ serviceWorkers: 'allow' });

const NUTRITION_CHUNK = /\/assets\/NutritionCard-[\w-]+\.js(?:\?.*)?$/;

test('a first visit with a hung card chunk still registers the service worker', async ({
  page,
}) => {
  await seedJourney(page, { settings: [returningSettings()] });

  let held = 0;
  let release!: () => void;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(NUTRITION_CHUNK, async (route: Route) => {
    held += 1;
    await released;
    await route.continue();
  });

  try {
    // Not `load`: the card's own import is pending, and WebKit holds `load` for it once it started before `load`.
    await page.goto('/today', { waitUntil: 'domcontentloaded' });
    await expect.poll(() => held).toBeGreaterThan(0);
    await expect
      .poll(
        () =>
          page.evaluate(
            async () => (await navigator.serviceWorker.getRegistration())?.active?.state ?? 'none',
          ),
        { timeout: 30_000 },
      )
      .toBe('activated');
  } finally {
    release();
  }
  await expect(page.getByTestId('nutrition-card')).toBeVisible({ timeout: 15_000 });
});
