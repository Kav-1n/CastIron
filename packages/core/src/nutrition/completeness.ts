import type { Day } from '../schema/common.ts';

/** Automatic logging completeness estimate (science.md §2 and ARCH §4.9). */
export const COMPLETENESS = { historyDays: 28, minHistoryDays: 7, medianFraction: 0.5 } as const;

export interface IntakeDay {
  day: Day;
  energyKcal: number | null;
  entryCount: number;
  /** dayStatus.complete */
  complete?: boolean | null;
}

export function isLoggedDay(day: IntakeDay): day is IntakeDay & { energyKcal: number } {
  return (
    day.entryCount > 0 &&
    day.energyKcal !== null &&
    Number.isFinite(day.energyKcal) &&
    day.energyKcal >= 0
  );
}

export function dayCompleteness(day: IntakeDay, history: readonly IntakeDay[]) {
  const levels = history
    .filter((item) => item.day < day.day && item.complete !== false)
    .filter(isLoggedDay)
    .sort((a, b) => b.day.localeCompare(a.day))
    .slice(0, COMPLETENESS.historyDays)
    .map((item) => item.energyKcal);
  return classify(day, levels);
}

function classify(day: IntakeDay, levels: readonly number[]) {
  if (!isLoggedDay(day)) return 'unlogged';
  if (day.complete != null) return day.complete ? 'complete' : 'incomplete';
  if (day.energyKcal === 0) return 'incomplete';
  if (levels.length < COMPLETENESS.minHistoryDays) return 'complete';
  const sorted = [...levels].sort((a, b) => a - b);
  const middle = Math.floor(levels.length / 2);
  const high = sorted[middle] ?? 0;
  const low = levels.length % 2 === 0 ? (sorted[middle - 1] ?? high) : high;
  return day.energyKcal < (low + (high - low) / 2) * COMPLETENESS.medianFraction
    ? 'incomplete'
    : 'complete';
}

/** Classify a series of daily aggregates. Supply one aggregate per calendar day. */
export function completeIntakeDays(days: readonly IntakeDay[]) {
  const history: number[] = [];
  const result = [];
  for (const day of [...days].sort((a, b) => a.day.localeCompare(b.day))) {
    if (!isLoggedDay(day)) continue;
    if (classify(day, history) === 'complete') result.push(day);
    if (day.complete !== false) {
      history.push(day.energyKcal);
      if (history.length > COMPLETENESS.historyDays) history.shift();
    }
  }
  return result;
}
