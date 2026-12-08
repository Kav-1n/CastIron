import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ExerciseHistoryPanel } from '@/features/training';
import { BENCH_ID, ago, freshDb, putSession, putSettings, seedCatalog } from '../test/helpers';

const href = `/progress/exercise/${encodeURIComponent(BENCH_ID)}`;

describe('Full history link in the training exercise history panel', () => {
  beforeAll(async () => {
    await import('@/features/training/components/ExerciseHistoryPanel');
  }, 180_000);

  beforeEach(async () => {
    await freshDb();
    await seedCatalog();
    await putSettings({});
    await putSession(ago(3), BENCH_ID, 80, 8, 3);
  });

  it('is a plain link when the panel renders outside a router', async () => {
    render(<ExerciseHistoryPanel exerciseId={BENCH_ID} />);
    const link = await screen.findByRole('link', { name: 'Full history' });
    expect(link).toHaveAttribute('href', href);
  });

  it('navigates inside the router without a page load', async () => {
    const user = userEvent.setup();
    const root = createRootRoute({ component: () => <Outlet /> });
    const panel = createRoute({
      getParentRoute: () => root,
      path: '/',
      component: () => <ExerciseHistoryPanel exerciseId={BENCH_ID} />,
    });
    const target = createRoute({
      getParentRoute: () => root,
      path: '/progress/exercise/$id',
      component: () => <p>progress exercise</p>,
    });
    const router = createRouter({
      routeTree: root.addChildren([panel, target]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    });
    render(<RouterProvider router={router} />);
    await user.click(await screen.findByRole('link', { name: 'Full history' }));
    expect(await screen.findByText('progress exercise')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(
      `/progress/exercise/${encodeURIComponent(BENCH_ID)}`,
    );
  });
});
