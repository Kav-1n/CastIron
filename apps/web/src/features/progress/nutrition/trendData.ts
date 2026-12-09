/**
 * Pure data shaping for `/progress/nutrition`: the paired days core `nutritionTrend` wants, the chart columns and
 * the micronutrient rows. Missing is never 0: a day that did not record a nutrient has no value for it.
 */
import { weightTrend } from '@castiron/core/body';
import {
  micronutrientReferences,
  nutritionTrend,
  type NutritionTrendDay,
} from '@castiron/core/nutrition';
import type { Nutrients } from '@castiron/core/schema';
import type { DayTargets, NutritionDay } from '@/db';
import { addDays, type Day } from '@/lib/dates';

/** The 11 nutrients a Nutrition Facts label shows beyond energy, macros and fiber. */
export const MICRO_KEYS = [
  'sodiumMg',
  'potassiumMg',
  'calciumMg',
  'ironMg',
  'vitaminDMcg',
  'vitaminCMg',
  'cholesterolMg',
  'sugarsG',
  'addedSugarsG',
  'satFatG',
  'transFatG',
] as const;
export type MicroKey = (typeof MICRO_KEYS)[number];

export type TargetsByDay = readonly { readonly day: string; readonly value: DayTargets | null }[];

/** The days a range covers, oldest first. */
export function rangeDays(today: Day, windowDays: number): Day[] {
  return Array.from({ length: windowDays }, (_, i) => addDays(today, i + 1 - windowDays));
}

/** A day's recorded totals: a nutrient is there only when every entry that day recorded it. */
export function dayTotalsOf(day: NutritionDay): Nutrients {
  const out: Record<string, number> = {};
  if (day.entryCount === 0) return out;
  for (const [key, sum] of Object.entries(day.nutrients)) {
    if (sum.known === day.entryCount) out[key] = sum.sum;
  }
  return out;
}

/**
 * The mean water over the days that logged any (`waterMl > 0`), or `null` when none did. Water lives on the day (not in
 * its nutrients), and a day without water is missing, never 0, so it stays out of the mean.
 */
export function averageWaterMl(days: readonly NutritionDay[]): number | null {
  const logged = days.filter((d) => d.waterMl > 0);
  if (logged.length === 0) return null;
  return logged.reduce((sum, d) => sum + d.waterMl, 0) / logged.length;
}

/** The days as core `nutritionTrend` takes them, each paired with that day's targets. */
export function trendDays(
  days: readonly NutritionDay[],
  targets: TargetsByDay,
): NutritionTrendDay[] {
  const targetsByDay = new Map<string, Nutrients>();
  for (const t of targets) {
    if (t.value === null) continue;
    const { energyKcal, proteinG, fatG, carbsG, fiberG } = t.value.targets;
    targetsByDay.set(t.day, { energyKcal, proteinG, fatG, carbsG, fiberG });
  }
  return days.map((d) => ({
    day: d.day,
    entryCount: d.entryCount,
    totals: dayTotalsOf(d),
    targets: targetsByDay.get(d.day) ?? null,
  }));
}

/** The days a nutrition trend uses, and the window they span. */
export interface TrendWindow {
  readonly days: readonly NutritionDay[];
  /** The window's last day: yesterday when today is left out, else today. */
  readonly lastDay: Day;
  readonly windowDays: number;
  /** Today has food logged but its diary is not marked complete, so it is not counted. */
  readonly todayLeftOut: boolean;
}

/**
 * The unfinished-today rule (Q3-3-30), shared by `/progress/nutrition` and the overview card so they always agree:
 * today's diary is still filling up, so a trend leaves it out until the user marks it complete (plotted or averaged,
 * it reads as a sharp drop). The automatic check is not enough: it calls any day above half the usual intake
 * complete. The window then ends yesterday and is one day shorter.
 */
