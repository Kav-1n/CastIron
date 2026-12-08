/**
 * Lazy Suspense hosts for Settings sections and the Today install card so eager registry imports
 * never pull `@/db` or `@castiron/core/schema` into the initial route bundle.
 */
import { Suspense, lazy } from 'react';

const LazyGeneralSection = lazy(() =>
  import('./sections/GeneralSettingsSection').then((m) => ({
    default: m.GeneralSettingsSection,
  })),
);

const LazyPrivacySection = lazy(() =>
  import('./sections/PrivacySettingsSection').then((m) => ({
    default: m.PrivacySettingsSection,
  })),
);

const LazyStorageSection = lazy(() =>
  import('./sections/StorageSettingsSection').then((m) => ({
    default: m.StorageSettingsSection,
  })),
);

const LazyInstallTodayCard = lazy(() =>
  import('./today/InstallTodayCard').then((m) => ({
    default: m.InstallTodayCard,
  })),
);

export function GeneralSettingsHost() {
  return (
    <Suspense fallback={null}>
      <LazyGeneralSection />
    </Suspense>
  );
}

export function PrivacySettingsHost() {
  return (
    <Suspense fallback={null}>
      <LazyPrivacySection />
    </Suspense>
  );
}

export function StorageSettingsHost() {
  return (
    <Suspense fallback={null}>
      <LazyStorageSection />
    </Suspense>
  );
}

export function InstallTodayCardHost() {
  return (
    <Suspense fallback={null}>
      <LazyInstallTodayCard />
    </Suspense>
  );
}
