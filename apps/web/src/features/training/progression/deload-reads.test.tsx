/**
 * K68: the deload banner hook never reads the whole `sets` table, and ticking a set in the active workout does not
 * re-run its read (Vitest + fake-indexeddb + Testing Library).
 *
 * The hook used to run `useLiveQuery(() => listAll('sets'))`. A live whole-table read observes every primary key of
 * the table, so each set write re-ran it and, on the heavy profile, held up the tick of a set (Q4: about 1.7 s to
 * IndexedDB). It now reads only the sets of the fatigue window's workouts through the `workoutId` index.
 */
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteDatabase, ensureMeta, getDb, getRecord, listAll, openDb, put } from '@/db';
import { addDays, todayDay } from '@/lib/dates';
import { buildTrendWeightLookup, useCompletedWorkouts, useWorkoutSets } from '../data';
import { makeSetInput, makeUuid, makeWorkoutInput } from '../test/fixtures';
import {
  evaluateDeloadSignals,
  resetSessionDeloadDismissalForTests,
  selectFatigueWorkouts,
  useDeloadBannerState,
} from './deload';

const BENCH = 'fx:Barbell_Bench_Press_-_Medium_Grip';
const K_BENCH = makeUuid(2001);

const IDS = {
  old: makeUuid(2010), // completed 30 days ago: outside the 14-day window
  recent1: makeUuid(2011), // completed 10 days ago
  recent2: makeUuid(2012), // completed yesterday
  active: makeUuid(2013), // the workout being logged
  activeSet: makeUuid(2020),
} as const;

async function seed(today: string): Promise<void> {
  const day = 86_400_000;
  const completed = [
    { id: IDS.old, daysAgo: 30, kg: 100, readiness: 3 },
    { id: IDS.recent1, daysAgo: 10, kg: 100, readiness: 1 },
    { id: IDS.recent2, daysAgo: 1, kg: 90, readiness: 1 },
  ] as const;
  for (const [i, w] of completed.entries()) {
    const startedAt = Date.now() - w.daysAgo * day;
    await put(
      'workouts',
      makeWorkoutInput({
        id: w.id,
        day: addDays(today, -w.daysAgo),
        startedAt,
        endedAt: startedAt + 3600_000,
        status: 'completed',
        readiness: w.readiness,
      }),
    );
    await put(
      'sets',
      makeSetInput(w.id, K_BENCH, BENCH, {
        id: makeUuid(2030 + i),
        weight: { value: w.kg, unit: 'kg' },
        reps: 5,
        completedAt: startedAt + 600_000,
      }),
    );
  }
  await put(
    'workouts',
    makeWorkoutInput({ id: IDS.active, day: today, startedAt: Date.now() - 600_000 }),
  );
  await put(
    'sets',
    makeSetInput(IDS.active, K_BENCH, BENCH, { id: IDS.activeSet, completedAt: null }),
  );
}

/** Records every `sets` table read: whole-table `toArray()` calls and the values passed to `where(...).equals()`. */
function watchSetsReads() {
  const table = getDb().table('sets');
  const toArray = vi.spyOn(table, 'toArray');
  const equalsCalls: { readonly index: string; readonly value: unknown }[] = [];
  const originalWhere = table.where.bind(table);
  vi.spyOn(table, 'where').mockImplementation(((index: string) => {
    const clause = originalWhere(index);
    const originalEquals = clause.equals.bind(clause);
    clause.equals = (value) => {
      equalsCalls.push({ index, value });
      return originalEquals(value);
    };
    return clause;
  }) as typeof table.where);
  return { toArray, equalsCalls };
}

function Probe() {
  const state = useDeloadBannerState();
  const activeSets = useWorkoutSets(IDS.active);
  const completedWorkouts = useCompletedWorkouts();
  const ticked = activeSets?.some((s) => s.id === IDS.activeSet && s.completedAt !== null);
  return (
    <>
      <output data-testid="deload">
        {state.loading ? 'loading' : JSON.stringify(state.signals)}
      </output>
      <output data-testid="ticked">{ticked === undefined ? 'loading' : String(ticked)}</output>
      <output data-testid="completed">{completedWorkouts?.length ?? 'loading'}</output>
    </>
  );
}

describe('K68 deload banner reads', () => {
  beforeEach(async () => {
    await deleteDatabase();
    await openDb();
    await ensureMeta(getDb());
    resetSessionDeloadDismissalForTests();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('reads only the fatigue window sets, never the whole table, and gives the same signals as all sets', async () => {
    const today = todayDay();
    await seed(today);
    const reads = watchSetsReads();

    render(<Probe />);
    await waitFor(() => {
      expect(screen.getByTestId('deload')).not.toHaveTextContent('loading');
    });

    expect(reads.toArray).not.toHaveBeenCalled();
    const deloadReads = reads.equalsCalls.filter((c) => c.value !== IDS.active);
    expect(deloadReads.every((c) => c.index === 'workoutId')).toBe(true);
    expect(new Set(deloadReads.map((c) => c.value))).toEqual(new Set([IDS.recent1, IDS.recent2]));

    // Same signals as the pure evaluation over every set in the table (the old read).
    const completedWorkouts = (await listAll('workouts')).filter((w) => w.status === 'completed');
    expect(selectFatigueWorkouts(completedWorkouts, today).map((w) => w.id)).toEqual([
      IDS.recent1,
      IDS.recent2,
    ]);
    const expected = evaluateDeloadSignals({
      completedWorkouts,
      allSets: await listAll('sets'),
      exercisesById: new Map(),
      bodyweightKgOn: buildTrendWeightLookup([]).bodyweightKgOn,
      today,
      deloadEveryWeeks: null,
    });
    expect(expected.sessions).toHaveLength(2);
    expect(screen.getByTestId('deload')).toHaveTextContent(JSON.stringify(expected.signals));
  });

  it('does not re-run the deload read when a set of the active workout is ticked', async () => {
    const today = todayDay();
    await seed(today);
    const reads = watchSetsReads();

    render(<Probe />);
    await waitFor(() => {
      expect(screen.getByTestId('deload')).not.toHaveTextContent('loading');
      expect(screen.getByTestId('ticked')).toHaveTextContent('false');
    });
    reads.toArray.mockClear();
    reads.equalsCalls.length = 0;

    // Tick the set through the app's write path.
    const activeSet = await getRecord('sets', IDS.activeSet);
    if (activeSet === undefined) throw new Error('active set missing');
    await act(async () => {
      await put('sets', { ...activeSet, completedAt: Date.now() });
    });

    // The active workout's own live read sees the tick, so every affected live query has been notified by now.
    await waitFor(() => {
      expect(screen.getByTestId('ticked')).toHaveTextContent('true');
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(reads.toArray).not.toHaveBeenCalled();
    expect(reads.equalsCalls.filter((c) => c.value !== IDS.active)).toEqual([]);
    expect(screen.getByTestId('completed')).toHaveTextContent('3');
  });
});
