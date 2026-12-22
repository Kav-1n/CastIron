import type { Page } from '@playwright/test';
import { localDay } from './fixtures/nutrition/records';
import { expect, test } from './support/test';

/**
 * CATALOG-NOTICE: the food picker, the Multi-Add review and its "Search again" box show "Food database is loading…"
 * while the food database loads, and keep it until the answer asked while loading has been replaced. Every DOM state
 * is recorded from the moment the database is held: "No match" or "No foods match" from loading never shows without
 * the notice, and the real results arrive once it is ready.
 *
 * The helpers below are copied from `food-search-catalog-ready.spec.ts` (specs never import each other); the debounce
 * held here is the picker's and RowSearch's 150 ms.
 */

// page.route can't see requests a service worker makes; keep the worker out so the bundle fetch is always routed.
test.use({ serviceWorkers: 'block' });

const today = localDay();
const FOODS_BUNDLE = '**/data/foods-generic.*.json';
const NOTICE = 'Food database is loading';
const PICKER_NO_RESULTS = 'No foods match. Try another word, or create a food first.';
const NO_MATCH = /^No match found for '/;

/** Test-side state the init script below keeps on `window`. */
interface StaleProbe {
  hold: boolean;
  readonly held: Map<number, () => void>;
  heldCount: number;
  /** While set, the search worker's `matchLines` requests wait in `heldMatches`. */
  holdMatches: boolean;
  readonly heldMatches: (() => void)[];
  heldMatchCount: number;
  readonly violations: string[];
}
type ProbeWindow = Window & { __staleProbe?: StaleProbe };

const DEBOUNCE_MS = 150; // ItemPicker's and RowSearch's DEBOUNCE_MS.

/**
 * Holds the search's debounce timer while `__staleProbe.hold` is set, so the window between two states the test
 * checks stays open for as long as it needs. The Multi-Add review's re-match has no debounce: its `matchLines` request
 * to the search worker is held instead, while `holdMatches` is set.
 */
async function installDebounceHold(page: Page): Promise<void> {
  await page.addInitScript((debounceMs: number) => {
    const probe: StaleProbe = {
      hold: false,
      held: new Map(),
      heldCount: 0,
      holdMatches: false,
      heldMatches: [],
      heldMatchCount: 0,
      violations: [],
    };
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
    // Comlink sends `{ type: 'APPLY', path: ['matchLines'] }` for the search worker's matchLines.
    const realPost = Object.getOwnPropertyDescriptor(Worker.prototype, 'postMessage')?.value as (
      this: Worker,
      ...args: unknown[]
    ) => void;
    Worker.prototype.postMessage = function post(this: Worker, ...args: unknown[]): void {
      const message = args[0] as { type?: unknown; path?: unknown } | null;
      const isMatch =
        typeof message === 'object' &&
        message !== null &&
        message.type === 'APPLY' &&
        Array.isArray(message.path) &&
        message.path[0] === 'matchLines';
      if (probe.holdMatches && isMatch) {
        probe.heldMatches.push(() => {
          Reflect.apply(realPost, this, args);
        });
        probe.heldMatchCount += 1;
        return;
      }
      Reflect.apply(realPost, this, args);
    } as typeof Worker.prototype.postMessage;
  }, DEBOUNCE_MS);
}

/** Holds the foods bundle fetch until `release` is called; `requested` settles once the loader asked for it. */
async function holdFoodsBundle(
  page: Page,
): Promise<{ readonly release: () => void; readonly requested: Promise<void> }> {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let markRequested: () => void = () => undefined;
  const requested = new Promise<void>((resolve) => {
    markRequested = resolve;
  });
  await page.route(FOODS_BUNDLE, async (route) => {
    markRequested();
    await gate;
    await route.continue();
  });
  return { release, requested };
}

/** How many debounce timers the probe has held so far. */
function heldCount(page: Page): Promise<number> {
  return page.evaluate(() => (window as ProbeWindow).__staleProbe?.heldCount ?? 0);
}

/** Stops holding and runs every held debounce timer. */
async function runHeldDebounces(page: Page): Promise<void> {
  await page.evaluate(() => {
    const probe = (window as ProbeWindow).__staleProbe;
    if (!probe) return;
    probe.hold = false;
    const pending = Array.from(probe.held.values());
    probe.held.clear();
    for (const run of pending) run();
  });
}

