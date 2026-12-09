import { buildSnapshot } from '@castiron/core/nutrition';
import { SETTINGS_DEFAULTS } from '@castiron/core/schema';
import type { Page } from '@playwright/test';
import {
  DEFAULT_GYM_ID,
  FIXTURE_OATS,
  FIXTURE_YOGURT,
  SECTION_IDS,
  atLocalHour,
  defaultTargets,
  localDay,
  makeCheckIn,
  makeCompletedWorkout,
  makeDiaryEntry,
  makeWaterLog,
  makeWeightMetric,
  returningSettings,
  shiftDay,
} from '../support/records';
import type { SeedRecordsInput } from '../support/seed';

export const A11Y_IDS = {
  customFood: '00000000-0000-4000-8000-00000000a401',
  recipe: '00000000-0000-4000-8000-00000000a402',
  savedMeal: '00000000-0000-4000-8000-00000000a403',
  routine: '00000000-0000-4000-8000-00000000a404',
  routineSlot: '00000000-0000-4000-8000-00000000a405',
  program: '00000000-0000-4000-8000-00000000a406',
  activeWorkout: '00000000-0000-4000-8000-00000000a407',
  activeSlot: '00000000-0000-4000-8000-00000000a408',
  activeSlot2: '00000000-0000-4000-8000-00000000a409',
  activeSet1: '00000000-0000-4000-8000-00000000a410',
  activeSet2: '00000000-0000-4000-8000-00000000a411',
  completedWorkout: '00000000-0000-4000-8000-00000000a412',
  missingId: '00000000-0000-4000-8000-00000000a4ff',
  exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
  secondExerciseId: 'fx:Barbell_Squat',
} as const;

/**
 * While a React Aria modal overlay is open, `#root` is marked `inert`, hiding `<main>` and the page `<h1>`
 * from assistive tech (intended WAI-ARIA modal semantics; documented in `e2e/support/test.ts` and `docs/notes/U1.md`).
 */
export const MODAL_AXE_OPTIONS = {
  disableRules: ['landmark-one-main', 'page-has-heading-one'],
} as const;

/**
 * Same modal exemption plus React Aria Autocomplete's listbox, whose searchbox drives options via
 * `aria-activedescendant` (matches `e2e/shell.spec.ts` and `e2e/theme.spec.ts`).
 */
export const PALETTE_AXE_OPTIONS = {
  disableRules: ['landmark-one-main', 'page-has-heading-one', 'scrollable-region-focusable'],
} as const;

/** Multi-route axe timeout per browser (K54: WebKit runs ~3-4x slower under shared server load). */
export function a11yTimeoutMs(browserName: string): number {
  return browserName === 'webkit' ? 240_000 : 90_000;
}

/**
 * Applies light or dark theme cleanly following K55: sets both `emulateMedia({ colorScheme })`
 * AND the stored `castiron.theme` preference + `data-theme` attribute so `theme.ts`'s media listener
 * cannot race back to `'system'`.
 */
