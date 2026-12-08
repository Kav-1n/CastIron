import type { Page } from '@playwright/test';
import { seedRecords } from './support/seed';
import { expect, expectNoAxeViolations, test } from './support/test';

const WORKOUT_ID = '00000000-0000-4000-8000-0000000b5001';
const BENCH_KEY = '00000000-0000-4000-8000-0000000b5002';
const SQUAT_KEY = '00000000-0000-4000-8000-0000000b5003';
const BENCH = 'fx:Barbell_Bench_Press_-_Medium_Grip';
const SQUAT = 'fx:Barbell_Squat';

function setRecord(
  index: number,
  exerciseKey: string,
  exerciseId: string,
  weightKg: number,
  completedAt: number | null,
) {
  return {
    id: `00000000-0000-4000-8000-0000000b51${String(index).padStart(2, '0')}`,
    workoutId: WORKOUT_ID,
    exerciseKey,
    exerciseId,
    // Orders restart per exercise, as the logger writes them, so stored sets replace the planned rows.
    order: 1000 * ((index % 4) + 1),
    kind: 'working',
    weight: { value: weightKg, unit: 'kg' },
    reps: 8,
    rir: 2,
    rpe: null,
    durationSec: null,
    distance: null,
    side: null,
    completedAt,
    pain: false,
    note: '',
  };
}

/** Two exercises with four working sets each; the first two bench sets are done. */
async function seedTwoExerciseWorkout(
  page: Page,
  name = 'Upper A',
  status: 'active' | 'completed' = 'active',
): Promise<void> {
  const startedAt = Date.now() - 25 * 60_000;
  const slot = (key: string, exerciseId: string) => ({
    key,
    exerciseId,
    supersetGroup: null,
    restSec: 120,
    notes: '',
    target: { sets: [], suggestion: null },
  });
  await seedRecords(page, {
    workouts: [
      {
        id: WORKOUT_ID,
        day: new Date(startedAt).toISOString().slice(0, 10),
        startedAt,
        endedAt: status === 'completed' ? startedAt + 20 * 60_000 : null,
        status,
        name,
        routineId: null,
        programId: null,
        programDayIndex: null,
        isDeload: false,
        notes: '',
        readiness: null,
        bodyweight: { value: 80, unit: 'kg' },
        exercises: [slot(BENCH_KEY, BENCH), slot(SQUAT_KEY, SQUAT)],
        gymAdapt: null,
      },
    ],
    sets: [
      setRecord(0, BENCH_KEY, BENCH, 80, startedAt + 5 * 60_000),
      setRecord(1, BENCH_KEY, BENCH, 80, startedAt + 9 * 60_000),
      setRecord(2, BENCH_KEY, BENCH, 80, null),
      setRecord(3, BENCH_KEY, BENCH, 80, null),
      setRecord(4, SQUAT_KEY, SQUAT, 100, null),
      setRecord(5, SQUAT_KEY, SQUAT, 100, null),
      setRecord(6, SQUAT_KEY, SQUAT, 100, null),
      setRecord(7, SQUAT_KEY, SQUAT, 100, null),
    ],
  });
}

/**
 * Counts the set rows that are fully visible between the bottom of whatever sticks to the top of the viewport
 * (app bar, logger header, KPI strip) and the top of whatever is fixed to the bottom (tab bar, session controls).
 */
async function rowsAboveFold(page: Page): Promise<number> {
  return page.evaluate(() => {
    const vh = window.innerHeight;
    let top = 0;
    let fold = vh;
    for (const el of document.querySelectorAll<HTMLElement>('body *')) {
      const pos = getComputedStyle(el).position;
      if (pos !== 'sticky' && pos !== 'fixed') continue;
      const rect = el.getBoundingClientRect();
      if (rect.height === 0 || rect.width === 0 || rect.height > vh / 2) continue;
      if (rect.top <= 1 || (pos === 'sticky' && rect.top < vh / 3))
        top = Math.max(top, rect.bottom);
      else if (rect.top > vh / 2 && rect.top < vh) fold = Math.min(fold, rect.top);
    }
    let count = 0;
    for (const row of document.querySelectorAll<HTMLElement>('[data-ui="set-row"]')) {
      const rect = row.getBoundingClientRect();
      if (rect.top >= top - 0.5 && rect.bottom <= fold + 0.5) count += 1;
    }
    return count;
  });
}

const ROUTINE_A = '00000000-0000-4000-8000-0000000b5201';
const ROUTINE_B = '00000000-0000-4000-8000-0000000b5202';
const PROGRAM_ID = '00000000-0000-4000-8000-0000000b5301';

