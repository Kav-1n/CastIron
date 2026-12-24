/**
 * Route 2: `/account` — Account & Sync Overview (`screens/account-settings-data.md` Route 2,
 * `B8.md` deliverable 5, PRD AC-3, AC-5, AC-6).
 */
import { useEffect, useId, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { KeyRound, Laptop, LogOut, RefreshCw, RotateCcw, ShieldCheck, Trash2 } from 'lucide-react';
import { formatNumber } from '@/lib/format';
import {
  fetchAccountSummary,
  syncNow,
  useSyncStatus,
  type AccountSummary,
  type SyncStatus,
} from '@/sync';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { Card, ListGroup, ListRowContent } from '@/ui/Card';
import { PageHeader } from '@/ui/PageHeader';
import { MeterBar, ReservedText } from '@/ui/Progress';
import { SyncBadge, getSyncBadgeCopy } from '@/ui/SyncBadge';
import { ACCOUNT_COPY } from './copy';
import { formatLastSynced, useAccountIdentity, useStoredSettings } from './data';
import { OFFLINE_FLOW_BANNER_COPY } from './errors';
import { clearSignOutIntent, useSignOutIntent } from './signOutIntent';
import { KitCheckCard } from './today/KitCheckTodayCard';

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

/** "last synced 5m ago" / "last synced at 9:41" / "not synced yet", for the end of a status line. */
function lastSyncedTail(lastSyncAt: number | null, nowMs?: number): string {
  if (lastSyncAt === null || !Number.isFinite(lastSyncAt)) return 'not synced yet';
  return `last ${formatLastSynced(lastSyncAt, nowMs).replace(/^Synced/, 'synced')}`;
}

/**
 * The status card's first line, derived from the same state as the badge, so the card never says "Synced just now"
 * beside "Syncing…" or "Needs attention" (Q3-1s-9). `offline` is the page's own reading (the browser's offline
 * flag or the engine's offline state), which can be ahead of the engine (Q3-1s-5).
 */
export function accountStatusLine(status: SyncStatus, offline: boolean, nowMs?: number): string {
  if (offline) return `Offline · ${lastSyncedTail(status.lastSyncAt, nowMs)}`;
  switch (status.state) {
    case 'syncing':
      return status.pending > 0
        ? `Syncing ${formatNumber(status.pending)} change${status.pending === 1 ? '' : 's'}…`
        : 'Syncing…';
    case 'retrying':
      return `Retrying sync · ${lastSyncedTail(status.lastSyncAt, nowMs)}`;
    case 'needsAttention':
    case 'updateRequired':
      return `Sync paused · ${lastSyncedTail(status.lastSyncAt, nowMs)}`;
    default:
      return formatLastSynced(status.lastSyncAt, nowMs);
  }
}

/** The server's quota per account, assumed until the summary says otherwise. */
const DEFAULT_QUOTA_BYTES = 50 * 1024 * 1024;
const STORAGE_LOADING = 'Storage use not loaded yet';
const STORAGE_FAILED = "Storage use couldn't be loaded";

/** The longest storage text the quota can produce, for the meter to keep room for. */
function longestSummaryText(quotaBytes: number): string {
  return formatAccountSummaryText({
    username: '',
    createdAt: 0,
    bytesUsed: 9.9 * 1024 * 1024,
    quotaBytes,
    recordCount: 9_999_999,
  });
}

function queuedLine(pending: number): string {
  return `${formatNumber(pending)} local change${pending === 1 ? '' : 's'} queued`;
}

/** What the status line can read before and during the first sync of a page load. */
const LOADING_STATUS_LINES = [formatLastSynced(null), 'Syncing 99 changes…'];

const BANNER_LINK =
  'inline-flex min-h-[44px] items-center rounded-[var(--radius-md)] border border-line-control bg-surface-interactive px-3 text-[length:var(--text-sm)] font-semibold text-fg no-underline hover:bg-surface-interactive-hover motion-safe:transition-colors';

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

function UnverifiedKitReminder({
  recoveryKitCheckedAt,
}: {
  readonly recoveryKitCheckedAt: number | null;
}) {
  if (recoveryKitCheckedAt !== null) return null;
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
  // Read from the row: the boot snapshot showed the wrong kit line for a moment, then moved the rows (ACCOUNT-SHIFT).
  const settings = useStoredSettings();

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  const [summary, setSummary] = useState<AccountSummary | null>(null);
  const [summaryFailed, setSummaryFailed] = useState(false);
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
  const syncNowReasonId = useId();
  const chosenSignOut = useSignOutIntent();

  // Signed in again, or no account left (a remove-all sign-out): a later signed-out state is no longer the user's
  // own sign-out (Q3-1s-4).
  const noAccount = identity === null;
  useEffect(() => {
    if (signedIn || noAccount) clearSignOutIntent();
  }, [signedIn, noAccount]);

  // Bumped after "Sync now" so the summary is fetched again through the effect below, which owns the request.
  const [summaryTick, setSummaryTick] = useState(0);

  useEffect(() => {
    if (!signedIn || offline) return;
    // Aborted in the cleanup (unmount, sign-out, a new fetch): a request left running would be cancelled by the next
    // document navigation, which WebKit reports as a console error (K42).
    const controller = new AbortController();
    void fetchAccountSummary({ signal: controller.signal }).then(
      (res) => {
        if (controller.signal.aborted) return;
        setSummaryFailed(!res.ok);
        if (res.ok) setSummary(res.summary);
      },
      // The sync code itself could not be loaded.
      () => {
        if (!controller.signal.aborted) setSummaryFailed(true);
      },
    );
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
    } catch {
      // `lifecycle.ts` could not load yet (logged by `@/sync`, retried by the boot step); the button comes back and
      // the sync status keeps saying where sync stands, so another tap can try again.
    } finally {
      setSyncingNow(false);
    }
  };

  const badgeCopy = getSyncBadgeCopy(syncStatus);

  return (
    <div className="flex flex-col">
      <PageHeader
        title="Account & Sync"
        sticky
        backLink={{
          to: '/more',
          label: 'More',
          ariaLabel: 'Back to More',
          showLabel: true,
          hideOnDesktop: true,
        }}
        // The page's one sync badge (Q3-1s-10): on phones in the header's status slot (Q3-1-6); on desktop the
        // sidebar shows it, and the status card's text carries the detail.
        status={
          <SyncBadge
            status={syncStatus}
            compact
            className="h-[44px] w-[44px] shrink-0 justify-center gap-0! px-0! [&>span]:hidden"
          />
        }
        statusHideOnDesktop
      />

      <div className="mx-auto flex w-full max-w-[720px] flex-col gap-5 p-4 lg:p-6">
        {identity !== undefined && offline ? (
          // The same notice as the account flows (Q3-1s-5).
          <Banner variant="warning" className="print:hidden">
            {OFFLINE_FLOW_BANNER_COPY}
          </Banner>
        ) : null}
        {identity === undefined ? null : signedIn ? (
          /* State B — Signed in (plus attention banner when applicable) */
          <>
            {syncStatus.state === 'needsAttention' || syncStatus.state === 'updateRequired' ? (
              // Needs attention is the danger tone, like its badge (components.md: danger banner for sync
              // needsAttention), with the way out the copy names (Q3-1s-11).
              <Banner
                variant={syncStatus.state === 'needsAttention' ? 'danger' : 'warning'}
                title="Sync needs attention"
                actions={
                  <Link to="/data" className={BANNER_LINK}>
                    Export data
                  </Link>
                }
              >
                {syncStatus.message ?? badgeCopy.detail}
              </Banner>
            ) : null}

            <Card title={`@${identity.username}`}>
              <div className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-3 text-[length:var(--text-sm)] text-fg-muted">
                  {/* A width that does not follow the text, so "Sync now" stays where it is. Both lines keep the room of
                      what they can read while the page loads, so nothing below moves. A long device name with no space
                      breaks inside the column rather than running under the button. */}
                  <div className="flex min-w-0 flex-1 basis-32 flex-col gap-0.5 [overflow-wrap:anywhere]">
                    <ReservedText reserve={LOADING_STATUS_LINES} className="text-fg">
                      <span data-testid="account-status-line">
                        {accountStatusLine(syncStatus, offline)}
                      </span>
                    </ReservedText>
                    <ReservedText
                      reserve={[`Device: ${identity.deviceName}`, queuedLine(99)]}
                      align="start"
                    >
                      {syncStatus.pending > 0
                        ? queuedLine(syncStatus.pending)
                        : `Device: ${identity.deviceName}`}
                    </ReservedText>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <Button
                      variant="secondary"
                      size="sm"
                      leadingIcon={<RefreshCw className="h-4 w-4" />}
                      isDisabled={syncingNow || offline || syncStatus.state === 'syncing'}
                      {...(offline ? { 'aria-describedby': syncNowReasonId } : {})}
                      onPress={() => {
                        void handleSyncNow();
                      }}
                    >
                      {syncingNow || syncStatus.state === 'syncing' ? 'Syncing…' : 'Sync now'}
                    </Button>
                    {offline ? (
                      <span
                        id={syncNowReasonId}
                        className="text-[length:var(--text-xs)] text-fg-muted"
                      >
                        Needs a connection
                      </span>
                    ) : null}
                  </div>
                </div>

                {offline ? null : (
                  // Drawn before the summary arrives, with room for the longest value, so the answer moves nothing
                  // below: a card that moves under a finger loses the tap (LOST-CLICK).
                  <div className="border-t border-line-subtle pt-3">
                    <MeterBar
                      label="Encrypted storage"
                      value={summary?.bytesUsed ?? 0}
                      maxValue={summary?.quotaBytes ?? 1}
                      valueText={
                        summary
                          ? formatAccountSummaryText(summary)
                          : summaryFailed
                            ? STORAGE_FAILED
                            : STORAGE_LOADING
                      }
                      reserveValueTexts={[
                        longestSummaryText(summary?.quotaBytes ?? DEFAULT_QUOTA_BYTES),
                        STORAGE_LOADING,
                        STORAGE_FAILED,
                      ]}
                    />
                  </div>
                )}
              </div>
            </Card>

            {/* Drawn in one go once the settings are known, so nothing from here down appears late and moves. */}
            {settings === undefined ? null : (
              <>
                <KitCheckCard recoveryKitCheckedAt={settings.recoveryKitCheckedAt} />
                <UnverifiedKitReminder recoveryKitCheckedAt={settings.recoveryKitCheckedAt} />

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
            )}
          </>
        ) : identity !== null ? (
          /* State C — Signed out (kept local data). A sign-out the user chose is calm news, with one "Sign in"; a
             session the server ended keeps the warning and its "Sign in again" (Q3-1s-4). */
          <>
            {chosenSignOut ? (
              <Banner variant="info" title="You're signed out">
                Your data stays on this device. Sign in to resume encrypted sync.
              </Banner>
            ) : (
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
            )}

            <Card title={`@${identity.username}`}>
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
                    {chosenSignOut ? 'Sign in' : 'Sign in again'}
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
                    // A standalone link, so it gets the 44 px row of a tap target (Q4-BUG-2).
                    className={
                      'inline-flex min-h-[44px] items-center ' +
                      'text-[length:var(--text-sm)] font-medium text-accent-text underline'
                    }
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
