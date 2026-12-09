/**
 * Integration & component tests for B6b-1 (Vitest + fake-indexeddb + Testing Library):
 * - Routine folders, archive chip removal, rename/move/duplicate + Undo, Resume badge
 * - distanceTime positive distance validation (0 refused), effort: 'rpe' <-> rir mapping
 * - Synced deloadEveryWeeks: 8 displayed as "Every 8 weeks" and preserved across unrelated edit + Save
 * - ReadOnlyGuard (v: 2) on routine (Start stays active) and program
 * - Single-active-program invariant
 * - Manual progression pause/resume in ExerciseDetailView (g:pause + manual banner copy)
 * - PG-8: onboarding Bodyweight one finish putMany, Not now, Skip, nutrition focus drop;
 *   Adapt for <gym> byte-identical routine + gymAdapt; Start as planned (gymAdapt: null);
 *   StartRoutineSheet gym switch auto-start; Adapt program + Undo; ProgramEquipmentNotice Not now + gym switch
 * - Workout finish advancing rotationCursor, 5/3/1 cycle, and GZCLP T1/T2 (deload ignored)
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, configure, render, screen, waitFor, within } from '@testing-library/react';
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
import {
  DEFAULT_GYM_ID,
  SINGLETON_IDS,
  type CatalogExercise,
  type TableRecord,
} from '@castiron/core/schema';
import { canonicalJson } from '@castiron/core/sync';
import { GYM_PRESETS, gymFromPreset } from '@castiron/core/training';
import {
  deleteDatabase,
  ensureMeta,
  getDb,
  getRecord,
  getSettings,
  listAll,
  openDb,
  put,
} from '@/db';
import { todayDay, weekdayOf } from '@/lib/dates';
import { onboardingSteps } from '@/features/onboarding';
import { ToastRegion, resetToastsForTests } from '@/ui/Toast';
import * as trainingActions from '../actions';
import { contributions as trainingContributions } from '../index';
import { catalogRowToExercise } from '../data';
import { ExerciseDetailView } from '../exercises/ExerciseDetailView';
import { writeGyms } from '../gymWrite';
import { TrainHubPage } from '../hub/TrainHubPage';
import { TrainingTodayCard } from '../today/TrainingTodayCard';
import {
  duplicateRoutine,
  moveRoutineToFolder,
  renameRoutineFolder,
  setRoutineArchived,
} from '../routines/data';
import { RoutineDetailPage } from '../routines/RoutineDetailPage';
import { RoutinesPage } from '../routines/RoutinesPage';
import { makeSetInput, makeUuid, makeWorkoutInput } from '../test/fixtures';
import { WorkoutLoggerPage } from '../logger/WorkoutLoggerPage';
import * as programActions from './actions';
import {
  adaptProgramForGym,
  advanceProgramOnWorkoutFinish,
  endProgram,
  hideProgramGymNotice,
  instantiateProgramTemplate,
  startWorkoutFromRoutine,
} from './actions';
import { applyOnboardingProgramPrimary, applyOnboardingProgramSecondary } from './onboarding';
import { ProgramDetailPage } from './ProgramDetailPage';
import { ProgramEquipmentNotice } from './ProgramEquipmentNotice';
import { ProgramOnboardingStep } from './ProgramOnboardingStep';
import { ProgramsPage } from './ProgramsPage';
import { SuggestionBanner } from '../progression/SuggestionBanner';
import { parseProgramDetailSearch, parseRoutinesSearch } from '../routes';
import { readHiddenGymNotices, readRotationCursor } from './schedule';
import { StartRoutineSheet } from './StartRoutineSheet';
import { default531TrainingMaxes, defaultGzclpState } from '../progression/schemes';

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

function renderTrainingApp(initialPath: string) {
  const root = createRootRoute({
    component: () => (
      <>
        <Outlet />
        <ToastRegion />
      </>
    ),
  });
  const routes = [
    createRoute({ getParentRoute: () => root, path: '/train', component: TrainHubPage }),
    createRoute({ getParentRoute: () => root, path: '/today', component: TrainingTodayCard }),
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
      path: '/train/programs',
      component: ProgramsPage,
    }),
    createRoute({
      getParentRoute: () => root,
      path: '/train/programs/$id',
      validateSearch: parseProgramDetailSearch,
      component: ProgramDetailPage,
    }),
    createRoute({
      getParentRoute: () => root,
      path: '/train/workout/$id',
      component: () => <h1>Workout Logger</h1>,
    }),
    createRoute({
      getParentRoute: () => root,
      path: '/train/exercises',
      component: () => <h1>Exercises</h1>,
    }),
    createRoute({
      getParentRoute: () => root,
      path: '/train/exercises/$id',
      component: () => <h1>Exercise Detail</h1>,
    }),
    createRoute({
      getParentRoute: () => root,
      path: '/train/history',
      component: () => <h1>History</h1>,
    }),
  ];
  const history = createMemoryHistory({ initialEntries: [initialPath] });
  const router = createRouter({ routeTree: root.addChildren(routes), history });
  const rendered = render(<RouterProvider router={router} />);
  return { ...rendered, router, history };
}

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

describe('B6b-1 routines, folders, RPE/RIR, distanceTime & ReadOnlyGuard', () => {
  it('[PG-1] [PG-7] manages folders (rename/move/archive + Undo), duplicate new IDs, and Resume when workout active', async () => {
    const r1 = await put('routines', {
      id: makeUuid(1),
      name: 'Push Day',
      folder: 'Hypertrophy',
      notes: '',
      archived: false,
      exercises: [
        {
          key: makeUuid(11),
          exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
          supersetGroup: null,
          restSec: 90,
          notes: '',
          sets: [
            {
              kind: 'working',
              reps: { min: 8, max: 12 },
              load: null,
              rir: 2,
              durationSec: null,
              distance: null,
            },
          ],
          progression: { rule: 'double', increment: null },
        },
      ],
    });

    // Duplicate generates fresh routine & slot UUIDs
    const dup = await duplicateRoutine(r1);
    expect(dup.id).not.toBe(r1.id);
    expect(dup.exercises[0]?.key).not.toBe(r1.exercises[0]?.key);

    // Rename folder via one putMany + Undo
    const allRoutines = await listAll('routines');
    const renamed = await renameRoutineFolder(allRoutines, 'Hypertrophy', 'Strength');
    expect(renamed.count).toBe(2);
    expect((await getRecord('routines', r1.id))?.folder).toBe('Strength');
    expect((await getRecord('routines', dup.id))?.folder).toBe('Strength');
    await renamed.undo();
    expect((await getRecord('routines', r1.id))?.folder).toBe('Hypertrophy');

    // Move routine + Undo
    const moved = await moveRoutineToFolder(dup, 'Other');
    expect((await getRecord('routines', dup.id))?.folder).toBe('Other');
    await moved.undo();
    expect((await getRecord('routines', dup.id))?.folder).toBe('Hypertrophy');

    // Archive both routines in 'Hypertrophy' removes chip; Undo restores it
    const arch1 = await setRoutineArchived(r1, true);
    const arch2 = await setRoutineArchived(dup, true);
    const { router } = renderTrainingApp('/train/routines');
    await screen.findByRole('heading', { level: 1, name: 'Routines' });
    expect(screen.queryByRole('button', { name: 'Hypertrophy' })).toBeNull();
    await arch1.undo();
    await arch2.undo();
    expect(
      await screen.findByRole('button', { name: 'Hypertrophy', pressed: false }),
    ).toBeInTheDocument();

    // Q3-3-7: an active workout flips Start -> Resume only on the routine it came from; another routine keeps
    // Start, and tapping it explains that one workout runs at a time instead of opening the other workout.
    await put(
      'workouts',
      makeWorkoutInput({ id: makeUuid(99), status: 'active', name: 'Push Day', routineId: r1.id }),
    );
    await router.navigate({ to: '/train/routines' });
    expect(await screen.findAllByRole('button', { name: 'Resume' })).toHaveLength(1);
    const cards = screen.getAllByRole('listitem');
    const pushCard = cards.find((card) => within(card).queryByText('Push Day', { exact: true }));
    const dupCard = cards.find((card) => within(card).queryByText(dup.name, { exact: true }));
    if (!pushCard || !dupCard) throw new Error('Expected the routine and its duplicate as cards');
    expect(within(pushCard).getByRole('button', { name: 'Resume' })).toBeInTheDocument();
    expect(within(dupCard).queryByRole('button', { name: 'Resume' })).toBeNull();
    const user = userEvent.setup();
    await user.click(within(dupCard).getByRole('button', { name: 'Start' }));
    const guard = await screen.findByRole('alertdialog', {
      name: 'Finish or discard Push Day first',
    });
    await user.click(within(guard).getByRole('button', { name: 'Not now' }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(router.state.location.pathname).toBe('/train/routines');
    expect((await listAll('workouts')).filter((w) => w.status === 'active')).toHaveLength(1);
    await user.click(within(pushCard).getByRole('button', { name: 'Resume' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/train/workout/${makeUuid(99)}`);
    });
  });

  it('[PG-1] validates distanceTime positive distance, maps effort RPE 8 <-> rir 2, and enforces ReadOnlyGuard while keeping Start active', async () => {
    const user = userEvent.setup();
    const curSettings = await getSettings();
    await put('settings', {
      ...curSettings,
      id: SINGLETON_IDS.settings,
      training: { ...curSettings.training, effort: 'rpe' },
    });

    // Find a distanceTime exercise or seed a custom one
    const customRun = await put('customExercises', {
      id: makeUuid(20),
      name: 'Sled Push',
      aliases: [],
      equipment: 'other',
      loadType: 'none',
      trackingMode: 'distanceTime',
      muscles: { primary: ['quadriceps'], secondary: [] },
      unilateral: false,
      increment: null,
      bodyweightFraction: 0,
      restClass: 'compound',
      archived: false,
    });

    const routine = await put('routines', {
      id: makeUuid(21),
      name: 'Conditioning & Press',
      folder: '',
      notes: '',
      archived: false,
      exercises: [
        {
          key: makeUuid(22),
          exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
          supersetGroup: null,
          restSec: null,
          notes: '',
          sets: [
            {
              kind: 'working',
              reps: { min: 8, max: 12 },
              load: null,
              rir: 2,
              durationSec: null,
              distance: null,
            },
          ],
          progression: { rule: 'double', increment: null },
        },
        {
          key: makeUuid(23),
          exerciseId: `custom:${customRun.id}`,
          supersetGroup: null,
          restSec: null,
          notes: '',
          sets: [
            {
              kind: 'working',
              reps: null,
              load: null,
              rir: null,
              durationSec: 30,
              distance: { value: 50, unit: 'm' },
            },
          ],
          progression: { rule: 'none', increment: null },
        },
      ],
    });

    renderTrainingApp(`/train/routines/${routine.id}`);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Conditioning & Press' }),
    ).toBeInTheDocument();

    // Planned sets are compact rows (Q3-3-8): open set 1 of both exercises to edit their fields.
    for (const row of screen.getAllByRole('button', { name: /^Set 1\s?,/ })) {
      expect(row).toHaveAttribute('aria-expanded', 'false');
      await user.click(row);
      expect(row).toHaveAttribute('aria-expanded', 'true');
    }

    // Effort mode 'rpe': rir 2 displays as RPE 8; changing to 7.5 stores rir 2.5
    const rpeInputs = await screen.findAllByLabelText('Target RPE');
    const rpeInput = rpeInputs[0] as HTMLInputElement;
    expect(rpeInput).toHaveValue('8');
    await user.clear(rpeInput);
    await user.type(rpeInput, '7.5');

    // DistanceTime: typing 0 shows error and refuses invalid 0
    const distInput = screen.getByLabelText('Distance');
    await user.clear(distInput);
    await user.type(distInput, '0');
    await user.tab();
    expect(await screen.findByText('Enter a positive distance.')).toBeInTheDocument();

    await user.clear(distInput);
    await user.type(distInput, '100');
    await user.tab();
    await user.click(screen.getByRole('button', { name: 'Save routine' }));

    await waitFor(async () => {
      const saved = await getRecord('routines', routine.id);
      expect(saved?.exercises[0]?.sets[0]?.rir).toBe(2.5);
      expect(saved?.exercises[1]?.sets[0]?.distance).toEqual({ value: 100, unit: 'm' });
    });

    // Read-only routine (v: 2) disables Save while keeping Start active
    cleanup();
    const rawRoutine = await getDb().routines.get(routine.id);
    if (rawRoutine) {
      await getDb().routines.put({ ...rawRoutine, v: 2 });
    }
    const { history } = renderTrainingApp(`/train/routines/${routine.id}`);
    expect(await screen.findByText('Update Castiron to edit this')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save routine' })).toBeNull();
    const startBtn = screen.getByRole('button', { name: 'Start' });
    expect(startBtn).toBeEnabled();
    await user.click(startBtn);
    await waitFor(() => {
      expect(history.location.pathname).toMatch(/^\/train\/workout\//);
    });
  });

  it('[Q3F-3b m-2] the one-workout guard names a workout with a blank name "Workout"', async () => {
    const routine = await put('routines', {
      id: makeUuid(30),
      name: 'Pull Day',
      folder: '',
      notes: '',
      archived: false,
      exercises: [],
    });
    const active = makeWorkoutInput({ id: makeUuid(98), status: 'active', routineId: null });
    await getDb().workouts.put({ ...(await put('workouts', active)), name: '   ' });
    renderTrainingApp('/train/routines');
    await screen.findByRole('heading', { level: 1, name: 'Routines' });
    const user = userEvent.setup();
    const card = (await screen.findByText(routine.name, { exact: true })).closest('li');
    if (!card) throw new Error('Expected the routine card');
    await user.click(within(card).getByRole('button', { name: 'Start' }));
    expect(
      await screen.findByRole('alertdialog', { name: 'Finish or discard Workout first' }),
    ).toBeInTheDocument();
  });

  describe('[Q3F-3b m-3] [m-4] compact set rows', () => {
    /** Waits for the custom exercise to load, so the rows show the distance summary (not the weight default). */
    async function waitForDistanceRows(): Promise<void> {
      await waitFor(() => {
        expect(setRow(1)).toHaveTextContent('50 m');
      });
    }

    async function seedDistanceRoutine(
      id: string,
      name: string,
      distanceValue: number,
    ): Promise<string> {
      const customRun = await put('customExercises', {
        id: makeUuid(40),
        name: 'Sled Push',
        aliases: [],
        equipment: 'other',
        loadType: 'none',
        trackingMode: 'distanceTime',
        muscles: { primary: ['quadriceps'], secondary: [] },
        unilateral: false,
        increment: null,
        bodyweightFraction: 0,
        restClass: 'compound',
        archived: false,
      });
      const routine = await put('routines', {
        id,
        name,
        folder: '',
        notes: '',
        archived: false,
        exercises: [
          {
            // Both routines of a test share this slot key, so a row left open from the other routine would show.
            key: makeUuid(41),
            exerciseId: `custom:${customRun.id}`,
            supersetGroup: null,
            restSec: null,
            notes: '',
            sets: [
              {
                kind: 'working',
                reps: null,
                load: null,
                rir: null,
                durationSec: 30,
                distance: { value: 50, unit: 'm' },
              },
              {
                kind: 'working',
                reps: null,
                load: null,
                rir: null,
                durationSec: 30,
                distance: { value: 50, unit: 'm' },
              },
            ],
            progression: { rule: 'none', increment: null },
          },
        ],
      });
      if (distanceValue !== 50) {
        // The schema refuses a planned distance <= 0 at put; a synced or older record can still carry one.
        const raw = await getDb().routines.get(routine.id);
        if (!raw) throw new Error('Expected the seeded routine');
        await getDb().routines.put({
          ...raw,
          exercises: raw.exercises.map((slot) => ({
            ...slot,
            sets: slot.sets.map((ps, idx) =>
              idx === 1 ? { ...ps, distance: { value: distanceValue, unit: 'm' as const } } : ps,
            ),
          })),
        });
      }
      return routine.id;
    }

    function setRow(n: number): HTMLElement {
      return screen.getByRole('button', { name: new RegExp(`^Set ${String(n)}\\s?,`) });
    }

    it('Save with an invalid stored distance opens that collapsed row; collapsing a row with an invalid draft clears the error', async () => {
      const id = await seedDistanceRoutine(makeUuid(42), 'Sled Day', 0);
      renderTrainingApp(`/train/routines/${id}`);
      await screen.findByRole('heading', { level: 1, name: 'Sled Day' });
      await waitForDistanceRows();
      const user = userEvent.setup();
      expect(setRow(2)).toHaveAttribute('aria-expanded', 'false');
      // m-4: a collapsed row controls nothing.
      expect(setRow(2)).not.toHaveAttribute('aria-controls');

      // The schema refuses the stored 0, but Save stays available so its own check can point at the row.
      expect(screen.getByRole('button', { name: 'Save routine' })).toBeEnabled();
      await user.click(screen.getByRole('button', { name: 'Save routine' }));
      expect(await screen.findByText('Enter a positive distance.')).toBeInTheDocument();
      await waitFor(() => {
        expect(setRow(2)).toHaveAttribute('aria-expanded', 'true');
      });
      expect(setRow(1)).toHaveAttribute('aria-expanded', 'false');
      const panelId = setRow(2).getAttribute('aria-controls');
      expect(panelId).toBeTruthy();
      const panel = document.getElementById(panelId ?? '');
      expect(panel).not.toBeNull();
      expect(within(panel as HTMLElement).getByLabelText('Distance')).toHaveValue('0');

      // Fix it, so the stored sets are valid again; then an invalid draft in a row that is collapsed is dropped.
      const distance = within(panel as HTMLElement).getByLabelText('Distance');
      await user.clear(distance);
      await user.type(distance, '80');
      await user.tab();
      await waitFor(() => {
        expect(screen.queryByText('Enter a positive distance.')).toBeNull();
      });
      await user.clear(distance);
      await user.type(distance, '0');
      await user.tab();
      expect(await screen.findByText('Enter a positive distance.')).toBeInTheDocument();
      await user.click(setRow(2));
      expect(setRow(2)).toHaveAttribute('aria-expanded', 'false');
      await waitFor(() => {
        expect(screen.queryByText('Enter a positive distance.')).toBeNull();
      });
      // The invalid draft went with the row: reopened, the field shows the stored value, not the refused 0.
      await user.click(setRow(2));
      expect(screen.getByLabelText('Distance')).not.toHaveValue('0');
      expect(screen.queryByText('Enter a positive distance.')).toBeNull();
    });

    it('another routine opens with every set row collapsed', async () => {
      const first = await seedDistanceRoutine(makeUuid(43), 'Sled Day', 50);
      const second = await seedDistanceRoutine(makeUuid(44), 'Sled Day 2', 50);
      const { router } = renderTrainingApp(`/train/routines/${first}`);
      await screen.findByRole('heading', { level: 1, name: 'Sled Day' });
      await waitForDistanceRows();
      const user = userEvent.setup();
      await user.click(setRow(1));
      expect(setRow(1)).toHaveAttribute('aria-expanded', 'true');

      await router.navigate({ to: '/train/routines/$id', params: { id: second } });
      await screen.findByRole('heading', { level: 1, name: 'Sled Day 2' });
      await waitForDistanceRows();
      expect(setRow(1)).toHaveAttribute('aria-expanded', 'false');
      expect(setRow(1)).not.toHaveAttribute('aria-controls');
      expect(screen.queryByLabelText('Distance')).toBeNull();
    });
  });
});

