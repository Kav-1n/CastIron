/**
 * Lazy wrappers for the nutrition contributions. The initial bundle carries only these small wrappers; each card and
 * the settings section load on first render, each inside its own Suspense so one slow chunk never blocks another.
 */
import { lazy, Suspense } from 'react';
import { LoadingSkeleton } from '@/ui/Feedback';
import { quietChunk } from './lazyChunk';

const NutritionCardChunk = lazy(quietChunk(() => import('./today/NutritionCard')));
const WaterCardChunk = lazy(quietChunk(() => import('./today/WaterCard')));
const DiarySettingsChunk = lazy(quietChunk(() => import('./settings/DiarySettingsSection')));

export function NutritionTodayCard() {
  return (
    <Suspense fallback={<LoadingSkeleton lines={3} label="Loading nutrition" />}>
      <NutritionCardChunk />
    </Suspense>
  );
}

export function WaterTodayCard() {
  return (
    <Suspense fallback={<LoadingSkeleton lines={2} label="Loading water" />}>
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
