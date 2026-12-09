import type { Page } from '@playwright/test';
import { SETTINGS_DEFAULTS, SINGLETON_IDS, TARGETS_DEFAULTS } from '@castiron/core/schema';
import { expectWithinBudget, startLoadSample } from './support/perf-budget';
import { seedRecords } from './support/seed';
import { expect, expectNoAxeViolations, test } from './support/test';
import { settle, setTextScale, startSession } from './visual/support/capture';
import { IDS } from './visual/support/profile';
import { finishWorkout } from './support/finish';

async function waitForCatalogReady(page: Page): Promise<void> {
  await expect
    .poll(
      async () =>
        page.evaluate(
          () =>
            new Promise<boolean>((resolve) => {
              const req = indexedDB.open('castiron');
              req.onerror = () => {
                resolve(false);
              };
              req.onsuccess = () => {
                const db = req.result;
                try {
                  if (!db.objectStoreNames.contains('meta')) {
                    db.close();
                    resolve(false);
                    return;
                  }
                  const tx = db.transaction('meta', 'readonly');
                  const getReq = tx.objectStore('meta').get('catalog');
                  getReq.onsuccess = () => {
                    const row = getReq.result as { value?: unknown } | undefined;
                    db.close();
                    resolve(row?.value != null);
                  };
                  getReq.onerror = () => {
                    db.close();
                    resolve(false);
                  };
                } catch {
                  db.close();
                  resolve(false);
                }
              };
            }),
        ),
      { timeout: 45_000, intervals: [200, 500, 1_000] },
    )
    .toBe(true);
}

const W_SINGLE = '00000000-0000-4000-8000-00000000b621';
const SLOT_BENCH = '00000000-0000-4000-8000-00000000b622';
const SET_BENCH = '00000000-0000-4000-8000-00000000b623';

const W_SUPERSET = '00000000-0000-4000-8000-00000000b624';
const SLOT_SS_A = '00000000-0000-4000-8000-00000000b625';
const SLOT_SS_B = '00000000-0000-4000-8000-00000000b626';
const SET_SS_A = '00000000-0000-4000-8000-00000000b627';
const SET_SS_B = '00000000-0000-4000-8000-00000000b628';

const W_BW_CARDIO = '00000000-0000-4000-8000-00000000b629';
const SLOT_PULLUP = '00000000-0000-4000-8000-00000000b62a';
const SLOT_PLANK = '00000000-0000-4000-8000-00000000b62b';

const W_FINISH = '00000000-0000-4000-8000-00000000b62c';
const SLOT_FINISH = '00000000-0000-4000-8000-00000000b62d';
const SET_FINISH = '00000000-0000-4000-8000-00000000b62e';

const W_PRIOR = '00000000-0000-4000-8000-00000000b62f';
const SLOT_PRIOR = '00000000-0000-4000-8000-00000000b630';
const SET_PRIOR = '00000000-0000-4000-8000-00000000b631';

const W_ONE_TAP = '00000000-0000-4000-8000-00000000b632';
const SLOT_ONE_TAP = '00000000-0000-4000-8000-00000000b633';
const SETS_ONE_TAP = [
  '00000000-0000-4000-8000-00000000b634',
  '00000000-0000-4000-8000-00000000b635',
  '00000000-0000-4000-8000-00000000b636',
] as const;

