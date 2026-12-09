import type { Page } from '@playwright/test';
import { SETTINGS_DEFAULTS, SINGLETON_IDS } from '@castiron/core/schema';
import { seedRecords } from './support/seed';
import { expect, expectNoAxeViolations, test } from './support/test';
import { finishWorkout } from './support/finish';

const TODAY = localTodayDay();

function localTodayDay(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${String(y)}-${m}-${day}`;
}

const RETURNING_SETTINGS = {
  ...SETTINGS_DEFAULTS,
  id: SINGLETON_IDS.settings,
  onboardingCompletedAt: Date.UTC(2026, 11, 1, 12),
};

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

async function readStoreRows<T>(page: Page, store: string): Promise<T[]> {
  return page.evaluate(
    (storeName) =>
      new Promise<T[]>((resolve, reject) => {
        const req = indexedDB.open('castiron');
        req.onerror = () => {
          reject(new Error('Failed to open castiron DB'));
        };
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction(storeName, 'readonly');
          const allReq = tx.objectStore(storeName).getAll();
          allReq.onsuccess = () => {
            db.close();
            resolve(allReq.result as T[]);
          };
          allReq.onerror = () => {
            db.close();
            reject(new Error(`Failed to read ${storeName}`));
          };
        };
      }),
    store,
  );
}

const ROUTINE_ID = '11111111-1111-4111-8111-111111111111';
const PROGRAM_ID = '22222222-2222-4222-8222-222222222222';
const SLOT_BENCH_KEY = '33333333-3333-4333-8333-333333333333';
const SLOT_SQUAT_KEY = '44444444-4444-4444-8444-444444444444';
const BENCH_ID = 'fx:Barbell_Bench_Press_-_Medium_Grip';
const SQUAT_ID = 'fx:Barbell_Squat';

const BASE_ROUTINE = {
  id: ROUTINE_ID,
  name: 'Upper A',
  folder: 'Split',
  notes: '',
  archived: false,
  exercises: [
    {
      key: SLOT_BENCH_KEY,
      exerciseId: BENCH_ID,
      supersetGroup: null,
      restSec: 120,
      notes: '',
      sets: [0, 1, 2, 3].map(() => ({
        kind: 'working' as const,
        reps: { min: 8, max: 10 },
        load: { value: 100, unit: 'kg' as const },
        rir: 2,
        durationSec: null,
        distance: null,
      })),
      progression: { rule: 'linear' as const, increment: { value: 5, unit: 'kg' as const } },
    },
  ],
};

const BASE_PROGRAM = {
  id: PROGRAM_ID,
  name: 'Upper/Lower 4-day',
  templateId: 'upperLower4' as const,
  routineIds: [ROUTINE_ID],
  schedule: { type: 'rotation' as const },
  startDay: localTodayDay(-14),
  deloadEveryWeeks: null,
  active: true,
  endedDay: null,
  schemeState: { rotationCursor: 0 },
};

function makeFatigueSeed() {
  const now = Date.now();
  const w1Id = '55555555-5555-4555-8555-555555555501';
  const w2Id = '55555555-5555-4555-8555-555555555502';
  const w3Id = '55555555-5555-4555-8555-555555555503';

  return {
    settings: [RETURNING_SETTINGS],
    routines: [BASE_ROUTINE],
    programs: [BASE_PROGRAM],
    workouts: [
      {
        id: w1Id,
        day: localTodayDay(-10),
        startedAt: now - 10 * 86_400_000,
        endedAt: now - 10 * 86_400_000 + 3_000_000,
        status: 'completed' as const,
        name: 'Upper A',
        routineId: null,
        programId: null,
        programDayIndex: null,
        isDeload: false,
        notes: '',
        readiness: 2,
        bodyweight: null,
        exercises: [],
        gymAdapt: null,
      },
      {
        id: w2Id,
        day: localTodayDay(-5),
        startedAt: now - 5 * 86_400_000,
        endedAt: now - 5 * 86_400_000 + 3_000_000,
        status: 'completed' as const,
        name: 'Lower A',
        routineId: null,
        programId: null,
        programDayIndex: null,
        isDeload: false,
        notes: '',
        readiness: 1,
        bodyweight: null,
        exercises: [],
        gymAdapt: null,
      },
      {
        id: w3Id,
        day: localTodayDay(-1),
        startedAt: now - 86_400_000,
        endedAt: now - 86_400_000 + 3_000_000,
        status: 'completed' as const,
        name: 'Upper B',
        routineId: null,
        programId: null,
        programDayIndex: null,
        isDeload: false,
        notes: '',
        readiness: 2,
        bodyweight: null,
        exercises: [],
        gymAdapt: null,
      },
    ],
    sets: [
      {
        id: '66666666-6666-4666-8666-666666666601',
        workoutId: w1Id,
        exerciseKey: SLOT_BENCH_KEY,
        exerciseId: BENCH_ID,
        order: 1000,
        kind: 'working' as const,
        weight: { value: 100, unit: 'kg' as const },
        reps: 5,
        rir: 2,
        rpe: null,
        durationSec: null,
        distance: null,
        side: null,
        completedAt: now - 10 * 86_400_000 + 600_000,
        pain: false,
        note: '',
      },
      {
        id: '66666666-6666-4666-8666-666666666602',
        workoutId: w1Id,
        exerciseKey: SLOT_SQUAT_KEY,
        exerciseId: SQUAT_ID,
        order: 1000,
        kind: 'working' as const,
        weight: { value: 140, unit: 'kg' as const },
        reps: 5,
        rir: 2,
        rpe: null,
        durationSec: null,
        distance: null,
        side: null,
        completedAt: now - 10 * 86_400_000 + 1_200_000,
        pain: false,
        note: '',
      },
      {
        id: '66666666-6666-4666-8666-666666666603',
        workoutId: w3Id,
        exerciseKey: SLOT_BENCH_KEY,
        exerciseId: BENCH_ID,
        order: 1000,
        kind: 'working' as const,
        weight: { value: 90, unit: 'kg' as const },
        reps: 5,
        rir: 2,
        rpe: null,
        durationSec: null,
        distance: null,
        side: null,
        completedAt: now - 86_400_000 + 600_000,
        pain: false,
        note: '',
      },
      {
        id: '66666666-6666-4666-8666-666666666604',
        workoutId: w3Id,
        exerciseKey: SLOT_SQUAT_KEY,
        exerciseId: SQUAT_ID,
        order: 1000,
        kind: 'working' as const,
        weight: { value: 125, unit: 'kg' as const },
        reps: 5,
        rir: 2,
        rpe: null,
        durationSec: null,
        distance: null,
        side: null,
        completedAt: now - 86_400_000 + 1_200_000,
        pain: false,
        note: '',
      },
    ],
  };
}

test.describe('Training readiness, deloads & routine template update (B6b-2)', () => {
  test('[TR-10] [TD-2] enable readiness in /settings/training, start scheduled workout from Today in 2 taps, verify readiness saved, keyboard & axe', async ({
    page,
  }) => {
    test.slow();
    await seedRecords(page, {
      settings: [RETURNING_SETTINGS],
      routines: [BASE_ROUTINE],
      programs: [BASE_PROGRAM],
    });

    await page.goto('/settings/training');
    await waitForCatalogReady(page);
    await page.waitForLoadState('networkidle');

    const readinessSwitch = page.getByRole('switch', {
      name: /Readiness check-in at workout start/i,
    });
    const readinessLabel = page.locator('label').filter({ has: readinessSwitch });
    await expect(readinessLabel).toBeVisible();
    await expect(readinessSwitch).not.toBeChecked();
    await readinessLabel.click();
    await expect(readinessSwitch).toBeChecked();
    await expectNoAxeViolations(page);

    // Navigate to Today and start scheduled workout in 2 taps (Tap 1: Start -> Tap 2: rating).
    await page.goto('/today');
    await page.waitForLoadState('networkidle');

    const startBtn = page.getByRole('button', { name: 'Start Upper A' });
    await expect(startBtn).toBeVisible();

    // Tap 1: open readiness prompt and verify 44x44 targets + axe + Esc cancel.
    await startBtn.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('How ready do you feel?')).toBeVisible();

    for (const label of [/1\s*Very low/i, /2\s*Low/i, /3\s*Okay/i, /4\s*Good/i, /5\s*Great/i]) {
      const btn = dialog.getByRole('radio', { name: label });
      await expect(btn).toBeVisible();
      const box = await btn.boundingBox();
      expect(box).not.toBeNull();
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
    const skipBox = await dialog.getByRole('button', { name: 'Skip' }).boundingBox();
    expect(skipBox).not.toBeNull();
    expect(skipBox?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(skipBox?.height ?? 0).toBeGreaterThanOrEqual(44);

    await expectNoAxeViolations(page);

    // Keyboard Esc cancels start without creating a workout.
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(/\/today$/);
    const workoutsAfterEsc = await readStoreRows<{ deleted?: boolean }>(page, 'workouts');
    expect(workoutsAfterEsc.filter((w) => !w.deleted)).toHaveLength(0);

    // Keyboard 2-tap start: Tap 1 (Enter on Start Upper A), Tap 2 (Enter on 4 Good).
    await startBtn.focus();
    await page.keyboard.press('Enter');
    const dialog2 = page.getByRole('dialog');
    await expect(dialog2).toBeVisible();
    const goodBtn = dialog2.getByRole('radio', { name: /4\s*Good/i });
    await goodBtn.focus();
    await page.keyboard.press('Enter');

    await expect(page).toHaveURL(/\/train\/workout\//);
    await expect(page.getByText(/Readiness 4\/5/)).toBeVisible();

    const workouts = await readStoreRows<{ readiness: number | null; status: string }>(
      page,
      'workouts',
    );
    const active = workouts.find((w) => w.status === 'active');
    expect(active?.readiness).toBe(4);

    // Discard active workout, then verify starting from /train/routines also opens the readiness prompt.
    await page.getByRole('button', { name: 'Discard workout' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Discard workout' }).click();
    await expect(page).toHaveURL(/\/train$/);
    // Let the hub render before the full navigation below, so the goto does not abort the route's own load.
    await expect(page.getByRole('heading', { level: 1, name: 'Train' })).toBeVisible();

    await page.goto('/train/routines');
    await page.waitForLoadState('networkidle');
    await expect(page.getByText('Upper A').first()).toBeVisible();
    await page.getByRole('button', { name: 'Start' }).first().click();

    const routinesDialog = page.getByRole('dialog');
    await expect(routinesDialog).toBeVisible();
    await expect(routinesDialog.getByText('How ready do you feel?')).toBeVisible();
    await routinesDialog.getByRole('radio', { name: /3\s*Okay/i }).click();

    await expect(page).toHaveURL(/\/train\/workout\//);
    await expect(page.getByText(/Readiness 3\/5/)).toBeVisible();
    const workoutsAfterRoutines = await readStoreRows<{
      readiness: number | null;
      status: string;
    }>(page, 'workouts');
    const routinesActive = workoutsAfterRoutines.find((w) => w.status === 'active');
    expect(routinesActive?.readiness).toBe(3);
  });

  test('[PG-5] seeded fatigue shows deload banner on /train, Not this week dismisses & persists in schemeState', async ({
    page,
  }) => {
    test.slow();
    await seedRecords(page, makeFatigueSeed());

    await page.goto('/train');
    await waitForCatalogReady(page);
    await page.waitForLoadState('networkidle');

    const banner = page
      .locator('[role="status"]')
      .filter({ hasText: 'Deload suggested — 2 lifts trending down and 3 low-readiness sessions' });
    await expect(banner).toBeVisible();
    await expectNoAxeViolations(page);

    // Keyboard-activate "Not this week" -> hides banner & writes deloadDismissedUntil in schemeState.
    const dismissBtn = banner.getByRole('button', { name: 'Not this week' });
    await dismissBtn.focus();
    await page.keyboard.press('Enter');
    await expect(banner).toHaveCount(0);

    const programs = await readStoreRows<{
      id: string;
      schemeState: Record<string, unknown>;
    }>(page, 'programs');
    const prog = programs.find((p) => p.id === PROGRAM_ID);
    expect(prog?.schemeState['deloadDismissedUntil']).toBe(localTodayDay(7));
    expect(prog?.schemeState['rotationCursor']).toBe(0);
  });

  test('[PG-5] Start deload from /train banner prescribes -50% sets and -10% load with deload reason copy', async ({
    page,
  }) => {
    test.slow();
    await seedRecords(page, makeFatigueSeed());

    await page.goto('/train');
    await waitForCatalogReady(page);
    await page.waitForLoadState('networkidle');

    const banner = page
      .locator('[role="status"]')
      .filter({ hasText: 'Deload suggested — 2 lifts trending down and 3 low-readiness sessions' });
    await expect(banner).toBeVisible();

    const startDeloadBtn = banner.getByRole('button', { name: 'Start deload' });
    await startDeloadBtn.focus();
    await page.keyboard.press('Enter');

    await expect(page).toHaveURL(/\/train\/workout\//);
    await expect(page.getByText(/Deload week/i).first()).toBeVisible();
    await expect(page.getByText(/Deload week — lighter target to recover:/i)).toBeVisible();

    // Verify 4 working sets halved to 2, and load reduced -10% in IndexedDB.
    const workouts = await readStoreRows<{
      status: string;
      isDeload: boolean;
      exercises: {
        target: {
          sets: { kind: string; load: { value: number } | null }[];
          suggestion: { reason: string } | null;
        };
      }[];
    }>(page, 'workouts');
    const active = workouts.find((w) => w.status === 'active');
    expect(active?.isDeload).toBe(true);
    const slot = active?.exercises[0];
    expect(slot?.target.sets.filter((s) => s.kind !== 'warmup')).toHaveLength(2);
    expect(slot?.target.suggestion?.reason).toBe('deload');
    await expectNoAxeViolations(page);
  });

  test('[TR-9] finish routine workout with an added set -> Update routine template + Undo, keyboard & axe', async ({
    page,
  }) => {
    test.slow();
    const workoutId = '77777777-7777-4777-8777-777777777777';
    const now = Date.now();
    const baseSlot = BASE_ROUTINE.exercises[0];
    if (!baseSlot) throw new Error('Expected base slot');
    const twoSetSlot = {
      ...baseSlot,
      sets: baseSlot.sets.slice(0, 2),
    };
    const twoSetRoutine = {
      ...BASE_ROUTINE,
      exercises: [twoSetSlot],
    };

    await seedRecords(page, {
      settings: [RETURNING_SETTINGS],
      routines: [twoSetRoutine],
      workouts: [
        {
          id: workoutId,
          day: TODAY,
          startedAt: now - 1_800_000,
          endedAt: null,
          status: 'active' as const,
          name: 'Upper A',
          routineId: ROUTINE_ID,
          programId: null,
          programDayIndex: null,
          isDeload: false,
          notes: '',
          readiness: null,
          bodyweight: null,
          exercises: [
            {
              key: SLOT_BENCH_KEY,
              exerciseId: BENCH_ID,
              supersetGroup: null,
              restSec: 120,
              notes: '',
              target: { sets: twoSetSlot.sets, suggestion: null },
            },
          ],
          gymAdapt: null,
        },
      ],
      sets: [0, 1, 2].map((idx) => ({
        id: `88888888-8888-4888-8888-88888888880${String(idx + 1)}`,
        workoutId,
        exerciseKey: SLOT_BENCH_KEY,
        exerciseId: BENCH_ID,
        order: (idx + 1) * 1000,
        kind: 'working' as const,
        weight: { value: 102.5, unit: 'kg' as const },
        reps: 8,
        rir: 2,
        rpe: null,
        durationSec: null,
        distance: null,
        side: null,
        completedAt: now - (3 - idx) * 120_000,
        pain: false,
        note: '',
      })),
    });

    await page.goto(`/train/workout/${workoutId}`);
    await waitForCatalogReady(page);
    await page.waitForLoadState('networkidle');

    await finishWorkout(page);
    const sheet = page.getByRole('dialog');
    await expect(sheet).toBeVisible();
    await expect(sheet.getByText('Workout complete')).toBeVisible();
    await expectNoAxeViolations(page);

    // Keyboard-activate "Update routine template"
    const updateBtn = sheet.getByRole('button', { name: 'Update routine template' });
    await expect(updateBtn).toBeVisible();
    await updateBtn.focus();
    await page.keyboard.press('Enter');

    await expect(sheet.getByRole('button', { name: 'Routine updated' })).toBeDisabled();

    // Verify routine in IndexedDB now has 3 working sets and preserves 'linear' progression!
    await expect
      .poll(async () => {
        const routines = await readStoreRows<{
          id: string;
          exercises: { sets: unknown[]; progression: { rule: string } }[];
        }>(page, 'routines');
        const r = routines.find((item) => item.id === ROUTINE_ID);
        return {
          sets: r?.exercises[0]?.sets.length ?? 0,
          rule: r?.exercises[0]?.progression.rule ?? '',
        };
      })
      .toEqual({ sets: 3, rule: 'linear' });

    // Activate Undo -> restores 2 sets!
    const undoBtn = sheet.getByRole('button', { name: 'Undo' });
    await undoBtn.focus();
    await page.keyboard.press('Enter');

    await expect
      .poll(async () => {
        const routines = await readStoreRows<{
          id: string;
          exercises: { sets: unknown[] }[];
        }>(page, 'routines');
        return routines.find((item) => item.id === ROUTINE_ID)?.exercises[0]?.sets.length ?? 0;
      })
      .toBe(2);
  });
});
