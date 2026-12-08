/**
 * Boot-time prediction of Today notice cards (`order < 20`) so Today reserves their heights
 * before the first React paint and avoids downward CLS when a notice is due (A5).
 *
 * Loaded dynamically from `app/boot.ts` only when booting onto `/` or `/today` so non-Today routes
 * never pay for Today's notice-prediction logic in the initial route bundle.
 */
import { SINGLETON_IDS } from '@castiron/core/schema/base';
import type { BootSnapshot, CastironDb } from '@/db';
import { diffDays, todayDay, weekdayOf } from '@/lib/dates';
import { readStorage } from '@/lib/storage';

export async function computeTodayNoticeHints(
  db: CastironDb,
  snapshot: BootSnapshot,
): Promise<ReadonlySet<string>> {
  const hints = new Set<string>();
  const { settings } = snapshot;
  const today = todayDay();

  if (
    settings.onboardingCompletedAt !== null &&
    settings.profile.equationSex === null &&
    readStorage('castiron.targetsSetup.dismissed') === null
  ) {
    hints.add('targets.setup');
  }

  if (
    typeof navigator !== 'undefined' &&
    typeof window !== 'undefined' &&
    settings.onboardingCompletedAt !== null
  ) {
    const ua = navigator.userAgent;
    const ios =
      /iPad|iPhone|iPod/.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const standalone =
      (navigator as { standalone?: boolean }).standalone === true ||
      window.matchMedia('(display-mode: standalone)').matches;
    const dismissedUntil = readStorage('castiron.install.dismissedUntil');
    if (
      ios &&
      /Safari/i.test(ua) &&
      !/CriOS|FxiOS|OPiOS|EdgiOS/i.test(ua) &&
      !standalone &&
      (dismissedUntil === null || dismissedUntil < today)
    ) {
      hints.add('settings.install');
    }
  }

  const [targetsRow, checkInRows, identityRow] = await Promise.all([
    db.targets.get(SINGLETON_IDS.targets).catch(() => undefined),
    db.checkIns.toArray().catch(() => []),
    db.syncState.get('identity').catch(() => undefined),
  ]);

  if (
    targetsRow &&
    !targetsRow.deleted &&
    targetsRow.mode === 'adaptive' &&
    !settings.wellbeing.numbersLight &&
    settings.profile.lifeStage === 'none'
  ) {
    let firstInitial: string | null = null;
    let firstAny: string | null = null;
    let lastAdaptive: string | null = null;
    for (const row of checkInRows) {
      if (row.deleted) continue;
      if (firstAny === null || row.effectiveFrom < firstAny) firstAny = row.effectiveFrom;
      if (row.kind === 'initial' && (firstInitial === null || row.effectiveFrom < firstInitial)) {
        firstInitial = row.effectiveFrom;
      }
      if (row.kind === 'adaptive' && (lastAdaptive === null || row.effectiveFrom > lastAdaptive)) {
        lastAdaptive = row.effectiveFrom;
      }
    }
    const start = firstInitial ?? firstAny;
    const weekday = targetsRow.checkInWeekday;
    if (start !== null && Number.isInteger(weekday) && weekday >= 0 && weekday <= 6) {
      const daysSinceScheduled = (weekdayOf(today) + 7 - weekday) % 7;
      const due =
        lastAdaptive !== null
          ? diffDays(lastAdaptive, today) > daysSinceScheduled
          : diffDays(start, today) - daysSinceScheduled >= 7;
      if (due) hints.add('targets.checkInDue');
    }
  }

  const rawIdentity = identityRow?.value;
  if (
    typeof rawIdentity === 'object' &&
    rawIdentity !== null &&
    (rawIdentity as { readonly signedIn?: unknown }).signedIn === true &&
    settings.recoveryKitCheckedAt !== null &&
    Date.now() - settings.recoveryKitCheckedAt >= 90 * 86_400_000
  ) {
    const snoozedUntil = readStorage('castiron.kitCheck.snoozedUntil');
    if (snoozedUntil === null || snoozedUntil <= today) {
      hints.add('account.kitCheck');
    }
  }

  return hints;
}
