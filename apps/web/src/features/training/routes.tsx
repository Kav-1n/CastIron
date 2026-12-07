/**
 * Training feature route tree (ARCHITECTURE §3.3, B6a deliverable 1).
 *
 * Every screen loads lazily via `lazyRouteComponent` so zero feature screen code enters
 * the 200 KB initial bundle. Route search parameters are validated with plain, zod-free
 * parsers (`parseExercisesSearch`, `parseHistorySearch`) that never throw and drop
 * unknown or malformed values — keeping `zod`, `@castiron/core/schema` runtime values,
 * and `@/db` completely out of the initial entry chunk (B4c bundle guard).
 *
 * Extension seam for B6b: append `/train/routines`, `/train/routines/$id`, `/train/programs`,
 * and `/train/programs/$id` directly into the array returned by `createTrainingRoutes(parent)`.
 */
import { createRoute, lazyRouteComponent, type AnyRoute } from '@tanstack/react-router';
import type { Equipment, Muscle } from '@castiron/core/schema';

export const SEARCH_PARAM_MAX = 200;

/** Local mirror of `Muscle.options` (verified equal in `training-core.test.ts`) to avoid pulling Zod into entry. */
export const ROUTE_MUSCLES: readonly Muscle[] = [
  'abdominals',
  'abductors',
  'adductors',
  'biceps',
  'calves',
  'chest',
  'forearms',
  'glutes',
  'hamstrings',
  'lats',
  'lower-back',
  'middle-back',
  'neck',
  'quadriceps',
  'shoulders',
  'traps',
  'triceps',
] as const;

/** Local mirror of `Equipment.options` (verified equal in `training-core.test.ts`) to avoid pulling Zod into entry. */
export const ROUTE_EQUIPMENT: readonly Equipment[] = [
  'barbell',
  'ezBar',
  'dumbbell',
  'kettlebell',
  'cable',
  'machine',
  'smith',
  'band',
  'bodyweight',
  'other',
] as const;

export interface ExercisesSearch {
  readonly q?: string;
  readonly muscle?: Muscle;
  readonly equipment?: Equipment;
  readonly custom?: boolean;
  readonly fits?: boolean;
  readonly selected?: string;
}

export interface HistorySearch {
  readonly q?: string;
  readonly selected?: string;
}

function optionalString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  return value.length > 0 && value.length <= SEARCH_PARAM_MAX ? value : undefined;
}

function optionalBool(value: unknown): boolean | undefined {
  if (value === true || value === 'true' || value === '1') return true;
  if (value === false || value === 'false' || value === '0') return false;
  return undefined;
}

function oneOf<T extends string>(values: readonly T[], value: unknown): T | undefined {
  return typeof value === 'string' && (values as readonly string[]).includes(value)
    ? (value as T)
    : undefined;
}

/** Parses `/train/exercises` search params without Zod; never throws, drops unknown or malformed values. */
export function parseExercisesSearch(search: Record<string, unknown>): ExercisesSearch {
  const q = optionalString(search['q']);
  const muscle = oneOf(ROUTE_MUSCLES, search['muscle']);
  const equipment = oneOf(ROUTE_EQUIPMENT, search['equipment']);
  const custom = optionalBool(search['custom']);
  const fits = optionalBool(search['fits']);
  const selected = optionalString(search['selected']);
  return {
    ...(q !== undefined ? { q } : {}),
    ...(muscle !== undefined ? { muscle } : {}),
    ...(equipment !== undefined ? { equipment } : {}),
    ...(custom !== undefined ? { custom } : {}),
    ...(fits !== undefined ? { fits } : {}),
    ...(selected !== undefined ? { selected } : {}),
  };
}

/** Parses `/train/history` search params without Zod; never throws, drops unknown or malformed values. */
export function parseHistorySearch(search: Record<string, unknown>): HistorySearch {
  const q = optionalString(search['q']);
  const selected = optionalString(search['selected']);
  return {
    ...(q !== undefined ? { q } : {}),
    ...(selected !== undefined ? { selected } : {}),
  };
}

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
    validateSearch: parseHistorySearch,
    component: lazyRouteComponent(() => import('./history/HistoryPage'), 'HistoryPage'),
  });

  const exercisesRoute = createRoute({
    getParentRoute: () => parent,
    path: '/train/exercises',
    validateSearch: parseExercisesSearch,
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
