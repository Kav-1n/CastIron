/**
 * The one lazy entry the initial route knows (`routes.tsx`, `TodayCardEntry.tsx`). Each screen is a second-level lazy
 * import in here. Importing the screens straight from the route table would put one long preload list per screen
 * into the initial chunk (about 3 KB raw of chunk indices, ARCHITECTURE §3 / the 200 KB budget); here the initial
 * route holds one short list and the screens' lists load with this chunk.
 */
// eslint-disable-next-line no-restricted-syntax -- the loader is already wrapped in quietChunk (K57), so a pagehide-time rejection never reaches a boundary
import { Suspense, lazy, type ComponentType } from 'react';
import { quietChunk } from '@/lib/quietLazy';

/**
 * A component that loads on first render. React caches a rejected `lazy()` forever, so a failed load swaps in a new
 * `lazy()` for the next mount (the route's or card's Retry remounts it).
 */
export function lazyPage(load: () => Promise<{ readonly default: ComponentType }>): ComponentType {
  const make = (): ComponentType =>
    lazy(() =>
      load().catch((error: unknown) => {
        Inner = make();
        throw error;
      }),
    );
  let Inner = make();
  return function LazyPage() {
    return (
      <Suspense fallback={null}>
        <Inner />
      </Suspense>
    );
  };
}

export const OverviewPage = lazyPage(
  quietChunk(() => import('./pages/OverviewPage').then((mod) => ({ default: mod.OverviewPage }))),
);
export const StrengthPage = lazyPage(
  quietChunk(() => import('./pages/StrengthPage').then((mod) => ({ default: mod.StrengthPage }))),
);
export const ExercisePage = lazyPage(
  quietChunk(() => import('./pages/ExercisePage').then((mod) => ({ default: mod.ExercisePage }))),
);
export const VolumePage = lazyPage(
  quietChunk(() => import('./pages/VolumePage').then((mod) => ({ default: mod.VolumePage }))),
);
export const NutritionPage = lazyPage(
  quietChunk(() => import('./pages/NutritionPage').then((mod) => ({ default: mod.NutritionPage }))),
);
/**
 * The Today card's module, for `TodayCardEntry`: it awaits this inside its own `lazy()`, so its height-matched skeleton
 * covers the whole load. A `lazyPage` here would suspend a second time with a `null` fallback and collapse the card's
 * reserved height for a frame. Left unwrapped on purpose: `TodayCardEntry` wraps the whole two-level load in one
 * `quietChunk`, so a failed card chunk waits one grace period, not two (Q3F-1 m-2).
 */
export const loadTodayCard = () => import('./TodayCard');