function routineSlot(key: string, exerciseId: string, sets: number) {
  return {
    key,
    exerciseId,
    supersetGroup: null,
    restSec: 120,
    notes: '',
    sets: Array.from({ length: sets }, () => ({
      kind: 'working' as const,
      reps: { min: 6, max: 10 },
      load: null,
      rir: 2,
      durationSec: null,
      distance: null,
    })),
    progression: { rule: 'double' as const, increment: null },
  };
}

/** A completed workout (history), two routines in a folder and an active rotation program. */
async function seedTrainingScreens(page: Page): Promise<void> {
  await seedTwoExerciseWorkout(page, 'Upper A', 'completed');
  await seedRecords(page, {
    routines: [
      {
        id: ROUTINE_A,
        name: 'Upper A',
        folder: 'Strength',
        notes: '',
        archived: false,
        exercises: [
          routineSlot('00000000-0000-4000-8000-0000000b5211', BENCH, 4),
          routineSlot('00000000-0000-4000-8000-0000000b5212', SQUAT, 3),
        ],
      },
      {
        id: ROUTINE_B,
        name: 'Lower A',
        folder: 'Strength',
        notes: '',
        archived: false,
        exercises: [routineSlot('00000000-0000-4000-8000-0000000b5221', SQUAT, 4)],
      },
    ],
    programs: [
      {
        id: PROGRAM_ID,
        name: 'Upper / Lower',
        templateId: null,
        routineIds: [ROUTINE_A, ROUTINE_B],
        schedule: { type: 'rotation' },
        startDay: '2026-11-20',
        deloadEveryWeeks: null,
        active: true,
        endedDay: null,
        schemeState: {},
      },
    ],
  });
}

const SCREENS: readonly (readonly [string, string])[] = [
  ['Train hub', '/train'],
  ['Routines', '/train/routines'],
  ['Routine detail', `/train/routines/${ROUTINE_A}`],
  ['Programs', '/train/programs'],
  ['Program detail', `/train/programs/${PROGRAM_ID}`],
  ['History', '/train/history'],
];

async function openLogger(page: Page): Promise<void> {
  await page.goto(`/train/workout/${WORKOUT_ID}`);
  await expect(page.locator('[data-ui="set-row"]').nth(7)).toBeAttached({ timeout: 15_000 });
}

/** Horizontal overflow of the page and of every KPI label and value, in px. */
async function overflowReport(page: Page): Promise<{ page: number; values: number }> {
  return page.evaluate(() => {
    const doc = document.documentElement;
    let values = 0;
    for (const dd of document.querySelectorAll<HTMLElement>('[data-ui="kpi-strip"] :is(dt, dd)')) {
      values = Math.max(values, dd.scrollWidth - dd.clientWidth);
    }
    return { page: Math.max(0, doc.scrollWidth - doc.clientWidth), values };
  });
}

