import { Suspense } from 'react';
import { getBootSnapshot } from '@/db';
import { retryableLazy } from '@/lib/quietLazy';
import { LoadingSkeleton } from '@/ui/Feedback';

const LazyTodayWeightCard = retryableLazy(() => import('./TodayWeightCard'));

export const preloadTodayWeightCard = LazyTodayWeightCard.preload;

/**
 * The Today card's eager entry. It is only this wrapper: the card, its data hooks and the UI kit stay in a lazy
 * chunk, so the Today route does not pay for the Body feature (ARCHITECTURE §3, 200 KB initial budget).
 *
 * Reserves the card's real height while loading (A5 CLS < 0.05), except in Numbers-light mode where the card
 * renders nothing so reserving height would cause a downward shift on mount.
 */
export function TodayCardEntry() {
  const { settings, hasSyncedRecords } = getBootSnapshot();
  if (settings.wellbeing.numbersLight) {
    return (
      <Suspense fallback={null}>
        <LazyTodayWeightCard />
      </Suspense>
    );
  }
  const heightClass = hasSyncedRecords
    ? 'h-[373px] w-full lg:h-[389px]'
    : 'h-[180px] w-full lg:h-[196px]';
  return (
    <Suspense fallback={<LoadingSkeleton className={heightClass} label="Loading weight trend" />}>
      <LazyTodayWeightCard />
    </Suspense>
  );
}
