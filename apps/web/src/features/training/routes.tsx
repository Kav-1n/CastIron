/**
 * Training feature route tree (ARCHITECTURE §3.3, B6a deliverable 1).
 *
 * Every screen loads lazily via `lazyRouteComponent` so zero feature screen code enters
 * the 200 KB initial bundle. Every search parameter is validated with Zod (`@castiron/core/schema`).
 *
 * Extension seam for B6b: append `/train/routines`, `/train/routines/$id`, `/train/programs`,
 * and `/train/programs/$id` directly into the array returned by `createTrainingRoutes(parent)`.
 */
import { createRoute, lazyRouteComponent, type AnyRoute } from '@tanstack/react-router';
import { Equipment, Muscle, z } from '@castiron/core/schema';

const optionalString = z.preprocess(
  (v) => (typeof v === 'string' && v.length > 0 ? v : undefined),
  z.string().max(200).optional(),
);

const optionalBool = z.preprocess((v) => {
  if (v === true || v === 'true' || v === '1') return true;
  if (v === false || v === 'false' || v === '0') return false;
  return undefined;
}, z.boolean().optional());

const optionalMuscle = z.preprocess(
  (v) => (typeof v === 'string' && Muscle.safeParse(v).success ? v : undefined),
  Muscle.optional(),
);

const optionalEquipment = z.preprocess(
  (v) => (typeof v === 'string' && Equipment.safeParse(v).success ? v : undefined),
  Equipment.optional(),
);

export const exercisesSearchSchema = z.object({
  q: optionalString,
  muscle: optionalMuscle,
  equipment: optionalEquipment,
  custom: optionalBool,
  fits: optionalBool,
  selected: optionalString,
});

export const historySearchSchema = z.object({
  q: optionalString,
  selected: optionalString,
});

export function createTrainingRoutes(parent: AnyRoute): readonly AnyRoute[] {
  const trainHubRoute = createRoute({
    getParentRoute: () => parent,
    path: '/train',
    component: lazyRouteComponent(() => import('./hub/TrainHubPage'), 'TrainHubPage'),
  });

  const workoutRoute = createRoute({
    getParentRoute: () => parent,
    path: '/train/workout/$id',
    component: lazyRouteComponent(() => import('./logger/WorkoutLoggerPage'), 'WorkoutLoggerPage'),
  });

  const historyRoute = createRoute({
    getParentRoute: () => parent,
    path: '/train/history',
    validateSearch: (search) => historySearchSchema.parse(search),
    component: lazyRouteComponent(() => import('./history/HistoryPage'), 'HistoryPage'),
  });

  const exercisesRoute = createRoute({
    getParentRoute: () => parent,
    path: '/train/exercises',
    validateSearch: (search) => exercisesSearchSchema.parse(search),
    component: lazyRouteComponent(() => import('./exercises/ExercisesPage'), 'ExercisesPage'),
  });

  const exerciseDetailRoute = createRoute({
    getParentRoute: () => parent,
    path: '/train/exercises/$id',
    component: lazyRouteComponent(
      () => import('./exercises/ExerciseDetailPage'),
      'ExerciseDetailPage',
    ),
  });

  return [trainHubRoute, workoutRoute, historyRoute, exercisesRoute, exerciseDetailRoute];
}
