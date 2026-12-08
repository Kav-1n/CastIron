import type { ReactNode } from 'react';
import { useSyncStatus } from '@/sync/status';
import { SyncBadge } from '@/ui/SyncBadge';

export interface SidebarSyncBadgeProps {
  readonly popoverFooter: ReactNode;
}

export function SidebarSyncBadge({ popoverFooter }: SidebarSyncBadgeProps) {
  const syncStatus = useSyncStatus();
  return (
    <SyncBadge status={syncStatus} className="w-full justify-start" popoverFooter={popoverFooter} />
  );
}
