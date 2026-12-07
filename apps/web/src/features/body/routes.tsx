import { createRoute, lazyRouteComponent, type AnyRoute } from '@tanstack/react-router';
import { validateBodySearch } from './search';

/** `/body` (weight trend, measurements) and `/body/photos`. Both screens load on demand. */
export function bodyRoutes(parent: AnyRoute): AnyRoute[] {
  const body = createRoute({
    getParentRoute: () => parent,
    path: '/body',
    validateSearch: validateBodySearch,
    component: lazyRouteComponent(() => import('./BodyPage'), 'BodyPage'),
  });
  const photos = createRoute({
    getParentRoute: () => parent,
    path: '/body/photos',
    component: lazyRouteComponent(() => import('./photos/PhotosPage'), 'PhotosPage'),
  });
  return [body, photos];
}
