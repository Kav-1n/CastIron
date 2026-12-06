import type { Page } from '@playwright/test';
import { expect, test } from './support/test';

/**
 * ARCHITECTURE §19 #7 (B4a): `navigator.locks` works and serializes two pages of the same origin. Housekeeping relies
 * on it (`castiron-housekeeping`, `ifAvailable`), so one tab runs it at a time. Runs in every project; WebKit is the
 * one the check is about. Real iPhone Home Screen (standalone) mode is not covered by Playwright and stays unverified.
 *
 * The probe uses its own lock name, so the app's own idle housekeeping in these pages can't take it mid-test.
 */

const LOCK = 'castiron-e2e-lock-probe';
const MIN_HOLD_MS = 200;

declare global {
  interface Window {
    /** Ends the probe lock this page holds (set while it holds it). */
    __releaseProbeLock?: (() => void) | undefined;
  }
}

interface Held {
  readonly start: number;
  readonly end: number;
}

async function openApp(page: Page): Promise<void> {
  await page.goto('/today');
  await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible({
    timeout: 15_000,
  });
}

/**
 * Takes the probe lock in `page` and holds it until {@link release} (and at least MIN_HOLD_MS), so the test never
 * races a timer under a loaded machine.
 */
function holdLock(page: Page): Promise<Held> {
  return page.evaluate(
    ({ name, minHoldMs }) =>
      navigator.locks.request(name, async () => {
        const start = Date.now();
        await new Promise<void>((resolve) => {
          window.__releaseProbeLock = resolve;
        });
        await new Promise((resolve) =>
          setTimeout(resolve, Math.max(0, start + minHoldMs - Date.now())),
        );
        window.__releaseProbeLock = undefined;
        return { start, end: Date.now() };
      }),
    { name: LOCK, minHoldMs: MIN_HOLD_MS },
  );
}

function holds(page: Page): Promise<boolean> {
  return page.evaluate(() => window.__releaseProbeLock !== undefined);
}

async function release(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.__releaseProbeLock?.();
  });
}

function isHeld(page: Page): Promise<boolean> {
  return page.evaluate(async (name) => {
    const state = await navigator.locks.query();
    return (state.held ?? []).some((lock) => lock.name === name);
  }, LOCK);
}

function isPending(page: Page): Promise<boolean> {
  return page.evaluate(async (name) => {
    const state = await navigator.locks.query();
    return (state.pending ?? []).some((lock) => lock.name === name);
  }, LOCK);
}

test.describe('§19 #7: Web Locks across pages', () => {
  test('navigator.locks serializes two pages and ifAvailable sees the other holder', async ({
    page,
    context,
  }) => {
    test.setTimeout(60_000);
    const pageB = await context.newPage();
    await openApp(page);
    await openApp(pageB);
    expect(await page.evaluate(() => typeof navigator.locks.request)).toBe('function');

    const first = holdLock(page);
    await expect.poll(() => holds(page)).toBe(true);
    // Page B sees page A's lock (locks are per origin, not per page) before asking for it.
    await expect.poll(() => isHeld(pageB)).toBe(true);
    const tryNow = await pageB.evaluate(
      (name) => navigator.locks.request(name, { ifAvailable: true }, (lock) => lock !== null),
      LOCK,
    );
    expect(tryNow).toBe(false);

    // Page B's request waits while page A holds the lock, and is granted once A releases it.
    const second = holdLock(pageB);
    await expect.poll(() => isPending(page)).toBe(true);
    expect(await holds(pageB)).toBe(false);
    await release(page);
    const a = await first;
    await expect.poll(() => holds(pageB)).toBe(true);
    await release(pageB);
    const b = await second;
    expect(b.start).toBeGreaterThanOrEqual(a.end);
    expect(a.end - a.start).toBeGreaterThanOrEqual(MIN_HOLD_MS);
    await expect.poll(() => isHeld(page)).toBe(false);
    await pageB.close();
  });
});
