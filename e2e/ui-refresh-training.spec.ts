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

/**
 * Makes the Screen Wake Lock API grant the lock in every project, so the header shows its status
 * the way a phone does (Chromium headless and Linux WebKit do not grant it on their own).
 */
async function holdWakeLock(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const request = () => {
      const sentinel = Object.assign(new EventTarget(), {
        type: 'screen',
        released: false,
        release: () => {
          sentinel.released = true;
          sentinel.dispatchEvent(new Event('release'));
          return Promise.resolve();
        },
      });
      return Promise.resolve(sentinel);
    };
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } });
  });
}

/**
 * Whether the visible text of the logger header contains `text` with every box from the text up
 * to the header at least `minWidth` px wide: sr-only text (a 1 px box) or a tooltip does not count.
 */
async function headerShowsText(page: Page, text: string, minWidth = 40): Promise<boolean> {
  return page.evaluate(
    ({ text: wanted, minWidth: min }) => {
      const header = document.querySelector('header.sticky');
      if (!header) return false;
      const walker = document.createTreeWalker(header, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent?.includes(wanted)) continue;
        let el = node.parentElement;
        let ok = true;
        while (el && el !== header) {
          const r = el.getBoundingClientRect();
          if (r.width < min || r.height < 8 || getComputedStyle(el).visibility === 'hidden')
            ok = false;
          el = el.parentElement;
        }
        if (ok) return true;
      }
      return false;
    },
    { text, minWidth },
  );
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
  test('[TR-3] two-exercise workout at 390x844 shows more set rows above the fold than the base, with the wake-lock status in words', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    // Measured with the lock held: its status is the longest thing the header line can carry.
    await holdWakeLock(page);
    await seedTwoExerciseWorkout(page);
    await openLogger(page);
    // The status is words a sighted touch or keyboard user can read, not a glyph with a tooltip.
    await expect.poll(() => headerShowsText(page, 'Screen awake')).toBe(true);
    // Part A hides the floating active-workout bar on the logger route, so with no rest timer
    // running the fold is the top of the tab bar. `rowsAboveFold` takes whatever is fixed lowest.
    await expect(page.getByRole('complementary', { name: 'Active session controls' })).toBeHidden();
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
    const count = await rowsAboveFold(page);
    test.info().annotations.push({ type: 'rows-above-fold', description: String(count) });
    console.log(`rows-above-fold: ${String(count)}`);
    // Base (db8d182) shows 5 rows; B3 asked for at least one more. With Part A's logger route (no
    // floating active-workout bar) 7 fit: the 7th ends 23 px above the tab bar on Chromium, 29 px on WebKit.
    expect(count).toBeGreaterThanOrEqual(7);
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

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`[TR-9] the KPI strip draws Duration in the accent text colour and the totals in fg, in ${colorScheme}`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize({ width: 390, height: 844 });
      await seedTwoExerciseWorkout(page);
      await openLogger(page);
      const strip = page.getByRole('group', { name: 'Workout totals' });
      await expect(strip).toBeVisible();
      const colours = await strip.evaluate((el) => {
        // Resolve each token the way the browser does, through a probe's computed colour.
        const resolve = (token: string) => {
          const probe = document.createElement('span');
          probe.style.color = `var(${token})`;
          el.append(probe);
          const colour = getComputedStyle(probe).color;
          probe.remove();
          return colour;
        };
        return {
          values: [...el.querySelectorAll('dd')].map((dd) => getComputedStyle(dd).color),
          accentText: resolve('--accent-text'),
          textPrimary: resolve('--text-primary'),
        };
      });
      expect(colours.accentText).not.toBe(colours.textPrimary);
      expect(colours.values).toEqual([
        colours.accentText,
        colours.textPrimary,
        colours.textPrimary,
      ]);
    });
  }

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
    // A name longer than two lines shows exactly two: the box drops its vertical padding, so no part
    // of a third line peeks out under the second.
    const clamp = await name.evaluate((el) => {
      const cs = getComputedStyle(el);
      return {
        padding: [cs.paddingTop, cs.paddingBottom],
        spare: el.clientHeight - 2 * Number.parseFloat(cs.lineHeight),
        scrolls: el.scrollHeight > el.clientHeight + 1,
      };
    });
    expect(clamp.padding, 'clamped name padding').toEqual(['0px', '0px']);
    expect(clamp.spare, 'clamped name space beyond two lines').toBeGreaterThanOrEqual(0);
    expect(clamp.spare, 'clamped name space beyond two lines').toBeLessThan(1.5);
    expect(clamp.scrolls).toBe(true);

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });
      await expect(strip).toBeVisible();
      // Polled: WebKit can report the old layout for a frame after the viewport and text size change.
      await expect
        .poll(() => overflowReport(page), {
          message: `page and KPI value overflow at ${String(width)} px, 200% text`,
        })
        .toEqual({ page: 0, values: 0 });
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
    // The map is lazy; wait for it so the reflow check covers it.
    await expect(sheet.locator('[data-ui="muscle-map"]')).toBeAttached({ timeout: 15_000 });

    for (const [width, height] of [
      [390, 844],
      [320, 568],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });
      await expect(sheet).toBeVisible();
      // Polled: WebKit can report the old layout for a frame after the viewport and text size change.
      // `outside` lists boxes past the viewport, `clipped` text wider than its box, `scroller` the
      // sheet's horizontal scroll and `page` the page behind the sheet.
      await expect
        .poll(
          () =>
            sheet.evaluate((dialog) => {
              // The real muscle map is measured too: UI-muscles sizes it with a container query.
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
              const doc = document.documentElement;
              return {
                scroller,
                clipped,
                outside,
                page: Math.max(0, doc.scrollWidth - doc.clientWidth),
              };
            }),
          { message: `finish sheet reflow at ${String(width)} px, 200% text` },
        )
        .toEqual({ scroller: 0, clipped: [], outside: [], page: 0 });
    }
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '';
    });
  });

  test('[TR-3] the finish summary scrolls in the sheet body only: Save and Done stay reachable', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedTwoExerciseWorkout(page);
    await openLogger(page);
    await page.getByRole('button', { name: 'Finish', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Workout complete' });
    const save = sheet.getByRole('button', { name: 'Save as new routine' });
    const done = sheet.getByRole('button', { name: 'Done', exact: true });
    await expect(save).toBeVisible({ timeout: 15_000 });

    for (const [width, height] of [
      [390, 844],
      [320, 700],
      [1440, 900],
    ] as const) {
      for (const size of ['', '200%']) {
        await page.setViewportSize({ width, height });
        await page.evaluate((s) => {
          document.documentElement.style.fontSize = s;
        }, size);
        const where = `${String(width)}x${String(height)} ${size || '100%'} text`;
        // One scroller: the sheet body. The summary no longer caps its own height.
        await expect
          .poll(
            () =>
              sheet.evaluate(
                (dialog) =>
                  [...dialog.querySelectorAll<HTMLElement>('*')].filter((el) => {
                    const cs = getComputedStyle(el);
                    return (
                      /(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1
                    );
                  }).length,
              ),
            { message: `nested vertical scrollers at ${where}` },
          )
          .toBeLessThanOrEqual(1);
        await save.scrollIntoViewIfNeeded();
        await expect(save, `Save reachable at ${where}`).toBeInViewport({ ratio: 1 });
        await expect(done, `Done in view at ${where}`).toBeInViewport({ ratio: 1 });
        // The body scrolls to its end, so nothing past the last block is cut off.
        const reachesEnd = await sheet.evaluate((dialog) => {
          const body = [...dialog.querySelectorAll<HTMLElement>('*')].find((el) =>
            /(auto|scroll)/.test(getComputedStyle(el).overflowY),
          );
          if (!body) return true;
          body.scrollTop = body.scrollHeight;
          return Math.abs(body.scrollHeight - body.clientHeight - body.scrollTop) <= 1;
        });
        expect(reachesEnd, `sheet body scrolls to its end at ${where}`).toBe(true);
      }
    }
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '';
    });
  });

  test('[TR-3] the name field is a 44 px target and shares its row with kg and Finish at 320 px', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedTwoExerciseWorkout(page);
    await openLogger(page);
    const name = page.getByLabel('Workout name');
    await expect(name).toHaveValue('Upper A');
    const finish = page.getByRole('button', { name: 'Finish', exact: true });
    const unit = page.getByRole('button', { name: /^Switch display unit/ });
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 720 });
      await expect
        .poll(
          async () => {
            const [n, f, u] = await Promise.all([
              name.boundingBox(),
              finish.boundingBox(),
              unit.boundingBox(),
            ]);
            if (!n || !f || !u) return null;
            return {
              nameHeight: n.height >= 44,
              // kg and Finish start above the name field's bottom edge: the same row, not a second one.
              finishOnNameRow: f.y < n.y + n.height,
              unitOnNameRow: u.y < n.y + n.height,
            };
          },
          { message: `name row at ${String(width)} px` },
        )
        .toEqual({ nameHeight: true, finishOnNameRow: true, unitOnNameRow: true });
    }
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
    browserName,
  }) => {
    await page.emulateMedia({ colorScheme: 'light', forcedColors: 'active' });
    await page.setViewportSize({ width: 390, height: 844 });
    await seedTwoExerciseWorkout(page);
    await openLogger(page);
    // Axe runs where forced colours are emulated the Windows way (Chromium), as in theme.spec.ts;
    // WebKit does not restyle the page, so axe there would audit the normal palette. The bar check
    // below runs on every project.
    if (browserName === 'chromium') await expectNoAxeViolations(page);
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
      browserName,
    }) => {
      // 12 axe scans, each able to wait 2 s for animations (K58), need more than 120 s on WebKit under load (K54).
      test.setTimeout(browserName === 'webkit' ? 240_000 : 120_000);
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

  test('[TR-6] routine icon actions are plain IconButtons with muted icons and an Escape-dismissible label', async ({
    page,
  }) => {
    await seedTrainingScreens(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/train/routines');
    const duplicate = page.getByRole('button', { name: 'Duplicate', exact: true }).first();
    await expect(duplicate).toBeVisible({ timeout: 15_000 });

    // The first routine counts as selected, but the selection frame shows only beside the editor
    // pane (lg and up); on a phone every card has the same hairline.
    const firstCard = page.locator('li').filter({ has: duplicate }).first();
    const frame = () =>
      firstCard.evaluate((li) => {
        const probe = document.createElement('span');
        probe.style.color = 'var(--accent)';
        li.append(probe);
        const accent = getComputedStyle(probe).color;
        probe.remove();
        const cs = getComputedStyle(li);
        return { accentBorder: cs.borderTopColor === accent, outline: cs.outlineStyle };
      });
    expect(await frame(), 'first routine card at 390 px').toEqual({
      accentBorder: false,
      outline: 'none',
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect
      .poll(frame, { message: 'first routine card at 1440 px' })
      .toEqual({ accentBorder: true, outline: 'solid' });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(duplicate).toBeVisible();

    for (const name of ['Duplicate', 'Folder', 'Archive']) {
      const style = await page
        .getByRole('button', { name, exact: true })
        .first()
        .evaluate((button) => {
          const probe = document.createElement('span');
          probe.style.color = 'var(--text-secondary)';
          button.append(probe);
          const muted = getComputedStyle(probe).color;
          probe.remove();
          const cs = getComputedStyle(button);
          const icon = button.querySelector('svg');
          return {
            padding: [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft],
            iconIsMuted: icon !== null && getComputedStyle(icon).color === muted,
          };
        });
      expect(style.padding, `${name} padding`).toEqual(['0px', '0px', '0px', '0px']);
      expect(style.iconIsMuted, `${name} icon colour is --text-secondary`).toBe(true);
    }

    // Keyboard focus shows the visible label; Escape closes it and keeps focus on the button.
    await page.getByRole('link', { name: 'Edit' }).first().focus();
    await page.keyboard.press('Tab');
    await expect(duplicate).toBeFocused();
    const tip = page.getByRole('tooltip');
    await expect(tip).toHaveText('Duplicate');
    await page.keyboard.press('Escape');
    await expect(tip).toHaveCount(0);
    await expect(duplicate).toBeFocused();

    // In forced colours the filled label keeps an outline of its own.
    await page.emulateMedia({ forcedColors: 'active' });
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(tip).toHaveText('Duplicate');
    expect(await tip.evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe('1px');
  });

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`[TR-6] the Train hub with no program passes axe in ${colorScheme} forced colours`, async ({
      page,
      browserName,
    }) => {
      test.skip(browserName !== 'chromium', 'Chromium emulates Windows forced-colors mode');
      await page.emulateMedia({ colorScheme, forcedColors: 'active' });
      await seedTwoExerciseWorkout(page, 'Upper A', 'completed');
      for (const width of [390, 1440]) {
        await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
        await page.goto('/train');
        // The accent link paints as a control (ButtonFace and ButtonText), like a Button.
        const starter = page.getByRole('link', { name: 'Choose a starter program' });
        await expect(starter).toBeVisible({ timeout: 15_000 });
        await expect(starter).toHaveAttribute('data-ui', 'control');
        await page.waitForLoadState('networkidle');
        await test.step(`/train at ${String(width)} px`, async () => {
          await expectNoAxeViolations(page);
        });
      }
    });
  }

  test('[TR-6] every training route reflows at 320 and 390 px with 200% text', async ({ page }) => {
    test.setTimeout(120_000);
    await seedTrainingScreens(page);
    // The active logger at 200% text is covered by the header and strip reflow test; this visits
    // the completed one with the other six routes.
    const routes = [...SCREENS, ['Logger (completed)', `/train/workout/${WORKOUT_ID}`] as const];
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
      for (const [label, url] of routes) {
        await page.goto(url);
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({
          timeout: 15_000,
        });
        // Routine and program detail draw the volume preview's muscle map, which loads lazily; wait
        // for it so the check covers the real map.
        if (label === 'Routine detail' || label === 'Program detail') {
          await expect(page.locator('main [data-ui="muscle-map"]').first()).toBeVisible({
            timeout: 15_000,
          });
        }
        await page.evaluate(() => {
          document.documentElement.style.fontSize = '200%';
        });
        // Polled: WebKit can report the old layout for a frame after the text size change. `boxes`
        // is how far any box, the muscle map's included, reaches past the viewport, skipping boxes
        // inside a scroller or a clip (they cannot widen the page). Both must be 0.
        await expect
          .poll(
            () =>
              page.evaluate(() => {
                const doc = document.documentElement;
                const vw = doc.clientWidth;
                const main = document.querySelector('main') ?? document.body;
                const contained = (el: HTMLElement) => {
                  for (let p = el.parentElement; p && p !== main; p = p.parentElement) {
                    if (getComputedStyle(p).overflowX !== 'visible') return true;
                  }
                  return false;
                };
                let boxes = 0;
                for (const el of main.querySelectorAll<HTMLElement>('*')) {
                  const reach = el.getBoundingClientRect().right - vw;
                  if (reach > 0 && !contained(el)) boxes = Math.max(boxes, reach);
                }
                return { page: Math.max(0, doc.scrollWidth - vw), boxes: Math.round(boxes) };
              }),
            { message: `${label} at ${String(width)} px, 200% text` },
          )
          .toEqual({ page: 0, boxes: 0 });
        await page.evaluate(() => {
          document.documentElement.style.fontSize = '';
        });
      }
    }
  });

  test('[TR-6] workout row dates wrap under the name with 200% text at 320 and 390 px', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'Layout check, run on desktop-chromium');
    test.setTimeout(90_000);
    // Local calendar days, as the app files workouts: "Yesterday · Mon, Dec 7" is the longest
    // date the rows draw.
    const localDay = (ms: number) => {
      const d = new Date(ms);
      return `${String(d.getFullYear())}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };
    const now = Date.now();
    const yesterdayNoon = new Date(now);
    yesterdayNoon.setDate(yesterdayNoon.getDate() - 1);
    yesterdayNoon.setHours(12, 0, 0, 0);
    const todayStart = now - 60_000;
    const workout = (id: string, name: string, startedAt: number) => ({
      id,
      day: localDay(startedAt),
      startedAt,
      endedAt: startedAt + 45 * 60_000,
      status: 'completed',
      name,
      routineId: null,
      programId: null,
      programDayIndex: null,
      isDeload: false,
      notes: '',
      readiness: null,
      bodyweight: { value: 80, unit: 'kg' },
      exercises: [
        {
          key: BENCH_KEY,
          exerciseId: BENCH,
          supersetGroup: null,
          restSec: 120,
          notes: '',
          target: { sets: [], suggestion: null },
        },
      ],
      gymAdapt: null,
    });
    await seedRecords(page, {
      workouts: [
        workout('00000000-0000-4000-8000-0000000b5901', 'Bench E', yesterdayNoon.getTime()),
        workout('00000000-0000-4000-8000-0000000b5902', 'Upper A', todayStart),
      ],
    });

    // Every row's date (the leaf text holding "Mon, Dec 7"-style text): fully inside its row and
    // not clipped inside itself; `sameLine` says whether it shares the name's line.
    const dateReport = () =>
      page.evaluate(() => {
        const dateText = /\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun), [A-Z][a-z]{2} \d{1,2}\b/;
        return [...document.querySelectorAll<HTMLElement>('main li > a')].flatMap((row) => {
          const date = [...row.querySelectorAll<HTMLElement>('span')].find(
            (el) => el.childElementCount === 0 && dateText.test(el.textContent),
          );
          if (!date) return [];
          const r = row.getBoundingClientRect();
          const d = date.getBoundingClientRect();
          const name = row.querySelector<HTMLElement>('span');
          const n = name?.getBoundingClientRect();
          return [
            {
              text: date.textContent,
              inside: d.left >= r.left - 0.5 && d.right <= r.right + 0.5,
              clipped: date.scrollWidth > date.clientWidth,
              sameLine: n !== undefined && d.top < n.bottom && d.bottom > n.top,
            },
          ];
        });
      });

    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
      for (const url of ['/train', '/train/history']) {
        await page.goto(url);
        await expect(page.getByText(/Yesterday/i).first()).toBeVisible({ timeout: 15_000 });
        // At 100% text the rows keep their one-line look at 390 px: the date beside the name.
        if (width === 390) {
          const plain = await dateReport();
          expect(plain.length, `${url} rows at ${String(width)} px`).toBeGreaterThanOrEqual(2);
          for (const row of plain) {
            expect(row.sameLine, `${row.text} beside the name at 100% text`).toBe(true);
          }
        }
        await page.evaluate(() => {
          document.documentElement.style.fontSize = '200%';
        });
        await expect
          .poll(
            () =>
              page.evaluate(() => {
                const doc = document.documentElement;
                return Math.max(0, doc.scrollWidth - doc.clientWidth);
              }),
            { message: `${url} page overflow at ${String(width)} px, 200% text` },
          )
          .toBe(0);
        const big = await dateReport();
        expect(big.length, `${url} rows at ${String(width)} px`).toBeGreaterThanOrEqual(2);
        for (const row of big) {
          expect(
            { inside: row.inside, clipped: row.clipped },
            `${url}: "${row.text}" at ${String(width)} px, 200% text`,
          ).toEqual({ inside: true, clipped: false });
        }
        await page.evaluate(() => {
          document.documentElement.style.fontSize = '';
        });
      }
    }
  });

  test('[TR-6] the routines list column is 340 px wide at 1440 px', async ({ page }) => {
    await seedTrainingScreens(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/train/routines');
    await expect(page.getByRole('button', { name: 'Duplicate', exact: true }).first()).toBeVisible({
      timeout: 15_000,
    });
    const width = await page.evaluate(() => {
      const grid = [...document.querySelectorAll<HTMLElement>('main [style]')].find(
        (el) => el.style.getPropertyValue('--split-list-w') !== '',
      );
      return grid?.firstElementChild?.getBoundingClientRect().width ?? 0;
    });
    expect(width).toBeCloseTo(340, 0);
  });
});

test.describe('UI-refresh Part B: exercise library, detail and glyph discs (B11)', () => {
  const LIBRARY = '/train/exercises';
  const DETAIL = `/train/exercises/${encodeURIComponent(BENCH)}`;

  test('[TR-3] each logger card band carries a decorative 40 px disc and stays 56 px tall', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedTwoExerciseWorkout(page);
    await openLogger(page);
    const cards = page.locator('main section').filter({ has: page.locator('h2') });
    await expect(cards.first().getByTestId('exercise-glyph-badge')).toBeVisible({
      timeout: 15_000,
    });
    const bands = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('main [data-testid="exercise-glyph-badge"]')]
        .filter((disc) => disc.closest('section')?.querySelector('h2') !== null)
        .map((disc) => {
          const band = disc.parentElement;
          const r = disc.getBoundingClientRect();
          return {
            width: Math.round(r.width),
            height: Math.round(r.height),
            hidden: disc.getAttribute('aria-hidden'),
            focusable: disc.querySelector('[tabindex], a, button') !== null,
            band: Math.round(band?.getBoundingClientRect().height ?? 0),
          };
        }),
    );
    expect(bands).toHaveLength(2);
    for (const band of bands) {
      expect(band).toEqual({ width: 40, height: 40, hidden: 'true', focusable: false, band: 56 });
    }
    // The disc is decorative: the card heading's name is still just the exercise name.
    await expect(
      page.getByRole('heading', { level: 2, name: 'Barbell Bench Press' }),
    ).toBeVisible();
  });

  for (const status of ['active', 'completed'] as const) {
    test(`[TR-6] the ${status === 'active' ? 'logger' : 'History workout'} card name breaks only between words at 320 px with 200% text, and the disc steps aside only there`, async ({
      page,
    }) => {
      await seedTwoExerciseWorkout(page, 'Upper A', status);
      await page.setViewportSize({ width: 390, height: 844 });
      await openLogger(page);
      const disc = page.locator(
        'main section[data-ui="card"] [data-testid="exercise-glyph-badge"]',
      );
      await expect(disc.first()).toBeVisible({ timeout: 15_000 });
      await page.waitForLoadState('networkidle');
      await page.setViewportSize({ width: 320, height: 700 });
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });
      await expect
        .poll(
          () =>
            page.evaluate(() => {
              const doc = document.documentElement;
              const cards = [
                ...document.querySelectorAll<HTMLElement>('main section[data-ui="card"]'),
              ].filter((card) => card.querySelector('h2') !== null);
              return {
                page: Math.max(0, doc.scrollWidth - doc.clientWidth),
                // Only the exercise cards on screen (the desktop history pane is display: none here).
                cards: cards
                  .filter((card) => card.getClientRects().length > 0)
                  .map((card) => {
                    const h2 = card.querySelector('h2');
                    const broken: string[] = [];
                    const walker = document.createTreeWalker(h2 ?? card, NodeFilter.SHOW_TEXT);
                    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
                      const text = node.textContent ?? '';
                      for (const match of text.matchAll(/\S+/g)) {
                        const range = document.createRange();
                        range.setStart(node, match.index);
                        range.setEnd(node, match.index + match[0].length);
                        const tops = new Set(
                          [...range.getClientRects()].map((rect) => Math.round(rect.top)),
                        );
                        if (tops.size > 1) broken.push(match[0]);
                      }
                    }
                    const badge = card.querySelector('[data-testid="exercise-glyph-badge"]');
                    return {
                      broken,
                      disc: badge ? badge.getBoundingClientRect().width : -1,
                    };
                  }),
              };
            }),
          { message: `${status} logger card at 320 px, 200% text` },
        )
        .toEqual({
          page: 0,
          cards: [
            { broken: [], disc: 0 },
            { broken: [], disc: 0 },
          ],
        });
      // At 390 px the band is wide enough for the disc even with 200% text.
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(disc.first()).toBeVisible();
      await page.setViewportSize({ width: 320, height: 700 });
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '';
      });
      // Back at 100% text the disc returns, even at 320 px.
      await expect(disc.first()).toBeVisible();
    });
  }

  test('[TR-6] the exercise detail back link never overlaps the title, and nothing overflows, at 320 and 390 px with 200% text', async ({
    page,
  }) => {
    await seedTrainingScreens(page);
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
      for (const url of [LIBRARY, DETAIL]) {
        await page.goto(url);
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({
          timeout: 15_000,
        });
        if (url === DETAIL) {
          await expect(page.locator('main [data-ui="muscle-map"]').first()).toBeVisible({
            timeout: 15_000,
          });
        }
        // Let lazy chunks finish before the next goto: WebKit logs a cancelled module import (K36).
        await page.waitForLoadState('networkidle');
        await page.evaluate(() => {
          document.documentElement.style.fontSize = '200%';
        });
        await expect
          .poll(
            () =>
              page.evaluate(() => {
                const doc = document.documentElement;
                const header = document.querySelector('main header');
                const back = header?.querySelector('a');
                const title = header?.querySelector('h1');
                const b = back?.getBoundingClientRect();
                const t = title?.getBoundingClientRect();
                const overlap =
                  b && t
                    ? Math.max(0, Math.min(b.right, t.right) - Math.max(b.left, t.left)) *
                      Math.max(0, Math.min(b.bottom, t.bottom) - Math.max(b.top, t.top))
                    : -1;
                return {
                  page: Math.max(0, doc.scrollWidth - doc.clientWidth),
                  overlap: Math.round(overlap),
                  backTarget: b ? b.width >= 44 && b.height >= 44 : false,
                };
              }),
            { message: `${url} at ${String(width)} px, 200% text` },
          )
          .toEqual({ page: 0, overlap: 0, backTarget: true });
        await page.evaluate(() => {
          document.documentElement.style.fontSize = '';
        });
      }
    }
    await expect(page.getByRole('link', { name: 'Back to Exercises' })).toBeVisible();
  });

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`[TR-6] the exercise library and detail pass axe in ${colorScheme} at 390 and 1440 px`, async ({
      page,
      browserName,
    }) => {
      test.setTimeout(browserName === 'webkit' ? 240_000 : 120_000);
      await page.emulateMedia({ colorScheme });
      await seedTrainingScreens(page);
      for (const url of [LIBRARY, DETAIL]) {
        for (const width of [390, 1440]) {
          await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
          await page.goto(url);
          await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({
            timeout: 15_000,
          });
          await expect(page.getByTestId('exercise-glyph-badge').first()).toBeVisible({
            timeout: 15_000,
          });
          await page.waitForLoadState('networkidle');
          await test.step(`${url} at ${String(width)} px`, async () => {
            await expectNoAxeViolations(page);
          });
        }
      }
    });
  }
});
