/**
 * Day targets (B4a deliverable 4, TG-6): the energy and macro targets that apply to a day. Every feature uses these
 * helpers and never re-derives targets from `checkIns` itself.
 *
 * Rules:
 * - The base is the last live check-in with `effectiveFrom ≤ day`, ordered by `(effectiveFrom, hlc, id)` (§4.9).
 * - `null` when `targets.mode` is `off` or no check-in applies.
 * - Training-day shift (TG-6): when `targets.trainingDayShift.enabled` and a program with a `weekdays` schedule
 *   applies to the day, B1b's `trainingDayMacros` moves whole grams of carbohydrate from rest days to training days.
 *   Each weekday gets its fixed share, so any seven consecutive days add up to seven unshifted days. A `rotation`
 *   schedule gets no shift. The rest-day floor is `GOAL_RULE.floors[settings.profile.equationSex ?? 'neither']`.
 *   When B1b declines (non-integer base energy or carbs, a base below the floor, no rest or no training day), there
 *   is no shift.
 * - A program applies to `day` when it is live, `startDay ≤ day`, and either `day ≤ endedDay` (an ended program,
 *   for past days) or, with no `endedDay`, it is `active`. If several apply (overlapping history), the one with the
 *   latest `startDay` wins, then the larger `hlc`, then the larger id.
 */
import {
  addDays,
  diffDays,
  SINGLETON_IDS,
  weekdayOf,
  type DailyTargets,
  type TableRecord,
} from '@castiron/core/schema';
import { GOAL_RULE, trainingDayMacros } from '@castiron/core/nutrition';
import Dexie from 'dexie';
import { useLiveQuery } from 'dexie-react-hooks';
import { getDb } from './open.ts';
import {
  settingsFrom,
  targetsFrom,
  type SettingsValue,
  type TargetsValue,
} from './read/settings.ts';
import type { CastironDb } from './schema.ts';

export type CheckIn = TableRecord<'checkIns'>;
export type Program = TableRecord<'programs'>;

/** The targets of one day. */
export interface DayTargets {
  readonly day: string;
  /** What applies to the day: `base` with the training-day shift, if any. */
  readonly targets: DailyTargets;
  /** The check-in's targets, unshifted. */
  readonly base: DailyTargets;
  /** The check-in the base comes from. */
  readonly checkIn: CheckIn;
  /** Whether the shift changed this day, and by how many kcal (positive on training days, negative on rest days). */
  readonly shift: { readonly applied: boolean; readonly deltaKcal: number };
}

/** The longest range {@link getTargetsRange} accepts (about ten years). */
export const TARGETS_RANGE_MAX_DAYS = 3700;

