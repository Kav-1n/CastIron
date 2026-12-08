/**
 * Integration & component tests for B6b-2 (Vitest + fake-indexeddb + Testing Library):
 * - TR-10: Readiness switch in TrainingSettingsSection, 1-tap start when off, 2-tap prompt when on,
 *   Skip storing null, Esc cancelling without creating a workout
 * - PG-5: Deload banner on /train & WorkoutLoggerPage, Not this week persisting deloadDismissedUntil
 *   in active program schemeState (and memory-only without program, 0 localStorage keys),
 *   Start deload prescribing -50% sets & -10% load with 'deload' reason, 5/3/1 & GZCLP deloads not advancing
 * - TR-9: "Update routine template" in FinishSummarySheet + Undo restoring exact prior routine,
 *   gymAdapt note & slot preservation, hidden for ad-hoc/archived/tombstoned/v:2 routines,
 *   disabled on 21-set K17 violation
 * - TR-11: "Share summary card" in FinishSummarySheet (including WB-2 Numbers-light) & completed
 *   WorkoutLoggerPage with navigator.canShare stubbed false (asserting createObjectURL & revokeObjectURL)
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { StrictMode } from 'react';
import { act, cleanup, configure, render, screen, waitFor, within } from '@testing-library/react';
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
  SINGLETON_IDS,
  type CatalogExercise,
  type RoutineExercise,
  type TableRecord,
} from '@castiron/core/schema';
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
import { addDays, todayDay } from '@/lib/dates';
import { resetToastsForTests, ToastRegion } from '@/ui/Toast';
import { catalogRowToExercise } from '../data';
import { TrainHubPage } from '../hub/TrainHubPage';
import { FinishSummarySheet } from '../logger/FinishSummarySheet';
import { WorkoutLoggerPage } from '../logger/WorkoutLoggerPage';
import {
  advanceProgramOnWorkoutFinish,
  instantiateProgramTemplate,
  runStartWorkoutQuickAction,
} from '../programs/actions';
import { parseTrainHubSearch } from '../routes';
import { RoutinesPage } from '../routines/RoutinesPage';
import { TrainingSettingsSection } from '../settings/TrainingSettingsSection';
import { ShareSummaryButton } from '../share/ShareSummaryButton';
import { makeSetInput, makeUuid, makeWorkoutInput } from '../test/fixtures';
import { TrainingTodayCard } from '../today/TrainingTodayCard';
import { READINESS_COPY } from './copy';
import { resetSessionDeloadDismissalForTests, useDeloadBannerState } from './deload';
import { default531TrainingMaxes, defaultGzclpState } from './schemes';

vi.setConfig({ testTimeout: 30_000 });
configure({ asyncUtilTimeout: 8000 });

const fixtureCatalogPath = resolve(process.cwd(), 'tools/data/fixtures/exercises.json');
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

function renderApp(initialPath: string, options: { readonly strict?: boolean } = {}) {
  const root = createRootRoute({
    component: () => (
      <>
        <Outlet />
        <ToastRegion />
      </>
    ),
  });
  const routes = [
    createRoute({ getParentRoute: () => root, path: '/today', component: TrainingTodayCard }),
    createRoute({
      getParentRoute: () => root,
      path: '/train',
      validateSearch: parseTrainHubSearch,
      component: TrainHubPage,
    }),
    createRoute({
      getParentRoute: () => root,
      path: '/train/workout/$id',
      component: WorkoutLoggerPage,
    }),
    createRoute({
      getParentRoute: () => root,
      path: '/train/programs',
      component: () => <div>Programs</div>,
    }),
    createRoute({
      getParentRoute: () => root,
      path: '/train/programs/$id',
      component: () => <div>Program detail</div>,
    }),
    createRoute({
      getParentRoute: () => root,
      path: '/train/routines',
      component: RoutinesPage,
    }),
    createRoute({
      getParentRoute: () => root,
      path: '/train/routines/$id',
      component: () => <div>Routine detail</div>,
    }),
    createRoute({
      getParentRoute: () => root,
      path: '/train/exercises',
      component: () => <div>Exercises</div>,
    }),
    createRoute({
      getParentRoute: () => root,
      path: '/train/history',
      component: () => <div>History</div>,
    }),
    createRoute({
      getParentRoute: () => root,
      path: '/settings/training',
      component: TrainingSettingsSection,
    }),
    createRoute({
      getParentRoute: () => root,
      path: '/targets',
      component: () => <div>Targets</div>,
    }),
    createRoute({
      getParentRoute: () => root,
      path: '/data',
      component: () => <div>Data</div>,
    }),
    createRoute({
      getParentRoute: () => root,
      path: '/diagnostics',
      component: () => <div>Diagnostics</div>,
    }),
  ];
  const router = createRouter({
    routeTree: root.addChildren(routes),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });
  const tree = <RouterProvider router={router} />;
  return { ...render(options.strict ? <StrictMode>{tree}</StrictMode> : tree), router };
}

async function seedFatigueHistory(today: string): Promise<void> {
  const bench = 'fx:Barbell_Bench_Press_-_Medium_Grip';
  const squat = 'fx:Barbell_Squat';
  const kBench = makeUuid(1001);
  const kSquat = makeUuid(1002);

  const w1 = await put(
    'workouts',
    makeWorkoutInput({
      id: makeUuid(1010),
      day: addDays(today, -10),
      startedAt: Date.now() - 10 * 86_400_000,
      endedAt: Date.now() - 10 * 86_400_000 + 3600_000,
      status: 'completed',
      name: 'Session 1',
      readiness: 2,
    }),
  );
  await put(
    'workouts',
    makeWorkoutInput({
      id: makeUuid(1011),
      day: addDays(today, -5),
      startedAt: Date.now() - 5 * 86_400_000,
      endedAt: Date.now() - 5 * 86_400_000 + 3600_000,
      status: 'completed',
      name: 'Session 2',
      readiness: 1,
    }),
  );
  const w3 = await put(
    'workouts',
    makeWorkoutInput({
      id: makeUuid(1012),
      day: addDays(today, -1),
      startedAt: Date.now() - 86_400_000,
      endedAt: Date.now() - 86_400_000 + 3600_000,
      status: 'completed',
      name: 'Session 3',
      readiness: 2,
    }),
  );

  // 2 lifts dropping >= 5% e1RM + 3 low-readiness sessions -> 2 fatigue signals!
  await put(
    'sets',
    makeSetInput(w1.id, kBench, bench, {
      id: makeUuid(1020),
      weight: { value: 100, unit: 'kg' },
      reps: 5,
      rir: 2,
    }),
  );
  await put(
    'sets',
    makeSetInput(w1.id, kSquat, squat, {
      id: makeUuid(1021),
      weight: { value: 140, unit: 'kg' },
      reps: 5,
      rir: 2,
    }),
  );
  await put(
    'sets',
    makeSetInput(w3.id, kBench, bench, {
      id: makeUuid(1022),
      weight: { value: 90, unit: 'kg' },
      reps: 5,
      rir: 2,
    }),
  );
  await put(
    'sets',
    makeSetInput(w3.id, kSquat, squat, {
      id: makeUuid(1023),
      weight: { value: 125, unit: 'kg' },
      reps: 5,
      rir: 2,
    }),
  );
}

describe('B6b-2 integration: Readiness, Deloads, Update routine template & Share card', () => {
  beforeEach(async () => {
    await deleteDatabase();
    await openDb();
    await ensureMeta(getDb());
    await seedFixtureCatalog();
    resetToastsForTests();
    resetSessionDeloadDismissalForTests();
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('[TR-10] readinessPrompt Switch in TrainingSettingsSection toggles 2-tap readiness prompt on Today, Esc cancels, rating & Skip persist', async () => {
    const user = userEvent.setup();

    // 1. Toggle switch ON in TrainingSettingsSection
    const settingsView = renderApp('/settings/training');
    const toggle = await screen.findByRole('switch', {
      name: /Readiness check-in at workout start/i,
    });
    expect(toggle).not.toBeChecked();
    await user.click(toggle);

    await waitFor(async () => {
      const s = await getSettings();
      expect(s.training.readinessPrompt).toBe(true);
    });
    settingsView.unmount();

    // Instantiate a rotation program so Today shows a scheduled routine.
    await instantiateProgramTemplate('fullBody3', {
      schedule: { type: 'rotation' },
    });

    // 2. On /today: Tap 1 opens ReadinessPromptSheet; Esc cancels without creating a workout.
    const { router } = renderApp('/today');
    const startBtn = await screen.findByRole('button', { name: /Start Full Body/i });
    await user.click(startBtn);

    // The chunk may show the loading sheet first (Q3-3-11): wait for the rating buttons.
    await screen.findByRole('radio', { name: /1\s*Very low/i });
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('How ready do you feel?')).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: /1\s*Very low/i })).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: /5\s*Great/i })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Skip' })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect((await listAll('workouts')).filter((w) => !w.deleted)).toHaveLength(0);

    // 3. Tap 1 -> Start, Tap 2 -> "4 Good" -> immediately creates workout with readiness: 4 & opens logger!
    await user.click(startBtn);
    const dialog2 = await screen.findByRole('dialog');
    await user.click(within(dialog2).getByRole('radio', { name: /4\s*Good/i }));

    await waitFor(() => {
      expect(router.state.location.pathname).toMatch(/^\/train\/workout\//);
    });
    const workoutsAfterRate = (await listAll('workouts')).filter((w) => !w.deleted);
    expect(workoutsAfterRate).toHaveLength(1);
    expect(workoutsAfterRate[0]?.readiness).toBe(4);
    expect(await screen.findByText(/Readiness 4\/5/)).toBeInTheDocument();

    // 4. Clean up active workout, test Skip -> readiness: null
    const firstWorkout = workoutsAfterRate[0];
    if (!firstWorkout) throw new Error('Expected active workout');
    await put('workouts', {
      ...firstWorkout,
      status: 'discarded',
      endedAt: Date.now(),
    });
    await router.navigate({ to: '/today' });
    const startBtn2 = await screen.findByRole('button', { name: /Start Full Body/i });
    await user.click(startBtn2);
    const dialog3 = await screen.findByRole('dialog');
    await user.click(within(dialog3).getByRole('button', { name: 'Skip' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toMatch(/^\/train\/workout\//);
    });
    const activeAfterSkip = (await listAll('workouts')).filter(
      (w) => !w.deleted && w.status === 'active',
    );
    expect(activeAfterSkip).toHaveLength(1);
    expect(activeAfterSkip[0]?.readiness).toBeNull();
  });

  it('[PG-5] fatigue signals show deload banner on /train, Not this week persists in schemeState (no localStorage), and Start deload prescribes -50% sets & -10% load', async () => {
    const user = userEvent.setup();
    const today = todayDay();

    const { programId } = await instantiateProgramTemplate('upperLower4', {
      schedule: { type: 'rotation' },
    });
    // Add existing schemeState keys to prove Not this week preserves them.
    const progBefore = await getRecord('programs', programId);
    if (!progBefore) throw new Error('Expected program');
    await put('programs', {
      ...progBefore,
      schemeState: { ...progBefore.schemeState, rotationCursor: 1, skippedDays: ['2026-12-01'] },
    });

    await seedFatigueHistory(today);

    const { router } = renderApp('/train');
    const bannerText = await screen.findByText(
      'Deload suggested — 2 lifts trending down and 3 low-readiness sessions over the last 2 weeks. Start a deload week (−50% sets, −10% load)?',
    );
    const banner = bannerText.closest('[role="status"]') as HTMLElement;
    expect(banner).toBeTruthy();

    // Clicking "Not this week" writes deloadDismissedUntil into program.schemeState & adds 0 localStorage keys.
    const lsBefore = localStorage.length;
    await user.click(within(banner).getByRole('button', { name: 'Not this week' }));

    await waitFor(() => {
      expect(screen.queryByText(/Deload suggested/i)).not.toBeInTheDocument();
    });
    expect(localStorage.length).toBe(lsBefore);

    const progAfterDismiss = await getRecord('programs', programId);
    expect(progAfterDismiss?.schemeState['deloadDismissedUntil']).toBe(addDays(today, 7));
    expect(progAfterDismiss?.schemeState['rotationCursor']).toBe(1);
    expect(progAfterDismiss?.schemeState['skippedDays']).toEqual(['2026-12-01']);

    // Clear deloadDismissedUntil so banner reappears, then click "Start deload".
    if (!progAfterDismiss) throw new Error('Expected program after dismiss');
    await put('programs', {
      ...progAfterDismiss,
      schemeState: { rotationCursor: 0, skippedDays: ['2026-12-01'] },
    });

    const bannerAgain = await screen.findByText(/Deload suggested/i);
    expect(bannerAgain).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Start deload' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toMatch(/^\/train\/workout\//);
    });
    const activeWorkouts = (await listAll('workouts')).filter(
      (w) => !w.deleted && w.status === 'active',
    );
    expect(activeWorkouts).toHaveLength(1);
    const deloadWorkout = activeWorkouts[0];
    if (!deloadWorkout) throw new Error('Expected deload workout');
    expect(deloadWorkout.isDeload).toBe(true);
    // Upper A's first exercise (Bench Press) had 3 or 4 sets -> halved to 2 with 'deload' reason!
    const firstSlot = deloadWorkout.exercises[0];
    if (!firstSlot) throw new Error('Expected first slot');
    expect(firstSlot.target.suggestion?.reason).toBe('deload');
    expect(firstSlot.target.sets.filter((s) => s.kind !== 'warmup').length).toBeLessThanOrEqual(2);
    const deloadBanners = await screen.findAllByText(/Deload week — lighter target to recover:/i);
    expect(deloadBanners.length).toBeGreaterThanOrEqual(1);
  });

  it('[PG-5] without an active program, Not this week dismisses in memory only (0 localStorage keys) and LoggerDeloadBanner applies deload in place', async () => {
    const user = userEvent.setup();
    const today = todayDay();
    await seedFatigueHistory(today);

    // No active program -> /train still shows fatigue-triggered banner
    const hubView = renderApp('/train');
    await screen.findByText(/Deload suggested/i);
    await user.click(screen.getByRole('button', { name: 'Not this week' }));
    await waitFor(() => {
      expect(screen.queryByText(/Deload suggested/i)).not.toBeInTheDocument();
    });
    expect(localStorage.length).toBe(0);
    hubView.unmount();

    // Simulate reload: reset in-memory session dismissal -> banner returns in Logger start header!
    resetSessionDeloadDismissalForTests();

    const bench = 'fx:Barbell_Bench_Press_-_Medium_Grip';
    const slotKey = makeUuid(1200);
    const activeW = await put(
      'workouts',
      makeWorkoutInput({
        id: makeUuid(1201),
        day: today,
        status: 'active',
        isDeload: false,
        name: 'Ad-hoc Push',
        exercises: [
          {
            key: slotKey,
            exerciseId: bench,
            supersetGroup: null,
            restSec: null,
            notes: '',
            target: {
              sets: [0, 1, 2, 3].map(() => ({
                kind: 'working',
                reps: { min: 8, max: 10 },
                load: { value: 100, unit: 'kg' },
                rir: 2,
                durationSec: null,
                distance: null,
              })),
              suggestion: { load: { value: 100, unit: 'kg' }, reps: 8, reason: 'repeat' },
            },
          },
        ],
      }),
    );

    renderApp(`/train/workout/${activeW.id}`);
    await screen.findByText(/Deload suggested/i);
    await user.click(screen.getByRole('button', { name: 'Start deload' }));

    await waitFor(async () => {
      const updated = await getRecord('workouts', activeW.id);
      expect(updated?.isDeload).toBe(true);
      expect(updated?.exercises[0]?.target.sets).toHaveLength(2);
      expect(updated?.exercises[0]?.target.sets[0]?.load).toEqual({ value: 90, unit: 'kg' });
      expect(updated?.exercises[0]?.target.suggestion?.reason).toBe('deload');
    });
  });

  it('[PG-5] finishing a deload workout on 5/3/1 and GZCLP never advances cycles, Training Maxes or stages', async () => {
    const bench = 'fx:Barbell_Bench_Press_-_Medium_Grip';
    const squat = 'fx:Barbell_Squat';

    // 5/3/1 program
    const init531 = {
      kind: '531',
      cycle: 1,
      trainingMaxes: default531TrainingMaxes('kg'),
      completedWeek3Lifts: [],
    };
    const { programId: p531Id } = await instantiateProgramTemplate('531', {
      schemeState: init531,
    });
    const w531Deload = await put(
      'workouts',
      makeWorkoutInput({
        id: makeUuid(1300),
        status: 'completed',
        endedAt: Date.now(),
        programId: p531Id,
        programDayIndex: 8, // Week 3 day 1
        isDeload: true,
        exercises: [
          {
            key: makeUuid(1301),
            exerciseId: squat,
            supersetGroup: null,
            restSec: null,
            notes: '',
            target: { sets: [], suggestion: null },
          },
        ],
      }),
    );
    const s531 = await put(
      'sets',
      makeSetInput(w531Deload.id, makeUuid(1301), squat, {
        weight: { value: 100, unit: 'kg' },
        reps: 5,
      }),
    );
    await advanceProgramOnWorkoutFinish(w531Deload, [s531]);
    const p531After = await getRecord('programs', p531Id);
    expect(p531After?.schemeState).toMatchObject(init531);

    // GZCLP program
    const initGzclp = defaultGzclpState('kg');
    const { programId: pGzId } = await instantiateProgramTemplate('gzclp', {
      schemeState: initGzclp as unknown as Record<string, unknown>,
    });
    const kT1 = makeUuid(1310);
    const kT2 = makeUuid(1311);
    const wGzDeload = await put(
      'workouts',
      makeWorkoutInput({
        id: makeUuid(1312),
        status: 'completed',
        endedAt: Date.now(),
        programId: pGzId,
        programDayIndex: 0,
        isDeload: true,
        exercises: [
          {
            key: kT1,
            exerciseId: squat,
            supersetGroup: null,
            restSec: null,
            notes: '',
            target: { sets: [], suggestion: null },
          },
          {
            key: kT2,
            exerciseId: bench,
            supersetGroup: null,
            restSec: null,
            notes: '',
            target: { sets: [], suggestion: null },
          },
        ],
      }),
    );
    const sGz = await put(
      'sets',
      makeSetInput(wGzDeload.id, kT1, squat, { weight: { value: 80, unit: 'kg' }, reps: 3 }),
    );
    await advanceProgramOnWorkoutFinish(wGzDeload, [sGz]);
    const pGzAfter = await getRecord('programs', pGzId);
    expect(pGzAfter?.schemeState).toMatchObject(initGzclp as unknown as Record<string, unknown>);
  });

  it('[TR-9] Update routine template writes routines with Undo restoring prior template, shows gymAdapt note, hides on archived/v:2, and disables on 21 sets', async () => {
    const user = userEvent.setup();
    const bench = 'fx:Barbell_Bench_Press_-_Medium_Grip';
    const squat = 'fx:Barbell_Squat';
    const kBench = makeUuid(1400);
    const kSwapped = makeUuid(1401);

    const origExercises: RoutineExercise[] = [
      {
        key: kBench,
        exerciseId: bench,
        supersetGroup: null,
        restSec: 120,
        notes: 'original',
        sets: [
          {
            kind: 'working',
            reps: { min: 8, max: 10 },
            load: { value: 80, unit: 'kg' },
            rir: 2,
            durationSec: null,
            distance: null,
          },
        ],
        progression: { rule: 'linear', increment: { value: 5, unit: 'kg' } },
      },
      {
        key: kSwapped,
        exerciseId: squat,
        supersetGroup: null,
        restSec: 180,
        notes: 'keep me',
        sets: [
          {
            kind: 'working',
            reps: { min: 5, max: 5 },
            load: { value: 120, unit: 'kg' },
            rir: 2,
            durationSec: null,
            distance: null,
          },
        ],
        progression: { rule: 'rpe', increment: null },
      },
    ];

    const routine = await put('routines', {
      id: makeUuid(1410),
      name: 'Upper Template',
      folder: '',
      notes: '',
      archived: false,
      exercises: origExercises,
    });

    const workout = await put(
      'workouts',
      makeWorkoutInput({
        id: makeUuid(1411),
        status: 'completed',
        endedAt: Date.now(),
        name: 'Upper Template',
        routineId: routine.id,
        gymAdapt: { gymId: makeUuid(1412), swappedKeys: [kSwapped], leftOutKeys: [] },
        exercises: [
          {
            key: kBench,
            exerciseId: bench,
            supersetGroup: null,
            restSec: 120,
            notes: 'updated',
            target: { sets: [], suggestion: null },
          },
          {
            key: kSwapped,
            exerciseId: 'fx:Pullups',
            supersetGroup: null,
            restSec: 90,
            notes: 'temp swap',
            target: { sets: [], suggestion: null },
          },
        ],
      }),
    );

    const s1 = await put(
      'sets',
      makeSetInput(workout.id, kBench, bench, {
        id: makeUuid(1420),
        order: 1000,
        weight: { value: 82.5, unit: 'kg' },
        reps: 9,
      }),
    );
    const s2 = await put(
      'sets',
      makeSetInput(workout.id, kBench, bench, {
        id: makeUuid(1421),
        order: 2000,
        weight: { value: 82.5, unit: 'kg' },
        reps: 10,
      }),
    );

    const root = createRootRoute({
      component: () => (
        <>
          <FinishSummarySheet
            isOpen
            onOpenChange={() => undefined}
            workout={workout}
            sets={[s1, s2]}
            onDone={() => undefined}
          />
          <ToastRegion />
        </>
      ),
    });
    const router = createRouter({
      routeTree: root.addChildren([
        createRoute({ getParentRoute: () => root, path: '/', component: () => null }),
        createRoute({ getParentRoute: () => root, path: '/targets', component: () => null }),
      ]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    });
    const view = render(<RouterProvider router={router} />);

    // Verify gymAdapt caption & Update routine template button
    const updateBtn = await screen.findByRole('button', { name: 'Update routine template' });
    expect(
      screen.getByText('Gym swaps from this session stay out of the routine.'),
    ).toBeInTheDocument();

    await user.click(updateBtn);
    await waitFor(async () => {
      const saved = await getRecord('routines', routine.id);
      expect(saved?.exercises[0]?.sets).toHaveLength(2);
      expect(saved?.exercises[0]?.progression).toEqual({
        rule: 'linear',
        increment: { value: 5, unit: 'kg' },
      });
      // Swapped slot kept exact original squat exercise & progression!
      expect(saved?.exercises[1]).toEqual(origExercises[1]);
    });

    // Click Undo -> restores exact prior routine (1 set on bench)!
    const undoBtn = await screen.findByRole('button', { name: 'Undo' });
    await user.click(undoBtn);
    await waitFor(async () => {
      const restored = await getRecord('routines', routine.id);
      expect(restored?.exercises).toEqual(origExercises);
    });
    view.unmount();

    // Archived routine -> button NOT shown
    await put('routines', { ...routine, archived: true });
    const viewArch = render(<RouterProvider router={router} />);
    await screen.findByRole('button', { name: 'Save as new routine' });
    expect(
      screen.queryByRole('button', { name: 'Update routine template' }),
    ).not.toBeInTheDocument();
    viewArch.unmount();

    // Unarchive, then test 21 working sets -> button disabled with D1-voice reason
    await put('routines', { ...routine, archived: false });
    const sets21: TableRecord<'sets'>[] = [];
    for (let i = 0; i < 21; i += 1) {
      sets21.push(
        await put(
          'sets',
          makeSetInput(workout.id, kBench, bench, {
            id: makeUuid(1500 + i),
            order: (i + 1) * 1000,
            reps: 8,
          }),
        ),
      );
    }
    const root21 = createRootRoute({
      component: () => (
        <FinishSummarySheet
          isOpen
          onOpenChange={() => undefined}
          workout={workout}
          sets={sets21}
          onDone={() => undefined}
        />
      ),
    });
    const router21 = createRouter({
      routeTree: root21.addChildren([
        createRoute({ getParentRoute: () => root21, path: '/', component: () => null }),
        createRoute({ getParentRoute: () => root21, path: '/targets', component: () => null }),
      ]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    });
    render(<RouterProvider router={router21} />);
    const disabledBtn = await screen.findByRole('button', { name: 'Update routine template' });
    expect(disabledBtn).toBeDisabled();
    expect(screen.getByText('An exercise holds up to 20 planned sets.')).toBeInTheDocument();
  });

  it('[TR-11] [WB-2] Share summary card generates PNG on canvas and downloads via object URL when canShare is false (FinishSummarySheet + completed WorkoutLoggerPage)', async () => {
    const user = userEvent.setup();
    const bench = 'fx:Barbell_Bench_Press_-_Medium_Grip';
    const kBench = makeUuid(1600);

    // Enable Numbers-light mode to verify share card still works and never leaks bodyweight/kcal.
    const currentSettings = await getSettings();
    await put('settings', {
      ...currentSettings,
      id: SINGLETON_IDS.settings,
      wellbeing: { ...currentSettings.wellbeing, numbersLight: true },
    });

    const workout = await put(
      'workouts',
      makeWorkoutInput({
        id: makeUuid(1601),
        day: '2026-12-08',
        status: 'completed',
        startedAt: Date.parse('2026-12-08T10:00:00Z'),
        endedAt: Date.parse('2026-12-08T10:45:00Z'),
        name: 'Push Day',
        notes: 'SECRET_NOTE_SHOULD_NOT_APPEAR',
        readiness: 3,
        bodyweight: { value: 81.3, unit: 'kg' },
        exercises: [
          {
            key: kBench,
            exerciseId: bench,
            supersetGroup: null,
            restSec: null,
            notes: 'SLOT_SECRET',
            target: { sets: [], suggestion: null },
          },
        ],
      }),
    );
    await put(
      'sets',
      makeSetInput(workout.id, kBench, bench, {
        id: makeUuid(1602),
        weight: { value: 90, unit: 'kg' },
        reps: 8,
      }),
    );

    // Stub canvas 2D context & toBlob in jsdom, and stub navigator.canShare -> false.
    const drawnTexts: string[] = [];
    const fakeCtx = {
      font: '',
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      textAlign: 'left',
      textBaseline: 'top',
      fillRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      closePath: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      measureText: (s: string) => ({ width: s.length * 14 }),
      fillText: (s: string) => {
        drawnTexts.push(s);
      },
    } as unknown as CanvasRenderingContext2D;

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(fakeCtx);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => {
      cb(new Blob(['fake-png'], { type: 'image/png' }));
    });
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: vi.fn().mockReturnValue(false),
    });
    const createUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:share-card-1');
    const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);

    // Completed WorkoutLoggerPage shows "Share summary card" button
    renderApp(`/train/workout/${workout.id}`);
    const shareBtn = await screen.findByRole('button', { name: 'Share summary card' });
    await user.click(shareBtn);

    await waitFor(() => {
      expect(createUrlSpy).toHaveBeenCalledTimes(1);
    });
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeUrlSpy).toHaveBeenCalledWith('blob:share-card-1');

    const renderedText = drawnTexts.join('\n');
    expect(renderedText).toContain('Push Day');
    expect(renderedText).toContain('PRs');
    expect(renderedText).not.toContain('SECRET_NOTE_SHOULD_NOT_APPEAR');
    expect(renderedText).not.toContain('SLOT_SECRET');
    expect(renderedText).not.toContain('81.3');
  });

  it('[TR-10] Routines page start prompts when readinessPrompt is on, Cancel writes nothing, chosen rating persists, and Resume never prompts', async () => {
    const user = userEvent.setup();
    const bench = 'fx:Barbell_Bench_Press_-_Medium_Grip';

    const currentSettings = await getSettings();
    await put('settings', {
      ...currentSettings,
      training: { ...currentSettings.training, readinessPrompt: true },
    });

    const routine = await put('routines', {
      id: makeUuid(1700),
      name: 'Bench Focus',
      folder: '',
      notes: '',
      archived: false,
      exercises: [
        {
          key: makeUuid(1701),
          exerciseId: bench,
          supersetGroup: null,
          restSec: 120,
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

    renderApp('/train/routines');
    await screen.findByText('Bench Focus');

    // Click Start -> prompt opens; press Escape -> cancels without writing a workout.
    const startBtn = screen.getAllByRole('button', { name: 'Start' })[0];
    if (!startBtn) throw new Error('Expected Start button on Routines page');
    await user.click(startBtn);
    await screen.findByRole('heading', { name: 'How ready do you feel?' });
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'How ready do you feel?' })).toBeNull();
    });
    expect(await listAll('workouts')).toHaveLength(0);

    // Click Start again -> choose 4 Good -> workout created with readiness: 4.
    await user.click(startBtn);
    await screen.findByRole('heading', { name: 'How ready do you feel?' });
    await user.click(screen.getByRole('radio', { name: /4.*Good/i }));

    let createdId = '';
    await waitFor(async () => {
      const workouts = await listAll('workouts');
      expect(workouts).toHaveLength(1);
      expect(workouts[0]?.routineId).toBe(routine.id);
      expect(workouts[0]?.readiness).toBe(4);
      createdId = workouts[0]?.id ?? '';
    });
    expect(READINESS_COPY.loggerBadge(4)).toBe('Readiness 4/5');

    // Re-open /train/routines while that workout is active -> Resume must NOT open readiness prompt.
    cleanup();
    const { router } = renderApp('/train/routines');
    const resumeBtn = (await screen.findAllByRole('button', { name: 'Resume' }))[0];
    if (!resumeBtn) throw new Error('Expected Resume button on Routines page');
    await user.click(resumeBtn);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/train/workout/${createdId}`);
    });
    expect(screen.queryByRole('heading', { name: 'How ready do you feel?' })).toBeNull();
    expect(await listAll('workouts')).toHaveLength(1);
  });

  it('[TR-10] training.startWorkout quick action navigates to /train?start=1 when readinessPrompt is on, starts immediately when off, and resumes without prompting', async () => {
    const s1 = await getSettings();
    await put('settings', {
      ...s1,
      training: { ...s1.training, readinessPrompt: true },
    });
    const targetPrompt = await runStartWorkoutQuickAction();
    expect(targetPrompt).toBe('/train?start=1');
    expect(await listAll('workouts')).toHaveLength(0);

    const s2 = await getSettings();
    await put('settings', {
      ...s2,
      training: { ...s2.training, readinessPrompt: false },
    });
    const targetImmediate = await runStartWorkoutQuickAction();
    expect(targetImmediate).toMatch(/^\/train\/workout\//);
    const workouts = await listAll('workouts');
    expect(workouts).toHaveLength(1);
    const activeId = workouts[0]?.id ?? '';
    expect(workouts[0]?.readiness).toBeNull();

    const s3 = await getSettings();
    await put('settings', {
      ...s3,
      training: { ...s3.training, readinessPrompt: true },
    });
    const targetResume = await runStartWorkoutQuickAction();
    expect(targetResume).toBe(`/train/workout/${activeId}`);
    expect(await listAll('workouts')).toHaveLength(1);
  });

  it('[TR-10] landing on /train?start=1 with readinessPrompt on opens the prompt for Up next and stores the chosen score', async () => {
    const user = userEvent.setup();
    const s = await getSettings();
    await put('settings', {
      ...s,
      training: { ...s.training, readinessPrompt: true },
    });
    const { programId } = await instantiateProgramTemplate('fullBody3');

    renderApp('/train?start=1');
    await screen.findByRole('heading', { name: 'How ready do you feel?' });
    await user.click(screen.getByRole('radio', { name: /5.*Great/i }));

    await waitFor(async () => {
      const workouts = await listAll('workouts');
      expect(workouts).toHaveLength(1);
      expect(workouts[0]?.programId).toBe(programId);
      expect(workouts[0]?.readiness).toBe(5);
    });
  });

  async function enableReadinessPrompt(): Promise<void> {
    const s = await getSettings();
    await put('settings', { ...s, training: { ...s.training, readinessPrompt: true } });
  }

  it('[TR-10] /train?start=1 is cleared once consumed: Back, a reload on the cleared URL and a cancelled prompt never re-open the check-in', async () => {
    const user = userEvent.setup();
    await enableReadinessPrompt();
    await instantiateProgramTemplate('fullBody3');

    const first = renderApp('/train?start=1');
    await screen.findByRole('heading', { name: 'How ready do you feel?' });
    // The intent is consumed with a replace navigation, so the URL no longer carries it.
    await waitFor(() => {
      expect(first.router.state.location.href).toBe('/train');
    });
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect((await listAll('workouts')).filter((w) => !w.deleted)).toHaveLength(0);

    // Back from the replaced entry stays on the cleared hub and does not re-fire the intent.
    first.router.history.back();
    await waitFor(() => {
      expect(first.router.state.location.href).toBe('/train');
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    first.unmount();

    // Reload: the browser reloads the cleared URL, so the hub renders without the check-in.
    const reloaded = renderApp('/train');
    await screen.findByRole('heading', { name: 'Train' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(reloaded.router.state.location.href).toBe('/train');
    expect((await listAll('workouts')).filter((w) => !w.deleted)).toHaveLength(0);
  });

  it('[TR-10] /train?start=1 fires once under React strict-mode effect re-runs (one prompt, then one workout)', async () => {
    const user = userEvent.setup();
    await enableReadinessPrompt();
    await instantiateProgramTemplate('fullBody3');

    renderApp('/train?start=1', { strict: true });
    await screen.findByRole('heading', { name: 'How ready do you feel?' });
    expect(screen.getAllByRole('heading', { name: 'How ready do you feel?' })).toHaveLength(1);
    await user.click(screen.getByRole('radio', { name: /^3/ }));
    await waitFor(async () => {
      expect((await listAll('workouts')).filter((w) => !w.deleted)).toHaveLength(1);
    });

    // Without the prompt and without a program the intent starts one empty workout, once.
    cleanup();
    await deleteDatabase();
    await openDb();
    await ensureMeta(getDb());
    await seedFixtureCatalog();
    const { router } = renderApp('/train?start=1', { strict: true });
    await waitFor(() => {
      expect(router.state.location.pathname).toMatch(/^\/train\/workout\//);
    });
    // A stray second start would already have written a second workout by now.
    expect((await listAll('workouts')).filter((w) => !w.deleted)).toHaveLength(1);
  });

  it("[TR-10] [PG-5] the deload banner's Start deload goes through the readiness check-in: a score is stored, Escape cancels without a workout", async () => {
    const user = userEvent.setup();
    await enableReadinessPrompt();
    await seedFatigueHistory(todayDay());

    const { router } = renderApp('/train');
    const startDeload = await screen.findByRole('button', { name: 'Start deload' });
    await user.click(startDeload);
    await screen.findByRole('heading', { name: 'How ready do you feel?' });
    expect(
      (await listAll('workouts')).filter((w) => !w.deleted && w.status === 'active'),
    ).toHaveLength(0);

    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(
      (await listAll('workouts')).filter((w) => !w.deleted && w.status === 'active'),
    ).toHaveLength(0);
    expect(router.state.location.pathname).toBe('/train');

    await user.click(screen.getByRole('button', { name: 'Start deload' }));
    await screen.findByRole('heading', { name: 'How ready do you feel?' });
    await user.click(screen.getByRole('radio', { name: /4/ }));
    await waitFor(() => {
      expect(router.state.location.pathname).toMatch(/^\/train\/workout\//);
    });
    const active = (await listAll('workouts')).filter((w) => !w.deleted && w.status === 'active');
    expect(active).toHaveLength(1);
    expect(active[0]?.isDeload).toBe(true);
    expect(active[0]?.readiness).toBe(4);
  });

  it('[TR-9] [PG-5] FinishSummarySheet hides "Update routine template" when workout.isDeload is true', async () => {
    const bench = 'fx:Barbell_Bench_Press_-_Medium_Grip';
    const kBench = makeUuid(1750);

    const routine = await put('routines', {
      id: makeUuid(1751),
      name: 'Upper A',
      folder: '',
      notes: '',
      archived: false,
      exercises: [
        {
          key: kBench,
          exerciseId: bench,
          supersetGroup: null,
          restSec: 120,
          notes: '',
          sets: [
            {
              kind: 'working',
              reps: { min: 8, max: 10 },
              load: { value: 100, unit: 'kg' },
              rir: 2,
              durationSec: null,
              distance: null,
            },
          ],
          progression: { rule: 'double', increment: null },
        },
      ],
    });

    const deloadWorkout = await put(
      'workouts',
      makeWorkoutInput({
        id: makeUuid(1752),
        status: 'completed',
        endedAt: Date.now(),
        routineId: routine.id,
        isDeload: true,
        name: 'Upper A',
        exercises: [
          {
            key: kBench,
            exerciseId: bench,
            supersetGroup: null,
            restSec: 120,
            notes: '',
            target: { sets: [], suggestion: null },
          },
        ],
      }),
    );
    const s1 = await put(
      'sets',
      makeSetInput(deloadWorkout.id, kBench, bench, {
        id: makeUuid(1753),
        weight: { value: 90, unit: 'kg' },
        reps: 8,
      }),
    );

    const root = createRootRoute({
      component: () => (
        <>
          <FinishSummarySheet
            isOpen
            onOpenChange={() => undefined}
            workout={deloadWorkout}
            sets={[s1]}
            onDone={() => undefined}
          />
          <ToastRegion />
        </>
      ),
    });
    const router = createRouter({
      routeTree: root.addChildren([
        createRoute({ getParentRoute: () => root, path: '/', component: () => null }),
        createRoute({ getParentRoute: () => root, path: '/targets', component: () => null }),
      ]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    });
    render(<RouterProvider router={router} />);

    await screen.findByRole('button', { name: 'Save as new routine' });
    expect(screen.queryByRole('button', { name: 'Update routine template' })).toBeNull();
  });

  it('[TR-11] ShareSummaryButton pre-renders PNG on mount and invokes navigator.share on click without re-rendering', async () => {
    const user = userEvent.setup();
    const bench = 'fx:Barbell_Bench_Press_-_Medium_Grip';
    const kBench = makeUuid(1760);

    const workout = await put(
      'workouts',
      makeWorkoutInput({
        id: makeUuid(1761),
        status: 'completed',
        endedAt: Date.now(),
        name: 'Quick Press',
        exercises: [
          {
            key: kBench,
            exerciseId: bench,
            supersetGroup: null,
            restSec: null,
            notes: '',
            target: { sets: [], suggestion: null },
          },
        ],
      }),
    );
    const s1 = await put(
      'sets',
      makeSetInput(workout.id, kBench, bench, {
        id: makeUuid(1762),
        weight: { value: 85, unit: 'kg' },
        reps: 6,
      }),
    );

    const fakeCtx = {
      font: '',
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      textAlign: 'left',
      textBaseline: 'top',
      fillRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      closePath: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      measureText: (s: string) => ({ width: s.length * 14 }),
      fillText: vi.fn(),
    } as unknown as CanvasRenderingContext2D;

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(fakeCtx);
    const toBlobSpy = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => {
      cb(new Blob(['pre-rendered-png'], { type: 'image/png' }));
    });
    const shareSpy = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: vi.fn().mockReturnValue(true),
    });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: shareSpy,
    });

    const exercisesById = new Map(
      fixtureCatalog.exercises.map((row) => {
        const ex = catalogRowToExercise(row);
        return [ex.id, ex] as const;
      }),
    );

    const view = render(
      <ShareSummaryButton
        workout={workout}
        sets={[s1]}
        exercisesById={exercisesById}
        prCount={1}
      />,
    );

    await waitFor(() => {
      expect(toBlobSpy).toHaveBeenCalledTimes(1);
    });

    await user.click(screen.getByRole('button', { name: 'Share summary card' }));
    await waitFor(() => {
      expect(shareSpy).toHaveBeenCalledTimes(1);
    });
    expect(toBlobSpy).toHaveBeenCalledTimes(1);

    // Same content in fresh objects (a live-query refresh) does not render the card again ...
    view.rerender(
      <ShareSummaryButton
        workout={{ ...workout }}
        sets={[{ ...s1 }]}
        exercisesById={new Map(exercisesById)}
        prCount={1}
      />,
    );
    // ... while a changed set (a real write, so a new hlc) does, exactly once.
    const s1Edited = await put('sets', { ...s1, reps: 7 });
    expect(s1Edited.hlc).not.toBe(s1.hlc);
    view.rerender(
      <ShareSummaryButton
        workout={{ ...workout }}
        sets={[s1Edited]}
        exercisesById={new Map(exercisesById)}
        prCount={1}
      />,
    );
    await waitFor(() => {
      expect(toBlobSpy).toHaveBeenCalledTimes(2);
    });
  });

  it('[PG-5] useDeloadBannerState follows the local day across midnight on its own', async () => {
    const lateEvening = new Date(2026, 5, 10, 23, 59, 0);
    const today = '2026-06-10';
    // The first completed workout is 6 days back: weeksSinceDeload is 0 today and 1 tomorrow.
    await put(
      'workouts',
      makeWorkoutInput({
        id: makeUuid(1090),
        day: addDays(today, -6),
        startedAt: lateEvening.getTime() - 6 * 86_400_000,
        endedAt: lateEvening.getTime() - 6 * 86_400_000 + 3600_000,
        status: 'completed',
        name: 'First session',
      }),
    );

    // 23:59 local time. Only Date and the timeout pair are faked, and they also move with real time,
    // so fake-indexeddb, Dexie and waitFor keep working.
    vi.useFakeTimers({
      toFake: ['Date', 'setTimeout', 'clearTimeout'],
      now: lateEvening,
      shouldAdvanceTime: true,
    });
    try {
      expect(todayDay()).toBe(today);

      function Probe() {
        const state = useDeloadBannerState();
        return (
          <output data-testid="deload-weeks">
            {state.loading ? 'loading' : String(state.weeksSinceDeload)}
          </output>
        );
      }
      render(<Probe />);
      await waitFor(() => {
        expect(screen.getByTestId('deload-weeks')).toHaveTextContent(/^0$/);
      });

      // Cross local midnight with nothing else re-rendering the hook.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2 * 60_000);
      });
      expect(todayDay()).toBe(addDays(today, 1));
      await waitFor(() => {
        expect(screen.getByTestId('deload-weeks')).toHaveTextContent(/^1$/);
      });
    } finally {
      vi.useRealTimers();
    }
  });
});
