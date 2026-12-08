import type { Page } from '@playwright/test';
import { SETTINGS_DEFAULTS, SINGLETON_IDS } from '@castiron/core/schema';
import { seedRecords } from './support/seed';
import { expect, expectNoAxeViolations, test } from './support/test';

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

async function readRestTimerDurationSec(page: Page): Promise<number | null> {
  return page.evaluate(
    () =>
      new Promise<number | null>((resolve) => {
        const req = indexedDB.open('castiron');
        req.onerror = () => {
          resolve(null);
        };
        req.onsuccess = () => {
          const db = req.result;
          try {
            const tx = db.transaction('meta', 'readonly');
            const getReq = tx.objectStore('meta').get('restTimer');
            getReq.onsuccess = () => {
              const row = getReq.result as { value?: { durationSec?: number } | null } | undefined;
              db.close();
              resolve(row?.value?.durationSec ?? null);
            };
            getReq.onerror = () => {
              db.close();
              resolve(null);
            };
          } catch {
            db.close();
            resolve(null);
          }
        };
      }),
  );
}

const W_REST = '00000000-0000-4000-8000-00000000e201';
const SLOT_BENCH = '00000000-0000-4000-8000-00000000e202';
const SET_1 = '00000000-0000-4000-8000-00000000e203';
const SET_2 = '00000000-0000-4000-8000-00000000e204';

const R_OFF = '00000000-0000-4000-8000-00000000e211';
const R_OFF_SLOT = '00000000-0000-4000-8000-00000000e212';

const R_EST = '00000000-0000-4000-8000-00000000e221';
const R_EST_SLOT_1 = '00000000-0000-4000-8000-00000000e222';
const R_EST_SLOT_2 = '00000000-0000-4000-8000-00000000e223';

function workingPlannedSet() {
  return {
    kind: 'working' as const,
    reps: { min: 8, max: 12 },
    load: null,
    rir: 2,
    durationSec: null,
    distance: null,
  };
}

