import type { Page } from '@playwright/test';
import type { SeedRecordsInput } from '../../support/seed';

/**
 * Seed data for the weekly check-in specs (B7c). Everything is built relative to today's local day, so the specs
 * pass on any date. Records have no envelopes: `seedRecords` stamps them.
 */
export const SETTINGS_ID = '00000000-0000-4000-8000-000000000001';
export const TARGETS_ID = '00000000-0000-4000-8000-000000000002';

type Row = Record<string, unknown>;

/** The local calendar day, as the app writes it (`YYYY-MM-DD`). */
export function localDay(offsetDays = 0): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The weekday of today (Sunday = 0), as the targets record stores `checkInWeekday`. */
export function todayWeekday(): number {
  return new Date().getDay();
}

/** A birth month that makes the user `ageYears` years old in every month of the year. */
export function birthMonth(ageYears: number): string {
  return `${String(new Date().getFullYear() - ageYears)}-01`;
}

/** Weights (kg; `null` = no weigh-in) of the 21-day vector in `packages/core/src/nutrition/targets.test.ts`. */
const VECTOR_WEIGHTS: readonly (number | null)[] = [
  90,
  90.3,
  89.7,
  89.9,
  89.2,
  90,
  null,
  89.4,
  89.9,
  89.1,
  89.5,
  88.8,
  89.3,
  null,
  null,
  89,
  89.3,
  88.5,
  88.8,
  null,
  88.8,
];
/** Calories (`null` = nothing logged) of the vector; day index 9 (950) is flagged incomplete. */
const VECTOR_KCAL: readonly (number | null)[] = [
  2250,
  2180,
  2320,
  2100,
  2400,
  null,
  2050,
  2280,
  2200,
  950,
  2350,
  2150,
  null,
  null,
  2300,
  2120,
  2260,
  2400,
  2180,
  2210,
  2290,
];

export function weighIn(day: string, kg: number): Row {
  return {
    id: crypto.randomUUID(),
    kind: 'weight',
    day,
    loggedAt: Date.now(),
    measure: { value: kg, unit: 'kg' },
    note: '',
    excludeFromTrend: false,
  };
}

/** A quick-add diary entry for one day. */
export function quickAdd(day: string, kcal: number): Row {
  return {
    id: crypto.randomUUID(),
    day,
    loggedAt: Date.now(),
    sectionId: null,
    group: null,
    note: '',
    flags: { checkLabel: false, estimated: false },
    foodKey: null,
    source: 'quick',
    name: 'Quick add',
    brand: null,
    qty: 1,
    unit: 'serving',
    portionLabel: null,
    per: null,
    resolvedQty: null,
    portions: [],
    totals: { energyKcal: kcal },
  };
}

export interface CheckInRow {
  readonly effectiveFrom: string;
  readonly kind?: 'initial' | 'adaptive' | 'static' | 'manual' | 'goalChange';
  readonly goal?: 'lose' | 'maintain' | 'gain';
  readonly energyKcal?: number;
  readonly tdee?: { estimateKcal: number; sdKcal: number; source: 'adaptive' | 'formula' } | null;
  readonly inputs?: Row;
  readonly note?: string;
}

/** A check-in record, with macros that fit its energy. */
export function checkInRow(seed: CheckInRow): Row {
  const energyKcal = seed.energyKcal ?? 2500;
  return {
    id: crypto.randomUUID(),
    effectiveFrom: seed.effectiveFrom,
    kind: seed.kind ?? 'adaptive',
    goal: seed.goal ?? 'maintain',
    targets: {
      energyKcal,
      proteinG: Math.round((energyKcal * 0.25) / 4),
      fatG: Math.round((energyKcal * 0.3) / 9),
      carbsG: Math.round((energyKcal * 0.45) / 4),
      fiberG: Math.round((energyKcal / 1000) * 14),
    },
    tdee:
      seed.tdee === undefined ? { estimateKcal: 2500, sdKcal: 150, source: 'formula' } : seed.tdee,
    inputs: { ruleVersion: 1, ...seed.inputs },
    note: seed.note ?? '',
  };
}

export interface UserOptions {
  readonly sex?: 'male' | 'female';
  readonly age?: number;
  readonly heightCm?: number;
  readonly lifeStage?: 'none' | 'pregnancyT2' | 'lactation0to6';
  readonly numbersLight?: boolean;
  readonly targets?: Row;
}

/** A returning user with a complete profile (the vector's: male, 30 y, 180 cm, PAL 1.55) and the targets row. */
export function returningUser(
  options: UserOptions = {},
  extra: SeedRecordsInput = {},
): SeedRecordsInput {
  return {
    settings: [
      {
        id: SETTINGS_ID,
        onboardingCompletedAt: Date.UTC(2026, 11, 1, 12),
        profile: {
          equationSex: options.sex ?? 'male',
          birthYearMonth: birthMonth(options.age ?? 30),
          heightCm: options.heightCm ?? 180,
          activityPal: 1.55,
          lifeStage: options.lifeStage ?? 'none',
        },
        ...(options.numbersLight === true ? { wellbeing: { numbersLight: true } } : {}),
      },
    ],
    targets: [{ id: TARGETS_ID, mode: 'adaptive', ...options.targets }],
    ...extra,
  };
}

