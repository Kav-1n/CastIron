import { diffDays, type Day, type Nutrients } from '../schema/common.ts';
import { dayTotals } from './totals.ts';

export const NUTRITION_TREND_DAYS = [7, 30, 90] as const;

export interface NutritionTrendDay {
  day: Day;
  entryCount: number;
  totals: Readonly<Nutrients>;
  targets?: Readonly<Nutrients> | null;
}

/** Averages only paired known observations for target comparisons, and reports independent intake coverage. */
export function nutritionTrend(today: Day, days: readonly NutritionTrendDay[], windowDays: number) {
  if (!Number.isSafeInteger(windowDays) || windowDays < 1) return null;
  const logged = days.filter((item) => {
    const ago = diffDays(item.day, today);
    return ago >= 0 && ago < windowDays && item.entryCount > 0;
  });
  const values = new Map<
    string,
    { intake: number; known: number; matched: number; pairedIntake: number; pairedTarget: number }
  >();
  for (const item of logged)
    for (const [key, amount] of Object.entries(item.totals)) {
      if (!Number.isFinite(amount) || amount < 0) continue;
      const aggregate = values.get(key) ?? {
        intake: 0,
        known: 0,
        matched: 0,
        pairedIntake: 0,
        pairedTarget: 0,
      };
      aggregate.known++;
      aggregate.intake += (amount - aggregate.intake) / aggregate.known;
      const target =
        item.targets && Object.hasOwn(item.targets, key) ? item.targets[key] : undefined;
      if (target !== undefined && Number.isFinite(target) && target >= 0) {
        aggregate.matched++;
        aggregate.pairedIntake += (amount - aggregate.pairedIntake) / aggregate.matched;
        aggregate.pairedTarget += (target - aggregate.pairedTarget) / aggregate.matched;
      }
      values.set(key, aggregate);
    }
  return {
    daysLogged: logged.length,
    missingDays: dayTotals(logged).missing,
    nutrients: Object.fromEntries(
      [...values].map(([key, value]) => [
        key,
        {
          averageIntake: value.intake,
          knownDays: value.known,
          comparison:
            value.matched > 0
              ? {
                  averageIntake: value.pairedIntake,
                  averageTarget: value.pairedTarget,
                  days: value.matched,
                }
              : null,
        },
      ]),
    ),
  };
}
