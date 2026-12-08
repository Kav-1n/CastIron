/**
 * Boot-time prediction of Today notice cards (`order < 20`) so Today reserves their heights
 * before the first React paint and avoids downward CLS when a notice is due (A5).
 *
 * Loaded dynamically from `app/boot.ts` (started before `openDb` on `/` and `/today`) so non-Today
 * routes never pay for Today's notice-prediction logic in the initial route bundle. Self-contained
 * against initial-route modules only (`@castiron/core/schema/base`, `@/lib/dates`, `@/lib/storage`)
 * so the chunk downloads in a single HTTP request with zero lazy dependency waterfall (N5) and stays
 * well inside the 300 ms boot race even on 150 ms / 1.6 Mbps links and 4× CPU throttling.
 *
 * Constant and rule parity with `@castiron/core/nutrition` (`LOW_INTAKE_RULE`,
 * `FIRST_CHECK_IN_MIN_DAYS`, `GOAL_RULE.floors`, `dayTotals`, `lowIntakeCheckIn`) and
 * `@/features/account` (`KIT_CHECK_INTERVAL_MS`) is enforced by `noticeHints.test.ts` (N9, N11).
 * `isCheckInDueHint` mirrors core's `isCheckInDue` rule without a parity test, and the small iOS
 * Safari / standalone install helpers below mirror `@/lib/install` directly without automated UA
 * parity tests.
 */
import { SINGLETON_IDS } from '@castiron/core/schema/base';
import type { BootSnapshot, CastironDb } from '@/db';
import { addDays, diffDays, isDay, todayDay, weekdayOf, type Day } from '@/lib/dates';
import { readStorage } from '@/lib/storage';
import type { TodayNoticeCardId } from './layout';

export const ROLLING_DAYS = 7;
export const MIN_LOGGED_DAYS = 4;
export const CONSECUTIVE_DAYS = 14;
const LOW_INTAKE_WINDOW_DAYS = ROLLING_DAYS + CONSECUTIVE_DAYS - 1;
export const FIRST_CHECK_IN_MIN_DAYS = 7;
export const KIT_CHECK_INTERVAL_MS = 90 * 24 * 60 * 60 * 1_000;
export const GOAL_FLOORS = { female: 1200, male: 1500, neither: 1350 } as const;

interface IntakeDayHint {
  readonly day: Day;
  readonly energyKcal: number | null;
  readonly entryCount: number;
  readonly complete: boolean | null;
}

function isStandaloneHint(): boolean {
  if (typeof window === 'undefined') return false;
  if ((navigator as Navigator & { readonly standalone?: boolean }).standalone === true) return true;
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches
  );
}

function isIosSafariHint(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const iPadDesktopClass = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  if (!(/iPhone|iPad|iPod/.test(ua) || iPadDesktopClass)) return false;
  if (/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|DuckDuckGo|GSA\//.test(ua)) return false;
  return /Safari/.test(ua) || iPadDesktopClass;
}

function installDismissedUntilHint(): Day | null {
  const raw = readStorage('castiron.install.dismissedUntil');
  return raw === null || !isDay(raw) ? null : raw;
}

function isCheckInDueHint(
  today: Day,
  weekday: number,
  targetsStartDay: Day,
  lastDecisionDay: Day | null,
): boolean {
  if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) return false;
  const daysSinceScheduled = (weekdayOf(today) + 7 - weekday) % 7;
  if (lastDecisionDay !== null) return diffDays(lastDecisionDay, today) > daysSinceScheduled;
  return diffDays(targetsStartDay, today) - daysSinceScheduled >= FIRST_CHECK_IN_MIN_DAYS;
}

function isLowIntakeHint(today: Day, intake: readonly IntakeDayHint[], floorKcal: number): boolean {
  if (!Number.isFinite(floorKcal) || floorKcal <= 0) return false;
  const values = new Map<number, number>();
  for (const day of intake) {
    if (
      day.complete === false ||
      day.entryCount <= 0 ||
      day.energyKcal === null ||
      !Number.isFinite(day.energyKcal) ||
      day.energyKcal < 0
    ) {
      continue;
    }
    const ago = diffDays(day.day, today);
    if (ago >= 0 && ago < LOW_INTAKE_WINDOW_DAYS) values.set(ago, day.energyKcal);
  }
  for (let end = 0; end < CONSECUTIVE_DAYS; end += 1) {
    let average = 0;
    let count = 0;
    for (let offset = 0; offset < ROLLING_DAYS; offset += 1) {
      const kcal = values.get(end + offset);
      if (kcal === undefined) continue;
      count += 1;
      average += (kcal - average) / count;
    }
    if (count < MIN_LOGGED_DAYS || average >= floorKcal) return false;
  }
  return true;
}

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

  // `settings.install` (order 10)
  if (settings.onboardingCompletedAt !== null && isIosSafariHint() && !isStandaloneHint()) {
    const dismissedUntil = installDismissedUntilHint();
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

  // `targets.lowIntake` (order 5) — matches core `dayTotals` (skips negative/non-finite kcal) + `lowIntakeCheckIn`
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
      if (typeof kcal === 'number' && Number.isFinite(kcal) && kcal >= 0) {
        acc.sum += kcal;
      } else {
        acc.unknown = true;
      }
    }
    const manualComplete = new Map<string, boolean | null>();
    for (const row of statusRows) {
      if (!row.deleted) manualComplete.set(row.day, row.complete);
    }
    const intake: IntakeDayHint[] = [];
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
    const floorKcal = GOAL_FLOORS[settings.profile.equationSex ?? 'neither'];
    if (isLowIntakeHint(today, intake, floorKcal)) {
      hints.add('targets.lowIntake');
    }
  }

  // `checkin.due` (order 10)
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
    if (start !== null && isCheckInDueHint(today, weekday, start, lastAdaptive)) {
      hints.add('checkin.due');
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
