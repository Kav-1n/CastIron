import { useSyncStatus } from '@/sync';
import { SyncBadge } from '@/ui/SyncBadge';

export function TodaySyncBadge() {
  const syncStatus = useSyncStatus();
  return <SyncBadge status={syncStatus} compact />;
}
