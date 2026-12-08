/**
 * DST & repeated fall-back hour tests for HV-1 (`TR-13` Edit workout times, fix round 1 issue 2).
 *
 * Pins `process.env.TZ = 'America/Los_Angeles'` via `beforeAll` / `afterAll`:
 * - Fall-back repeated hour (`2026-11-01`, `01:30` PST `09:30Z` to `02:10` PST `10:10Z` = `40 min`):
 *   - Live `Duration` in `WorkoutTimesDialog` shows `40 min` (not `1 h 40 min`).
 *   - Unchanged `Save` preserves `startedAt` (`09:30Z`), `endedAt` (`10:10Z`), and `day`
 *     without writing a new record stamp.
 *   - End-only edit (`02:10` -> `02:25`) keeps `startedAt` at its original `09:30Z` epoch
 *     (`g:placement` unchanged) and writes only the new `endedAt` (`10:25Z`, `55 min`).
 *   - Active workout unchanged `Save` in the repeated hour keeps `startedAt` at `09:30Z`.
 * - Edited values spanning fall-back (`01:00` to `03:00` on `2026-11-01` = `3 h`).
 * - Edited values spanning spring-forward (`01:30` to `03:30` on `2026-03-08` = `1 h`).
 */
import { cleanup, configure, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb, getRecord, put } from '@/db';
import { formatDuration } from '@/lib/format';
import { ToastRegion } from '@/ui/Toast';
import { WorkoutLoggerPage } from '../logger/WorkoutLoggerPage';
import {
  makeUuid,
  makeWorkoutInput,
  resetTrainingTestDb,
  SAMPLE_CATALOG,
  seedCatalogExercises,
} from '../test/fixtures';
import { HISTORY_COPY } from './copy';
import {
  formatLocalDateInput,
  formatLocalTimeInput,
  resolveActiveWorkoutTimes,
  resolveCompletedWorkoutTimes,
} from './workoutTimes';

vi.setConfig({ testTimeout: 30_000 });
configure({ asyncUtilTimeout: 8_000 });

function renderLogger(workoutId: string) {
  const root = createRootRoute({
    component: () => (
      <main tabIndex={-1}>
        <Outlet />
        <ToastRegion />
      </main>
    ),
  });
  const routes = [
    createRoute({
      getParentRoute: () => root,
      path: '/train',
      component: () => <div>Train</div>,
    }),
    createRoute({
      getParentRoute: () => root,
      path: '/train/history',
      component: () => <div>History</div>,
    }),
    createRoute({
      getParentRoute: () => root,
      path: '/train/workout/$id',
      component: WorkoutLoggerPage,
    }),
  ];
  const router = createRouter({
    routeTree: root.addChildren(routes),
    history: createMemoryHistory({ initialEntries: [`/train/workout/${workoutId}`] }),
  });
  return render(<RouterProvider router={router} />);
}

