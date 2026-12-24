/**
 * `nutritionDaily` (ARCHITECTURE §6, B4a deliverable 5a): per-day nutrition totals, water and completeness. B5a,
 * B7a (the WB-5 low-intake card), B7b and B7c read it, so its value shape ({@link NutritionDay}) is a contract:
 * change it only together with {@link calcVersion}.
 *
 * Math (B1b's `core/nutrition`, "Record mapping" in `docs/notes/B1b.md`):
 * - Each diary entry contributes its stored `totals`, the logged snapshot's nutrients already scaled by
 *   `resolvedQty / per.amount` (or as typed for quick add) and persisted with the snapshot. History is never
 *   re-derived from today's food data, and re-scaling could change a past day by rounding.
 * - `dayTotals` sums them: a macro total is a number only when every entry of the day recorded it; a missing value
 *   is never treated as 0. Every nutrient also gets `{sum, known, unknown}` so the UI can show partial sums honestly.
 * - Water is the sum of `toMl(amount)` of the day's live water logs.
 * - Completeness: B1b's `dayCompleteness` gives the automatic state (`complete: undefined`); the live `dayStatus`
 *   record's `complete` is reported next to it as the manual override, and `effective` is what applies.
 *   The automatic state of a day is core `dayCompleteness` over the user's whole history, whatever the range
 *   asked for: the same day gets the same `auto` from a 1-day and a 90-day read. Only the
 *   {@link COMPLETENESS}`.historyDays` (28) eligible logged days before `from` can affect a day of the range
 *   (eligible: core `isLoggedDay` and `dayStatus.complete !== false`), so diary entries are read newest first
 *   from `to` and the cursor stops once 28 eligible whole days before `from` are in (history only; those days are
 *   not returned). Day statuses are read up to `to` (at most one live row per day).
 *
 * Tombstoned rows never count. A range costs one indexed query per input table, never one per day.
 */
import { addDays, diffDays, NUTRIENT_KEYS, toMl, type TableRecord } from '@castiron/core/schema';
import {
  CALC_VERSION,
  COMPLETENESS,
  dayCompleteness,
  dayTotals,
  isLoggedDay,
  nutrientAmount,
  type IntakeDay,
} from '@castiron/core/nutrition';
import { getDb } from '../open.ts';
import type { CastironDb } from '../schema.ts';
import { getDerived, useDerived, type DerivedState, type UseDerivedOptions } from '../derived.ts';

/** The input tables of `nutritionDaily`. */
export const NUTRITION_DAILY_INPUTS = ['diaryEntries', 'dayStatus', 'waterLogs'] as const;

/**
 * The cache's calcVersion: B1b's nutrition `CALC_VERSION` × 1000 + this module's own version, so a change of either
 * the core math or this mapping recomputes every cached range.
 */
export const calcVersion = CALC_VERSION * 1000 + 2;

/** The longest range accepted (about ten years). */
export const NUTRITION_DAILY_MAX_DAYS = 3700;

/** One nutrient over a day's live entries. */
export interface NutrientSum {
  /** The sum over the entries that recorded the nutrient (0 when none did). */
  readonly sum: number;
  /** Entries that recorded it. */
  readonly known: number;
  /** Entries that didn't: their amount is unknown, not 0. */
  readonly unknown: number;
}

/** The completeness of a day. */
export interface NutritionDayCompleteness {
  /** B1b's automatic state, ignoring this day's manual override. */
  readonly auto: 'unlogged' | 'complete' | 'incomplete';
  /** The live `dayStatus.complete`: `true`/`false` when the user decided, `null` when automatic or no record. */
  readonly manual: boolean | null;
  /** What applies: the manual override when set (and the day is logged), else `auto`. */
  readonly effective: 'unlogged' | 'complete' | 'incomplete';
}

/** The `nutritionDaily` value of one day. */
export interface NutritionDay {
  /** `YYYY-MM-DD`. */
  readonly day: string;
  /** True when the day has no live diary entry, water log or day status. */
  readonly empty: boolean;
  /** Live diary entries. */
  readonly entryCount: number;
  /**
   * The day's totals: a number when every entry recorded it, `null` when at least one entry didn't or there are no
   * entries (see {@link nutrients} for the partial sum).
   */
  readonly energyKcal: number | null;
  readonly proteinG: number | null;
  readonly carbsG: number | null;
  readonly fatG: number | null;
  readonly fiberG: number | null;
  /** Every nutrient in `NUTRIENT_KEYS`, plus any other key an entry recorded. */
  readonly nutrients: Readonly<Record<string, NutrientSum>>;
  /** Water in ml (0 when none logged). */
  readonly waterMl: number;
  readonly completeness: NutritionDayCompleteness;
}

