/**
 * A deterministic heavy profile for query-budget tests (ARCHITECTURE §16; B4a deliverable 14, reused by Q4).
 *
 * At `scale: 1` it writes two years of use ending on `endDay`: about 15,000 diary entries, 20,000 sets in about 420
 * workouts, a weigh-in most days, weekly waist measurements, water logs, a few day-status overrides and a settings
 * row. The same options always produce the same records (ids included): randomness comes from a seeded mulberry32
 * generator, never `Math.random`, and no record depends on the wall clock.
 *
 * Records are built with core `stamp` (so they carry real envelopes), validated with `parseRecord`, and bulk-written
 * in a few large transactions, bypassing the per-write outbox and broadcast work of `write.ts`. `meta.clock` is moved
 * past the seeded stamps and every seeded table's version is bumped once.
 *
 * Test-only. Never imported by production code.
 */
import {
  addDays,
  DEFAULT_SECTION_IDS,
  diffDays,
  parseRecord,
  SETTINGS_DEFAULTS,
  SINGLETON_IDS,
  type Envelope,
  type Hlc,
  type TableName,
} from '@castiron/core/schema';
import { initialClock, stamp, type StampInput } from '@castiron/core/sync';
import { bumpTableVersions, getMeta, setMeta } from '../meta.ts';
import { ensureMeta, getDb } from '../open.ts';
import type { CastironDb } from '../schema.ts';

export interface SeedOptions {
  /** PRNG seed. Default 1. */
  readonly seed?: number;
  /** Multiplies the number of days (1 = two years). Default 1. */
  readonly scale?: number;
  /** The last seeded day. Default `2026-12-06`; pass today for "last 7 days" queries. */
  readonly endDay?: string;
  /** Zod-validate every record before writing (slower). Default true. */
  readonly validate?: boolean;
}

export interface SeedResult {
  readonly from: string;
  readonly to: string;
  readonly counts: Readonly<Partial<Record<TableName, number>>>;
  /** Some ids, for the query-budget test. */
  readonly sample: {
    readonly workoutId: string;
    readonly exerciseId: string;
    readonly day: string;
  };
}

