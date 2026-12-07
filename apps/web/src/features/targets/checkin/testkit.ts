/**
 * Test helpers for the check-in tests: a fresh fake-IndexedDB database, a profile, weigh-ins, a diary and check-in
 * records, and the 21-day vector of the core `adaptiveTdee` test. Only the tests import this file.
 */
import { SINGLETON_IDS } from '@castiron/core/schema';
import type { LifeStage } from '@castiron/core/nutrition';
import { deleteDatabase, ensureMeta, getSettings, getTargets, openDb, put, putMany } from '@/db';
import { addDays, todayDay } from '@/lib/dates';

export async function freshDatabase(): Promise<void> {
  await deleteDatabase();
  await openDb();
  await ensureMeta();
}

export interface ProfileOptions {
  readonly sex?: 'male' | 'female';
  readonly age?: number;
  readonly heightCm?: number;
  readonly pal?: number;
  readonly lifeStage?: LifeStage;
  readonly numbersLight?: boolean;
  readonly energy?: 'kcal' | 'kJ';
  readonly birthYearMonth?: string;
}

/** A complete profile (the vector's: male, 30 y, 180 cm, PAL 1.55) plus the Numbers-light and unit settings. */
export async function seedProfile(options: ProfileOptions = {}): Promise<void> {
  const settings = await getSettings();
  const year = Number(todayDay().slice(0, 4));
  await put('settings', {
    ...settings,
    profile: {
      ...settings.profile,
      equationSex: options.sex ?? 'male',
      birthYearMonth: options.birthYearMonth ?? `${year - (options.age ?? 30)}-01`,
      heightCm: options.heightCm ?? 180,
      activityPal: options.pal ?? 1.55,
      lifeStage: options.lifeStage ?? 'none',
    },
    units: { ...settings.units, energy: options.energy ?? settings.units.energy },
    wellbeing: { ...settings.wellbeing, numbersLight: options.numbersLight ?? false },
  } as never);
}

export async function seedTargets(patch: Record<string, unknown>): Promise<void> {
  const current = await getTargets();
  await put('targets', { ...current, ...patch, id: SINGLETON_IDS.targets });
}

/** Turns the training-day shift on and adds a program that trains on `days` (Sunday = 0), so day targets shift. */
export async function seedTrainingShift(days: readonly number[]): Promise<void> {
  await seedTargets({ trainingDayShift: { enabled: true, pct: 10 } });
  await put('programs', {
    id: crypto.randomUUID(),
    name: 'Upper/lower',
    templateId: null,
    routineIds: [],
    schedule: { type: 'weekdays', days: [...days] },
    startDay: '2020-01-01',
    deloadEveryWeeks: null,
    active: true,
    endedDay: null,
    schemeState: {},
  } as never);
}

export async function seedWeight(day: string, kg: number): Promise<void> {
  await put('bodyMetrics', {
    id: crypto.randomUUID(),
    kind: 'weight',
    day,
    loggedAt: Date.parse(`${day}T07:00:00Z`),
    measure: { value: kg, unit: 'kg' },
    note: '',
    excludeFromTrend: false,
  } as never);
}

export async function seedIntake(day: string, energyKcal: number): Promise<void> {
  await put('diaryEntries', {
    id: crypto.randomUUID(),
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
    totals: { energyKcal },
    day,
    loggedAt: Date.parse(`${day}T12:00:00Z`),
    sectionId: null,
    group: null,
    note: '',
    flags: { checkLabel: false, estimated: false },
  } as never);
}

export async function seedDayStatus(day: string, complete: boolean): Promise<void> {
  await put('dayStatus', { id: crypto.randomUUID(), day, complete, note: '' });
}

export interface CheckInSeed {
  readonly effectiveFrom: string;
  readonly kind?: 'initial' | 'adaptive' | 'static' | 'manual' | 'goalChange';
  readonly goal?: 'lose' | 'maintain' | 'gain';
  readonly energyKcal?: number;
  readonly proteinG?: number;
  readonly fatG?: number;
  readonly carbsG?: number;
  readonly fiberG?: number;
  readonly tdee?: { estimateKcal: number; sdKcal: number; source: 'adaptive' | 'formula' } | null;
  readonly inputs?: Record<string, unknown>;
  readonly note?: string;
}

/** A check-in record; returns its id. */
export async function seedCheckIn(seed: CheckInSeed): Promise<string> {
  const id = crypto.randomUUID();
  await put('checkIns', {
    id,
    effectiveFrom: seed.effectiveFrom,
    kind: seed.kind ?? 'adaptive',
    goal: seed.goal ?? 'maintain',
    targets: {
      energyKcal: seed.energyKcal ?? 2400,
      proteinG: seed.proteinG ?? 150,
      fatG: seed.fatG ?? 80,
      carbsG: seed.carbsG ?? 270,
      fiberG: seed.fiberG ?? 34,
    },
    tdee:
      seed.tdee === undefined ? { estimateKcal: 2400, sdKcal: 90, source: 'adaptive' } : seed.tdee,
    inputs: { ruleVersion: 1, ...seed.inputs },
    note: seed.note ?? '',
  } as never);
  return id;
}

/** Weights (kg; `null` = no weigh-in) of the vector in `packages/core/src/nutrition/targets.test.ts`. */
export const VECTOR_WEIGHTS: readonly (number | null)[] = [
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
/** Calories (`null` = nothing logged) of the vector; day 10 (950) is flagged incomplete. */
export const VECTOR_KCAL: readonly (number | null)[] = [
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
export const VECTOR_INCOMPLETE_INDEX = 9;

/** `days` days of weigh-ins and diary entries ending on `today` (a slow drift down, 2,100–2,500 kcal), in few writes. */
export async function seedHistory(today: string, days: number): Promise<void> {
  await seedProfile();
  const ops: Parameters<typeof putMany>[0][number][] = [];
  for (let i = 0; i < days; i += 1) {
    const day = addDays(today, i - (days - 1));
    ops.push({
      op: 'put',
      table: 'bodyMetrics',
      record: {
        id: crypto.randomUUID(),
        kind: 'weight',
        day,
        loggedAt: Date.parse(`${day}T07:00:00Z`),
        measure: { value: 90 - i * 0.02 + (i % 3) * 0.2, unit: 'kg' },
        note: '',
        excludeFromTrend: false,
      },
    } as never);
    ops.push({
      op: 'put',
      table: 'diaryEntries',
      record: {
        id: crypto.randomUUID(),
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
        totals: { energyKcal: 2100 + (i % 5) * 100 },
        day,
        loggedAt: Date.parse(`${day}T12:00:00Z`),
        sectionId: null,
        group: null,
        note: '',
        flags: { checkLabel: false, estimated: false },
      },
    } as never);
  }
  for (let start = 0; start < ops.length; start += 200)
    await putMany(ops.slice(start, start + 200));
}

/** Seeds the 21-day vector ending on `today` (index 20), with the profile of the vector. */
export async function seedVector(today: string = todayDay()): Promise<void> {
  await seedProfile();
  for (let i = 0; i < 21; i += 1) {
    const day = addDays(today, i - 20);
    const kg = VECTOR_WEIGHTS[i];
    const kcal = VECTOR_KCAL[i];
    if (kg !== null && kg !== undefined) await seedWeight(day, kg);
    if (kcal !== null && kcal !== undefined) await seedIntake(day, kcal);
    if (i === VECTOR_INCOMPLETE_INDEX) await seedDayStatus(day, false);
  }
}
