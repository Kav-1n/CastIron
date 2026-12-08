/**
 * Boot-time prediction of Today notice cards (`order < 20`) so Today reserves their heights
 * before the first React paint and avoids downward CLS when a notice is due (A5).
 *
 * Loaded dynamically from `app/boot.ts` only when booting onto `/` or `/today` so non-Today routes
 * never pay for Today's notice-prediction logic in the initial route bundle.
 *
 * Shares the core and lib predicates directly where the feature-boundary rules allow:
 * - `settings.install`: `isIosSafari`, `isStandalone`, `installDismissedUntil` from `@/lib/install`
 * - `checkin.due`: `isCheckInDue` from `@castiron/core/nutrition`
 * - `targets.lowIntake`: `GOAL_RULE`, `LOW_INTAKE_RULE`, `lowIntakeCheckIn` from
 *   `@castiron/core/nutrition` plus `getNutritionDaily` from `@/db`
 */
import {
  GOAL_RULE,
  LOW_INTAKE_RULE,
  isCheckInDue,
  lowIntakeCheckIn,
} from '@castiron/core/nutrition';
import { SINGLETON_IDS } from '@castiron/core/schema/base';
import { getNutritionDaily, type BootSnapshot, type CastironDb } from '@/db';
import { addDays, isDay, todayDay } from '@/lib/dates';
import { installDismissedUntil, isIosSafari, isStandalone } from '@/lib/install';
import { readStorage } from '@/lib/storage';
import type { TodayNoticeCardId } from './layout';

const LOW_INTAKE_WINDOW_DAYS = LOW_INTAKE_RULE.rollingDays + LOW_INTAKE_RULE.consecutiveDays - 1;
const KIT_CHECK_INTERVAL_MS = 90 * 24 * 60 * 60 * 1_000;

export async function computeTodayNoticeHints(
  db: CastironDb,
  snapshot: BootSnapshot,
): Promise<ReadonlySet<TodayNoticeCardId>> {
  const hints = new Set<TodayNoticeCardId>();
  const { settings } = snapshot;
  const today = todayDay();

  // `targets.setup` (order 10)
  if (
    settings.onboardingCompletedAt !== null &&
    settings.profile.equationSex === null &&
    readStorage('castiron.targetsSetup.dismissed') === null
  ) {
    hints.add('targets.setup');
  }

  // `settings.install` (order 10) — shared `@/lib/install` helpers
  if (settings.onboardingCompletedAt !== null && isIosSafari() && !isStandalone()) {
    const dismissedUntil = installDismissedUntil();
    if (dismissedUntil === null || dismissedUntil < today) {
      hints.add('settings.install');
    }
  }

  const lowIntakeSnoozedUntil = readStorage('castiron.lowIntake.snoozedUntil');
  const lowIntakeSnoozed =
    lowIntakeSnoozedUntil !== null && isDay(lowIntakeSnoozedUntil) && today < lowIntakeSnoozedUntil;

  const [targetsRow, checkInRows, identityRow, nutritionDays] = await Promise.all([
    db.targets.get(SINGLETON_IDS.targets).catch(() => undefined),
    db.checkIns.toArray().catch(() => []),
    db.syncState.get('identity').catch(() => undefined),
    !lowIntakeSnoozed && snapshot.hasSyncedRecords
      ? getNutritionDaily(addDays(today, -(LOW_INTAKE_WINDOW_DAYS - 1)), today, db).catch(() => [])
      : Promise.resolve([]),
  ]);

  // `targets.lowIntake` (order 5) — shared `@castiron/core/nutrition` rule + `@/db` cache
  if (!lowIntakeSnoozed && nutritionDays.length > 0) {
    const floorKcal = GOAL_RULE.floors[settings.profile.equationSex ?? 'neither'];
    const intake = nutritionDays.map((day) => ({
      day: day.day,
      energyKcal: day.energyKcal,
      entryCount: day.entryCount,
      complete: day.completeness.manual,
    }));
    if (lowIntakeCheckIn(today, intake, floorKcal)) {
      hints.add('targets.lowIntake');
    }
  }

  // `checkin.due` (order 10) — shared `isCheckInDue` rule from `@castiron/core/nutrition`
  if (
    targetsRow &&
    !targetsRow.deleted &&
    targetsRow.mode === 'adaptive' &&
    !settings.wellbeing.numbersLight &&
    settings.profile.lifeStage === 'none'
  ) {
    const live = checkInRows
      .filter((row) => !row.deleted)
      .sort((a, b) => {
        if (a.effectiveFrom !== b.effectiveFrom) return a.effectiveFrom < b.effectiveFrom ? -1 : 1;
        if (a.hlc !== b.hlc) return a.hlc < b.hlc ? -1 : 1;
        return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
      });
    const start = (live.find((row) => row.kind === 'initial') ?? live[0])?.effectiveFrom ?? null;
    let lastAdaptive: string | null = null;
    for (let i = live.length - 1; i >= 0; i -= 1) {
      const row = live[i];
      if (row?.kind === 'adaptive') {
        lastAdaptive = row.effectiveFrom;
        break;
      }
    }
    const weekday = targetsRow.checkInWeekday;
    if (start !== null && Number.isInteger(weekday) && weekday >= 0 && weekday <= 6) {
      const due = isCheckInDue({
        today,
        weekday,
        targetsStartDay: start,
        ...(lastAdaptive === null ? {} : { lastDecisionDay: lastAdaptive }),
      });
      if (due) hints.add('checkin.due');
    }
  }

  // `account.kitCheck` (order 10)
  const rawIdentity = identityRow?.value;
  if (
    typeof rawIdentity === 'object' &&
    rawIdentity !== null &&
    (rawIdentity as { readonly signedIn?: unknown }).signedIn === true &&
    settings.recoveryKitCheckedAt !== null &&
    Number.isFinite(settings.recoveryKitCheckedAt) &&
    Date.now() - settings.recoveryKitCheckedAt >= KIT_CHECK_INTERVAL_MS
  ) {
    const snoozedUntil = readStorage('castiron.kitCheck.snoozedUntil');
    if (snoozedUntil === null || !isDay(snoozedUntil) || snoozedUntil < today) {
      hints.add('account.kitCheck');
    }
  }

  return hints;
}