/** The 21-day vector ending today: weigh-ins, diary entries and the one incomplete day. */
export function vectorRecords(): SeedRecordsInput {
  const bodyMetrics: Row[] = [];
  const diaryEntries: Row[] = [];
  const dayStatus: Row[] = [];
  for (let i = 0; i < 21; i += 1) {
    const day = localDay(i - 20);
    const kg = VECTOR_WEIGHTS[i];
    const kcal = VECTOR_KCAL[i];
    if (kg !== null && kg !== undefined) bodyMetrics.push(weighIn(day, kg));
    if (kcal !== null && kcal !== undefined) diaryEntries.push(quickAdd(day, kcal));
    if (i === 9) dayStatus.push({ id: crypto.randomUUID(), day, complete: false, note: '' });
  }
  return { bodyMetrics, diaryEntries, dayStatus };
}

/**
 * The seeded ready state (TG-2, TG-3): the vector plus a formula check-in 20 days ago at 2,500 kcal, so a new
 * adaptive check-in is due and its proposal differs from the current targets.
 */
export function readyUser(
  options: UserOptions = {},
  extra: SeedRecordsInput = {},
): SeedRecordsInput {
  return returningUser(options, {
    ...vectorRecords(),
    checkIns: [
      checkInRow({
        effectiveFrom: localDay(-20),
        kind: 'initial',
        energyKcal: 2500,
        tdee: { estimateKcal: 2500, sdKcal: 150, source: 'formula' },
      }),
    ],
    ...extra,
  });
}

/** Nine days of data with six weigh-ins: a proposal exists, but the adaptive estimate is still warming up. */
export function warmUpUser(options: UserOptions = {}): SeedRecordsInput {
  const bodyMetrics: Row[] = [];
  const diaryEntries: Row[] = [];
  for (let offset = -8; offset <= 0; offset += 1) {
    const day = localDay(offset);
    if (offset % 3 !== 0 || offset === 0) bodyMetrics.push(weighIn(day, 90 - offset * 0.05));
    diaryEntries.push(quickAdd(day, 2200));
  }
  return returningUser(options, {
    bodyMetrics,
    diaryEntries,
    checkIns: [checkInRow({ effectiveFrom: localDay(-8), kind: 'initial' })],
  });
}

/** Fourteen weekly check-ins in a deficit (2,000 kcal against an expenditure of 2,500), so a maintenance break is due. */
export function deficitUser(): SeedRecordsInput {
  const checkIns: Row[] = [];
  for (let weeks = 14; weeks >= 1; weeks -= 1) {
    checkIns.push(
      checkInRow({
        effectiveFrom: localDay(-weeks * 7 - (weeks === 1 ? 1 : 0)),
        kind: weeks === 14 ? 'initial' : 'adaptive',
        goal: 'lose',
        energyKcal: 2000,
        tdee: { estimateKcal: 2500, sdKcal: 100, source: 'adaptive' },
      }),
    );
  }
  return returningUser(
    { targets: { goal: 'lose', checkInWeekday: todayWeekday() } },
    { ...vectorRecords(), checkIns },
  );
}

/** A real drop: about 2,200 kcal days, then three weeks at 800 kcal, so the 7-day average sits under the floor. */
export function lowIntakeDiary(): readonly Row[] {
  const entries: Row[] = [];
  for (let offset = -40; offset <= -23; offset += 1) entries.push(quickAdd(localDay(offset), 2200));
  for (let offset = -22; offset <= 0; offset += 1) entries.push(quickAdd(localDay(offset), 800));
  return entries;
}

/** Reads every row of one IndexedDB store, through the platform API so the spec needs no app imports. */
export async function readTable(page: Page, table: string): Promise<Row[]> {
  return page.evaluate<Row[], string>(
    (name) =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('castiron');
        open.onerror = () => {
          reject(new Error('open failed'));
        };
        open.onsuccess = () => {
          const db = open.result;
          const request = db.transaction(name).objectStore(name).getAll();
          request.onsuccess = () => {
            db.close();
            resolve(request.result as Row[]);
          };
          request.onerror = () => {
            reject(new Error('read failed'));
          };
        };
      }),
    table,
  );
}

/**
 * Saves PNGs of the page to `.shots/B7c/<name>-390.png` and `-1440.png` (gitignored). Only Chromium takes them:
 * WebKit's screenshot injects an inline style that the app's strict CSP blocks and the console guard reports (the
 * same reason as in body-measure.spec.ts). The images are review evidence only.
 */
export async function shot(page: Page, name: string): Promise<void> {
  if (page.context().browser()?.browserType().name() !== 'chromium') return;
  const original = page.viewportSize();
  for (const size of [
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(size);
    await page.screenshot({
      path: `.shots/B7c/${name}-${String(size.width)}.png`,
      fullPage: true,
    });
  }
  if (original !== null) await page.setViewportSize(original);
}
/** The live rows of one store: a removed record stays behind as a tombstone (`deleted: true`). */
export async function liveRows(page: Page, table: string): Promise<Row[]> {
  return (await readTable(page, table)).filter((row) => row.deleted !== true);
}
