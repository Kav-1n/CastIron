import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { SETTINGS_DEFAULTS, SINGLETON_IDS } from '@castiron/core/schema';
import { seedRecords } from './support/seed';
import { expect, expectNoAxeViolations, test } from './support/test';

const ROUTINE_ID = '00000000-0000-4000-8000-00000000b630';

const CANVAS_CHUNK = /\/assets\/MuscleMapCanvas-[\w-]+\.(css|js)(\?.*)?$/;

async function waitForLayout(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            resolve();
          });
        });
      }),
  );
}

/** Distance from the flex container top to the sibling below `MuscleMap` (immune to scroll). */
async function offsetBelowMap(page: Page, nextSelector: string): Promise<number> {
  return page.evaluate((sel) => {
    const next = document.querySelector<HTMLElement>(sel);
    const parent = next?.parentElement;
    if (!next || !parent) return Number.NaN;
    return next.getBoundingClientRect().top - parent.getBoundingClientRect().top;
  }, nextSelector);
}

async function applyRootTextScaleOnLoad(page: Page, scalePct: 100 | 200): Promise<void> {
  if (scalePct !== 200) return;
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      document.documentElement.style.fontSize = '200%';
    });
  });
}

async function seedRoutine(page: Page): Promise<void> {
  await seedRecords(page, {
    settings: [
      {
        ...SETTINGS_DEFAULTS,
        id: SINGLETON_IDS.settings,
        onboardingCompletedAt: Date.UTC(2026, 11, 1, 12),
      },
    ],
    routines: [
      {
        id: ROUTINE_ID,
        name: 'Probe Routine',
        folder: 'Full',
        notes: '',
        archived: false,
        exercises: [
          {
            key: '00000000-0000-4000-8000-000000000001',
            exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
            supersetGroup: null,
            restSec: null,
            notes: '',
            sets: [
              {
                kind: 'working' as const,
                reps: { min: 8, max: 12 },
                load: null,
                rir: 2,
                durationSec: null,
                distance: null,
              },
            ],
            progression: { rule: 'double' as const, increment: null },
          },
        ],
      },
    ],
  });
}

// K57: hold the MuscleMapCanvas chunk, leave the page, then fail the held request while the old page unloads. WebKit
// cancels in-flight chunk downloads on navigation; a lazy import without the unload guard then reaches the console.
test('[K57] a canvas chunk that fails while the page is leaving stays quiet', async ({
  page,
  browserName,
}) => {
  // Chromium logs every aborted request as "Failed to load resource"; the guard under test is WebKit's unload cancel.
  test.skip(browserName === 'chromium', 'the unload-cancel race is WebKit behaviour');
  test.setTimeout(120_000);
  const held: Array<() => Promise<void>> = [];
  let leaving = false;
  await page.route(/\/assets\/MuscleMapCanvas-[\w-]+\.(css|js)(\?.*)?$/, async (route) => {
    if (leaving) {
      await route.continue();
      return;
    }
    held.push(() => route.abort('failed'));
  });
  await seedRoutine(page);
  await page.goto(`/train/routines/${ROUTINE_ID}`);
  await expect.poll(() => held.length, { timeout: 60_000 }).toBeGreaterThan(0);
  // Navigate away and fail the held request in the same moment, as WebKit does when it cancels on navigation.
  leaving = true;
  const away = page.goto('/train/routines');
  for (const fail of held) await fail();
  await away;
  await expect(page.getByLabel('Search routines')).toBeVisible();
  await page.waitForTimeout(2500);
});

