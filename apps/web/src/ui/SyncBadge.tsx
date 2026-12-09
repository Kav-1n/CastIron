import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { Button as AriaButton } from 'react-aria-components/Button';
import { Link } from '@tanstack/react-router';
import {
  AlertTriangle,
  ArrowUpCircle,
  CloudCheck,
  CloudOff,
  HardDrive,
  LogIn,
  RefreshCw,
} from 'lucide-react';
import { formatLastSynced } from '@/lib/dates';
import { retryableLazy } from '@/lib/quietLazy';
import { useRestoreFocus } from './focusRestore';
import { announcePolite } from './Toast';

const LazySyncBadgePopover = retryableLazy(() =>
  import('./SyncBadgePopover').then((mod) => ({ default: mod.SyncBadgePopover })),
);

export type SyncBadgeState =
  | 'localOnly'
  | 'signedOut'
  | 'syncing'
  | 'upToDate'
  | 'offline'
  | 'retrying'
  | 'needsAttention'
  | 'updateRequired';

export interface SyncBadgeStatus {
  readonly state: SyncBadgeState;
  readonly pending: number;
  readonly lastSyncAt: number | null;
  readonly message: string | null;
}

export interface SyncBadgeCopy {
  readonly shortLabel: string;
  readonly desktopLabel: string;
  readonly detail: string;
}

/** Single source of sync status labels and expanded copy (`docs/design/content.md` §4.1). */
export function getSyncBadgeCopy(
  status: SyncBadgeStatus,
  nowMs: number = Date.now(),
): SyncBadgeCopy {
  switch (status.state) {
    case 'localOnly':
      return {
        shortLabel: 'Local only',
        desktopLabel: 'Local only',
        detail: 'Saved on this device. Sign in to sync across devices.',
      };
    case 'upToDate':
      return {
        shortLabel: 'Synced',
        desktopLabel: formatLastSynced(status.lastSyncAt, nowMs),
        detail: 'All changes encrypted and backed up.',
      };
    case 'syncing': {
      const label = status.pending > 0 ? `Syncing (${status.pending})…` : 'Syncing…';
      return {
        shortLabel: label,
        desktopLabel: label,
        detail: 'Encrypting and syncing changes.',
      };
    }
    case 'offline': {
      const label = status.pending > 0 ? `Offline · ${status.pending} saved` : 'Offline';
      return {
        shortLabel: label,
        desktopLabel: label,
        detail: "Changes are saved on this device and will sync when you're back online.",
      };
    }
    case 'retrying':
      return {
        shortLabel: 'Retrying sync',
        desktopLabel: 'Retrying sync',
        detail:
          "Couldn't reach the sync server. Your data is safe locally; retrying automatically.",
      };
    case 'signedOut':
      return {
        shortLabel: 'Sign in to sync',
        desktopLabel: 'Sign in to sync',
        detail: 'Your session ended. Local changes are safe—sign in again to resume syncing.',
      };
    case 'needsAttention':
      return {
        shortLabel: 'Sync needs attention',
        desktopLabel: 'Sync needs attention',
        detail: status.message ?? 'Check your account settings to resolve a sync issue.',
      };
    case 'updateRequired':
      return {
        shortLabel: 'Update required',
        desktopLabel: 'Update required',
        detail: 'Update Castiron to keep syncing with your other devices.',
      };
  }
}

const TONE_CLASSES: Readonly<Record<SyncBadgeState, string>> = {
  localOnly: 'bg-surface-sunken text-fg-muted border-line-subtle',
  upToDate: 'bg-success-soft text-success-text border-transparent',
  syncing: 'bg-info-soft text-info-text border-transparent',
  offline: 'bg-surface-sunken text-fg-muted border-line-subtle',
  retrying: 'bg-warning-soft text-warning-text border-transparent',
  signedOut: 'bg-warning-soft text-warning-text border-transparent',
  needsAttention: 'bg-danger-soft text-danger-text border-transparent',
  updateRequired: 'bg-warning-soft text-warning-text border-transparent',
};

function SyncIcon({ state }: { readonly state: SyncBadgeState }) {
  switch (state) {
    case 'localOnly':
      return <HardDrive className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'upToDate':
      return <CloudCheck className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'syncing':
      return <RefreshCw className="h-4 w-4 shrink-0 motion-safe:animate-spin" aria-hidden="true" />;
    case 'offline':
      return <CloudOff className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'retrying':
      return <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'signedOut':
      return <LogIn className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'needsAttention':
      return <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'updateRequired':
      return <ArrowUpCircle className="h-4 w-4 shrink-0" aria-hidden="true" />;
  }
}

export interface SyncBadgeProps {
  readonly status: SyncBadgeStatus;
  readonly compact?: boolean;
  readonly onSyncNow?: () => void;
  readonly popoverFooter?: ReactNode;
  readonly className?: string;
  /**
   * Phone link mode (NAV-1 P8): the badge becomes a link to this path (Account & Sync) instead of opening the
   * details popover. Desktop surfaces leave it unset and keep the popover. The link's name keeps the
   * `Sync status: …` prefix of the button and names the destination as "Account and Sync".
   */
  readonly linkTo?: string;
}

export function SyncBadge({
  status,
  compact = false,
  onSyncNow,
  popoverFooter,
  className = '',
  linkTo,
}: SyncBadgeProps) {
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const copy = getSyncBadgeCopy(status);
  const prevStateRef = useRef<SyncBadgeState>(status.state);

  useEffect(() => {
    if (prevStateRef.current !== status.state) {
      prevStateRef.current = status.state;
      announcePolite(`${copy.shortLabel} — ${copy.detail}`);
    }
  }, [copy.detail, copy.shortLabel, status.state]);

  // Q4-BUG-3: the popover unmounts as soon as it closes, so React Aria cannot restore focus itself; send it back
  // to the badge (Escape, or a click on empty space) the way every dialog and sheet does.
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  useRestoreFocus(isOpen, { opener });

  const label = compact ? copy.shortLabel : copy.desktopLabel;
  const badgeClass = [
    'inline-flex min-h-[44px] min-w-[44px] items-center gap-2 rounded-[var(--radius-full)] border px-3',
    'text-[length:var(--text-xs)] font-semibold motion-safe:transition-colors duration-[var(--duration-fast)]',
    'cursor-pointer select-none hover:brightness-95',
    TONE_CLASSES[status.state],
    className,
  ]
    .join(' ')
    .trim();

  if (linkTo !== undefined) {
    return (
      <Link
        to={linkTo}
        data-ui="control"
        aria-label={`Sync status: ${label}, Account and Sync`}
        className={`${badgeClass} no-underline`}
      >
        <SyncIcon state={status.state} />
        <span className="truncate">{label}</span>
      </Link>
    );
  }
  return (
    <>
      <AriaButton
        ref={triggerRef}
        data-ui="control"
        aria-label={`Sync status: ${label}`}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onPress={() => {
          setOpener(triggerRef.current);
          setIsOpen((prev) => !prev);
        }}
        className={badgeClass}
      >
        <SyncIcon state={status.state} />
        <span className="truncate">{label}</span>
      </AriaButton>
      {isOpen ? (
        <Suspense fallback={null}>
          <LazySyncBadgePopover
            isOpen={isOpen}
            onOpenChange={setIsOpen}
            triggerRef={triggerRef}
            status={status}
            copy={copy}
            icon={<SyncIcon state={status.state} />}
            {...(onSyncNow ? { onSyncNow } : {})}
            {...(popoverFooter !== undefined ? { popoverFooter } : {})}
          />
        </Suspense>
      ) : null}
    </>
  );
}
