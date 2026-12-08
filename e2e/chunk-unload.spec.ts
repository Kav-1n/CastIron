import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { SETTINGS_DEFAULTS, SINGLETON_IDS } from '@castiron/core/schema';
import { seedRecords } from './support/seed';
import { expect, expectNoAxeViolations, test } from './support/test';

const ROUTINE_ID = '00000000-0000-4000-8000-00000000b630';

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
    const CANVAS = /\/assets\/MuscleMapCanvas-[\w-]+\.(css|js)(\?.*)?$/;
    await page.route(CANVAS, async (route) => {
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
    testInfo.annotations.push({ type: 'k57-m1-card-height', description: String(cardHeight) });

    // Requests allowed again: Try again loads the canvas and the figure replaces the message.
    blocked = false;
    await page.getByTestId('chunk-card-error').getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByTestId('chunk-card-error')).toHaveCount(0, { timeout: 30_000 });
    await expect(page.locator('[data-ui="muscle-map"] svg')).not.toHaveCount(0, {
      timeout: 30_000,
    });
    await expect(page.getByLabel('Routine name')).toBeVisible();
    // The message reserved the figure's room, so the swap does not shift the content below it.
    const figureHeight =
      (await page.locator('[data-ui="muscle-map"]').first().boundingBox())?.height ?? 0;
    testInfo.annotations.push({ type: 'k57-m1-figure-height', description: String(figureHeight) });
    expect(Math.abs(figureHeight - cardHeight)).toBeLessThanOrEqual(8);
    await expectNoAxeViolations(page);
  });
});
