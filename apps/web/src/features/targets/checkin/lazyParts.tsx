import { Suspense } from 'react';
import { retryableLazy } from '@/lib/quietLazy';

const LazyDueCard = retryableLazy(() =>
  import('./CheckInDueCard').then((module) => ({ default: module.CheckInDueCard })),
);

export const preloadCheckInDueCard = LazyDueCard.preload;

/** The Today card of a due check-in; it renders nothing unless the check-in is due, so the fallback is empty. */
export function CheckInDueToday() {
  return (
    <Suspense fallback={null}>
      <LazyDueCard />
    </Suspense>
  );
}
