/**
 * UI-refresh B4: the logger KPI strip.
 * - Its Volume and working-set count equal the finish summary's for the same workout.
 * - Its 1 s duration tick re-renders only the duration text, never the logger page around it.
 */
import type { ReactNode } from 'react';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TableRecord } from '@castiron/core/schema';
import { put } from '@/db';
import { useAllExercises } from '../data';
import {
  SAMPLE_CATALOG,
  makeSetInput,
  makeUuid,
  makeWorkoutInput,
  resetTrainingTestDb,
  seedCatalogExercises,
} from '../test/fixtures';
import { FinishSummarySheet } from './FinishSummarySheet';
import { WorkoutKpiStrip } from './WorkoutKpiStrip';
import { computeWorkoutKpiTotals } from './workoutKpis';

const BENCH = 'fx:Barbell_Bench_Press_-_Medium_Grip';
const DB_BENCH = 'fx:Dumbbell_Bench_Press';
const PULLUP = 'fx:Pullups';

function renderInRouter(ui: ReactNode) {
  const rootRoute = createRootRoute();
  const catchAll = createRoute({
    getParentRoute: () => rootRoute,
    path: '$',
    component: () => <>{ui}</>,
  });
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: () => <>{ui}</>,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute, catchAll]),
    history: createMemoryHistory({ initialEntries: ['/train'] }),
  });
  return render(<RouterProvider router={router} />);
}

function StripWithCatalog(props: {
  readonly workout: TableRecord<'workouts'>;
  readonly sets: readonly TableRecord<'sets'>[];
  readonly planned: number;
}) {
  const { byId, loading } = useAllExercises();
  if (loading) return null;
  return (
    <WorkoutKpiStrip
      workout={props.workout}
      sets={props.sets}
      exercisesById={byId}
      massUnit="kg"
      plannedWorkingSets={props.planned}
    />
  );
}

/** Seeds a mixed workout: barbell, dumbbell and weighted bodyweight sets, a warm-up and an open set. */
async function seedMixedWorkout(status: 'active' | 'completed') {
  const benchKey = makeUuid(9101);
  const dbKey = makeUuid(9102);
  const pullKey = makeUuid(9103);
  const slot = (key: string, exerciseId: string) => ({
    key,
    exerciseId,
    supersetGroup: null,
    restSec: 120,
    notes: '',
    target: { sets: [], suggestion: null },
  });
  const workout = await put(
    'workouts',
    makeWorkoutInput({
      id: makeUuid(9100),
      name: 'Upper A',
      status,
      startedAt: Date.parse('2026-12-06T10:00:00Z'),
      endedAt: status === 'completed' ? Date.parse('2026-12-06T10:52:00Z') : null,
      bodyweight: { value: 80, unit: 'kg' },
      exercises: [slot(benchKey, BENCH), slot(dbKey, DB_BENCH), slot(pullKey, PULLUP)],
    }),
  );
  const inputs = [
    makeSetInput(workout.id, benchKey, BENCH, {
      id: makeUuid(9110),
      kind: 'warmup',
      weight: { value: 60, unit: 'kg' },
      reps: 5,
    }),
    makeSetInput(workout.id, benchKey, BENCH, {
      id: makeUuid(9111),
      weight: { value: 100, unit: 'kg' },
      reps: 5,
    }),
    makeSetInput(workout.id, benchKey, BENCH, {
      id: makeUuid(9112),
      weight: { value: 102.5, unit: 'kg' },
      reps: 4,
    }),
    // Planned but not done: counts towards neither figure.
    makeSetInput(workout.id, benchKey, BENCH, {
      id: makeUuid(9113),
      weight: { value: 102.5, unit: 'kg' },
      reps: 4,
      completedAt: null,
    }),
    makeSetInput(workout.id, dbKey, DB_BENCH, {
      id: makeUuid(9114),
      weight: { value: 30, unit: 'kg' },
      reps: 10,
    }),
    makeSetInput(workout.id, pullKey, PULLUP, {
      id: makeUuid(9115),
      weight: { value: 10, unit: 'kg' },
      reps: 8,
    }),
  ];
  const sets: TableRecord<'sets'>[] = [];
  for (const input of inputs) sets.push(await put('sets', input));
  return { workout, sets };
}