describe('B6b-1 programs: single-active invariant, synced deloadEveryWeeks: 8, manual pause & finish advance', () => {
  it('[PG-2] [PG-3] preserves synced deloadEveryWeeks: 8 as "Every 8 weeks" across unrelated edit + Save and enforces single active program', async () => {
    const user = userEvent.setup();
    const first = await instantiateProgramTemplate('fullBody3', { startDay: '2026-12-01' });
    const second = await instantiateProgramTemplate('upperLower4', { startDay: '2026-12-07' });

    const firstRow = await getRecord('programs', first.programId);
    const secondRow = await getRecord('programs', second.programId);
    expect(firstRow?.active).toBe(false);
    expect(firstRow?.endedDay).toBe('2026-12-07');
    expect(secondRow?.active).toBe(true);

    // Update secondRow with synced deloadEveryWeeks: 8
    await put('programs', {
      ...(secondRow as TableRecord<'programs'>),
      deloadEveryWeeks: 8,
    });

    renderTrainingApp(`/train/programs/${second.programId}`);
    expect((await screen.findAllByText('Every 8 weeks')).length).toBeGreaterThan(0);

    // Unrelated edit (rename) + Save preserves deloadEveryWeeks: 8
    const nameInput = screen.getByLabelText(/Program name/i);
    await user.clear(nameInput);
    await user.type(nameInput, 'My Renamed UL');
    await user.click(screen.getByRole('button', { name: 'Save program' }));

    await waitFor(async () => {
      const updated = await getRecord('programs', second.programId);
      expect(updated?.name).toBe('My Renamed UL');
      expect(updated?.deloadEveryWeeks).toBe(8);
    });
  });

  it('[PG-6] manual pause/resume in ExerciseDetailView writes g:pause and shows manual banner copy', async () => {
    const user = userEvent.setup();
    const benchCat = fixtureCatalog.exercises.find(
      (e) => e.id === 'fx:Barbell_Bench_Press_-_Medium_Grip',
    );
    const bench = catalogRowToExercise(benchCat as CatalogExercise);

    render(
      <>
        <ExerciseDetailView exercise={bench} />
        <ToastRegion />
      </>,
    );

    const pauseSwitch = await screen.findByRole('switch', { name: /Pause progression/i });
    await user.click(pauseSwitch);

    await waitFor(async () => {
      const prefs = await listAll('exercisePrefs');
      const pref = prefs.find((p) => p.exerciseId === bench.id);
      expect(pref?.progressionPaused).toBe(true);
      expect(pref?.pausedReason).toBe('manual');
    });
    expect(
      await screen.findByText(/Resume in exercise preferences whenever you're ready/),
    ).toBeInTheDocument();

    const resumeBtn = screen.getByRole('button', { name: 'Resume progression' });
    await user.click(resumeBtn);
    await waitFor(async () => {
      const prefs = await listAll('exercisePrefs');
      const pref = prefs.find((p) => p.exerciseId === bench.id);
      expect(pref?.progressionPaused).toBe(false);
      expect(pref?.pausedReason).toBeNull();
    });
  });

  it('[PG-2] [PG-3] [PG-4] advances rotationCursor, 5/3/1 cycle, and GZCLP stages on non-deload workout finish', async () => {
    // 1. Rotation cursor advance
    const rot = await instantiateProgramTemplate('fullBody3', {
      schedule: { type: 'rotation' },
    });
    const wRot = await put(
      'workouts',
      makeWorkoutInput({
        id: makeUuid(301),
        status: 'completed',
        endedAt: Date.now(),
        programId: rot.programId,
        programDayIndex: 0,
      }),
    );
    await advanceProgramOnWorkoutFinish(wRot, []);
    const rotAfter = await getRecord('programs', rot.programId);
    expect(readRotationCursor(rotAfter?.schemeState)).toBe(1);

    // 2. GZCLP T1 success advances load; deload leaves unchanged
    const gz = await instantiateProgramTemplate('gzclp', {
      schemeState: { ...defaultGzclpState('kg') },
    });
    const slotKey = makeUuid(310);
    const wGz = await put(
      'workouts',
      makeWorkoutInput({
        id: makeUuid(311),
        status: 'completed',
        endedAt: Date.now(),
        programId: gz.programId,
        programDayIndex: 0,
        isDeload: false,
        exercises: [
          {
            key: slotKey,
            exerciseId: 'fx:Barbell_Squat',
            supersetGroup: null,
            restSec: null,
            notes: '',
            target: { sets: [], suggestion: null },
          },
        ],
      }),
    );
    const gzSets = await Promise.all(
      [0, 1, 2, 3, 4].map((i) =>
        put(
          'sets',
          makeSetInput(wGz.id, slotKey, 'fx:Barbell_Squat', {
            id: makeUuid(320 + i),
            order: (i + 1) * 1000,
            weight: { value: 60, unit: 'kg' },
            reps: 3,
            completedAt: Date.now(),
          }),
        ),
      ),
    );
    await advanceProgramOnWorkoutFinish(wGz, gzSets);
    const gzAfter = await getRecord('programs', gz.programId);
    const gzState = gzAfter?.schemeState as
      { t1?: { squat?: { load?: { value?: number } } } } | undefined;
    expect(gzState?.t1?.squat?.load?.value).toBe(65);

    // 3. 5/3/1 deload does not advance
    const p531 = await instantiateProgramTemplate('531', {
      schemeState: {
        kind: '531',
        cycle: 1,
        trainingMaxes: default531TrainingMaxes('kg'),
        completedWeek3Lifts: [],
      },
    });
    const wDeload = await put(
      'workouts',
      makeWorkoutInput({
        id: makeUuid(330),
        status: 'completed',
        endedAt: Date.now(),
        programId: p531.programId,
        programDayIndex: 8,
        isDeload: true,
      }),
    );
    await advanceProgramOnWorkoutFinish(wDeload, []);
    const p531After = await getRecord('programs', p531.programId);
    const p531State = p531After?.schemeState as { cycle?: number } | undefined;
    expect(p531State?.cycle).toBe(1);
  });
});

describe('B6b-1 PG-8 integration: onboarding, Adapt for <gym>, Start sheet, Adapt program & Notice', () => {
  it('[PG-8] [ON-3] onboarding Bodyweight slot builds gym settingsPatch + fitted fullBody3 ops for one finish putMany; Not now writes gym only; Skip writes neither', async () => {
    const slot = onboardingSteps[0];
    expect(slot?.id).toBe('program');
    if (!slot) return;

    const bwSlot = applyOnboardingProgramPrimary({
      experience: 'intermediate',
      daysPerWeek: 3,
      presetId: 'bodyweight',
      equipment: [...GYM_PRESETS.bodyweight.equipment],
      apparatus: [...GYM_PRESETS.bodyweight.apparatus],
      templateId: 'fullBody3',
    });

    // Simulate B7a1's single finish putMany: settingsPatch + commit ops
    const currentSettings = await getSettings();
    const patch = slot.settingsPatch?.(bwSlot, currentSettings);
    expect(patch?.gyms?.activeId).toBe(DEFAULT_GYM_ID);
    expect(patch?.gyms?.list[0]?.name).toBe('Bodyweight');
    expect(patch?.gyms?.list[0]?.equipment).toEqual([]);
    expect(patch?.gyms?.list[0]?.apparatus).toEqual([]);

    const ops = (await slot.commit?.(bwSlot)) ?? [];
    expect(ops.every((o) => o.table !== 'settings' && o.table !== 'targets')).toBe(true);
    const { putMany } = await import('@/db');
    await putMany([
      {
        op: 'put',
        table: 'settings',
        record: {
          ...currentSettings,
          ...patch,
          id: SINGLETON_IDS.settings,
          onboardingCompletedAt: 1,
        },
      },
      ...ops,
    ]);

    const settings = await getSettings();
    expect(settings.gyms.activeId).toBe(DEFAULT_GYM_ID);
    expect(settings.gyms.list[0]?.name).toBe('Bodyweight');
    expect(settings.gyms.list[0]?.equipment).toEqual([]);
    expect(settings.gyms.list[0]?.apparatus).toEqual([]);

    const programs = await listAll('programs');
    expect(programs).toHaveLength(1);
    expect(programs[0]?.templateId).toBe('fullBody3');
    expect(programs[0]?.active).toBe(true);
    const routines = await listAll('routines');
    expect(routines).toHaveLength(3);
    const allExIds = routines.flatMap((r) => r.exercises.map((s) => s.exerciseId));
    expect(allExIds).toContain('fx:Pushups');
    expect(allExIds).not.toContain('fx:Barbell_Bench_Press_-_Medium_Grip');

    // Not now -> saves gym via settingsPatch, commit returns 0 ops (no program/routines)
    const notNowSlot = applyOnboardingProgramSecondary({
      experience: 'intermediate',
      daysPerWeek: 3,
      presetId: 'dumbbellsBench',
      equipment: [...GYM_PRESETS.dumbbellsBench.equipment],
      apparatus: [...GYM_PRESETS.dumbbellsBench.apparatus],
      templateId: 'upperLower4',
    });
    const notNowPatch = slot.settingsPatch?.(notNowSlot, currentSettings);
    expect(notNowPatch?.gyms?.list[0]?.name).toBe('Dumbbells & bench');
    expect((await slot.commit?.(notNowSlot)) ?? []).toEqual([]);

    // Top-bar Skip (undefined) -> saves neither gym nor program
    expect(slot.settingsPatch?.(undefined, currentSettings)).toBeUndefined();
    expect((await slot.commit?.(undefined)) ?? []).toEqual([]);
  });

  it('[TR-14] starting a routine copies rest Off (0), Use default (null) and a custom value into the workout slots unchanged', async () => {
    const keys = [makeUuid(2001), makeUuid(2002), makeUuid(2003)];
    const rests = [0, null, 45] as const;
    const ids = ['fx:Barbell_Squat', 'fx:Barbell_Bench_Press_-_Medium_Grip', 'fx:Barbell_Deadlift'];
    const routine = await put('routines', {
      id: makeUuid(2000),
      name: 'Rest copy',
      folder: '',
      notes: '',
      archived: false,
      exercises: keys.map((key, i) => ({
        key,
        exerciseId: ids[i] as string,
        supersetGroup: null,
        restSec: rests[i] ?? null,
        notes: '',
        sets: [
          {
            kind: 'working' as const,
            reps: { min: 5, max: 5 },
            load: null,
            rir: null,
            durationSec: null,
            distance: null,
          },
        ],
        progression: { rule: 'double' as const, increment: null },
      })),
    });
    const workout = await startWorkoutFromRoutine({ routine });
    expect(workout.exercises.map((slot) => slot.restSec)).toEqual([0, null, 45]);
  });

  it('[PG-8] Adapt for <gym> leaves routine byte-identical & stores gymAdapt; Start as planned sets gymAdapt: null; Start sheet gym switch auto-starts', async () => {
    const user = userEvent.setup();
    const fullGym = gymFromPreset('fullGym', { id: DEFAULT_GYM_ID, name: 'Full gym' });
    const dbGym = gymFromPreset('dumbbellsBench', {
      id: makeUuid(401),
      name: 'Dumbbells & bench',
    });
    const bwGym = gymFromPreset('bodyweight', { id: makeUuid(402), name: 'Bodyweight' });
    await writeGyms({ activeId: fullGym.id, list: [fullGym, dbGym, bwGym] });

    const created = await instantiateProgramTemplate('fullBody3', {
      startDay: todayDay(),
      gym: fullGym,
    });
    const program = (await getRecord('programs', created.programId)) as TableRecord<'programs'>;
    const routineBefore = (await getRecord(
      'routines',
      created.routineIds[0] as string,
    )) as TableRecord<'routines'>;
    const routineSnapshotJson = canonicalJson(routineBefore);

    // Adapt for Bodyweight -> routine stays byte-identical, workout keeps source + gymAdapt
    const adaptedWorkout = await startWorkoutFromRoutine({
      routine: routineBefore,
      program,
      programDayIndex: 0,
      adaptToGym: true,
      gym: bwGym,
    });
    const routineAfter = (await getRecord('routines', routineBefore.id)) as TableRecord<'routines'>;
    expect(canonicalJson(routineAfter)).toBe(routineSnapshotJson);
    expect(adaptedWorkout.routineId).toBe(routineBefore.id);
    expect(adaptedWorkout.programId).toBe(program.id);
    expect(adaptedWorkout.programDayIndex).toBe(0);
    expect(adaptedWorkout.gymAdapt).not.toBeNull();
    expect(adaptedWorkout.gymAdapt?.gymId).toBe(bwGym.id);
    expect(adaptedWorkout.gymAdapt?.swappedKeys.length).toBeGreaterThan(0);
    expect(adaptedWorkout.gymAdapt?.leftOutKeys.length).toBeGreaterThan(0);

    // Start as planned -> routine unchanged, gymAdapt: null
    const plannedWorkout = await startWorkoutFromRoutine({
      routine: routineBefore,
      program,
      programDayIndex: 0,
      adaptToGym: false,
      gym: bwGym,
    });
    expect(plannedWorkout.gymAdapt).toBeNull();
    expect(plannedWorkout.exercises.map((s) => s.exerciseId)).toEqual(
      routineBefore.exercises.map((s) => s.exerciseId),
    );

    // StartRoutineSheet: switch active gym from Dumbbells & bench -> Full gym starts immediately
    await writeGyms({ activeId: dbGym.id, list: [fullGym, dbGym] });
    const onStarted = vi.fn();
    const onOpenChange = vi.fn();
    render(
      <StartRoutineSheet
        isOpen
        onOpenChange={onOpenChange}
        routine={routineBefore}
        program={program}
        programDayIndex={0}
        onStarted={onStarted}
      />,
    );
    expect(await screen.findByText(/don't fit Dumbbells & bench/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Training at: Dumbbells & bench/i }));
    await user.click(await screen.findByRole('menuitemradio', { name: /Full gym/i }));
    await waitFor(() => {
      expect(onStarted).toHaveBeenCalledTimes(1);
    });
    expect((await getSettings()).gyms.activeId).toBe(fullGym.id);
  });

  it('[PG-8] Adapt program writes one putMany with Undo; Not now hides notice for active gym and reappears for another gym', async () => {
    const user = userEvent.setup();
    const fullGym = gymFromPreset('fullGym', { id: DEFAULT_GYM_ID, name: 'Full gym' });
    const dbGym = gymFromPreset('dumbbellsBench', {
      id: makeUuid(501),
      name: 'Dumbbells & bench',
    });
    const bwGym = gymFromPreset('bodyweight', { id: makeUuid(502), name: 'Bodyweight' });
    await writeGyms({ activeId: fullGym.id, list: [fullGym, dbGym, bwGym] });

    const created = await instantiateProgramTemplate('upperLower4', {
      startDay: todayDay(),
      gym: fullGym,
    });
    const program = (await getRecord('programs', created.programId)) as TableRecord<'programs'>;
    const routinesBefore = await listAll('routines');
    const routinesMap = new Map(routinesBefore.map((r) => [r.id, r]));

    // Adapt program for Dumbbells & bench + Undo
    const adaptRes = await adaptProgramForGym(program, routinesMap, dbGym);
    expect(adaptRes.ok).toBe(true);
    if (adaptRes.ok) {
      expect(adaptRes.swapsCount).toBeGreaterThan(0);
      const afterAdapt = await getRecord('routines', created.routineIds[0] as string);
      expect(afterAdapt?.exercises.map((s) => s.exerciseId)).toContain('fx:Dumbbell_Bench_Press');
      await adaptRes.undo();
      const afterUndo = await getRecord('routines', created.routineIds[0] as string);
      expect(afterUndo?.exercises.map((s) => s.exerciseId)).toContain(
        'fx:Barbell_Bench_Press_-_Medium_Grip',
      );
    }

    // ProgramEquipmentNotice: Not now stores dbGym.id in hiddenGymNotices, hides for dbGym, shows for bwGym
    await writeGyms({ activeId: dbGym.id, list: [fullGym, dbGym, bwGym] });
    const latestRoutines = new Map((await listAll('routines')).map((r) => [r.id, r]));
    const { rerender } = render(
      <>
        <ProgramEquipmentNotice program={program} routinesById={latestRoutines} />
        <ToastRegion />
      </>,
    );
    expect(
      await screen.findByText(/exercises in Upper\/Lower 4-day don't fit Dumbbells & bench\./),
    ).toBeInTheDocument();
    expect(screen.getByText(/This changes Upper\/Lower 4-day at every gym\./)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Not now' }));
    await waitFor(async () => {
      const updated = await getRecord('programs', program.id);
      expect(readHiddenGymNotices(updated?.schemeState)).toContain(dbGym.id);
    });

    const hiddenProg = (await getRecord('programs', program.id)) as TableRecord<'programs'>;
    rerender(
      <>
        <ProgramEquipmentNotice program={hiddenProg} routinesById={latestRoutines} />
        <ToastRegion />
      </>,
    );
    expect(screen.queryByRole('button', { name: 'Adapt program' })).toBeNull();

    // Switching active gym to Bodyweight makes the notice reappear
    await writeGyms({ activeId: bwGym.id, list: [fullGym, dbGym, bwGym] });
    expect(
      await screen.findByText(/exercises in Upper\/Lower 4-day don't fit Bodyweight\./),
    ).toBeInTheDocument();

    // Direct helper test too
    const hidden2 = await hideProgramGymNotice(hiddenProg, bwGym.id);
    expect(readHiddenGymNotices(hidden2.schemeState)).toEqual([dbGym.id, bwGym.id]);
  });

  it('[PG-2] [PG-3] renders ProgramsPage, 5/3/1 & GZCLP template setup, read-only guard, and End program', async () => {
    const user = userEvent.setup();
    const { router } = renderTrainingApp('/train/programs');
    expect(await screen.findByRole('heading', { level: 1, name: 'Programs' })).toBeInTheDocument();
    expect(await screen.findByText('5/3/1 4-day')).toBeInTheDocument();
    expect(screen.getByText('GZCLP 4-day')).toBeInTheDocument();

    // Navigate to 5/3/1 template setup and verify Training Max fields
    await router.navigate({
      to: '/train/programs/$id',
      params: { id: 'new' },
      search: { template: '531' },
    });
    expect(await screen.findByText(/5\/3\/1 Training Maxes/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Start program' }));
    await waitFor(async () => {
      const progs = await listAll('programs');
      expect(progs.some((p) => p.templateId === '531' && p.active)).toBe(true);
    });

    // Navigate to GZCLP template setup and instantiate
    await router.navigate({
      to: '/train/programs/$id',
      params: { id: 'new' },
      search: { template: 'gzclp' },
    });
    expect(await screen.findByText(/GZCLP starting weights/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Start program' }));
    let gzProgId = '';
    await waitFor(async () => {
      const progs = await listAll('programs');
      const gz = progs.find((p) => p.templateId === 'gzclp' && p.active);
      expect(gz).toBeDefined();
      gzProgId = gz?.id ?? '';
    });

    // End active GZCLP program from ProgramsPage
    await router.navigate({ to: '/train/programs' });
    const endBtn = await screen.findByRole('button', { name: 'End program' });
    await user.click(endBtn);
    await waitFor(async () => {
      const ended = await getRecord('programs', gzProgId);
      expect(ended?.active).toBe(false);
    });

    // Read-only program (v: 2) hides Save program and shows ReadOnlyGuard banner
    cleanup();
    const rawProg = await getDb().programs.get(gzProgId);
    if (rawProg) await getDb().programs.put({ ...rawProg, v: 2 });
    renderTrainingApp(`/train/programs/${gzProgId}`);
    expect(await screen.findByText('Update Castiron to edit this')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save program' })).toBeNull();
  });

  it('[PG-3] [TD-2] TrainHubPage and TrainingTodayCard show empty state, Up next, Skip day + Undo, and 1-tap start', async () => {
    const user = userEvent.setup();
    // Empty state on /train shows Choose a starter program
    const { router } = renderTrainingApp('/train');
    expect(await screen.findByText('Choose a starter program')).toBeInTheDocument();

    // Instantiate a rotation program so today always has an Up next routine
    await instantiateProgramTemplate('fullBody3', {
      startDay: todayDay(),
      schedule: { type: 'rotation' },
    });

    expect(await screen.findByRole('button', { name: /Start Full Body A/i })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Skip day' }));
    expect(await screen.findByRole('button', { name: /Start Full Body B/i })).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(await screen.findByRole('button', { name: /Start Full Body A/i })).toBeInTheDocument();

    // Today card starts scheduled workout in 1 tap
    await router.navigate({ to: '/today' });
    const todayStart = await screen.findByRole('button', { name: /Start Full Body A/i });
    await user.click(todayStart);
    await waitFor(async () => {
      const workouts = await listAll('workouts');
      expect(workouts.some((w) => w.status === 'active')).toBe(true);
    });
  });

  it('[ON-3] [PG-8] ProgramOnboardingStep switches presets, opens Customize equipment, and selects another template', async () => {
    const user = userEvent.setup();
    let latestValue: unknown = undefined;
    const onChange = vi.fn((next: unknown) => {
      latestValue = next;
    });
    const setValid = vi.fn();

    const { rerender } = render(
      <ProgramOnboardingStep value={latestValue} onChange={onChange} setValid={setValid} />,
    );

    expect(await screen.findByText('Upper/Lower 4-day')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Bodyweight' }));
    expect(onChange).toHaveBeenCalled();

    rerender(<ProgramOnboardingStep value={latestValue} onChange={onChange} setValid={setValid} />);
    expect(
      await screen.findByText(/Left out — nothing similar fits Bodyweight:/i),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/needs a barbell/i).length).toBeGreaterThanOrEqual(2);

    // Open Customize equipment disclosure
    await user.click(screen.getByRole('button', { name: 'Customize equipment' }));
    expect(await screen.findByText('Barbell')).toBeInTheDocument();
  });

  it('[PG-4] [PG-8] renders SuggestionBanner copy and exercises ProgramEquipmentNotice See changes + Adapt program + Undo', async () => {
    const user = userEvent.setup();
    const { unmount } = render(
      <SuggestionBanner
        suggestion={{ load: { value: 82.5, unit: 'kg' }, reps: 8, reason: 'increaseLoad' }}
        lastTopLoad={{ value: 80, unit: 'kg' }}
        plannedSets={[
          {
            kind: 'working',
            reps: { min: 8, max: 12 },
            load: null,
            rir: 2,
            durationSec: null,
            distance: null,
          },
        ]}
        massUnit="kg"
      />,
    );
    expect(screen.getByText(/All sets hit target/i)).toBeInTheDocument();
    unmount();

    const fullGym = gymFromPreset('fullGym', { id: DEFAULT_GYM_ID, name: 'Full gym' });
    const dbGym = gymFromPreset('dumbbellsBench', {
      id: makeUuid(601),
      name: 'Dumbbells & bench',
    });
    await writeGyms({ activeId: dbGym.id, list: [fullGym, dbGym] });
    const created = await instantiateProgramTemplate('fullBody3', {
      startDay: todayDay(),
      gym: fullGym,
    });
    const program = (await getRecord('programs', created.programId)) as TableRecord<'programs'>;
    const routinesMap = new Map((await listAll('routines')).map((r) => [r.id, r]));

    render(
      <>
        <ProgramEquipmentNotice program={program} routinesById={routinesMap} />
        <ToastRegion />
      </>,
    );

    // Expand See changes disclosure
    const seeChanges = await screen.findByRole('button', { name: /See changes/i });
    await user.click(seeChanges);
    expect((await screen.findAllByText(/Barbell Bench Press/i)).length).toBeGreaterThan(0);

    // Adapt program via button -> writes updated routines + shows Undo toast
    await user.click(screen.getByRole('button', { name: 'Adapt program' }));
    await waitFor(async () => {
      const updated = await getRecord('routines', created.routineIds[0] as string);
      expect(updated?.exercises.some((s) => s.exerciseId === 'fx:Dumbbell_Bench_Press')).toBe(true);
    });
    const undoBtn = await screen.findByRole('button', { name: 'Undo' });
    await user.click(undoBtn);
    await waitFor(async () => {
      const restored = await getRecord('routines', created.routineIds[0] as string);
      expect(
        restored?.exercises.some((s) => s.exerciseId === 'fx:Barbell_Bench_Press_-_Medium_Grip'),
      ).toBe(true);
    });
  });

  it('[PG-1] [PG-7] exercises RoutinesPage search, folder filter, rename/move, duplicate, archive + Undo, and new routine editor flow', async () => {
    const user = userEvent.setup();
    await instantiateProgramTemplate('fullBody3', { startDay: todayDay() });
    renderTrainingApp('/train/routines');
    expect(await screen.findByRole('heading', { level: 1, name: 'Routines' })).toBeInTheDocument();

    // Duplicate a routine from the list card
    const dupButtons = await screen.findAllByRole('button', { name: 'Duplicate' });
    await user.click(dupButtons[0] as HTMLElement);
    await waitFor(async () => {
      expect((await listAll('routines')).length).toBe(4);
    });

    // Archive a routine from the list card + Undo
    const archButtons = screen.getAllByRole('button', { name: 'Archive' });
    await user.click(archButtons[0] as HTMLElement);
    await waitFor(async () => {
      const archived = (await listAll('routines')).filter((r) => r.archived);
      expect(archived.length).toBe(1);
    });

    // Toggle Archived filter chip to view archived routine, then click Undo
    await user.click(screen.getByRole('button', { name: 'Archived' }));
    expect(await screen.findByRole('button', { name: 'Unarchive' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Unarchive' }));
    await waitFor(async () => {
      const archived = (await listAll('routines')).filter((r) => r.archived);
      expect(archived.length).toBe(0);
    });

    // Filter by folder chip and open Rename folder dialog
    const folderChip = screen.getByRole('button', { name: 'Full Body 3-day', pressed: false });
    await user.click(folderChip);
    const renameBtn = await screen.findByRole('button', { name: 'Rename folder' });
    await user.click(renameBtn);
    const folderInput = await screen.findByLabelText('Folder name');
    await user.clear(folderInput);
    await user.type(folderInput, 'Main Block');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      const list = await listAll('routines');
      expect(list.some((r) => r.folder === 'Main Block')).toBe(true);
    });

    // Open New routine editor, add an exercise, add a set, and save
    await user.click(screen.getAllByRole('button', { name: 'New routine' })[0] as HTMLElement);
    const nameInput = await screen.findByLabelText(/Routine name/i);
    await user.clear(nameInput);
    await user.type(nameInput, 'Quick Arms');
    await user.click(screen.getByRole('button', { name: 'Add exercise' }));
    const pickerSearch = await screen.findByPlaceholderText(/Search by name or alias/i);
    await user.type(pickerSearch, 'Barbell Biceps Curl');
    const pickButtons = await screen.findAllByRole('button', { name: /Barbell Biceps Curl/i });
    await user.click(pickButtons[0] as HTMLElement);
    const addSetBtn = await screen.findByRole('button', { name: 'Add planned set' });
    await user.click(addSetBtn);
    await user.click(screen.getByRole('button', { name: 'Save routine' }));
    await waitFor(async () => {
      const saved = (await listAll('routines')).find((r) => r.name === 'Quick Arms');
      expect(saved).toBeDefined();
      expect(saved?.exercises.length).toBe(1);
      expect(saved?.exercises[0]?.sets.length).toBeGreaterThanOrEqual(2);
    });
  });

  it('[PG-2] [PG-4] [PG-8] fix round 1: kg->lb editor conversion, non-positional GZCLP advance, rotation dayIndex+1, onboarding 531/GZCLP notes, and hub non-ended count', async () => {
    const user = userEvent.setup();

    // 1. Program editor converts stored kg 5/3/1 TMs to lb and saves rounded lb values.
    const created531 = await instantiateProgramTemplate('531', { startDay: todayDay() });
    const curSettings = await getSettings();
    await put('settings', {
      ...curSettings,
      id: SINGLETON_IDS.settings,
      units: { ...curSettings.units, mass: 'lb' },
    });

    renderTrainingApp(`/train/programs/${created531.programId}`);
    const squatInput = await screen.findByLabelText(/Squat TM \(lb\)/i);
    // 85 kg -> 187.39 lb -> roundUnitLoad(..., 'lb') = 185 lb
    expect(squatInput).toHaveValue('185');
    await user.clear(squatInput);
    await user.type(squatInput, '190');
    await user.click(screen.getByRole('button', { name: 'Save program' }));

    await waitFor(async () => {
      const saved531 = await getRecord('programs', created531.programId);
      const tms = (
        saved531?.schemeState as
          { trainingMaxes?: Record<string, { value: number; unit: string }> } | undefined
      )?.trainingMaxes;
      expect(tms?.['squat']).toEqual({ value: 190, unit: 'lb' });
      expect(tms?.['bench']).toEqual({ value: 130, unit: 'lb' });
    });
    cleanup();

    // Restore kg for remaining assertions
    await put('settings', {
      ...curSettings,
      id: SINGLETON_IDS.settings,
      units: { ...curSettings.units, mass: 'kg' },
    });

    // 2. Rotation cursor advances to workout.programDayIndex + 1 (not cursor + 1).
    const rot = await instantiateProgramTemplate('fullBody3', {
      startDay: todayDay(),
      schedule: { type: 'rotation' },
      schemeState: { rotationCursor: 2 },
    });
    const wRotOld = await put(
      'workouts',
      makeWorkoutInput({
        id: makeUuid(801),
        status: 'completed',
        endedAt: Date.now(),
        programId: rot.programId,
        programDayIndex: 0,
      }),
    );
    await advanceProgramOnWorkoutFinish(wRotOld, []);
    expect(readRotationCursor((await getRecord('programs', rot.programId))?.schemeState)).toBe(1);

    // 3. Non-positional GZCLP advance: Adapt-for-gym routine without T1 Squat has Bench T2 at slot 0 -> advances T2 only, T1 untouched!
    const gz = await instantiateProgramTemplate('gzclp', {
      startDay: todayDay(),
      schemeState: { ...defaultGzclpState('kg') },
    });
    const benchSlotKey = makeUuid(810);
    const wGzAdapted = await put(
      'workouts',
      makeWorkoutInput({
        id: makeUuid(811),
        status: 'completed',
        endedAt: Date.now(),
        programId: gz.programId,
        programDayIndex: 0, // Day 0: T1=squat, T2=bench
        isDeload: false,
        exercises: [
          {
            key: benchSlotKey,
            exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
            supersetGroup: null,
            restSec: null,
            notes: '',
            target: { sets: [], suggestion: null },
          },
        ],
      }),
    );
    const t2Sets = await Promise.all(
      [0, 1, 2].map((i) =>
        put(
          'sets',
          makeSetInput(wGzAdapted.id, benchSlotKey, 'fx:Barbell_Bench_Press_-_Medium_Grip', {
            id: makeUuid(820 + i),
            order: (i + 1) * 1000,
            weight: { value: 30, unit: 'kg' },
            reps: 10,
            completedAt: Date.now(),
          }),
        ),
      ),
    );
    await advanceProgramOnWorkoutFinish(wGzAdapted, t2Sets);
    const gzAfter = await getRecord('programs', gz.programId);
    const gzState = gzAfter?.schemeState as
      | {
          t1?: { squat?: { load?: { value?: number } }; bench?: { load?: { value?: number } } };
          t2?: { bench?: { load?: { value?: number } } };
        }
      | undefined;
    const initialGz = defaultGzclpState('kg');
    expect(gzState?.t1?.squat?.load?.value).toBe(initialGz.t1.squat.load.value); // T1 squat untouched
    expect(gzState?.t1?.bench?.load?.value).toBe(initialGz.t1.bench.load.value); // T1 bench untouched (not misclassified!)
    expect(gzState?.t2?.bench?.load?.value).toBe(initialGz.t2.bench.load.value + 2.5); // T2 bench advanced (+2.5 kg)

    // 4. Hub Quick access Programs count excludes ended programs.
    const endedRes = await endProgram(gzAfter as TableRecord<'programs'>, todayDay());
    expect(endedRes.updated.endedDay).toBe(todayDay());
    // created531 and rot were ended when later programs activated; gz was just ended -> 0 non-ended programs.
    renderTrainingApp('/train');
    expect(await screen.findByText('0 programs')).toBeInTheDocument();
    cleanup();

    // 5. Onboarding 5/3/1 and GZCLP cards show default Training Maxes / starting weights disclosure line.
    render(
      <ProgramOnboardingStep
        value={{
          experience: 'experienced',
          daysPerWeek: 4,
          presetId: 'fullGym',
          equipment: [...GYM_PRESETS.fullGym.equipment],
          apparatus: [...GYM_PRESETS.fullGym.apparatus],
          templateId: '531',
        }}
        onChange={vi.fn()}
        setValid={vi.fn()}
      />,
    );
    expect(
      await screen.findByText(
        'Starts from default Training Maxes — you can set yours in the program.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Starts from default starting weights — you can set yours in the program.'),
    ).toBeInTheDocument();
  });

  it('[PG-3] WorkoutLoggerPage handleFinish opens summary immediately and toasts if advanceProgramOnWorkoutFinish rejects', async () => {
    const user = userEvent.setup();
    const rot = await instantiateProgramTemplate('fullBody3', {
      startDay: todayDay(),
      schedule: { type: 'rotation' },
    });
    const activeW = await put(
      'workouts',
      makeWorkoutInput({
        id: makeUuid(850),
        status: 'active',
        programId: rot.programId,
        programDayIndex: 0,
      }),
    );

    const spy = vi
      .spyOn(programActions, 'advanceProgramOnWorkoutFinish')
      .mockRejectedValueOnce(new Error('scheme write failed'));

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
        path: '/train/workout/$id',
        component: WorkoutLoggerPage,
      }),
      createRoute({ getParentRoute: () => root, path: '/train', component: () => <h1>Train</h1> }),
    ];
    const history = createMemoryHistory({ initialEntries: [`/train/workout/${activeW.id}`] });
    const router = createRouter({ routeTree: root.addChildren(routes), history });
    render(<RouterProvider router={router} />);

    const finishBtn = await screen.findByRole('button', { name: 'Finish' });
    await user.click(finishBtn);

    // Summary still opens despite advanceProgramOnWorkoutFinish throwing, and error toast is shown.
    expect(
      await screen.findByText(/Workout saved, but program progress could not update/i),
    ).toBeInTheDocument();
    expect(await screen.findByText(/Workout complete/i)).toBeInTheDocument();
    expect((await getRecord('workouts', activeW.id))?.status).toBe('completed');
    spy.mockRestore();
  });

  it('[PG-3] [PG-4] fix round 2 (issue 13): finishActiveWorkout & handleFinish prevent double finish/advance, disable Finish while in flight, keep endedAt on completed row, and advance on Finish other', async () => {
    const user = userEvent.setup();
    const today = todayDay();

    // 1. GZCLP Day 0 double-finish race: two concurrent finishActiveWorkout calls + UI double tap.
    const gz = await instantiateProgramTemplate('gzclp', {
      startDay: today,
      schemeState: { ...defaultGzclpState('kg') },
    });
    const slotKey = makeUuid(900);
    const activeGz = await put(
      'workouts',
      makeWorkoutInput({
        id: makeUuid(901),
        status: 'active',
        startedAt: 1_700_000_000_000,
        programId: gz.programId,
        programDayIndex: 0,
        isDeload: false,
        exercises: [
          {
            key: slotKey,
            exerciseId: 'fx:Barbell_Squat',
            supersetGroup: null,
            restSec: null,
            notes: '',
            target: { sets: [], suggestion: null },
          },
        ],
      }),
    );
    await Promise.all(
      [0, 1, 2, 3, 4].map((i) =>
        put(
          'sets',
          makeSetInput(activeGz.id, slotKey, 'fx:Barbell_Squat', {
            id: makeUuid(910 + i),
            order: (i + 1) * 1000,
            weight: { value: 60, unit: 'kg' },
            reps: 3,
            completedAt: 1_700_000_100_000,
          }),
        ),
      ),
    );

    let releaseFinish!: () => void;
    const finishGate = new Promise<void>((resolve) => {
      releaseFinish = resolve;
    });
    const realFinishActive = trainingActions.finishActiveWorkout;
    const finishSpy = vi
      .spyOn(trainingActions, 'finishActiveWorkout')
      .mockRejectedValueOnce(new Error('transient finish failure'))
      .mockImplementation(async (workoutId, nowMs) => {
        await finishGate;
        return realFinishActive(workoutId, nowMs ?? 1_700_000_500_000);
      });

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
        path: '/train/workout/$id',
        component: WorkoutLoggerPage,
      }),
      createRoute({ getParentRoute: () => root, path: '/train', component: () => <h1>Train</h1> }),
    ];
    const history = createMemoryHistory({ initialEntries: [`/train/workout/${activeGz.id}`] });
    const router = createRouter({ routeTree: root.addChildren(routes), history });
    render(<RouterProvider router={router} />);

    const finishBtn = await screen.findByRole('button', { name: 'Finish' });
    // If finishActiveWorkout rejects, the guard releases and Finish re-enables for retry.
    await user.click(finishBtn);
    await waitFor(() => {
      expect(finishBtn).toBeEnabled();
    });
    expect(finishSpy).toHaveBeenCalledTimes(1);

    // Retry starts finishing; button is immediately disabled while in flight.
    await user.click(finishBtn);
    await waitFor(() => {
      expect(finishBtn).toBeDisabled();
    });
    // Attempt a second click before the first resolves: blocked by ref & disabled state.
    await user.click(finishBtn);
    expect(finishSpy).toHaveBeenCalledTimes(2);

    releaseFinish();
    expect(await screen.findByText(/Workout complete/i)).toBeInTheDocument();
    await waitFor(async () => {
      const prog = await getRecord('programs', gz.programId);
      const t1Squat = (
        prog?.schemeState as
          { t1?: { squat?: { load?: { value?: number }; stage?: number } } } | undefined
      )?.t1?.squat;
      // 60 -> 65 kg ONCE and stage stays 0 (a second advance would have failed stage 0 -> 1).
      expect(t1Squat?.load?.value).toBe(65);
      expect(t1Squat?.stage).toBe(0);
    });
    const storedCompleted = await getRecord('workouts', activeGz.id);
    expect(storedCompleted?.status).toBe('completed');
    const firstEndedAt = storedCompleted?.endedAt;
    expect(firstEndedAt).toBe(1_700_000_500_000);
    finishSpy.mockRestore();

    // 2. Data-path idempotency: calling finishActiveWorkout again on an already-completed workout
    // writes nothing (endedAt unchanged) and returns finishedNow: false.
    const secondRes = await trainingActions.finishActiveWorkout(activeGz.id, 1_700_999_999_999);
    expect(secondRes.finishedNow).toBe(false);
    expect(secondRes.workout?.endedAt).toBe(firstEndedAt);
    expect((await getRecord('workouts', activeGz.id))?.endedAt).toBe(firstEndedAt);

    // Also test two concurrent data-layer calls on a fresh active workout -> exactly one finishes.
    const raceWorkout = await put(
      'workouts',
      makeWorkoutInput({ id: makeUuid(920), status: 'active', startedAt: 1_700_000_000_000 }),
    );
    const [r1, r2] = await Promise.all([
      trainingActions.finishActiveWorkout(raceWorkout.id, 1_700_000_200_000),
      trainingActions.finishActiveWorkout(raceWorkout.id, 1_700_000_900_000),
    ]);
    expect([r1.finishedNow, r2.finishedNow].filter(Boolean)).toHaveLength(1);
    cleanup();

    // 3. "Finish other" in dual-active-workout banner finishes the other workout and advances its program.
    const rot = await instantiateProgramTemplate('fullBody3', {
      startDay: today,
      schedule: { type: 'rotation' },
    });
    const otherActive = await put(
      'workouts',
      makeWorkoutInput({
        id: makeUuid(930),
        name: 'Other Rotation Day',
        status: 'active',
        programId: rot.programId,
        programDayIndex: 0,
      }),
    );
    const currentActive = await put(
      'workouts',
      makeWorkoutInput({
        id: makeUuid(931),
        name: 'Current Workout',
        status: 'active',
      }),
    );
    const history2 = createMemoryHistory({
      initialEntries: [`/train/workout/${currentActive.id}`],
    });
    const router2 = createRouter({ routeTree: root.addChildren(routes), history: history2 });
    render(<RouterProvider router={router2} />);

    const finishOtherBtn = await screen.findByRole('button', { name: 'Finish other' });
    await user.click(finishOtherBtn);
    await waitFor(async () => {
      expect((await getRecord('workouts', otherActive.id))?.status).toBe('completed');
      expect(readRotationCursor((await getRecord('programs', rot.programId))?.schemeState)).toBe(1);
    });
  });

  function renderLoggerAt(workoutId: string) {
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
        path: '/train/workout/$id',
        component: WorkoutLoggerPage,
      }),
      createRoute({ getParentRoute: () => root, path: '/train', component: () => <h1>Train</h1> }),
    ];
    const history = createMemoryHistory({ initialEntries: [`/train/workout/${workoutId}`] });
    const router = createRouter({ routeTree: root.addChildren(routes), history });
    return render(<RouterProvider router={router} />);
  }

  it('[PG-3] [PG-4] Finish other advances a GZCLP program workout and toasts success only when nothing failed', async () => {
    resetToastsForTests();
    const user = userEvent.setup();
    const gz = await instantiateProgramTemplate('gzclp', {
      startDay: todayDay(),
      schemeState: { ...defaultGzclpState('kg') },
    });
    const slotKey = makeUuid(1900);
    const otherGz = await put(
      'workouts',
      makeWorkoutInput({
        id: makeUuid(1901),
        name: 'Other GZCLP Day',
        status: 'active',
        startedAt: 1_700_000_000_000,
        programId: gz.programId,
        programDayIndex: 0,
        exercises: [
          {
            key: slotKey,
            exerciseId: 'fx:Barbell_Squat',
            supersetGroup: null,
            restSec: null,
            notes: '',
            target: { sets: [], suggestion: null },
          },
        ],
      }),
    );
    await Promise.all(
      [0, 1, 2, 3, 4].map((i) =>
        put(
          'sets',
          makeSetInput(otherGz.id, slotKey, 'fx:Barbell_Squat', {
            id: makeUuid(1910 + i),
            order: (i + 1) * 1000,
            weight: { value: 60, unit: 'kg' },
            reps: 3,
            completedAt: 1_700_000_100_000,
          }),
        ),
      ),
    );
    const current = await put(
      'workouts',
      makeWorkoutInput({ id: makeUuid(1902), name: 'Current Workout', status: 'active' }),
    );
    renderLoggerAt(current.id);

    await user.click(await screen.findByRole('button', { name: 'Finish other' }));
    expect((await screen.findAllByText('Finished other workout')).length).toBeGreaterThan(0);
    expect((await getRecord('workouts', otherGz.id))?.status).toBe('completed');
    const squat = (
      (await getRecord('programs', gz.programId))?.schemeState as
        { t1?: { squat?: { load?: { value?: number }; stage?: number } } } | undefined
    )?.t1?.squat;
    // 60 -> 65 kg, once.
    expect(squat?.load?.value).toBe(65);
    expect(squat?.stage).toBe(0);
  });

  it('[PG-3] [PG-4] Finish other and Discard other name a workout that fails, keep going, and skip the success toast', async () => {
    resetToastsForTests();
    const user = userEvent.setup();
    const first = await put(
      'workouts',
      makeWorkoutInput({ id: makeUuid(1920), name: 'Failing Workout', status: 'active' }),
    );
    const second = await put(
      'workouts',
      makeWorkoutInput({ id: makeUuid(1921), name: 'Passing Workout', status: 'active' }),
    );
    const current = await put(
      'workouts',
      makeWorkoutInput({ id: makeUuid(1922), name: 'Current Workout', status: 'active' }),
    );
    const realFinish = trainingActions.finishActiveWorkout;
    const finishSpy = vi
      .spyOn(trainingActions, 'finishActiveWorkout')
      .mockImplementation(async (workoutId, nowMs) => {
        if (workoutId === first.id) throw new Error('finish write failed');
        return realFinish(workoutId, nowMs);
      });
    renderLoggerAt(current.id);

    await user.click(await screen.findByRole('button', { name: 'Finish other' }));
    expect(
      (await screen.findAllByText('Could not finish “Failing Workout”.')).length,
    ).toBeGreaterThan(0);
    await waitFor(async () => {
      expect((await getRecord('workouts', second.id))?.status).toBe('completed');
    });
    expect((await getRecord('workouts', first.id))?.status).toBe('active');
    expect(screen.queryAllByText('Finished other workout')).toHaveLength(0);
    finishSpy.mockRestore();

    const discardSpy = vi
      .spyOn(trainingActions, 'discardWorkout')
      .mockRejectedValueOnce(new Error('discard write failed'));
    await user.click(await screen.findByRole('button', { name: 'Discard other' }));
    expect(
      (await screen.findAllByText('Could not discard “Failing Workout”.')).length,
    ).toBeGreaterThan(0);
    expect(screen.queryAllByText('Discarded other workout')).toHaveLength(0);
    expect((await getRecord('workouts', first.id))?.status).toBe('active');
    discardSpy.mockRestore();

    // A retry with nothing failing shows the success toast.
    await user.click(screen.getByRole('button', { name: 'Discard other' }));
    expect((await screen.findAllByText('Discarded other workout')).length).toBeGreaterThan(0);
    expect((await getRecord('workouts', first.id))?.status).toBe('discarded');
  });

  it('[PG-3] [TD-2] fix round 2 (issue 15a & 15b): Today card & training.startWorkout skip completed-today weekday workout, and error toasts catch rejected start/skip', async () => {
    const user = userEvent.setup();
    const today = todayDay();
    const todayWd = weekdayOf(today);
    const tomorrowWd = (todayWd + 1) % 7;

    const rA = await put('routines', {
      id: makeUuid(950),
      name: 'Done Today Routine',
      folder: 'Split',
      notes: '',
      archived: false,
      exercises: [
        {
          key: makeUuid(951),
          exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
          supersetGroup: null,
          restSec: null,
          notes: '',
          sets: [
            {
              kind: 'working',
              reps: { min: 5, max: 5 },
              load: { value: 60, unit: 'kg' },
              rir: 2,
              durationSec: null,
              distance: null,
            },
          ],
          progression: { rule: 'double', increment: null },
        },
      ],
    });
    const rB = await put('routines', {
      id: makeUuid(952),
      name: 'Next Scheduled Routine',
      folder: 'Split',
      notes: '',
      archived: false,
      exercises: [
        {
          key: makeUuid(953),
          exerciseId: 'fx:Barbell_Squat',
          supersetGroup: null,
          restSec: null,
          notes: '',
          sets: [
            {
              kind: 'working',
              reps: { min: 5, max: 5 },
              load: { value: 80, unit: 'kg' },
              rir: 2,
              durationSec: null,
              distance: null,
            },
          ],
          progression: { rule: 'double', increment: null },
        },
      ],
    });
    const prog = await put('programs', {
      id: makeUuid(954),
      name: 'Weekday Done Test',
      templateId: null,
      routineIds: [rA.id, rB.id],
      schedule: { type: 'weekdays', days: [todayWd, tomorrowWd] },
      startDay: today,
      endedDay: null,
      active: true,
      deloadEveryWeeks: null,
      schemeState: {},
    });
    await put(
      'workouts',
      makeWorkoutInput({
        id: makeUuid(955),
        day: today,
        status: 'completed',
        endedAt: Date.now(),
        programId: prog.id,
        programDayIndex: 0,
        routineId: rA.id,
      }),
    );

    // 15a: Today card moves to Next Scheduled Routine (does NOT re-offer Done Today Routine).
    renderTrainingApp('/today');
    expect(
      await screen.findByRole('button', { name: 'Start Next Scheduled Routine' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start Done Today Routine' })).toBeNull();

    // 15b: TrainingTodayCard handleSkipDay toast catch (does not throw).
    const skipSpy = vi
      .spyOn(programActions, 'skipProgramDay')
      .mockRejectedValueOnce(new Error('today skip failed'));
    await user.click(screen.getByRole('button', { name: 'Skip day' }));
    expect(await screen.findByText('today skip failed')).toBeInTheDocument();
    skipSpy.mockRestore();
    cleanup();

    // 15b: TrainHubProgramSections handleSkipDay & HubDesktopRoutinesSection.handleStart toast catches.
    renderTrainingApp('/train');
    await screen.findByRole('button', { name: 'Start Next Scheduled Routine' });
    const hubSkipSpy = vi.spyOn(programActions, 'skipProgramDay').mockRejectedValueOnce('raw');
    await user.click(screen.getByRole('button', { name: 'Skip day' }));
    expect(await screen.findByText('Could not skip day.')).toBeInTheDocument();
    hubSkipSpy.mockRestore();

    const hubStartSpy = vi
      .spyOn(programActions, 'startWorkoutFromRoutine')
      .mockRejectedValueOnce(new Error('routine too big'));
    const desktopStartBtns = screen.getAllByRole('button', { name: 'Start' });
    await user.click(desktopStartBtns[0] as HTMLElement);
    expect(await screen.findByText('routine too big')).toBeInTheDocument();
    hubStartSpy.mockRestore();
    cleanup();

    // 15a: Global training.startWorkout quick action starts Next Scheduled Routine (not completed rA).
    const startAction = trainingContributions.quickActions?.find(
      (qa) => qa.id === 'training.startWorkout',
    );
    expect(startAction).toBeDefined();
    const navigated: string[] = [];
    if (startAction?.run) {
      await startAction.run({
        navigate: (to: string) => {
          navigated.push(to);
        },
      });
    }
    expect(navigated).toHaveLength(1);
    const createdWorkouts = (await listAll('workouts')).filter((w) => w.status === 'active');
    expect(createdWorkouts).toHaveLength(1);
    expect(createdWorkouts[0]?.routineId).toBe(rB.id);
    expect(createdWorkouts[0]?.programDayIndex).toBe(1);

    // 15b: training.startWorkout quick action catches rejection and toasts PROGRAM_COPY.couldNotStartWorkout.
    render(<ToastRegion />);
    const qaSpy = vi
      .spyOn(programActions, 'startOrResumeScheduledWorkout')
      .mockRejectedValueOnce('non-error');
    if (startAction?.run) {
      await expect(
        startAction.run({
          navigate: vi.fn(),
        }),
      ).resolves.toBeUndefined();
    }
    expect(await screen.findByText('Could not start workout.')).toBeInTheDocument();
    qaSpy.mockRestore();
  });

  it('[NAV-D] links exercise names, guards unsaved edits, orders History first, and uses P2 back links', async () => {
    const user = userEvent.setup();
    const benchCat = fixtureCatalog.exercises.find(
      (e) => e.id === 'fx:Barbell_Bench_Press_-_Medium_Grip',
    );
    const bench = catalogRowToExercise(benchCat as CatalogExercise);
    const r = await put('routines', {
      id: makeUuid(960),
      name: 'Upper Nav Test',
      folder: '',
      notes: '',
      archived: false,
      exercises: [
        {
          key: makeUuid(961),
          exerciseId: bench.id,
          supersetGroup: null,
          restSec: null,
          notes: '',
          sets: [
            {
              kind: 'working',
              reps: { min: 8, max: 12 },
              load: null,
              rir: 2,
              durationSec: null,
              distance: null,
            },
          ],
          progression: { rule: 'double', increment: null },
        },
      ],
    });
    const r2 = await put('routines', {
      id: makeUuid(963),
      name: 'Lower Nav Test',
      folder: '',
      notes: '',
      archived: false,
      exercises: [
        {
          key: makeUuid(964),
          exerciseId: bench.id,
          supersetGroup: null,
          restSec: null,
          notes: '',
          sets: [
            {
              kind: 'working',
              reps: { min: 8, max: 12 },
              load: null,
              rir: 2,
              durationSec: null,
              distance: null,
            },
          ],
          progression: { rule: 'double', increment: null },
        },
      ],
    });
    const prog = await put('programs', {
      id: makeUuid(962),
      name: 'Program Nav Test',
      templateId: null,
      routineIds: [r.id, r2.id],
      schedule: { type: 'rotation' },
      startDay: todayDay(),
      endedDay: null,
      active: true,
      deloadEveryWeeks: null,
      schemeState: {},
    });

    // 1. ExerciseDetailView puts History & PRs before Muscles & setup
    render(<ExerciseDetailView exercise={bench} />);
    const historyHeading = await screen.findByRole('heading', { name: 'History & PRs' });
    const musclesHeading = screen.getByRole('heading', { name: 'Muscles & setup' });
    expect(
      Boolean(
        historyHeading.compareDocumentPosition(musclesHeading) & Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);
    cleanup();

    // 2. RoutineDetailPage: P2 back link, exercise link, and unsaved-edits guard
    const routineApp = renderTrainingApp(`/train/routines/${r.id}`);
    const routineBack = await screen.findByRole('link', { name: 'Back to Routines' });
    expect(routineBack).toHaveTextContent('Routines');
    expect(routineBack).toHaveAttribute('href', '/train/routines');
    const routineExLink = await screen.findByRole('link', { name: bench.name });
    expect(routineExLink).toHaveAttribute(
      'href',
      `/train/exercises/${encodeURIComponent(bench.id)}`,
    );

    // Make routine dirty, click exercise link -> discard dialog preserves edits on Keep editing
    const nameInput = screen.getByRole('textbox', { name: 'Routine name' });
    await user.clear(nameInput);
    await user.type(nameInput, 'Upper Nav Edited');
    await user.click(routineExLink);
    const alert = await screen.findByRole('alertdialog', { name: 'Discard unsaved changes?' });
    await user.click(within(alert).getByRole('button', { name: 'Keep editing' }));
    expect(routineApp.router.state.location.pathname).toBe(`/train/routines/${r.id}`);
    expect(nameInput).toHaveValue('Upper Nav Edited');
    cleanup();

    // 3. ProgramsPage & ProgramDetailPage: P2 back links, exercise links, and M1 unsaved-edits guard
    renderTrainingApp('/train/programs');
    const programsBack = await screen.findByRole('link', { name: 'Back to Train' });
    expect(programsBack).toHaveTextContent('Train');
    expect(programsBack).toHaveAttribute('href', '/train');
    cleanup();

    const progApp = renderTrainingApp(`/train/programs/${prog.id}`);
    const progDetailBack = await screen.findByRole('link', { name: 'Back to Programs' });
    expect(progDetailBack).toHaveTextContent('Programs');
    expect(progDetailBack).toHaveAttribute('href', '/train/programs');
    const progExLinks = await screen.findAllByRole('link', { name: bench.name });
    expect(progExLinks[0]).toHaveAttribute(
      'href',
      `/train/exercises/${encodeURIComponent(bench.id)}`,
    );

    // Reorder -> dirty -> click opens guard -> Keep editing keeps order -> Discard navigates
    await user.click(screen.getByRole('button', { name: 'Move Lower Nav Test up' }));
    await user.click(screen.getAllByRole('link', { name: bench.name })[0] as HTMLElement);
    const progAlert = await screen.findByRole('alertdialog', { name: 'Discard unsaved changes?' });
    await user.click(within(progAlert).getByRole('button', { name: 'Keep editing' }));
    expect(progApp.router.state.location.pathname).toBe(`/train/programs/${prog.id}`);
    await user.click(screen.getAllByRole('link', { name: bench.name })[0] as HTMLElement);
    const progAlert2 = await screen.findByRole('alertdialog', { name: 'Discard unsaved changes?' });
    await user.click(within(progAlert2).getByRole('button', { name: 'Discard changes' }));
    await waitFor(() => {
      expect(progApp.router.state.location.pathname).toBe(
        `/train/exercises/${encodeURIComponent(bench.id)}`,
      );
    });
    cleanup();

    // 4. Missing program page keeps P2 back link
    renderTrainingApp(`/train/programs/${makeUuid(999)}`);
    const missingBack = await screen.findByRole('link', { name: 'Back to Programs' });
    expect(missingBack).toHaveTextContent('Programs');
    expect(missingBack).toHaveAttribute('href', '/train/programs');
  });
});