export async function applyTheme(
  page: Page,
  theme: 'light' | 'dark',
  options: {
    readonly contrast?: 'more' | 'no-preference';
    readonly forcedColors?: 'active' | 'none';
  } = {},
): Promise<void> {
  await page.emulateMedia({
    colorScheme: theme,
    contrast: options.contrast ?? 'no-preference',
    forcedColors: options.forcedColors ?? 'none',
  });
  const changed = await page.evaluate(
    ({ nextTheme, contrast }) => {
      const prevTheme = document.documentElement.dataset.theme;
      const prevContrast = document.documentElement.dataset.contrast ?? 'no-preference';
      try {
        window.localStorage.setItem('castiron.theme', nextTheme);
      } catch {
        // Storage unavailable on about:blank before first navigation
      }
      document.documentElement.dataset.theme = nextTheme;
      if (contrast === 'more') {
        document.documentElement.dataset.contrast = 'more';
      } else {
        delete document.documentElement.dataset.contrast;
      }
      return prevTheme !== nextTheme || prevContrast !== contrast;
    },
    { nextTheme: theme, contrast: options.contrast ?? 'no-preference' },
  );
  // Wait for CSS custom-property colour transitions (--duration-fast 150ms / --duration-base 200ms)
  // and chart MutationObservers to finish so WebKit axe never samples mid-transition colours.
  await page.evaluate(async (didChange) => {
    const nextFrame = () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          resolve();
        });
      });
    await nextFrame();
    if (!didChange) return;
    await nextFrame();
    const anims =
      typeof document.getAnimations === 'function'
        ? document.getAnimations().filter((a) => {
            const dur = a.effect?.getComputedTiming().duration;
            const iters = a.effect?.getComputedTiming().iterations ?? 1;
            return typeof dur === 'number' && Number.isFinite(dur) && Number.isFinite(iters);
          })
        : [];
    const settleDelay = new Promise<void>((resolve) => {
      window.setTimeout(resolve, 220);
    });
    const animsDone = Promise.allSettled(anims.map((a) => a.finished));
    const cap = new Promise<void>((resolve) => {
      window.setTimeout(resolve, 600);
    });
    await Promise.race([Promise.all([settleDelay, animsDone]), cap]);
    await nextFrame();
  }, changed);
}

/** Ensures a newly created page boots directly in the requested theme before first paint. */
export async function setInitialTheme(
  page: Page,
  theme: 'light' | 'dark',
  options: {
    readonly contrast?: 'more' | 'no-preference';
    readonly forcedColors?: 'active' | 'none';
  } = {},
): Promise<void> {
  await page.emulateMedia({
    colorScheme: theme,
    contrast: options.contrast ?? 'no-preference',
    forcedColors: options.forcedColors ?? 'none',
  });
  await page.addInitScript((nextTheme: string) => {
    try {
      window.localStorage.setItem('castiron.theme', nextTheme);
    } catch {
      // ignore
    }
  }, theme);
}

/**
 * Navigates to `url` and waits for the route's main `<h1>` to become visible so axe and geometry checks
 * measure the settled screen rather than a suspense fallback.
 */
export async function gotoAndWaitForHeading(
  page: Page,
  url: string,
  options: { readonly timeout?: number } = {},
): Promise<void> {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page
    .locator('h1')
    .first()
    .waitFor({ state: 'visible', timeout: options.timeout ?? 20_000 });
}

/**
 * Navigates between Castiron routes via HTML5 History (`pushState` + `popstate`, which TanStack
 * Router's browser history listens to) once the SPA is booted, falling back to `gotoAndWaitForHeading`
 * on the first route of a test. Avoids tearing down and re-booting the entire JS runtime + Dexie on
 * every route in multi-route axe sweeps while still loading every lazy route chunk cleanly.
 */
