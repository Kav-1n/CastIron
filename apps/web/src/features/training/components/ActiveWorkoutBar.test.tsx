/**
 * ActiveWorkoutBar on its workout's own logger route: hidden at every width while no rest timer runs and no
 * completion banner shows (the logger's sticky header / KPI strip already shows the workout), kept on every
 * other route and whenever a timer runs.
 */
import { type ReactNode } from 'react';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
} from '@tanstack/react-router';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DESKTOP_MEDIA_QUERY } from '@/lib/useIsDesktop';
import { getDb, put, setMeta } from '@/db';
import { useActiveWorkouts } from '../data';
import { makeUuid, makeWorkoutInput, resetTrainingTestDb } from '../test/fixtures';
import { ActiveWorkoutBar } from './ActiveWorkoutBar';

function stubViewport(desktop: boolean): void {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      media: query,
      matches: query === DESKTOP_MEDIA_QUERY ? desktop : false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

function renderAt(ui: ReactNode, path: string) {
  const root = createRootRoute({ component: () => <Outlet /> });
  const catchAll = createRoute({
    getParentRoute: () => root,
    path: '$',
    component: () => <>{ui}</>,
  });
  const router = createRouter({
    routeTree: root.addChildren([catchAll]),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  return render(<RouterProvider router={router} />);
}

function LoadedProbe() {
  const active = useActiveWorkouts();
  return active !== undefined && active.length > 0 ? <span data-testid="active-loaded" /> : null;
}

async function startWorkout(): Promise<string> {
  const record = await put(
    'workouts',
    makeWorkoutInput({ id: makeUuid(1301), name: 'Bar Visibility', status: 'active' }),
  );
  return record.id;
}

async function startRestTimer(workoutId: string): Promise<void> {
  await setMeta(getDb(), 'restTimer', {
    workoutId,
    exerciseKey: makeUuid(1302),
    startedAt: Date.now(),
    endsAt: Date.now() + 90_000,
    durationSec: 90,
    pausedRemainingSec: null,
  });
}

describe('ActiveWorkoutBar on the logger route', () => {
  beforeEach(async () => {
    await resetTrainingTestDb();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('hides on desktop while no rest timer runs, and shows again once one starts', async () => {
    stubViewport(true);
    const id = await startWorkout();
    renderAt(
      <>
        <ActiveWorkoutBar />
        <LoadedProbe />
      </>,
      `/train/workout/${id}`,
    );
    // Without the hide the bar would render as soon as the same live query returns the workout.
    expect(await screen.findByTestId('active-loaded')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Active workout and rest timer' })).toBeNull();

    await startRestTimer(id);
    expect(
      await screen.findByRole('button', { name: '−15s — Subtract 15 seconds from rest timer' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: '+15s — Add 15 seconds to rest timer' }),
    ).toBeInTheDocument();
  });

  it('hides on phone while no rest timer runs, and shows again once one starts', async () => {
    stubViewport(false);
    const id = await startWorkout();
    renderAt(
      <>
        <ActiveWorkoutBar />
        <LoadedProbe />
      </>,
      `/train/workout/${id}`,
    );
    expect(await screen.findByTestId('active-loaded')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Active workout and rest timer' })).toBeNull();

    await startRestTimer(id);
    expect(
      await screen.findByRole('button', { name: '−15s — Subtract 15 seconds from rest timer' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: '+15s — Add 15 seconds to rest timer' }),
    ).toBeInTheDocument();
  });

  it('keeps the bar on phone on every other route', async () => {
    stubViewport(false);
    await startWorkout();
    renderAt(<ActiveWorkoutBar />, '/train');
    expect(await screen.findByRole('button', { name: 'Resume' })).toBeInTheDocument();
  });

  it('keeps the bar on desktop on every other route', async () => {
    stubViewport(true);
    await startWorkout();
    renderAt(<ActiveWorkoutBar />, '/train');
    expect(await screen.findByRole('button', { name: 'Resume' })).toBeInTheDocument();
  });

  it('shows the bar on its own logger route while the Rest complete banner is visible, then hides after auto-dismiss', async () => {
    stubViewport(false);
    const id = await startWorkout();
    const now = Date.now();
    // Seed an already-elapsed rest timer so completion fires as soon as the live query resolves.
    await setMeta(getDb(), 'restTimer', {
      workoutId: id,
      exerciseKey: makeUuid(1303),
      startedAt: now - 90_000,
      endsAt: now - 1_000,
      durationSec: 90,
      pausedRemainingSec: null,
    });

    // The 4,000 ms auto-dismiss is captured instead of scheduled, so it fires exactly when the test says and never on
    // its own while a loaded run is still checking the banner (K64). Every other timer runs for real.
    const realSetTimeout = window.setTimeout.bind(window);
    const dismissTimers: (() => void)[] = [];
    vi.spyOn(window, 'setTimeout').mockImplementation(((
      handler: TimerHandler,
      timeout?: number,
      ...args: unknown[]
    ) => {
      if (timeout === 4000 && typeof handler === 'function') {
        dismissTimers.push(handler as () => void);
        return -dismissTimers.length;
      }
      return realSetTimeout(handler, timeout, ...args);
    }) as typeof window.setTimeout);
    renderAt(
      <>
        <ActiveWorkoutBar />
        <LoadedProbe />
      </>,
      `/train/workout/${id}`,
    );

    expect(await screen.findByText('Rest complete')).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: 'Active workout and rest timer' }),
    ).toBeInTheDocument();

    // The auto-dismiss is registered by a passive effect that React may flush after the banner text is in the DOM,
    // so wait for it; then fire the latest one.
    await waitFor(() => {
      expect(dismissTimers.length).toBeGreaterThan(0);
    });
    const dismissFn = dismissTimers[dismissTimers.length - 1];
    act(() => {
      dismissFn?.();
    });

    await waitFor(() => {
      expect(screen.queryByText('Rest complete')).toBeNull();
      expect(screen.queryByRole('region', { name: 'Active workout and rest timer' })).toBeNull();
    });
  });
});