function compareCheckIns(a: CheckIn, b: CheckIn): number {
  if (a.effectiveFrom !== b.effectiveFrom) return a.effectiveFrom < b.effectiveFrom ? -1 : 1;
  if (a.hlc !== b.hlc) return a.hlc < b.hlc ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function programApplies(program: Program, day: string): boolean {
  if (program.deleted || program.startDay > day) return false;
  return program.endedDay === null ? program.active : day <= program.endedDay;
}

function compareProgramsDesc(a: Program, b: Program): number {
  if (a.startDay !== b.startDay) return a.startDay > b.startDay ? -1 : 1;
  if (a.hlc !== b.hlc) return a.hlc > b.hlc ? -1 : 1;
  return a.id > b.id ? -1 : a.id < b.id ? 1 : 0;
}

/** The pure part: targets for each day of `days` (ascending), from already-read rows. Exported for tests. */
export function computeDayTargets(
  days: readonly string[],
  input: {
    readonly checkIns: readonly CheckIn[];
    readonly programs: readonly Program[];
    readonly targets: TargetsValue;
    readonly settings: SettingsValue;
  },
): (DayTargets | null)[] {
  if (input.targets.mode === 'off') return days.map(() => null);
  const checkIns = input.checkIns.filter((c) => !c.deleted).sort(compareCheckIns);
  const programs = input.programs.filter((p) => !p.deleted).sort(compareProgramsDesc);
  const shiftCfg = input.targets.trainingDayShift;
  const floor = GOAL_RULE.floors[input.settings.profile.equationSex ?? 'neither'];
  /** Shifted macros per check-in and weekday set, memoized (a range reuses them). */
  const shiftCache = new Map<string, ReturnType<typeof trainingDayMacros>>();

  let next = 0;
  let current: CheckIn | undefined;
  return days.map((day) => {
    while (next < checkIns.length && (checkIns[next] as CheckIn).effectiveFrom <= day) {
      current = checkIns[next];
      next += 1;
    }
    if (current === undefined) return null;
    const base = current.targets;
    let targets: DailyTargets = base;
    let deltaKcal = 0;
    if (shiftCfg.enabled) {
      const program = programs.find((p) => programApplies(p, day));
      if (program !== undefined && program.schedule.type === 'weekdays') {
        const scheduled = new Set(program.schedule.days);
        const trainingDays = Array.from({ length: 7 }, (_, i) => scheduled.has(i));
        const cacheKey = `${current.id}|${trainingDays.map(Number).join('')}`;
        let shifted = shiftCache.get(cacheKey);
        if (shifted === undefined) {
          shifted = trainingDayMacros(
            {
              energyKcal: base.energyKcal,
              proteinG: base.proteinG,
              carbsG: base.carbsG,
              fatG: base.fatG,
              fiberG: base.fiberG,
            },
            trainingDays,
            floor,
            shiftCfg.pct,
          );
          shiftCache.set(cacheKey, shifted);
        }
        const today = shifted?.[weekdayOf(day)];
        if (today !== undefined) {
          deltaKcal = today.energyKcal - base.energyKcal;
          if (deltaKcal !== 0) {
            targets = { ...base, energyKcal: today.energyKcal, carbsG: today.carbsG };
          }
        }
      }
    }
    return { day, targets, base, checkIn: current, shift: { applied: deltaKcal !== 0, deltaKcal } };
  });
}

function daysBetween(from: string, to: string): string[] {
  const n = diffDays(from, to);
  if (n < 0) throw new RangeError(`getTargetsRange: from (${from}) is after to (${to})`);
  if (n >= TARGETS_RANGE_MAX_DAYS) throw new RangeError('getTargetsRange: range too long');
  return Array.from({ length: n + 1 }, (_, i) => addDays(from, i));
}

/**
 * The targets of every day `from`..`to` (inclusive), in day order, `null` for days without targets. One read
 * transaction with one query per input table (`checkIns`, `programs`, `targets`, `settings`), whatever the range.
 */
export async function getTargetsRange(
  from: string,
  to: string,
  db: CastironDb = getDb(),
): Promise<{ readonly day: string; readonly value: DayTargets | null }[]> {
  const days = daysBetween(from, to);
  const input = await db.transaction(
    'r',
    [db.checkIns, db.programs, db.targets, db.settings],
    async () => {
      const [checkIns, programs, targetsRow, settingsRow] = await Promise.all([
        db.checkIns.where('effectiveFrom').between(Dexie.minKey, to, true, true).toArray(),
        db.programs.toArray(),
        db.targets.get(SINGLETON_IDS.targets),
        db.settings.get(SINGLETON_IDS.settings),
      ]);
      return {
        checkIns,
        programs,
        targets: targetsFrom(targetsRow),
        settings: settingsFrom(settingsRow),
      };
    },
  );
  const values = computeDayTargets(days, input);
  return days.map((day, i) => ({ day, value: values[i] ?? null }));
}

/** The targets of one day, or `null`. */
export async function getDayTargets(
  day: string,
  db: CastironDb = getDb(),
): Promise<DayTargets | null> {
  const [entry] = await getTargetsRange(day, day, db);
  return entry?.value ?? null;
}

/** The targets of a day (`undefined` while loading, `null` when none apply). See `getDayTargets`. */
export function useDayTargets(day: string): DayTargets | null | undefined {
  return useLiveQuery(() => getDayTargets(day), [day]);
}