test.describe('Training rest-timer control & routine duration estimate (TR-14, PG-9)', () => {
  test('[TR-14] logger rest row shows default, updates to 1:30 and starts 1:30 timer, Off starts no timer, keyboard & axe pass', async ({
    page,
  }) => {
    test.slow();
    await seedRecords(page, {
      ...RETURNING_USER,
      workouts: [
        {
          id: W_REST,
          day: '2026-12-08',
          startedAt: Date.parse('2026-12-08T10:00:00Z'),
          endedAt: null,
          status: 'active',
          name: 'Bench Rest Check',
          routineId: null,
          programId: null,
          programDayIndex: null,
          isDeload: false,
          notes: '',
          readiness: null,
          bodyweight: null,
          exercises: [
            {
              key: SLOT_BENCH,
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
      sets: [
        {
          id: SET_1,
          workoutId: W_REST,
          exerciseKey: SLOT_BENCH,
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
          id: SET_2,
          workoutId: W_REST,
          exerciseKey: SLOT_BENCH,
          exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
          order: 2000,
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
      ],
    });

    await page.goto(`/train/workout/${W_REST}`);
    await waitForCatalogReady(page);
    await page.waitForLoadState('networkidle');

    // Default rest for Barbell Bench Press (heavyCompound) is 3:00
    const restTrigger = page.getByRole('button', { name: 'Rest 3:00, Barbell Bench Press' });
    await expect(restTrigger).toBeVisible({ timeout: 20_000 });
    await expect(restTrigger).toContainText('Rest 3:00');

    // Touch target >= 44x44 px
    const box = await restTrigger.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);

    // Keyboard open + axe check with menu open + Escape closes
    await restTrigger.focus();
    await page.keyboard.press('Enter');
    const menu = page.getByRole('menu', { name: /Barbell Bench Press/ });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('menuitemradio', { name: 'Use default (3:00)' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expectNoAxeViolations(page);

    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();

    // Choose 1:30 preset
    await restTrigger.click();
    await page.getByRole('menuitemradio', { name: '1:30' }).click();
    const updatedTrigger = page.getByRole('button', { name: 'Rest 1:30, Barbell Bench Press' });
    await expect(updatedTrigger).toBeVisible();

    // Complete Set 1 -> starts a 90 s (1:30) rest timer
    await page.getByRole('checkbox', { name: /Complete Set 1, Barbell Bench Press/i }).click();
    await expect(page.getByRole('button', { name: /^Skip$/i })).toBeVisible();
    await expect.poll(() => readRestTimerDurationSec(page)).toBe(90);

    // Choose Off while timer is running -> running timer stays active until next set
    await updatedTrigger.click();
    await page.getByRole('menuitemradio', { name: 'Off' }).click();
    await expect(page.getByRole('button', { name: 'Rest off, Barbell Bench Press' })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Skip$/i })).toBeVisible();

    // Complete Set 2 -> Off starts no timer
    await page.getByRole('checkbox', { name: /Complete Set 2, Barbell Bench Press/i }).click();
    await expect(page.getByRole('button', { name: /^Skip$/i })).toBeHidden();
    await expect.poll(() => readRestTimerDurationSec(page)).toBeNull();
  });

  test('[TR-14] routine editor sets Off, saves, starts workout and shows Rest off on logger card', async ({
    page,
  }) => {
    test.slow();
    await seedRecords(page, {
      ...RETURNING_USER,
      routines: [
        {
          id: R_OFF,
          name: 'No Rest Routine',
          folder: 'Quick',
          notes: '',
          archived: false,
          exercises: [
            {
              key: R_OFF_SLOT,
              exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
              supersetGroup: null,
              restSec: 120,
              notes: '',
              sets: [workingPlannedSet(), workingPlannedSet()],
              progression: { rule: 'double', increment: null },
            },
          ],
        },
      ],
    });

    await page.goto(`/train/routines/${R_OFF}`);
    await waitForCatalogReady(page);
    await page.waitForLoadState('networkidle');

    const restBtn = page.getByRole('button', { name: 'Rest 2:00, Barbell Bench Press' });
    await expect(restBtn).toBeVisible({ timeout: 20_000 });
    await restBtn.click();
    await expect(page.getByRole('menu', { name: /Barbell Bench Press/ })).toBeVisible();
    await expectNoAxeViolations(page);

    await page.getByRole('menuitemradio', { name: 'Off' }).click();
    await expect(page.getByRole('button', { name: 'Rest off, Barbell Bench Press' })).toBeVisible();

    await page.getByRole('button', { name: 'Save routine' }).click();
    await expect(
      page.getByRole('region', { name: 'Notifications' }).getByText('Saved No Rest Routine'),
    ).toBeVisible();

    // Start the routine and verify the logger card shows Rest off and starts no timer
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    await expect(page).toHaveURL(/\/train\/workout\/[0-9a-f-]+$/);
    await expect(page.getByRole('button', { name: 'Rest off, Barbell Bench Press' })).toBeVisible({
      timeout: 20_000,
    });
  });

  test('[PG-9] seeded routine shows estimated duration on card and header and updates after adding a set', async ({
    page,
  }) => {
    test.slow();
    // 4 sets bench @ 180s rest + 3 sets curl @ 90s rest:
    // Setup 120 + Work 315 + Rest (4*180 + 2*90 = 900) = 1335s -> rounds to 20 min ("about 20 min")
    // Adding 1 bench set (+45 work + 180 rest = +225s): 1560s -> rounds to 25 min ("about 25 min")
    await seedRecords(page, {
      ...RETURNING_USER,
      routines: [
        {
          id: R_EST,
          name: 'Upper Estimate',
          folder: 'Hypertrophy',
          notes: '',
          archived: false,
          exercises: [
            {
              key: R_EST_SLOT_1,
              exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
              supersetGroup: null,
              restSec: 180,
              notes: '',
              sets: [
                workingPlannedSet(),
                workingPlannedSet(),
                workingPlannedSet(),
                workingPlannedSet(),
              ],
              progression: { rule: 'double', increment: null },
            },
            {
              key: R_EST_SLOT_2,
              exerciseId: 'fx:Barbell_Curl',
              supersetGroup: null,
              restSec: 90,
              notes: '',
              sets: [workingPlannedSet(), workingPlannedSet(), workingPlannedSet()],
              progression: { rule: 'double', increment: null },
            },
          ],
        },
      ],
    });

    await page.goto('/train/routines');
    await waitForCatalogReady(page);
    await page.waitForLoadState('networkidle');

    // Card meta line shows "2 exercises · about 20 min · Hypertrophy"
    await expect(page.getByText(/2 exercises · about 20 min/)).toBeVisible({ timeout: 20_000 });
    await expectNoAxeViolations(page);

    // Open routine detail page -> header and VolumePreviewPanel show "about 20 min"
    await page.goto(`/train/routines/${R_EST}`);
    await page.waitForLoadState('networkidle');
    const header = page.locator('header').first();
    await expect(header.getByText('about 20 min')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Estimated time')).toBeVisible();

    // Add one planned set to Barbell Bench Press -> updates live to "about 25 min"
    const benchSection = page.locator('section[aria-label="Barbell Bench Press"]');
    await benchSection.getByRole('button', { name: 'Add planned set' }).click();
    await expect(header.getByText('about 25 min')).toBeVisible();
    await expect(page.getByText('about 25 min').first()).toBeVisible();

    // Save and verify card on /train/routines reflects the updated estimate
    await page.getByRole('button', { name: 'Save routine' }).click();
    await expect(
      page.getByRole('region', { name: 'Notifications' }).getByText('Saved Upper Estimate'),
    ).toBeVisible();
    await page.waitForLoadState('networkidle');

    await page.goto('/train/routines');
    await page.waitForLoadState('networkidle');
    await expect(page.getByText(/2 exercises · about 25 min/)).toBeVisible({ timeout: 20_000 });
  });
});
