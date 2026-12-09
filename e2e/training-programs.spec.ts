import type { Page } from '@playwright/test';
import { DEFAULT_GYM_ID, SETTINGS_DEFAULTS, SINGLETON_IDS } from '@castiron/core/schema';
import { gymFromPreset } from '@castiron/core/training';
import { seedRecords } from './support/seed';
import { expect, expectNoAxeViolations, test } from './support/test';
import { finishWorkout } from './support/finish';

const RETURNING_USER = {
  settings: [
    {
      ...SETTINGS_DEFAULTS,
      id: SINGLETON_IDS.settings,
      onboardingCompletedAt: Date.UTC(2026, 11, 1, 12),
    },
  ],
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

test.describe('Training programs, onboarding ON-3, schedule, progression & PG-8', () => {
  test('[ON-3] onboarding program step chooses Full Body 3-day by keyboard and /train shows Up next', async ({
    page,
  }) => {
    test.slow();
    await page.goto('/onboarding/program');
    await waitForCatalogReady(page);
    await page.waitForLoadState('networkidle');

    await expect(
      page.getByRole('heading', { level: 1, name: 'Pick a starter program' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Next', exact: true })).toHaveCount(0);
    await expectNoAxeViolations(page);

    // Choose 3 days per week by keyboard -> recommends Full Body 3-day
    const threeDays = page.getByRole('radio', { name: '3', exact: true });
    await threeDays.focus();
    await page.keyboard.press('Space');
    await expect(page.getByText('Full Body 3-day').first()).toBeVisible();

    const useBtn = page.getByRole('button', { name: 'Use this program', exact: true });
    await useBtn.focus();
    await page.keyboard.press('Enter');

    await expect(page).toHaveURL(/\/onboarding\/summary$/);
    await expect(page.getByTestId('onboarding-slot-summary')).toContainText('Full Body 3-day');

    await page.getByRole('button', { name: 'Start using Castiron', exact: true }).click();
    await expect(page).toHaveURL(/\/today$/);
    await page.waitForLoadState('networkidle');

    // /train shows Up next for Full Body 3-day
    await page.goto('/train');
    await page.waitForLoadState('networkidle');
    await expect(page.getByText(/Up next.*Full Body 3-day/i).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Start Full Body/i })).toBeVisible();
  });

  test('[PG-8] [ON-3] onboarding with Bodyweight shows fit preview and left-out list, then /train shows fitted routine', async ({
    page,
  }) => {
    test.slow();
    await page.goto('/onboarding/program');
    await waitForCatalogReady(page);
    await page.waitForLoadState('networkidle');

    await page.getByRole('button', { name: 'Bodyweight', exact: true }).click();
    // Fit preview lists swaps and left-out exercises before committing
    await expect(page.getByText(/swaps for Bodyweight · .* left out/i).first()).toBeVisible();
    await expect(page.getByText(/Left out — nothing similar fits Bodyweight:/i)).toBeVisible();
    await expect(page.getByText(/Push-Up/i).first()).toBeVisible();

    await page.getByRole('button', { name: 'Use this program', exact: true }).click();
    await expect(page).toHaveURL(/\/onboarding\/summary$/);
    await page.getByRole('button', { name: 'Start using Castiron', exact: true }).click();
    await expect(page).toHaveURL(/\/today$/);
    await page.waitForLoadState('networkidle');

    await page.goto('/train');
    await page.waitForLoadState('networkidle');
    await expect(page.getByText(/Full Body 3-day/i).first()).toBeVisible();
    await expect(page.getByText(/Push-Up/i).first()).toBeVisible();
  });

  test('[PG-2] [PG-3] [TD-2] instantiate upperLower4, start from Today in 1 tap, Skip day + Undo, and 320px reflow', async ({
    page,
  }) => {
    test.slow();
    await seedRecords(page, RETURNING_USER);
    await page.goto('/train/programs');
    await waitForCatalogReady(page);
    await page.waitForLoadState('networkidle');

    await expect(page.getByRole('heading', { level: 1, name: 'Programs' })).toBeVisible();
    await expectNoAxeViolations(page);

    // Unknown ?template=bogus drops gracefully and opens custom program creator
    await page.goto('/train/programs/new?template=bogus');
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('heading', { level: 1, name: 'New custom program' })).toBeVisible();

    // Instantiate upperLower4 with rotation schedule so every day has a scheduled routine
    await page.goto('/train/programs/new?template=upperLower4');
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('heading', { level: 1, name: 'Upper/Lower 4-day' })).toBeVisible();
    await expect(page.getByText(/Weekly schedule & muscle volume/i)).toBeVisible();
    await expectNoAxeViolations(page);

    await page.getByRole('radio', { name: 'Rotation', exact: true }).click();
    await page.getByRole('button', { name: 'Start program', exact: true }).click();
    await expect(page).toHaveURL(/\/train$/);
    await page.waitForLoadState('networkidle');

    // Skip day + Undo on /train
    await expect(page.getByText(/Upper A/i).first()).toBeVisible();
    await page.getByRole('button', { name: 'Skip day', exact: true }).click();
    await expect(
      page
        .getByRole('region', { name: 'Notifications' })
        .getByText('Skipped Upper A for today — you can start it any time.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: /Start Lower A/i })).toBeVisible();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByRole('button', { name: /Start Upper A/i })).toBeVisible();

    // Go to /today and start today's scheduled routine in EXACTLY 1 tap (TD-2 speed target)
    await page.goto('/today');
    await page.waitForLoadState('networkidle');
    const startTodayBtn = page.getByRole('button', { name: /Start Upper A/i });
    await expect(startTodayBtn).toBeVisible();
    await startTodayBtn.click(); // 1 tap!
    await expect(page).toHaveURL(/\/train\/workout\/[0-9a-f-]+$/);
    await expect(page.getByLabel('Workout name')).toHaveValue('Upper A');

    // 320 px reflow on /train and /train/programs/new?template=531
    await page.setViewportSize({ width: 320, height: 844 });
    for (const path of ['/train', '/train/programs/new?template=531']) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);
    }
  });

  test('[PG-4] [PG-6] progression prefill + reason banner in logger and manual pause in exercise preferences', async ({
    page,
  }) => {
    test.slow();
    const prevWorkoutId = '00000000-0000-4000-8000-00000000b640';
    const prevSlotKey = '00000000-0000-4000-8000-00000000b641';
    const routineId = '00000000-0000-4000-8000-00000000b642';
    const routineSlotKey = '00000000-0000-4000-8000-00000000b643';

    await seedRecords(page, {
      ...RETURNING_USER,
      workouts: [
        {
          id: prevWorkoutId,
          day: '2026-12-01',
          startedAt: Date.UTC(2026, 11, 1, 9, 0),
          endedAt: Date.UTC(2026, 11, 1, 9, 45),
          status: 'completed',
          name: 'Previous Bench',
          routineId: null,
          programId: null,
          programDayIndex: null,
          isDeload: false,
          notes: '',
          readiness: null,
          bodyweight: null,
          exercises: [
            {
              key: prevSlotKey,
              exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
              supersetGroup: null,
              restSec: null,
              notes: '',
              target: { sets: [], suggestion: null },
            },
          ],
          gymAdapt: null,
        },
      ],
      sets: [0, 1, 2].map((i) => ({
        id: `00000000-0000-4000-8000-0000000b645${String(i)}`,
        workoutId: prevWorkoutId,
        exerciseKey: prevSlotKey,
        exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
        order: (i + 1) * 1000,
        kind: 'working',
        weight: { value: 80, unit: 'kg' },
        reps: 10,
        rir: 2,
        rpe: null,
        durationSec: null,
        distance: null,
        side: null,
        completedAt: Date.UTC(2026, 11, 1, 9, 10 + i * 3),
        pain: false,
        note: '',
      })),
      routines: [
        {
          id: routineId,
          name: 'Bench Progression Routine',
          folder: '',
          notes: '',
          archived: false,
          exercises: [
            {
              key: routineSlotKey,
              exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
              supersetGroup: null,
              restSec: 120,
              notes: '',
              sets: [0, 1, 2].map(() => ({
                kind: 'working',
                reps: { min: 8, max: 10 },
                load: null,
                rir: 2,
                durationSec: null,
                distance: null,
              })),
              progression: { rule: 'double', increment: null },
            },
          ],
        },
      ],
    });

    await page.goto('/train/routines');
    await waitForCatalogReady(page);
    await page.waitForLoadState('networkidle');
    await page.getByRole('button', { name: 'Start', exact: true }).first().click();

    await expect(page).toHaveURL(/\/train\/workout\/[0-9a-f-]+$/);
    // All 3 sets hit 10 reps at 80 kg -> double progression suggests +2.5 kg, aim for 8
    await expect(page.getByText(/All sets hit target — \+2\.5 kg, aim for 8/)).toBeVisible({
      timeout: 15_000,
    });

    // Manual pause & resume in Exercise Detail
    await page.goto('/train/exercises/fx:Barbell_Bench_Press_-_Medium_Grip');
    await page.waitForLoadState('networkidle');
    await page.getByText('Pause progression', { exact: true }).click();
    await expect(
      page.getByText(/Resume in exercise preferences whenever you're ready/),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Resume progression' }).click();
    await expect(page.getByRole('switch', { name: /Pause progression/i })).not.toBeChecked();
  });

  test('[PG-8] two gyms: switch to Dumbbells & bench on Up next, Adapt for Dumbbells & bench swaps Barbell Bench to Dumbbell Bench', async ({
    page,
  }) => {
    test.slow();
    const fullGym = gymFromPreset('fullGym', { id: DEFAULT_GYM_ID, name: 'Full gym' });
    const dbGym = gymFromPreset('dumbbellsBench', {
      id: '00000000-0000-4000-8000-00000000b650',
      name: 'Dumbbells & bench',
    });
    const routineId = '00000000-0000-4000-8000-00000000b651';
    const programId = '00000000-0000-4000-8000-00000000b652';

    await seedRecords(page, {
      settings: [
        {
          ...SETTINGS_DEFAULTS,
          id: SINGLETON_IDS.settings,
          onboardingCompletedAt: Date.UTC(2026, 11, 1, 12),
          gyms: { activeId: fullGym.id, list: [fullGym, dbGym] },
        },
      ],
      routines: [
        {
          id: routineId,
          name: 'Upper Bench',
          folder: '',
          notes: '',
          archived: false,
          exercises: [
            {
              key: '00000000-0000-4000-8000-00000000b653',
              exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
              supersetGroup: null,
              restSec: 120,
              notes: '',
              sets: [
                {
                  kind: 'working',
                  reps: { min: 8, max: 12 },
                  load: null,
                  rir: 2,
                  durationSec: null,
                  distance: null,
                },
              ],
              progression: { rule: 'double', increment: null },
            },
          ],
        },
      ],
      programs: [
        {
          id: programId,
          name: 'Gym Switch Plan',
          templateId: null,
          routineIds: [routineId],
          schedule: { type: 'rotation' },
          startDay: '2026-12-01',
          deloadEveryWeeks: null,
          active: true,
          endedDay: null,
          schemeState: {},
        },
      ],
    });

    await page.goto('/train');
    await waitForCatalogReady(page);
    await page.waitForLoadState('networkidle');

    // Switch active gym from Full gym -> Dumbbells & bench on Up next
    await page.getByRole('button', { name: /Training at: Full gym/i }).click();
    await page.getByRole('menuitemradio', { name: /Dumbbells & bench/i }).click();
    await expect(
      page.getByRole('button', { name: /Training at: Dumbbells & bench/i }),
    ).toBeVisible();

    // Tap Start Upper Bench -> opens Start sheet (Barbell Bench Press doesn't fit)
    await page.getByRole('button', { name: /Start Upper Bench/i }).click();
    await expect(
      page.getByRole('heading', { name: /1 exercise doesn't fit Dumbbells & bench/i }),
    ).toBeVisible();
    await expect(page.getByText('Needs a barbell and a rack')).toBeVisible();
    await expectNoAxeViolations(page);

    // Choose Adapt for Dumbbells & bench -> workout has Dumbbell Bench Press
    await page.getByRole('button', { name: 'Adapt for Dumbbells & bench' }).click();
    await expect(page).toHaveURL(/\/train\/workout\/[0-9a-f-]+$/);
    await expect(
      page.getByRole('heading', { name: 'Dumbbell Bench Press', exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Barbell Bench Press' })).toHaveCount(0);
  });

  test('[PG-3] finishing today weekday program workout advances Up next on /train to the next scheduled day', async ({
    page,
  }) => {
    test.slow();
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const todayWd = now.getDay();
    const tomorrowWd = (todayWd + 1) % 7;
    const tomorrowDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const tomorrowShort = new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(
      tomorrowDate,
    );

    const routineAId = '00000000-0000-4000-8000-00000000b691';
    const routineBId = '00000000-0000-4000-8000-00000000b692';
    const programId = '00000000-0000-4000-8000-00000000b693';

    await seedRecords(page, {
      ...RETURNING_USER,
      routines: [
        {
          id: routineAId,
          name: 'Weekday Day A',
          folder: 'Test Split',
          notes: '',
          archived: false,
          exercises: [
            {
              key: '00000000-0000-4000-8000-00000000b694',
              exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
              supersetGroup: null,
              restSec: null,
              notes: '',
              sets: [
                {
                  kind: 'working',
                  reps: { min: 5, max: 5 },
                  load: { value: 60, unit: 'kg' },
                  rir: 2,
                  durationSec: null,
                  distance: null,
                },
              ],
              progression: { rule: 'double', increment: null },
            },
          ],
        },
        {
          id: routineBId,
          name: 'Weekday Day B',
          folder: 'Test Split',
          notes: '',
          archived: false,
          exercises: [
            {
              key: '00000000-0000-4000-8000-00000000b695',
              exerciseId: 'fx:Barbell_Squat',
              supersetGroup: null,
              restSec: null,
              notes: '',
              sets: [
                {
                  kind: 'working',
                  reps: { min: 5, max: 5 },
                  load: { value: 80, unit: 'kg' },
                  rir: 2,
                  durationSec: null,
                  distance: null,
                },
              ],
              progression: { rule: 'double', increment: null },
            },
          ],
        },
      ],
      programs: [
        {
          id: programId,
          name: 'Weekday Split',
          templateId: null,
          routineIds: [routineAId, routineBId],
          schedule: { type: 'weekdays', days: [todayWd, tomorrowWd] },
          startDay: todayStr,
          endedDay: null,
          active: true,
          deloadEveryWeeks: null,
          schemeState: {},
        },
      ],
    });

    await page.goto('/train');
    await waitForCatalogReady(page);
    await page.waitForLoadState('networkidle');

    // Start today's scheduled Weekday Day A
    const startA = page.getByRole('button', { name: 'Start Weekday Day A' });
    await expect(startA).toBeVisible();
    await startA.click();
    await expect(page).toHaveURL(/\/train\/workout\/[0-9a-f-]+$/);

    // Finish the workout from the logger
    await finishWorkout(page);
    await expect(page.getByRole('button', { name: 'Done', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(page).toHaveURL(/\/train$/);
    await page.waitForLoadState('networkidle');

    // Today's workout is done -> Up next moves to tomorrow's scheduled Weekday Day B!
    await expect(
      page.getByText(new RegExp(`Up next · ${tomorrowShort}`, 'i')).first(),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start Weekday Day B' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start Weekday Day A' })).toHaveCount(0);
  });

  test('[Q3-3-16] the program start date is a date control with the day written out, and it saves', async ({
    page,
  }) => {
    test.slow();
    const routineId = '00000000-0000-4000-8000-00000000f361';
    const programId = '00000000-0000-4000-8000-00000000f362';
    await seedRecords(page, {
      ...RETURNING_USER,
      routines: [
        {
          id: routineId,
          name: 'Full body',
          folder: '',
          notes: '',
          archived: false,
          exercises: [],
        },
      ],
      programs: [
        {
          id: programId,
          name: 'Date plan',
          templateId: null,
          routineIds: [routineId],
          schedule: { type: 'rotation' },
          startDay: '2026-12-01',
          deloadEveryWeeks: null,
          active: false,
          endedDay: null,
          schemeState: {},
        },
      ],
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/train/programs/${programId}`);
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('heading', { level: 1, name: 'Date plan' })).toBeVisible();

    const startDate = page.getByLabel('Start date', { exact: true });
    // A native date input: the iPhone date wheel, the desktop calendar, no typed YYYY-MM-DD.
    await expect(startDate).toHaveAttribute('type', 'date');
    await expect(startDate).not.toHaveAttribute('placeholder', /YYYY/);
    await expect(startDate).toHaveValue('2026-12-01');
    await expect(page.getByText('Tuesday, December 1', { exact: false })).toBeVisible();
    const box = await startDate.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);

    await startDate.fill('2027-01-04');
    await expect(page.getByText('Monday, January 4', { exact: false })).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Save program' }).click();
    await expect(
      page.getByRole('region', { name: 'Notifications' }).getByText('Saved Date plan'),
    ).toBeVisible();

    await page.reload();
    await page.waitForLoadState('networkidle');
    await expect(page.getByLabel('Start date', { exact: true })).toHaveValue('2027-01-04');
  });
});
