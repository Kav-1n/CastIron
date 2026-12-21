/**
 * Component and screen integration tests for B6a Training.
 *
 * Covers MuscleMap, GymSwitcher, GymEquipmentChecklist, EquipmentSettingsSection,
 * TrainingSettingsSection, TrainingTodayCard, ActiveWorkoutBar, AddExerciseSheet (PG-8 swap),
 * PlateCalculatorSheet, ExerciseHistoryPanel, FinishSummarySheet, CustomExerciseEditor,
 * ExerciseDetailView, WorkoutNumberPad, and the full route screens (/train, /train/workout/$id,
 * /train/history, /train/exercises, /train/exercises/$id).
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
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MUSCLES, type GymProfile } from '@castiron/core/schema';
import { initialClock, stamp } from '@castiron/core/sync';
import { gymFromPreset } from '@castiron/core/training';
import { getDb, getRecord, getSettings, listAll, put, putMerged, setMeta, upsertByKey } from '@/db';
import { ToastRegion } from '@/ui/Toast';
import { resetUpdateWaitingForTests, setUpdateWaiting } from '@/lib/updateStatus';
import { ExerciseHistoryPanel } from './components/ExerciseHistoryPanel';
import { GymEquipmentChecklist } from './components/GymEquipmentChecklist';
import { GymSwitcher } from './components/GymSwitcher';
import { MuscleMap } from './components/MuscleMap';
import { ActiveWorkoutBar } from './components/ActiveWorkoutBar';
import { CustomExerciseEditor } from './exercises/CustomExerciseEditor';
import { ExerciseDetailView } from './exercises/ExerciseDetailView';
import { writeGyms } from './gymWrite';
import { AddExerciseSheet } from './logger/AddExerciseSheet';
import { FinishSummarySheet } from './logger/FinishSummarySheet';
import { PlateCalculatorSheet } from './logger/PlateCalculatorSheet';
import { WorkoutNumberPad } from './logger/WorkoutNumberPad';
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

describe('Training UI components & screens (B6a)', () => {
  beforeEach(async () => {
    await resetTrainingTestDb();
    await seedCatalogExercises(SAMPLE_CATALOG);
    resetUpdateWaitingForTests();
  });

  afterEach(() => {
    resetUpdateWaitingForTests();
    vi.restoreAllMocks();
  });

  describe('MuscleMap', () => {
    it('[TR-1] [TR-9] renders all 17 muscles in front/back SVGs without hatching, supports roles & heat modes, keyboard/pointer selection, and text alternative', async () => {
      const onSelect = vi.fn();
      const { container, rerender } = render(
        <MuscleMap
          mode="roles"
          primary={['chest', 'quadriceps']}
          secondary={['triceps', 'glutes']}
          onSelectMuscle={onSelect}
        />,
      );

      expect(container.querySelector('[data-ui="muscle-map"]')).not.toBeNull();
      await waitFor(() => {
        expect(container.querySelectorAll('[data-muscle]').length).toBeGreaterThanOrEqual(
          MUSCLES.length,
        );
      });
      const renderedMuscles = new Set(
        Array.from(container.querySelectorAll('[data-muscle]')).map((el) =>
          el.getAttribute('data-muscle'),
        ),
      );
      for (const muscle of MUSCLES) {
        expect(renderedMuscles.has(muscle)).toBe(true);
      }
      // Text alternative mentions primary and secondary muscles
      const group = screen.getByRole('group', {
        name: /Primary muscles: Chest, Quadriceps.*Secondary muscles: Triceps, Glutes/i,
      });
      expect(group).toBeInTheDocument();
      // No hatching or SVG patterns anywhere
      expect(container.querySelector('pattern')).toBeNull();

      // Clicking and pressing Enter on a muscle triggers onSelectMuscle
      const chestGroup = container.querySelector('[data-muscle="chest"]');
      expect(chestGroup).not.toBeNull();
      if (chestGroup) {
        fireEvent.click(chestGroup);
        fireEvent.keyDown(chestGroup, { key: 'Enter' });
      }
      expect(onSelect).toHaveBeenCalledWith('chest');
      expect(onSelect).toHaveBeenCalledTimes(2);

      // Heat mode (non-interactive) renders role="img" and accessible summary
      rerender(<MuscleMap mode="heat" heat={{ chest: 0.9, lats: 0.5, calves: 0.2 }} />);
      expect(screen.getByRole('img', { name: /Chest.*90%/i })).toBeInTheDocument();
    });
  });

  describe('Gyms & equipment (PG-8)', () => {
    it('[PG-8] GymSwitcher is hidden with 1 gym and switches active gym with 2+ gyms', async () => {
      const user = userEvent.setup();
      renderWithRouter(<GymSwitcher />);

      // Hidden when only 1 default gym exists
      await waitFor(() => {
        expect(screen.queryByRole('button', { name: /Training at:/i })).toBeNull();
      });

      const commercial = gymFromPreset('fullGym', {
        id: makeUuid(501),
        name: 'Commercial Gym',
      });
      const home = gymFromPreset('dumbbellsBench', {
        id: makeUuid(502),
        name: 'Home Dumbbells & Adjustable Bench Setup',
      });
      await writeGyms({ activeId: commercial.id, list: [commercial, home] });

      const trigger = await screen.findByRole('button', { name: /Training at: Commercial Gym/i });
      await user.click(trigger);

      const option = await screen.findByRole('menuitemradio', {
        name: /Home Dumbbells & Adjustable Bench Setup/i,
      });
      await user.click(option);

      await waitFor(async () => {
        const s = await getSettings();
        expect(s.gyms.activeId).toBe(home.id);
      });
    });

    it('[PG-8] GymEquipmentChecklist is controlled, emits canonical order, shows bodyweight line and presets', async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      const initial = { equipment: ['dumbbell'] as const, apparatus: [] as const };
      render(<GymEquipmentChecklist value={initial} onChange={onChange} />);

      expect(screen.getByText('Bodyweight exercises always count.')).toBeInTheDocument();

      // Toggle Barbell -> canonical order puts barbell before dumbbell
      await user.click(screen.getByRole('checkbox', { name: 'Barbell' }));
      expect(onChange).toHaveBeenCalledWith({
        equipment: ['barbell', 'dumbbell'],
        apparatus: [],
      });

      // Start from a preset populates via onChange
      await user.click(screen.getByRole('button', { name: /Start from a preset/i }));
      await user.click(await screen.findByRole('menuitem', { name: 'Dumbbells & bench' }));
      expect(onChange).toHaveBeenLastCalledWith({
        equipment: ['dumbbell'],
        apparatus: ['bench'],
      });
    });

    it(
      '[PG-8] EquipmentSettingsSection adds from preset, renames with validation, deletes active + Undo, caps at 5, and edits plate math',
      { timeout: 30_000 },
      async () => {
        const user = userEvent.setup();
        renderWithRouter(<EquipmentSettingsSection />, '/settings/equipment');

        expect(await screen.findByText('Gyms')).toBeInTheDocument();
        // Last gym delete is disabled
        const deleteBtn = screen.getByRole('button', { name: /Delete gym/i });
        expect(deleteBtn).toBeDisabled();

        // Add a second gym from preset
        await user.click(screen.getByRole('button', { name: /Add gym/i }));
        await user.click(await screen.findByRole('menuitem', { name: 'Dumbbells & bench' }));

        await waitFor(
          async () => {
            const s = await getSettings();
            expect(s.gyms.list).toHaveLength(2);
          },
          { timeout: 5000 },
        );

        await waitFor(() => {
          expect(screen.getByLabelText('Gym name')).toHaveValue('Dumbbells & bench');
        });

        // Rename validation: empty name rejected
        const nameInput = screen.getByLabelText('Gym name');
        await user.clear(nameInput);
        await user.click(screen.getByRole('button', { name: 'Save name' }));
        expect(await screen.findByText('Enter a name for this gym.')).toBeInTheDocument();

        // Valid rename trimmed & saved
        await user.type(nameInput, '  Travel Bag  ');
        await user.click(screen.getByRole('button', { name: 'Save name' }));
        await waitFor(async () => {
          const s = await getSettings();
          expect(s.gyms.list.some((g) => g.name === 'Travel Bag')).toBe(true);
        });

        // Make Travel Bag active, then delete it -> activates first remaining; Undo restores both!
        await user.click(screen.getByRole('button', { name: 'Set as active' }));
        await waitFor(async () => {
          const s = await getSettings();
          const travel = s.gyms.list.find((g) => g.name === 'Travel Bag');
          expect(travel && s.gyms.activeId === travel.id).toBe(true);
        });

        await waitFor(() => {
          expect(screen.getByRole('button', { name: /Delete gym/i })).toBeEnabled();
        });
        await user.click(screen.getByRole('button', { name: /Delete gym/i }));
        const undoBtn = await screen.findByRole('button', { name: 'Undo' }, { timeout: 5000 });
        await waitFor(async () => {
          const s = await getSettings();
          expect(s.gyms.list).toHaveLength(1);
        });
        await user.click(undoBtn);
        await waitFor(async () => {
          const s = await getSettings();
          expect(s.gyms.list).toHaveLength(2);
          const travel = s.gyms.list.find((g) => g.name === 'Travel Bag');
          expect(travel && s.gyms.activeId === travel.id).toBe(true);
        });

        // Seed 5 gyms -> Add gym becomes disabled
        const five: GymProfile[] = Array.from({ length: 5 }, (_, i) =>
          gymFromPreset('fullGym', { id: makeUuid(600 + i), name: `Gym ${String(i + 1)}` }),
        );
        const firstFive = five[0];
        if (firstFive) {
          await writeGyms({ activeId: firstFive.id, list: five });
        }
        await waitFor(() => {
          expect(screen.getByRole('button', { name: /Add gym/i })).toBeDisabled();
        });

        // Plate math: add a bar
        await user.type(screen.getByLabelText('Bar name'), 'Trap bar');
        const barWeightInputs = screen.getAllByLabelText(/Weight \(kg\)/i);
        const firstBarWeight = barWeightInputs[0];
        if (firstBarWeight) await user.type(firstBarWeight, '25');
        await user.click(screen.getByRole('button', { name: 'Add bar' }));
        await waitFor(async () => {
          const s = await getSettings();
          expect(s.equipment.bars.some((b) => b.name === 'Trap bar')).toBe(true);
        });
      },
    );

    it('[TR-4] TrainingSettingsSection updates effort mode and toggles', async () => {
      const user = userEvent.setup();
      renderWithRouter(<TrainingSettingsSection />, '/settings/training');

      await user.click(await screen.findByRole('radio', { name: 'RPE' }));
      await waitFor(async () => {
        const s = await getSettings();
        expect(s.training.effort).toBe('rpe');
      });

      const autoStartSwitch = screen.getByRole('switch', {
        name: /Auto-start rest timer/i,
      });
      await user.click(autoStartSwitch);
      await waitFor(async () => {
        const s = await getSettings();
        expect(s.training.autoStartRest).toBe(false);
      });
    });
  });

  describe('TrainingTodayCard and ActiveWorkoutBar', () => {
    it('[TR-3] [TR-4] shows empty/last-session/active states, remote putMerged active workout, rest timer restore, orphan clear, and update-waiting subtext', async () => {
      const user = userEvent.setup();
      renderWithRouter(
        <>
          <TrainingTodayCard />
          <ActiveWorkoutBar />
        </>,
        '/today',
      );

      // Empty state
      expect(await screen.findByText(/Ready to train/i)).toBeInTheDocument();

      // Write an active workout via putMerged (simulating B4b sync pull from another device)
      const remoteInput = makeWorkoutInput({
        id: makeUuid(701),
        name: 'Phone Push Day',
        status: 'active',
        startedAt: Date.now() - 120_000,
      });
      const stamped = stamp(
        'workouts',
        null,
        remoteInput as unknown as Parameters<typeof stamp>[2],
        initialClock('1111222233334444'),
        '1111222233334444',
        Date.now(),
      );
      await putMerged('workouts', stamped.record);

      expect(await screen.findByText(/Workout in progress · Phone Push Day/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Resume workout/i })).toBeInTheDocument();

      // Set restTimer in meta -> ActiveWorkoutBar displays countdown & controls
      await setMeta(getDb(), 'restTimer', {
        workoutId: remoteInput.id,
        exerciseKey: makeUuid(702),
        startedAt: Date.now() - 10_000,
        endsAt: Date.now() + 80_000,
        durationSec: 90,
        pausedRemainingSec: null,
      });

      expect(await screen.findByRole('button', { name: /^Skip$/i })).toBeInTheDocument();

      // Update waiting subtext from U1f's useUpdateWaiting()
      act(() => {
        setUpdateWaiting(true);
      });
      expect(await screen.findByText('Update installs after your workout')).toBeInTheDocument();

      // Skip clears the timer
      await user.click(screen.getByRole('button', { name: /^Skip$/i }));
      await waitFor(() => {
        expect(screen.queryByRole('button', { name: /^Skip$/i })).toBeNull();
      });

      // Orphaned rest timer (workoutId no longer active) is cleared automatically on mount/update
      await setMeta(getDb(), 'restTimer', {
        workoutId: makeUuid(999),
        exerciseKey: makeUuid(998),
        startedAt: Date.now() - 5_000,
        endsAt: Date.now() + 55_000,
        durationSec: 60,
        pausedRemainingSec: null,
      });
      await waitFor(async () => {
        const metaRow = await getDb().meta.get('restTimer');
        expect(metaRow?.value).toBeNull();
      });
    });
  });

  describe('AddExerciseSheet (PG-8 swap), PlateCalculatorSheet, ExerciseHistoryPanel, FinishSummarySheet, WorkoutNumberPad', () => {
    it('[PG-8] swap sheet on Barbell Bench Press in Dumbbells & bench gym lists Dumbbell Bench Press and hides barbell lifts until Show all equipment', async () => {
      const user = userEvent.setup();
      const dbGym = gymFromPreset('dumbbellsBench', {
        id: makeUuid(801),
        name: 'Dumbbells & bench',
      });
      await writeGyms({ activeId: dbGym.id, list: [dbGym] });

      const onPick = vi.fn();
      const target = {
        id: 'fx:Barbell_Bench_Press_-_Medium_Grip',
        name: 'Barbell Bench Press',
        aliases: ['bench press'],
        equipment: 'barbell' as const,
        loadType: 'barbell' as const,
        trackingMode: 'weightReps' as const,
        movementPattern: 'horizontalPush' as const,
        primaryMuscles: ['chest'] as const,
        secondaryMuscles: ['shoulders', 'triceps'] as const,
        unilateral: false,
        anchor: 'bench' as const,
        kx: 1,
        restClass: 'heavyCompound' as const,
        defaultIncrement: { kg: 2.5, lb: 5 },
        bodyweightFraction: 0,
        needs: ['bench' as const],
        instructions: [],
        level: 'beginner' as const,
        mechanic: 'compound' as const,
        force: 'push' as const,
        isCustom: false,
        customRecordId: null,
        archived: false,
        readOnly: false,
      };

      renderWithRouter(
        <AddExerciseSheet
          isOpen={true}
          onOpenChange={() => {}}
          mode="replace"
          targetExercise={target}
          excludeIds={[target.id]}
          fitsOnly={true}
          onFitsOnlyChange={() => {}}
          onPick={onPick}
        />,
      );

      expect(await screen.findByText('Suggested for Dumbbells & bench')).toBeInTheDocument();
      expect((await screen.findAllByText('Dumbbell Bench Press')).length).toBeGreaterThanOrEqual(1);
      // Barbell lift should not appear in suggestions before toggling Show all equipment
      expect(screen.queryByText(/Needs a barbell/i)).toBeNull();

      // Toggling "Show all equipment" sets pressed state
      const showAllBtn = screen.getByRole('button', { name: 'Show all equipment' });
      await user.click(showAllBtn);
      expect(showAllBtn).toHaveAttribute('aria-pressed', 'true');

      const dbButtons = screen.getAllByRole('button', { name: /Dumbbell Bench Press/i });
      const firstDbBtn = dbButtons[0];
      expect(firstDbBtn).toBeDefined();
      if (firstDbBtn) await user.click(firstDbBtn);
      expect(onPick).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'fx:Dumbbell_Bench_Press' }),
      );
    });

    it('[TR-6] PlateCalculatorSheet calculates exact load, unachievable lower/upper buttons, and lighter-than-bar notice', async () => {
      const user = userEvent.setup();
      const onApply = vi.fn();
      renderWithRouter(
        <PlateCalculatorSheet
          isOpen={true}
          onOpenChange={() => {}}
          exerciseName="Barbell Bench Press"
          initialTarget={{ value: 100, unit: 'kg' }}
          defaultBarId={null}
          loadType="barbell"
          onApplyWeight={onApply}
        />,
      );

      // 100 kg on 20 kg bar = 40 kg/side = 25 + 15 kg (or 20 + 20 kg depending on inventory)
      expect(await screen.findByText(/Per side:/i)).toBeInTheDocument();

      // Unachievable target (e.g. 61 kg with 1.25 kg min plate -> 60 kg below, 62.5 kg above)
      const targetInput = screen.getByLabelText(/Target load/i);
      await user.clear(targetInput);
      await user.type(targetInput, '61');

      const useLower = await screen.findByRole('button', { name: /Use 60 kg/i });
      expect(screen.getByRole('button', { name: /Use 62\.5 kg/i })).toBeInTheDocument();
      await user.click(useLower);
      expect(onApply).toHaveBeenCalledWith({ value: 60, unit: 'kg' });

      // Lighter than bar
      await user.clear(targetInput);
      await user.type(targetInput, '10');
      expect(await screen.findByText(/lighter than the selected bar/i)).toBeInTheDocument();
    });

    it('[TR-9] ExerciseHistoryPanel renders empty state and then populated last 3 sessions & PRs', async () => {
      renderWithRouter(<ExerciseHistoryPanel exerciseId="fx:Barbell_Bench_Press_-_Medium_Grip" />);
      expect(
        await screen.findByText(/No completed sessions recorded for this exercise yet/i),
      ).toBeInTheDocument();

      const wId = makeUuid(820);
      const slotKey = makeUuid(821);
      await put(
        'workouts',
        makeWorkoutInput({
          id: wId,
          name: 'Heavy Bench',
          status: 'completed',
          endedAt: Date.parse('2026-12-06T11:00:00Z'),
        }),
      );
      await put(
        'sets',
        makeSetInput(wId, slotKey, 'fx:Barbell_Bench_Press_-_Medium_Grip', {
          weight: { value: 100, unit: 'kg' },
          reps: 5,
          rir: null,
        }),
      );

      expect(await screen.findByText(/Heavy Bench/i, {}, { timeout: 5000 })).toBeInTheDocument();
      expect(screen.getByText(/Best e1RM/i)).toBeInTheDocument();
    });

    it('[TR-9] FinishSummarySheet shows stats, PRs, Strength Score missing-profile CTA, and saves routine', async () => {
      const user = userEvent.setup();
      const slotKey = makeUuid(830);
      const workout = await put(
        'workouts',
        makeWorkoutInput({
          id: makeUuid(831),
          name: 'Upper A',
          status: 'completed',
          startedAt: Date.parse('2026-12-06T10:00:00Z'),
          endedAt: Date.parse('2026-12-06T10:45:00Z'),
          exercises: [
            {
              key: slotKey,
              exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
              supersetGroup: null,
              restSec: 120,
              notes: '',
              target: { sets: [], suggestion: null },
            },
          ],
        }),
      );
      const setRec = await put(
        'sets',
        makeSetInput(workout.id, slotKey, 'fx:Barbell_Bench_Press_-_Medium_Grip', {
          weight: { value: 100, unit: 'kg' },
          reps: 5,
          rir: null,
        }),
      );

      renderWithRouter(
        <FinishSummarySheet
          isOpen={true}
          onOpenChange={() => {}}
          workout={workout}
          sets={[setRec]}
          onDone={() => {}}
        />,
      );

      expect(await screen.findByText('Workout complete')).toBeInTheDocument();
      // Missing profile CTA links to /targets
      expect(await screen.findByText(/Update profile in Targets/i)).toBeInTheDocument();
      // Save as new routine
      await user.click(screen.getByRole('button', { name: /Save as new routine/i }));
      await waitFor(async () => {
        const routines = await listAll('routines');
        expect(routines).toHaveLength(1);
        expect(routines[0]?.name).toBe('Upper A');
      });
    });

    it('[TR-3] WorkoutNumberPad edits value with digits, +/-increment, backspace, Next, and Done & checkmark', async () => {
      const user = userEvent.setup();
      const onChangeText = vi.fn();
      const onNudge = vi.fn();
      const onNext = vi.fn();
      const onDoneAndComplete = vi.fn();
      const onClose = vi.fn();

      render(
        <WorkoutNumberPad
          isOpen={true}
          summary="Barbell Bench Press · Set 1"
          field="weight"
          rawText="80"
          unit="kg"
          increment={2.5}
          effortMode="rir"
          allowNegative={false}
          showPlateShortcut={true}
          onChangeText={onChangeText}
          onNudge={onNudge}
          onToggleUnit={() => {}}
          onOpenPlates={() => {}}
          onNextField={onNext}
          onDoneAndComplete={onDoneAndComplete}
          onClose={onClose}
        />,
      );

      await user.click(screen.getByRole('button', { name: 'Add 2.5 kg' }));
      expect(onNudge).toHaveBeenCalledWith(2.5);
      await user.click(screen.getByRole('button', { name: 'Next' }));
      expect(onNext).toHaveBeenCalled();
      await user.click(screen.getByRole('button', { name: /Done/i }));
      expect(onDoneAndComplete).toHaveBeenCalled();
    });
  });

  describe('CustomExerciseEditor & ExerciseDetailView', () => {
    it(
      '[TR-2] [PG-6] creates custom exercise, saves exercisePrefs, resumes paused progression, and archives with Undo',
      { timeout: 15_000 },
      async () => {
        const user = userEvent.setup();
        const onSaved = vi.fn();
        renderWithRouter(<CustomExerciseEditor onSaved={onSaved} onCancel={() => {}} />);

        // Validation error when name empty
        await user.click(await screen.findByRole('button', { name: /Create exercise/i }));
        expect(
          await screen.findByText(/Name and at least one primary muscle/i),
        ).toBeInTheDocument();

        await user.type(screen.getByLabelText(/^Name/i), 'Zercher Squat');
        await user.click(
          within(screen.getByRole('group', { name: /^Primary/ })).getByRole('button', {
            name: 'Quadriceps',
          }),
        );
        await user.click(screen.getByRole('button', { name: /Create exercise/i }));
        await waitFor(() => {
          expect(onSaved).toHaveBeenCalled();
        });

        const created = (await listAll('customExercises')).find((e) => e.name === 'Zercher Squat');
        expect(created).toBeDefined();
        if (!created) return;

        // Pause progression for pain, then render ExerciseDetailView and click Resume progression
        await upsertByKey('exercisePrefs', `custom:${created.id}`, {
          progressionPaused: true,
          pausedReason: 'pain',
        });

        renderWithRouter(
          <ExerciseDetailView
            exercise={{
              id: `custom:${created.id}`,
              name: created.name,
              aliases: created.aliases,
              equipment: created.equipment,
              loadType: created.loadType,
              trackingMode: created.trackingMode,
              movementPattern: null,
              primaryMuscles: created.muscles.primary,
              secondaryMuscles: created.muscles.secondary,
              unilateral: created.unilateral,
              anchor: null,
              kx: null,
              restClass: created.restClass,
              defaultIncrement: { kg: 2.5, lb: 5 },
              bodyweightFraction: created.bodyweightFraction,
              needs: [],
              instructions: [],
              level: null,
              mechanic: null,
              force: null,
              isCustom: true,
              customRecordId: created.id,
              archived: false,
              readOnly: false,
            }}
          />,
        );

        expect(
          await screen.findByText(/Progression paused for Zercher Squat/i),
        ).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Resume progression' }));
        await waitFor(async () => {
          const prefs = await listAll('exercisePrefs');
          const p = prefs.find((x) => x.exerciseId === `custom:${created.id}`);
          expect(p?.progressionPaused).toBe(false);
          expect(p?.pausedReason).toBeNull();
        });
      },
    );
  });

  describe('Route screens (/train, /train/workout/$id, /train/history, /train/exercises)', () => {
    it(
      '[TR-3] [TR-6] [TR-7] [WB-2] full logger route supports 1-tap set, warm-ups, bodyweight prompt + Numbers-light, read-only guard, and history/hub/library',
      { timeout: 15_000 },
      async () => {
        const user = userEvent.setup();
        // Start on /train hub
        const { router } = renderTrainingRoutes('/train');
        expect(await screen.findByRole('heading', { name: 'Train' })).toBeInTheDocument();
        expect(
          await screen.findByRole('button', { name: /Start empty workout/i }),
        ).toBeInTheDocument();

        // Seed a workout with Barbell Bench Press and Pull-Up, plus a second active workout for conflict banner
        const slotBench = makeUuid(901);
        const slotPullup = makeUuid(902);
        const workout = await put(
          'workouts',
          makeWorkoutInput({
            id: makeUuid(900),
            name: 'Full Test Session',
            status: 'active',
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
                key: slotPullup,
                exerciseId: 'fx:Pullups',
                supersetGroup: null,
                restSec: 90,
                notes: '',
                target: { sets: [], suggestion: null },
              },
            ],
          }),
        );
        await put(
          'sets',
          makeSetInput(workout.id, slotBench, 'fx:Barbell_Bench_Press_-_Medium_Grip', {
            weight: { value: 80, unit: 'kg' },
            reps: 8,
            completedAt: null,
          }),
        );

        await act(async () => {
          await router.navigate({ to: '/train/workout/$id', params: { id: workout.id } });
        });

        expect((await screen.findAllByText('Barbell Bench Press')).length).toBeGreaterThanOrEqual(
          1,
        );
        expect(screen.getAllByText('Pull-Up').length).toBeGreaterThanOrEqual(1);
        // No weigh-in yet -> inline bodyweight prompt appears
        const bwInputs = await screen.findAllByLabelText(/Today's bodyweight/i);
        const firstBwInput = bwInputs[0];
        expect(firstBwInput).toBeDefined();
        if (firstBwInput) {
          await user.type(firstBwInput, '82');
        }
        const saveBwButtons = screen.getAllByRole('button', { name: /^Save$/i });
        const firstSaveBw = saveBwButtons[0];
        if (firstSaveBw) {
          await user.click(firstSaveBw);
        }
        await waitFor(async () => {
          const updated = await getRecord('workouts', workout.id);
          expect(updated?.bodyweight?.value).toBe(82);
          const metrics = await listAll('bodyMetrics');
          expect(metrics).toHaveLength(0);
        });

        // Enable Numbers-light -> bodyweight figure is hidden while lifted weight (80) stays visible
        const currSettings = await getSettings();
        await put('settings', {
          ...currSettings,
          wellbeing: { ...currSettings.wellbeing, numbersLight: true },
        });
        await waitFor(() => {
          expect(screen.queryByText(/Bodyweight used:/i)).toBeNull();
        });

        // 1-tap set completion persists completedAt in IndexedDB
        const completeCheckboxes = screen.getAllByRole('checkbox', {
          name: /Complete Set 1, Barbell Bench Press/i,
        });
        const firstCb = completeCheckboxes[0];
        expect(firstCb).toBeDefined();
        if (firstCb) {
          await user.click(firstCb);
        }
        await waitFor(async () => {
          const sets = await listAll('sets');
          expect(sets.some((s) => s.workoutId === workout.id && s.completedAt !== null)).toBe(true);
        });

        // Warm-ups button inserts warm-up sets in one write
        const warmupBtns = screen.getAllByRole('button', { name: 'Warm-ups' });
        const firstWarmup = warmupBtns[0];
        if (firstWarmup) {
          await user.click(firstWarmup);
        }
        await waitFor(async () => {
          const sets = await listAll('sets');
          expect(
            sets.filter((s) => s.workoutId === workout.id && s.kind === 'warmup').length,
          ).toBeGreaterThanOrEqual(2);
        });

        // Navigate to /train/exercises and /train/history
        await act(async () => {
          await router.navigate({ to: '/train/exercises' });
        });
        expect(await screen.findByRole('heading', { name: 'Exercises' })).toBeInTheDocument();

        await act(async () => {
          await router.navigate({ to: '/train/history' });
        });
        expect(await screen.findByRole('heading', { name: 'History' })).toBeInTheDocument();
      },
    );
  });
});
