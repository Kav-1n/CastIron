/**
 * Deep interaction and coverage tests for B6a Training:
 * - Rest timer audio unlock/tone, haptics (vibrate + WebKit switch fallback), adjust & clear
 * - SetRow desktop typing, coarse-pointer keypad, Previous tap, kind/pain/delete menu, stopwatch,
 *   distanceTime & weightTime modes, WorkoutNumberPad unit toggle & plates shortcut
 * - WorkoutLoggerPage editing (add/replace/reorder/superset/rest/notes/remove+undo/discard+undo,
 *   two-active-workouts banner, keyboard commands, finish summary)
 * - HistoryPage (populated month groups, search, preview, delete + Undo)
 * - ExercisesPage (search, filters, Fits <gym>, Custom only, Clear) & ExerciseDetailPage (new, detail, not-found)
 * - EquipmentSettingsSection plate math (plates pairs, add/remove plate, collars, dumbbells, checklist)
 * - Public exports in `features/training/index.ts`, `hosts.tsx`, and `ActiveWorkoutSlot.tsx`
 */
import { type ReactNode } from 'react';
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb, getMeta, getRecord, getSettings, listAll, put, setMeta } from '@/db';
import { ToastRegion } from '@/ui/Toast';
import {
  ExerciseHistoryPanel as LazyExerciseHistoryPanel,
  GymEquipmentChecklist as LazyGymEquipmentChecklist,
  GymSwitcher as LazyGymSwitcher,
  MuscleMap as LazyMuscleMap,
  contributions,
  searchExercises as publicSearchExercises,
  writeGyms as publicWriteGyms,
} from './index';
import { ActiveWorkoutBar } from './components/ActiveWorkoutBar';
import { ActiveWorkoutSlot } from './components/ActiveWorkoutSlot';
import { SetRow, type SetRowValues } from './logger/SetRow';
import { WorkoutNumberPad } from './logger/WorkoutNumberPad';
import { dispatchTrainingCommand } from './logger/commands';
import {
  adjustRestTimer,
  clearRestTimer,
  playRestCompleteTone,
  resetRestAudioForTests,
  startRestTimer,
  triggerRestHaptic,
  unlockRestAudio,
} from './logger/restTimer';
import { createTrainingRoutes } from './routes';
import { EquipmentSettingsSection } from './settings/EquipmentSettingsSection';
import { TrainingSettingsSection } from './settings/TrainingSettingsSection';
import { TrainingTodayCard } from './today/TrainingTodayCard';
import {
  SAMPLE_CATALOG,
  makeSetInput,
  makeUuid,
  makeWorkoutInput,
  resetTrainingTestDb,
  seedCatalogExercises,
} from './test/fixtures';

function firstEl<T>(items: readonly T[]): T {
  const item = items[0];
  if (item === undefined) {
    throw new Error('Expected at least one matching element');
  }
  return item;
}

function renderWithRouter(ui: ReactNode, initialPath = '/train') {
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
    path: '/',
    component: () => <>{ui}</>,
  });
  const catchAll = createRoute({
    getParentRoute: () => rootRoute,
    path: '$',
    component: () => <>{ui}</>,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute, catchAll]),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });
  return {
    router,
    ...render(<RouterProvider router={router} />),
  };
}

function renderTrainingRoutes(initialPath: string) {
  const rootRoute = createRootRoute({
    component: () => (
      <>
        <Outlet />
        <ActiveWorkoutSlot />
        <ToastRegion />
      </>
    ),
  });
  const todayRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/today',
    component: () => <TrainingTodayCard />,
  });
  const targetsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/targets',
    component: () => <div>Targets route</div>,
  });
  const trainingRoutes = createTrainingRoutes(rootRoute);
  const router = createRouter({
    routeTree: rootRoute.addChildren([todayRoute, targetsRoute, ...trainingRoutes]),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });
  return {
    router,
    ...render(<RouterProvider router={router} />),
  };
}