export async function navigateSpaAndWaitForHeading(
  page: Page,
  url: string,
  options: { readonly timeout?: number } = {},
): Promise<void> {
  const currentUrl = page.url();
  const isBootedSpa =
    currentUrl.startsWith('http') &&
    !currentUrl.includes('/__e2e/') &&
    (await page.locator('main').count()) > 0;
  if (!isBootedSpa) {
    await gotoAndWaitForHeading(page, url, options);
    return;
  }

  const before = await page.evaluate(() => ({
    href: window.location.pathname + window.location.search,
    h1: document.querySelector('h1')?.textContent.trim() ?? '',
  }));

  await page.evaluate((nextUrl) => {
    window.history.pushState(null, '', nextUrl);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, url);

  // Wait up to 15 s for the target pathname, no route-level loading skeleton (`aria-label="Loading ..."`),
  // and a non-empty h1 that stays stable for 300 ms (past TanStack Router's 150 ms `defaultPendingMs`
  // so transient pre-pending headings cannot beat `RoutePending`). Require a changed h1 only for the
  // first 1.5 s so shared-heading hops (`/settings/*`, `/food/library/*`, `?mode=timeline`) settle quickly.
  const targetPathname = url.split('?')[0] ?? url;
  if (before.href !== url) {
    await page
      .waitForFunction(
        ({ prevH1, wantPathname, start }) => {
          type NavStable = { start: number; h1: string; since: number };
          const win = window as unknown as Record<symbol, NavStable | undefined>;
          const key = Symbol.for('castiron.a11y.navStable');
          const pathOk =
            window.location.pathname === wantPathname ||
            (wantPathname === '/settings' && window.location.pathname.startsWith('/settings/'));
          const loading = Boolean(document.querySelector('main [aria-label^="Loading "]'));
          const h1Text = document.querySelector('h1')?.textContent.trim() ?? '';
          const now = Date.now();
          const ready =
            pathOk && !loading && h1Text.length > 0 && (h1Text !== prevH1 || now - start > 1_500);
          if (!ready) {
            win[key] = undefined;
            return false;
          }
          const prev = win[key];
          if (!prev || prev.start !== start || prev.h1 !== h1Text) {
            win[key] = { start, h1: h1Text, since: now };
            return false;
          }
          if (now - prev.since < 300) return false;
          win[key] = undefined;
          return true;
        },
        { prevH1: before.h1, wantPathname: targetPathname, start: Date.now() },
        { timeout: 15_000 },
      )
      .catch(() => {
        // Fallback: lines below still enforce skeleton clearance and a visible h1.
      });
  }

  // Ensure no route-level LoadingSkeleton remains mounted before running axe (bounded to 3 s).
  await page
    .waitForFunction(() => !document.querySelector('main [aria-label^="Loading "]'), undefined, {
      timeout: 3_000,
    })
    .catch(() => undefined);

  await page
    .locator('h1')
    .first()
    .waitFor({ state: 'visible', timeout: options.timeout ?? 20_000 });
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            resolve();
          });
        });
      }),
  );
}

/**
 * Builds a rich, deterministic loaded dataset covering Nutrition, Training, Programs, Body, Progress,
 * Check-in, and Library so every route in `ia.md` §2 renders real populated content and charts.
 */
