import { localDay } from './fixtures/nutrition/records';
import { expect, test } from './support/test';

/**
 * K65: a query typed while the food database is still loading is answered again when the database is ready, without
 * the user touching the box. The catalog's bundle fetch is held back until the empty answer has been shown, then
 * released.
 */

// page.route can't see requests a service worker makes; keep the worker out so the bundle fetch is always routed.
test.use({ serviceWorkers: 'block' });

const today = localDay();
const NO_MATCHES = { name: "No local matches for 'olive oil'" };
const FOODS_BUNDLE = '**/data/foods-generic.*.json';

test('[K65] a query typed while the food database loads shows its results once it is ready', async ({
  page,
}) => {
  test.setTimeout(90_000);

  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let requested: () => void = () => undefined;
  const bundleRequested = new Promise<void>((resolve) => {
    requested = resolve;
  });
  await page.route(FOODS_BUNDLE, async (route) => {
    requested();
    await gate;
    await route.continue();
  });

  await page.goto(`/food/${today}/add`);
  const search = page.getByRole('searchbox', { name: 'Search foods' });
  await expect(search).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Food database is loading')).toBeVisible();
  await search.fill('olive oil');

  // The loader has asked for the bundle and is held there; the query got its (empty) answer meanwhile.
  await bundleRequested;
  await expect(page.getByRole('heading', NO_MATCHES)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Food database is loading')).toBeVisible();

  release();

  // Nothing is typed from here on: the page asks again by itself.
  await expect(page.getByText('Food database is loading')).toBeHidden({ timeout: 60_000 });
  await expect(
    page.getByRole('list', { name: 'Search results' }).getByRole('button').first(),
  ).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('heading', NO_MATCHES)).toBeHidden();
  await expect(search).toHaveValue('olive oil');
});

/** Test-side state the init script below keeps on `window`. */
interface StaleProbe {
  hold: boolean;
  readonly held: Map<number, () => void>;
  heldCount: number;
  readonly violations: string[];
}
type ProbeWindow = Window & { __staleProbe?: StaleProbe };

const OATS_EMPTY = "No local matches for 'oats'";
const SEARCH_DEBOUNCE_MS = 120; // AddFoodPage's SEARCH_DEBOUNCE_MS; no other timer on this page uses 120 ms.

test('[FIX-SEARCH-STALE] once the database loads, the old empty answer never shows without the loading banner', async ({
  page,
}) => {
  test.setTimeout(90_000);

  // Holds the search's debounce timer once armed, so the window between "the database is ready" and "the re-run
  // answered" stays open for as long as the test needs (on a phone it can be long; here it is about 150 ms).
  await page.addInitScript((debounceMs: number) => {
    const probe: StaleProbe = { hold: false, held: new Map(), heldCount: 0, violations: [] };
    (window as ProbeWindow).__staleProbe = probe;
    const realSet = window.setTimeout.bind(window);
    const realClear = window.clearTimeout.bind(window);
    let nextId = 1_000_000_000;
    window.setTimeout = ((handler: TimerHandler, delay?: number, ...args: unknown[]): number => {
      if (probe.hold && delay === debounceMs && typeof handler === 'function') {
        const id = nextId++;
        probe.held.set(id, () => {
          (handler as (...a: unknown[]) => void)(...args);
        });
        probe.heldCount += 1;
        return id;
      }
      return realSet(handler, delay, ...args);
    }) as typeof window.setTimeout;
    window.clearTimeout = ((id?: number): void => {
      if (id !== undefined && probe.held.delete(id)) return;
      realClear(id);
    }) as typeof window.clearTimeout;
  }, SEARCH_DEBOUNCE_MS);

  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let requested: () => void = () => undefined;
  const bundleRequested = new Promise<void>((resolve) => {
    requested = resolve;
  });
  await page.route(FOODS_BUNDLE, async (route) => {
    requested();
    await gate;
    await route.continue();
  });

  await page.goto(`/food/${today}/add`);
  const search = page.getByRole('searchbox', { name: 'Search foods' });
  await expect(search).toBeVisible({ timeout: 30_000 });
  await search.fill('oats');
  await bundleRequested;
  const empty = page.getByRole('heading', { name: OATS_EMPTY });
  const banner = page.getByText('Food database is loading');
  await expect(empty).toBeVisible({ timeout: 30_000 });
  await expect(banner).toBeVisible();

  // From here on, record every DOM state that shows the old empty answer without the banner.
  await page.evaluate((emptyText: string) => {
    const probe = (window as ProbeWindow).__staleProbe;
    if (!probe) throw new Error('probe missing');
    const check = (): void => {
      const headings = document.querySelectorAll('h1, h2, h3, h4, [role="heading"]');
      const emptyShown = Array.from(headings).some((h) => h.textContent.trim() === emptyText);
      const bannerShown = document.body.textContent.includes('Food database is loading');
      if (emptyShown && !bannerShown)
        probe.violations.push(`${String(Date.now())}: empty answer, no banner`);
    };
    new MutationObserver(check).observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    probe.hold = true;
  }, OATS_EMPTY);

  release();

  // The page has seen the database turn ready when it schedules the re-run's debounce, which is now held.
  await expect
    .poll(() => page.evaluate(() => (window as ProbeWindow).__staleProbe?.heldCount ?? 0), {
      timeout: 60_000,
    })
    .toBeGreaterThan(0);
  await expect(banner).toBeVisible();
  await expect(empty).toBeVisible();
  expect(await page.evaluate(() => (window as ProbeWindow).__staleProbe?.violations ?? [])).toEqual(
    [],
  );

  // Let the re-run go: the results and the banner change together.
  await page.evaluate(() => {
    const probe = (window as ProbeWindow).__staleProbe;
    if (!probe) return;
    probe.hold = false;
    const pending = Array.from(probe.held.values());
    probe.held.clear();
    for (const run of pending) run();
  });
  await expect(
    page.getByRole('list', { name: 'Search results' }).getByRole('button').first(),
  ).toBeVisible({
    timeout: 30_000,
  });
  await expect(banner).toBeHidden();
  await expect(empty).toBeHidden();
  expect(await page.evaluate(() => (window as ProbeWindow).__staleProbe?.violations ?? [])).toEqual(
    [],
  );
});
