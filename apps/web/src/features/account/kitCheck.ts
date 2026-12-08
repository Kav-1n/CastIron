/**
 * 90-day recovery-kit reminder check (`AC-6`, `B8.md` deliverable 5, `B8-review.md` #6).
 *
 * Purely local (zero network calls): due only when an account is signed in,
 * `settings.recoveryKitCheckedAt` is non-null and at least 90 days ago, and
 * `castiron.kitCheck.snoozedUntil` is absent or earlier than `today`.
 */
import { addDays, isDay, type Day } from '@castiron/core/schema';
import { getSettings, put } from '@/db';
import { todayDay } from '@/lib/dates';
import { readStorage, removeStorage, writeStorage } from '@/lib/storage';

export const KIT_CHECK_INTERVAL_DAYS = 90;
export const KIT_CHECK_INTERVAL_MS = KIT_CHECK_INTERVAL_DAYS * 24 * 60 * 60 * 1_000;
export const KIT_CHECK_SNOOZE_DAYS = 14;
export const KIT_CHECK_SNOOZE_KEY = 'castiron.kitCheck.snoozedUntil' as const;

export function readKitCheckSnoozedUntil(): Day | null {
  const raw = readStorage(KIT_CHECK_SNOOZE_KEY);
  if (raw === null || !isDay(raw)) return null;
  return raw;
}

export function isKitCheckDue(params: {
  readonly signedIn: boolean;
  readonly recoveryKitCheckedAt: number | null;
  readonly snoozedUntil: string | null;
  readonly today: Day;
  readonly nowMs: number;
}): boolean {
  const { signedIn, recoveryKitCheckedAt, snoozedUntil, today, nowMs } = params;
  if (!signedIn) return false;
  if (recoveryKitCheckedAt === null || !Number.isFinite(recoveryKitCheckedAt)) {
    return false;
  }
  if (nowMs - recoveryKitCheckedAt < KIT_CHECK_INTERVAL_MS) {
    return false;
  }
  if (snoozedUntil !== null && isDay(snoozedUntil) && snoozedUntil >= today) {
    return false;
  }
  return true;
}

export function snoozeKitCheck(days: number = KIT_CHECK_SNOOZE_DAYS, now: Date = new Date()): void {
  if (!Number.isFinite(days) || days <= 0) {
    removeStorage(KIT_CHECK_SNOOZE_KEY);
    return;
  }
  writeStorage(KIT_CHECK_SNOOZE_KEY, addDays(todayDay(now), Math.floor(days)));
}

export async function markRecoveryKitChecked(nowMs: number = Date.now()): Promise<void> {
  const current = await getSettings();
  await put('settings', {
    ...current,
    recoveryKitCheckedAt: nowMs,
  });
  removeStorage(KIT_CHECK_SNOOZE_KEY);
}