/** How many `matchLines` requests the probe has held so far. */
function heldMatchCount(page: Page): Promise<number> {
  return page.evaluate(() => (window as ProbeWindow).__staleProbe?.heldMatchCount ?? 0);
}

/** Stops holding and sends every held `matchLines` request. */
async function sendHeldMatches(page: Page): Promise<void> {
  await page.evaluate(() => {
    const probe = (window as ProbeWindow).__staleProbe;
    if (!probe) return;
    probe.holdMatches = false;
    const pending = probe.heldMatches.splice(0);
    for (const send of pending) send();
  });
}

/**
 * From now on, records every DOM state that shows an answer from loading (an element whose own text matches `stale`)
 * without the notice. `hold` and `holdMatches` start holding the re-run.
 */
async function watchStale(
  page: Page,
  stale: RegExp,
  holds: { readonly hold?: boolean; readonly holdMatches?: boolean },
): Promise<void> {
  await page.evaluate(
    ({ source, flags, notice, hold, holdMatches }) => {
      const probe = (window as ProbeWindow).__staleProbe;
      if (!probe) throw new Error('probe missing');
      const pattern = new RegExp(source, flags);
      const check = (): void => {
        const staleShown = Array.from(document.body.querySelectorAll('*')).some(
          (element) => element.children.length === 0 && pattern.test(element.textContent.trim()),
        );
        const noticeShown = document.body.textContent.includes(notice);
        if (staleShown && !noticeShown)
          probe.violations.push(`${String(Date.now())}: answer from loading, no notice`);
      };
      check();
      new MutationObserver(check).observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
      });
      probe.hold = hold;
      probe.holdMatches = holdMatches;
    },
    {
      source: stale.source,
      flags: stale.flags,
      notice: NOTICE,
      hold: holds.hold ?? false,
      holdMatches: holds.holdMatches ?? false,
    },
  );
}

function violations(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as ProbeWindow).__staleProbe?.violations ?? []);
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Opens Add Food's Quick tab, Multi-Add, and reviews `text` while the database is held. */
async function openMultiAddReview(page: Page, text: string): Promise<void> {
  await page.goto(`/food/${today}/add?tab=quick`);
  await page.getByRole('radio', { name: 'Multi-Add' }).click({ timeout: 30_000 });
  await page.getByRole('textbox', { name: 'Foods' }).fill(text);
  await page.getByRole('button', { name: 'Review' }).click();
  await expect(page.getByRole('list', { name: 'Foods to review' })).toBeVisible({
    timeout: 30_000,
  });
}

test('[CATALOG-NOTICE] the food picker keeps the notice until its answer from loading is replaced', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await installDebounceHold(page);
  const bundle = await holdFoodsBundle(page);

  await page.goto('/food/library/recipes/new');
  await bundle.requested;
  await page.getByRole('button', { name: 'Add ingredient' }).click({ timeout: 30_000 });
  const picker = page.getByRole('dialog', { name: 'Add ingredient' });
  const box = picker.getByRole('searchbox', { name: 'Search foods' });
  await box.fill('oats');

  const empty = picker.getByText(PICKER_NO_RESULTS);
  const notice = picker.getByText(NOTICE);
  await expect(empty).toBeVisible({ timeout: 30_000 });
  await expect(notice).toBeVisible();
  // Between the box and the answer, so the box never moves.
  const boxBottom = (await box.boundingBox())?.y ?? Number.NaN;
  const noticeTop = (await notice.boundingBox())?.y ?? Number.NaN;
  const emptyTop = (await empty.boundingBox())?.y ?? Number.NaN;
  expect(noticeTop).toBeGreaterThan(boxBottom);
  expect(emptyTop).toBeGreaterThan(noticeTop);

  await watchStale(page, new RegExp(`^${escapeRegExp(PICKER_NO_RESULTS)}$`), { hold: true });
  bundle.release();

  // The picker has seen the database turn ready when it schedules the re-run's debounce, which is now held.
  await expect.poll(() => heldCount(page), { timeout: 60_000 }).toBeGreaterThan(0);
  await expect(notice).toBeVisible();
  await expect(empty).toBeVisible();
  expect(await violations(page)).toEqual([]);

  await runHeldDebounces(page);
  await expect(
    picker.getByRole('list', { name: 'Search foods' }).getByRole('button').first(),
  ).toBeVisible({ timeout: 30_000 });
  await expect(notice).toBeHidden();
  await expect(empty).toBeHidden();
  await expect(box).toHaveValue('oats');
  expect(await violations(page)).toEqual([]);
});

