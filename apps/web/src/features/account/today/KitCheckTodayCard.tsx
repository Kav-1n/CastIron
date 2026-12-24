/**
 * Today notice card `account.kitCheck` (`order: 10`, `B8.md` deliverable 5, PRD AC-6).
 *
 * Purely local check (zero network calls): shown when signed in, `settings.recoveryKitCheckedAt`
 * is non-null and at least 90 days ago, and `castiron.kitCheck.snoozedUntil` has passed.
 */
import { useState, useSyncExternalStore } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { todayDay } from '@/lib/dates';
import { useReleaseTodayNotice, useTodayCardReady } from '@/lib/quietLazy';
import { subscribeDeviceKey } from '@/lib/storage';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { isDatabaseRemovedInTab, useAccountIdentity, useStoredSettings } from '../data';
import {
  KIT_CHECK_SNOOZE_DAYS,
  KIT_CHECK_SNOOZE_KEY,
  isKitCheckDue,
  readKitCheckSnoozedUntil,
  snoozeKitCheck,
} from '../kitCheck';

function subscribeKitCheckSnooze(listener: () => void): () => void {
  return subscribeDeviceKey(KIT_CHECK_SNOOZE_KEY, listener);
}

/** The card for a signed-in account, from a last kit check the caller has already read. */
export function KitCheckCard({
  recoveryKitCheckedAt,
}: {
  readonly recoveryKitCheckedAt: number | null;
}) {
  const navigate = useNavigate();
  const [nowMs] = useState(() => Date.now());
  const snoozedUntil = useSyncExternalStore(
    subscribeKitCheckSnooze,
    readKitCheckSnoozedUntil,
    () => null,
  );

  const due = isKitCheckDue({
    signedIn: true,
    recoveryKitCheckedAt,
    snoozedUntil,
    today: todayDay(),
    nowMs,
  });

  useReleaseTodayNotice(!due);
  if (!due) return null;

  return (
    <Card title="Recovery-kit check" variant="highlight">
      <div className="flex flex-col gap-3">
        <p className="m-0 text-[length:var(--text-sm)] leading-relaxed text-fg-muted">
          Time for a quick recovery-kit check — make sure you can still find your 30-character key.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            size="sm"
            onPress={() => {
              void navigate({ to: '/account/$flow', params: { flow: 'kit' } });
            }}
          >
            Verify my kit
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onPress={() => {
              snoozeKitCheck(KIT_CHECK_SNOOZE_DAYS);
            }}
          >
            Remind me later
          </Button>
        </div>
      </div>
    </Card>
  );
}

export function KitCheckTodayCard() {
  const identity = useAccountIdentity();
  // Read beside the identity, so the card waits for no extra turn.
  const settings = useStoredSettings();
  const settledEmpty =
    isDatabaseRemovedInTab() || (identity !== undefined && identity?.signedIn !== true);
  useReleaseTodayNotice(settledEmpty);
  useTodayCardReady(settledEmpty || (identity?.signedIn === true && settings !== undefined));
  if (settledEmpty || identity?.signedIn !== true || settings === undefined) return null;
  return <KitCheckCard recoveryKitCheckedAt={settings.recoveryKitCheckedAt} />;
}