/** mulberry32: a small, fast, seeded 32-bit PRNG (public domain). Returns floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A UUIDv4-shaped id from the PRNG. */
function uuid(rand: () => number): string {
  const hex: string[] = [];
  for (let i = 0; i < 32; i++) hex.push(Math.floor(rand() * 16).toString(16));
  hex[12] = '4';
  hex[16] = (8 + Math.floor(rand() * 4)).toString(16);
  const s = hex.join('');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

const EXERCISES = [
  'fx:Barbell_Squat',
  'fx:Barbell_Bench_Press_-_Medium_Grip',
  'fx:Barbell_Deadlift',
  'fx:Standing_Military_Press',
  'fx:Pullups',
  'fx:Bent_Over_Barbell_Row',
  'fx:Dumbbell_Bicep_Curl',
  'fx:Triceps_Pushdown',
  'fx:Leg_Press',
  'fx:Romanian_Deadlift',
  'fx:Lat_Pulldown',
  'fx:Incline_Dumbbell_Press',
] as const;

const FOODS = [
  { key: 'usda:171705', name: 'Chicken breast, roasted', kcal: 165, p: 31, c: 0, f: 3.6 },
  { key: 'usda:168880', name: 'Rice, white, cooked', kcal: 130, p: 2.7, c: 28, f: 0.3 },
  { key: 'usda:173944', name: 'Banana, raw', kcal: 89, p: 1.1, c: 23, f: 0.3 },
  { key: 'usda:171287', name: 'Egg, whole, cooked', kcal: 155, p: 13, c: 1.1, f: 11 },
  { key: 'usda:170567', name: 'Oats', kcal: 389, p: 17, c: 66, f: 7 },
  { key: 'usda:171265', name: 'Milk, 2%', kcal: 50, p: 3.3, c: 4.8, f: 2 },
  { key: 'usda:169124', name: 'Broccoli, cooked', kcal: 35, p: 2.4, c: 7.2, f: 0.4 },
  { key: 'usda:175167', name: 'Salmon, cooked', kcal: 206, p: 22, c: 0, f: 12 },
] as const;

/** The default diary sections, so the seeded entries land in real sections. */
const SECTIONS = [
  DEFAULT_SECTION_IDS.breakfast,
  DEFAULT_SECTION_IDS.lunch,
  DEFAULT_SECTION_IDS.dinner,
  DEFAULT_SECTION_IDS.snacks,
] as const;

const BATCH = 2000;

function dayStart(day: string): number {
  return Date.parse(`${day}T00:00:00Z`);
}

function r2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Seeds the heavy profile into `db` (which should be empty: existing records with other ids are kept). Resolves
 * with the seeded range, counts and sample ids.
 */
export async function seedHeavyProfile(
  options: SeedOptions = {},
  db: CastironDb = getDb(),
): Promise<SeedResult> {
  const rand = mulberry32(options.seed ?? 1);
  const scale = options.scale ?? 1;
  const validate = options.validate ?? true;
  const to = options.endDay ?? '2026-12-06';
  const days = Math.max(1, Math.round(730 * scale));
  const from = addDays(to, -(days - 1));

  const { nodeId } = await ensureMeta(db);
  let clock: Hlc = (await getMeta(db, 'clock')) ?? initialClock(nodeId);
  const records = new Map<TableName, Envelope[]>();

  const add = (table: TableName, input: Record<string, unknown>, now: number): void => {
    const result = stamp(table, null, input as unknown as StampInput, clock, nodeId, now);
    clock = result.clock;
    let record = result.record as unknown as Envelope;
    if (validate) {
      const parsed = parseRecord(table, record);
      if (!parsed.ok) throw parsed.error;
      record = parsed.record;
    }
    let list = records.get(table);
    if (list === undefined) {
      list = [];
      records.set(table, list);
    }
    list.push(record);
  };

  const startMs = dayStart(from);
  add(
    'settings',
    {
      id: SINGLETON_IDS.settings,
      ...structuredClone(SETTINGS_DEFAULTS),
      units: { mass: 'kg', length: 'cm', volume: 'ml', energy: 'kcal' },
    },
    startMs,
  );

  let sampleWorkout = '';
  let weight = 82;
  for (let i = 0; i < days; i++) {
    const day = addDays(from, i);
    const base = dayStart(day);

    // Diary: 17–24 entries a day across four sections.
    const entries = 17 + Math.floor(rand() * 8);
    for (let e = 0; e < entries; e++) {
      const food = FOODS[Math.floor(rand() * FOODS.length)] ?? FOODS[0];
      const grams = 50 + Math.floor(rand() * 250);
      const k = grams / 100;
      const section = SECTIONS[Math.min(3, Math.floor((e / entries) * 4))] ?? SECTIONS[0];
      const loggedAt = base + 6 * 3_600_000 + Math.floor((e / entries) * 15 * 3_600_000);
      add(
        'diaryEntries',
        {
          id: uuid(rand),
          foodKey: food.key,
          source: 'usda',
          name: food.name,
          brand: null,
          qty: grams,
          unit: 'g',
          portionLabel: null,
          per: {
            amount: 100,
            unit: 'g',
            nutrients: { energyKcal: food.kcal, proteinG: food.p, carbsG: food.c, fatG: food.f },
          },
          resolvedQty: grams,
          portions: [],
          totals: {
            energyKcal: r2(food.kcal * k),
            proteinG: r2(food.p * k),
            carbsG: r2(food.c * k),
            fatG: r2(food.f * k),
          },
          day,
          loggedAt,
          sectionId: section,
          group: null,
          note: '',
          flags: { checkLabel: false, estimated: false },
        },
        loggedAt,
      );
    }

    // Water: three logs a day.
    for (let w = 0; w < 3; w++) {
      const loggedAt = base + (9 + w * 4) * 3_600_000;
      add(
        'waterLogs',
        { id: uuid(rand), day, loggedAt, amount: { value: 500, unit: 'ml' } },
        loggedAt,
      );
    }

    // Weigh-in most days; waist weekly.
    weight += (rand() - 0.52) * 0.3;
    if (rand() < 0.9) {
      const loggedAt = base + 7 * 3_600_000;
      add(
        'bodyMetrics',
        {
          id: uuid(rand),
          kind: 'weight',
          day,
          loggedAt,
          measure: { value: r2(weight), unit: 'kg' },
          note: '',
          excludeFromTrend: false,
        },
        loggedAt,
      );
    }
    if (i % 7 === 0) {
      const loggedAt = base + 7 * 3_600_000 + 60_000;
      add(
        'bodyMetrics',
        {
          id: uuid(rand),
          kind: 'waist',
          day,
          loggedAt,
          measure: { value: r2(85 + rand() * 4), unit: 'cm' },
          note: '',
          excludeFromTrend: false,
        },
        loggedAt,
      );
    }

    // A day-status override about once a month.
    if (i % 30 === 15) {
      add('dayStatus', { id: uuid(rand), day, complete: true, note: '' }, base + 22 * 3_600_000);
    }

    // Workouts four days a week: eight exercises of six sets.
    if (i % 7 !== 2 && i % 7 !== 4 && i % 7 !== 6) {
      const workoutId = uuid(rand);
      sampleWorkout ||= workoutId;
      const startedAt = base + 17 * 3_600_000;
      const slots = Array.from({ length: 8 }, (_, s) => ({
        key: uuid(rand),
        exerciseId: EXERCISES[(i + s) % EXERCISES.length] ?? EXERCISES[0],
      }));
      let t = startedAt;
      for (const slot of slots) {
        for (let n = 0; n < 6; n++) {
          t += 120_000 + Math.floor(rand() * 60_000);
          add(
            'sets',
            {
              id: uuid(rand),
              workoutId,
              exerciseKey: slot.key,
              exerciseId: slot.exerciseId,
              order: n + 1,
              kind: n === 0 ? 'warmup' : 'working',
              weight: { value: 40 + Math.floor(rand() * 20) * 2.5, unit: 'kg' },
              reps: 5 + Math.floor(rand() * 8),
              rir: n === 0 ? null : Math.floor(rand() * 4),
              rpe: null,
              durationSec: null,
              distance: null,
              side: null,
              completedAt: t,
              pain: false,
              note: '',
            },
            t,
          );
        }
      }
      add(
        'workouts',
        {
          id: workoutId,
          day,
          startedAt,
          endedAt: t + 60_000,
          status: 'completed',
          name: `Session ${String((i % 3) + 1)}`,
          routineId: null,
          programId: null,
          programDayIndex: null,
          isDeload: false,
          notes: '',
          readiness: null,
          bodyweight: null,
          exercises: slots.map((s) => ({
            key: s.key,
            exerciseId: s.exerciseId,
            supersetGroup: null,
            restSec: null,
            notes: '',
            target: { sets: [], suggestion: null },
          })),
          gymAdapt: null,
        },
        t + 60_000,
      );
    }
  }

  const tables = [...records.keys()];
  for (const table of tables) {
    const list = records.get(table) ?? [];
    for (let start = 0; start < list.length; start += BATCH) {
      await db.table(table).bulkPut(list.slice(start, start + BATCH));
    }
  }
  await db.transaction('rw', db.meta, async () => {
    const stored = await getMeta(db, 'clock');
    if (stored === undefined || stored < clock) await setMeta(db, 'clock', clock);
    await bumpTableVersions(db, tables);
  });

  const counts: Partial<Record<TableName, number>> = {};
  for (const table of tables) counts[table] = records.get(table)?.length ?? 0;
  return {
    from,
    to,
    counts,
    sample: {
      workoutId: sampleWorkout,
      exerciseId: EXERCISES[0],
      day: addDays(to, -Math.min(diffDays(from, to), 3)),
    },
  };
}
