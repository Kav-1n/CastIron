/**
 * Pure rules around the check-in log: which record is the latest decision, when the next check-in is due and what
 * the maintenance-break rule reads. No database access; the page and the Today card pass the live records in.
 */
import {
  continuousDeficitStart,
  GOAL_RULE,
  isCheckInDue,
  maintenanceBreakDue,
} from '@castiron/core/nutrition';
import type { TableRecord } from '@castiron/core/schema';
import { addDays, weekdayOf } from '@/lib/dates';

export type CheckInRecord = TableRecord<'checkIns'>;

/** The order the targets of a day come from: `(effectiveFrom, hlc, id)`. */
export function compareCheckIns(a: CheckInRecord, b: CheckInRecord): number {
  if (a.effectiveFrom !== b.effectiveFrom) return a.effectiveFrom < b.effectiveFrom ? -1 : 1;
  if (a.hlc !== b.hlc) return a.hlc < b.hlc ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Live check-ins in effective order. Tombstones never count. */
export function sortedLive(records: readonly CheckInRecord[]): CheckInRecord[] {
  return records.filter((record) => !record.deleted).sort(compareCheckIns);
}

/** The day targets started: the earliest live `initial`, or the earliest live record when no `initial` is left. */
export function targetsStartDay(sorted: readonly CheckInRecord[]): string | null {
  const first = sorted.find((record) => record.kind === 'initial') ?? sorted[0];
  return first?.effectiveFrom ?? null;
}

/** The latest live `adaptive` decision (an accepted or kept check-in). */
export function latestAdaptive(sorted: readonly CheckInRecord[]): CheckInRecord | null {
  for (let index = sorted.length - 1; index >= 0; index--) {
    const record = sorted[index];
    if (record?.kind === 'adaptive') return record;
  }
  return null;
}

/** Whether the weekly check-in is due on `today`: the schedule only (mode and wellbeing gates are the caller's). */
export function isDueToday(
  sorted: readonly CheckInRecord[],
  today: string,
  weekday: number,
): boolean {
  const start = targetsStartDay(sorted);
  if (start === null) return false;
  const last = latestAdaptive(sorted);
  return isCheckInDue({
    today,
    weekday,
    targetsStartDay: start,
    ...(last === null ? {} : { lastDecisionDay: last.effectiveFrom }),
  });
}

/** The first chosen weekday after `lastDecisionDay` (a decision on the weekday itself is next due a week later). */
export function nextDueDay(lastDecisionDay: string, weekday: number): string {
  const offset = ((weekday - weekdayOf(lastDecisionDay) + 6) % 7) + 1;
  return addDays(lastDecisionDay, offset);
}

/** What `maintenanceBreakDue` reads of each live check-in. */
export interface DeficitEntry {
  readonly effectiveFrom: string;
  readonly targets: { readonly energyKcal: number };
  readonly tdee: { readonly estimateKcal: number } | null;
  readonly addBackKcal?: number;
}

/** `inputs` is a loose object, so the exercise add-back is narrowed rather than trusted. */
export function addBackOf(inputs: unknown): number | undefined {
  if (typeof inputs !== 'object' || inputs === null || !('budget' in inputs)) return undefined;
  const budget = inputs.budget;
  if (typeof budget !== 'object' || budget === null || !('addBackKcal' in budget)) return undefined;
  const value = budget.addBackKcal;
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/** The history `continuousDeficitStart` reads: live check-ins in effective order. */
export function deficitHistory(sorted: readonly CheckInRecord[]): DeficitEntry[] {
  return sorted.map((record) => {
    const addBackKcal = addBackOf(record.inputs);
    return {
      effectiveFrom: record.effectiveFrom,
      targets: { energyKcal: record.targets.energyKcal },
      tdee: record.tdee === null ? null : { estimateKcal: record.tdee.estimateKcal },
      ...(addBackKcal === undefined ? {} : { addBackKcal }),
    };
  });
}

/** TG-7: twelve continuous weeks below maintenance (`GOAL_RULE.maintenanceBreakWeeks`). Never the 1–2 week range. */
export function isMaintenanceBreakDue(sorted: readonly CheckInRecord[], today: string): boolean {
  const started = continuousDeficitStart(today, deficitHistory(sorted));
  return maintenanceBreakDue(today, started, GOAL_RULE.maintenanceBreakWeeks);
}
