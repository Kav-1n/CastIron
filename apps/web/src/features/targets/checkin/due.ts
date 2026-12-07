/**
 * Live reads of the check-in log and the "is it due" rule. The rule itself is `isCheckInDue` in `@castiron/core`
 * (see `schedule.ts`); this file adds the live records and the gates around it (mode, Numbers-light, life stage).
 */
import { useMemo, useState } from 'react';
import { useByIndex, useSettings, useTargets } from '@/db';
import { todayDay } from '@/lib/dates';
import { isDueToday, latestAdaptive, nextDueDay, sortedLive, type CheckInRecord } from './schedule';

const ALL_DAYS: readonly [string, string] = ['0000-01-01', '9999-12-31'];

/** Every live check-in in effective order, or `undefined` while the first read is under way. */
export function useCheckIns(): CheckInRecord[] | undefined {
  const rows = useByIndex('checkIns', 'effectiveFrom', { between: ALL_DAYS });
  return useMemo(() => (rows === undefined ? undefined : sortedLive(rows)), [rows]);
}

export interface CheckInDueState {
  /** The schedule says a check-in is due (a missed week stays one due check-in). */
  readonly scheduleDue: boolean;
  /** Due, and the Adaptive, Numbers-light and life-stage gates are open: the Today card shows. */
  readonly due: boolean;
  readonly lastDecisionDay: string | null;
  /** The first chosen weekday after the last decision. */
  readonly nextDay: string | null;
}

/** The check-in schedule of today. `undefined` until the records are read. */
export function useCheckInSchedule(today: string): CheckInDueState | undefined {
  const checkIns = useCheckIns();
  const targets = useTargets();
  const settings = useSettings();
  if (checkIns === undefined) return undefined;
  const scheduleDue = isDueToday(checkIns, today, targets.checkInWeekday);
  const last = latestAdaptive(checkIns);
  const gatesOpen =
    targets.mode === 'adaptive' &&
    !settings.wellbeing.numbersLight &&
    settings.profile.lifeStage === 'none';
  return {
    scheduleDue,
    due: scheduleDue && gatesOpen,
    lastDecisionDay: last?.effectiveFrom ?? null,
    nextDay: last === null ? null : nextDueDay(last.effectiveFrom, targets.checkInWeekday),
  };
}

/**
 * Whether the weekly check-in card should show today: due on the schedule, in Adaptive mode, with Numbers-light off
 * and no pregnancy or lactation stage. `false` until the records are read.
 */
export function useCheckInDue(): boolean {
  const [today] = useState(() => todayDay());
  return useCheckInSchedule(today)?.due ?? false;
}
