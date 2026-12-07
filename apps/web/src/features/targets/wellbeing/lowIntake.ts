import { useCallback, useSyncExternalStore } from 'react';
import { LOW_INTAKE_RULE, lowIntakeCheckIn } from '@castiron/core/nutrition';
import { addDays, isDay } from '@/lib/dates';
import { readStorage, subscribeDeviceKey, writeStorage, type DeviceKey } from '@/lib/storage';
import { intakeFromNutritionDays } from '../checkInInput';

/** The days of logged intake the WB-5 check reads: the rolling window plus the consecutive days it must hold. */
export const LOW_INTAKE_WINDOW_DAYS =
  LOW_INTAKE_RULE.rollingDays + LOW_INTAKE_RULE.consecutiveDays - 1;
/** "Dismiss" hides the card for this many days. */
export const LOW_INTAKE_SNOOZE_DAYS = 14;

type NutritionRows = Parameters<typeof intakeFromNutritionDays>[0];

/** WB-5: the 7-day average has been below the user's own floor for two weeks (manually incomplete days never count). */
export function isLowIntake(today: string, days: NutritionRows, floorKcal: number): boolean {
  return lowIntakeCheckIn(today, intakeFromNutritionDays(days), floorKcal);
}

/** `until` is a day string: the card stays hidden before it, and returns on it. */
export function isSnoozed(until: string | null, today: string): boolean {
  return until !== null && isDay(until) && today < until;
}

export function snoozeUntilFor(today: string): string {
  return addDays(today, LOW_INTAKE_SNOOZE_DAYS);
}

export function snoozeLowIntake(today: string): void {
  writeStorage('castiron.lowIntake.snoozedUntil', snoozeUntilFor(today));
}

/** A device-local string value, live (it follows writes in this tab and in others). */
export function useDeviceString(key: DeviceKey): string | null {
  const subscribe = useCallback((listener: () => void) => subscribeDeviceKey(key, listener), [key]);
  return useSyncExternalStore(
    subscribe,
    () => readStorage(key),
    () => null,
  );
}
