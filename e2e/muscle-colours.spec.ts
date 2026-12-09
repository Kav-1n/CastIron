import type { Page } from '@playwright/test';
import { seedRecords } from './support/seed';
import { expect, test } from './support/test';
import { EX, day, sessions, settingsRow, uuid } from './fixtures/progress/records';

const EXPECTED_RGB = {
  light: {
    body: 'rgb(208, 208, 208)',
    primary: 'rgb(197, 40, 40)',
    secondary: 'rgb(217, 119, 6)',
    heat: [
      'rgb(208, 208, 208)',
      'rgb(214, 156, 10)',
      'rgb(212, 100, 16)',
      'rgb(190, 38, 26)',
      'rgb(120, 14, 14)',
    ] as const,
  },
  dark: {
    body: 'rgb(61, 61, 61)',
    primary: 'rgb(242, 84, 73)',
    secondary: 'rgb(247, 197, 72)',
    heat: [
      'rgb(61, 61, 61)',
      'rgb(166, 49, 29)',
      'rgb(219, 90, 30)',
      'rgb(245, 147, 34)',
      'rgb(255, 216, 89)',
    ] as const,
  },
} as const;

const ACTIVE_WORKOUT_ID = '00000000-0000-4000-8000-0000000cc001';
const BENCH_SLOT = '00000000-0000-4000-8000-0000000cc011';
const PULLUP_SLOT = '00000000-0000-4000-8000-0000000cc012';
const ROUTINE_ID = '00000000-0000-4000-8000-0000000cc101';

async function applyTheme(page: Page, theme: 'light' | 'dark'): Promise<void> {
  await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
  await page.evaluate((value) => {
    localStorage.setItem('castiron.theme', value);
    document.documentElement.dataset.theme = value;
  }, theme);
}

function buildSeedData() {
  const now = Date.now();
  const todayText = day(0);
  const completed = sessions([
    { ago: 0, exerciseId: EX.bench, weightKg: 100, reps: 8, sets: 22, name: 'Push Volume' },
    { ago: 0, exerciseId: EX.pullup, weightKg: 0, reps: 10, sets: 14, name: 'Pull Volume' },
    { ago: 0, exerciseId: EX.squat, weightKg: 120, reps: 6, sets: 8, name: 'Leg Volume' },
  ]);

  const activeWorkout = {
    id: ACTIVE_WORKOUT_ID,
    day: todayText,
    startedAt: now - 20 * 60_000,
    endedAt: null,
    status: 'active' as const,
    name: 'Upper A',
    routineId: null,
    programId: null,
    programDayIndex: null,
    isDeload: false,
    notes: '',
    readiness: null,
    bodyweight: { value: 80, unit: 'kg' as const },
    exercises: [
      {
        key: BENCH_SLOT,
        exerciseId: EX.bench,
        supersetGroup: null,
        restSec: 120,
        notes: '',
        target: { sets: [], suggestion: null },
      },
      {
        key: PULLUP_SLOT,
        exerciseId: EX.pullup,
        supersetGroup: null,
        restSec: 90,
        notes: '',
        target: { sets: [], suggestion: null },
      },
    ],
    gymAdapt: null,
  };

  const activeSets = [
    {
      id: uuid(),
      workoutId: ACTIVE_WORKOUT_ID,
      exerciseKey: BENCH_SLOT,
      exerciseId: EX.bench,
      order: 1000,
      kind: 'working' as const,
      weight: { value: 100, unit: 'kg' as const },
      reps: 8,
      rir: 2,
      rpe: null,
      durationSec: null,
      distance: null,
      side: null,
      completedAt: now - 10 * 60_000,
      pain: false,
      note: '',
    },
    {
      id: uuid(),
      workoutId: ACTIVE_WORKOUT_ID,
      exerciseKey: PULLUP_SLOT,
      exerciseId: EX.pullup,
      order: 1000,
      kind: 'working' as const,
      weight: { value: 0, unit: 'kg' as const },
      reps: 10,
      rir: 2,
      rpe: null,
      durationSec: null,
      distance: null,
      side: null,
      completedAt: now - 5 * 60_000,
      pain: false,
      note: '',
    },
  ];

  const routineSet = () => ({
    kind: 'working' as const,
    reps: { min: 6, max: 10 },
    load: null,
    rir: 2,
    durationSec: null,
    distance: null,
  });

  const routines = [
    {
      id: ROUTINE_ID,
      name: 'Upper Strength',
      folder: 'Strength',
      notes: '',
      archived: false,
      exercises: [
        {
          key: '00000000-0000-4000-8000-0000000cc111',
          exerciseId: EX.bench,
          supersetGroup: null,
          restSec: 120,
          notes: '',
          sets: Array.from({ length: 8 }, routineSet),
          progression: { rule: 'double' as const, increment: null },
        },
        {
          key: '00000000-0000-4000-8000-0000000cc112',
          exerciseId: EX.pullup,
          supersetGroup: null,
          restSec: 90,
          notes: '',
          sets: Array.from({ length: 3 }, routineSet),
          progression: { rule: 'double' as const, increment: null },
        },
      ],
    },
  ];

  return {
    settings: [settingsRow({ sex: 'male' })],
    workouts: [...completed.workouts, activeWorkout],
    sets: [...completed.sets, ...activeSets],
    routines,
  };
}