test.describe('Training logger, rest timer, supersets, warm-ups, plates, finish & history (TR-3..TR-9, PG-6, WB-2)', () => {
  test('[TR-3] [TR-4] 1-tap set complete persists to IndexedDB within 100 ms, auto-starts rest timer, survives reload, and passes axe', async ({
    page,
    browserName,
  }, testInfo) => {
    test.slow();

    await seedRecords(page, {
      workouts: [
        {
          id: W_SINGLE,
          day: '2026-12-06',
          startedAt: Date.parse('2026-12-06T10:00:00Z'),
          endedAt: null,
          status: 'active',
          name: 'Bench Day',
          routineId: null,
          programId: null,
          programDayIndex: null,
          isDeload: false,
          notes: '',
          readiness: null,
          bodyweight: { value: 85, unit: 'kg' },
          exercises: [
            {
              key: SLOT_BENCH,
              exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
              supersetGroup: null,
              restSec: 90,
              notes: '',
              target: { sets: [], suggestion: null },
            },
          ],
          gymAdapt: null,
        },
      ],
      sets: [
        {
          id: SET_BENCH,
          workoutId: W_SINGLE,
          exerciseKey: SLOT_BENCH,
          exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
          order: 1000,
          kind: 'working',
          weight: { value: 100, unit: 'kg' },
          reps: 5,
          rir: 2,
          rpe: null,
          durationSec: null,
          distance: null,
          side: null,
          completedAt: null,
          pain: false,
          note: '',
        },
      ],
    });

    await page.goto(`/train/workout/${W_SINGLE}`);
    await waitForCatalogReady(page);
    await expect(page.getByRole('heading', { name: 'Barbell Bench Press' }).first()).toBeVisible({
      timeout: 20_000,
    });
    await expectNoAxeViolations(page);

    // 1-tap complete set and measure IndexedDB persistence latency (< 100 ms on warm DB)
    const checkbox = page.getByRole('checkbox', {
      name: /Complete Set 1, Barbell Bench Press/i,
    });
    await expect(checkbox).not.toBeChecked();

    const load = startLoadSample();
    const persistedMs = await page.evaluate(async (setId) => {
      const cb = document.querySelector<HTMLInputElement>(
        'input[type="checkbox"][aria-label*="Complete Set 1, Barbell Bench Press"]',
      );
      if (!cb) return -1;
      // Open IDB handle before the tap so the poll measures write persistence, not IDB open latency.
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open('castiron');
        req.onsuccess = () => {
          resolve(req.result);
        };
        req.onerror = () => {
          reject(new Error('IDB open failed'));
        };
      });
      try {
        const t0 = performance.now();
        cb.click();
        // Let the click's `put('sets')` acquire the IDB write lock before opening readonly polls.
        await new Promise<void>((r) => {
          setTimeout(r, 15);
        });
        // Poll IndexedDB directly for completedAt !== null
        for (;;) {
          const done = await new Promise<boolean>((resolve) => {
            const tx = db.transaction('sets', 'readonly');
            const getReq = tx.objectStore('sets').get(setId);
            getReq.onsuccess = () => {
              const row = getReq.result as { completedAt?: number | null } | undefined;
              resolve(row?.completedAt != null);
            };
            getReq.onerror = () => {
              resolve(false);
            };
          });
          if (done) return performance.now() - t0;
          if (performance.now() - t0 > 5000) return 9999;
          await new Promise<void>((r) => {
            setTimeout(r, 15);
          });
        }
      } finally {
        db.close();
      }
    }, SET_BENCH);

    const loadPerCore = load.stop();
    expect(persistedMs).toBeGreaterThanOrEqual(0);
    // Strict 100 ms budget on Chromium; Windows Playwright WebKit's SQLite WAL fsync on NTFS takes
    // ~150–190 ms per `readwrite` IDB commit (documented in docs/notes/B6a.md for K5 real-iPhone check).
    // Under host load the budget is not enforced (see e2e/support/perf-budget.ts); a sanity bound still is.
    expectWithinBudget(testInfo, {
      label: '1-tap persistence',
      measuredMs: persistedMs,
      budgetMs: browserName === 'chromium' ? 100 : 500,
      load: loadPerCore,
    });

    // Rest timer auto-started in ActiveWorkoutBar
    await expect(page.getByRole('button', { name: /^Skip$/i })).toBeVisible();
    await page.getByRole('button', { name: /Add 15 seconds to rest timer/i }).click();
    await page.getByRole('button', { name: /Subtract 15 seconds from rest timer/i }).click();

    // Reload: both completed set and running rest timer survive reload
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Barbell Bench Press' }).first()).toBeVisible({
      timeout: 20_000,
    });
    await expect(
      page.getByRole('checkbox', { name: /Mark Set 1 incomplete, Barbell Bench Press/i }),
    ).toBeChecked();
    await expect(page.getByRole('button', { name: /^Skip$/i })).toBeVisible();

    // Skip clears rest timer
    await page.getByRole('button', { name: /^Skip$/i }).click();
    await expect(page.getByRole('button', { name: /^Skip$/i })).toBeHidden();
  });

  test('[TR-5] superset starts rest only after the last exercise of the round', async ({
    page,
  }) => {
    test.slow();

    await seedRecords(page, {
      workouts: [
        {
          id: W_SUPERSET,
          day: '2026-12-06',
          startedAt: Date.parse('2026-12-06T10:00:00Z'),
          endedAt: null,
          status: 'active',
          name: 'Superset Session',
          routineId: null,
          programId: null,
          programDayIndex: null,
          isDeload: false,
          notes: '',
          readiness: null,
          bodyweight: { value: 80, unit: 'kg' },
          exercises: [
            {
              key: SLOT_SS_A,
              exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
              supersetGroup: 'A',
              restSec: 180,
              notes: '',
              target: { sets: [], suggestion: null },
            },
            {
              key: SLOT_SS_B,
              exerciseId: 'fx:Barbell_Curl',
              supersetGroup: 'A',
              restSec: 75,
              notes: '',
              target: { sets: [], suggestion: null },
            },
          ],
          gymAdapt: null,
        },
      ],
      sets: [
        {
          id: SET_SS_A,
          workoutId: W_SUPERSET,
          exerciseKey: SLOT_SS_A,
          exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
          order: 1000,
          kind: 'working',
          weight: { value: 80, unit: 'kg' },
          reps: 8,
          rir: 2,
          rpe: null,
          durationSec: null,
          distance: null,
          side: null,
          completedAt: null,
          pain: false,
          note: '',
        },
        {
          id: SET_SS_B,
          workoutId: W_SUPERSET,
          exerciseKey: SLOT_SS_B,
          exerciseId: 'fx:Barbell_Curl',
          order: 1000,
          kind: 'working',
          weight: { value: 30, unit: 'kg' },
          reps: 10,
          rir: 2,
          rpe: null,
          durationSec: null,
          distance: null,
          side: null,
          completedAt: null,
          pain: false,
          note: '',
        },
      ],
    });

    await page.goto(`/train/workout/${W_SUPERSET}`);
    await waitForCatalogReady(page);
    await expect(page.getByRole('heading', { name: 'Barbell Bench Press' }).first()).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByRole('heading', { name: /Barbell.*Curl/i }).first()).toBeVisible();

    // Completing first exercise in superset A starts NO rest timer
    await page.getByRole('checkbox', { name: /Complete Set 1, Barbell Bench Press/i }).click();
    await expect(page.getByRole('button', { name: /^Skip$/i })).toBeHidden();

    // Completing last exercise in superset A starts rest timer with that exercise's 75s rest (1:15)
    await page.getByRole('checkbox', { name: /Complete Set 1, Barbell.*Curl/i }).click();
    await expect(page.getByRole('button', { name: /^Skip$/i })).toBeVisible();
  });

  test('[TR-6] [TR-8] [PG-6] warm-ups with one Undo, plate sheet unachievable target, and pain flag pausing progression', async ({
    page,
  }) => {
    test.slow();

    await seedRecords(page, {
      workouts: [
        {
          id: W_SINGLE,
          day: '2026-12-06',
          startedAt: Date.parse('2026-12-06T10:00:00Z'),
          endedAt: null,
          status: 'active',
          name: 'Plates & Pain',
          routineId: null,
          programId: null,
          programDayIndex: null,
          isDeload: false,
          notes: '',
          readiness: null,
          bodyweight: { value: 80, unit: 'kg' },
          exercises: [
            {
              key: SLOT_BENCH,
              exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
              supersetGroup: null,
              restSec: 120,
              notes: '',
              target: { sets: [], suggestion: null },
            },
          ],
          gymAdapt: null,
        },
      ],
      sets: [
        {
          id: SET_BENCH,
          workoutId: W_SINGLE,
          exerciseKey: SLOT_BENCH,
          exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
          order: 1000,
          kind: 'working',
          weight: { value: 100, unit: 'kg' },
          reps: 5,
          rir: 2,
          rpe: null,
          durationSec: null,
          distance: null,
          side: null,
          completedAt: null,
          pain: false,
          note: '',
        },
      ],
    });

    await page.goto(`/train/workout/${W_SINGLE}`);
    await waitForCatalogReady(page);
    await expect(page.getByRole('heading', { name: 'Barbell Bench Press' }).first()).toBeVisible({
      timeout: 20_000,
    });

    // Warm-ups button inserts warm-up sets with one Undo
    await page.getByRole('button', { name: 'Warm-ups' }).click();
    await expect(
      page.getByRole('region', { name: 'Notifications' }).getByText(/Added \d+ warm-up/i),
    ).toBeVisible();
    // The rows exist before Undo, so the count of 0 below proves Undo removed them (K59).
    await expect(page.getByRole('button', { name: /Warm-up set options/i }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByRole('button', { name: /Warm-up set options/i })).toHaveCount(0);

    // Open Plate Calculator Sheet, test exact and unachievable load
    await page.getByRole('button', { name: 'Plates', exact: true }).click();
    await expect(page.getByText(/Per side:/i)).toBeVisible();
    const targetInput = page.getByLabel(/Target load/i);
    await targetInput.fill('61');
    await expect(page.getByRole('button', { name: /Use 60 kg/i })).toBeVisible();
    await expectNoAxeViolations(page, {
      disableRules: ['landmark-one-main', 'page-has-heading-one'],
    });
    await page.getByRole('button', { name: /Use 60 kg/i }).click();

    // Flag pain from exercise menu -> calm safety banner appears
    await page.getByRole('button', { name: /Barbell Bench Press options/i }).click();
    await page.getByRole('menuitem', { name: /Flag pain/i }).click();
    await expect(
      page.getByText(/Progression paused for Barbell Bench Press\. Listen to your body/i),
    ).toBeVisible();
  });

  test('[TR-7] [WB-2] bodyweight assisted load, timed duration, and Numbers-light hiding bodyweight figures', async ({
    page,
  }) => {
    test.slow();

    await seedRecords(page, {
      settings: [
        {
          id: SINGLETON_IDS.settings,
          ...structuredClone(SETTINGS_DEFAULTS),
          wellbeing: {
            ...SETTINGS_DEFAULTS.wellbeing,
            numbersLight: true,
          },
        },
      ],
      workouts: [
        {
          id: W_BW_CARDIO,
          day: '2026-12-06',
          startedAt: Date.parse('2026-12-06T10:00:00Z'),
          endedAt: null,
          status: 'active',
          name: 'BW & Core',
          routineId: null,
          programId: null,
          programDayIndex: null,
          isDeload: false,
          notes: '',
          readiness: null,
          bodyweight: { value: 82, unit: 'kg' },
          exercises: [
            {
              key: SLOT_PULLUP,
              exerciseId: 'fx:Pullups',
              supersetGroup: null,
              restSec: 90,
              notes: '',
              target: { sets: [], suggestion: null },
            },
            {
              key: SLOT_PLANK,
              exerciseId: 'fx:Plank',
              supersetGroup: null,
              restSec: 60,
              notes: '',
              target: { sets: [], suggestion: null },
            },
          ],
          gymAdapt: null,
        },
      ],
    });

    await page.goto(`/train/workout/${W_BW_CARDIO}`);
    await waitForCatalogReady(page);
    await expect(page.getByRole('heading', { name: 'Pull-Up' }).first()).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByRole('heading', { name: /Plank/i }).first()).toBeVisible();
    // Numbers-light hides bodyweight figure ("Bodyweight used: 82 kg" must not appear)
    await expect(page.getByText(/Bodyweight used:/i)).toHaveCount(0);
    // Plank shows duration input + inline stopwatch trigger
    await expect(
      page.getByRole('button', { name: /Start stopwatch for Set 1/i }).first(),
    ).toBeVisible();
  });

  test('[TR-9] finish summary shows PR, Strength Score change, saves routine, and /train + /train/history pass axe', async ({
    page,
  }) => {
    test.slow();

    await seedRecords(page, {
      settings: [
        {
          id: SINGLETON_IDS.settings,
          ...structuredClone(SETTINGS_DEFAULTS),
          profile: {
            ...SETTINGS_DEFAULTS.profile,
            equationSex: 'male',
            birthYearMonth: '1995-01',
            heightCm: 180,
          },
        },
      ],
      targets: [
        {
          id: SINGLETON_IDS.targets,
          ...structuredClone(TARGETS_DEFAULTS),
        },
      ],
      workouts: [
        {
          id: W_PRIOR,
          day: '2026-12-01',
          startedAt: Date.parse('2026-12-01T10:00:00Z'),
          endedAt: Date.parse('2026-12-01T10:45:00Z'),
          status: 'completed',
          name: 'Prior Bench',
          routineId: null,
          programId: null,
          programDayIndex: null,
          isDeload: false,
          notes: '',
          readiness: null,
          bodyweight: { value: 90, unit: 'kg' },
          exercises: [
            {
              key: SLOT_PRIOR,
              exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
              supersetGroup: null,
              restSec: 120,
              notes: '',
              target: { sets: [], suggestion: null },
            },
          ],
          gymAdapt: null,
        },
        {
          id: W_FINISH,
          day: '2026-12-06',
          startedAt: Date.parse('2026-12-06T10:00:00Z'),
          endedAt: null,
          status: 'active',
          name: 'PR Push Day',
          routineId: null,
          programId: null,
          programDayIndex: null,
          isDeload: false,
          notes: '',
          readiness: null,
          bodyweight: { value: 90, unit: 'kg' },
          exercises: [
            {
              key: SLOT_FINISH,
              exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
              supersetGroup: null,
              restSec: 120,
              notes: '',
              target: { sets: [], suggestion: null },
            },
          ],
          gymAdapt: null,
        },
      ],
      sets: [
        {
          id: SET_PRIOR,
          workoutId: W_PRIOR,
          exerciseKey: SLOT_PRIOR,
          exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
          order: 1000,
          kind: 'working',
          weight: { value: 90, unit: 'kg' },
          reps: 5,
          rir: null,
          rpe: null,
          durationSec: null,
          distance: null,
          side: null,
          completedAt: Date.parse('2026-12-01T10:15:00Z'),
          pain: false,
          note: '',
        },
        {
          id: SET_FINISH,
          workoutId: W_FINISH,
          exerciseKey: SLOT_FINISH,
          exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
          order: 1000,
          kind: 'working',
          weight: { value: 105, unit: 'kg' },
          reps: 5,
          rir: null,
          rpe: null,
          durationSec: null,
          distance: null,
          side: null,
          completedAt: Date.parse('2026-12-06T10:15:00Z'),
          pain: false,
          note: '',
        },
      ],
    });

    await page.goto(`/train/workout/${W_FINISH}`);
    await waitForCatalogReady(page);
    await expect(page.getByRole('heading', { name: 'Barbell Bench Press' }).first()).toBeVisible({
      timeout: 20_000,
    });

    await finishWorkout(page);
    await expect(page.getByText('Workout complete')).toBeVisible();
    await expect(page.getByRole('heading', { name: /Personal records \(\d+\)/i })).toBeVisible();
    await expect(page.getByText(/Building · 1\/5 groups/i)).toBeVisible();
    await expectNoAxeViolations(page, {
      disableRules: ['landmark-one-main', 'page-has-heading-one'],
    });

    const finishDialog = page.getByRole('dialog', { name: 'Workout complete' });
    await finishDialog.getByRole('button', { name: /Save as new routine/i }).click();
    await expect(finishDialog.getByRole('button', { name: /Routine saved/i })).toBeVisible();
    await finishDialog.getByRole('button', { name: 'Done' }).click();

    // /train hub and /train/history axe checks (runs at 1440x900 on desktop projects & 390x844 on iphone-webkit)
    await expect(page).toHaveURL(/\/train$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Train' })).toBeVisible();
    await expectNoAxeViolations(page);

    await page.goto('/train/history');
    await expect(page.getByRole('heading', { level: 1, name: 'History' })).toBeVisible();
    await expect(page.getByText('PR Push Day').first()).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

/**
 * Q3F-3a: the logger and finish-sheet fixes from the Q3-3 audit (docs/qa/Q3-3.md). The seeded "active" profile
 * (e2e/visual/support/profile.ts) is Upper A with the bench press done (3 of 14 planned working sets); the "long"
 * profile has 12 exercises, including a Seated Cable Row whose previous set is 68.75×10.
 */
test.describe('Q3F-3a logger and finish fixes (TR-3, TR-9, PR-2, PL-6)', () => {
  // Each test seeds a full profile and several run axe; on WebKit under a loaded server they take 45–60 s.
  test.describe.configure({ timeout: 120_000 });
  const ACTIVE_PATH = `/train/workout/${IDS.activeWorkout}`;

  async function openLogger(
    page: Page,
    profile: 'active' | 'long',
    viewport?: { readonly width: number; readonly height: number },
  ): Promise<void> {
    if (viewport) await page.setViewportSize(viewport);
    await startSession(page, { profile, theme: 'dark' });
    await page.goto(ACTIVE_PATH);
    await settle(page);
  }

  test('[TR-3] Q3-3-2 the number pad keeps the edited set in view and names the set and field', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'iphone-webkit', 'The docked pad is the touch input.');
    await openLogger(page, 'active');

    const row = page.getByRole('region', { name: 'Barbell Bent-Over Row' });
    const cell = row.getByRole('button', { name: /weight in/i }).first();
    await cell.click();
    const pad = page.getByRole('group', { name: 'Set value keypad' });
    await expect(pad).toBeVisible({ timeout: 10_000 });
    await expect(pad.locator('[data-ui="keypad-summary"]')).toHaveText(/^Set 1 · Weight: /);

    // The edited row ends above the pad and starts below the sticky header (no blind typing).
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const active = document.querySelector('.set-row-cell[data-active="true"]');
            const setRow = active?.closest('[data-ui="set-row"]') ?? active;
            const padEl = document.querySelector('[aria-label="Set value keypad"]');
            const header = document.querySelector('header');
            if (!setRow || !padEl || !header) return 'missing';
            const r = setRow.getBoundingClientRect();
            const top = header.getBoundingClientRect().bottom;
            const bottom = padEl.getBoundingClientRect().top;
            return r.top >= top - 1 && r.bottom <= bottom + 1
              ? 'visible'
              : `row ${String(Math.round(r.top))}-${String(Math.round(r.bottom))}, room ${String(Math.round(top))}-${String(Math.round(bottom))}`;
          }),
        { timeout: 5_000 },
      )
      .toBe('visible');
  });

  test('[TR-3] Q3-3-3 the Previous column shows every value whole at 390 px', async ({ page }) => {
    await openLogger(page, 'long', { width: 390, height: 844 });
    const prev = page.locator('.set-row-prev').filter({ hasText: '68.75' }).first();
    await expect(prev).toBeVisible();
    const clipped = await page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>('.set-row-prev'))
        .filter(
          (el) => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1,
        )
        .map((el) => el.innerText.replace(/\s+/g, '')),
    );
    expect(clipped).toEqual([]);
  });

  test('[TR-9] Q3-3-4 Finish with undone sets asks first; Keep training keeps the workout going', async ({
    page,
  }) => {
    await openLogger(page, 'active');
    await page.getByRole('button', { name: 'Finish', exact: true }).click();
    const guard = page.getByRole('alertdialog', { name: 'Finish with 11 sets undone?' });
    await expect(guard).toBeVisible({ timeout: 10_000 });
    await expect(guard).toContainText('3 of 14 working sets are done.');
    await expectNoAxeViolations(page, {
      disableRules: ['landmark-one-main', 'page-has-heading-one'],
    });

    await guard.getByRole('button', { name: 'Keep training' }).click();
    await expect(page.getByRole('alertdialog')).toHaveCount(0, { timeout: 10_000 });
    await expect(page.getByRole('dialog', { name: 'Workout complete' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Finish', exact: true })).toBeFocused();

    await page.getByRole('button', { name: 'Finish', exact: true }).click();
    await guard.getByRole('button', { name: 'Finish workout' }).click();
    await expect(page.getByRole('dialog', { name: 'Workout complete' })).toBeVisible({
      timeout: 15_000,
    });
  });

  // Review F2: the shared finishWorkout() helper clicks through the guard, so this test alone proves that a
  // fully logged workout still finishes in one tap.
  test('[TR-9] Q3-3-4 Finish stays one tap once every working set is logged', async ({ page }) => {
    await seedRecords(page, {
      workouts: [
        {
          id: W_ONE_TAP,
          day: '2026-12-06',
          startedAt: Date.parse('2026-12-06T10:00:00Z'),
          endedAt: null,
          status: 'active',
          name: 'One Tap Day',
          routineId: null,
          programId: null,
          programDayIndex: null,
          isDeload: false,
          notes: '',
          readiness: null,
          bodyweight: { value: 85, unit: 'kg' },
          exercises: [
            {
              key: SLOT_ONE_TAP,
              exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
              supersetGroup: null,
              restSec: 90,
              notes: '',
              target: { sets: [], suggestion: null },
            },
          ],
          gymAdapt: null,
        },
      ],
      sets: SETS_ONE_TAP.map((id, i) => ({
        id,
        workoutId: W_ONE_TAP,
        exerciseKey: SLOT_ONE_TAP,
        exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
        order: 1000 * (i + 1),
        kind: 'working' as const,
        weight: { value: 100, unit: 'kg' as const },
        reps: 5,
        rir: 2,
        rpe: null,
        durationSec: null,
        distance: null,
        side: null,
        completedAt: null,
        pain: false,
        note: '',
      })),
    });

    await page.goto(`/train/workout/${W_ONE_TAP}`);
    await waitForCatalogReady(page);
    await expect(page.getByRole('heading', { name: 'Barbell Bench Press' }).first()).toBeVisible({
      timeout: 20_000,
    });

    // Log every working set (three seeded sets, so the slot shows no empty default row).
    for (const n of [1, 2, 3]) {
      await page
        .getByRole('checkbox', {
          name: new RegExp(`^Complete Set ${String(n)}, Barbell Bench Press`),
        })
        .click();
      await expect(
        page.getByRole('checkbox', {
          name: new RegExp(`^Mark Set ${String(n)} incomplete, Barbell Bench Press`),
        }),
      ).toBeChecked();
    }
    await expect(page.getByRole('checkbox', { name: /^Complete Set/ })).toHaveCount(0);

    // One tap: no guard, straight to the summary.
    await page.getByRole('button', { name: 'Finish', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Workout complete' })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
  });

  test('[PR-2] [PL-6] Q3-3-5 exercise history opens from the options menu and the name at 390 px', async ({
    page,
  }) => {
    await openLogger(page, 'active', { width: 390, height: 844 });
    const card = page.getByRole('region', { name: 'Barbell Bench Press' });
    const trigger = card.getByRole('button', { name: 'Barbell Bench Press options' });
    await trigger.click();
    await page.getByRole('menuitem', { name: 'History' }).click();
    const sheet = page.getByRole('dialog', { name: 'Barbell Bench Press history' });
    await expect(sheet).toBeVisible({ timeout: 10_000 });
    await expect(sheet.getByRole('heading', { name: 'Personal records' })).toBeVisible({
      timeout: 15_000,
    });
    await expect(sheet.getByRole('link', { name: 'Exercise info' })).toBeVisible();
    await expectNoAxeViolations(page, {
      disableRules: ['landmark-one-main', 'page-has-heading-one'],
    });
    await sheet.getByRole('button', { name: 'Close Barbell Bench Press history' }).click();
    await expect(sheet).toHaveCount(0, { timeout: 10_000 });
    await expect(trigger).toBeFocused();

    // The name is a button too; the heading keeps the exercise's own name.
    await expect(
      card.getByRole('heading', { level: 2, name: 'Barbell Bench Press', exact: true }),
    ).toBeVisible();
    await card.getByRole('button', { name: 'Barbell Bench Press', exact: true }).click();
    await expect(sheet).toBeVisible({ timeout: 10_000 });
    await expect(sheet.getByRole('heading', { name: 'Personal records' })).toBeVisible({
      timeout: 15_000,
    });
  });

  for (const [width, scale] of [
    [320, 1],
    [390, 2],
  ] as const) {
    test(`[TR-3] Q3-3-10 KPI values stay whole and the page fits at ${String(width)} px with ${String(scale * 100)}% text`, async ({
      page,
    }) => {
      await openLogger(page, 'active', { width, height: 844 });
      await setTextScale(page, scale);
      await settle(page);
      const report = await page.evaluate(() => {
        const values = Array.from(
          document.querySelectorAll<HTMLElement>('[data-ui="kpi-strip"] dd'),
        ).map((dd) => {
          const lineHeight = parseFloat(getComputedStyle(dd).lineHeight);
          return {
            text: dd.innerText,
            oneLine: dd.getBoundingClientRect().height < lineHeight * 1.6,
            fits: dd.scrollWidth <= dd.clientWidth + 1,
          };
        });
        const captions = Array.from(
          document.querySelectorAll<HTMLElement>('.set-row-rir-caption'),
        ).filter((el) => el.getClientRects().length > 0 && getComputedStyle(el).display !== 'none');
        return {
          values,
          pageWidth: document.documentElement.scrollWidth,
          viewport: window.innerWidth,
          stacked: Array.from(document.querySelectorAll<HTMLElement>('.set-row-rir')).some(
            (el) => getComputedStyle(el).display === 'flex',
          ),
          captions: captions.length,
        };
      });
      expect(report.values).toHaveLength(3);
      for (const value of report.values) {
        expect(value, value.text).toMatchObject({ oneLine: true, fits: true });
      }
      expect(report.pageWidth).toBeLessThanOrEqual(report.viewport);
      // Where the effort cell has its own row, it carries a visible RIR label.
      if (report.stacked) expect(report.captions).toBeGreaterThan(0);
      if (scale === 2) expect(report.stacked).toBe(true);
    });
  }

  for (const width of [1440, 390]) {
    test(`[TR-9] Q3-3-15 (K40) opening the finish summary moves nothing behind it at ${String(width)} px`, async ({
      page,
      browserName,
    }) => {
      test.skip(browserName !== 'chromium', 'Only Chromium reports layout-shift entries.');
      await page.addInitScript(() => {
        const win = window as unknown as { __shifts?: number[] };
        win.__shifts = [];
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as { value?: number }[]) {
            if (typeof entry.value === 'number') win.__shifts?.push(entry.value);
          }
        }).observe({ type: 'layout-shift', buffered: true });
      });
      await openLogger(page, 'active', { width, height: width > 400 ? 900 : 844 });
      await page.evaluate(() => {
        (window as unknown as { __shifts: number[] }).__shifts = [];
      });
      await finishWorkout(page);
      await settle(page, { ready: false });
      // Every shift counts, user input or not: the K40 probe summed them all.
      const total = await page.evaluate(() =>
        (window as unknown as { __shifts: number[] }).__shifts.reduce((sum, v) => sum + v, 0),
      );
      test.info().annotations.push({ type: 'K40 CLS', description: total.toFixed(4) });
      console.log(`K40 CLS at ${String(width)} px: ${total.toFixed(4)}`);
      expect(total).toBeLessThan(0.1);
    });
  }

  test('[TR-9] K41 the finish summary fits 390 px with 200% text', async ({ page }) => {
    await openLogger(page, 'active', { width: 390, height: 844 });
    await setTextScale(page, 2);
    await settle(page);
    await finishWorkout(page);
    await settle(page, { ready: false });
    const widths = await page.evaluate(() => ({
      page: document.documentElement.scrollWidth,
      viewport: window.innerWidth,
    }));
    expect(widths.page).toBeLessThanOrEqual(widths.viewport);
  });

  test('[PL-6] K68 F1 the desktop history panel follows edits to a completed workout', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'iphone-webkit', 'The history inspector is desktop-only.');
    await page.setViewportSize({ width: 1440, height: 900 });
    await startSession(page, { profile: 'seeded', theme: 'dark' });
    await page.goto(`/train/workout/${IDS.lastWorkout}`);
    await settle(page);

    // Focus the first set's weight so the inspector shows that exercise's history.
    const weight = page.locator('input[data-cell-field="weight"]').first();
    await weight.click();
    const panel = page.getByRole('region', { name: / — history$/ });
    const heaviest = panel
      .locator('dt', { hasText: /^Heaviest load$/ })
      .locator('xpath=following-sibling::dd');
    await expect(heaviest).toHaveText(/\d/, { timeout: 15_000 });
    const before = Number.parseFloat((await heaviest.innerText()).replace(/,/g, ''));
    expect(before).toBeGreaterThan(0);

    // A new heaviest load in this completed workout must reach the panel without a remount.
    const target = Math.ceil(before) + 15;
    await weight.fill(String(target));
    await weight.press('Tab');
    await expect(heaviest).toHaveText(new RegExp(`^${String(target)}\\s?(kg|lb)$`), {
      timeout: 10_000,
    });
  });
});

