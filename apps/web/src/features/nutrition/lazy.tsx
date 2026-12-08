/**
 * Lazy wrappers for the nutrition contributions. The initial bundle carries only these small wrappers; each card and
 * the settings section load on first render, each inside its own Suspense so one slow chunk never blocks another.
 * A failed chunk shows the host's error card, whose "Try again" imports it again (`retryableLazy`).
 */
import { Suspense } from 'react';
import { getBootSnapshot } from '@/db';
import { LoadingSkeleton } from '@/ui/Feedback';
import { retryableLazy } from './lazyChunk';

const NutritionCardChunk = retryableLazy(() => import('./today/NutritionCard'));
const WaterCardChunk = retryableLazy(() => import('./today/WaterCard'));
const DiarySettingsChunk = retryableLazy(() => import('./settings/DiarySettingsSection'));

export function NutritionTodayCard() {
  const { settings, hasSyncedRecords } = getBootSnapshot();
  const heightClass = settings.wellbeing.numbersLight
    ? hasSyncedRecords
      ? 'h-[280px] w-full lg:h-[268px]'
      : 'h-[212px] w-full lg:h-[228px]'
    : hasSyncedRecords
      ? 'h-[432px] w-full lg:h-[300px]'
      : 'h-[248px] w-full lg:h-[264px]';
  return (
    <Suspense fallback={<LoadingSkeleton className={heightClass} label="Loading nutrition" />}>
      <NutritionCardChunk />
    </Suspense>
  );
}

export function WaterTodayCard() {
  return (
    <Suspense
      fallback={<LoadingSkeleton className="h-[152px] w-full lg:h-[144px]" label="Loading water" />}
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
