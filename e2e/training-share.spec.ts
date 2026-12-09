import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { SETTINGS_DEFAULTS, SINGLETON_IDS } from '@castiron/core/schema';
import { seedRecords } from './support/seed';
import { expect, expectNoAxeViolations, test } from './support/test';
import { finishWorkout } from './support/finish';

const WORKOUT_DAY = '2026-12-08';
const WORKOUT_ID = '99999999-9999-4999-8999-999999999999';
const SLOT_BENCH_KEY = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const SLOT_PULLUP_KEY = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
const BENCH_ID = 'fx:Barbell_Bench_Press_-_Medium_Grip';
const PULLUP_ID = 'fx:Pullups';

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

test.describe('Training workout share card (B6b-2)', () => {
  test('[TR-11] [WB-2] download castiron-workout-<day>.png from Finish summary and completed workout view with canShare stubbed false', async ({
    page,
  }) => {
    test.slow();

    // Stub navigator.canShare to false so the download fallback runs deterministically.
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'canShare', {
        configurable: true,
        value: () => false,
      });
    });

    const startedAt = Date.parse('2026-12-08T10:00:00Z');
    await seedRecords(page, {
      settings: [
        {
          ...SETTINGS_DEFAULTS,
          id: SINGLETON_IDS.settings,
          onboardingCompletedAt: Date.UTC(2026, 11, 1, 12),
          wellbeing: {
            ...SETTINGS_DEFAULTS.wellbeing,
            numbersLight: true,
          },
        },
      ],
      workouts: [
        {
          id: WORKOUT_ID,
          day: WORKOUT_DAY,
          startedAt,
          endedAt: null,
          status: 'active' as const,
          name: 'Upper Power',
          routineId: null,
          programId: null,
          programDayIndex: null,
          isDeload: false,
          notes: 'Private note that must never appear on the share card',
          readiness: 2,
          bodyweight: { value: 83.5, unit: 'kg' as const },
          exercises: [
            {
              key: SLOT_BENCH_KEY,
              exerciseId: BENCH_ID,
              supersetGroup: null,
              restSec: 120,
              notes: 'Private slot note',
              target: { sets: [], suggestion: null },
            },
            {
              key: SLOT_PULLUP_KEY,
              exerciseId: PULLUP_ID,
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
          id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb01',
          workoutId: WORKOUT_ID,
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
          completedAt: startedAt + 600_000,
          pain: false,
          note: '',
        },
        {
          id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb02',
          workoutId: WORKOUT_ID,
          exerciseKey: SLOT_PULLUP_KEY,
          exerciseId: PULLUP_ID,
          order: 1000,
          kind: 'working' as const,
          weight: null,
          reps: 12,
          rir: 2,
          rpe: null,
          durationSec: null,
          distance: null,
          side: null,
          completedAt: startedAt + 1_200_000,
          pain: false,
          note: '',
        },
      ],
    });

    await page.goto(`/train/workout/${WORKOUT_ID}`);
    await waitForCatalogReady(page);
    await page.waitForLoadState('networkidle');

    // Finish workout -> open FinishSummarySheet
    await finishWorkout(page);
    const sheet = page.getByRole('dialog');
    await expect(sheet).toBeVisible();
    await expectNoAxeViolations(page);

    // Download PNG from Finish summary
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      sheet.getByRole('button', { name: 'Share summary card' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe(`castiron-workout-${WORKOUT_DAY}.png`);
    const filePath = await download.path();
    expect(filePath).toBeTruthy();
    const bytes = readFileSync(filePath);
    // PNG magic signature: 89 50 4E 47 0D 0A 1A 0A
    expect(bytes.subarray(0, 4).toString('hex')).toBe('89504e47');
    expect(bytes.length).toBeGreaterThan(1024);

    // Close summary -> navigate to completed workout view and verify Share summary card works there too
    await sheet.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(page).toHaveURL(/\/train$/);
    // Let the hub render before the full navigation below, so the goto does not abort the route's own load.
    await expect(page.getByRole('heading', { level: 1, name: 'Train' })).toBeVisible();
    await page.waitForLoadState('networkidle');

    await page.goto(`/train/workout/${WORKOUT_ID}`);
    await page.waitForLoadState('networkidle');
    await expectNoAxeViolations(page);

    const [download2] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Share summary card' }).click(),
    ]);
    expect(download2.suggestedFilename()).toBe(`castiron-workout-${WORKOUT_DAY}.png`);
  });
});
