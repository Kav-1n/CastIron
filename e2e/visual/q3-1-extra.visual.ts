import type { Page, TestInfo } from '@playwright/test';
import { expect, test } from '../support/test';
import {
  chunk,
  chunkFailureErrors,
  failRequests,
  settle,
  shoot,
  startSession,
} from './support/capture';
import { captureSmall } from './support/small';

/**
 * @q3-1-extra: extra captures for the Q3-1 shell audit (docs/qa/Q3-1.md). Run alone, one project at a time:
 *   npx playwright test -c e2e/visual/playwright.visual.config.ts q3-1-extra.visual.ts --project=<project> --trace=off
 * (a) N12: a Today notice whose chunk fails after the 6 s safety timer; (b) the sticky page header with 200% text,
 * scrolled; (c) K57 M2 n-3: the workout bar's error card at 320 px.
 */

const NOTICE_CHUNK = 'CheckInDueCard';

/** Top of the Water card heading (the card under the notice slot), in CSS px from the top of the document. */
async function waterTop(page: Page): Promise<number> {
  return page.evaluate(() => {
    const heading = [...document.querySelectorAll('h2, h3')].find(
      (el) => el.textContent.trim() === 'Water',
    );
    return heading === undefined
      ? -1
      : Math.round(heading.getBoundingClientRect().top + window.scrollY);
  });
}

/** Layout shifts recorded since load (Chromium only; empty in WebKit). */
async function shifts(page: Page): Promise<number[]> {
  return page.evaluate(() => (window as unknown as { __q31Shifts?: number[] }).__q31Shifts ?? []);
}

function annotate(info: TestInfo, description: string): void {
  info.annotations.push({ type: 'q3-1', description });
  console.log(`[q3-1 ${info.project.name}] ${description}`);
}

test.describe('@q3-1-extra N12: a notice chunk that fails after the safety timer', () => {
  test.use({ allowedConsoleErrors: chunkFailureErrors(NOTICE_CHUNK) });

  test('check-in notice held past 6 s, then failed', async ({ page }, info) => {
    test.setTimeout(90_000);
    await page.addInitScript(() => {
      const store: number[] = [];
      (window as unknown as { __q31Shifts: number[] }).__q31Shifts = store;
      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            const shift = entry as PerformanceEntry & { value: number; hadRecentInput: boolean };
            if (!shift.hadRecentInput) store.push(Math.round(shift.value * 10_000) / 10_000);
          }
        }).observe({ type: 'layout-shift', buffered: true });
      } catch {
        // WebKit has no layout-shift entries; the Water card position still tells the story.
      }
    });
    await startSession(page, { profile: 'seeded', theme: 'dark' });
    let markRequested: () => void = () => undefined;
    const requested = new Promise<void>((resolve) => {
      markRequested = resolve;
    });
    let fail: () => void = () => undefined;
    const failed = new Promise<void>((resolve) => {
      fail = resolve;
    });
    await page.route(chunk(NOTICE_CHUNK), async (route) => {
      markRequested();
      await failed;
      await route.abort('failed').catch(() => undefined);
    });
    await page.goto('/today');
    await requested;
    await expect(page.getByText('Water today').first()).toBeVisible({ timeout: 20_000 });
    await settle(page, { loading: true });
    const held = await waterTop(page);
    await shoot(page, info, {
      area: 'shell',
      slug: 'q3-1-notice',
      state: 'held',
      theme: 'dark',
      profile: 'seeded',
      screenOnly: true,
      note: 'Q3-1 extra (N12): the check-in notice chunk is held; the slot reserves its height.',
    });
    // The session clock is faked: run it past the 6 s safety timer, then wait for the reserve to go.
    await page.clock.runFor(6_500);
    await expect.poll(() => waterTop(page), { timeout: 15_000 }).not.toBe(held);
    await settle(page, { loading: true });
    const released = await waterTop(page);
    await shoot(page, info, {
      area: 'shell',
      slug: 'q3-1-notice',
      state: 'released',
      theme: 'dark',
      profile: 'seeded',
      screenOnly: true,
      note: 'Q3-1 extra (N12): after the 6 s safety timer the reserve is released while the chunk is still pending.',
    });
    const shiftsBeforeFailure = await shifts(page);
    fail();
    // The error card mounts after the 1.5 s chunk-failure grace (CHUNK_FAILURE_GRACE_MS) on the faked clock.
    await page.waitForTimeout(500);
    await page.clock.runFor(2_000);
    await expect(page.getByText(/Couldn.t load/i).first()).toBeVisible({ timeout: 20_000 });
    await settle(page);
    const errored = await waterTop(page);
    await shoot(page, info, {
      area: 'shell',
      slug: 'q3-1-notice',
      state: 'error',
      theme: 'dark',
      profile: 'seeded',
      screenOnly: true,
      note: 'Q3-1 extra (N12): the chunk then fails and the error card mounts in the slot.',
    });
    annotate(
      info,
      `Water heading top: held ${String(held)} px, released ${String(released)} px, error ${String(errored)} px; ` +
        `layout shifts before failure [${shiftsBeforeFailure.join(', ')}], all [${(await shifts(page)).join(', ')}]`,
    );
  });
});

test.describe('@q3-1-extra sticky header with 200% text, scrolled', () => {
  const scrollBy = (y: number) => async (page: Page) => {
    await page.evaluate((top) => {
      window.scrollTo(0, top);
    }, y);
  };
  captureSmall('shell', [
    {
      slug: 'q3-1-today-scrolled',
      path: '/today',
      before: scrollBy(700),
      screenOnly: true,
      note: 'Q3-1 extra: Today scrolled 700 px; how much of the screen does the sticky header keep?',
    },
    {
      slug: 'q3-1-more-scrolled',
      path: '/more',
      before: scrollBy(500),
      screenOnly: true,
      note: 'Q3-1 extra: More scrolled 500 px; how much of the screen does the sticky header keep?',
    },
  ]);
});

test.describe('@q3-1-extra K57 n-3: the workout bar error card on a small phone', () => {
  test.use({ allowedConsoleErrors: chunkFailureErrors('ActiveWorkoutBar') });

  test('workout bar chunk fails at 320 and 390', async ({ page }, info) => {
    test.skip(
      info.project.name !== 'iphone-webkit',
      'Phone sizes are captured on the iPhone project.',
    );
    await startSession(page, { profile: 'active', theme: 'dark' });
    await failRequests(page, chunk('ActiveWorkoutBar'));
    for (const size of [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(size);
      await page.goto('/today');
      await expect(page.getByRole('button', { name: /Try again/i }).first()).toBeVisible({
        timeout: 20_000,
      });
      await settle(page);
      await shoot(page, info, {
        area: 'shell',
        slug: 'q3-1-workout-bar-error',
        state: size.width === 320 ? 'small' : 'loaded',
        theme: 'dark',
        profile: 'active',
        screenOnly: true,
        note: 'Q3-1 extra (K57 M2 n-3): the workout bar chunk failed; does "Try again" wrap?',
      });
    }
  });
});
