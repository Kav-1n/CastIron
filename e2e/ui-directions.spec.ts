import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { SETTINGS_DEFAULTS, SINGLETON_IDS, TARGETS_DEFAULTS } from '@castiron/core/schema';
import {
  OATS,
  SECTION_IDS,
  YOGURT,
  atNoon,
  diaryEntry,
  food,
  localDay,
  shiftDay,
  waterLog,
} from './fixtures/nutrition/records';
import { seedRecords, type SeedRecordsInput } from './support/seed';
import { expect, expectNoAxeViolations, test } from './support/test';

/**
 * Throwaway screenshot capture & verification spec for the UI directions proposal.
 * Runs against one production build with `--project=desktop-chromium --workers=1` and `E2E_PORT=4966`.
 *
 * Captures:
 * - `.shots/directions/before/{today,logger,diary,desktop}.png` (current dark app)
 * - `.shots/directions/<slug>/{today,diary}-{light,dark}.png` (real app via same-origin CSS direction switcher)
 * - `.shots/directions/<slug>/{logger,desktop}-{light,dark}.png` (static Hevy-layout HTML mocks using the exact same
 *   self-hosted Figtree + direction token CSS under the same strict CSP)
 */

test.use({ serviceWorkers: 'block' });

const SHOTS_ROOT = join(process.cwd(), '.shots', 'directions');
const MOCKS_ROOT = join(process.cwd(), 'design-directions');

const DIRECTIONS = ['clean-sheet', 'graphite-grid', 'tactile-studio'] as const;
const THEMES = ['light', 'dark'] as const;

const ACTIVE_WORKOUT_ID = '00000000-0000-4000-8000-00000000d001';
const SLOT_BENCH = '00000000-0000-4000-8000-00000000d011';
const SLOT_OHP = '00000000-0000-4000-8000-00000000d012';
const SLOT_LAT = '00000000-0000-4000-8000-00000000d013';

const PRIOR_PUSH_ID = '00000000-0000-4000-8000-00000000d002';
const PRIOR_SLOT_BENCH = '00000000-0000-4000-8000-00000000d021';
const PRIOR_SLOT_OHP = '00000000-0000-4000-8000-00000000d022';
const PRIOR_SLOT_LAT = '00000000-0000-4000-8000-00000000d023';

const PRIOR_SQUAT_ID = '00000000-0000-4000-8000-00000000d003';
const PRIOR_SLOT_SQUAT = '00000000-0000-4000-8000-00000000d031';
const PRIOR_PULL_ID = '00000000-0000-4000-8000-00000000d004';
const PRIOR_SLOT_ROW = '00000000-0000-4000-8000-00000000d041';
const PRIOR_SLOT_CURL = '00000000-0000-4000-8000-00000000d042';

const BANANA = food(173_944, 'Bananas, raw', {
  energyKcal: 89,
  proteinG: 1.09,
  carbsG: 22.84,
  fatG: 0.33,
  fiberG: 2.6,
});
const CHICKEN = food(171_477, 'Chicken, breast, grilled', {
  energyKcal: 165,
  proteinG: 31.02,
  carbsG: 0,
  fatG: 3.57,
  fiberG: 0,
});
const RICE = food(168_878, 'Rice, white, jasmine, cooked', {
  energyKcal: 130,
  proteinG: 2.69,
  carbsG: 28.17,
  fatG: 0.28,
  fiberG: 0.4,
});
const BROCCOLI = food(170_379, 'Broccoli, steamed', {
  energyKcal: 35,
  proteinG: 2.38,
  carbsG: 7.18,
  fatG: 0.41,
  fiberG: 3.3,
});
const WHEY = food(173_178, 'Whey protein isolate, unflavored', {
  energyKcal: 375,
  proteinG: 84.4,
  carbsG: 3.1,
  fatG: 3.1,
  fiberG: 0,
});
const ALMONDS = food(170_567, 'Almonds, dry roasted', {
  energyKcal: 586,
  proteinG: 21.1,
  carbsG: 21.0,
  fatG: 50.6,
  fiberG: 10.9,
});
const SALMON = food(175_168, 'Salmon, Atlantic, baked fillet', {
  energyKcal: 208,
  proteinG: 22.1,
  carbsG: 0,
  fatG: 12.4,
  fiberG: 0,
});
const SWEET_POTATO = food(168_483, 'Sweet potato, roasted', {
  energyKcal: 90,
  proteinG: 2.0,
  carbsG: 20.7,
  fatG: 0.15,
  fiberG: 3.3,
});

