import { createRoute, lazyRouteComponent, type AnyRoute } from '@tanstack/react-router';
import {
  validateExerciseSearch,
  validateNutritionSearch,
  validateStrengthSearch,
  validateVolumeSearch,
} from './search';

/** `/progress` and its four detail screens. Every screen loads on demand (ARCHITECTURE §3). */
export function progressRoutes(parent: AnyRoute): AnyRoute[] {
  const overview = createRoute({
    getParentRoute: () => parent,
    path: '/progress',
    component: lazyRouteComponent(() => import('./pages/OverviewPage'), 'OverviewPage'),
  });
  const strength = createRoute({
    getParentRoute: () => parent,
    path: '/progress/strength',
    validateSearch: validateStrengthSearch,
    component: lazyRouteComponent(() => import('./pages/StrengthPage'), 'StrengthPage'),
  });
  const exercise = createRoute({
    getParentRoute: () => parent,
    path: '/progress/exercise/$id',
    validateSearch: validateExerciseSearch,
    component: lazyRouteComponent(() => import('./pages/ExercisePage'), 'ExercisePage'),
  });
  const volume = createRoute({
    getParentRoute: () => parent,
    path: '/progress/volume',
    validateSearch: validateVolumeSearch,
    component: lazyRouteComponent(() => import('./pages/VolumePage'), 'VolumePage'),
  });
  const nutrition = createRoute({
    getParentRoute: () => parent,
    path: '/progress/nutrition',
    validateSearch: validateNutritionSearch,
    component: lazyRouteComponent(() => import('./pages/NutritionPage'), 'NutritionPage'),
  });
  return [overview, strength, exercise, volume, nutrition];
}
