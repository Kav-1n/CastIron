/**
 * Lazy Suspense host wrappers for Training contributions and cross-feature UI exports
 * so `index.ts` stays pure `.ts` and no training screens, MiniSearch, or React Aria
 * Menu/Select/Popover primitives enter the 200 KB initial route bundle (ADR-0002).
 */
import { Suspense, lazy } from 'react';
import { LoadingSkeleton } from '@/ui/Feedback';
import type { ExerciseHistoryPanelProps } from './components/ExerciseHistoryPanel';
import type { GymEquipmentChecklistProps } from './components/GymEquipmentChecklist';
import type { GymSwitcherProps } from './components/GymSwitcher';
import type { MuscleMapProps } from './components/MuscleMap';

const LazyActiveWorkoutSlotImpl = lazy(() =>
  import('./components/ActiveWorkoutSlot').then((mod) => ({ default: mod.ActiveWorkoutSlot })),
);

const LazyTrainingTodayCard = lazy(() =>
  import('./today/TrainingTodayCard').then((mod) => ({ default: mod.TrainingTodayCard })),
);

const LazyTrainingSettingsSection = lazy(() =>
  import('./settings/TrainingSettingsSection').then((mod) => ({
    default: mod.TrainingSettingsSection,
  })),
);

const LazyEquipmentSettingsSection = lazy(() =>
  import('./settings/EquipmentSettingsSection').then((mod) => ({
    default: mod.EquipmentSettingsSection,
  })),
);

const LazyMuscleMapImpl = lazy(() =>
  import('./components/MuscleMap').then((mod) => ({ default: mod.MuscleMap })),
);

const LazyExerciseHistoryPanelImpl = lazy(() =>
  import('./components/ExerciseHistoryPanel').then((mod) => ({
    default: mod.ExerciseHistoryPanel,
  })),
);

const LazyGymSwitcherImpl = lazy(() =>
  import('./components/GymSwitcher').then((mod) => ({ default: mod.GymSwitcher })),
);

const LazyGymEquipmentChecklistImpl = lazy(() =>
  import('./components/GymEquipmentChecklist').then((mod) => ({
    default: mod.GymEquipmentChecklist,
  })),
);

export function ActiveWorkoutSlotHost() {
  return (
    <Suspense fallback={null}>
      <LazyActiveWorkoutSlotImpl />
    </Suspense>
  );
}

export function TrainingTodayCardHost() {
  return (
    <Suspense fallback={<LoadingSkeleton className="h-32 w-full" label="Loading workout card" />}>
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
    <Suspense fallback={null}>
      <LazyMuscleMapImpl {...props} />
    </Suspense>
  );
}

export function ExerciseHistoryPanel(props: ExerciseHistoryPanelProps) {
  return (
    <Suspense fallback={null}>
      <LazyExerciseHistoryPanelImpl {...props} />
    </Suspense>
  );
}

export function GymSwitcher(props: GymSwitcherProps) {
  return (
    <Suspense fallback={null}>
      <LazyGymSwitcherImpl {...props} />
    </Suspense>
  );
}

export function GymEquipmentChecklist(props: GymEquipmentChecklistProps) {
  return (
    <Suspense fallback={null}>
      <LazyGymEquipmentChecklistImpl {...props} />
    </Suspense>
  );
}