function uid(n: number): string {
  return `00000000-0000-4000-8000-${(0xd10000 + n).toString(16).padStart(12, '0')}`;
}

function buildSeedData(today: string): SeedRecordsInput {
  const now = Date.now();
  const startedAt = now - 34 * 60 * 1000 - 12 * 1000;
  const d4 = shiftDay(today, -4);
  const d6 = shiftDay(today, -6);
  const d8 = shiftDay(today, -8);

  const settings = {
    id: SINGLETON_IDS.settings,
    ...structuredClone(SETTINGS_DEFAULTS),
    onboardingCompletedAt: Date.UTC(2026, 10, 1, 12),
    profile: {
      ...SETTINGS_DEFAULTS.profile,
      equationSex: 'male',
      birthYearMonth: '1992-05',
      heightCm: 180,
      activityPal: 1.55,
    },
  };

  const targets = {
    id: SINGLETON_IDS.targets,
    ...structuredClone(TARGETS_DEFAULTS),
    mode: 'manual',
    manual: {
      energyKcal: 2200,
      proteinG: 165,
      carbsG: 220,
      fatG: 73,
      fiberG: 30,
    },
    waterMl: 2500,
  };

  const bodyMetrics = Array.from({ length: 14 }, (_, i) => {
    const offset = -(13 - i);
    const d = shiftDay(today, offset);
    const kg = Math.round((81.9 - i * 0.038) * 10) / 10;
    return {
      id: uid(100 + i),
      kind: 'weight',
      day: d,
      loggedAt: atNoon(d, -300),
      measure: { value: kg, unit: 'kg' },
      note: '',
      excludeFromTrend: false,
    };
  });

  const diaryEntries = [
    diaryEntry(OATS, { day: today, grams: 70, sectionId: SECTION_IDS.breakfast, loggedAt: atNoon(today, -240) }),
    diaryEntry(YOGURT, { day: today, grams: 200, sectionId: SECTION_IDS.breakfast, loggedAt: atNoon(today, -235) }),
    diaryEntry(BANANA, { day: today, grams: 118, sectionId: SECTION_IDS.breakfast, loggedAt: atNoon(today, -230) }),
    diaryEntry(CHICKEN, { day: today, grams: 180, sectionId: SECTION_IDS.lunch, loggedAt: atNoon(today, 30) }),
    diaryEntry(RICE, { day: today, grams: 200, sectionId: SECTION_IDS.lunch, loggedAt: atNoon(today, 32) }),
    diaryEntry(BROCCOLI, { day: today, grams: 120, sectionId: SECTION_IDS.lunch, loggedAt: atNoon(today, 35) }),
    diaryEntry(WHEY, { day: today, grams: 32, sectionId: SECTION_IDS.snacks, loggedAt: atNoon(today, 210) }),
    diaryEntry(ALMONDS, { day: today, grams: 28, sectionId: SECTION_IDS.snacks, loggedAt: atNoon(today, 215) }),
    diaryEntry(SALMON, { day: today, grams: 160, sectionId: SECTION_IDS.dinner, loggedAt: atNoon(today, 420) }),
    diaryEntry(SWEET_POTATO, { day: today, grams: 180, sectionId: SECTION_IDS.dinner, loggedAt: atNoon(today, 425) }),
  ];

  const waterLogs = [
    waterLog(today, 750, atNoon(today, -200)),
    waterLog(today, 500, atNoon(today, 30)),
    waterLog(today, 500, atNoon(today, 220)),
  ];

  const workouts = [
    {
      id: ACTIVE_WORKOUT_ID,
      day: today,
      startedAt,
      endedAt: null,
      status: 'active',
      name: 'Upper Push',
      routineId: null,
      programId: null,
      programDayIndex: null,
      isDeload: false,
      notes: '',
      readiness: null,
      bodyweight: { value: 81.4, unit: 'kg' },
      exercises: [
        {
          key: SLOT_BENCH,
          exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
          supersetGroup: null,
          restSec: 150,
          notes: 'Pause 1s on chest on top sets',
          target: { sets: [], suggestion: null },
        },
        {
          key: SLOT_OHP,
          exerciseId: 'fx:Barbell_Shoulder_Press',
          supersetGroup: null,
          restSec: 120,
          notes: '',
          target: { sets: [], suggestion: null },
        },
        {
          key: SLOT_LAT,
          exerciseId: 'fx:Cable_Seated_Lateral_Raise',
          supersetGroup: null,
          restSec: 60,
          notes: '',
          target: { sets: [], suggestion: null },
        },
      ],
      gymAdapt: null,
    },
    {
      id: PRIOR_PUSH_ID,
      day: d4,
      startedAt: atNoon(d4, 0),
      endedAt: atNoon(d4, 52),
      status: 'completed',
      name: 'Upper Push',
      routineId: null,
      programId: null,
      programDayIndex: null,
      isDeload: false,
      notes: '',
      readiness: null,
      bodyweight: { value: 81.5, unit: 'kg' },
      exercises: [
        {
          key: PRIOR_SLOT_BENCH,
          exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
          supersetGroup: null,
          restSec: 150,
          notes: '',
          target: { sets: [], suggestion: null },
        },
        {
          key: PRIOR_SLOT_OHP,
          exerciseId: 'fx:Barbell_Shoulder_Press',
          supersetGroup: null,
          restSec: 120,
          notes: '',
          target: { sets: [], suggestion: null },
        },
        {
          key: PRIOR_SLOT_LAT,
          exerciseId: 'fx:Cable_Seated_Lateral_Raise',
          supersetGroup: null,
          restSec: 60,
          notes: '',
          target: { sets: [], suggestion: null },
        },
      ],
      gymAdapt: null,
    },
    {
      id: PRIOR_SQUAT_ID,
      day: d6,
      startedAt: atNoon(d6, 0),
      endedAt: atNoon(d6, 48),
      status: 'completed',
      name: 'Lower Squat',
      routineId: null,
      programId: null,
      programDayIndex: null,
      isDeload: false,
      notes: '',
      readiness: null,
      bodyweight: { value: 81.6, unit: 'kg' },
      exercises: [
        {
          key: PRIOR_SLOT_SQUAT,
          exerciseId: 'fx:Barbell_Squat',
          supersetGroup: null,
          restSec: 180,
          notes: '',
          target: { sets: [], suggestion: null },
        },
      ],
      gymAdapt: null,
    },
    {
      id: PRIOR_PULL_ID,
      day: d8,
      startedAt: atNoon(d8, 0),
      endedAt: atNoon(d8, 45),
      status: 'completed',
      name: 'Upper Pull',
      routineId: null,
      programId: null,
      programDayIndex: null,
      isDeload: false,
      notes: '',
      readiness: null,
      bodyweight: { value: 81.7, unit: 'kg' },
      exercises: [
        {
          key: PRIOR_SLOT_ROW,
          exerciseId: 'fx:Bent_Over_Barbell_Row',
          supersetGroup: null,
          restSec: 120,
          notes: '',
          target: { sets: [], suggestion: null },
        },
        {
          key: PRIOR_SLOT_CURL,
          exerciseId: 'fx:Barbell_Curl',
          supersetGroup: null,
          restSec: 90,
          notes: '',
          target: { sets: [], suggestion: null },
        },
      ],
      gymAdapt: null,
    },
  ];

  const makeSet = (
    idx: number,
    workoutId: string,
    exerciseKey: string,
    exerciseId: string,
    order: number,
    kind: 'warmup' | 'working',
    kg: number,
    reps: number,
    rir: number | null,
    completedAt: number | null,
  ) => ({
    id: uid(300 + idx),
    workoutId,
    exerciseKey,
    exerciseId,
    order,
    kind,
    weight: { value: kg, unit: 'kg' },
    reps,
    rir,
    rpe: null,
    durationSec: null,
    distance: null,
    side: null,
    completedAt,
    pain: false,
    note: '',
  });

  const sets = [
    // Active workout sets
    makeSet(1, ACTIVE_WORKOUT_ID, SLOT_BENCH, 'fx:Barbell_Bench_Press_-_Medium_Grip', 500, 'warmup', 60, 8, null, startedAt + 120_000),
    makeSet(2, ACTIVE_WORKOUT_ID, SLOT_BENCH, 'fx:Barbell_Bench_Press_-_Medium_Grip', 1000, 'working', 82.5, 8, 2, startedAt + 360_000),
    makeSet(3, ACTIVE_WORKOUT_ID, SLOT_BENCH, 'fx:Barbell_Bench_Press_-_Medium_Grip', 2000, 'working', 85, 8, 1, startedAt + 600_000),
    makeSet(4, ACTIVE_WORKOUT_ID, SLOT_BENCH, 'fx:Barbell_Bench_Press_-_Medium_Grip', 3000, 'working', 85, 7, 1, null),

    makeSet(5, ACTIVE_WORKOUT_ID, SLOT_OHP, 'fx:Barbell_Shoulder_Press', 1000, 'working', 52.5, 8, 2, startedAt + 960_000),
    makeSet(6, ACTIVE_WORKOUT_ID, SLOT_OHP, 'fx:Barbell_Shoulder_Press', 2000, 'working', 52.5, 8, 1, null),
    makeSet(7, ACTIVE_WORKOUT_ID, SLOT_OHP, 'fx:Barbell_Shoulder_Press', 3000, 'working', 52.5, 7, null, null),

    makeSet(8, ACTIVE_WORKOUT_ID, SLOT_LAT, 'fx:Cable_Seated_Lateral_Raise', 1000, 'working', 10, 15, 2, null),
    makeSet(9, ACTIVE_WORKOUT_ID, SLOT_LAT, 'fx:Cable_Seated_Lateral_Raise', 2000, 'working', 10, 15, null, null),

    // Prior Upper Push (provides Previous column + Strength Score)
    makeSet(20, PRIOR_PUSH_ID, PRIOR_SLOT_BENCH, 'fx:Barbell_Bench_Press_-_Medium_Grip', 500, 'warmup', 60, 8, null, atNoon(d4, 5)),
    makeSet(21, PRIOR_PUSH_ID, PRIOR_SLOT_BENCH, 'fx:Barbell_Bench_Press_-_Medium_Grip', 1000, 'working', 80, 8, 2, atNoon(d4, 10)),
    makeSet(22, PRIOR_PUSH_ID, PRIOR_SLOT_BENCH, 'fx:Barbell_Bench_Press_-_Medium_Grip', 2000, 'working', 82.5, 8, 1, atNoon(d4, 15)),
    makeSet(23, PRIOR_PUSH_ID, PRIOR_SLOT_BENCH, 'fx:Barbell_Bench_Press_-_Medium_Grip', 3000, 'working', 82.5, 7, 1, atNoon(d4, 20)),
    makeSet(24, PRIOR_PUSH_ID, PRIOR_SLOT_OHP, 'fx:Barbell_Shoulder_Press', 1000, 'working', 50, 8, 2, atNoon(d4, 26)),
    makeSet(25, PRIOR_PUSH_ID, PRIOR_SLOT_OHP, 'fx:Barbell_Shoulder_Press', 2000, 'working', 50, 8, 1, atNoon(d4, 31)),
    makeSet(26, PRIOR_PUSH_ID, PRIOR_SLOT_OHP, 'fx:Barbell_Shoulder_Press', 3000, 'working', 50, 7, 1, atNoon(d4, 36)),
    makeSet(27, PRIOR_PUSH_ID, PRIOR_SLOT_LAT, 'fx:Cable_Seated_Lateral_Raise', 1000, 'working', 10, 15, 2, atNoon(d4, 42)),
    makeSet(28, PRIOR_PUSH_ID, PRIOR_SLOT_LAT, 'fx:Cable_Seated_Lateral_Raise', 2000, 'working', 10, 14, 1, atNoon(d4, 46)),

    // Prior Squat & Pull (for Strength Score variety)
    makeSet(30, PRIOR_SQUAT_ID, PRIOR_SLOT_SQUAT, 'fx:Barbell_Squat', 1000, 'working', 115, 5, 2, atNoon(d6, 15)),
    makeSet(31, PRIOR_SQUAT_ID, PRIOR_SLOT_SQUAT, 'fx:Barbell_Squat', 2000, 'working', 115, 5, 1, atNoon(d6, 22)),
    makeSet(32, PRIOR_PULL_ID, PRIOR_SLOT_ROW, 'fx:Bent_Over_Barbell_Row', 1000, 'working', 85, 8, 2, atNoon(d8, 12)),
    makeSet(33, PRIOR_PULL_ID, PRIOR_SLOT_CURL, 'fx:Barbell_Curl', 1000, 'working', 35, 10, 1, atNoon(d8, 30)),
  ];

  const checkIns = [
    {
      id: uid(50),
      effectiveFrom: shiftDay(today, -14),
      kind: 'manual',
      goal: 'lose',
      targets: {
        energyKcal: 2200,
        proteinG: 165,
        carbsG: 220,
        fatG: 73,
        fiberG: 30,
      },
      tdee: { estimateKcal: 2450, sdKcal: 95, source: 'adaptive' },
      inputs: { ruleVersion: 1 },
      note: '',
    },
  ];

  return {
    settings: [settings],
    targets: [targets],
    checkIns,
    bodyMetrics,
    diaryEntries,
    waterLogs,
    workouts,
    sets,
  };
}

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
      { timeout: 30_000, intervals: [200, 400, 800] },
    )
    .toBe(true);
}

