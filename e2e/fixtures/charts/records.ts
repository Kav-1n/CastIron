import type { Page, TestInfo } from '@playwright/test';
import {
  DEFAULT_SECTION_IDS,
  SETTINGS_DEFAULTS,
  SINGLETON_IDS,
  TARGETS_DEFAULTS,
} from '@castiron/core/schema';

export const BENCH_ID = 'fx:Barbell_Bench_Press_-_Medium_Grip';

let counter = 0;

export function uuid(): string {
  counter += 1;
  return `00000000-0000-4000-8000-${(0xc10000 + counter).toString(16).padStart(12, '0')}`;
}

export function dayOffset(offset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function localMillis(dayText: string, hour: number, minute = 0): number {
  const [y, m, d] = dayText.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d, hour, minute).getTime();
}

export function settingsRow(
  opts: {
    readonly numbersLight?: boolean;
    readonly readinessPrompt?: boolean;
    readonly sex?: 'male' | 'female' | null;
  } = {},
) {
  const base = structuredClone(SETTINGS_DEFAULTS);
  return {
    id: SINGLETON_IDS.settings,
    ...base,
    onboardingCompletedAt: Date.parse('2026-11-01T12:00:00Z'),
    wellbeing: {
      ...base.wellbeing,
      numbersLight: opts.numbersLight ?? false,
    },
    profile: {
      ...base.profile,
      equationSex: opts.sex === undefined ? 'male' : opts.sex,
    },
    training: {
      ...base.training,
      readinessPrompt: opts.readinessPrompt ?? false,
    },
  };
}

export function manualTargetsRecords(energyKcal: number, proteinG: number) {
  const baseTargets = structuredClone(TARGETS_DEFAULTS);
  return {
    targets: [
      {
        id: SINGLETON_IDS.targets,
        ...baseTargets,
        mode: 'manual',
        goal: 'maintain',
      },
    ],
    checkIns: [
      {
        id: uuid(),
        effectiveFrom: dayOffset(-30),
        kind: 'manual',
        goal: 'maintain',
        targets: { energyKcal, proteinG, carbsG: 220, fatG: 70, fiberG: 30 },
        tdee: null,
        inputs: { ruleVersion: 1 },
        note: '',
      },
    ],
  };
}

export function makeDiaryEntry(opts: {
  readonly day: string;
  readonly name: string;
  readonly kcal: number | null;
  readonly proteinG: number;
  readonly hour?: number;
}) {
  const totals: Record<string, number> = {
    proteinG: opts.proteinG,
    carbsG: 40,
    fatG: 12,
    fiberG: 6,
  };
  if (opts.kcal !== null) totals['energyKcal'] = opts.kcal;
  return {
    id: uuid(),
    day: opts.day,
    loggedAt: localMillis(opts.day, opts.hour ?? 12, 0),
    sectionId: DEFAULT_SECTION_IDS.lunch,
    foodKey: `usda:${String(170000 + ++counter)}`,
    source: 'usda',
    name: opts.name,
    brand: null,
    qty: 100,
    unit: 'g',
    portionLabel: null,
    per: { amount: 100, unit: 'g', nutrients: totals },
    resolvedQty: 100,
    portions: [],
    totals,
    flags: { derivedEnergy: false, checkLabel: false, estimated: false },
    note: '',
  };
}

export function makeWorkoutWithBench(opts: {
  readonly day: string;
  readonly name: string;
  readonly status: 'completed' | 'active';
  readonly durationMin: number;
  readonly loadKg: number;
  readonly reps: number;
  readonly routineId?: string | null;
  readonly readiness?: number | null;
  readonly isDeload?: boolean;
}) {
  const workoutId = uuid();
  const exerciseKey = uuid();
  const startedAt =
    opts.status === 'active' ? Date.now() - opts.durationMin * 60_000 : localMillis(opts.day, 9, 0);
  const endedAt = opts.status === 'completed' ? startedAt + opts.durationMin * 60_000 : null;

  const workout = {
    id: workoutId,
    day: opts.day,
    startedAt,
    endedAt,
    status: opts.status,
    name: opts.name,
    routineId: opts.routineId ?? null,
    programId: null,
    programDayIndex: null,
    isDeload: opts.isDeload ?? false,
    notes: '',
    readiness: opts.readiness ?? null,
    bodyweight: { value: 80, unit: 'kg' },
    exercises: [
      {
        key: exerciseKey,
        exerciseId: BENCH_ID,
        supersetGroup: null,
        restSec: 120,
        notes: '',
        target: { sets: [], suggestion: null },
      },
    ],
    gymAdapt: null,
  };

  const set = {
    id: uuid(),
    workoutId,
    exerciseKey,
    exerciseId: BENCH_ID,
    order: 1000,
    kind: 'working',
    weight: { value: opts.loadKg, unit: 'kg' },
    reps: opts.reps,
    rir: 2,
    rpe: null,
    durationSec: null,
    distance: null,
    side: null,
    completedAt: startedAt + 15 * 60_000,
    pain: false,
    note: '',
  };

  return { workoutId, workout, set };
}

/**
 * Saves screenshots to `.shots/CH-1/<name>-<width>x<height>.png` (Chromium only to avoid
 * WebKit's Playwright `<style>` injection tripping strict `style-src 'self'` CSP).
 */
export async function shot(page: Page, info: TestInfo, name: string): Promise<void> {
  if (!info.project.name.includes('chromium')) return;
  const size = page.viewportSize();
  const dims = size ? `${String(size.width)}x${String(size.height)}` : 'default';
  await page.screenshot({
    path: `.shots/CH-1/${name}-${dims}.png`,
    caret: 'initial',
    animations: 'allow',
  });
}

export const VIEWPORTS = [
  { name: '390x844', width: 390, height: 844 },
  { name: '1440x900', width: 1440, height: 900 },
] as const;