type DiaryEntry = TableRecord<'diaryEntries'>;
type DayStatusRecord = TableRecord<'dayStatus'>;
type WaterLog = TableRecord<'waterLogs'>;

function groupByDay<R extends { readonly day: string; readonly deleted: boolean }>(
  rows: readonly R[],
): Map<string, R[]> {
  const out = new Map<string, R[]>();
  for (const row of rows) {
    if (row.deleted) continue;
    const list = out.get(row.day);
    if (list === undefined) out.set(row.day, [row]);
    else list.push(row);
  }
  return out;
}

/** The live day status of each day: the logical-key winner (max `hlc`, then larger id, §4.10). */
function statusByDay(rows: readonly DayStatusRecord[]): Map<string, boolean | null> {
  const winners = new Map<string, DayStatusRecord>();
  for (const row of rows) {
    if (row.deleted) continue;
    const prev = winners.get(row.day);
    if (prev === undefined || row.hlc > prev.hlc || (row.hlc === prev.hlc && row.id > prev.id)) {
      winners.set(row.day, row);
    }
  }
  const out = new Map<string, boolean | null>();
  for (const [day, row] of winners) out.set(day, row.complete);
  return out;
}

function nutrientSums(entries: readonly DiaryEntry[]): Record<string, NutrientSum> {
  const keys = new Set<string>(NUTRIENT_KEYS);
  for (const entry of entries) for (const key of Object.keys(entry.totals)) keys.add(key);
  const out: Record<string, NutrientSum> = Object.create(null) as Record<string, NutrientSum>;
  for (const key of keys) {
    let sum = 0;
    let known = 0;
    for (const entry of entries) {
      const amount = nutrientAmount(entry.totals, key);
      if (amount !== undefined) {
        sum += amount;
        known += 1;
      }
    }
    out[key] = { sum, known, unknown: entries.length - known };
  }
  return { ...out };
}

function total(totals: Readonly<Record<string, number>>, key: string): number | null {
  return Object.hasOwn(totals, key) ? (totals[key] ?? null) : null;
}

/** The core `IntakeDay` of a day from its live entries and its live `dayStatus.complete`. */
function intakeFrom(day: string, live: readonly DiaryEntry[], complete: boolean | null): IntakeDay {
  return {
    day,
    energyKcal: live.length === 0 ? null : total(dayTotals(live).totals, 'energyKcal'),
    entryCount: live.length,
    complete,
  };
}

/** The pure part: the days `from`..`to` from already-read rows (rows outside the range are history). */
export function computeNutritionDaily(
  from: string,
  to: string,
  rows: {
    readonly diaryEntries: readonly DiaryEntry[];
    readonly dayStatus: readonly DayStatusRecord[];
    readonly waterLogs: readonly WaterLog[];
  },
): NutritionDay[] {
  const entries = groupByDay(rows.diaryEntries);
  const water = groupByDay(rows.waterLogs);
  const status = statusByDay(rows.dayStatus);

  // Intake of every day that has entries or a status (range and history), for completeness.
  const intakeDays = new Map<string, IntakeDay>();
  const intakeOf = (day: string): IntakeDay => {
    const cached = intakeDays.get(day);
    if (cached !== undefined) return cached;
    const intake = intakeFrom(day, entries.get(day) ?? [], status.get(day) ?? null);
    intakeDays.set(day, intake);
    return intake;
  };
  const history = [...new Set([...entries.keys(), ...status.keys()])].sort().map(intakeOf);

  const out: NutritionDay[] = [];
  const count = diffDays(from, to);
  for (let i = 0; i <= count; i += 1) {
    const day = addDays(from, i);
    const list = entries.get(day) ?? [];
    const waterList = water.get(day) ?? [];
    const manual = status.get(day) ?? null;
    const totals = list.length === 0 ? {} : dayTotals(list).totals;
    const intake = intakeOf(day);
    const auto = dayCompleteness(
      { day, energyKcal: intake.energyKcal, entryCount: intake.entryCount },
      history,
    );
    out.push({
      day,
      empty: list.length === 0 && waterList.length === 0 && !status.has(day),
      entryCount: list.length,
      energyKcal: total(totals, 'energyKcal'),
      proteinG: total(totals, 'proteinG'),
      carbsG: total(totals, 'carbsG'),
      fatG: total(totals, 'fatG'),
      fiberG: total(totals, 'fiberG'),
      nutrients: nutrientSums(list),
      waterMl: waterList.reduce((sum, log) => sum + toMl(log.amount), 0),
      completeness: { auto, manual, effective: dayCompleteness(intake, history) },
    });
  }
  return out;
}

