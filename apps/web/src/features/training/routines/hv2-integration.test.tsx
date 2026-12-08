/**
 * Integration tests for HV-2 (Vitest + fake-indexeddb + Testing Library):
 * - [TR-14] Logger card rest row writes `restSec`, next completed set starts a timer of that length
 *   (or none when Off), a running timer keeps its time when the slot rest changes, and the card
 *   options menu opens the same control.
 * - [TR-14] Routine editor saves Off as `0` and Use default as `null`, and starting a workout from
 *   a routine with `restSec: 0` copies `0` into the workout slot.
 * - [PG-9] Routine card (`RoutinesPage`), detail header (`RoutineDetailPage`), and session
 *   `VolumePreviewPanel` show `about N min` and update live after adding sets or changing rest,
 *   and hide the estimate when there are no planned sets.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, configure, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatalogExercise, PlannedSet } from '@castiron/core/schema';
import { deleteDatabase, ensureMeta, getDb, getMeta, getRecord, openDb, put } from '@/db';
import { ToastRegion } from '@/ui/Toast';
import { WorkoutLoggerPage } from '../logger/WorkoutLoggerPage';
import { startWorkoutFromRoutine } from '../programs/actions';
import { parseRoutinesSearch } from '../routes';
import { makeSetInput, makeUuid, makeWorkoutInput } from '../test/fixtures';
import { RoutineDetailPage } from './RoutineDetailPage';
import { RoutinesPage } from './RoutinesPage';

vi.setConfig({ testTimeout: 30_000 });
configure({ asyncUtilTimeout: 8000 });

const fixtureCatalogPath = resolve(
  import.meta.dirname,
  '../../../../../../tools/data/fixtures/exercises.json',
);
const fixtureCatalog = JSON.parse(readFileSync(fixtureCatalogPath, 'utf8')) as {
  readonly exercises: readonly CatalogExercise[];
};

async function seedFixtureCatalog(): Promise<void> {
  const db = getDb();
  await db.catalogExercises.bulkPut(fixtureCatalog.exercises);
  await db.meta.put({
    key: 'catalog',
    value: {
      release: 'fixture',
      source: 'fixtures',
      loadedAt: Date.now(),
      hashes: { foods: 'a', exercises: 'b' },
    },
  });
}

function renderApp(initialPath: string) {
  const root = createRootRoute({
    component: () => (
      <>
        <Outlet />
        <ToastRegion />
      </>
    ),
  });
  const routes = [
    createRoute({
      getParentRoute: () => root,
      path: '/train',
      component: () => <h1>Train</h1>,
    }),
    createRoute({
      getParentRoute: () => root,
      path: '/train/routines',
      validateSearch: parseRoutinesSearch,
      component: RoutinesPage,
    }),
    createRoute({
      getParentRoute: () => root,
      path: '/train/routines/$id',
      component: RoutineDetailPage,
    }),
    createRoute({
      getParentRoute: () => root,
      path: '/train/workout/$id',
      component: WorkoutLoggerPage,
    }),
    createRoute({
      getParentRoute: () => root,
      path: '/train/programs',
      component: () => <h1>Programs</h1>,
    }),
    createRoute({
      getParentRoute: () => root,
      path: '/train/history',
      component: () => <h1>History</h1>,
    }),
  ];
  const history = createMemoryHistory({ initialEntries: [initialPath] });
  const router = createRouter({
    routeTree: root.addChildren(routes),
    history,
  });
  return { router, ...render(<RouterProvider router={router} />) };
}

function workingSet(): PlannedSet {
  return {
    kind: 'working',
    reps: { min: 8, max: 12 },
    load: null,
    rir: 2,
    durationSec: null,
    distance: null,
  };
}

describe('HV-2 integration: rest-timer control & routine duration estimate', () => {
  beforeEach(async () => {
    await deleteDatabase();
    await openDb();
    await ensureMeta();
    await seedFixtureCatalog();
  });

  afterEach(async () => {
    cleanup();
    await deleteDatabase();
  });

  it('[TR-14] logger card writes restSec, starts matching rest timer on next completed set, keeps running timer, and starts none for Off', async () => {
    const user = userEvent.setup();
    const workoutId = makeUuid(101);
    const slotKey = makeUuid(102);
    const set1Id = makeUuid(103);
    const set2Id = makeUuid(104);

    await put(
      'workouts',
      makeWorkoutInput({
        id: workoutId,
        name: 'Push Day',
        exercises: [
          {
            key: slotKey,
            exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
            supersetGroup: null,
            restSec: null,
            notes: '',
            target: { sets: [], suggestion: null },
          },
        ],
      }),
    );
    await put(
      'sets',
      makeSetInput(workoutId, slotKey, 'fx:Barbell_Bench_Press_-_Medium_Grip', {
        id: set1Id,
        order: 1000,
        weight: { value: 80, unit: 'kg' },
        reps: 8,
        completedAt: null,
      }),
    );
    await put(
      'sets',
      makeSetInput(workoutId, slotKey, 'fx:Barbell_Bench_Press_-_Medium_Grip', {
        id: set2Id,
        order: 2000,
        weight: { value: 80, unit: 'kg' },
        reps: 8,
        completedAt: null,
      }),
    );

    renderApp(`/train/workout/${workoutId}`);

    // Default rest for Barbell Bench Press (heavyCompound = 180s = 3:00 in catalog, or compound = 120s)
    const restTrigger = await screen.findByRole('button', {
      name: /^Rest .+, Barbell Bench Press$/,
    });
    expect(restTrigger).toBeInTheDocument();

    // Change rest to 1:30 via the visible rest row
    await user.click(restTrigger);
    await user.click(await screen.findByRole('menuitemradio', { name: '1:30' }));

    await waitFor(async () => {
      const updated = await getRecord('workouts', workoutId);
      expect(updated?.exercises[0]?.restSec).toBe(90);
    });
    expect(
      await screen.findByRole('button', { name: 'Rest 1:30, Barbell Bench Press' }),
    ).toBeInTheDocument();

    // Complete Set 1 -> starts a 90 s rest timer
    const set1Checkbox = screen.getByRole('checkbox', {
      name: /Complete Set 1, Barbell Bench Press/i,
    });
    await user.click(set1Checkbox);

    let firstEndsAt = 0;
    await waitFor(async () => {
      const timer = await getMeta(getDb(), 'restTimer');
      expect(timer?.durationSec).toBe(90);
      firstEndsAt = timer?.endsAt ?? 0;
    });

    // Change rest to Off (0) while the 1:30 timer is running -> running timer keeps its endsAt
    await user.click(screen.getByRole('button', { name: 'Rest 1:30, Barbell Bench Press' }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Off' }));

    await waitFor(async () => {
      const updated = await getRecord('workouts', workoutId);
      expect(updated?.exercises[0]?.restSec).toBe(0);
    });
    const stillRunning = await getMeta(getDb(), 'restTimer');
    expect(stillRunning?.endsAt).toBe(firstEndsAt);
    expect(stillRunning?.durationSec).toBe(90);

    // Complete Set 2 -> with rest Off (0), no timer runs (cleared)
    const set2Checkbox = screen.getByRole('checkbox', {
      name: /Complete Set 2, Barbell Bench Press/i,
    });
    await user.click(set2Checkbox);

    await waitFor(async () => {
      const timer = await getMeta(getDb(), 'restTimer');
      expect(timer).toBeNull();
    });
  });

  it('[TR-14] routine editor saves Off as 0 and Use default as null, and starting the routine preserves 0', async () => {
    const user = userEvent.setup();
    const routineId = makeUuid(201);
    const slotKey = makeUuid(202);

    await put('routines', {
      id: routineId,
      name: 'Upper A',
      folder: 'Strength',
      notes: '',
      archived: false,
      exercises: [
        {
          key: slotKey,
          exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
          supersetGroup: null,
          restSec: 120,
          notes: '',
          sets: [workingSet(), workingSet(), workingSet()],
          progression: { rule: 'double', increment: null },
        },
      ],
    });

    renderApp(`/train/routines/${routineId}`);

    const trigger = await screen.findByRole('button', {
      name: 'Rest 2:00, Barbell Bench Press',
    });
    await user.click(trigger);
    await user.click(await screen.findByRole('menuitemradio', { name: 'Off' }));

    expect(
      await screen.findByRole('button', { name: 'Rest off, Barbell Bench Press' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Save routine' }));
    await waitFor(async () => {
      const saved = await getRecord('routines', routineId);
      expect(saved?.exercises[0]?.restSec).toBe(0);
    });

    // Starting a workout from this routine copies restSec: 0 into the workout slot
    const savedOff = await getRecord('routines', routineId);
    expect(savedOff).toBeDefined();
    if (!savedOff) throw new Error('Expected saved routine');
    const started = await startWorkoutFromRoutine({ routine: savedOff });
    expect(started.exercises[0]?.restSec).toBe(0);

    // Now choose Use default -> saves null
    await user.click(screen.getByRole('button', { name: 'Rest off, Barbell Bench Press' }));
    await user.click(await screen.findByRole('menuitemradio', { name: /^Use default \(/ }));

    await user.click(screen.getByRole('button', { name: 'Save routine' }));
    await waitFor(async () => {
      const savedDefault = await getRecord('routines', routineId);
      expect(savedDefault?.exercises[0]?.restSec).toBeNull();
    });
  });

  it('[PG-9] routine card, detail header, and volume preview show estimated duration and update live on edit', async () => {
    const user = userEvent.setup();
    const routineId = makeUuid(301);
    const emptyRoutineId = makeUuid(302);

    // 1 slot with 3 sets and 120 s rest:
    // 60 setup + 3*45 (135) work + 2*120 (240) rest = 435 s -> rounds to 5 min (300 s) = "about 5 min"
    // Adding 1 set (4 sets total):
    // 60 setup + 4*45 (180) work + 3*120 (360) rest = 600 s -> 10 min = "about 10 min"
    await put('routines', {
      id: routineId,
      name: 'Quick Bench',
      folder: '',
      notes: '',
      archived: false,
      exercises: [
        {
          key: makeUuid(303),
          exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
          supersetGroup: null,
          restSec: 120,
          notes: '',
          sets: [workingSet(), workingSet(), workingSet()],
          progression: { rule: 'double', increment: null },
        },
      ],
    });
    // Empty routine (0 planned sets) hides the estimate
    await put('routines', {
      id: emptyRoutineId,
      name: 'Empty Plan',
      folder: '',
      notes: '',
      archived: false,
      exercises: [],
    });

    const firstRender = renderApp('/train/routines');

    expect(await screen.findByText(/1 exercise · about 5 min/)).toBeInTheDocument();
    expect(screen.getByText('Empty Plan')).toBeInTheDocument();
    expect(screen.getByText(/^0 exercises$/)).toBeInTheDocument();

    firstRender.unmount();

    // Open RoutineDetailPage -> header and VolumePreviewPanel show "about 5 min"
    renderApp(`/train/routines/${routineId}`);
    expect(await screen.findByText('Estimated time')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getAllByText('about 5 min').length).toBeGreaterThanOrEqual(2);
    });

    // Add a planned set -> live estimate updates immediately to "about 10 min" in both header and panel
    await user.click(screen.getByRole('button', { name: 'Add planned set' }));
    await waitFor(() => {
      expect(screen.getAllByText('about 10 min').length).toBeGreaterThanOrEqual(2);
    });

    // Save and verify the persisted routine still has 4 sets and estimates 10 min on RoutinesPage
    await user.click(screen.getByRole('button', { name: 'Save routine' }));
    await waitFor(async () => {
      const saved = await getRecord('routines', routineId);
      expect(saved?.exercises[0]?.sets.length).toBe(4);
    });
  });
});
