/**
 * Today notice card `settings.install` (`order: 10`, B8 deliverable 12, PRD ON-4, `content.md` §3.2).
 *
 * Shown on iOS Safari outside standalone mode after onboarding completes, unless dismissed for 30 days.
 */
import { useState, useSyncExternalStore } from 'react';
import { SINGLETON_IDS } from '@castiron/core/schema';
import { useRecord } from '@/db';
import { todayDay } from '@/lib/dates';
import { dismissInstall, installDismissedUntil, isIosSafari, isStandalone } from '@/lib/install';
import { useReleaseTodayNotice, useTodayCardReady } from '@/lib/quietLazy';
import { subscribeDeviceKey } from '@/lib/storage';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';

function subscribeInstallDismissal(listener: () => void): () => void {
  return subscribeDeviceKey('castiron.install.dismissedUntil', listener);
}

export function InstallTodayCard() {
  const settingsRow = useRecord('settings', SINGLETON_IDS.settings);
  const dismissedUntil = useSyncExternalStore(
    subscribeInstallDismissal,
    installDismissedUntil,
    () => null,
  );
  const [expanded, setExpanded] = useState(false);

  const settledEmpty =
    !isIosSafari() ||
    isStandalone() ||
    (settingsRow !== undefined &&
      (settingsRow === null || settingsRow.onboardingCompletedAt === null)) ||
    (dismissedUntil !== null && dismissedUntil >= todayDay());
  useReleaseTodayNotice(settledEmpty);
  useTodayCardReady(settledEmpty || settingsRow !== undefined);

  if (settledEmpty || !settingsRow) return null;

  return (
    <Card title="Add Castiron to your Home Screen" variant="highlight">
      <div className="flex flex-col gap-3">
        <p className="m-0 text-[length:var(--text-sm)] leading-relaxed text-fg-muted">
          Installing keeps your data safe from Safari&apos;s 7-day cleanup and enables full-screen
          workouts. Tap Share, then Add to Home Screen.
        </p>

        {expanded ? (
          <ol className="m-0 flex list-none flex-col gap-1.5 rounded-[var(--radius-md)] border border-line-subtle bg-surface-sunken p-3 text-[length:var(--text-sm)] tabular-nums text-fg">
            <li>1. Tap Share in Safari&apos;s toolbar (or tap ⋯, then Share).</li>
            <li>2. Choose Add to Home Screen, then tap Add.</li>
          </ol>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            aria-expanded={expanded}
            onPress={() => {
              setExpanded((prev) => !prev);
            }}
          >
            How to install
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onPress={() => {
              dismissInstall(30);
            }}
          >
            Not now
          </Button>
        </div>
      </div>
    </Card>
  );
}