export function buildLoadedA11yDataset(
  today: string = localDay(),
  options: { readonly includeActiveWorkout?: boolean } = {},
): SeedRecordsInput {
  const includeActiveWorkout = options.includeActiveWorkout ?? true;
  const diaryEntries: Record<string, unknown>[] = [];
  const waterLogs: Record<string, unknown>[] = [];
  const bodyMetrics: Record<string, unknown>[] = [];
  const workouts: Record<string, unknown>[] = [];
  const sets: Record<string, unknown>[] = [];

  // 18 days of nutrition + weigh-ins so adaptive TDEE, weight trend, and diary week strip are populated.
  for (let offset = 17; offset >= 0; offset -= 1) {
    const day = shiftDay(today, -offset);
    diaryEntries.push(
      makeDiaryEntry(FIXTURE_OATS, {
        day,
        grams: 80,
        sectionId: SECTION_IDS.breakfast,
        loggedAt: atLocalHour(day, 8, 15),
      }),
      makeDiaryEntry(FIXTURE_YOGURT, {
        day,
        grams: 200,
        sectionId: SECTION_IDS.lunch,
        loggedAt: atLocalHour(day, 12, 30),
      }),
    );
    if (offset % 2 === 0) {
      waterLogs.push(makeWaterLog(day, 500, { loggedAt: atLocalHour(day, 10, 0) }));
    }
    bodyMetrics.push(
      makeWeightMetric(day, Number((82.4 - offset * 0.03).toFixed(2)), {
        loggedAt: atLocalHour(day, 7, 30),
      }),
    );
  }
  // Add a waist measurement so Body measurements card has populated data.
  bodyMetrics.push({
    id: '00000000-0000-4000-8000-00000000a420',
    kind: 'waist',
    day: today,
    loggedAt: atLocalHour(today, 7, 45),
    measure: { value: 82.5, unit: 'cm' },
    note: 'Morning measurement',
    excludeFromTrend: false,
  });

  // Completed sessions across 5 anchor movement groups + repeated routine sessions for TR-15 & PR-8.
  const completedSpecs: {
    readonly id?: string;
    readonly offset: number;
    readonly name: string;
    readonly exerciseId: string;
    readonly weightKg: number;
    readonly reps: number;
    readonly readiness: number;
    readonly routineId: string | null;
  }[] = [
    {
      offset: 12,
      name: 'Upper A',
      exerciseId: A11Y_IDS.exerciseId,
      weightKg: 80,
      reps: 8,
      readiness: 4,
      routineId: A11Y_IDS.routine,
    },
    {
      offset: 9,
      name: 'Lower A',
      exerciseId: A11Y_IDS.secondExerciseId,
      weightKg: 110,
      reps: 6,
      readiness: 3,
      routineId: null,
    },
    {
      offset: 6,
      name: 'Upper A',
      exerciseId: A11Y_IDS.exerciseId,
      weightKg: 82.5,
      reps: 8,
      readiness: 4,
      routineId: A11Y_IDS.routine,
    },
    {
      offset: 4,
      name: 'Pull A',
      exerciseId: 'fx:Barbell_Deadlift',
      weightKg: 130,
      reps: 5,
      readiness: 5,
      routineId: null,
    },
    {
      id: A11Y_IDS.completedWorkout,
      offset: 2,
      name: 'Upper A',
      exerciseId: A11Y_IDS.exerciseId,
      weightKg: 85,
      reps: 8,
      readiness: 4,
      routineId: A11Y_IDS.routine,
    },
  ];

  for (const spec of completedSpecs) {
    const day = shiftDay(today, -spec.offset);
    const built = makeCompletedWorkout({
      ...(spec.id !== undefined ? { workoutId: spec.id } : {}),
      day,
      name: spec.name,
      routineId: spec.routineId,
      exerciseId: spec.exerciseId,
      weightKg: spec.weightKg,
      reps: spec.reps,
      setCount: 3,
      rir: 2,
      readiness: spec.readiness,
      bodyweightKg: 82,
    });
    workouts.push(built.workout);
    sets.push(...built.sets);
  }

  if (includeActiveWorkout) {
    workouts.push({
      id: A11Y_IDS.activeWorkout,
      day: today,
      startedAt: atLocalHour(today, 9, 0),
      endedAt: null,
      status: 'active',
      name: 'Upper A',
      routineId: A11Y_IDS.routine,
      programId: A11Y_IDS.program,
      programDayIndex: 0,
      isDeload: false,
      notes: 'Focus on controlled tempo',
      readiness: 4,
      bodyweight: { value: 82, unit: 'kg' },
      exercises: [
        {
          key: A11Y_IDS.activeSlot,
          exerciseId: A11Y_IDS.exerciseId,
          supersetGroup: null,
          restSec: 90,
          notes: '',
          target: {
            sets: [
              {
                kind: 'working',
                reps: { min: 8, max: 10 },
                load: { value: 85, unit: 'kg' },
                rir: 2,
                durationSec: null,
                distance: null,
              },
              {
                kind: 'working',
                reps: { min: 8, max: 10 },
                load: { value: 85, unit: 'kg' },
                rir: 2,
                durationSec: null,
                distance: null,
              },
            ],
            suggestion: null,
          },
        },
        {
          key: A11Y_IDS.activeSlot2,
          exerciseId: A11Y_IDS.secondExerciseId,
          supersetGroup: null,
          restSec: 120,
          notes: '',
          target: {
            sets: [
              {
                kind: 'working',
                reps: { min: 6, max: 8 },
                load: { value: 110, unit: 'kg' },
                rir: 2,
                durationSec: null,
                distance: null,
              },
            ],
            suggestion: null,
          },
        },
      ],
      gymAdapt: null,
    });
    sets.push(
      {
        id: A11Y_IDS.activeSet1,
        workoutId: A11Y_IDS.activeWorkout,
        exerciseKey: A11Y_IDS.activeSlot,
        exerciseId: A11Y_IDS.exerciseId,
        order: 1000,
        kind: 'working',
        weight: { value: 85, unit: 'kg' },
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
        id: A11Y_IDS.activeSet2,
        workoutId: A11Y_IDS.activeWorkout,
        exerciseKey: A11Y_IDS.activeSlot,
        exerciseId: A11Y_IDS.exerciseId,
        order: 2000,
        kind: 'working',
        weight: { value: 85, unit: 'kg' },
        reps: 8,
        rir: 2,
        rpe: null,
        durationSec: null,
        distance: null,
        side: null,
        completedAt: atLocalHour(today, 9, 5),
        pain: false,
        note: '',
      },
    );
  }

  const routine = {
    id: A11Y_IDS.routine,
    name: 'Upper A',
    folder: 'Strength',
    notes: 'Primary upper body session',
    archived: false,
    exercises: [
      {
        key: A11Y_IDS.routineSlot,
        exerciseId: A11Y_IDS.exerciseId,
        supersetGroup: null,
        restSec: 120,
        notes: '',
        sets: [
          {
            kind: 'working',
            reps: { min: 8, max: 10 },
            load: { value: 85, unit: 'kg' },
            rir: 2,
            durationSec: null,
            distance: null,
          },
        ],
        progression: { rule: 'double', increment: { value: 2.5, unit: 'kg' } },
      },
      {
        key: '00000000-0000-4000-8000-00000000a415',
        exerciseId: A11Y_IDS.secondExerciseId,
        supersetGroup: null,
        restSec: 150,
        notes: '',
        sets: [
          {
            kind: 'working',
            reps: { min: 6, max: 8 },
            load: { value: 110, unit: 'kg' },
            rir: 2,
            durationSec: null,
            distance: null,
          },
        ],
        progression: { rule: 'double', increment: { value: 2.5, unit: 'kg' } },
      },
    ],
  };

  const program = {
    id: A11Y_IDS.program,
    name: 'Upper / Lower 4-Day',
    templateId: 'upperLower4',
    routineIds: [A11Y_IDS.routine],
    schedule: { type: 'rotation' },
    startDay: shiftDay(today, -21),
    deloadEveryWeeks: 5,
    active: true,
    endedDay: null,
    schemeState: { rotationCursor: 0 },
  };

  const customFood = {
    id: A11Y_IDS.customFood,
    name: 'House Protein Shake',
    brand: 'Castiron Kitchen',
    barcode: null,
    per: {
      amount: 100,
      unit: 'g',
      nutrients: {
        energyKcal: 120,
        proteinG: 24,
        carbsG: 3,
        fatG: 1.5,
        fiberG: 1,
      },
    },
    gPerMl: null,
    portions: [{ label: '1 scoop (30 g)', amount: 30 }],
    category: '',
    notes: '',
    archived: false,
  };

  const oats100 = buildSnapshot(FIXTURE_OATS, { qty: 100, unit: 'g', portionLabel: null });
  const oats80 = buildSnapshot(FIXTURE_OATS, { qty: 80, unit: 'g', portionLabel: null });
  const yogurt200 = buildSnapshot(FIXTURE_YOGURT, { qty: 200, unit: 'g', portionLabel: null });
  const yogurt150 = buildSnapshot(FIXTURE_YOGURT, { qty: 150, unit: 'g', portionLabel: null });
  if (!oats100 || !oats80 || !yogurt200 || !yogurt150) {
    throw new Error('Failed to build fixture food snapshots');
  }

  const recipe = {
    id: A11Y_IDS.recipe,
    name: 'Overnight Protein Oats',
    servings: 2,
    cookedWeightG: 460,
    notes: 'Mix and chill overnight',
    archived: false,
    ingredients: [
      { id: '00000000-0000-4000-8000-00000000a431', ...oats100 },
      { id: '00000000-0000-4000-8000-00000000a432', ...yogurt200 },
    ],
  };

  const savedMeal = {
    id: A11Y_IDS.savedMeal,
    name: 'Standard Breakfast',
    sectionHint: SECTION_IDS.breakfast,
    archived: false,
    items: [
      { id: '00000000-0000-4000-8000-00000000a433', ...oats80 },
      { id: '00000000-0000-4000-8000-00000000a434', ...yogurt150 },
    ],
  };

  return {
    settings: [
      returningSettings({
        profile: {
          equationSex: 'male',
          birthYearMonth: '1992-06',
          heightCm: 178,
          activityPal: 1.55,
          lifeStage: 'none',
        },
        training: {
          ...SETTINGS_DEFAULTS.training,
          sound: false,
          haptics: false,
          readinessPrompt: true,
        },
        gyms: {
          activeId: DEFAULT_GYM_ID,
          list: [
            {
              id: DEFAULT_GYM_ID,
              name: 'Home Gym',
              equipment: ['barbell', 'dumbbell', 'cable', 'machine'],
              apparatus: ['rack', 'bench', 'pullUpBar', 'dipBars'],
            },
          ],
        },
      }),
    ],
    targets: [defaultTargets()],
    checkIns: [makeCheckIn(shiftDay(today, -21), 2350, { proteinG: 165, fatG: 70 })],
    diaryEntries,
    waterLogs,
    bodyMetrics,
    workouts,
    sets,
    routines: [routine],
    programs: [program],
    customFoods: [customFood],
    recipes: [recipe],
    savedMeals: [savedMeal],
  };
}