function metricValue(scope: HTMLElement, label: string): string {
  const term = within(scope).getByText(label, { selector: 'dt' });
  const value = term.parentElement?.querySelector('dd');
  if (!value) throw new Error(`No value for ${label}`);
  return value.textContent;
}

describe('WorkoutKpiStrip (UI-refresh B4)', () => {
  beforeEach(async () => {
    await resetTrainingTestDb();
    await seedCatalogExercises(SAMPLE_CATALOG);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('[TR-9] shows the same Volume and working-set count as the finish summary', async () => {
    const { workout, sets } = await seedMixedWorkout('completed');

    renderInRouter(
      <>
        <StripWithCatalog workout={workout} sets={sets} planned={5} />
        <FinishSummarySheet
          isOpen={true}
          onOpenChange={() => {}}
          workout={workout}
          sets={sets}
          onDone={() => {}}
        />
      </>,
    );

    const dialog = await screen.findByRole('dialog', { name: 'Workout complete' });
    await waitFor(() => {
      expect(within(dialog).getByText('Volume', { selector: 'dt' })).toBeInTheDocument();
    });
    // The modal sheet hides the page behind it from the accessibility tree.
    const strip = await screen.findByRole('group', { name: 'Workout totals', hidden: true });

    const summaryVolume = metricValue(dialog, 'Volume');
    const summarySets = metricValue(dialog, 'Working sets');
    expect(summaryVolume).not.toBe('—');
    expect(metricValue(strip, 'Volume')).toBe(summaryVolume);
    // 4 completed working sets out of 5 planned working rows; the warm-up counts towards neither.
    expect(summarySets).toBe('4');
    expect(within(strip).getByText('4 / 5')).toBeInTheDocument();
    expect(within(strip).getByText('4 of 5 working sets done')).toBeInTheDocument();
  });

  it('[TR-3] computeWorkoutKpiTotals counts completed working sets and falls back to the logged weight', async () => {
    const { workout, sets } = await seedMixedWorkout('active');
    // Without exercises the mapping falls back to the logged weight, as the summary does.
    const fallback = computeWorkoutKpiTotals({
      workout,
      sets,
      exercisesById: new Map(),
      weightMetrics: [],
    });
    expect(fallback.workingSetsDone).toBe(4);
    // 100×5 + 102.5×4 + 30×10 + 10×8 (no body weight without the exercise's load type).
    expect(fallback.volumeKg).toBeCloseTo(500 + 410 + 300 + 80, 5);

    const empty = computeWorkoutKpiTotals({
      workout,
      sets: [],
      exercisesById: new Map(),
      weightMetrics: [],
    });
    expect(empty.workingSetsDone).toBe(0);
    // No weighted working set: `—`, as the summary shows.
    expect(empty.volumeKg).toBeNull();
  });

  it('[TR-3] the duration ticks inside the strip without re-rendering its parent', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(Date.parse('2026-12-06T10:01:05Z'));
    const { workout, sets } = await seedMixedWorkout('active');

    const parentRender = vi.fn();
    function LoggerStandIn() {
      parentRender();
      return <StripWithCatalog workout={workout} sets={sets} planned={5} />;
    }

    render(<LoggerStandIn />);
    const strip = await screen.findByRole('group', { name: 'Workout totals' });
    await waitFor(() => {
      expect(metricValue(strip, 'Volume')).not.toBe('—');
    });
    const before = metricValue(strip, 'Duration');
    const rendersBefore = parentRender.mock.calls.length;
    expect(before).toBe('1:05');

    act(() => {
      vi.advanceTimersByTime(3000);
    });

    expect(metricValue(strip, 'Duration')).toBe('1:08');
    expect(parentRender).toHaveBeenCalledTimes(rendersBefore);
    // Not a live region: a ticking clock must not be announced.
    expect(strip.closest('[aria-live]')).toBeNull();
    expect(strip.querySelector('[aria-live]')).toBeNull();
  });
});
