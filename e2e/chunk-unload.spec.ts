import { SETTINGS_DEFAULTS, SINGLETON_IDS } from '@castiron/core/schema';
import { seedRecords } from './support/seed';
import { expect, test } from './support/test';

// K57: hold the MuscleMapCanvas chunk, leave the page, then fail the held request while the old page unloads. WebKit
// cancels in-flight chunk downloads on navigation; a lazy import without the unload guard then reaches the console.
test('[K57] a canvas chunk that fails while the page is leaving stays quiet', async ({ page }) => {
  test.setTimeout(120_000);
  const routineId = '00000000-0000-4000-8000-00000000b630';
  const held: Array<() => Promise<void>> = [];
  let leaving = false;
  await page.route(/\/assets\/MuscleMapCanvas-[\w-]+\.(css|js)(\?.*)?$/, async (route) => {
    if (leaving) {
      await route.continue();
      return;
    }
    held.push(() => route.abort('failed'));
  });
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
        id: routineId,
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
  await page.goto(`/train/routines/${routineId}`);
  await expect.poll(() => held.length, { timeout: 60_000 }).toBeGreaterThan(0);
  // Navigate away and fail the held request in the same moment, as WebKit does when it cancels on navigation.
  leaving = true;
  const away = page.goto('/train/routines');
  for (const fail of held) await fail();
  await away;
  await expect(page.getByLabel('Search routines')).toBeVisible();
  await page.waitForTimeout(2500);
});
