/**
 * Integration & component tests for HV-1 (`TR-12` repeat past workout & `TR-13` edit workout times):
 * - Repeat from a completed workout in `WorkoutLoggerPage` and `HistoryPage` (writes expected
 *   active record, keeps warm-ups, honours `readinessPrompt`, navigates to `/train/workout/$id`).
 * - Active-workout guard on both `WorkoutLoggerPage` and `HistoryPage` (`Repeat workout` disabled,
 *   `"Finish or discard the workout in progress first."` text, `Resume workout` link).
 * - Read-only (`v > known`) workout hides `Repeat workout`, `Save as new routine`, and `Edit times`.
 * - `Save as new routine` on a past workout in `WorkoutLoggerPage`.
 * - `WorkoutTimesDialog` for completed and active workouts: live `Duration`, `"Ends the next day"`
 *   hint, inline errors tied via `aria-describedby`, `Save` disabled while invalid, focus return
 *   to `Edit times`, set `completedAt` preserved, and Undo restoring previous `day`, `startedAt`
 *   and `endedAt`.
 */
import {
  cleanup,
  configure,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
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
import { getDb, getRecord, getSettings, listAll, put } from '@/db';
import { ToastRegion } from '@/ui/Toast';
import { HistoryPage } from '../history/HistoryPage';
import { HISTORY_COPY } from '../history/copy';
import { formatLocalDateInput, formatLocalTimeInput } from '../history/workoutTimes';
import { parseHistorySearch } from '../routes';
import {
  makeSetInput,
  makeUuid,
  makeWorkoutInput,
  resetTrainingTestDb,
  SAMPLE_CATALOG,
  seedCatalogExercises,
} from '../test/fixtures';
import { WorkoutLoggerPage } from './WorkoutLoggerPage';

vi.setConfig({ testTimeout: 30_000 });
configure({ asyncUtilTimeout: 8_000 });

function renderTrainingApp(initialPath: string) {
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
      component: () => <div>Train hub</div>,
    }),
    createRoute({
      getParentRoute: () => root,
      path: '/train/history',
      validateSearch: parseHistorySearch,
      component: HistoryPage,
    }),
    createRoute({
      getParentRoute: () => root,
      path: '/train/workout/$id',
      component: WorkoutLoggerPage,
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
  const routeTree = root.addChildren(routes);
  const history = createMemoryHistory({ initialEntries: [initialPath] });
  const router = createRouter({ routeTree, history });
  const view = render(<RouterProvider router={router} />);
  return { ...view, router };
}

describe('HV-1 integration: Repeat workout, active guard, Save routine & WorkoutTimesDialog', () => {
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

  it('repeats a completed workout from WorkoutLoggerPage, preserving warm-ups and navigating to the new active workout', async () => {
    const user = userEvent.setup();
    const pastId = makeUuid(5001);
    const slotKey = makeUuid(5002);
    const startMs = Date.now() - 3 * 3_600_000;
    const endMs = startMs + 45 * 60_000;

    await put(
      'workouts',
      makeWorkoutInput({
        id: pastId,
        day: formatLocalDateInput(startMs),
        startedAt: startMs,
        endedAt: endMs,
        status: 'completed',
        name: 'Bench & Squat',
        notes: 'Past session note',
        exercises: [
          {
            key: slotKey,
            exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
            supersetGroup: null,
            restSec: 150,
            notes: 'Pause 1s on chest',
            target: { sets: [], suggestion: null },
          },
        ],
      }),
    );
    await put(
      'sets',
      makeSetInput(pastId, slotKey, 'fx:Barbell_Bench_Press_-_Medium_Grip', {
        id: makeUuid(5003),
        order: 1000,
        kind: 'warmup',
        weight: { value: 60, unit: 'kg' },
        reps: 8,
        rir: null,
        completedAt: startMs + 5 * 60_000,
      }),
    );
    await put(
      'sets',
      makeSetInput(pastId, slotKey, 'fx:Barbell_Bench_Press_-_Medium_Grip', {
        id: makeUuid(5004),
        order: 2000,
        kind: 'working',
        weight: { value: 85, unit: 'kg' },
        reps: 5,
        rir: 2,
        completedAt: startMs + 10 * 60_000,
      }),
    );

    const { router } = renderTrainingApp(`/train/workout/${pastId}`);

    const repeatBtn = await screen.findByRole('button', { name: HISTORY_COPY.repeatWorkout });
    expect(repeatBtn).not.toBeDisabled();

    await user.click(repeatBtn);

    await waitFor(async () => {
      const workouts = await listAll('workouts');
      expect(workouts).toHaveLength(2);
    });

    const workouts = await listAll('workouts');
    const created = workouts.find((w) => w.id !== pastId);
    expect(created).toBeDefined();
    expect(created?.status).toBe('active');
    expect(created?.endedAt).toBeNull();
    expect(created?.name).toBe('Bench & Squat');
    expect(created?.notes).toBe('');
    expect(created?.exercises[0]?.notes).toBe('Pause 1s on chest');
    expect(created?.exercises[0]?.target.sets).toEqual([
      {
        kind: 'warmup',
        reps: { min: 8, max: 8 },
        load: { value: 60, unit: 'kg' },
        rir: null,
        durationSec: null,
        distance: null,
      },
      {
        kind: 'working',
        reps: { min: 5, max: 5 },
        load: { value: 85, unit: 'kg' },
        rir: 2,
        durationSec: null,
        distance: null,
      },
    ]);

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/train/workout/${created?.id ?? ''}`);
    });
    expect(await screen.findByRole('button', { name: 'Finish' })).toBeInTheDocument();
  });

  it('prompts for readiness when repeating from HistoryPage with readinessPrompt on, and shows the active-workout guard when busy', async () => {
    const user = userEvent.setup();
    const currentSettings = await getSettings();
    await put('settings', {
      ...currentSettings,
      training: { ...currentSettings.training, readinessPrompt: true },
    });

    const pastId = makeUuid(5101);
    const slotKey = makeUuid(5102);
    const startMs = Date.now() - 86_400_000;
    await put(
      'workouts',
      makeWorkoutInput({
        id: pastId,
        day: formatLocalDateInput(startMs),
        startedAt: startMs,
        endedAt: startMs + 3_600_000,
        status: 'completed',
        name: 'Upper A',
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
    await put(
      'sets',
      makeSetInput(pastId, slotKey, 'fx:Barbell_Bench_Press_-_Medium_Grip', {
        id: makeUuid(5103),
        weight: { value: 80, unit: 'kg' },
        reps: 8,
      }),
    );

    const { router } = renderTrainingApp('/train/history');

    const repeatBtn = await screen.findByRole('button', { name: HISTORY_COPY.repeatWorkout });
    await user.click(repeatBtn);

    // Readiness sheet opens with source workout name. Its chunk may show the loading sheet first (Q3-3-11), so wait
    // for the rating buttons before reading the dialog.
    const goodRating = await screen.findByRole('radio', { name: /4.*Good/i });
    const readinessDialog = screen.getByRole('dialog', { name: 'How ready do you feel?' });
    expect(within(readinessDialog).getByText(/Upper A/)).toBeInTheDocument();

    await user.click(goodRating);

    let activeCreatedId = '';
    await waitFor(async () => {
      const all = await listAll('workouts');
      const active = all.find((w) => w.status === 'active');
      expect(active).toBeDefined();
      expect(active?.readiness).toBe(4);
      activeCreatedId = active?.id ?? '';
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/train/workout/${activeCreatedId}`);
    });

    // Navigate back to /train/history while the repeated workout is active -> guard shows
    await router.navigate({ to: '/train/history' });

    const disabledRepeat = await screen.findByRole('button', { name: HISTORY_COPY.repeatWorkout });
    await waitFor(() => {
      expect(disabledRepeat).toBeDisabled();
    });
    expect(screen.getByText(HISTORY_COPY.repeatActiveGuard)).toBeInTheDocument();

    const resumeLink = screen.getByRole('link', { name: HISTORY_COPY.resumeWorkout });
    expect(resumeLink).toHaveAttribute('href', `/train/workout/${activeCreatedId}`);

    // Also check the guard on the past workout's logger page
    await router.navigate({ to: '/train/workout/$id', params: { id: pastId } });
    const loggerRepeat = await screen.findByRole('button', { name: HISTORY_COPY.repeatWorkout });
    await waitFor(() => {
      expect(loggerRepeat).toBeDisabled();
    });
    expect(screen.getByText(HISTORY_COPY.repeatActiveGuard)).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: HISTORY_COPY.resumeWorkout }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/train/workout/${activeCreatedId}`);
    });
  });

  it('saves a past workout as a new routine from WorkoutLoggerPage and hides HV-1 actions on read-only workouts', async () => {
    const user = userEvent.setup();
    const pastId = makeUuid(5201);
    const slotKey = makeUuid(5202);
    const slotDefaultRestKey = makeUuid(5205);
    const startMs = Date.now() - 7_200_000;

    const storedPast = await put(
      'workouts',
      makeWorkoutInput({
        id: pastId,
        day: formatLocalDateInput(startMs),
        startedAt: startMs,
        endedAt: startMs + 2_400_000,
        status: 'completed',
        name: 'Ad-hoc Push',
        exercises: [
          {
            key: slotKey,
            exerciseId: 'fx:Dumbbell_Bench_Press',
            supersetGroup: null,
            restSec: 0,
            notes: '',
            target: { sets: [], suggestion: null },
          },
          {
            key: slotDefaultRestKey,
            exerciseId: 'fx:Barbell_Curl',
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
      makeSetInput(pastId, slotKey, 'fx:Dumbbell_Bench_Press', {
        id: makeUuid(5203),
        weight: { value: 30, unit: 'kg' },
        reps: 10,
      }),
    );
    await put(
      'sets',
      makeSetInput(pastId, slotDefaultRestKey, 'fx:Barbell_Curl', {
        id: makeUuid(5206),
        weight: { value: 25, unit: 'kg' },
        reps: 12,
      }),
    );

    const { router } = renderTrainingApp(`/train/workout/${pastId}`);

    const saveRoutineBtn = await screen.findByRole('button', {
      name: HISTORY_COPY.saveAsNewRoutine,
    });
    await user.click(saveRoutineBtn);

    expect(await screen.findByRole('button', { name: HISTORY_COPY.routineSaved })).toBeDisabled();
    const routines = await listAll('routines');
    expect(routines).toHaveLength(1);
    expect(routines[0]?.name).toBe('Ad-hoc Push');
    expect(routines[0]?.exercises.map((s) => s.restSec)).toEqual([0, null]);

    // Seed a future-version (v: 2) read-only completed workout directly in IndexedDB
    const readOnlyId = makeUuid(5204);
    await getDb().workouts.put({
      ...storedPast,
      id: readOnlyId,
      v: 2,
      name: 'Future Schema Workout',
    });

    await router.navigate({ to: '/train/workout/$id', params: { id: readOnlyId } });
    expect(await screen.findByText(/Update Castiron to edit this/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: HISTORY_COPY.repeatWorkout })).toBeNull();
    expect(screen.queryByRole('button', { name: HISTORY_COPY.saveAsNewRoutine })).toBeNull();
    expect(screen.queryByRole('button', { name: HISTORY_COPY.editTimes })).toBeNull();
  });

  it('edits a completed workout across midnight with live duration, inline aria-describedby errors, focus return, and Undo', async () => {
    const user = userEvent.setup();
    const pastId = makeUuid(5301);
    const slotKey = makeUuid(5302);
    const setId = makeUuid(5303);

    // Original completed workout: 2 days ago, 10:00 -> 10:45 (45 min)
    const nowDate = new Date();
    const origStart = new Date(
      nowDate.getFullYear(),
      nowDate.getMonth(),
      nowDate.getDate() - 2,
      10,
      0,
      0,
      0,
    ).getTime();
    const origEnd = new Date(
      nowDate.getFullYear(),
      nowDate.getMonth(),
      nowDate.getDate() - 2,
      10,
      45,
      0,
      0,
    ).getTime();
    const origDay = formatLocalDateInput(origStart);
    const setCompletedAt = origStart + 15 * 60_000;

    await put(
      'workouts',
      makeWorkoutInput({
        id: pastId,
        day: origDay,
        startedAt: origStart,
        endedAt: origEnd,
        status: 'completed',
        name: 'Late Session',
        exercises: [
          {
            key: slotKey,
            exerciseId: 'fx:Barbell_Squat',
            supersetGroup: null,
            restSec: 180,
            notes: '',
            target: { sets: [], suggestion: null },
          },
        ],
      }),
    );
    await put(
      'sets',
      makeSetInput(pastId, slotKey, 'fx:Barbell_Squat', {
        id: setId,
        completedAt: setCompletedAt,
      }),
    );

    renderTrainingApp(`/train/workout/${pastId}`);

    const editTimesBtn = await screen.findByRole('button', { name: HISTORY_COPY.editTimes });
    await user.click(editTimesBtn);

    await screen.findByRole('dialog', { name: HISTORY_COPY.editTimes });
    expect(screen.getByTestId('workout-times-duration')).toHaveTextContent('45 min');

    // Close via Escape and verify focus returns to the Edit times button
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: HISTORY_COPY.editTimes })).toBeNull();
    });
    await waitFor(() => {
      expect(document.activeElement).toBe(editTimesBtn);
    });

    // Re-open dialog to test validation & overnight save
    await user.click(editTimesBtn);
    await screen.findByRole('dialog', { name: HISTORY_COPY.editTimes });

    const dateInput = screen.getByLabelText(HISTORY_COPY.dateLabel);
    const startInput = screen.getByLabelText(HISTORY_COPY.startTimeLabel);
    const endInput = screen.getByLabelText(HISTORY_COPY.endTimeLabel);
    const saveBtn = screen.getByRole('button', { name: HISTORY_COPY.saveAction });

    // Equal start & end time -> invalid, tied to End time via aria-describedby, Save disabled
    fireEvent.change(startInput, { target: { value: '18:00' } });
    fireEvent.change(endInput, { target: { value: '18:00' } });

    expect(await screen.findByText(HISTORY_COPY.endNotAfterStartError)).toBeInTheDocument();
    expect(endInput).toHaveAttribute('aria-invalid', 'true');
    const describedByIds = (endInput.getAttribute('aria-describedby') ?? '').split(/\s+/);
    const combinedDescribedText = describedByIds
      .map((elId) => (elId ? (document.getElementById(elId)?.textContent ?? '') : ''))
      .join(' ');
    expect(combinedDescribedText).toContain(HISTORY_COPY.endNotAfterStartError);
    expect(saveBtn).toBeDisabled();

    // Set start just before midnight on 3 days ago, end after midnight (23:30 -> 00:25 = 55 min)
    const threeDaysAgo = formatLocalDateInput(
      new Date(
        nowDate.getFullYear(),
        nowDate.getMonth(),
        nowDate.getDate() - 3,
        12,
        0,
        0,
        0,
      ).getTime(),
    );
    fireEvent.change(dateInput, { target: { value: threeDaysAgo } });
    fireEvent.change(startInput, { target: { value: '23:30' } });
    fireEvent.change(endInput, { target: { value: '00:25' } });

    expect(await screen.findByText(HISTORY_COPY.endsNextDayHint)).toBeInTheDocument();
    expect(screen.getByTestId('workout-times-duration')).toHaveTextContent('55 min');
    expect(saveBtn).not.toBeDisabled();

    await user.click(saveBtn);

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: HISTORY_COPY.editTimes })).toBeNull();
    });
    await waitFor(() => {
      expect(document.activeElement).toBe(editTimesBtn);
    });

    const updated = await getRecord('workouts', pastId);
    expect(updated?.day).toBe(threeDaysAgo);
    expect(formatLocalTimeInput(updated?.startedAt ?? 0)).toBe('23:30');
    expect(formatLocalTimeInput(updated?.endedAt ?? 0)).toBe('00:25');

    // Set completedAt stays untouched
    const storedSet = await getRecord('sets', setId);
    expect(storedSet?.completedAt).toBe(setCompletedAt);

    // Undo toast restores previous day, startedAt and endedAt
    const toastRegion = await screen.findByRole('region', { name: 'Notifications' });
    expect(within(toastRegion).getByText(HISTORY_COPY.timesUpdatedToast)).toBeInTheDocument();
    await user.click(within(toastRegion).getByRole('button', { name: HISTORY_COPY.undoAction }));

    await waitFor(async () => {
      const restored = await getRecord('workouts', pastId);
      expect(restored?.day).toBe(origDay);
      expect(restored?.startedAt).toBe(origStart);
      expect(restored?.endedAt).toBe(origEnd);
    });
  });

  it('edits an active workout start time (Start time field only), updates elapsed readout, and supports Undo', async () => {
    const user = userEvent.setup();
    const activeId = makeUuid(5401);

    // Use noon on a fixed past day so subtracting 40 minutes never crosses midnight.
    const refNow = new Date();
    const fixedDay = formatLocalDateInput(
      new Date(
        refNow.getFullYear(),
        refNow.getMonth(),
        refNow.getDate() - 1,
        12,
        0,
        0,
        0,
      ).getTime(),
    );
    const [fy = 2026, fm = 12, fd = 7] = fixedDay.split('-').map(Number);
    const origStart = new Date(fy, fm - 1, fd, 14, 30, 0, 0).getTime();

    await put(
      'workouts',
      makeWorkoutInput({
        id: activeId,
        day: fixedDay,
        startedAt: origStart,
        endedAt: null,
        status: 'active',
        name: 'Active Lift',
      }),
    );

    renderTrainingApp(`/train/workout/${activeId}`);

    const editTimesBtn = await screen.findByRole('button', { name: HISTORY_COPY.editTimes });
    await user.click(editTimesBtn);

    await screen.findByRole('dialog', { name: HISTORY_COPY.editTimes });
    // Active workout shows Start time only (no Date, no End time)
    expect(screen.queryByLabelText(HISTORY_COPY.dateLabel)).toBeNull();
    expect(screen.queryByLabelText(HISTORY_COPY.endTimeLabel)).toBeNull();

    const startInput = screen.getByLabelText(HISTORY_COPY.startTimeLabel);
    expect(startInput).toHaveValue('14:30');

    fireEvent.change(startInput, { target: { value: '13:15' } });
    await user.click(screen.getByRole('button', { name: HISTORY_COPY.saveAction }));

    await waitFor(async () => {
      const updated = await getRecord('workouts', activeId);
      expect(updated?.endedAt).toBeNull();
      expect(updated?.day).toBe(fixedDay);
      expect(formatLocalTimeInput(updated?.startedAt ?? 0)).toBe('13:15');
    });

    await user.click(await screen.findByRole('button', { name: HISTORY_COPY.undoAction }));
    await waitFor(async () => {
      const restored = await getRecord('workouts', activeId);
      expect(restored?.startedAt).toBe(origStart);
      expect(restored?.endedAt).toBeNull();
    });
  });

  it('shows inline future-start, future-end, and cleared-field errors in WorkoutTimesDialog and keeps Save disabled', async () => {
    const user = userEvent.setup();
    const pastId = makeUuid(5501);
    const refNow = new Date();
    const todayStr = formatLocalDateInput(refNow.getTime());
    const tomorrowDate = new Date(
      refNow.getFullYear(),
      refNow.getMonth(),
      refNow.getDate() + 1,
      12,
      0,
      0,
      0,
    );
    const tomorrowStr = formatLocalDateInput(tomorrowDate.getTime());
    const origStart = new Date(
      refNow.getFullYear(),
      refNow.getMonth(),
      refNow.getDate() - 1,
      10,
      0,
      0,
      0,
    ).getTime();
    const origEnd = origStart + 3_600_000;

    await put(
      'workouts',
      makeWorkoutInput({
        id: pastId,
        day: formatLocalDateInput(origStart),
        startedAt: origStart,
        endedAt: origEnd,
        status: 'completed',
        name: 'Validation Check',
      }),
    );

    renderTrainingApp(`/train/workout/${pastId}`);

    await user.click(await screen.findByRole('button', { name: HISTORY_COPY.editTimes }));
    await screen.findByRole('dialog', { name: HISTORY_COPY.editTimes });

    const dateInput = screen.getByLabelText(HISTORY_COPY.dateLabel);
    const startInput = screen.getByLabelText(HISTORY_COPY.startTimeLabel);
    const endInput = screen.getByLabelText(HISTORY_COPY.endTimeLabel);
    const saveBtn = screen.getByRole('button', { name: HISTORY_COPY.saveAction });

    // Future date -> start is in the future
    fireEvent.change(dateInput, { target: { value: tomorrowStr } });
    expect(await screen.findByText(HISTORY_COPY.startInFutureError)).toBeInTheDocument();
    expect(startInput).toHaveAttribute('aria-invalid', 'true');
    expect(saveBtn).toBeDisabled();

    // Start late tonight (before now? Use yesterday at 23:55 -> end tomorrow via overnight if today is late, or today start before now + end at 23:59 when before 23:58)
    // Deterministic future-end check: set date = today, start = 00:00, end = 23:59 (unless it is currently 23:58..23:59, in which case use overnight into tomorrow!)
    const isNearMidnight = refNow.getHours() === 23 && refNow.getMinutes() >= 58;
    if (isNearMidnight) {
      fireEvent.change(dateInput, { target: { value: todayStr } });
      fireEvent.change(startInput, { target: { value: '23:00' } });
      fireEvent.change(endInput, { target: { value: '02:00' } });
    } else {
      fireEvent.change(dateInput, { target: { value: todayStr } });
      fireEvent.change(startInput, { target: { value: '00:00' } });
      fireEvent.change(endInput, { target: { value: '23:59' } });
    }
    expect(await screen.findByText(HISTORY_COPY.endInFutureError)).toBeInTheDocument();
    expect(endInput).toHaveAttribute('aria-invalid', 'true');
    expect(saveBtn).toBeDisabled();

    // Cleared date field never saves to IndexedDB
    fireEvent.change(dateInput, { target: { value: '' } });
    expect(await screen.findByText(HISTORY_COPY.invalidDateError)).toBeInTheDocument();
    expect(saveBtn).toBeDisabled();

    const unchanged = await getRecord('workouts', pastId);
    expect(unchanged?.startedAt).toBe(origStart);
    expect(unchanged?.endedAt).toBe(origEnd);
  });
});