describe('Training logger, rest timer, history, library & settings interactions (B6a)', () => {
  beforeEach(async () => {
    await resetTrainingTestDb();
    await seedCatalogExercises(SAMPLE_CATALOG);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetRestAudioForTests();
  });

  describe('Rest timer persistence, Web Audio & haptics (TR-4)', () => {
    it('[TR-4] startRestTimer, adjustRestTimer, clearRestTimer, Web Audio chime, and haptics', async () => {
      // Zero duration clears timer
      const zero = await startRestTimer({
        workoutId: makeUuid(1),
        exerciseKey: makeUuid(2),
        durationSec: 0,
      });
      expect(zero).toBeNull();
      expect(await getMeta(getDb(), 'restTimer')).toBeNull();

      // Start, adjust positive, adjust past expiry
      const started = await startRestTimer({
        workoutId: makeUuid(1),
        exerciseKey: makeUuid(2),
        durationSec: 30,
        nowMs: 10_000,
      });
      expect(started?.endsAt).toBe(40_000);

      const extended = await adjustRestTimer(15, 15_000);
      expect(extended?.endsAt).toBe(55_000);

      const expired = await adjustRestTimer(-60, 15_000);
      expect(expired).toBeNull();
      expect(await adjustRestTimer(15, 15_000)).toBeNull();

      await startRestTimer({
        workoutId: makeUuid(1),
        exerciseKey: makeUuid(2),
        durationSec: 45,
        nowMs: 20_000,
      });
      await clearRestTimer();
      expect(await getMeta(getDb(), 'restTimer')).toBeNull();

      // Mock AudioContext to test unlock + 2-note chime
      const oscStart = vi.fn();
      const oscStop = vi.fn();
      const resume = vi.fn().mockResolvedValue(undefined);
      class MockAudioContext {
        state = 'suspended';
        currentTime = 1.0;
        destination = {};
        resume = resume;
        createOscillator() {
          return {
            type: 'sine',
            frequency: { setValueAtTime: vi.fn() },
            connect: vi.fn(),
            start: oscStart,
            stop: oscStop,
          };
        }
        createGain() {
          return {
            gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
            connect: vi.fn(),
          };
        }
      }
      const win = window as unknown as { AudioContext?: unknown };
      const origAudio = win.AudioContext;
      win.AudioContext = MockAudioContext;
      try {
        unlockRestAudio();
        expect(resume).toHaveBeenCalled();
        playRestCompleteTone();
        expect(oscStart).toHaveBeenCalledTimes(2);
        expect(oscStop).toHaveBeenCalledTimes(2);
      } finally {
        win.AudioContext = origAudio;
      }

      // Haptics: navigator.vibrate branch
      const vibrate = vi.fn().mockReturnValue(true);
      Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
      triggerRestHaptic();
      expect(vibrate).toHaveBeenCalledWith([40, 30, 40]);

      // Haptics: WebKit switch fallback branch when vibrate is absent
      Object.defineProperty(navigator, 'vibrate', { value: undefined, configurable: true });
      Object.defineProperty(HTMLInputElement.prototype, 'switch', {
        value: true,
        configurable: true,
      });
      try {
        expect(() => {
          triggerRestHaptic();
        }).not.toThrow();
      } finally {
        Reflect.deleteProperty(HTMLInputElement.prototype, 'switch');
      }
    });
  });

  describe('SetRow & WorkoutNumberPad all tracking modes (TR-3, TR-7)', () => {
    it(
      '[TR-3] [TR-7] handles desktop edits, coarse keypad triggers, badge menu, Previous tap, stopwatch, and distanceTime/weightTime',
      { timeout: 20_000 },
      async () => {
        const user = userEvent.setup();
        const onPatch = vi.fn();
        const onToggleComplete = vi.fn();
        const onCopyPrevious = vi.fn();
        const onFlagPain = vi.fn();
        const onDelete = vi.fn();
        const onOpenKeypad = vi.fn();

        const baseValues: SetRowValues = {
          kind: 'working',
          weight: { value: 80, unit: 'kg' },
          reps: 8,
          rir: 2,
          rpe: null,
          durationSec: null,
          distance: null,
          completedAt: null,
          pain: false,
        };
        const prevSet = {
          id: makeUuid(901),
          workoutId: makeUuid(900),
          exerciseKey: makeUuid(902),
          exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
          order: 1000,
          kind: 'working' as const,
          weight: { value: 85, unit: 'kg' as const },
          reps: 6,
          rir: 1,
          rpe: null,
          durationSec: null,
          distance: null,
          side: null,
          completedAt: Date.parse('2026-12-01T10:10:00Z'),
          pain: false,
          note: '',
          v: 1,
          createdAt: 1,
          updatedAt: 1,
          hlc: '0',
          fieldHlc: {},
          deleted: false,
        };

        const { rerender } = render(
          <div className="set-list">
            <SetRow
              rowId="r1"
              workingIndex={1}
              exerciseName="Barbell Bench Press"
              values={baseValues}
              isSuggested={false}
              previousSet={prevSet}
              trackingMode="weightReps"
              loadType="barbell"
              effortMode="rir"
              massUnit="kg"
              distanceUnit="km"
              isCoarsePointer={false}
              canDelete
              onPatch={onPatch}
              onToggleComplete={onToggleComplete}
              onCopyPrevious={onCopyPrevious}
              onFlagPain={onFlagPain}
              onDelete={onDelete}
              onOpenKeypad={onOpenKeypad}
            />
          </div>,
        );

        // Tap Previous copies it
        await user.click(screen.getByRole('button', { name: /Copy previous/i }));
        expect(onCopyPrevious).toHaveBeenCalledTimes(1);

        // Type weight, reps, RIR on desktop
        const weightInput = screen.getByLabelText(/Set 1 weight/i);
        await user.clear(weightInput);
        await user.type(weightInput, '92.5{Enter}');
        expect(onPatch).toHaveBeenCalledWith({ weight: { value: 92.5, unit: 'kg' } });

        const repsInput = screen.getByLabelText(/Set 1 reps/i);
        await user.clear(repsInput);
        await user.type(repsInput, '10{Enter}');
        expect(onPatch).toHaveBeenCalledWith({ reps: 10 });

        const rirInput = screen.getByLabelText(/Set 1 RIR/i);
        await user.clear(rirInput);
        await user.type(rirInput, '1.5{Enter}');
        expect(onPatch).toHaveBeenCalledWith({ rir: 1.5 });

        // Invalid weight sets aria-invalid
        await user.clear(weightInput);
        await user.type(weightInput, '12.34.5{Enter}');
        expect(weightInput).toHaveAttribute('aria-invalid', 'true');

        // Set kind badge menu -> Drop, Flag pain, Delete
        await user.click(screen.getByRole('button', { name: /Set 1 options/i }));
        await user.click(await screen.findByRole('menuitem', { name: /Drop set/i }));
        expect(onPatch).toHaveBeenCalledWith({ kind: 'drop' });

        await user.click(screen.getByRole('button', { name: /Set 1 options/i }));
        await user.click(await screen.findByRole('menuitem', { name: /Flag pain/i }));
        expect(onFlagPain).toHaveBeenCalledTimes(1);

        await user.click(screen.getByRole('button', { name: /Set 1 options/i }));
        await user.click(await screen.findByRole('menuitem', { name: /Delete set/i }));
        expect(onDelete).toHaveBeenCalledTimes(1);

        // Coarse pointer buttons trigger onOpenKeypad
        rerender(
          <div className="set-list">
            <SetRow
              rowId="r1"
              workingIndex={1}
              exerciseName="Barbell Bench Press"
              values={{ ...baseValues, rpe: 8 }}
              isSuggested={false}
              previousSet={null}
              trackingMode="weightReps"
              loadType="barbell"
              effortMode="rpe"
              massUnit="kg"
              distanceUnit="km"
              isCoarsePointer
              canDelete
              onPatch={onPatch}
              onToggleComplete={onToggleComplete}
              onCopyPrevious={onCopyPrevious}
              onFlagPain={onFlagPain}
              onDelete={onDelete}
              onOpenKeypad={onOpenKeypad}
            />
          </div>,
        );
        await user.click(screen.getByRole('button', { name: /Set 1 weight/i }));
        expect(onOpenKeypad).toHaveBeenCalledWith('weight', expect.any(HTMLElement));
        await user.click(screen.getByRole('button', { name: /Set 1 reps/i }));
        expect(onOpenKeypad).toHaveBeenCalledWith('reps', expect.any(HTMLElement));
        await user.click(screen.getByRole('button', { name: /Set 1 RPE/i }));
        expect(onOpenKeypad).toHaveBeenCalledWith('effort', expect.any(HTMLElement));

        // distanceTime mode with inline stopwatch
        onPatch.mockClear();
        rerender(
          <div className="set-list">
            <SetRow
              rowId="r2"
              workingIndex={1}
              exerciseName="Treadmill Run"
              values={{
                ...baseValues,
                weight: null,
                reps: null,
                durationSec: 60,
                distance: { value: 1.5, unit: 'km' },
              }}
              isSuggested={false}
              previousSet={null}
              trackingMode="distanceTime"
              loadType="none"
              effortMode="off"
              massUnit="kg"
              distanceUnit="km"
              isCoarsePointer={false}
              canDelete={false}
              onPatch={onPatch}
              onToggleComplete={onToggleComplete}
              onCopyPrevious={onCopyPrevious}
              onFlagPain={onFlagPain}
              onDelete={onDelete}
            />
          </div>,
        );
        const distInput = screen.getByLabelText(/Set 1 distance/i);
        await user.clear(distInput);
        await user.type(distInput, '2.5{Enter}');
        expect(onPatch).toHaveBeenCalledWith({ distance: { value: 2.5, unit: 'km' } });

        const durInput = screen.getByLabelText(/Set 1 duration/i);
        await user.clear(durInput);
        await user.type(durInput, '1:45{Enter}');
        expect(onPatch).toHaveBeenCalledWith({ durationSec: 105 });

        // Start & stop inline stopwatch
        await user.click(screen.getByRole('button', { name: /Start stopwatch for Set 1/i }));
        await user.click(screen.getByRole('button', { name: /Stop stopwatch for Set 1/i }));
        const lastPatch = onPatch.mock.calls.at(-1)?.[0] as { durationSec?: unknown } | undefined;
        expect(typeof lastPatch?.durationSec).toBe('number');

        // WorkoutNumberPad unit toggle, plates shortcut, close button, and effort chips
        const onChange = vi.fn();
        const onNudge = vi.fn();
        const onToggleUnit = vi.fn();
        const onOpenPlates = vi.fn();
        const onClose = vi.fn();
        rerender(
          <WorkoutNumberPad
            isOpen
            summary="Set 1 · Weight"
            field="weight"
            rawText="100"
            unit="kg"
            increment={2.5}
            allowNegative
            showPlateShortcut
            effortMode="rir"
            onChangeText={onChange}
            onNudge={onNudge}
            onToggleUnit={onToggleUnit}
            onOpenPlates={onOpenPlates}
            onNextField={vi.fn()}
            onDoneAndComplete={vi.fn()}
            onClose={onClose}
          />,
        );
        await user.click(screen.getByRole('button', { name: 'lb' }));
        expect(onToggleUnit).toHaveBeenCalledWith('lb');
        await user.click(screen.getByRole('button', { name: 'Open plate calculator' }));
        expect(onOpenPlates).toHaveBeenCalledTimes(1);
        await user.click(screen.getByRole('button', { name: '5' }));
        await user.click(screen.getByRole('button', { name: 'Decimal point' }));
        await user.click(screen.getByRole('button', { name: 'Backspace' }));
        await user.click(screen.getByRole('button', { name: /Add 2\.5 kg/i }));
        expect(onNudge).toHaveBeenCalledWith(2.5);
        await user.click(screen.getByRole('button', { name: 'Next' }));
        await user.click(screen.getByRole('button', { name: /Done/i }));
        await user.click(screen.getByRole('button', { name: 'Hide keypad' }));
        expect(onClose).toHaveBeenCalledTimes(1);

        // Effort mode chips
        rerender(
          <WorkoutNumberPad
            isOpen
            summary="Set 1 · RIR"
            field="effort"
            rawText="2"
            unit="kg"
            increment={1}
            allowNegative={false}
            showPlateShortcut={false}
            effortMode="rir"
            onChangeText={onChange}
            onNudge={onNudge}
            onToggleUnit={onToggleUnit}
            onOpenPlates={onOpenPlates}
            onNextField={vi.fn()}
            onDoneAndComplete={vi.fn()}
            onClose={onClose}
          />,
        );
        await user.click(screen.getByRole('button', { name: '4+' }));
        expect(onChange).toHaveBeenCalledWith('4');
      },
    );
  });

  describe('WorkoutLoggerPage full editing, supersets, two-active banner, discard, finish & commands', () => {
    it(
      '[TR-3] [TR-5] [TR-8] [TR-9] edits workout, replaces & reorders slots, groups superset, handles commands, two active workouts, discard + undo, and finish',
      { timeout: 45_000 },
      async () => {
        const user = userEvent.setup();
        const otherId = makeUuid(1001);
        const activeId = makeUuid(1002);
        const slotBench = makeUuid(1003);
        const slotCurl = makeUuid(1004);
        const setBench = makeUuid(1005);

        await put(
          'workouts',
          makeWorkoutInput({
            id: otherId,
            name: 'Stale Phone Workout',
            status: 'active',
            startedAt: Date.parse('2026-12-06T08:00:00Z'),
          }),
        );
        await put(
          'workouts',
          makeWorkoutInput({
            id: activeId,
            name: 'Upper Session',
            status: 'active',
            startedAt: Date.parse('2026-12-06T10:00:00Z'),
            bodyweight: { value: 82, unit: 'kg' },
            exercises: [
              {
                key: slotBench,
                exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
                supersetGroup: null,
                restSec: 90,
                notes: '',
                target: { sets: [], suggestion: null },
              },
              {
                key: slotCurl,
                exerciseId: 'fx:Barbell_Curl',
                supersetGroup: null,
                restSec: 60,
                notes: '',
                target: { sets: [], suggestion: null },
              },
            ],
          }),
        );
        await put(
          'sets',
          makeSetInput(activeId, slotBench, 'fx:Barbell_Bench_Press_-_Medium_Grip', {
            id: setBench,
            weight: { value: 100, unit: 'kg' },
            reps: 5,
            completedAt: null,
          }),
        );

        renderTrainingRoutes(`/train/workout/${activeId}`);

        expect(
          (await screen.findAllByText('Barbell Bench Press', {}, { timeout: 10_000 })).length,
        ).toBeGreaterThan(0);
        expect(screen.getAllByText('Barbell Biceps Curl').length).toBeGreaterThan(0);

        // Two-active-workouts banner appears -> Discard other
        expect(screen.getAllByText(/Stale Phone Workout/i).length).toBeGreaterThan(0);
        await user.click(firstEl(screen.getAllByRole('button', { name: 'Discard other' })));
        await waitFor(async () => {
          const other = await getRecord('workouts', otherId);
          expect(other?.status).toBe('discarded');
        });

        // Superset group on first slot
        await user.click(
          firstEl(screen.getAllByRole('button', { name: 'Barbell Bench Press options' })),
        );
        await user.click(await screen.findByRole('menuitem', { name: 'Group into superset' }));
        await waitFor(
          async () => {
            const w = await getRecord('workouts', activeId);
            expect(w?.exercises[0]?.supersetGroup).toBe('A');
          },
          { timeout: 5000 },
        );
        expect((await screen.findAllByText('SS A')).length).toBeGreaterThan(0);

        // Add slot note
        await user.click(
          firstEl(screen.getAllByRole('button', { name: 'Barbell Bench Press options' })),
        );
        await user.click(await screen.findByRole('menuitem', { name: 'Add note' }));
        await user.type(firstEl(screen.getAllByLabelText('Exercise note')), 'Pause on chest');
        await user.click(firstEl(screen.getAllByRole('button', { name: 'Save note' })));
        expect((await screen.findAllByText('Pause on chest')).length).toBeGreaterThan(0);

        // Rest timer override via card options opens the shared RestPresetControl menu
        await user.click(
          firstEl(screen.getAllByRole('button', { name: 'Barbell Bench Press options' })),
        );
        await user.click(await screen.findByRole('menuitem', { name: 'Rest timer duration' }));
        await user.click(await screen.findByRole('menuitemradio', { name: '2:00' }));
        // Focus returns to the Rest trigger, not the card's options button.
        await waitFor(() => {
          expect(document.activeElement).toHaveAccessibleName('Rest 2:00, Barbell Bench Press');
        });

        // Move slot down
        await user.click(
          firstEl(screen.getAllByRole('button', { name: 'Barbell Bench Press options' })),
        );
        await user.click(await screen.findByRole('menuitem', { name: 'Move down' }));
        await waitFor(async () => {
          const w = await getRecord('workouts', activeId);
          expect(w?.exercises[1]?.key).toBe(slotBench);
        });

        // Replace Barbell Bench Press -> Dumbbell Bench Press keeping logged sets
        await user.click(
          firstEl(screen.getAllByRole('button', { name: 'Barbell Bench Press options' })),
        );
        await user.click(await screen.findByRole('menuitem', { name: 'Replace exercise' }));
        expect(await screen.findByText(/Suggested for/i)).toBeInTheDocument();
        await user.click(
          firstEl(await screen.findAllByRole('button', { name: /Dumbbell Bench Press/i })),
        );
        await waitFor(async () => {
          const s = await getRecord('sets', setBench);
          expect(s?.exerciseId).toBe('fx:Dumbbell_Bench_Press');
        });

        // Remove Barbell Biceps Curl + Undo
        await user.click(
          firstEl(screen.getAllByRole('button', { name: 'Barbell Biceps Curl options' })),
        );
        await user.click(await screen.findByRole('menuitem', { name: 'Remove exercise' }));
        const undoRemove = await screen.findByRole('button', { name: 'Undo' }, { timeout: 5000 });
        await user.click(undoRemove);
        expect((await screen.findAllByText('Barbell Biceps Curl')).length).toBeGreaterThan(0);

        // Keyboard commands: 'a' opens AddExerciseSheet, 'r' skips rest
        dispatchTrainingCommand('add-exercise');
        expect(await screen.findByRole('heading', { name: 'Add exercise' })).toBeInTheDocument();
        await user.keyboard('{Escape}');

        await setMeta(getDb(), 'restTimer', {
          workoutId: activeId,
          exerciseKey: slotBench,
          startedAt: Date.now(),
          endsAt: Date.now() + 60_000,
          durationSec: 60,
          pausedRemainingSec: null,
        });
        dispatchTrainingCommand('skip-rest');
        await waitFor(async () => {
          expect(await getMeta(getDb(), 'restTimer')).toBeNull();
        });

        // Add a set, open Plates sheet, and flag pain on first slot
        await user.click(firstEl(screen.getAllByRole('button', { name: /Add set/i })));
        await user.click(firstEl(screen.getAllByRole('button', { name: 'Plates' })));
        expect(await screen.findByText(/Per side:/i)).toBeInTheDocument();
        await user.keyboard('{Escape}');

        // Complete set and Finish workout (with seeded profile for Strength Score delta)
        const s0 = await getSettings();
        await put('settings', {
          ...s0,
          profile: { ...s0.profile, equationSex: 'male', birthYearMonth: '1995-01', heightCm: 180 },
        });
        await user.click(
          firstEl(
            screen.getAllByRole('checkbox', { name: /Complete Set 1, Dumbbell Bench Press/i }),
          ),
        );
        await user.click(firstEl(screen.getAllByRole('button', { name: 'Finish' })));
        // Planned sets are still undone, so Finish asks first (Q3-3-4).
        const guard = await screen.findByRole('alertdialog', {
          name: /^Finish with \d+ sets? undone\?$/,
        });
        await user.click(within(guard).getByRole('button', { name: 'Finish workout' }));
        expect(
          await screen.findByText('Workout complete', {}, { timeout: 5000 }),
        ).toBeInTheDocument();
        expect(
          await screen.findByText(/Building · 1\/5 groups/i, {}, { timeout: 5000 }),
        ).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Save as new routine' }));
        expect(
          await screen.findByRole('button', { name: 'Routine saved' }, { timeout: 5000 }),
        ).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Done' }));
        await waitFor(async () => {
          const w = await getRecord('workouts', activeId);
          expect(w?.status).toBe('completed');
        });
      },
    );

    it(
      '[TR-8] discards active workout with Undo and shows not-found for unknown workout id',
      { timeout: 20_000 },
      async () => {
        const user = userEvent.setup();
        const activeId = makeUuid(1020);
        await put(
          'workouts',
          makeWorkoutInput({
            id: activeId,
            name: 'Short Test',
            status: 'active',
            exercises: [],
          }),
        );

        const { router } = renderTrainingRoutes(`/train/workout/${activeId}`);
        expect(
          (await screen.findAllByText('Add your first exercise', {}, { timeout: 10_000 })).length,
        ).toBeGreaterThan(0);

        await user.click(firstEl(screen.getAllByRole('button', { name: 'Discard workout' })));
        const discardDialog = await screen.findByRole('alertdialog');
        const confirmDiscard = discardDialog.querySelectorAll('button');
        const discardBtn = [...confirmDiscard].find((b) =>
          b.textContent.includes('Discard workout'),
        );
        expect(discardBtn).toBeDefined();
        if (discardBtn) await user.click(discardBtn);
        await waitFor(async () => {
          const w = await getRecord('workouts', activeId);
          expect(w?.status).toBe('discarded');
        });
        const undoDiscard = await screen.findByRole('button', { name: 'Undo' }, { timeout: 5000 });
        await user.click(undoDiscard);
        await waitFor(async () => {
          const w = await getRecord('workouts', activeId);
          expect(w?.status).toBe('active');
        });

        // Unknown workout ID -> not found state
        await router.navigate({
          to: '/train/workout/$id',
          params: { id: makeUuid(1099) },
        });
        expect(await screen.findByText('Workout not found')).toBeInTheDocument();
      },
    );
  });

  describe('HistoryPage, ExercisesPage, ExerciseDetailPage & Settings coverage', () => {
    it(
      '[TR-1] [TR-8] renders populated HistoryPage (search + delete + Undo), ExercisesPage filters, and ExerciseDetailPage states',
      { timeout: 25_000 },
      async () => {
        const user = userEvent.setup();
        const w1 = makeUuid(1101);
        const w2 = makeUuid(1102);
        const s1 = makeUuid(1103);

        await put(
          'workouts',
          makeWorkoutInput({
            id: w1,
            name: 'Heavy Push',
            day: '2026-12-05',
            status: 'completed',
            startedAt: Date.parse('2026-12-05T10:00:00Z'),
            endedAt: Date.parse('2026-12-05T10:45:00Z'),
            exercises: [
              {
                key: s1,
                exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
                supersetGroup: null,
                restSec: 120,
                notes: '',
                target: { sets: [], suggestion: null },
              },
            ],
          }),
        );
        await put(
          'workouts',
          makeWorkoutInput({
            id: w2,
            name: 'Leg Day',
            day: '2026-11-28',
            status: 'completed',
            startedAt: Date.parse('2026-11-28T10:00:00Z'),
            endedAt: Date.parse('2026-11-28T11:00:00Z'),
            exercises: [],
          }),
        );
        await put(
          'sets',
          makeSetInput(w1, s1, 'fx:Barbell_Bench_Press_-_Medium_Grip', {
            id: makeUuid(1104),
            weight: { value: 100, unit: 'kg' },
            reps: 5,
            completedAt: Date.parse('2026-12-05T10:15:00Z'),
          }),
        );

        const { router } = renderTrainingRoutes('/train/history');
        expect(
          (await screen.findAllByText('Heavy Push', {}, { timeout: 10_000 })).length,
        ).toBeGreaterThan(0);
        expect(
          (await screen.findAllByText('Leg Day', {}, { timeout: 5000 })).length,
        ).toBeGreaterThan(0);

        // Delete Heavy Push from preview + Undo
        await user.click(screen.getByRole('button', { name: 'Delete Heavy Push' }));
        await user.click(await screen.findByRole('button', { name: 'Delete workout' }));
        const undoHistoryDelete = await screen.findByRole(
          'button',
          { name: 'Undo' },
          { timeout: 5000 },
        );
        await user.click(undoHistoryDelete);
        expect(
          (await screen.findAllByText('Heavy Push', {}, { timeout: 5000 })).length,
        ).toBeGreaterThan(0);

        // Search workouts by exercise name
        const searchBox = firstEl(screen.getAllByLabelText('Search workouts'));
        await user.type(searchBox, 'Bench');
        expect(screen.getAllByText('Heavy Push').length).toBeGreaterThan(0);
        await waitFor(() => {
          expect(screen.queryByText('Leg Day')).not.toBeInTheDocument();
        });

        // Clear search
        await user.clear(searchBox);
        expect((await screen.findAllByText('Leg Day')).length).toBeGreaterThan(0);

        // ExercisesPage search, Fits <gym>, Custom only, Clear filters
        await router.navigate({ to: '/train/exercises' });
        expect((await screen.findAllByText('Barbell Bench Press')).length).toBeGreaterThan(0);

        const exSearch = firstEl(screen.getAllByLabelText('Search exercises'));
        await user.type(exSearch, 'Pull-Up');
        expect((await screen.findAllByText('Pull-Up')).length).toBeGreaterThan(0);

        await user.click(firstEl(screen.getAllByRole('button', { name: /Fits Gym/i })));
        await user.click(firstEl(screen.getAllByRole('button', { name: 'Custom only' })));
        expect(
          (await screen.findAllByText('No exercises match these filters')).length,
        ).toBeGreaterThan(0);
        await user.click(firstEl(screen.getAllByRole('button', { name: 'Clear filters' })));
        expect((await screen.findAllByText('Barbell Bench Press')).length).toBeGreaterThan(0);

        // ExerciseDetailPage: catalog detail, /new, and unknown not-found
        await router.navigate({
          to: '/train/exercises/$id',
          params: { id: 'fx:Barbell_Bench_Press_-_Medium_Grip' },
        });
        expect(
          await screen.findByRole('heading', { level: 1, name: 'Barbell Bench Press' }),
        ).toBeInTheDocument();

        await router.navigate({
          to: '/train/exercises/$id',
          params: { id: 'new' },
        });
        expect(
          await screen.findByRole('heading', { level: 1, name: 'New custom exercise' }),
        ).toBeInTheDocument();

        await router.navigate({
          to: '/train/exercises/$id',
          params: { id: `custom:${makeUuid(9999)}` },
        });
        expect(await screen.findByText('Exercise not found')).toBeInTheDocument();
      },
    );

    it(
      '[TR-4] [TR-6] edits plates, collars, dumbbells, rest defaults, and exercises public index.ts exports & ActiveWorkoutSlot',
      { timeout: 25_000 },
      async () => {
        const user = userEvent.setup();
        renderWithRouter(
          <>
            <EquipmentSettingsSection />
            <TrainingSettingsSection />
            <ActiveWorkoutSlot />
          </>,
          '/settings/equipment',
        );

        expect(await screen.findByText('Plates (pairs owned)')).toBeInTheDocument();

        // Add plate
        await user.type(screen.getByLabelText(/Plate weight \(kg\)/i), '0.5');
        await user.click(screen.getByRole('button', { name: 'Add plate' }));
        await waitFor(async () => {
          const s = await getSettings();
          expect(s.equipment.plates.some((p) => p.weight.value === 0.5)).toBe(true);
        });

        // Save collars
        await user.type(screen.getByLabelText(/Collar weight each/i), '2.5');
        await user.click(screen.getByRole('button', { name: 'Save collars' }));
        await waitFor(async () => {
          const s = await getSettings();
          expect(s.equipment.collars?.value).toBe(2.5);
        });

        // Add & remove dumbbell
        await user.type(screen.getByLabelText(/Dumbbell weight/i), '12.5');
        await user.click(screen.getByRole('button', { name: 'Add dumbbell' }));
        const removeDb = await screen.findByRole(
          'button',
          { name: /Remove 12\.5\s+kg dumbbell/i },
          { timeout: 5000 },
        );
        await user.click(removeDb);
        await waitFor(async () => {
          const s = await getSettings();
          expect(s.equipment.dumbbells).toHaveLength(0);
        });

        // Public index.ts exports & contributions
        const results = await publicSearchExercises('bench');
        expect(results.some((r) => r.id === 'fx:Barbell_Bench_Press_-_Medium_Grip')).toBe(true);

        const currentSettings = await getSettings();
        const saved = await publicWriteGyms(currentSettings.gyms);
        expect(saved.gyms.list.length).toBeGreaterThanOrEqual(1);

        expect(contributions.todayCards).toHaveLength(1);
        expect(contributions.quickActions).toHaveLength(1);
        expect(contributions.commands).toHaveLength(4);
        const nav = vi.fn().mockResolvedValue(undefined);
        for (const cmd of contributions.commands ?? []) {
          await cmd.run({ navigate: nav });
        }
        const firstQuick = contributions.quickActions?.[0];
        if (firstQuick?.run) {
          await firstQuick.run({ navigate: nav });
        }
        expect(nav).toHaveBeenCalledWith(expect.stringMatching(/^\/train\/workout\//));
        expect((await listAll('workouts')).length).toBeGreaterThanOrEqual(1);
      },
    );

    it(
      '[TR-3] [TR-4] [TR-8] covers lazy hosts, ActiveWorkoutBar rest controls, TrainingSettings switches, TrainHubPage start, and completed workout editing + delete',
      { timeout: 30_000 },
      async () => {
        const user = userEvent.setup();
        const TodayHost = contributions.todayCards?.[0]?.Component;
        const SlotHost = contributions.shellSlots?.[0]?.Component;
        const TrainSetHost = contributions.settingsSections?.[0]?.Component;
        const EquipSetHost = contributions.settingsSections?.[1]?.Component;

        // Render lazy host components + exported lazy widgets
        const { container, unmount } = renderWithRouter(
          <>
            {TodayHost ? <TodayHost /> : null}
            {SlotHost ? <SlotHost /> : null}
            {TrainSetHost ? <TrainSetHost /> : null}
            {EquipSetHost ? <EquipSetHost /> : null}
            <LazyMuscleMap mode="roles" primary={['chest']} secondary={['triceps']} />
            <LazyExerciseHistoryPanel exerciseId="fx:Barbell_Bench_Press_-_Medium_Grip" />
            <LazyGymSwitcher />
            <LazyGymEquipmentChecklist
              value={{ equipment: [], apparatus: [] }}
              onChange={vi.fn()}
            />
          </>,
          '/settings/training',
        );
        expect(
          await screen.findByText('Auto-start rest timer', {}, { timeout: 10_000 }),
        ).toBeInTheDocument();
        await waitFor(() => {
          expect(
            container.querySelector('[data-muscle="chest"]')?.getAttribute('data-muscle-role'),
          ).toBe('primary');
          expect(
            container.querySelector('[data-muscle="triceps"]')?.getAttribute('data-muscle-role'),
          ).toBe('secondary');
          expect(container.querySelector('[data-ui="muscle-map"] pattern')).toBeNull();
        });

        // Toggle TrainingSettingsSection switches
        await user.click(screen.getByRole('switch', { name: /Auto-start rest timer/i }));
        await user.click(screen.getByRole('switch', { name: /Screen wake lock/i }));
        await user.click(screen.getByRole('switch', { name: /Haptics/i }));
        await user.click(screen.getByRole('switch', { name: /Rest timer sound/i }));
        await waitFor(async () => {
          const s = await getSettings();
          expect(s.training.autoStartRest).toBe(false);
          expect(s.training.wakeLock).toBe(false);
        });
        unmount();

        // ActiveWorkoutBar on logger route: -15s, +15s, Skip
        const activeId = makeUuid(1201);
        await put(
          'workouts',
          makeWorkoutInput({
            id: activeId,
            name: 'Rest Bar Test',
            status: 'active',
            exercises: [],
          }),
        );
        await setMeta(getDb(), 'restTimer', {
          workoutId: activeId,
          exerciseKey: makeUuid(1202),
          startedAt: Date.now(),
          endsAt: Date.now() + 90_000,
          durationSec: 90,
          pausedRemainingSec: null,
        });
        const barView = renderWithRouter(<ActiveWorkoutBar />, `/train/workout/${activeId}`);
        expect(
          await screen.findByRole('button', { name: /Subtract 15 seconds/i }),
        ).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: /Add 15 seconds/i }));
        await user.click(screen.getByRole('button', { name: /Subtract 15 seconds/i }));
        await user.click(screen.getByRole('button', { name: /^Skip$/i }));
        await waitFor(async () => {
          expect(await getMeta(getDb(), 'restTimer')).toBeNull();
        });
        barView.unmount();

        // Completed workout editing (name, notes, unit toggle) & Delete workout + Undo
        const doneId = makeUuid(1210);
        await put(
          'workouts',
          makeWorkoutInput({
            id: doneId,
            name: 'Past Push',
            status: 'completed',
            startedAt: Date.parse('2026-12-04T10:00:00Z'),
            endedAt: Date.parse('2026-12-04T10:50:00Z'),
            exercises: [],
          }),
        );
        const { router } = renderTrainingRoutes(`/train/workout/${doneId}`);
        const nameInput = firstEl(
          await screen.findAllByLabelText('Workout name', {}, { timeout: 10_000 }),
        );
        await user.clear(nameInput);
        await user.type(nameInput, 'Renamed Push');
        await user.tab();
        await waitFor(async () => {
          const w = await getRecord('workouts', doneId);
          expect(w?.name).toBe('Renamed Push');
        });

        await user.click(firstEl(screen.getAllByRole('button', { name: /Switch display unit/i })));
        await waitFor(async () => {
          const s = await getSettings();
          expect(s.units.mass).toBe('lb');
        });

        // Delete completed workout + Undo
        await user.click(firstEl(screen.getAllByRole('button', { name: 'Delete workout' })));
        const deleteDialog = await screen.findByRole('alertdialog');
        const confirmDel = [...deleteDialog.querySelectorAll('button')].find((b) =>
          b.textContent.includes('Delete workout'),
        );
        if (confirmDel) await user.click(confirmDel);
        const undoDel = await screen.findByRole('button', { name: 'Undo' }, { timeout: 5000 });
        await user.click(undoDel);

        // TrainHubPage with completed & active workouts
        await router.navigate({ to: '/train' });
        expect(await screen.findByRole('heading', { level: 1, name: 'Train' })).toBeInTheDocument();
        expect((await screen.findAllByText(/Rest Bar Test/i)).length).toBeGreaterThan(0);
      },
    );
  });
});
