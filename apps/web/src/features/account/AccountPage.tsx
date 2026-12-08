/**
 * Route 2: `/account` — Account & Sync Overview (`screens/account-settings-data.md` Route 2,
 * `B8.md` deliverable 5, PRD AC-3, AC-5, AC-6).
 */
import { useEffect, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  ChevronLeft,
  KeyRound,
  Laptop,
  LogOut,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useSettings } from '@/db';
import { formatNumber } from '@/lib/format';
import { fetchAccountSummary, syncNow, useSyncStatus, type AccountSummary } from '@/sync';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { Card, ListGroup, ListRowContent } from '@/ui/Card';
import { MeterBar } from '@/ui/Progress';
import { SyncBadge, getSyncBadgeCopy } from '@/ui/SyncBadge';
import { ACCOUNT_COPY } from './copy';
import { formatLastSynced, useAccountIdentity } from './data';
import { KitCheckTodayCard } from './today/KitCheckTodayCard';

export function formatAccountMeterBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 0.1) {
    const digits = Number.isInteger(mb) || mb >= 10 ? 0 : 1;
    return `${formatNumber(mb, { minimumFractionDigits: digits, maximumFractionDigits: 1 })} MB`;
  }
  const kb = Math.max(1, Math.round(bytes / 1024));
  return `${formatNumber(kb)} KB`;
}

export function formatAccountSummaryText(summary: AccountSummary): string {
  const used = formatAccountMeterBytes(summary.bytesUsed);
  const quota = formatAccountMeterBytes(summary.quotaBytes);
  const records = formatNumber(summary.recordCount);
  return `${used} of ${quota} used · ${records} record${summary.recordCount === 1 ? '' : 's'}`;
}

function PrivacyPromiseCard() {
  return (
    <Card title="How encrypted sync works">
      <div className="flex flex-col gap-2.5 text-[length:var(--text-sm)] leading-relaxed text-fg-muted">
        <p className="m-0">
          <strong className="font-semibold text-fg">What the sync server can see:</strong> your
          username, how many encrypted records you store, their sizes, and when your devices sync.
        </p>
        <p className="m-0">
          <strong className="font-semibold text-fg">What the sync server cannot see:</strong> your
          food diary, workouts, weights, targets, notes, or custom foods—they are encrypted on your
          device before upload.
        </p>
        <p className="m-0">
          <strong className="font-semibold text-fg">Important:</strong> Because we never have your
          passphrase or recovery key, losing both with no signed-in device left means the cloud copy
          cannot be recovered. Keep your recovery kit somewhere safe.
        </p>
      </div>
    </Card>
  );
}

function UnverifiedKitReminder() {
  const settings = useSettings();
  if (settings.recoveryKitCheckedAt !== null) return null;
  return (
    <p className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-[length:var(--text-sm)] text-fg-muted">
      <span>{ACCOUNT_COPY.unverifiedKitReminder}</span>
      <Link
        to="/account/$flow"
        params={{ flow: 'kit' }}
        className="inline-flex min-h-[44px] items-center font-medium text-accent-text underline"
      >
        {ACCOUNT_COPY.unverifiedKitLink}
      </Link>
    </p>
  );
}