async function assertRolesMapColours(
  page: Page,
  scopeSelector: string,
  expected: (typeof EXPECTED_RGB)['light'] | (typeof EXPECTED_RGB)['dark'],
): Promise<void> {
  const map = page.locator(`${scopeSelector} [data-ui="muscle-map"]`).first();
  await expect(map.locator('svg').first()).toBeVisible({ timeout: 20_000 });
  const legend = map.locator('[data-muscle-legend]').first();
  await expect(legend).toBeVisible();

  const colours = await map.evaluate((el) => {
    const fillOf = (sel: string) => {
      const p = el.querySelector<SVGPathElement>(sel);
      return p ? getComputedStyle(p).fill : null;
    };
    const bgOf = (sel: string) => {
      const s = el.querySelector<HTMLElement>(sel);
      return s ? getComputedStyle(s).backgroundColor : null;
    };
    return {
      primaryFill: fillOf('[data-muscle-role="primary"] path'),
      secondaryFill: fillOf('[data-muscle-role="secondary"] path'),
      bodyFill: fillOf('[data-muscle-role="idle"] path'),
      primarySwatch: bgOf('[data-muscle-swatch="primary"]'),
      secondarySwatch: bgOf('[data-muscle-swatch="secondary"]'),
    };
  });

  expect(colours.primaryFill).toBe(expected.primary);
  expect(colours.secondaryFill).toBe(expected.secondary);
  expect(colours.bodyFill).toBe(expected.body);
  expect(colours.primarySwatch).toBe(expected.primary);
  expect(colours.secondarySwatch).toBe(expected.secondary);
}

async function assertHeatMapColours(
  page: Page,
  mapScopeSelector: string,
  legendSelector: string,
  expectedHeat: readonly [string, string, string, string, string],
): Promise<void> {
  const map = page.locator(`${mapScopeSelector} [data-ui="muscle-map"]`).first();
  await expect(map.locator('svg').first()).toBeVisible({ timeout: 20_000 });
  const legend = page.locator(legendSelector).first();
  await expect(legend).toBeVisible();

  const { fills, swatches } = await page.evaluate(
    ({ mapSel, legSel }) => {
      const mapEl = document.querySelector<HTMLElement>(`${mapSel} [data-ui="muscle-map"]`);
      const legEl = document.querySelector<HTMLElement>(legSel);
      const fillsOut: (string | null)[] = [];
      const swatchesOut: (string | null)[] = [];
      for (let tier = 0; tier <= 4; tier += 1) {
        const p = mapEl?.querySelector<SVGPathElement>(`[data-muscle-heat="${String(tier)}"] path`);
        fillsOut.push(p ? getComputedStyle(p).fill : null);
        const s = legEl?.querySelector<HTMLElement>(`[data-muscle-heat-swatch="${String(tier)}"]`);
        swatchesOut.push(s ? getComputedStyle(s).backgroundColor : null);
      }
      return { fills: fillsOut, swatches: swatchesOut };
    },
    { mapSel: mapScopeSelector, legSel: legendSelector },
  );

  for (let tier = 0; tier <= 4; tier += 1) {
    expect(fills[tier], `heat tier ${String(tier)} fill`).toBe(expectedHeat[tier]);
    expect(swatches[tier], `heat tier ${String(tier)} swatch`).toBe(expectedHeat[tier]);
  }
}

