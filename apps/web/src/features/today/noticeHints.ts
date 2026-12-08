/**
 * Boot-time prediction of Today notice cards (`order < 20`) so Today reserves their heights
 * before the first React paint and avoids downward CLS when a notice is due (A5).
 *
 * Loaded dynamically from `app/boot.ts` only when booting onto `/` or `/today` so non-Today routes
 * never pay for Today's notice-prediction logic in the initial route bundle. Keeps imports lean
 * (type-only `@/db`, no derived-cache write) so the 300 ms boot race succeeds even under 4× CPU
 * throttling (N4).
 *
 * Shares the core and lib predicates directly where the feature-boundary rules allow:
 * - `settings.install`: `isIosSafari`, `isStandalone`, `installDismissedUntil` from `@/lib/install`
 * - `checkin.due`: `isCheckInDue` from `@castiron/core/nutrition`
 * - `targets.lowIntake`: `GOAL_RULE`, `LOW_INTAKE_RULE`, `lowIntakeCheckIn` from
 *   `@castiron/core/nutrition` over direct indexed `db.diaryEntries` and `db.dayStatus` reads
 */
import {
  GOAL_RULE,
  LOW_INTAKE_RULE,
  isCheckInDue,
  lowIntakeCheckIn,
  type IntakeDay,
} from '@castiron/core/nutrition';
import { SINGLETON_IDS } from '@castiron/core/schema/base';
import type { BootSnapshot, CastironDb } from '@/db';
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
  const readLowIntake = !lowIntakeSnoozed && snapshot.hasSyncedRecords;
  const lowIntakeFrom = addDays(today, -(LOW_INTAKE_WINDOW_DAYS - 1));

  const [targetsRow, checkInRows, identityRow, diaryRows, statusRows] = await Promise.all([
    db.targets.get(SINGLETON_IDS.targets).catch(() => undefined),
    db.checkIns.toArray().catch(() => []),
    db.syncState.get('identity').catch(() => undefined),
    readLowIntake
      ? db.diaryEntries
          .where('day')
          .between(lowIntakeFrom, today, true, true)
          .toArray()
          .catch(() => [])
      : Promise.resolve([]),
    readLowIntake
      ? db.dayStatus
          .where('day')
          .between(lowIntakeFrom, today, true, true)
          .toArray()
          .catch(() => [])
      : Promise.resolve([]),
  ]);

  // `targets.lowIntake` (order 5) — shared `@castiron/core/nutrition` rule over direct range reads
  if (readLowIntake && diaryRows.length > 0) {
    const byDay = new Map<string, { sum: number; count: number; unknown: boolean }>();
    for (const row of diaryRows) {
      if (row.deleted) continue;
      let acc = byDay.get(row.day);
      if (!acc) {
        acc = { sum: 0, count: 0, unknown: false };
        byDay.set(row.day, acc);
      }
      acc.count += 1;
      const kcal = row.totals.energyKcal;
      if (typeof kcal === 'number' && Number.isFinite(kcal)) {
        acc.sum += kcal;
      } else {
        acc.unknown = true;
      }
    }
    const manualComplete = new Map<string, boolean | null>();
    for (const row of statusRows) {
      if (!row.deleted) manualComplete.set(row.day, row.complete);
    }
    const intake: IntakeDay[] = [];
    for (let i = 0; i < LOW_INTAKE_WINDOW_DAYS; i += 1) {
      const day = addDays(lowIntakeFrom, i);
      const acc = byDay.get(day);
      intake.push({
        day,
        energyKcal: acc && acc.count > 0 && !acc.unknown ? acc.sum : null,
        entryCount: acc?.count ?? 0,
        complete: manualComplete.get(day) ?? null,
      });
    }
    const floorKcal = GOAL_RULE.floors[settings.profile.equationSex ?? 'neither'];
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

  // Fire-and-forget preload of each hinted notice card's lazy chunk so it downloads in parallel
  // with React mounting Today (never awaited inside boot's 300 ms hints race).
  const preload = (load: () => Promise<unknown>) => {
    void load().catch(() => {});
  };
  if (hints.has('targets.setup') || hints.has('targets.lowIntake')) {
    preload(() => import('@/features/targets/TodayCards'));
  }
  if (hints.has('checkin.due')) {
    preload(() => import('@/features/targets/checkin/CheckInDueCard'));
  }
  if (hints.has('settings.install')) {
    preload(() => import('@/features/settings/today/InstallTodayCard'));
  }
  if (hints.has('account.kitCheck')) {
    preload(() => import('@/features/account/today/KitCheckTodayCard'));
  }

  return hints;
}
