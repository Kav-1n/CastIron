/**
 * Renders the Body routes in a small router of their own (a feature may not import the app shell). Test-only.
 */
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router';
import { configure, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { vi } from 'vitest';
import { bodyRoutes } from '../routes';

// The default 1 s findBy timeout is shorter than a lazy route plus the first fake-indexeddb open on a loaded host
// (docs/KNOWN_ISSUES.md K24, K28). A passing test never waits this long.
configure({ asyncUtilTimeout: 15_000 });
vi.setConfig({ testTimeout: 30_000 });

export function renderBody(path = '/body') {
  const root = createRootRoute({ component: () => <Outlet /> });
  const router = createRouter({
    routeTree: root.addChildren(bodyRoutes(root)),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  const view = render(<RouterProvider router={router} />);
  return { router, ...view };
}

/** Renders a component under a one-route router (links and `useNavigate` need a router). */
export function renderInRouter(node: ReactNode) {
  const root = createRootRoute({ component: () => <>{node}</> });
  const router = createRouter({
    routeTree: root,
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  return render(<RouterProvider router={router} />);
}