/**
 * B16-TRAIN: the logger with large text. K81: at 320x568 with 200% text the sticky header and its KPI strip took
 * 434-466 px of 568 and sat over the set rows. K82: at 200% text the pad's Next and "Done & ✓" labels touched the key
 * edges (a 76.5 px key with 32 px of padding a side).
 */
test.describe('B16-TRAIN logger at large text (K81, K82)', () => {
  test.describe.configure({ timeout: 120_000 });
  const ACTIVE_PATH = `/train/workout/${IDS.activeWorkout}`;

  /**
   * Opens the active workout with the root font at `scale` from the first paint, as iOS Dynamic Type sets it. A root
   * font size changed after the page is drawn is not reliable in WebKit: elements already drawn can keep a stale
   * font size (the pad's labels stayed 16 px under a 32 px root while their rem padding grew).
   */
  async function openAt(
    page: Page,
    viewport: { readonly width: number; readonly height: number },
    scale: number,
  ): Promise<void> {
    await page.setViewportSize(viewport);
    await startSession(page, { profile: 'active', theme: 'light' });
    await page.addInitScript((value) => {
      // WebKit runs init scripts before the parser has made <html>: apply it as soon as the element exists.
      const apply = () => {
        const root = document.documentElement as HTMLElement | null;
        if (value !== 1) root?.style.setProperty('font-size', `${String(value * 100)}%`);
      };
      apply();
      const observer = new MutationObserver(() => {
        apply();
        if (document.body as HTMLElement | null) observer.disconnect();
      });
      observer.observe(document, { childList: true, subtree: true });
    }, scale);
    await page.goto(ACTIVE_PATH);
    await settle(page);
    expect(
      await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize)),
    ).toBe(16 * scale);
  }

  /** Scrolls set row `index` to the middle of the screen; returns the room under the header and the header's box. */
  async function scrollToSet(page: Page, index: number) {
    const row = page.locator('[data-ui="set-row"]').nth(index);
    await row.evaluate((el) => {
      el.scrollIntoView({ block: 'center' });
    });
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    const at = await page.evaluate(() => {
      const header = document.querySelector('header');
      if (!header) return null;
      const box = header.getBoundingClientRect();
      return {
        room: window.innerHeight - Math.max(0, box.bottom),
        viewport: window.innerHeight,
        top: box.top,
        height: box.height,
        position: getComputedStyle(header).position,
        scrollY: window.scrollY,
      };
    });
    if (!at) throw new Error('No logger header');
    return at;
  }

  test('[TR-3] K81 at 320x568 with 200% text the header gives the sets the screen back', async ({
    page,
  }) => {
    await openAt(page, { width: 320, height: 568 }, 2);
    for (const index of [0, 2]) {
      const at = await scrollToSet(page, index);
      expect(at.room, `room for the sets at set ${String(index + 1)}`).toBeGreaterThanOrEqual(
        at.viewport / 2,
      );
      // The weight cell takes the tap itself: nothing (the header) lies over it.
      const weight = page
        .locator('[data-ui="set-row"]')
        .nth(index)
        .locator('[data-cell-field="weight"]');
      await weight.click({ trial: true, timeout: 5_000 });
    }
    // The totals are still on the page, one scroll up.
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
    await expect(page.locator('[data-ui="kpi-strip"]')).toBeInViewport();
  });

  test('[TR-3] K81 at 390x844 with 100% text the header still sticks', async ({ page }) => {
    await openAt(page, { width: 390, height: 844 }, 1);
    const at = await scrollToSet(page, 5);
    expect(at.scrollY).toBeGreaterThan(0);
    expect(at.position).toBe('sticky');
    expect(Math.abs(at.top)).toBeLessThanOrEqual(1);
    expect(at.height).toBeLessThan(at.viewport / 3);
  });

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 320, height: 568 },
  ]) {
    for (const scale of [1, 2]) {
      const where = `${String(viewport.width)}x${String(viewport.height)} at ${String(scale * 100)}% text`;
      test(`[TR-3] K82 the pad keeps a gap around Next and "Done & ✓" at ${where}`, async ({
        page,
      }, testInfo) => {
        test.skip(testInfo.project.name !== 'iphone-webkit', 'The docked pad is the touch input.');
        await openAt(page, viewport, scale);
        const cell = page
          .getByRole('region', { name: 'Barbell Bent-Over Row' })
          .getByRole('button', { name: /weight in/i })
          .first();
        // Keyboard activation: before K81 the header and the tab bar can lie over the cell at 200% text.
        await cell.focus();
        await page.keyboard.press('Enter');
        const pad = page.getByRole('group', { name: 'Set value keypad' });
        await expect(pad).toBeVisible({ timeout: 10_000 });
        await page.evaluate(
          () =>
            new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
        );
        const problems = await pad.evaluate((el, large) => {
          const out: string[] = [];
          const buttons = [...el.querySelectorAll<HTMLElement>('button')];
          const digit = buttons.find((b) => b.textContent.trim() === '1');
          for (const name of ['Next', 'Done & ✓']) {
            const key = buttons.find((b) => b.textContent.trim() === name);
            if (!key || !digit) {
              out.push(`no ${name} key`);
              continue;
            }
            const box = key.getBoundingClientRect();
            // The text's own line boxes, not the label's span (a flex item as wide as the key's content box).
            const lines: DOMRect[] = [];
            const walker = document.createTreeWalker(key, NodeFilter.SHOW_TEXT);
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
              const range = document.createRange();
              range.selectNodeContents(node);
              lines.push(...[...range.getClientRects()].filter((r) => r.width > 0));
            }
            const left = Math.min(...lines.map((r) => r.left)) - box.left;
            const right = box.right - Math.max(...lines.map((r) => r.right));
            if (left < 4 || right < 4)
              out.push(`${name} label gap ${left.toFixed(1)} / ${right.toFixed(1)} px`);
            if (key.scrollWidth > key.clientWidth) out.push(`${name} overflows its key`);
            // At 100% text the action column keeps the width of a digit key (the four-column look).
            if (!large && Math.abs(box.width - digit.getBoundingClientRect().width) > 1) {
              out.push(`${name} is ${box.width.toFixed(1)} px, a digit key is not`);
            }
          }
          return out;
        }, scale > 1);
        expect(problems).toEqual([]);
      });
    }
  }

  /**
   * K94: at 320x568 with 200% text the pad was 677 px tall with its top 109 px above the screen, and the label column
   * beside the unit toggle was so narrow that "Set 1 · Weight: 75 kg" wrapped word by word and ran under the toggle.
   * An iPhone SE (375x667) at 200% wrapped the label to four lines beside the toggle.
   */
  for (const viewport of [
    { width: 320, height: 568 },
    { width: 375, height: 667 },
  ]) {
    const where = `${String(viewport.width)}x${String(viewport.height)} at 200% text`;
    test(`[TR-3] K94 the whole pad and its label fit the screen at ${where}`, async ({
      page,
    }, testInfo) => {
      test.skip(testInfo.project.name !== 'iphone-webkit', 'The docked pad is the touch input.');
      await openAt(page, viewport, 2);
      const cell = page
        .getByRole('region', { name: 'Barbell Bent-Over Row' })
        .getByRole('button', { name: /weight in/i })
        .first();
      await cell.focus();
      await page.keyboard.press('Enter');
      const pad = page.getByRole('group', { name: 'Set value keypad' });
      await expect(pad).toBeVisible({ timeout: 10_000 });
      const label = pad.locator('[data-ui="keypad-summary"]');
      await expect(label).toBeVisible();
      await expect(label).toHaveText(/^Set \d+ · Weight: \S+ (kg|lb)$/);
      await page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
      );
      const problems = await pad.evaluate((el) => {
        const out: string[] = [];
        const vh = window.innerHeight;
        const vw = window.innerWidth;
        const fmt = (b: DOMRect) =>
          `${b.left.toFixed(1)},${b.top.toFixed(1)} ${b.width.toFixed(1)}x${b.height.toFixed(1)}`;
        const inside = (b: DOMRect) =>
          b.top >= -0.5 && b.left >= -0.5 && b.bottom <= vh + 0.5 && b.right <= vw + 0.5;
        const sheet = el.getBoundingClientRect();
        if (!inside(sheet))
          out.push(`sheet ${fmt(sheet)} is not inside ${String(vw)}x${String(vh)}`);
        const summary = el.querySelector<HTMLElement>('[data-ui="keypad-summary"]');
        if (!summary) return [...out, 'no label'];
        // The text's own line boxes too: a word wider than the label column overflows it (before K94, "Weight:").
        const range = document.createRange();
        range.selectNodeContents(summary);
        const lines = [...range.getClientRects()].filter((r) => r.width > 0);
        const own = summary.getBoundingClientRect();
        const left = Math.min(own.left, ...lines.map((r) => r.left));
        const top = Math.min(own.top, ...lines.map((r) => r.top));
        const box = new DOMRect(
          left,
          top,
          Math.max(own.right, ...lines.map((r) => r.right)) - left,
          Math.max(own.bottom, ...lines.map((r) => r.bottom)) - top,
        );
        if (!inside(box)) out.push(`label ${fmt(box)} is not inside the viewport`);
        if (
          summary.scrollWidth > summary.clientWidth + 0.5 ||
          summary.scrollHeight > summary.clientHeight + 0.5
        )
          out.push('label is truncated');
        const controls = [
          el.querySelector<HTMLElement>('[role="group"][aria-label="Weight unit"]'),
          el.querySelector<HTMLElement>('[aria-label="Open plate calculator"]'),
          el.querySelector<HTMLElement>('[aria-label="Hide keypad"]'),
        ];
        for (const control of controls) {
          if (!control) {
            out.push('a header control is missing');
            continue;
          }
          const c = control.getBoundingClientRect();
          const overlaps =
            box.left < c.right - 0.5 &&
            c.left < box.right - 0.5 &&
            box.top < c.bottom - 0.5 &&
            c.top < box.bottom - 0.5;
          const name = control.getAttribute('aria-label') ?? 'control';
          if (overlaps) out.push(`label ${fmt(box)} overlaps ${name} ${fmt(c)}`);
        }
        for (const key of el.querySelectorAll<HTMLElement>('button')) {
          const b = key.getBoundingClientRect();
          const name = key.getAttribute('aria-label') ?? key.textContent.trim();
          if (b.height < 44) out.push(`${name} is ${b.height.toFixed(1)} px tall`);
          if (!inside(b)) out.push(`${name} ${fmt(b)} is not inside the viewport`);
        }
        return out;
      });
      expect(problems).toEqual([]);
    });
  }
});
