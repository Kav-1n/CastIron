/**
 * Lazy Suspense host wrappers for Training contributions and cross-feature UI exports
 * so `index.ts` stays pure `.ts` and no training screens, MiniSearch, or React Aria
 * Menu/Select/Popover primitives enter the 200 KB initial route bundle (ADR-0002).
 *
 * Chunk-failure policy (K57 follow-up, M1). `retryableLazy` rethrows a failed chunk, so every host needs a boundary
 * that renders something. Embedded widgets (`MuscleMap`, `ExerciseHistoryPanel`, `GymSwitcher`,
 * `GymEquipmentChecklist`) are never a page's main content, so each sits in a `ChunkCardBoundary`: one inline
 * message with Try again, and the rest of the page stays usable. The floating workout slot is silent when its own
 * light chunk fails (no workout can be known), and the bar's chunk, which loads only during a workout, shows the
 * message in its own boundary inside `ActiveWorkoutSlot`. The Today card
 * already has the Today route's `CardErrorBoundary`, and a Settings section is the page's main content, so those
 * keep their existing fallbacks (the card boundary and the route-level error screen).
 */
import { Suspense } from 'react';
import { useLocation } from '@tanstack/react-router';
import { retryableLazy } from '@/lib/quietLazy';
import { LoadingSkeleton } from '@/ui/Feedback';
import {
  CHUNK_FAILED_EXERCISE_HISTORY,
  CHUNK_FAILED_GYM_EQUIPMENT,
  CHUNK_FAILED_GYM_SWITCHER,
  CHUNK_FAILED_MUSCLE_MAP,
} from './chunkCopy';
import { ChunkCardBoundary } from './components/ChunkCardBoundary';
import type { ExerciseHistoryPanelProps } from './components/ExerciseHistoryPanel';
import type { GymEquipmentChecklistProps } from './components/GymEquipmentChecklist';
import type { GymSwitcherProps } from './components/GymSwitcher';
import type { MuscleMapProps } from './components/MuscleMap';

const LazyActiveWorkoutSlotImpl = retryableLazy(() =>
  import('./components/ActiveWorkoutSlot').then((mod) => ({ default: mod.ActiveWorkoutSlot })),
);

const LazyTrainingTodayCard = retryableLazy(() =>
  import('./today/TrainingTodayCard').then((mod) => ({ default: mod.TrainingTodayCard })),
);

const LazyTrainingSettingsSection = retryableLazy(() =>
  import('./settings/TrainingSettingsSection').then((mod) => ({
    default: mod.TrainingSettingsSection,
  })),
);

const LazyEquipmentSettingsSection = retryableLazy(() =>
  import('./settings/EquipmentSettingsSection').then((mod) => ({
    default: mod.EquipmentSettingsSection,
  })),
);

const LazyMuscleMapImpl = retryableLazy(() =>
  import('./components/MuscleMap').then((mod) => ({ default: mod.MuscleMap })),
);

const LazyExerciseHistoryPanelImpl = retryableLazy(() =>
  import('./components/ExerciseHistoryPanel').then((mod) => ({
    default: mod.ExerciseHistoryPanel,
  })),
);

const LazyGymSwitcherImpl = retryableLazy(() =>
  import('./components/GymSwitcher').then((mod) => ({ default: mod.GymSwitcher })),
);

const LazyGymEquipmentChecklistImpl = retryableLazy(() =>
  import('./components/GymEquipmentChecklist').then((mod) => ({
    default: mod.GymEquipmentChecklist,
  })),
);

export function ActiveWorkoutSlotHost() {
  // A shell slot sits outside the route's error boundary: without this a failed chunk would take the whole app down.
  // This light chunk only checks for an active workout, so its own failure is silent (logged, nothing shown) and it is
  // tried again on the next route. The bar's chunk has its own message boundary inside the slot.
  const pathname = useLocation({ select: (location) => location.pathname });
  return (
    <ChunkCardBoundary silent widget="activeWorkoutSlot" resetKey={pathname}>
      <Suspense fallback={null}>
        <LazyActiveWorkoutSlotImpl />
      </Suspense>
    </ChunkCardBoundary>
  );
}

export const preloadTrainingTodayCard = LazyTrainingTodayCard.preload;

export function TrainingTodayCardHost() {
  return (
    <Suspense
      fallback={
        <LoadingSkeleton className="h-[160px] w-full lg:h-[175px]" label="Loading workout card" />
      }
    >
      <LazyTrainingTodayCard />
    </Suspense>
  );
}

export function TrainingSettingsHost() {
  return (
    <Suspense fallback={<LoadingSkeleton lines={4} label="Loading training settings" />}>
      <LazyTrainingSettingsSection />
    </Suspense>
  );
}

export function EquipmentSettingsHost() {
  return (
    <Suspense fallback={<LoadingSkeleton lines={4} label="Loading gym and equipment settings" />}>
      <LazyEquipmentSettingsSection />
    </Suspense>
  );
}

export function MuscleMap(props: MuscleMapProps) {
  return (
    <ChunkCardBoundary widget="muscleMap" message={CHUNK_FAILED_MUSCLE_MAP}>
      <Suspense fallback={null}>
        <LazyMuscleMapImpl {...props} />
      </Suspense>
    </ChunkCardBoundary>
  );
}

export function ExerciseHistoryPanel(props: ExerciseHistoryPanelProps) {
  return (
    <ChunkCardBoundary widget="exerciseHistory" message={CHUNK_FAILED_EXERCISE_HISTORY}>
      <Suspense fallback={null}>
        <LazyExerciseHistoryPanelImpl {...props} />
      </Suspense>
    </ChunkCardBoundary>
  );
}

export function GymSwitcher(props: GymSwitcherProps) {
  return (
    <ChunkCardBoundary widget="gymSwitcher" message={CHUNK_FAILED_GYM_SWITCHER}>
      <Suspense fallback={null}>
        <LazyGymSwitcherImpl {...props} />
      </Suspense>
    </ChunkCardBoundary>
  );
}

export function GymEquipmentChecklist(props: GymEquipmentChecklistProps) {
  return (
    <ChunkCardBoundary widget="gymEquipment" message={CHUNK_FAILED_GYM_EQUIPMENT}>
      <Suspense fallback={null}>
        <LazyGymEquipmentChecklistImpl {...props} />
      </Suspense>
    </ChunkCardBoundary>
  );
}
