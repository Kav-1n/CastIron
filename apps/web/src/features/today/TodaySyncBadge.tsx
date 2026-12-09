import { useSyncStatus } from '@/sync';
import { SyncBadge } from '@/ui/SyncBadge';

export function TodaySyncBadge() {
  const syncStatus = useSyncStatus();
  return (
    <SyncBadge
      status={syncStatus}
      compact
      className="h-[44px] w-[44px] shrink-0 justify-center gap-0! px-0! [&>span]:hidden"
    />
  );
}