// K57 follow-up (M1): the muscle map is decoration inside the routine editor. When its chunk can't load, the editor
// stays usable, an inline message replaces the figure, and Try again brings the figure back.
test.describe('[K57-M1] a canvas chunk that cannot load', () => {
  // The aborted chunk requests are the point of the test: the browser logs the failed fetches and the failed dynamic
  // import (Chromium names the chunk; WebKit says "Importing a module script failed"). One pattern, because Playwright
  // reads a two-item array in test.use as a [value, options] fixture tuple.
  // The service worker would answer a precached chunk without the route seeing it, so keep it out of this test.
  test.use({
    serviceWorkers: 'block',
    allowedConsoleErrors: [
      /\/assets\/MuscleMapCanvas-[\w-]+\.(?:css|js)|Importing a module script failed|Failed to fetch dynamically imported module/,
    ],
  });

  test('keeps the editor, shows the inline message, and Try again brings the figure back', async ({
    page,
  }, testInfo) => {
    test.setTimeout(180_000);
    let blocked = true;
    await page.route(CANVAS_CHUNK, async (route) => {
      if (blocked) await route.abort('failed');
      else await route.continue();
    });
    await seedRoutine(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await page.goto(`/train/routines/${ROUTINE_ID}`);

    // After the grace period the failure shows as one inline message; the editor is still there.
    const card = page.getByTestId('chunk-card-error');
    await expect(card).toBeVisible({ timeout: 60_000 });
    await expect(card).toContainText("Couldn't load the muscle map");
    await expect(page.getByLabel('Routine name')).toBeVisible();
    await expect(page.getByText('Page unavailable')).toHaveCount(0);
    await page.waitForTimeout(500);
    await expect(card).toBeVisible();

    // The message keeps the figure's reserved height, and its button is a real, 44 px target.
    const retry = card.getByRole('button', { name: 'Try again' });
    const box = await retry.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    const cardHeight = (await card.boundingBox())?.height ?? 0;
    expect(cardHeight).toBeGreaterThan(250);
    const nextSelector = 'ul[aria-label="Session volume & muscle preview"]';
    const nextBefore390 = await offsetBelowMap(page, nextSelector);
    await retry.focus();
    await expect(retry).toBeFocused();

    // Evidence for the three viewports (gitignored).
    mkdirSync('.shots/K57-M1', { recursive: true });
    // WebKit's screenshot path injects a <style> the app's CSP refuses (see fixtures/nutrition/shots.ts), so only
    // Chromium takes the pictures.
    const shot = async (name: string): Promise<void> => {
      if (!testInfo.project.name.includes('chromium')) return;
      await card.scrollIntoViewIfNeeded();
      await page.screenshot({
        path: `.shots/K57-M1/${name}.png`,
        caret: 'initial',
        animations: 'allow',
      });
    };
    await shot('390x844-light');
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    await shot('390x844-dark');
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1440, height: 900 });
    await shot('1440x900-light');
    await page.emulateMedia({ forcedColors: 'active' });
    await shot('1440x900-forced-colors');
    await page.emulateMedia({ forcedColors: 'none' });
    // WebKit settles container-query units on the frame after a viewport/media change (Chromium
    // already yields while taking the skipped screenshots above).
    await waitForLayout(page);
    const cardHeight1440 = (await card.boundingBox())?.height ?? 0;
    const nextBefore1440 = await offsetBelowMap(page, nextSelector);
    testInfo.annotations.push({
      type: 'k57-m1-card-height',
      description: `390=${String(cardHeight)}, 1440=${String(cardHeight1440)}`,
    });

    // Requests allowed again: Try again loads the canvas and the figure replaces the message.
    blocked = false;
    await page.getByTestId('chunk-card-error').getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByTestId('chunk-card-error')).toHaveCount(0, { timeout: 30_000 });
    await expect(page.locator('[data-ui="muscle-map"] svg')).not.toHaveCount(0, {
      timeout: 30_000,
    });
    await expect(page.getByLabel('Routine name')).toBeVisible();
    await waitForLayout(page);
    // The boundary wraps only the figure stage while the legend renders in both states, so the
    // sibling below the map moves 0 px at both desktop (1440 px) and phone (390 px) widths (F1).
    const stage = page.locator('[data-muscle-map-stage="true"]').first();
    const stageHeight1440 = (await stage.boundingBox())?.height ?? 0;
    const nextAfter1440 = await offsetBelowMap(page, nextSelector);
    expect(Math.abs(stageHeight1440 - cardHeight1440)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(nextAfter1440 - nextBefore1440)).toBeLessThanOrEqual(0.5);
    await page.setViewportSize({ width: 390, height: 844 });
    await waitForLayout(page);
    const stageHeight390 = (await stage.boundingBox())?.height ?? 0;
    const nextAfter390 = await offsetBelowMap(page, nextSelector);
    testInfo.annotations.push({
      type: 'k57-m1-figure-height',
      description: `390=${String(stageHeight390)}, 1440=${String(stageHeight1440)}`,
    });
    expect(Math.abs(stageHeight390 - cardHeight)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(nextAfter390 - nextBefore390)).toBeLessThanOrEqual(0.5);
    await expectNoAxeViolations(page);
  });

  test('[MM-1N F1] wrapping roles legend (Barbell Deadlift) moves 0 px on Try again at 100% and 200% text', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const nextSelector = 'main dl';
    for (const scalePct of [100, 200] as const) {
      let blocked = true;
      await page.unroute(CANVAS_CHUNK);
      await page.route(CANVAS_CHUNK, async (route) => {
        if (blocked) await route.abort('failed');
        else await route.continue();
      });
      if (scalePct === 200) {
        await page.goto('about:blank');
        await applyRootTextScaleOnLoad(page, 200);
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
      await page.goto('/train/exercises/fx:Barbell_Deadlift');
      const card = page.getByTestId('chunk-card-error');
      await expect(card).toBeVisible({ timeout: 60_000 });
      await waitForLayout(page);

      const retry = card.getByRole('button', { name: 'Try again' });
      const btnBox = await retry.boundingBox();
      expect(
        btnBox?.height ?? 0,
        `Try again height at ${String(scalePct)}%`,
      ).toBeGreaterThanOrEqual(44);
      expect(btnBox?.width ?? 0, `Try again width at ${String(scalePct)}%`).toBeGreaterThanOrEqual(
        44,
      );
      const legendVisibleOnFail = await page.locator('[data-muscle-legend]').first().isVisible();
      const nextBefore = await offsetBelowMap(page, nextSelector);

      blocked = false;
      await retry.click();
      await expect(page.getByTestId('chunk-card-error')).toHaveCount(0, { timeout: 30_000 });
      await expect(page.locator('[data-ui="muscle-map"] svg')).not.toHaveCount(0, {
        timeout: 30_000,
      });
      await waitForLayout(page);
      const nextAfter = await offsetBelowMap(page, nextSelector);
      expect(
        Math.abs(nextAfter - nextBefore),
        `Barbell Deadlift shift at ${String(scalePct)}% text`,
      ).toBeLessThanOrEqual(0.5);
      expect(legendVisibleOnFail, 'roles legend stays visible during canvas failure').toBe(true);
    }
  });

  test('[MM-1N F1] routine heat key moves 0 px on Try again at 390 px with 200% text', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    let blocked = true;
    await page.route(CANVAS_CHUNK, async (route) => {
      if (blocked) await route.abort('failed');
      else await route.continue();
    });
    await seedRoutine(page);
    await applyRootTextScaleOnLoad(page, 200);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await page.goto(`/train/routines/${ROUTINE_ID}`);
    const card = page.getByTestId('chunk-card-error');
    await expect(card).toBeVisible({ timeout: 60_000 });
    await waitForLayout(page);

    const retry = card.getByRole('button', { name: 'Try again' });
    const btnBox = await retry.boundingBox();
    expect(btnBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(btnBox?.width ?? 0).toBeGreaterThanOrEqual(44);
    const legendVisibleOnFail = await page
      .locator('[data-muscle-legend="heat"]')
      .first()
      .isVisible();
    const nextSelector = 'ul[aria-label="Session volume & muscle preview"]';
    const nextBefore = await offsetBelowMap(page, nextSelector);

    blocked = false;
    await retry.click();
    await expect(page.getByTestId('chunk-card-error')).toHaveCount(0, { timeout: 30_000 });
    await expect(page.locator('[data-ui="muscle-map"] svg')).not.toHaveCount(0, {
      timeout: 30_000,
    });
    await waitForLayout(page);
    const nextAfter = await offsetBelowMap(page, nextSelector);
    expect(Math.abs(nextAfter - nextBefore), 'routine heat shift at 200% text').toBeLessThanOrEqual(
      0.5,
    );
    expect(legendVisibleOnFail, 'heat colour key stays visible during canvas failure').toBe(true);
  });
});