export function trendWindow(
  days: readonly NutritionDay[],
  today: Day,
  windowDays: number,
): TrendWindow {
  const todayLeftOut = days.some(
    (d) => d.day === today && d.entryCount > 0 && d.completeness.manual !== true,
  );
  if (!todayLeftOut) return { days, lastDay: today, windowDays, todayLeftOut };
  return {
    days: days.filter((d) => d.day !== today),
    lastDay: addDays(today, -1),
    windowDays: windowDays - 1,
    todayLeftOut,
  };
}

export function computeTrend(today: Day, days: readonly NutritionTrendDay[], windowDays: number) {
  return nutritionTrend(today, days, windowDays);
}
export type NutritionTrend = NonNullable<ReturnType<typeof nutritionTrend>>;

export interface ChartColumns {
  readonly days: readonly Day[];
  readonly calories: readonly (number | null)[];
  readonly calorieTarget: readonly (number | null)[];
  readonly protein: readonly (number | null)[];
  readonly carbs: readonly (number | null)[];
  readonly fat: readonly (number | null)[];
}

/** One column per day of the range, `null` where the day did not record the value. */
export function chartColumns(days: readonly NutritionTrendDay[]): ChartColumns {
  const value = (d: NutritionTrendDay, key: string): number | null => {
    if (d.entryCount === 0 || !Object.hasOwn(d.totals, key)) return null;
    return d.totals[key] ?? null;
  };
  return {
    days: days.map((d) => d.day),
    calories: days.map((d) => value(d, 'energyKcal')),
    calorieTarget: days.map((d) =>
      d.targets && Object.hasOwn(d.targets, 'energyKcal')
        ? (d.targets['energyKcal'] ?? null)
        : null,
    ),
    protein: days.map((d) => value(d, 'proteinG')),
    carbs: days.map((d) => value(d, 'carbsG')),
    fat: days.map((d) => value(d, 'fatG')),
  };
}

export interface MicroRow {
  readonly key: MicroKey;
  /** Average over the days that recorded it, or `null` when none did. */
  readonly average: number | null;
  readonly knownDays: number;
  readonly daysLogged: number;
  readonly goal: number | null;
  readonly upper: number | null;
  /** True when the average is above the upper limit (shown neutrally, never as an alarm). */
  readonly over: boolean;
}

export interface MicroProfile {
  readonly ageYears: number | null;
  readonly equationSex: 'male' | 'female' | 'neither' | null;
  readonly lifeStage: Parameters<typeof micronutrientReferences>[0]['lifeStage'];
}

/** The 11 label nutrients against their references. A reference is `null` when the profile cannot give one. */
export function microRows(
  trend: NutritionTrend,
  profile: MicroProfile,
): { readonly rows: MicroRow[]; readonly hasReferences: boolean } {
  const averageEnergy = trend.nutrients['energyKcal']?.averageIntake;
  const refs =
    profile.ageYears === null || profile.equationSex === null
      ? null
      : micronutrientReferences({
          ageYears: profile.ageYears,
          equationSex: profile.equationSex,
          ...(profile.lifeStage === undefined ? {} : { lifeStage: profile.lifeStage }),
          ...(averageEnergy === undefined ? {} : { energyKcal: averageEnergy }),
        });
  const rows = MICRO_KEYS.map((key): MicroRow => {
    const entry = trend.nutrients[key];
    const ref =
      refs === null
        ? undefined
        : (refs as Record<string, { goal: number | null; upper: number | null }>)[key];
    const average = entry?.averageIntake ?? null;
    const upper = ref?.upper ?? null;
    return {
      key,
      average,
      knownDays: entry?.knownDays ?? 0,
      daysLogged: trend.daysLogged,
      goal: ref?.goal ?? null,
      upper,
      over: average !== null && upper !== null && average > upper,
    };
  });
  return { rows, hasReferences: refs !== null };
}

/** The latest trend weight, for the card that needs only a number. */
export function latestTrendKg(
  entries: Parameters<typeof weightTrend>[0],
  today: Day,
): number | null {
  return weightTrend(entries.filter((e) => e.day <= today)).at(-1)?.trendKg ?? null;
}