async function routeStaticMocks(page: Page): Promise<void> {
  const strictCsp =
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";
  const files: Readonly<Record<string, { file: string; contentType: string }>> = {
    '/__directions/logger.html': { file: 'logger.html', contentType: 'text/html; charset=utf-8' },
    '/__directions/desktop.html': { file: 'desktop.html', contentType: 'text/html; charset=utf-8' },
    '/__directions/mock-shared.css': { file: 'mock-shared.css', contentType: 'text/css; charset=utf-8' },
  };
  for (const [urlPath, meta] of Object.entries(files)) {
    const body = readFileSync(join(MOCKS_ROOT, meta.file), 'utf8');
    await page.route(`**${urlPath}`, (route) =>
      route.fulfill({
        status: 200,
        contentType: meta.contentType,
        headers: { 'Content-Security-Policy': strictCsp },
        body,
      }),
    );
  }
}

test('captures before screenshots, verifies Figtree tnum, and captures all 3 directions in light and dark', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(240_000);
  const origin = baseURL ?? 'http://localhost:4966';
  const today = localDay();
  const seedData = buildSeedData(today);

  mkdirSync(join(SHOTS_ROOT, 'before'), { recursive: true });
  for (const dir of DIRECTIONS) {
    mkdirSync(join(SHOTS_ROOT, dir), { recursive: true });
  }

  // 1. BEFORE screenshots on the unmodified dark app (castiron.designDirection unset)
  {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    const thirdParty: string[] = [];
    page.on('request', (req) => {
      if (!req.url().startsWith(origin) && !req.url().startsWith('data:') && !req.url().startsWith('blob:')) {
        thirdParty.push(req.url());
      }
    });

    await seedRecords(page, seedData);

    // Before: Today (390x844)
    await page.goto(`${origin}/today`);
    await waitForCatalogReady(page);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Upper Push').first()).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(SHOTS_ROOT, 'before', 'today.png'), fullPage: false });

    // Before: Workout Logger (390x844)
    await page.goto(`${origin}/train/workout/${ACTIVE_WORKOUT_ID}`);
    await expect(page.getByRole('heading', { name: 'Barbell Bench Press' }).first()).toBeVisible({
      timeout: 15_000,
    });
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(SHOTS_ROOT, 'before', 'logger.png'), fullPage: false });

    // Before: Food Diary (390x844)
    await page.goto(`${origin}/food/${today}`);
    await expect(page.getByRole('heading', { level: 1, name: /^Food diary/ })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole('heading', { name: /^Breakfast/ })).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(SHOTS_ROOT, 'before', 'diary.png'), fullPage: false });

    // Before: Desktop Today (1440x900)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${origin}/today`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Upper Push').first()).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(350);
    await page.screenshot({ path: join(SHOTS_ROOT, 'before', 'desktop.png'), fullPage: false });

    expect(thirdParty).toEqual([]);
    await context.close();
  }

  // 2. Verify Figtree Variable self-hosted loading & OpenType tabular-nums (`tnum`) in Chromium
  {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await routeStaticMocks(page);
    await page.addInitScript(() => {
      window.localStorage.setItem('castiron.designDirection', 'clean-sheet');
      window.localStorage.setItem('castiron.designTheme', 'light');
    });
    await page.goto(`${origin}/__directions/logger.html`);
    const metrics = await page.evaluate(async () => {
      await document.fonts.ready;
      const loaded = [...document.fonts]
        .filter((f) => f.status === 'loaded')
        .map((f) => `${f.family} (${f.weight})`);
      const measure = (text: string, variant: string) => {
        const span = document.createElement('span');
        span.textContent = text;
        span.style.fontFamily = "'Figtree Variable', sans-serif";
        span.style.fontSize = '24px';
        span.style.fontVariantNumeric = variant;
        span.style.position = 'fixed';
        span.style.visibility = 'hidden';
        document.body.appendChild(span);
        const w = span.getBoundingClientRect().width;
        span.remove();
        return w;
      };
      return {
        loaded,
        tnum1: measure('111111', 'tabular-nums'),
        tnum8: measure('888888', 'tabular-nums'),
        pnum1: measure('111111', 'proportional-nums'),
        pnum8: measure('888888', 'proportional-nums'),
      };
    });
    console.log('[Figtree tnum verification]', JSON.stringify(metrics));
    expect(metrics.loaded.some((f) => f.includes('Figtree Variable'))).toBe(true);
    expect(Math.abs(metrics.tnum1 - metrics.tnum8)).toBeLessThan(0.5);
    expect(metrics.pnum8).toBeGreaterThan(metrics.pnum1 + 10);
    await context.close();
  }

  // 3. All 3 directions × Light & Dark (24 screenshots)
  for (const dir of DIRECTIONS) {
    for (const theme of THEMES) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        colorScheme: theme,
      });
      const page = await context.newPage();
      const errors: string[] = [];
      const thirdParty: string[] = [];
      page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
      page.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
      });
      page.on('request', (req) => {
        if (!req.url().startsWith(origin) && !req.url().startsWith('data:') && !req.url().startsWith('blob:')) {
          thirdParty.push(req.url());
        }
      });

      await routeStaticMocks(page);
      await seedRecords(page, seedData);

      await page.addInitScript(
        ({ d, t }) => {
          window.localStorage.setItem('castiron.designDirection', d);
          window.localStorage.setItem('castiron.designTheme', t);
        },
        { d: dir, t: theme },
      );

      // Real app: Today (390x844)
      await page.goto(`${origin}/today`);
      await waitForCatalogReady(page);
      await page.evaluate(() => document.fonts.ready);
      await expect(page.getByText('Upper Push').first()).toBeVisible({ timeout: 15_000 });
      await page.waitForTimeout(250);
      await expectNoAxeViolations(page);
      await page.screenshot({
        path: join(SHOTS_ROOT, dir, `today-${theme}.png`),
        fullPage: false,
      });

      // Real app: Food Diary (390x844)
      await page.goto(`${origin}/food/${today}`);
      await page.evaluate(() => document.fonts.ready);
      await expect(page.getByRole('heading', { level: 1, name: /^Food diary/ })).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.getByRole('heading', { name: /^Breakfast/ })).toBeVisible();
      await page.waitForTimeout(250);
      await expectNoAxeViolations(page);
      await page.screenshot({
        path: join(SHOTS_ROOT, dir, `diary-${theme}.png`),
        fullPage: false,
      });

      // Static Hevy-layout mock: Workout Logger (390x844)
      await page.goto(`${origin}/__directions/logger.html`);
      await page.evaluate(() => document.fonts.ready);
      await expect(page.getByRole('heading', { level: 1, name: 'Upper Push' })).toBeVisible();
      await page.waitForTimeout(150);
      await expectNoAxeViolations(page);
      await page.screenshot({
        path: join(SHOTS_ROOT, dir, `logger-${theme}.png`),
        fullPage: false,
      });

      // Static Hevy-layout mock: Desktop Today (1440x900)
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${origin}/__directions/desktop.html`);
      await page.evaluate(() => document.fonts.ready);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.waitForTimeout(150);
      await expectNoAxeViolations(page);
      await page.screenshot({
        path: join(SHOTS_ROOT, dir, `desktop-${theme}.png`),
        fullPage: false,
      });

      expect(thirdParty, `${dir}/${theme} made third-party requests`).toEqual([]);
      expect(errors, `${dir}/${theme} had console/CSP errors`).toEqual([]);
      await context.close();
    }
  }
});

test('captures graphite-lavender (Kavin pick) in light and dark with axe, CSP, and zero third-party checks', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const origin = baseURL ?? 'http://localhost:4966';
  const today = localDay();
  const seedData = buildSeedData(today);
  const dir = 'graphite-lavender';

  mkdirSync(join(SHOTS_ROOT, dir), { recursive: true });

  for (const theme of THEMES) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      colorScheme: theme,
    });
    const page = await context.newPage();
    const errors: string[] = [];
    const thirdParty: string[] = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });
    page.on('request', (req) => {
      if (
        !req.url().startsWith(origin) &&
        !req.url().startsWith('data:') &&
        !req.url().startsWith('blob:')
      ) {
        thirdParty.push(req.url());
      }
    });

    await routeStaticMocks(page);
    await seedRecords(page, seedData);

    await page.addInitScript(
      ({ d, t }) => {
        window.localStorage.setItem('castiron.designDirection', d);
        window.localStorage.setItem('castiron.designTheme', t);
      },
      { d: dir, t: theme },
    );

    // Real app: Today (390x844)
    await page.goto(`${origin}/today`);
    await waitForCatalogReady(page);
    await page.evaluate(() => document.fonts.ready);
    await expect(page.getByText('Upper Push').first()).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(250);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: join(SHOTS_ROOT, dir, `today-${theme}.png`),
      fullPage: false,
    });

    // Real app: Food Diary (390x844)
    await page.goto(`${origin}/food/${today}`);
    await page.evaluate(() => document.fonts.ready);
    await expect(page.getByRole('heading', { level: 1, name: /^Food diary/ })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole('heading', { name: /^Breakfast/ })).toBeVisible();
    await page.waitForTimeout(250);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: join(SHOTS_ROOT, dir, `diary-${theme}.png`),
      fullPage: false,
    });

    // Static Hevy-layout mock: Workout Logger (390x844)
    await page.goto(`${origin}/__directions/logger.html`);
    await page.evaluate(() => document.fonts.ready);
    await expect(page.getByRole('heading', { level: 1, name: 'Upper Push' })).toBeVisible();
    await page.waitForTimeout(150);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: join(SHOTS_ROOT, dir, `logger-${theme}.png`),
      fullPage: false,
    });

    // Static Hevy-layout mock: Desktop Today (1440x900)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${origin}/__directions/desktop.html`);
    await page.evaluate(() => document.fonts.ready);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForTimeout(150);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: join(SHOTS_ROOT, dir, `desktop-${theme}.png`),
      fullPage: false,
    });

    expect(thirdParty, `${dir}/${theme} made third-party requests`).toEqual([]);
    expect(errors, `${dir}/${theme} had console/CSP errors`).toEqual([]);
    await context.close();
  }
});
