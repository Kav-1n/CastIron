import type { ReactNode, RefObject } from 'react';
import { Dialog, Popover } from 'react-aria-components';
import { formatLastSynced } from '@/lib/dates';
import { Button } from './Button';
import type { SyncBadgeCopy, SyncBadgeStatus } from './SyncBadge';

export interface SyncBadgePopoverProps {
  readonly isOpen: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly triggerRef: RefObject<HTMLButtonElement | null>;
  readonly status: SyncBadgeStatus;
  readonly copy: SyncBadgeCopy;
  readonly icon: ReactNode;
  readonly onSyncNow?: () => void;
  readonly popoverFooter?: ReactNode;
}

export function SyncBadgePopover({
  isOpen,
  onOpenChange,
  triggerRef,
  status,
  copy,
  icon,
  onSyncNow,
  popoverFooter,
}: SyncBadgePopoverProps) {
  return (
    <Popover
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      triggerRef={triggerRef}
      offset={8}
      className="z-[var(--z-sheet)] w-[300px] max-w-[calc(100vw-2rem)] rounded-[var(--radius-lg)] border border-line bg-surface-overlay p-4 shadow-[var(--shadow-lg)] outline-none"
    >
      <Dialog aria-label="Sync status details" className="flex flex-col gap-3 outline-none">
        <div className="flex items-center gap-2">
          {icon}
          <span className="text-[length:var(--text-base)] font-semibold text-fg">
            {copy.shortLabel}
          </span>
        </div>
        <p className="m-0 text-[length:var(--text-sm)] leading-relaxed text-fg-muted">
          {copy.detail}
        </p>
        {status.pending > 0 ? (
          <p className="m-0 text-[length:var(--text-xs)] text-fg-tertiary">
            Pending local changes: {status.pending}
          </p>
        ) : null}
        {status.lastSyncAt !== null ? (
          <p className="m-0 text-[length:var(--text-xs)] text-fg-tertiary">
            {formatLastSynced(status.lastSyncAt)}
          </p>
        ) : null}
        {onSyncNow && status.state !== 'localOnly' ? (
          <Button variant="secondary" size="sm" onPress={onSyncNow} fullWidth>
            Sync now
          </Button>
        ) : null}
        {popoverFooter ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-line-subtle pt-3">
            {popoverFooter}
          </div>
        ) : null}
      </Dialog>
    </Popover>
  );
}