// K57 follow-up (M2): the floating workout slot is a shell widget, outside every route's error boundary.
// - Its own light chunk only checks whether a workout is active: when it fails, nothing shows (no card on every page).
// - The bar's chunk loads only during a workout: when it fails, one compact card takes the bar's footprint.
test.describe('[K57-M2] the floating workout slot when a chunk cannot load', () => {
  test.use({
    serviceWorkers: 'block',
    allowedConsoleErrors: [
      /\/assets\/ActiveWorkout(?:Slot|Bar)-[\w-]+\.js|Importing a module script failed|Failed to fetch dynamically imported module/,
    ],
  });

  const SLOT = /\/assets\/ActiveWorkoutSlot-[\w-]+\.js(\?.*)?$/;
  const BAR = /\/assets\/ActiveWorkoutBar-[\w-]+\.js(\?.*)?$/;
  const VIEWPORTS = [
    { name: '390x844', width: 390, height: 844 },
    { name: '320x568', width: 320, height: 568 },
    { name: '1440x900', width: 1440, height: 900 },
  ] as const;

  test('a failed slot chunk shows nothing on Today (no workout), and loads on the next route', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    let blocked = true;
    let requests = 0;
    await page.route(SLOT, async (route) => {
      requests += 1;
      if (blocked) await route.abort('failed');
      else await route.continue();
    });
    await seedRoutine(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/today');
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 30_000 });
    // The failure counts after the grace period; wait it out, then nothing must have appeared.
    await expect.poll(() => requests, { timeout: 30_000 }).toBeGreaterThan(0);
    // The first route settling can retry the chunk once more; wait until no request is in flight (3.5 s without a new
    // one, longer than the 1.5 s grace) so the navigation below is the only trigger.
    let seen = -1;
    await expect
      .poll(
        () => {
          const settled = requests === seen;
          seen = requests;
          return settled;
        },
        { intervals: [3500], timeout: 30_000 },
      )
      .toBe(true);
    await expect(page.getByTestId('chunk-card-error')).toHaveCount(0);
    await expect(page.getByText('Page unavailable')).toHaveCount(0);
    await expect(page.getByText("Couldn't load the workout controls")).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();

    // The network is back: the next route asks for the chunk again.
    const before = requests;
    blocked = false;
    await page
      .getByRole('link', { name: /^Train/ })
      .first()
      .click();
    await expect.poll(() => requests, { timeout: 30_000 }).toBeGreaterThan(before);
    await expect(page.getByTestId('chunk-card-error')).toHaveCount(0);
    await expect(page.getByText('Page unavailable')).toHaveCount(0);
  });

  test('a failed bar chunk shows one card in the bar footprint; Try again returns the bar with focus kept', async ({
    page,
  }, testInfo) => {
    test.setTimeout(240_000);
    let blocked = false;
    await page.route(BAR, async (route) => {
      if (blocked) await route.abort('failed');
      else await route.continue();
    });
    await seedRecords(page, {
      settings: [
        {
          ...SETTINGS_DEFAULTS,
          id: SINGLETON_IDS.settings,
          onboardingCompletedAt: Date.UTC(2026, 11, 1, 12),
        },
      ],
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await page.goto('/train');
    await page.getByRole('button', { name: 'Start empty workout' }).first().click();
    await expect(page).toHaveURL(/\/train\/workout\/[0-9a-f-]+$/);
    // Let the logger finish loading, so no pending navigation of the app interrupts the next page.goto (WebKit).
    await expect(page.getByRole('button', { name: 'Add exercise' }).first()).toBeVisible({
      timeout: 30_000,
    });

    mkdirSync('.shots/K57-M2', { recursive: true });
    const shoot = async (name: string): Promise<void> => {
      if (!testInfo.project.name.includes('chromium')) return;
      await page.screenshot({
        path: `.shots/K57-M2/${name}.png`,
        caret: 'initial',
        animations: 'allow',
      });
    };
    const bar = page.getByRole('region', { name: 'Active workout and rest timer' });
    const card = page.getByTestId('chunk-card-error');
    type Box = { x: number; y: number; width: number; height: number };
    const boxOf = async (locator: typeof bar): Promise<Box> => {
      const box = await locator.boundingBox();
      if (!box) throw new Error('element has no box');
      return box;
    };

    // The normal bar, three viewports.
    const normal: Record<string, Box> = {};
    await page.goto('/today');
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await expect(bar).toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(300);
      normal[vp.name] = await boxOf(bar);
      if (vp.width < 1000) await shoot(`${vp.name}-bar-normal`);
    }

    // The bar's chunk fails on a fresh load: one card, no page error.
    blocked = true;
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/today');
    await expect(card).toBeVisible({ timeout: 60_000 });
    await expect(card).toHaveCount(1);
    await expect(card).toContainText("Couldn't load the workout controls");
    await expect(page.getByText('Page unavailable')).toHaveCount(0);
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(300);
      const cardBox = await boxOf(card);
      const barBox = normal[vp.name];
      if (!barBox) throw new Error(`no bar box for ${vp.name}`);
      testInfo.annotations.push({
        type: `k57-m2-${vp.name}`,
        description: `bar ${JSON.stringify(barBox)} card ${JSON.stringify(cardBox)}`,
      });
      // The card covers no more than the bar: no taller (a hair of rounding), no wider, same corner.
      expect(cardBox.height).toBeLessThanOrEqual(barBox.height + 2);
      expect(cardBox.width).toBeLessThanOrEqual(barBox.width + 1);
      expect(cardBox.y + cardBox.height).toBeGreaterThanOrEqual(barBox.y + barBox.height - 2);
      const retry = await boxOf(card.getByRole('button', { name: 'Try again' }));
      expect(retry.height).toBeGreaterThanOrEqual(44);
      expect(retry.width).toBeGreaterThanOrEqual(44);
      if (vp.width < 1000) await shoot(`${vp.name}-bar-failed`);
    }

    // Requests allowed again: Try again brings the bar back and focus stays on the page, not on <body>.
    await page.setViewportSize({ width: 390, height: 844 });
    blocked = false;
    await card.getByRole('button', { name: 'Try again' }).click();
    await expect(card).toHaveCount(0, { timeout: 30_000 });
    await expect(bar).toBeVisible({ timeout: 30_000 });
    const focus = await page.evaluate(() => {
      const active = document.activeElement;
      return {
        isBody: active === document.body,
        insideBar: Boolean(
          active?.closest('[aria-label="Active workout and rest timer"]') ||
          active?.querySelector('[aria-label="Active workout and rest timer"]'),
        ),
      };
    });
    expect(focus.isBody).toBe(false);
    expect(focus.insideBar).toBe(true);
    await shoot('390x844-bar-recovered');
    await expectNoAxeViolations(page);
  });
});
