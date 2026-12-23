/**
 * Lazy Suspense host for the Today 90-day recovery-kit check card (`account.kitCheck`).
 */
import { Suspense } from 'react';
import { retryableLazy } from '@/lib/quietLazy';

const LazyKitCheckTodayCard = retryableLazy(() =>
  import('./today/KitCheckTodayCard').then((m) => ({
    default: m.KitCheckTodayCard,
  })),
);

export const preloadKitCheckCard = LazyKitCheckTodayCard.preload;

export function KitCheckTodayCardHost() {
  return (
    <Suspense fallback={null}>
      <LazyKitCheckTodayCard />
    </Suspense>
  );
}
