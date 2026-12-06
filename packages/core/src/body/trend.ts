import { diffDays, type Day } from '../schema/common.ts';

/** EWMA and weigh-in confirmation heuristics (science.md §2). */
export const WEIGHT_TREND = { alphaPerDay: 0.1, outlierKg: 2.5, outlierFraction: 0.03 } as const;

export interface WeighIn {
  day: Day;
  weightKg: number;
  excludeFromTrend?: boolean;
}

export function dailyWeights(entries: readonly WeighIn[]) {
  const days = new Map<Day, { mean: number; count: number }>();
  for (const { day, weightKg, excludeFromTrend } of entries) {
    if (excludeFromTrend || !Number.isFinite(weightKg) || weightKg <= 0) continue;
    const prior = days.get(day);
    const count = (prior?.count ?? 0) + 1;
    const mean = prior ? prior.mean + (weightKg - prior.mean) / count : weightKg;
    days.set(day, { mean, count });
  }
  return [...days]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, { mean }]) => ({ day, weightKg: mean }));
}

/** One point per day with eligible measurements. Gaps increase the next observation's weight. */
export function weightTrend(entries: readonly WeighIn[]) {
  const result: { day: Day; weightKg: number; trendKg: number }[] = [];
  for (const entry of dailyWeights(entries)) {
    const previous = result.at(-1);
    const alpha = previous
      ? 1 - (1 - WEIGHT_TREND.alphaPerDay) ** diffDays(previous.day, entry.day)
      : 1;
    const trendKg = previous
      ? previous.trendKg + alpha * (entry.weightKg - previous.trendKg)
      : entry.weightKg;
    result.push({ ...entry, trendKg });
  }
  return result;
}

export function isWeightOutlier(weightKg: number, trendKg: number): boolean {
  return (
    Number.isFinite(weightKg) &&
    weightKg > 0 &&
    Number.isFinite(trendKg) &&
    trendKg > 0 &&
    Math.abs(weightKg - trendKg) >
      Math.max(WEIGHT_TREND.outlierKg, WEIGHT_TREND.outlierFraction * trendKg)
  );
}

/** Signed kg/week between the supplied trend observations. */
export function weeklyWeightRate(
  from: { day: Day; trendKg: number },
  to: { day: Day; trendKg: number },
) {
  const days = diffDays(from.day, to.day);
  const rate = ((to.trendKg - from.trendKg) / days) * 7;
  return days > 0 && Number.isFinite(rate) ? rate : null;
}