test.describe('MM-1 muscle map colours and colour keys', () => {
  test.setTimeout(120_000);

  for (const theme of ['light', 'dark'] as const) {
    test(`roles and heat maps resolve to the warm tokens and show a colour key (${theme})`, async ({
      page,
    }, testInfo) => {
      const expected = EXPECTED_RGB[theme];
      const isDesktop = testInfo.project.name === 'desktop-chromium';

      await seedRecords(page, buildSeedData());
      await applyTheme(page, theme);

      // 1. Exercise detail (roles)
      await page.goto(`/train/exercises/${encodeURIComponent(EX.bench)}`);
      await assertRolesMapColours(page, 'main', expected);

      // 2. Progress > Volume (heat + VolumeDetail Legend)
      await page.goto('/progress/volume');
      await assertHeatMapColours(page, 'main', '[data-testid="volume-legend"]', expected.heat);

      // 3. Routine editor volume preview (heat + built-in MuscleMap heat key)
      await page.goto(`/train/routines/${ROUTINE_ID}`);
      await assertHeatMapColours(page, 'main', '[data-muscle-legend="heat"]', expected.heat);

      // 4. Logger exercise panel (desktop) + 5. Finish summary (both viewports)
      await page.goto(`/train/workout/${ACTIVE_WORKOUT_ID}`);
      await expect(page.getByRole('button', { name: /^Finish$/i })).toBeVisible({
        timeout: 20_000,
      });
      if (isDesktop) {
        await assertRolesMapColours(page, 'main', expected);
      }
      await page.getByRole('button', { name: /^Finish$/i }).click();
      await assertRolesMapColours(page, '[role="dialog"]', expected);
    });
  }

  test('colour keys fit at 320 px with 200% text with zero horizontal scroll and zero overlap', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await seedRecords(page, buildSeedData());
    await applyTheme(page, 'light');

    const checkFits = async (legendSelector: string) => {
      await expect(page.locator(legendSelector).first()).toBeVisible({ timeout: 20_000 });
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });
      await expect
        .poll(() =>
          page.evaluate((sel) => {
            const doc = document.documentElement;
            const legend = document.querySelector<HTMLElement>(sel);
            if (!legend) return null;
            const rect = legend.getBoundingClientRect();
            const swatches = Array.from(
              legend.querySelectorAll<HTMLElement>(
                '[data-muscle-heat-swatch], [data-muscle-swatch]',
              ),
            ).map((el) => el.getBoundingClientRect());
            let overlap = false;
            for (let i = 0; i < swatches.length; i += 1) {
              for (let j = i + 1; j < swatches.length; j += 1) {
                const a = swatches[i];
                const b = swatches[j];
                if (!a || !b) continue;
                const dx = Math.min(a.right, b.right) - Math.max(a.left, b.left);
                const dy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
                if (dx > 0.5 && dy > 0.5) overlap = true;
              }
            }
            return {
              overflow: Math.max(0, doc.scrollWidth - doc.clientWidth),
              leftOk: rect.left >= -1,
              rightOk: rect.right <= doc.clientWidth + 1,
              swatchCount: swatches.length,
              overlap,
            };
          }, legendSelector),
        )
        .toMatchObject({
          overflow: 0,
          leftOk: true,
          rightOk: true,
          overlap: false,
        });
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '';
      });
    };

    await page.goto(`/train/routines/${ROUTINE_ID}`);
    await expect(page.locator('main [data-ui="muscle-map"] svg').first()).toBeVisible({
      timeout: 20_000,
    });
    await checkFits('[data-muscle-legend="heat"]');

    await page.goto('/progress/volume');
    await expect(page.locator('main [data-ui="muscle-map"] svg').first()).toBeVisible({
      timeout: 20_000,
    });
    await checkFits('[data-testid="volume-legend"]');

    await page.goto(`/train/exercises/${encodeURIComponent(EX.bench)}`);
    await expect(page.locator('main [data-ui="muscle-map"] svg').first()).toBeVisible({
      timeout: 20_000,
    });
    await checkFits('[data-muscle-legend]');
  });
});