export function AccountPage() {
  const navigate = useNavigate();
  const syncStatus = useSyncStatus();
  const identity = useAccountIdentity();

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  const [summary, setSummary] = useState<AccountSummary | null>(null);
  const [syncingNow, setSyncingNow] = useState(false);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
    };
    const onOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const signedIn = identity?.signedIn === true;
  const offline = !isOnline || syncStatus.state === 'offline';

  // Bumped after "Sync now" so the summary is fetched again through the effect below, which owns the request.
  const [summaryTick, setSummaryTick] = useState(0);

  useEffect(() => {
    if (!signedIn || offline) return;
    // Aborted in the cleanup (unmount, sign-out, a new fetch): a request left running would be cancelled by the next
    // document navigation, which WebKit reports as a console error (K42).
    const controller = new AbortController();
    void fetchAccountSummary({ signal: controller.signal }).then((res) => {
      if (controller.signal.aborted) return;
      if (res.ok) {
        setSummary(res.summary);
      }
    });
    // A document navigation (a reload, a typed address) cancels whatever is still running once the page goes away,
    // and WebKit reports that as a console error. Aborting first, while the page is being hidden, avoids it.
    const abort = () => {
      controller.abort();
    };
    window.addEventListener('pagehide', abort);
    window.addEventListener('beforeunload', abort);
    return () => {
      window.removeEventListener('pagehide', abort);
      window.removeEventListener('beforeunload', abort);
      abort();
    };
  }, [offline, signedIn, syncStatus.lastSyncAt, summaryTick]);

  const handleSyncNow = async () => {
    setSyncingNow(true);
    try {
      await syncNow();
      if (!offline) setSummaryTick((tick) => tick + 1);
    } finally {
      setSyncingNow(false);
    }
  };

  const badgeCopy = getSyncBadgeCopy(syncStatus);

  return (
    <div className="flex flex-col">
      <header className="sticky top-0 z-[var(--z-sticky)] flex items-center justify-between gap-3 border-b border-line-subtle bg-surface px-4 pt-[calc(var(--space-3)+var(--safe-top))] pb-3 lg:px-6 lg:pt-5 lg:pb-4">
        <div className="flex items-center gap-3">
          <Link
            to="/more"
            aria-label="Back to More"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[var(--radius-md)] text-fg-muted no-underline hover:bg-surface-interactive hover:text-fg lg:hidden"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </Link>
          <h1 className="m-0 whitespace-nowrap text-[length:var(--text-xl)] font-semibold tracking-tight text-fg lg:text-[length:var(--text-2xl)] lg:font-bold">
            Account &amp; Sync
          </h1>
        </div>
        <SyncBadge status={syncStatus} compact className="shrink-0" />
      </header>

      <div className="mx-auto flex w-full max-w-[720px] flex-col gap-5 p-4 lg:p-6">
        {identity === undefined ? null : signedIn ? (
          /* State B — Signed in (plus attention banner when applicable) */
          <>
            {syncStatus.state === 'needsAttention' || syncStatus.state === 'updateRequired' ? (
              <Banner variant="warning" title="Sync needs attention">
                {syncStatus.message ?? badgeCopy.detail}
              </Banner>
            ) : null}

            <Card
              title={`@${identity.username}`}
              headerAction={<SyncBadge status={syncStatus} compact />}
            >
              <div className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-3 text-[length:var(--text-sm)] text-fg-muted">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-fg">{formatLastSynced(syncStatus.lastSyncAt)}</span>
                    <span>
                      {syncStatus.pending > 0
                        ? `${formatNumber(syncStatus.pending)} local change${syncStatus.pending === 1 ? '' : 's'} queued`
                        : `Device: ${identity.deviceName}`}
                    </span>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    leadingIcon={<RefreshCw className="h-4 w-4" />}
                    isDisabled={syncingNow || offline}
                    onPress={() => {
                      void handleSyncNow();
                    }}
                  >
                    {syncingNow ? 'Syncing…' : 'Sync now'}
                  </Button>
                </div>

                {!offline && summary ? (
                  <div className="border-t border-line-subtle pt-3">
                    <MeterBar
                      label="Encrypted storage"
                      value={summary.bytesUsed}
                      maxValue={summary.quotaBytes}
                      valueText={formatAccountSummaryText(summary)}
                    />
                  </div>
                ) : null}
              </div>
            </Card>

            <KitCheckTodayCard />
            <UnverifiedKitReminder />

            <ListGroup title="Account management">
              <Link
                to="/account/$flow"
                params={{ flow: 'sessions' }}
                className="block text-inherit no-underline hover:bg-surface-interactive"
              >
                <ListRowContent
                  title="Active sessions & devices"
                  subtitle="See signed-in devices and revoke lost ones"
                  leadingIcon={<Laptop className="h-5 w-5" />}
                  showChevron
                />
              </Link>
              <Link
                to="/account/$flow"
                params={{ flow: 'passphrase' }}
                className="block text-inherit no-underline hover:bg-surface-interactive"
              >
                <ListRowContent
                  title="Change passphrase"
                  subtitle="Re-wraps your encryption key and signs out other devices"
                  leadingIcon={<KeyRound className="h-5 w-5" />}
                  showChevron
                />
              </Link>
              <Link
                to="/account/$flow"
                params={{ flow: 'kit' }}
                className="block text-inherit no-underline hover:bg-surface-interactive"
              >
                <ListRowContent
                  title="Verify or rotate recovery kit"
                  subtitle="Check your saved 30-character key or generate a new one"
                  leadingIcon={<ShieldCheck className="h-5 w-5" />}
                  showChevron
                />
              </Link>
              <Link
                to="/account/$flow"
                params={{ flow: 'signout' }}
                className="block text-inherit no-underline hover:bg-surface-interactive"
              >
                <ListRowContent
                  title="Sign out"
                  subtitle="Keep your local logs or wipe this device"
                  leadingIcon={<LogOut className="h-5 w-5" />}
                  showChevron
                />
              </Link>
            </ListGroup>

            <ListGroup title="Danger zone">
              <Link
                to="/account/$flow"
                params={{ flow: 'reset' }}
                className="block text-inherit no-underline hover:bg-surface-interactive"
              >
                <ListRowContent
                  title="Reset encrypted account"
                  subtitle="Wipes cloud ciphertext, creates a new key and re-uploads this device"
                  leadingIcon={<RotateCcw className="h-5 w-5 text-danger-text" />}
                  showChevron
                />
              </Link>
              <Link
                to="/account/$flow"
                params={{ flow: 'delete' }}
                className="block text-inherit no-underline hover:bg-surface-interactive"
              >
                <ListRowContent
                  title="Delete account"
                  subtitle="Permanently deletes your username and all cloud records"
                  leadingIcon={<Trash2 className="h-5 w-5 text-danger-text" />}
                  showChevron
                />
              </Link>
            </ListGroup>

            <PrivacyPromiseCard />
          </>
        ) : identity !== null ? (
          /* State C — Signed out (kept local data) */
          <>
            <Banner
              variant="warning"
              title="Signed out — local data is safe"
              actions={
                <Button
                  variant="primary"
                  size="sm"
                  onPress={() => {
                    void navigate({ to: '/account/$flow', params: { flow: 'signin' } });
                  }}
                >
                  Sign in again
                </Button>
              }
            >
              {syncStatus.message ??
                'Your session ended. Local changes are safe—sign in again to resume syncing.'}
            </Banner>

            <Card
              title={`@${identity.username}`}
              headerAction={<SyncBadge status={syncStatus} compact />}
            >
              <div className="flex flex-col gap-3 text-[length:var(--text-sm)] text-fg-muted">
                <p className="m-0">
                  Your workouts, food diary and progress remain stored on this device. Sign in to
                  resume encrypted sync, or recover with your 30-character recovery kit.
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button
                    variant="primary"
                    onPress={() => {
                      void navigate({ to: '/account/$flow', params: { flow: 'signin' } });
                    }}
                  >
                    Sign in again
                  </Button>
                  <Button
                    variant="secondary"
                    onPress={() => {
                      void navigate({ to: '/account/$flow', params: { flow: 'recover' } });
                    }}
                  >
                    Use recovery kit
                  </Button>
                </div>
              </div>
            </Card>

            <PrivacyPromiseCard />
          </>
        ) : (
          /* State A — Local-only (no account) */
          <>
            <Card>
              <div className="flex flex-col gap-4">
                <h2 className="m-0 text-[length:var(--text-lg)] font-semibold leading-snug text-fg">
                  Local only — your data stays on this device.
                </h2>
                <p className="m-0 text-[length:var(--text-sm)] leading-relaxed text-fg-muted">
                  Castiron works completely offline with no account required. Create a free
                  end-to-end encrypted account whenever you want to back up and sync between your
                  iPhone and desktop.
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    variant="primary"
                    onPress={() => {
                      void navigate({ to: '/account/$flow', params: { flow: 'signup' } });
                    }}
                  >
                    Create encrypted account
                  </Button>
                  <Button
                    variant="secondary"
                    onPress={() => {
                      void navigate({ to: '/account/$flow', params: { flow: 'signin' } });
                    }}
                  >
                    Sign in to existing account
                  </Button>
                </div>
                <div>
                  <Link
                    to="/account/$flow"
                    params={{ flow: 'recover' }}
                    className="text-[length:var(--text-sm)] font-medium text-accent-text underline"
                  >
                    Forgot passphrase? Use recovery kit
                  </Link>
                </div>
              </div>
            </Card>

            <PrivacyPromiseCard />
          </>
        )}
      </div>
    </div>
  );
}
