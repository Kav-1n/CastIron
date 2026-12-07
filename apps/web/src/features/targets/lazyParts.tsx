import { lazy, Suspense } from 'react';

const LazyLowIntakeCard = lazy(() =>
  import('./TodayCards').then((module) => ({ default: module.LowIntakeCard })),
);
const LazySetupCard = lazy(() =>
  import('./TodayCards').then((module) => ({ default: module.TargetsSetupCard })),
);
const LazyWellbeingSettings = lazy(() =>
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
