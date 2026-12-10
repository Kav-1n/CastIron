import { type ComponentType, type ReactNode } from 'react';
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
import { SINGLETON_IDS } from '@castiron/core/schema/base';
import { gymFromPreset } from '@castiron/core/training';
import { getSettings, put } from '@/db';
import { ToastRegion as DefaultToastRegion } from '@/ui/Toast';
import { writeGyms } from '../gymWrite';
import { PROGRAM_COPY } from '../progression/copy';
import {
  makeCatalogExercise,
  makeUuid,
  resetTrainingTestDb,
  seedCatalogExercises,
} from '../test/fixtures';

function renderWithRouter(ui: ReactNode, ToastComp: ComponentType = DefaultToastRegion) {
  const rootRoute = createRootRoute({
    component: () => (
      <>
        <Outlet />
        <ToastComp />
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

describe('TrainingTodayCard cold first-tap pending, chunk resilience, and errors (K100)', () => {
  beforeEach(async () => {
    await resetTrainingTestDb();
  });

  it('shows aria-busy + aria-disabled (no native disabled) and prevents double start (m3)', async () => {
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
      expect(btn).toHaveAttribute('aria-busy', 'true');
      expect(btn).toHaveAttribute('aria-disabled', 'true');
      expect(btn).not.toBeDisabled();
    });
    expect(startEmptyWorkout).toHaveBeenCalledTimes(1);

    deferred.resolve({ id: 'w-1' });
    expect(await screen.findByText('Workout page')).toBeInTheDocument();
    vi.doUnmock('../actions');
  });

  it('keeps Training card usable and starts without check-in when ReadinessBridge fails (M1)', async () => {
    vi.resetModules();
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const settings = await getSettings();
    await put('settings', {
      ...settings,
      id: SINGLETON_IDS.settings,
      training: { ...settings.training, readinessPrompt: true },
    });

    const startEmptyWorkout = vi.fn(() => Promise.resolve({ id: 'w-fallback' }));
    vi.doMock('../actions', () => ({ startEmptyWorkout }));
    vi.doMock('./ReadinessBridge', () =>
      Promise.reject(new Error('Failed to fetch dynamically imported module: ReadinessBridge.js')),
    );

    const { TrainingTodayCard } = await import('./TrainingTodayCard');
    renderWithRouter(<TrainingTodayCard />);

    const btn = await screen.findByRole('button', { name: 'Start empty workout' });
    // Let the silent boundary catch the bridge failure; the card and Start button must stay.
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.getByRole('heading', { level: 2, name: "Today's workout" })).toBeInTheDocument();
    expect(btn).toBeInTheDocument();

    fireEvent.click(btn);
    expect(await screen.findByText('Workout page', {}, { timeout: 6000 })).toBeInTheDocument();
    expect(startEmptyWorkout).toHaveBeenCalledWith({ readiness: null });

    errSpy.mockRestore();
    vi.doUnmock('./ReadinessBridge');
    vi.doUnmock('../actions');
  });

  it('shows friendly copy for chunk-load errors and preserves domain error messages (m2)', async () => {
    vi.resetModules();
    let mode: 'chunk' | 'domain' = 'chunk';
    vi.doMock('../actions', () => ({
      startEmptyWorkout: () =>
        mode === 'chunk'
          ? Promise.reject(
              new Error('Failed to fetch dynamically imported module: http://localhost/actions.js'),
            )
          : Promise.reject(new Error('Workout limit reached')),
    }));

    const [{ TrainingTodayCard }, { ToastRegion }] = await Promise.all([
      import('./TrainingTodayCard'),
      import('@/ui/Toast'),
    ]);
    renderWithRouter(<TrainingTodayCard />, ToastRegion);

    const btn = await screen.findByRole('button', { name: 'Start empty workout' });
    fireEvent.click(btn);

    expect(await screen.findByText(PROGRAM_COPY.couldNotStartWorkout)).toBeInTheDocument();
    expect(
      screen.queryByText(/Failed to fetch dynamically imported module/),
    ).not.toBeInTheDocument();

    mode = 'domain';
    fireEvent.click(btn);
    expect(await screen.findByText('Workout limit reached')).toBeInTheDocument();
    vi.doUnmock('../actions');
  });

  async function seedUnfittingScheduledRoutine() {
    const bench = makeCatalogExercise('fx:Bench_Press', {
      equipment: 'barbell',
      needs: ['bench', 'rack'],
    });
    await seedCatalogExercises([bench]);
    const bwGym = gymFromPreset('dumbbellsBench', { id: makeUuid(801), name: 'Dumbbells' });
    await writeGyms({ activeId: bwGym.id, list: [bwGym] });

    const routineId = makeUuid(802);
    await put('routines', {
      id: routineId,
      name: 'Upper A',
      folder: '',
      notes: '',
      archived: false,
      exercises: [
        {
          key: makeUuid(803),
          exerciseId: bench.id,
          supersetGroup: null,
          restSec: 90,
          notes: '',
          sets: [],
          progression: { rule: 'none', increment: null },
        },
      ],
    });
    await put('programs', {
      id: makeUuid(804),
      name: 'PPL',
      templateId: null,
      routineIds: [routineId],
      schedule: { type: 'rotation' },
      startDay: '2026-12-01',
      deloadEveryWeeks: null,
      active: true,
      endedDay: null,
      schemeState: {},
    });
  }

  it('keeps Start aria-busy while StartRoutineSheet chunk is held until sheet renders (r1)', async () => {
    vi.resetModules();
    await seedUnfittingScheduledRoutine();

    const deferred = Promise.withResolvers<{
      StartRoutineSheet: ComponentType<{ readonly isOpen: boolean }>;
    }>();
    vi.doMock('../programs/StartRoutineSheet', () => deferred.promise);

    const { TrainingTodayCard } = await import('./TrainingTodayCard');
    renderWithRouter(<TrainingTodayCard />);

    const startBtn = await screen.findByRole('button', { name: 'Start Upper A' });
    fireEvent.click(startBtn);

    await waitFor(() => {
      expect(startBtn).toHaveAttribute('aria-busy', 'true');
      expect(startBtn).toHaveAttribute('aria-disabled', 'true');
      expect(startBtn).not.toBeDisabled();
    });
    await new Promise((r) => setTimeout(r, 30));
    expect(startBtn).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    deferred.resolve({
      StartRoutineSheet: ({ isOpen }) => (isOpen ? <div role="dialog">Start options</div> : null),
    });

    expect(await screen.findByRole('dialog')).toHaveTextContent('Start options');
    await waitFor(() => {
      expect(startBtn).not.toHaveAttribute('aria-busy', 'true');
    });
    vi.doUnmock('../programs/StartRoutineSheet');
  });

  it('isolates StartRoutineSheet chunk failure with inline Retry and no toast (m1, r1)', async () => {
    vi.resetModules();
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    await seedUnfittingScheduledRoutine();

    vi.doMock('../programs/StartRoutineSheet', () =>
      Promise.reject(
        new Error('Failed to fetch dynamically imported module: StartRoutineSheet.js'),
      ),
    );

    const [{ TrainingTodayCard }, { ToastRegion }] = await Promise.all([
      import('./TrainingTodayCard'),
      import('@/ui/Toast'),
    ]);
    renderWithRouter(<TrainingTodayCard />, ToastRegion);

    const startBtn = await screen.findByRole('button', { name: 'Start Upper A' });
    fireEvent.click(startBtn);

    const errBox = await screen.findByTestId('chunk-card-error', {}, { timeout: 6000 });
    expect(errBox).toHaveTextContent("Couldn't open the start options.");
    expect(screen.getByRole('button', { name: PROGRAM_COPY.skipDayLabel })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.queryByText(PROGRAM_COPY.couldNotStartWorkout)).not.toBeInTheDocument();
    expect(document.querySelector('[data-ui="toast"]')).toBeNull();
    expect(screen.getByRole('alert')).toBeEmptyDOMElement();

    errSpy.mockRestore();
    vi.doUnmock('../programs/StartRoutineSheet');
  });
});
