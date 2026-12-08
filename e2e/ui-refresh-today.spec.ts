import { randomUUID } from 'node:crypto';
import type { BrowserContext, Page } from '@playwright/test';
import { SETTINGS_DEFAULTS, SINGLETON_IDS } from '@castiron/core/schema';
import { seedRecords } from './support/seed';
import { expect, expectNoAxeViolations, test } from './support/test';

/**
 * UI-refresh Part A E2E suite:
 * - A5 Chromium CLS guard (< 0.05 median across 5 cold loads at 390x844 & 1440x900 in 4 states)
 * - A4 Today header full title at 320/360/390/430 px + Customize button stability + 1200 px rail
 * - A3 200%-text bottom tab bar at 390 & 320 px (zero label overlap/clipping, 44x44 targets)
 * - A7/A8 TD-4 Weight sparkline & weekly training bars + data tables + Numbers-light
 * - Axe in light, dark, and forced colours on Today
 */

// Keep SW out so cold-load CLS measures real chunk loading consistently.
test.use({ serviceWorkers: 'block' });

function localDay(offset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function makeWeighIn(offset: number, kg: number) {
  const day = localDay(offset);
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return {
    id: randomUUID(),
    kind: 'weight',
    day,
    loggedAt: new Date(y, m - 1, d, 7, 30).getTime(),
    measure: { value: kg, unit: 'kg' },
    note: '',
    excludeFromTrend: false,
  };
}

function makeDefaultSeed(overrides: { numbersLight?: boolean; equationSex?: 'male' | null } = {}) {
  const workoutId = randomUUID();
  const exerciseKey = randomUUID();
  const today = localDay(0);
  const now = Date.now();
  return {
    settings: [
      {
        id: SINGLETON_IDS.settings,
        ...structuredClone(SETTINGS_DEFAULTS),
        onboardingCompletedAt: Date.UTC(2026, 11, 1, 12),
        profile: {
          ...structuredClone(SETTINGS_DEFAULTS.profile),
          equationSex: overrides.equationSex === undefined ? 'male' : overrides.equationSex,
          heightCm: 178,
          birthYearMonth: '1994-05',
          activity: 'moderate',
        },
        wellbeing: { numbersLight: overrides.numbersLight ?? false },
      },
    ],
    targets: [
      {
        id: SINGLETON_IDS.targets,
        mode: 'static',
        goal: 'maintain',
        rateKgPerWeek: 0,
        macroPreset: 'balanced',
        checkInWeekday: 0,
        waterMl: 2500,
        floorKcal: null,
        base: { energyKcal: 2400, proteinG: 165, carbsG: 270, fatG: 72, fiberG: 32 },
        dayOverrides: {},
      },
    ],
    bodyMetrics: [makeWeighIn(-14, 82.0), makeWeighIn(-7, 81.7), makeWeighIn(0, 81.4)],
    workouts: [
      {
        id: workoutId,
        day: today,
        name: 'Upper A',
        status: 'completed',
        startedAt: now - 3600_000,
        endedAt: now - 1200_000,
        notes: '',
        routineId: null,
        programId: null,
        programDayIndex: null,
        gymId: null,
        readiness: null,
      },
    ],
    sets: [
      {
        id: randomUUID(),
        workoutId,
        exerciseId: 'fx:Barbell_Squat',
        exerciseKey,
        order: 0,
        kind: 'warmup',
        loadKg: 60,
        reps: 8,
        rir: null,
        rpe: null,
        durationSec: null,
        distanceM: null,
        pain: false,
        completedAt: now - 3300_000,
      },
      {
        id: randomUUID(),
        workoutId,
        exerciseId: 'fx:Barbell_Squat',
        exerciseKey,
        order: 1,
        kind: 'working',
        loadKg: 100,
        reps: 5,
        rir: 2,
        rpe: null,
        durationSec: null,
        distanceM: null,
        pain: false,
        completedAt: now - 3000_000,
      },
      {
        id: randomUUID(),
        workoutId,
        exerciseId: 'fx:Barbell_Squat',
        exerciseKey,
        order: 2,
        kind: 'working',
        loadKg: 100,
        reps: 5,
        rir: 2,
        rpe: null,
        durationSec: null,
        distanceM: null,
        pain: false,
        completedAt: now - 2700_000,
      },
      {
        id: randomUUID(),
        workoutId,
        exerciseId: 'fx:Barbell_Squat',
        exerciseKey,
        order: 3,
        kind: 'working',
        loadKg: 100,
        reps: 5,
        rir: 1,
        rpe: null,
        durationSec: null,
        distanceM: null,
        pain: false,
        completedAt: now - 2400_000,
      },
    ],
  };
}

function makeEmptySeed() {
  return {
    settings: [
      {
        id: SINGLETON_IDS.settings,
        ...structuredClone(SETTINGS_DEFAULTS),
        onboardingCompletedAt: Date.UTC(2026, 11, 1, 12),
        profile: {
          ...structuredClone(SETTINGS_DEFAULTS.profile),
          equationSex: 'male',
        },
      },
    ],
  };
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[mid] ?? 0)
    : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

async function installClsObserver(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    const win = window as unknown as {
      __clsValue: number;
      __clsEntries: { value: number; startTime: number }[];
    };
    win.__clsValue = 0;
    win.__clsEntries = [];
    if (typeof PerformanceObserver === 'undefined') return;
    try {
      const obs = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const shift = entry as PerformanceEntry & { value?: number; hadRecentInput?: boolean };
          if (!shift.hadRecentInput && typeof shift.value === 'number') {
            win.__clsValue += shift.value;
            win.__clsEntries.push({ value: shift.value, startTime: shift.startTime });
          }
        }
      });
      obs.observe({ type: 'layout-shift', buffered: true });
    } catch {
      // Non-Chromium engines do not support layout-shift.
    }
  });
}