function checkRange(from: string, to: string): void {
  if (from > to) throw new RangeError('nutritionDaily: from is after to');
  if (diffDays(from, to) >= NUTRITION_DAILY_MAX_DAYS)
    throw new RangeError('nutritionDaily: range too long');
}

/**
 * Reads and computes the range without the cache: one read transaction, one indexed query per input table.
 *
 * Diary entries are walked newest first from `to` as one cursor, a whole day at a time. A day before `from` counts
 * towards the history once all its entries are in; the cursor stops at the first entry of an older day once
 * {@link COMPLETENESS}`.historyDays` such days are eligible, so the cost is the range plus those days (and any
 * ineligible days between them), never the whole table.
 */
export async function readNutritionDaily(
  from: string,
  to: string,
  db: CastironDb = getDb(),
): Promise<NutritionDay[]> {
  checkRange(from, to);
  const rows = await db.transaction('r', [...NUTRITION_DAILY_INPUTS], async () => {
    const [dayStatus, waterLogs] = await Promise.all([
      db.dayStatus.where('day').belowOrEqual(to).toArray(),
      db.waterLogs.where('day').between(from, to, true, true).toArray(),
    ]);
    const status = statusByDay(dayStatus);
    let eligible = 0;
    let currentDay: string | null = null;
    let currentLive: DiaryEntry[] = [];
    /** Called when every entry of `currentDay` has been seen. */
    const closeDay = (): void => {
      if (currentDay === null || currentDay >= from) return;
      const complete = status.get(currentDay) ?? null;
      if (complete !== false && isLoggedDay(intakeFrom(currentDay, currentLive, complete))) {
        eligible += 1;
      }
    };
    const diaryEntries = await db.diaryEntries
      .where('day')
      .belowOrEqual(to)
      .reverse()
      .until((row) => {
        if (row.day === currentDay) {
          if (!row.deleted) currentLive.push(row);
          return false;
        }
        closeDay();
        if (eligible >= COMPLETENESS.historyDays) return true;
        currentDay = row.day;
        currentLive = row.deleted ? [] : [row];
        return false;
      })
      .toArray();
    return { diaryEntries, dayStatus, waterLogs };
  });
  return computeNutritionDaily(from, to, rows);
}

/** The cache key of a range. */
export function nutritionDailyKey(from: string, to: string): string {
  return `nutritionDaily:${from}:${to}`;
}

/**
 * One {@link NutritionDay} per day of `from`..`to` inclusive, in day order, days without data included (`empty`).
 * Cached per range (§6). Throws a `RangeError` when `from` is after `to` or the range exceeds
 * {@link NUTRITION_DAILY_MAX_DAYS}.
 */
export async function getNutritionDaily(
  from: string,
  to: string,
  db: CastironDb = getDb(),
): Promise<NutritionDay[]> {
  checkRange(from, to);
  return getDerived(
    nutritionDailyKey(from, to),
    NUTRITION_DAILY_INPUTS,
    calcVersion,
    (d) => readNutritionDaily(from, to, d),
    db,
  );
}

/** Stale-while-revalidate {@link getNutritionDaily} for React. */
export function useNutritionDaily(
  from: string,
  to: string,
  options: UseDerivedOptions = {},
): DerivedState<NutritionDay[]> {
  return useDerived(
    nutritionDailyKey(from, to),
    NUTRITION_DAILY_INPUTS,
    calcVersion,
    (db) => readNutritionDaily(from, to, db),
    options,
  );
}
