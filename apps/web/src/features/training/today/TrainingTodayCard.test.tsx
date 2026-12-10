import { type ReactNode } from 'react';
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastRegion } from '@/ui/Toast';
import { resetTrainingTestDb } from '../test/fixtures';

function renderWithRouter(ui: ReactNode) {
  const rootRoute = createRootRoute({
    component: () => (
      <>
        <Outlet />
        <ToastRegion />
      </>
    ),
  });
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/today',
    component: () => ui,
  });
  const workoutRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/train/workout/$id',
    component: () => <div>Workout page</div>,
  });
  const routeTree = rootRoute.addChildren([indexRoute, workoutRoute]);
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ['/today'] }),
  });
  return render(<RouterProvider router={router} />);
}

describe('TrainingTodayCard cold first-tap pending and double-tap guards (K100)', () => {
  beforeEach(async () => {
    await resetTrainingTestDb();
  });

  it('shows disabled + aria-busy immediately and prevents double start on Start empty workout', async () => {
    vi.resetModules();
    const deferred = Promise.withResolvers<{ id: string }>();
    const startEmptyWorkout = vi.fn(() => deferred.promise);
    vi.doMock('../actions', () => ({ startEmptyWorkout }));

    const { TrainingTodayCard } = await import('./TrainingTodayCard');
    renderWithRouter(<TrainingTodayCard />);

    const btn = await screen.findByRole('button', { name: 'Start empty workout' });
    fireEvent.click(btn);
    fireEvent.click(btn);

    await waitFor(() => {
      expect(btn).toBeDisabled();
      expect(btn).toHaveAttribute('aria-busy', 'true');
    });
    expect(startEmptyWorkout).toHaveBeenCalledTimes(1);

    deferred.resolve({ id: 'w-1' });
    expect(await screen.findByText('Workout page')).toBeInTheDocument();
    vi.doUnmock('../actions');
  });
});