test.describe('UI-refresh Part B: training logger', () => {
  test('[TR-3] two-exercise workout at 390x844 shows more set rows above the fold than the base', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedTwoExerciseWorkout(page);
    await openLogger(page);
    // The floating session bar overlaps the bottom of the list on phones; count only what it leaves visible.
    await expect(
      page.getByRole('complementary', { name: 'Active session controls' }),
    ).toBeVisible();
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
    const count = await rowsAboveFold(page);
    test.info().annotations.push({ type: 'rows-above-fold', description: String(count) });
    console.log(`rows-above-fold: ${String(count)}`);
    // Base (db8d182) shows 5 rows; B3 asks for at least one more.
    expect(count).toBeGreaterThanOrEqual(6);
  });

  test('[TR-9] the KPI strip shows duration, volume and sets and stays under the header while scrolling', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedTwoExerciseWorkout(page);
    await openLogger(page);

    const strip = page.getByRole('group', { name: 'Workout totals' });
    await expect(strip).toBeVisible();
    // Two bench sets of 80 kg × 8 are done; eight working sets are planned.
    await expect(strip.getByText('1,280 kg')).toBeVisible();
    await expect(strip.getByText('2 / 8')).toBeVisible();
    await expect(strip.getByText('2 of 8 working sets done')).toBeAttached();
    const first = await strip.locator('dd').first().textContent();
    expect(first).toMatch(/^\d{1,2}:\d{2}(:\d{2})?$/);
    // Not a live region: the ticking clock must stay silent.
    expect(await strip.evaluate((el) => el.closest('[aria-live]') === null)).toBe(true);

    // A script scroll, not mouse.wheel: mobile WebKit has no wheel events.
    await page.evaluate(() => {
      window.scrollBy(0, 900);
    });
    await expect
      .poll(() => page.evaluate(() => window.scrollY), { timeout: 5_000 })
      .toBeGreaterThan(300);
    const box = await strip.boundingBox();
    expect(box).not.toBeNull();
    expect(box?.y ?? 999).toBeLessThan(120);
    await expect(strip).toBeInViewport();

    // Completing a set updates the strip at once.
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
    await page.getByRole('checkbox', { name: /^complete set 3, barbell bench press\b/i }).click();
    await expect(strip.getByText('3 / 8')).toBeVisible();
    await expect(strip.getByText('1,920 kg')).toBeVisible();
  });

  test('[TR-3] the header and strip reflow at 320 px and with 200% text; names wrap instead of truncating', async ({
    page,
  }) => {
    const longName = 'Heavy upper body day with paused bench and accessory supersets';
    await page.setViewportSize({ width: 320, height: 720 });
    await seedTwoExerciseWorkout(page, longName);
    await openLogger(page);
    const strip = page.getByRole('group', { name: 'Workout totals' });
    await expect(strip).toBeVisible();
    expect(await overflowReport(page)).toEqual({ page: 0, values: 0 });

    const name = page.getByLabel('Workout name');
    await expect(name).toHaveValue(longName);
    // Two lines are visible (the field grows to two lines, then scrolls inside itself).
    const lines = await name.evaluate((el) => {
      const lh = Number.parseFloat(getComputedStyle(el).lineHeight);
      return Math.round((el.clientHeight - 2) / lh);
    });
    expect(lines).toBeGreaterThanOrEqual(2);

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });
      await expect(strip).toBeVisible();
      const report = await overflowReport(page);
      expect(report.page, `page overflow at ${String(width)} px, 200% text`).toBe(0);
      expect(report.values, `KPI value overflow at ${String(width)} px, 200% text`).toBe(0);
      // Exercise names wrap; nothing is cut off with an ellipsis.
      const clipped = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('section h2')]
          .filter((h) => h.getBoundingClientRect().width > 0)
          .filter(
            (h) =>
              h.scrollWidth > h.clientWidth + 1 || getComputedStyle(h).textOverflow === 'ellipsis',
          )
          .map((h) => h.textContent),
      );
      expect(clipped).toEqual([]);
      await expect(page.getByRole('button', { name: 'Finish' })).toBeVisible();
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '';
      });
    }
  });

  test('[TR-3] the finish summary and the page behind it reflow with 200% text at 390 and 320 px', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedTwoExerciseWorkout(page);
    await openLogger(page);
    await page.getByRole('button', { name: 'Finish', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Workout complete' });
    await expect(sheet.getByRole('button', { name: 'Share summary card' })).toBeVisible({
      timeout: 15_000,
    });
    await expect(sheet.getByText('Duration', { exact: true })).toBeVisible();

    for (const [width, height] of [
      [390, 844],
      [320, 568],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });
      await expect(sheet).toBeVisible();
      const report = await sheet.evaluate((dialog) => {
        // The muscle map sizes itself in UI-muscles (a container query on its own row); hide it so this
        // checks the rest of the sheet, as the UI-muscles re-review did.
        const map = dialog.querySelector<HTMLElement>('section[aria-label="Muscles worked"]');
        if (map) map.style.display = 'none';
        const label = (el: Element) => `${el.tagName} "${el.textContent.slice(0, 24)}"`;
        let scroller = 0;
        const clipped: string[] = [];
        const outside: string[] = [];
        for (const el of [dialog, ...dialog.querySelectorAll<HTMLElement>('*')]) {
          const cs = getComputedStyle(el);
          const scrolls = /(auto|scroll)/.test(cs.overflowX + cs.overflowY);
          if (scrolls) scroller = Math.max(scroller, el.scrollWidth - el.clientWidth);
          // Text wider than its own box (e.g. a caps label in a narrow cell), skipping sr-only text.
          if (!scrolls && el.clientWidth > 1 && el.scrollWidth > el.clientWidth + 1)
            clipped.push(label(el));
          const r = el.getBoundingClientRect();
          if (r.width > 1 && (r.right > window.innerWidth + 0.5 || r.left < -0.5))
            outside.push(label(el));
        }
        if (map) map.style.display = '';
        const doc = document.documentElement;
        return { scroller, clipped, outside, page: Math.max(0, doc.scrollWidth - doc.clientWidth) };
      });
      expect(report.outside, `finish sheet boxes past the viewport at ${String(width)} px`).toEqual(
        [],
      );
      expect(report.clipped, `finish sheet text wider than its box at ${String(width)} px`).toEqual(
        [],
      );
      expect(report.scroller, `finish sheet horizontal scroll at ${String(width)} px`).toBe(0);
      expect(report.page, `page behind the sheet at ${String(width)} px`).toBe(0);
    }
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '';
    });
  });

  test('[TR-3] a completed workout keeps its full name readable at 390 px', async ({ page }) => {
    const longName = 'Heavy upper body day with paused bench and accessory supersets';
    await page.setViewportSize({ width: 390, height: 844 });
    await seedTwoExerciseWorkout(page, longName, 'completed');
    await page.goto(`/train/workout/${WORKOUT_ID}`);
    const name = page.getByLabel('Workout name');
    await expect(name).toHaveValue(longName, { timeout: 15_000 });
    const fits = await name.evaluate((el) => el.scrollHeight <= el.clientHeight + 1);
    const lines = await name.evaluate((el) =>
      Math.round((el.clientHeight - 2) / Number.parseFloat(getComputedStyle(el).lineHeight)),
    );
    // Either the whole name shows on two lines, or the field scrolls inside itself; it never collapses.
    expect(lines).toBeGreaterThanOrEqual(2);
    expect(fits || lines === 2).toBe(true);
    await expect(page.getByRole('group', { name: 'Workout totals' })).toBeVisible();
  });

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`[TR-3] the logger passes axe in ${colorScheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize({ width: 390, height: 844 });
      await seedTwoExerciseWorkout(page);
      await openLogger(page);
      await expectNoAxeViolations(page);
      await page.setViewportSize({ width: 1440, height: 900 });
      await expect(page.getByRole('group', { name: 'Workout totals' })).toBeVisible();
      await expectNoAxeViolations(page);
    });
  }

  test('[TR-3] the logger passes axe in forced colours, and the done rows keep a visible bar', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'light', forcedColors: 'active' });
    await page.setViewportSize({ width: 390, height: 844 });
    await seedTwoExerciseWorkout(page);
    await openLogger(page);
    await expectNoAxeViolations(page);
    const bars = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('[data-ui="set-row"]')].map((row) => ({
        done: row.dataset.completed === 'true',
        width: getComputedStyle(row).borderInlineStartWidth,
        colour: getComputedStyle(row).borderInlineStartColor,
      })),
    );
    const done = bars.filter((b) => b.done);
    const open = bars.filter((b) => !b.done);
    expect(done.length).toBe(2);
    for (const b of done) expect(b.width).toBe('3px');
    // Done rows show the system highlight bar; open rows do not.
    expect(new Set(done.map((b) => b.colour)).size).toBe(1);
    for (const b of open) expect(b.colour).not.toBe(done[0]?.colour);
  });
});

test.describe('UI-refresh Part B: training screens', () => {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`[TR-6] the hub, routines, programs and history pass axe in ${colorScheme} at 390 and 1440 px`, async ({
      page,
    }) => {
      test.setTimeout(120_000);
      await page.emulateMedia({ colorScheme });
      await seedTrainingScreens(page);
      for (const [label, url] of SCREENS) {
        for (const width of [390, 1440]) {
          await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
          await page.goto(url);
          await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({
            timeout: 15_000,
          });
          await page.waitForLoadState('networkidle');
          await test.step(`${label} at ${String(width)} px`, async () => {
            await expectNoAxeViolations(page);
          });
        }
      }
    });
  }

  test('[TR-6] routine card actions keep their names and 44 px targets, and nothing overflows at 320 px', async ({
    page,
  }) => {
    await seedTrainingScreens(page);
    await page.setViewportSize({ width: 320, height: 720 });
    await page.goto('/train/routines');
    await expect(page.getByRole('button', { name: 'Duplicate', exact: true }).first()).toBeVisible({
      timeout: 15_000,
    });
    for (const name of ['Duplicate', 'Folder', 'Archive']) {
      const button = page.getByRole('button', { name, exact: true }).first();
      await expect(button).toBeVisible();
      const box = await button.boundingBox();
      expect(box?.width ?? 0, `${name} width`).toBeGreaterThanOrEqual(44);
      expect(box?.height ?? 0, `${name} height`).toBeGreaterThanOrEqual(44);
    }
    for (const [label, url] of SCREENS) {
      await page.goto(url);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({
        timeout: 15_000,
      });
      await page.waitForLoadState('networkidle');
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `${label} overflows at 320 px`).toBeLessThanOrEqual(0);
    }
  });
});
