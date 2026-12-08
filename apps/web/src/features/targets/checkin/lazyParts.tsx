import { lazy, Suspense } from 'react';

const LazyDueCard = lazy(() =>
  import('./CheckInDueCard').then((module) => ({ default: module.CheckInDueCard })),
);

/** The Today card of a due check-in; it renders nothing unless the check-in is due, so the fallback is empty. */
export function CheckInDueToday() {
  return (
    <Suspense fallback={null}>
      <LazyDueCard />
    </Suspense>
  );
}
