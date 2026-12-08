import { Suspense } from 'react';
import { retryableLazy } from '@/lib/quietLazy';

const LazyLowIntakeCard = retryableLazy(() =>
  import('./TodayCards').then((module) => ({ default: module.LowIntakeCard })),
);
const LazySetupCard = retryableLazy(() =>
  import('./TodayCards').then((module) => ({ default: module.TargetsSetupCard })),
);
const LazyWellbeingSettings = retryableLazy(() =>
  import('./wellbeing/WellbeingSettings').then((module) => ({ default: module.WellbeingSettings })),
);

/** The WB-5 check-in card; the card renders nothing unless the intake has been low, so the fallback is empty. */
export function LowIntakeCard() {
  return (
    <Suspense fallback={null}>
      <LazyLowIntakeCard />
    </Suspense>
  );
}

export function TargetsSetupToday() {
  return (
    <Suspense fallback={null}>
      <LazySetupCard />
    </Suspense>
  );
}

export function WellbeingSection() {
  return (
    <Suspense fallback={null}>
      <LazyWellbeingSettings />
    </Suspense>
  );
}
