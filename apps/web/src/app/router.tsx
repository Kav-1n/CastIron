import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  type RouterHistory,
} from '@tanstack/react-router';
import { Home, NotFound, Shell } from '@/app/Shell';

// Code-based route tree (no codegen). Feature areas add their routes here as they land.
const rootRoute = createRootRoute({ component: Shell, notFoundComponent: NotFound });

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: Home,
});

const routeTree = rootRoute.addChildren([indexRoute]);

export function createAppRouter(history?: RouterHistory) {
  return createRouter({ routeTree, defaultPreload: 'intent', ...(history ? { history } : {}) });
}

export const router = createAppRouter();

/** A router on in-memory history, for component tests. */
export function createTestRouter(initialPath = '/') {
  return createAppRouter(createMemoryHistory({ initialEntries: [initialPath] }));
}

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