describe('HV-1 DST & ambiguous fall-back hour (TZ=America/Los_Angeles)', () => {
  const originalTz = process.env.TZ;

  beforeAll(() => {
    process.env.TZ = 'America/Los_Angeles';
  });

  afterAll(() => {
    if (originalTz === undefined) {
      delete process.env.TZ;
    } else {
      process.env.TZ = originalTz;
    }
  });

  beforeEach(async () => {
    await resetTrainingTestDb();
    await seedCatalogExercises(SAMPLE_CATALOG);
    await getDb().meta.put({
      key: 'catalog',
      value: {
        release: 'fixture',
        source: 'fixtures',
        loadedAt: Date.now(),
        hashes: { foods: 'a', exercises: 'b' },
      },
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('preserves original startedAt/endedAt for unchanged fields and shows 40 min in the 2026-11-01 repeated fall-back hour', async () => {
    const user = userEvent.setup();
    const workoutId = makeUuid(6001);

    // 2026-11-01 in America/Los_Angeles: 01:30 PST (second 01:30, 09:30Z) -> 02:10 PST (10:10Z) = 40 min.
    const startPst = Date.parse('2026-11-01T09:30:00.000Z');
    const endPst = Date.parse('2026-11-01T10:10:00.000Z');
    expect(formatLocalDateInput(startPst)).toBe('2026-11-01');
    expect(formatLocalTimeInput(startPst)).toBe('01:30');
    expect(formatLocalTimeInput(endPst)).toBe('02:10');

    const initial = await put(
      'workouts',
      makeWorkoutInput({
        id: workoutId,
        day: '2026-11-01',
        startedAt: startPst,
        endedAt: endPst,
        status: 'completed',
        name: 'Fall-back Lift',
      }),
    );

    renderLogger(workoutId);

    const editBtn = await screen.findByRole('button', { name: HISTORY_COPY.editTimes });
    await user.click(editBtn);

    await screen.findByRole('dialog', { name: HISTORY_COPY.editTimes });
    expect(screen.getByTestId('workout-times-duration')).toHaveTextContent('40 min');

    // Unchanged Save closes cleanly and writes nothing new (startedAt stays 09:30Z, stamps unchanged).
    await user.click(screen.getByRole('button', { name: HISTORY_COPY.saveAction }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: HISTORY_COPY.editTimes })).toBeNull();
    });

    const afterUnchanged = await getRecord('workouts', workoutId);
    expect(afterUnchanged?.startedAt).toBe(startPst);
    expect(afterUnchanged?.endedAt).toBe(endPst);
    expect(afterUnchanged?.day).toBe('2026-11-01');
    expect(afterUnchanged?.hlc).toBe(initial.hlc);

    // Re-open and edit ONLY End time (02:10 -> 02:25 PST = 10:25Z): start keeps original 09:30Z (55 min).
    await user.click(editBtn);
    await screen.findByRole('dialog', { name: HISTORY_COPY.editTimes });

    const endInput = screen.getByLabelText(HISTORY_COPY.endTimeLabel);
    fireEvent.change(endInput, { target: { value: '02:25' } });
    expect(screen.getByTestId('workout-times-duration')).toHaveTextContent('55 min');

    await user.click(screen.getByRole('button', { name: HISTORY_COPY.saveAction }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: HISTORY_COPY.editTimes })).toBeNull();
    });

    const afterEndEdit = await getRecord('workouts', workoutId);
    expect(afterEndEdit?.startedAt).toBe(startPst);
    expect(afterEndEdit?.endedAt).toBe(Date.parse('2026-11-01T10:25:00.000Z'));
    expect(afterEndEdit?.fieldHlc['g:placement']).toBe(initial.fieldHlc['g:placement']);
  });

  it('computes expected durations across fall-back (3 h) and spring-forward (1 h), and preserves active workout start in the repeated hour', () => {
    const now = Date.parse('2026-12-08T04:00:00.000Z');

    // Fall-back night: 2026-11-01 01:00 PDT (08:00Z) -> 03:00 PST (11:00Z) = 3 h
    const fallBack = resolveCompletedWorkoutTimes({
      date: '2026-11-01',
      startTime: '01:00',
      endTime: '03:00',
      now,
    });
    expect(fallBack.ok).toBe(true);
    if (fallBack.ok) {
      expect(fallBack.durationSec).toBe(3 * 3600);
      expect(formatDuration(fallBack.durationSec, 'summary')).toBe('3 h');
    }

    // Spring-forward morning: 2026-03-08 01:30 PST (09:30Z) -> 03:30 PDT (10:30Z) = 1 h
    const springForward = resolveCompletedWorkoutTimes({
      date: '2026-03-08',
      startTime: '01:30',
      endTime: '03:30',
      now,
    });
    expect(springForward.ok).toBe(true);
    if (springForward.ok) {
      expect(springForward.durationSec).toBe(3600);
      expect(formatDuration(springForward.durationSec, 'summary')).toBe('1 h');
    }

    // Active workout started in second 01:30 PST (09:30Z): unchanged startTime keeps 09:30Z
    const secondOneThirty = Date.parse('2026-11-01T09:30:00.000Z');
    const activeRes = resolveActiveWorkoutTimes({
      workoutDay: '2026-11-01',
      startTime: '01:30',
      now,
      originalStartedAt: secondOneThirty,
    });
    expect(activeRes).toEqual({ ok: true, startedAt: secondOneThirty });
  });
});