test('[CATALOG-NOTICE] the Multi-Add review shows one notice and re-matches its rows once the database is ready', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await installDebounceHold(page);
  const bundle = await holdFoodsBundle(page);

  await openMultiAddReview(page, '80 g oats\n1 banana');
  await bundle.requested;
  const rows = page.getByRole('list', { name: 'Foods to review' });
  const notice = page.getByText(NOTICE);
  await expect(rows.getByText(NO_MATCH)).toHaveCount(2, { timeout: 30_000 });
  await expect(notice).toHaveCount(1);
  await expect(notice).toBeVisible();
  await expect(page.getByRole('button', { name: /^Add all \(0\)/ })).toBeVisible();

  await watchStale(page, NO_MATCH, { holdMatches: true });
  bundle.release();

  // The review has seen the database turn ready when it asks the worker again; that request is now held.
  await expect.poll(() => heldMatchCount(page), { timeout: 60_000 }).toBeGreaterThan(0);
  await expect(notice).toBeVisible();
  await expect(rows.getByText(NO_MATCH)).toHaveCount(2);
  expect(await violations(page)).toEqual([]);

  await sendHeldMatches(page);
  await expect(page.getByRole('button', { name: /^Add all \(2\)/ })).toBeVisible({
    timeout: 30_000,
  });
  await expect(rows.getByText(NO_MATCH)).toHaveCount(0);
  await expect(notice).toBeHidden();
  expect(await violations(page)).toEqual([]);
});

test('[CATALOG-NOTICE] the review notice covers the open "Search again" box until its re-run answers', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await installDebounceHold(page);
  const bundle = await holdFoodsBundle(page);

  await openMultiAddReview(page, 'oats');
  await bundle.requested;
  const notice = page.getByText(NOTICE);
  await expect(page.getByText(NO_MATCH)).toHaveCount(1, { timeout: 30_000 });

  await page.getByRole('button', { name: 'Search again for line 1' }).click();
  const box = page.getByRole('searchbox', { name: 'Search for line 1' });
  await expect(box).toBeVisible();
  await box.fill('rolled oats');
  await expect(page.getByText("No match found for 'rolled oats'")).toBeVisible({
    timeout: 30_000,
  });
  await expect(notice).toHaveCount(1);
  await expect(notice).toBeVisible();

  await watchStale(page, NO_MATCH, { hold: true });
  bundle.release();

  await expect.poll(() => heldCount(page), { timeout: 60_000 }).toBeGreaterThan(0);
  await expect(notice).toBeVisible();
  await expect(page.getByText("No match found for 'rolled oats'")).toBeVisible();
  expect(await violations(page)).toEqual([]);

  await runHeldDebounces(page);
  await expect(
    page.getByRole('list', { name: 'Matches for line 1' }).getByRole('button').first(),
  ).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("No match found for 'rolled oats'")).toBeHidden();
  await expect(notice).toBeHidden();
  await expect(box).toHaveValue('rolled oats');
  expect(await violations(page)).toEqual([]);
});

test('[CATALOG-NOTICE] removing the row with the open "Search again" box takes its part of the notice with it', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const bundle = await holdFoodsBundle(page);

  await openMultiAddReview(page, '80 g oats\n1 banana');
  await bundle.requested;
  const rows = page.getByRole('list', { name: 'Foods to review' });
  const notice = page.getByText(NOTICE);
  await expect(rows.getByText(NO_MATCH)).toHaveCount(2, { timeout: 30_000 });

  await page.getByRole('button', { name: 'Search again for line 1' }).click();
  const box = page.getByRole('searchbox', { name: 'Search for line 1' });
  await box.fill('rolled oats');
  await expect(page.getByText("No match found for 'rolled oats'")).toBeVisible({
    timeout: 30_000,
  });
  await page.getByRole('button', { name: 'Remove line 1' }).click();
  await expect(box).toBeHidden();
  await expect(rows.getByRole('listitem')).toHaveCount(1);
  // The banana row still waits for the loaded database.
  await expect(notice).toHaveCount(1);

  bundle.release();
  await expect(page.getByRole('button', { name: /^Add all \(1\)/ })).toBeVisible({
    timeout: 60_000,
  });
  await expect(notice).toBeHidden();
  // It does not come back, and the box stays closed.
  await page.waitForTimeout(1000);
  await expect(notice).toHaveCount(0);
  await expect(page.getByRole('searchbox', { name: /^Search for line/ })).toHaveCount(0);
});