export interface RgbColor {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
}

/** Parses `rgb(...)`, `rgba(...)`, or `#rrggbb` into normalized 0..255 channels. */
export function parseCssColor(raw: string): RgbColor | null {
  const trimmed = raw.trim();
  const hex = /^#([0-9a-f]{6})$/i.exec(trimmed);
  if (hex?.[1]) {
    const num = Number.parseInt(hex[1], 16);
    return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255, a: 1 };
  }
  const rgb =
    /^rgba?\(\s*([0-9.]+)\s*[,\s]\s*([0-9.]+)\s*[,\s]\s*([0-9.]+)(?:\s*[,/]\s*([0-9.]+))?\s*\)$/i.exec(
      trimmed,
    );
  if (!rgb) return null;
  return {
    r: Number(rgb[1]),
    g: Number(rgb[2]),
    b: Number(rgb[3]),
    a: rgb[4] !== undefined ? Number(rgb[4]) : 1,
  };
}

/** Composites `fg` over opaque `bg`. */
export function compositeOver(fg: RgbColor, bg: RgbColor): RgbColor {
  const a = Math.max(0, Math.min(1, fg.a));
  return {
    r: fg.r * a + bg.r * (1 - a),
    g: fg.g * a + bg.g * (1 - a),
    b: fg.b * a + bg.b * (1 - a),
    a: 1,
  };
}

function srgbToLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(color: RgbColor): number {
  return (
    0.2126 * srgbToLinear(color.r) + 0.7152 * srgbToLinear(color.g) + 0.0722 * srgbToLinear(color.b)
  );
}

/** WCAG 2.2 contrast ratio between two colors (compositing semi-transparent foreground over background). */
export function contrastRatio(fg: RgbColor, bg: RgbColor): number {
  const effectiveFg = fg.a < 1 ? compositeOver(fg, bg) : fg;
  const l1 = relativeLuminance(effectiveFg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}
