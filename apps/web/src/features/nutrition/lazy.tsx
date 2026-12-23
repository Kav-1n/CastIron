/**
 * Lazy wrappers for the nutrition contributions. The initial bundle carries only these small wrappers; each card and
 * the settings section load on first render, each inside its own Suspense so one slow chunk never blocks another.
 * A failed chunk shows the host's error card, whose "Try again" imports it again (`retryableLazy`).
 */
import { Suspense } from 'react';
import { LoadingSkeleton } from '@/ui/Feedback';
import { retryableLazy } from './lazyChunk';

const NutritionCardChunk = retryableLazy(() => import('./today/NutritionCard'));
const WaterCardChunk = retryableLazy(() => import('./today/WaterCard'));
const DiarySettingsChunk = retryableLazy(() => import('./settings/DiarySettingsSection'));

export const preloadNutritionCard = NutritionCardChunk.preload;
export const preloadWaterCard = WaterCardChunk.preload;

export function NutritionTodayCard() {
  return (
    <Suspense
      fallback={
        <LoadingSkeleton className="h-[283px] w-full lg:h-[299px]" label="Loading nutrition" />
      }
    >
      <NutritionCardChunk />
    </Suspense>
  );
}

export function WaterTodayCard() {
  return (
    <Suspense
      fallback={<LoadingSkeleton className="h-[150px] w-full lg:h-[166px]" label="Loading water" />}
    >
      <WaterCardChunk />
    </Suspense>
  );
}

export function DiarySettings() {
  return (
    <Suspense fallback={<LoadingSkeleton lines={4} label="Loading diary settings" />}>
      <DiarySettingsChunk />
    </Suspense>
  );
}
