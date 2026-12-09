import { type ReactNode } from 'react';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TableRecord } from '@castiron/core/schema';
import { getRecord, put } from '@/db';
import {
  SAMPLE_CATALOG,
  makeSetInput,
  makeUuid,
  makeWorkoutInput,
  resetTrainingTestDb,
  seedCatalogExercises,
} from '../test/fixtures';
import { FinishSummarySheet } from './FinishSummarySheet';

vi.setConfig({ testTimeout: 20_000 });

function renderWithRouter(ui: ReactNode) {
  const rootRoute = createRootRoute({ component: () => ui });
  const indexRoute = createRoute({ getParentRoute: () => rootRoute, path: '/' });
  const targetsRoute = createRoute({ getParentRoute: () => rootRoute, path: '/targets' });
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute, targetsRoute]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  return render(<RouterProvider router={router} />);
}

const BENCH = 'fx:Barbell_Bench_Press_-_Medium_Grip';
const EX_KEY = makeUuid(999);

describe('FinishSummarySheet TR-15 session comparison (integration)', () => {
  beforeEach(async () => {
    await resetTrainingTestDb();
    await seedCatalogExercises(SAMPLE_CATALOG);
  });

  afterEach(() => {
    cleanup();
  });

  it('shows comparison for a seeded routine history and matches the summary Volume figure', async () => {
    const user = userEvent.setup();
    const routineId = makeUuid(700);
    const t1 = Date.parse('2026-12-01T10:00:00Z');
    const t2 = Date.parse('2026-12-04T10:00:00Z');
    const t3 = Date.parse('2026-12-07T10:00:00Z');

    const w1Id = makeUuid(701);
    const w2Id = makeUuid(702);
    const w3Id = makeUuid(703);

    await put(
      'workouts',
      makeWorkoutInput({
        id: w1Id,
        day: '2026-12-01',
        startedAt: t1,
        endedAt: t1 + 40 * 60_000,
        status: 'completed',
        name: 'Push A',
        routineId,
      }),
    );
    await put(
      'sets',
      makeSetInput(w1Id, EX_KEY, BENCH, {
        weight: { value: 80, unit: 'kg' },
        reps: 10,
      }),
    );

    await put(
      'workouts',
      makeWorkoutInput({
        id: w2Id,
        day: '2026-12-04',
        startedAt: t2,
        endedAt: t2 + 44 * 60_000,
        status: 'completed',
        name: 'Push A',
        routineId,
      }),
    );
    await put(
      'sets',
      makeSetInput(w2Id, EX_KEY, BENCH, {
        weight: { value: 90, unit: 'kg' },
        reps: 10,
      }),
    );

    await put(
      'workouts',
      makeWorkoutInput({
        id: w3Id,
        day: '2026-12-07',
        startedAt: t3,
        endedAt: t3 + 46 * 60_000,
        status: 'completed',
        name: 'Push A',
        routineId,
      }),
    );
    const currentSetId = makeUuid(704);
    await put(
      'sets',
      makeSetInput(w3Id, EX_KEY, BENCH, {
        id: currentSetId,
        weight: { value: 100, unit: 'kg' },
        reps: 10,
      }),
    );

    const workout = (await getRecord('workouts', w3Id)) as TableRecord<'workouts'>;
    const currentSet = (await getRecord('sets', currentSetId)) as TableRecord<'sets'>;

    renderWithRouter(
      <FinishSummarySheet
        isOpen
        onOpenChange={() => undefined}
        workout={workout}
        sets={[currentSet]}
        onDone={() => undefined}
      />,
    );

    const section = await screen.findByTestId('session-comparison');
    expect(
      within(section).getByRole('heading', { level: 3, name: 'Compared with earlier sessions' }),
    ).toBeInTheDocument();
    expect(within(section).getByText(/Volume 1,000 kg/)).toBeInTheDocument();
    expect(within(section).getByText(/last 2 Push A sessions/)).toBeInTheDocument();

    // Open native data table and verify the current session volume equals the summary's Volume metric.
    await user.click(within(section).getByRole('button', { name: 'Show data table' }));
    const table = within(section).getByRole('table', {
      name: 'Compared with earlier sessions data table',
    });
    const rows = table.querySelectorAll('tbody tr');
    expect(rows).toHaveLength(3);
    const currentRow = rows[2];
    expect(currentRow).toBeDefined();
    if (currentRow) {
      expect(within(currentRow as HTMLElement).getByRole('rowheader')).toHaveTextContent(
        'This session',
      );
      expect(currentRow).toHaveTextContent('1,000 kg');
      expect(currentRow).toHaveTextContent('46 min');
    }
  });

  it('hides the session comparison section when there is no earlier matching session', async () => {
    const t1 = Date.parse('2026-12-07T10:00:00Z');
    const wId = makeUuid(710);
    const sId = makeUuid(711);

    await put(
      'workouts',
      makeWorkoutInput({
        id: wId,
        day: '2026-12-07',
        startedAt: t1,
        endedAt: t1 + 40 * 60_000,
        status: 'completed',
        name: 'Upper A',
      }),
    );
    await put(
      'sets',
      makeSetInput(wId, EX_KEY, BENCH, {
        id: sId,
        weight: { value: 80, unit: 'kg' },
        reps: 8,
      }),
    );

    const workout = (await getRecord('workouts', wId)) as TableRecord<'workouts'>;
    const currentSet = (await getRecord('sets', sId)) as TableRecord<'sets'>;

    renderWithRouter(
      <FinishSummarySheet
        isOpen
        onOpenChange={() => undefined}
        workout={workout}
        sets={[currentSet]}
        onDone={() => undefined}
      />,
    );

    // The total volume, and the set-volume PR badge, whose value is its own element since Q3-3-24.
    expect(await screen.findAllByText('640 kg')).not.toHaveLength(0);
    expect(screen.queryByTestId('session-comparison')).not.toBeInTheDocument();
  });
});
