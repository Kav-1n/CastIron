/**
 * Lazy wrappers for the nutrition contributions. The initial bundle carries only these small wrappers; each card and
 * the settings section load on first render, each inside its own Suspense so one slow chunk never blocks another.
 */
import { lazy, Suspense } from 'react';
import { LoadingSkeleton } from '@/ui/Feedback';

const NutritionCardChunk = lazy(() => import('./today/NutritionCard'));
const WaterCardChunk = lazy(() => import('./today/WaterCard'));
const DiarySettingsChunk = lazy(() => import('./settings/DiarySettingsSection'));

/** Shared pieces for B5b (library, scan) and B5c, loaded on first render. Wrap them in a Suspense. */
export const LazyServingPicker = lazy(async () => ({
  default: (await import('./add/ServingPicker')).ServingPicker,
}));
export const LazyQuickAddForm = lazy(async () => ({
  default: (await import('./add/QuickAddForm')).QuickAddForm,
}));
export const LazyMultiAdd = lazy(async () => ({
  default: (await import('./add/MultiAddPanel')).MultiAdd,
}));
export const LazyFoodRow = lazy(async () => ({
  default: (await import('./components/FoodRow')).FoodRow,
}));

/** The diary write API (`logEntries`, `entryInput`, `copyEntries`, …), loaded on demand. */
export function loadDiaryData(): Promise<typeof import('./data')> {
  return import('./data');
}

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