async function waitForTodaySettled(page: Page, expectWeightCard: boolean): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByTestId('nutrition-card')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('heading', { level: 2, name: 'Water', exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await expect(
    page.getByRole('heading', { level: 2, name: "Today's workout", exact: true }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('today-progress')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('today-week-training-bars')).toBeVisible({ timeout: 15_000 });
  if (expectWeightCard) {
    await expect(
      page.getByRole('heading', { level: 2, name: 'Weight trend', exact: true }),
    ).toBeVisible({ timeout: 15_000 });
  }
  // Wait for two animation frames + font swap settlement.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        void document.fonts.ready.then(() => {
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              setTimeout(resolve, 250);
            });
          });
        });
      }),
  );
}

test.describe('UI-refresh Part A — Today & Shell', () => {
  test('[A5] Today CLS stays under 0.05 (median of 5 cold loads) across 4 states at 390 and 1440', async ({
    browser,
    baseURL,
  }, testInfo) => {
    test.skip(
      browser.browserType().name() !== 'chromium',
      'Layout Instability API (CLS) is Chromium-only',
    );
    test.setTimeout(180_000);

    const states = [
      { name: 'default', seed: makeDefaultSeed(), expectWeight: true },
      {
        name: 'numbers-light',
        seed: makeDefaultSeed({ numbersLight: true }),
        expectWeight: false,
      },
      {
        name: 'notice-due',
        seed: makeDefaultSeed({ equationSex: null }),
        expectWeight: true,
      },
      { name: 'empty', seed: makeEmptySeed(), expectWeight: true },
    ] as const;

    const viewports = [
      { name: '390x844', width: 390, height: 844 },
      { name: '1440x900', width: 1440, height: 900 },
    ] as const;

    const summary: Record<string, { median: number; runs: number[] }> = {};

    for (const vp of viewports) {
      for (const state of states) {
        const context = await browser.newContext({
          ...(baseURL !== undefined ? { baseURL } : {}),
          viewport: { width: vp.width, height: vp.height },
          serviceWorkers: 'block',
        });
        await installClsObserver(context);
        const page = await context.newPage();
        await seedRecords(page, state.seed);

        const runs: number[] = [];
        for (let i = 0; i < 5; i += 1) {
          await page.goto('/today', { waitUntil: 'load' });
          await waitForTodaySettled(page, state.expectWeight);
          const cls = await page.evaluate(
            () => (window as unknown as { __clsValue: number }).__clsValue,
          );
          runs.push(Number(cls.toFixed(4)));
        }

        const med = Number(median(runs).toFixed(4));
        summary[`${vp.name}:${state.name}`] = { median: med, runs };
        await context.close();
      }
    }

    // Attach & log medians so the author note and reviewer have exact measurements.
    await testInfo.attach('cls-medians.json', {
      body: JSON.stringify(summary, null, 2),
      contentType: 'application/json',
    });
    console.log('CLS_MEDIANS:', JSON.stringify(summary));

    for (const [key, result] of Object.entries(summary)) {
      expect(result.median, `CLS median for ${key} (runs: ${result.runs.join(', ')})`).toBeLessThan(
        0.05,
      );
    }
  });

  test('[A4] desktop 1200 px rail layout, 1199 px single column, DOM order, and Customize in both regions', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await seedRecords(page, makeDefaultSeed());

    // 1440x900: 2-column grid with <aside> right rail holding Weight trend & Progress.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/today');
    await waitForTodaySettled(page, true);

    const rail = page.getByRole('complementary', { name: 'Body and progress' });
    await expect(rail).toBeVisible();
    await expect(
      rail.getByRole('heading', { level: 2, name: 'Weight trend', exact: true }),
    ).toBeVisible();
    await expect(
      rail.getByRole('heading', { level: 2, name: 'Progress', exact: true }),
    ).toBeVisible();

    const nutritionBox = await page.getByTestId('nutrition-card').boundingBox();
    const railBox = await rail.boundingBox();
    if (!nutritionBox || !railBox) throw new Error('Missing nutrition or rail bounding box');
    expect(railBox.x).toBeGreaterThan(nutritionBox.x + 200);
    expect(railBox.width).toBeGreaterThanOrEqual(320);
    expect(railBox.width).toBeLessThanOrEqual(360);

    // 1199x900: collapses to single column (rail stacks beneath main column).
    await page.setViewportSize({ width: 1199, height: 900 });
    await expect
      .poll(async () => {
        const nb = await page.getByTestId('nutrition-card').boundingBox();
        const rb = await rail.boundingBox();
        return nb && rb ? rb.y > nb.y + nb.height - 20 : false;
      })
      .toBe(true);

    // Customize hides a rail card and reorders main cards cleanly.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole('button', { name: 'Customize', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Customize Today' });
    await expect(sheet).toBeVisible();
    await sheet.getByRole('switch', { name: 'Weight trend' }).uncheck({ force: true });
    await sheet.getByRole('button', { name: 'Move Water up' }).click();
    await sheet.getByRole('button', { name: 'Done' }).click();
    await expect(sheet).toBeHidden();

    await expect(
      rail.getByRole('heading', { level: 2, name: 'Weight trend', exact: true }),
    ).toHaveCount(0);
    await expect(
      rail.getByRole('heading', { level: 2, name: 'Progress', exact: true }),
    ).toBeVisible();
  });

  test('[A4] full Today h1 at 320/360/390/430 px and Customize button stays put across sync label changes', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await seedRecords(page, makeDefaultSeed());

    for (const width of [320, 360, 390, 430]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/today');
      await waitForTodaySettled(page, true);

      const h1 = page.getByRole('heading', { level: 1, name: /^Today/ });
      const metrics = await h1.evaluate((el) => ({
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
        textOverflow: getComputedStyle(el).textOverflow,
        docOverflow: document.documentElement.scrollWidth - window.innerWidth,
      }));
      expect(metrics.scrollWidth, `h1 clipped at ${width}px`).toBeLessThanOrEqual(
        metrics.clientWidth + 1,
      );
      expect(metrics.textOverflow).not.toBe('ellipsis');
      expect(metrics.docOverflow, `page horizontal overflow at ${width}px`).toBeLessThanOrEqual(0);
    }

    // At 390px, changing the SyncBadge label must not move the Customize button.
    await page.setViewportSize({ width: 390, height: 844 });
    const customize = page.getByRole('button', { name: 'Customize', exact: true });
    const syncBadge = page.getByRole('button', { name: /^Sync status:/ });
    await expect(syncBadge).toBeVisible();

    const before = await customize.boundingBox();
    if (!before) throw new Error('Missing Customize bounding box');

    // Simulate switching through longer sync labels directly on the badge text node.
    for (const label of ['Offline · 12 saved', 'Syncing…', 'Needs attention', 'Local only']) {
      await syncBadge.evaluate((btn, nextLabel) => {
        const span = btn.querySelector('span');
        if (span) span.textContent = nextLabel;
      }, label);
      const after = await customize.boundingBox();
      if (!after) throw new Error(`Missing Customize bounding box for ${label}`);
      expect(Math.abs(after.x - before.x), `Customize X moved for "${label}"`).toBeLessThanOrEqual(
        1,
      );
      expect(Math.abs(after.y - before.y), `Customize Y moved for "${label}"`).toBeLessThanOrEqual(
        1,
      );
    }
  });

  test('[A3] 200%-text bottom tab bar at 390 and 320 px has zero overlap, zero clipping, and 44x44 targets', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await seedRecords(page, makeEmptySeed());

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/today');
      await waitForTodaySettled(page, true);

      // Set root font size to 200% (32px).
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });

      const nav = page.getByRole('navigation', { name: 'Bottom navigation' });
      await expect(nav).toBeVisible();

      const tabNames = ['Today', 'Food', 'Train', 'Progress', 'More'];
      const boxes: { name: string; x: number; width: number; height: number }[] = [];

      for (const name of tabNames) {
        const tab = nav.getByRole('link', { name, exact: true });
        await expect(tab).toBeVisible();
        const info = await tab.evaluate((el) => {
          const rect = el.getBoundingClientRect();
          const span = el.querySelector('span');
          const spanRect = span?.getBoundingClientRect();
          return {
            x: rect.x,
            width: rect.width,
            height: rect.height,
            labelClipped: span ? span.scrollWidth > span.clientWidth + 1 : false,
            spanWidth: spanRect?.width ?? 0,
          };
        });
        expect(info.width, `${name} target width at ${width}px`).toBeGreaterThanOrEqual(44);
        expect(info.height, `${name} target height at ${width}px`).toBeGreaterThanOrEqual(44);
        expect(info.labelClipped, `${name} label clipped at ${width}px`).toBe(false);
        boxes.push({ name, x: info.x, width: info.width, height: info.height });
      }

      // Adjacent tabs must not overlap horizontally.
      for (let i = 1; i < boxes.length; i += 1) {
        const prev = boxes[i - 1];
        const curr = boxes[i];
        if (!prev || !curr) continue;
        expect(curr.x, `${prev.name} overlaps ${curr.name} at ${width}px`).toBeGreaterThanOrEqual(
          prev.x + prev.width - 1,
        );
      }

      // Page itself must not horizontally overflow (overflow stays contained inside the tab bar).
      const overflowInfo = await page.evaluate(() => {
        const overflow = document.documentElement.scrollWidth - window.innerWidth;
        const wide =
          overflow > 0
            ? [...document.querySelectorAll('*')]
                .filter((el) => {
                  if (el.closest('nav[aria-label="Bottom navigation"]')) return false;
                  const r = el.getBoundingClientRect();
                  return r.right > window.innerWidth + 1 && r.width > 0;
                })
                .slice(0, 8)
                .map((el) => ({
                  tag: el.tagName,
                  cls: (el.getAttribute('class') ?? '').slice(0, 60),
                  txt: el.textContent.trim().slice(0, 30),
                  right: Math.round(el.getBoundingClientRect().right),
                }))
            : [];
        return { overflow, wide };
      });
      expect(
        overflowInfo.overflow,
        `page overflow at 200% text (${width}px): ${JSON.stringify(overflowInfo.wide)}`,
      ).toBeLessThanOrEqual(0);
    }
  });

  test('[A7/A8] TD-4 weight sparkline and weekly training bars render with tables, and Numbers-light hides weight', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await seedRecords(page, makeDefaultSeed());
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/today');
    await waitForTodaySettled(page, true);

    // A7: Weight trend 30-day sparkline & disclosed data table.
    const weightCard = page.getByRole('region', { name: 'Weight trend' });
    await expect(
      weightCard.getByRole('img', { name: /^Trend 81\.\d kg, down \d\.\d kg in 30 days$/ }),
    ).toBeVisible();
    await weightCard.getByRole('button', { name: /show data table/i }).click();
    const weightTable = weightCard.getByRole('table', { name: /weight trend data table/i });
    await expect(weightTable).toBeVisible();
    await expect(weightTable.getByRole('row')).toHaveCount(4); // header + 3 points

    // A8: Progress weekly training bars (3 working sets, warm-up excluded) & disclosed data table.
    const bars = page.getByTestId('today-week-training-bars');
    await expect(bars).toContainText('3 sets over 1 day this week');
    await bars.getByRole('button', { name: /show data table/i }).click();
    const barsTable = bars.getByRole('table', { name: /this week's training data table/i });
    await expect(barsTable).toBeVisible();
    await expect(barsTable.getByRole('row')).toHaveCount(8); // header + 7 days
    await expect(barsTable).toContainText('3 sets');

    // Numbers-light hides Weight trend completely while keeping training bars visible.
    await seedRecords(page, makeDefaultSeed({ numbersLight: true }));
    await page.goto('/today');
    await waitForTodaySettled(page, false);
    await expect(page.getByRole('heading', { level: 2, name: 'Weight trend' })).toHaveCount(0);
    await expect(page.getByTestId('today-week-training-bars')).toBeVisible();
  });

  test('[Axe] Today passes axe in light, dark, and forced colours', async ({
    page,
    browserName,
  }) => {
    test.setTimeout(90_000);
    await seedRecords(page, makeDefaultSeed());
    await page.setViewportSize({ width: 1440, height: 900 });

    // Light
    await page.emulateMedia({ colorScheme: 'light', forcedColors: 'none' });
    await page.goto('/today');
    await waitForTodaySettled(page, true);
    await expectNoAxeViolations(page);

    // Dark
    await page.emulateMedia({ colorScheme: 'dark', forcedColors: 'none' });
    await page.reload();
    await waitForTodaySettled(page, true);
    await expectNoAxeViolations(page);

    // Forced colours (Windows High Contrast emulation is Chromium-only; WebKit lacks dark ButtonFace).
    if (browserName === 'chromium') {
      await page.emulateMedia({ colorScheme: 'dark', forcedColors: 'active' });
      await page.reload();
      await waitForTodaySettled(page, true);
      await expectNoAxeViolations(page);
    }
  });

  test('[Q1-BUG-1] ActiveWorkoutBar with running rest timer passes axe (WCAG 2.5.3 Label in Name)', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await seedRecords(page, makeEmptySeed());
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/train');
    await page.getByRole('button', { name: 'Start empty workout' }).first().click();
    await expect(page).toHaveURL(/\/train\/workout\/[0-9a-f-]+$/);

    // On the workout's own logger route with no rest timer, the floating bar is hidden at phone width too.
    await expect(page.getByRole('region', { name: 'Active workout and rest timer' })).toHaveCount(
      0,
    );

    // Add an exercise and complete Set 1 so the rest timer starts in ActiveWorkoutBar.
    await page.getByRole('button', { name: 'Add exercise' }).first().click();
    const picker = page.getByRole('dialog', { name: 'Add exercise' });
    await picker.getByRole('searchbox', { name: /Search exercises/i }).fill('Barbell Bench Press');
    await picker
      .getByRole('button', { name: /Barbell Bench Press/i })
      .first()
      .click();
    await page.getByRole('checkbox', { name: /Complete Set 1, Barbell Bench Press/i }).click();

    await expect(
      page.getByRole('button', { name: '−15s — Subtract 15 seconds from rest timer' }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: '+15s — Add 15 seconds to rest timer' }),
    ).toBeVisible();
    await expectNoAxeViolations(page);

    // Navigate to Today while the rest timer runs: the bar shows +15s and also passes axe.
    await page.goto('/today');
    await expect(
      page.getByRole('button', { name: '+15s — Add 15 seconds to rest timer' }),
    ).toBeVisible({ timeout: 15_000 });
    await expectNoAxeViolations(page);
  });
});
