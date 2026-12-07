import { Suspense, lazy } from 'react';

const LazyTodayWeightCard = lazy(() => import('./TodayWeightCard'));

/**
 * The Today card's eager entry. It is only this wrapper: the card, its data hooks and the UI kit stay in a lazy
 * chunk, so the Today route does not pay for the Body feature (ARCHITECTURE §3, 200 KB initial budget).
 */
export function TodayCardEntry() {
  return (
    <Suspense fallback={null}>
      <LazyTodayWeightCard />
    </Suspense>
  );
}
