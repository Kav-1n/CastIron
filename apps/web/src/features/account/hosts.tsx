/**
 * Lazy Suspense host for the Today 90-day recovery-kit check card (`account.kitCheck`).
 */
import { Suspense, lazy } from 'react';

const LazyKitCheckTodayCard = lazy(() =>
  import('./today/KitCheckTodayCard').then((m) => ({
    default: m.KitCheckTodayCard,
  })),
);

export function KitCheckTodayCardHost() {
  return (
    <Suspense fallback={null}>
      <LazyKitCheckTodayCard />
    </Suspense>
  );
}
