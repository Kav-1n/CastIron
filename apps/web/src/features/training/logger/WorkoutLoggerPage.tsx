/**
 * Workout Logger & Past Workout View/Edit (`/train/workout/$id`, PRD TR-3 through TR-9, PG-6, PG-8).
 *
 * Handles both `status: 'active'` and `status: 'completed'` workouts on the same route.
 * Unknown, deleted, or `discarded` workout IDs render an accessible not-found state.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { Check, ChevronLeft, Clock, Minimize2, Plus, RotateCcw, Trash2 } from 'lucide-react';
import {
  NOTE_MAX,
  WORKOUT_EXERCISES_MAX,
  type MassUnit,
  type Measure,
  type TableRecord,
  type WorkoutExercise,
} from '@castiron/core/schema';
import { parseDecimal } from '@castiron/core/text';
import { lbToKg } from '@castiron/core/units';
import {
  getRecord,
  getSettings,
  isReadOnlyRecord,
  listByIndex,
  put,
  useCatalogStatus,
  useRecord,
  useSettings,
  type PutInput,
} from '@/db';
import { formatDayHeading, formatRelativeDay } from '@/lib/dates';
import { useCurrentDay } from '@/lib/useCurrentDay';
import { formatMass, formatMeasureMass, formatNumber } from '@/lib/format';
import { Banner, ReadOnlyGuard } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { AlertDialog, Sheet } from '@/ui/Dialog';
import { useBackTarget, useNavPrevious } from '@/ui/PageHeader';
import { safeBackHref } from './backHref';
import { EmptyState, LoadingSkeleton } from '@/ui/Feedback';
import { SplitPane } from '@/ui/SplitPane';
import { TextAreaField, TextField } from '@/ui/TextField';
import { pushToast } from '@/ui/Toast';
import {
  deleteWorkoutAndSets,
  discardWorkout,
  finishActiveWorkout,
  removeWorkoutExercise,
  replaceWorkoutExercise,
  workoutToPutInput,
  type FinishActiveWorkoutResult,
} from '../actions';
import { MuscleMap } from '../components/MuscleMap';
import { TRAINING_COPY } from '../copy';
import { ExerciseHistoryPanel } from '../hosts';
import {
  humanizeExerciseId,
  resolveExerciseIncrement,
  useActiveWorkouts,
  useAllExercises,
  useExercisePrefsMap,
  useLatestTrendWeight,
  useRecentExerciseIds,
  useWorkoutSets,
  type ExerciseRecord,
} from '../data';
import { checkWorkoutSize } from '../sizeGuards';
import { advanceProgramOnWorkoutFinish } from '../programs/actions';
import { DELOAD_COPY, PROGRAM_COPY, READINESS_COPY } from '../progression/copy';
import { applyDeloadToWorkoutSlots } from '../progression/deload';
import { LoggerDeloadBanner } from '../progression/DeloadBanner';
import { useReadinessStart } from '../progression/useReadinessStart';
import { HISTORY_COPY } from '../history/copy';
import { repeatWorkout } from '../history/repeat';
import { ShareSummaryButton } from '../share/ShareSummaryButton';
import { AddExerciseSheet } from './AddExerciseSheet';
import { subscribeTrainingCommands } from './commands';
import { LOGGER_COPY } from './copy';
import {
  ExerciseSlotCard,
  type DisplaySetRow,
  type SlotKeypadController,
} from './ExerciseSlotCard';
import { FinishSummarySheet } from './FinishSummarySheet';
import { WorkoutKpiStrip } from './WorkoutKpiStrip';
import { computeWorkoutKpiTotals } from './workoutKpis';
import { WorkoutNameField } from './WorkoutNameField';
import { PlateCalculatorSheet } from './PlateCalculatorSheet';
import {
  evaluateSupersetStep,
  resolveRestDurationSec,
  startRestTimer,
  unlockRestAudio,
} from './restTimer';
import { canSaveWorkoutAsRoutine, saveWorkoutAsRoutine } from './saveAsRoutine';
import { kindLabel, type EditableCellField, type SetRowValues } from './SetRow';
import { useWorkoutWakeLock } from './wakeLock';
import { formatPadNumber, getDecimalSeparator, WorkoutNumberPad } from './WorkoutNumberPad';
import { WorkoutTimesDialog, type WorkoutTimesPatch } from './WorkoutTimesDialog';

function useIsCoarsePointer(): boolean {
  const [coarse, setCoarse] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)').matches
      : false,
  );
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia('(pointer: coarse)');
    const onChange = () => {
      setCoarse(mql.matches);
    };
    mql.addEventListener('change', onChange);
    return () => {
      mql.removeEventListener('change', onChange);
    };
  }, []);
  return coarse;
}

function nextSupersetLetter(exercises: readonly WorkoutExercise[]): string {
  const used = new Set(exercises.map((s) => s.supersetGroup).filter(Boolean));
  for (let code = 65; code <= 90; code += 1) {
    const ch = String.fromCharCode(code);
    if (!used.has(ch)) return ch;
  }
  return `S${String(used.size + 1)}`;
}

/**
 * Pure draft state for the docked WorkoutNumberPad (B6a fix round, item 1).
 * Never captures a `DisplaySetRow` snapshot or write closures: commits look up the live
 * row by `rowId` / `rowOrder` through the slot's `SlotKeypadController` at commit time.
 */
interface KeypadSession {
  readonly slotKey: string;
  readonly rowId: string;
  readonly rowOrder: number;
  readonly workingIndex: number;
  /** "Set 2", "Warm-up set", ...: the pad's summary names the set being typed into (Q3-3-2). */
  readonly setLabel: string;
  readonly field: EditableCellField;
  readonly opener: HTMLElement | null;
  readonly rawText: string;
  readonly dirty: boolean;
  readonly unit: MassUnit;
  readonly optimisticValues?: Partial<SetRowValues>;
}

export interface WorkoutLoggerPageProps {
  readonly locale?: string;
}

function formatFieldForKeypad(
  values: SetRowValues,
  field: EditableCellField,
  effortMode: 'rir' | 'rpe' | 'off',
  locale?: string,
): string {
  if (field === 'weight') {
    return values.weight !== null ? formatPadNumber(values.weight.value, 2, locale) : '';
  }
  if (field === 'reps') {
    return values.reps !== null ? formatPadNumber(values.reps, 0, locale) : '';
  }
  if (field === 'effort') {
    const val = effortMode === 'rpe' ? values.rpe : values.rir;
    return val !== null ? formatPadNumber(val, 1, locale) : '';
  }
  return '';
}

export function WorkoutLoggerPage(props?: WorkoutLoggerPageProps) {
  const locale = props?.locale;
  const decimalSeparator = getDecimalSeparator(locale);
  const rawParams: unknown = useParams({ strict: false });
  const id =
    typeof rawParams === 'object' &&
    rawParams !== null &&
    'id' in rawParams &&
    typeof rawParams.id === 'string'
      ? rawParams.id
      : undefined;
  const navigate = useNavigate();
  const settings = useSettings();
  const workout = useRecord('workouts', id ?? null);
  const workoutRoutine = useRecord('routines', workout?.routineId ?? null);
  const storedSets = useWorkoutSets(id ?? null);
  const activeWorkouts = useActiveWorkouts();
  const { byId: exercisesById, loading: exercisesLoading } = useAllExercises();
  const catalogStatus = useCatalogStatus();
  const isCatalogLoading = exercisesLoading || catalogStatus.status === 'loading';
  const prefsMap = useExercisePrefsMap();
  const recentIds = useRecentExerciseIds(6);
  const latestTrend = useLatestTrendWeight();
  const isCoarsePointer = useIsCoarsePointer();

  // Live slot controllers (keyed by slot.key) for draft keypad commits and palette commands.
  const slotControllersRef = useRef<Map<string, SlotKeypadController>>(new Map());
  const registerSlotController = useCallback(
    (slotKey: string, controller: SlotKeypadController | null) => {
      if (controller === null) {
        slotControllersRef.current.delete(slotKey);
      } else {
        slotControllersRef.current.set(slotKey, controller);
      }
    },
    [],
  );

  // Finish summary state sits here because it decides the layout below.
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [finishedSnapshot, setFinishedSnapshot] = useState<TableRecord<'workouts'> | null>(null);
  // While the finish summary is open over the workout it just finished, the page behind it keeps
  // the active layout (name, unit, Finish, the same cards): switching to the finished layout under
  // the opening sheet moved the whole page (K40, CLS 0.64) and widened it at 200% text (K41).
  // Closing the sheet navigates away, so the finished layout never shows in this flow (Q3-3-15).
  // The same holds while Finish is saving: the live query can report the completed status a
  // render before the snapshot is set, which flashed the finished header for one frame.
  const finishingWorkoutIdRef = useRef<string | null>(null);
  const [finishingWorkoutId, setFinishingWorkoutId] = useState<string | null>(null);
  const finishing = finishingWorkoutId === id;
  const snapshotIsThisWorkout = finishedSnapshot !== null && finishedSnapshot.id === workout?.id;
  const keepActiveLayout =
    (summaryOpen && snapshotIsThisWorkout) ||
    (workout != null && finishingWorkoutId === workout.id && !snapshotIsThisWorkout);
  const isActive = workout?.status === 'active' || keepActiveLayout;
  const readOnly = workout != null && isReadOnlyRecord('workouts', workout);

  // Back (NAV-B P3/P7): the previous in-app page when there is one. Without it, an active workout minimizes to Train
  // and a past workout goes to History, with the filters it was opened from (`from`, validated as a History path).
  const rawSearch: unknown = useSearch({ strict: false });
  const historyFrom = safeBackHref(
    typeof rawSearch === 'object' && rawSearch !== null
      ? (rawSearch as { readonly from?: unknown }).from
      : undefined,
    '/train/history',
  );
  const historyFallback = historyFrom ?? '/train/history';
  const backTarget = useBackTarget(
    isActive ? { to: '/train', label: 'Train' } : { to: historyFallback, label: 'History' },
  );
  const { previous: navPrevious, back: navBack } = useNavPrevious();
  const wakeLockHeld = useWorkoutWakeLock(isActive && settings.training.wakeLock);
  const currentDay = useCurrentDay();

  const [nameDraft, setNameDraft] = useState('');
  const [notesDraft, setNotesDraft] = useState('');
  const [focusedSlotKey, setFocusedSlotKey] = useState<string | null>(null);
  const [writeError, setWriteError] = useState<string | null>(null);
  const [sizeWarning, setSizeWarning] = useState<string | null>(null);

  // Add / Replace exercise sheet state (fitsOnly remembered in memory for this workout, starts ON).
  const [sheetState, setSheetState] = useState<{
    readonly open: boolean;
    readonly mode: 'add' | 'replace';
    readonly replaceSlotKey: string | null;
    readonly opener: HTMLElement | null;
  }>({ open: false, mode: 'add', replaceSlotKey: null, opener: null });
  const [fitsOnlyInWorkout, setFitsOnlyInWorkout] = useState(true);

  // Plate calculator sheet state.
  // Exercise history sheet, opened from a card's menu or name at any width (Q3-3-5).
  const [historyState, setHistoryState] = useState<{
    readonly open: boolean;
    readonly exerciseId: string;
    readonly exerciseName: string;
    readonly opener: HTMLElement | null;
  }>({ open: false, exerciseId: '', exerciseName: '', opener: null });
  const [plateState, setPlateState] = useState<{
    readonly open: boolean;
    readonly exerciseName: string;
    readonly target: Measure<MassUnit>;
    readonly barId: string | null;
    readonly loadType: 'barbell' | 'plateLoaded';
    readonly onApply?: (w: Measure<MassUnit>) => void;
  }>({
    open: false,
    exerciseName: '',
    target: { value: 60, unit: 'kg' },
    barId: null,
    loadType: 'barbell',
  });

  // Mobile WorkoutNumberPad state.
  const [keypad, setKeypad] = useState<KeypadSession | null>(null);
  // The docked pad's measured height (0 while closed): reserved under the set list (Q3-3-2).
  const [keypadHeight, setKeypadHeight] = useState(0);
  const headerRef = useRef<HTMLElement | null>(null);
  // The route keeps this page mounted when only the workout id changes (Back from one workout to another): the pad
  // belongs to the workout it was opened on, so it closes (NAV-B m-3).
  const [keypadWorkoutId, setKeypadWorkoutId] = useState(id);
  if (keypadWorkoutId !== id) {
    setKeypadWorkoutId(id);
    setKeypad(null);
    setKeypadHeight(0);
  }
  // The shell makes the tab bar inert while the pad is open, so a tap at the pad's edge never switches tabs and Tab
  // never leaves the pad for the tab bar (NAV-B P7). Only while the pad is drawn: not on the loading, not-found or
  // discarded states, which have no pad.
  const numpadOpen = keypad !== null && workout != null && workout.status !== 'discarded';
  useEffect(() => {
    if (!numpadOpen) return undefined;
    document.documentElement.dataset.numpadOpen = 'true';
    return () => {
      delete document.documentElement.dataset.numpadOpen;
    };
  }, [numpadOpen]);

  // Finish summary, discard, delete, repeat/routine, and times dialogs.
  const repeatGuardId = useId();
  // Undone planned sets at the moment Finish was tapped: opens the finish guard (Q3-3-4). `opener` is the
  // Finish button, so Keep training returns focus to it (K24: explicit openers over activeElement).
  const [finishGuard, setFinishGuard] = useState<{
    readonly done: number;
    readonly total: number;
    readonly opener: HTMLElement | null;
  } | null>(null);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [timesDialogState, setTimesDialogState] = useState<{
    readonly open: boolean;
    readonly opener?: HTMLElement | undefined;
  }>({ open: false });
  const repeatingRef = useRef(false);
  const [repeating, setRepeating] = useState(false);
  const { startWithReadiness, promptElement: readinessPrompt } = useReadinessStart({
    isBusy: repeating,
  });
  const [savingRoutine, setSavingRoutine] = useState(false);
  const [savedRoutineWorkoutId, setSavedRoutineWorkoutId] = useState<string | null>(null);

  // Inline bodyweight prompt draft (stored ONLY in workouts.bodyweight).
  const [bwInputText, setBwInputText] = useState('');
  const [bwInputError, setBwInputError] = useState<string | null>(null);

  // Drag reorder source index.
  const dragIndexRef = useRef<number | null>(null);

  const workoutSyncKey = workout
    ? `${workout.id}:${workout.name}:${workout.notes}:${String(workout.exercises.length)}`
    : 'none';
  const [prevWorkoutSyncKey, setPrevWorkoutSyncKey] = useState(workoutSyncKey);
  if (prevWorkoutSyncKey !== workoutSyncKey) {
    setPrevWorkoutSyncKey(workoutSyncKey);
    if (workout) {
      setNameDraft(workout.name);
      setNotesDraft(workout.notes);
      setFocusedSlotKey((prev) =>
        prev && workout.exercises.some((s) => s.key === prev)
          ? prev
          : (workout.exercises[0]?.key ?? null),
      );
    }
  }

  // Working rows per card, for the KPI strip's "done / planned" count (UI-refresh B4).
  const [workingRowCounts, setWorkingRowCounts] = useState<ReadonlyMap<string, number>>(
    () => new Map(),
  );
  const handleWorkingRowCount = useCallback((slotKey: string, count: number | null) => {
    setWorkingRowCounts((prev) => {
      if (count === null ? !prev.has(slotKey) : prev.get(slotKey) === count) return prev;
      const next = new Map(prev);
      if (count === null) next.delete(slotKey);
      else next.set(slotKey, count);
      return next;
    });
  }, []);

  const handleWriteError = useCallback((err: unknown) => {
    setWriteError(
      err instanceof Error && err.message ? err.message : TRAINING_COPY.writeFailedBody,
    );
  }, []);

  const updateWorkout = useCallback(
    async (mutate: (base: PutInput<'workouts'>) => PutInput<'workouts'>): Promise<boolean> => {
      if (!workout || readOnly) return false;
      const candidate = mutate(workoutToPutInput(workout));
      const check = checkWorkoutSize(candidate);
      if (!check.ok) {
        setSizeWarning(check.reason);
        return false;
      }
      setSizeWarning(null);
      try {
        await put('workouts', candidate);
        setWriteError(null);
        return true;
      } catch (err) {
        handleWriteError(err);
        return false;
      }
    },
    [handleWriteError, readOnly, workout],
  );

  // Pre-check whether another exercise slot can be added (K17 size guard).
  const canAddExerciseCheck = useMemo(() => {
    if (!workout) return { ok: true, bytes: 0 } as const;
    if (workout.exercises.length >= WORKOUT_EXERCISES_MAX) {
      return { ok: false, bytes: 0, reason: TRAINING_COPY.maxWorkoutExercises } as const;
    }
    const probeSlot: WorkoutExercise = {
      key: 'ffffffff-ffff-4fff-bfff-ffffffffffff',
      exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
      supersetGroup: null,
      restSec: null,
      notes: '',
      target: { sets: [], suggestion: null },
    };
    return checkWorkoutSize({
      ...workoutToPutInput(workout),
      exercises: [...workout.exercises, probeSlot],
    });
  }, [workout]);

  const massUnit = settings.units.mass;
  const distanceUnit = settings.units.length === 'in' ? 'mi' : 'km';

  const setsBySlotKey = useMemo(() => {
    const map = new Map<string, TableRecord<'sets'>[]>();
    for (const s of storedSets ?? []) {
      if (s.deleted) continue;
      const list = map.get(s.exerciseKey);
      if (list === undefined) map.set(s.exerciseKey, [s]);
      else list.push(s);
    }
    return map;
  }, [storedSets]);

  const focusedSlot = useMemo(
    () => workout?.exercises.find((s) => s.key === focusedSlotKey) ?? workout?.exercises[0] ?? null,
    [focusedSlotKey, workout],
  );

  const focusedExercise = focusedSlot ? (exercisesById.get(focusedSlot.exerciseId) ?? null) : null;
  const focusedPref = focusedSlot ? (prefsMap.get(focusedSlot.exerciseId) ?? null) : null;

  // Handle `/train/workout` scoped commands (`a`, `p`, `Mod+Enter`); `skip-rest` lives in ActiveWorkoutSlot.
  useEffect(() => {
    return subscribeTrainingCommands((action) => {
      if (!workout || readOnly) return;
      if (action === 'add-exercise') {
        if (canAddExerciseCheck.ok) {
          setSheetState({ open: true, mode: 'add', replaceSlotKey: null, opener: null });
        }
      } else if (action === 'open-plates') {
        if (
          focusedSlot &&
          focusedExercise &&
          (focusedExercise.loadType === 'barbell' || focusedExercise.loadType === 'plateLoaded')
        ) {
          const slotSets = setsBySlotKey.get(focusedSlot.key) ?? [];
          const w = slotSets.find((s) => s.weight !== null)?.weight ?? {
            value: massUnit === 'kg' ? 60 : 135,
            unit: massUnit,
          };
          setPlateState({
            open: true,
            exerciseName: focusedExercise.name,
            target: w,
            barId: focusedPref?.barId ?? null,
            loadType: focusedExercise.loadType,
          });
        } else {
          pushToast({
            variant: 'neutral',
            message: 'Plates are for barbell and plate-loaded exercises',
          });
        }
      } else if (action === 'complete-set') {
        if (focusedSlot) {
          void slotControllersRef.current.get(focusedSlot.key)?.completeFirstUnchecked();
        }
      }
    });
  }, [
    canAddExerciseCheck.ok,
    focusedExercise,
    focusedPref?.barId,
    focusedSlot,
    massUnit,
    readOnly,
    setsBySlotKey,
    workout,
  ]);

  // Set completion callback: synchronously unlocks Web Audio, starts rest timer per superset rule,
  // and moves focus to the next exercise in a superset round.
  const handleSetCompleted = useCallback(
    (slotKey: string, exercise: ExerciseRecord | null, completed: boolean) => {
      if (!completed || !workout || workout.status !== 'active') return;
      if (settings.training.sound) {
        unlockRestAudio();
      }
      const step = evaluateSupersetStep(workout.exercises, slotKey);
      if (step.shouldStartRest && settings.training.autoStartRest) {
        const slot = workout.exercises.find((s) => s.key === slotKey);
        const pref = slot ? prefsMap.get(slot.exerciseId) : undefined;
        const durationSec = resolveRestDurationSec({
          restClass: exercise?.restClass ?? 'compound',
          slotRestSec: slot?.restSec ?? null,
          prefRestSec: pref?.restSec ?? null,
          restDefaults: settings.restDefaults,
        });
        void startRestTimer({
          workoutId: workout.id,
          exerciseKey: slotKey,
          durationSec,
        });
      }
      // Move keyboard & VoiceOver focus to the next exercise in the superset round (TR-5).
      if (step.nextSlotInRoundKey && step.nextSlotInRoundKey !== slotKey) {
        setFocusedSlotKey(step.nextSlotInRoundKey);
        window.requestAnimationFrame(() => {
          const nextCard = document.querySelector<HTMLElement>(
            `[data-slot-key="${step.nextSlotInRoundKey}"]`,
          );
          const nextUnchecked = nextCard?.querySelector<HTMLElement>(
            '[data-ui="set-row"][data-completed="false"] input, [data-ui="set-row"][data-completed="false"] button[data-cell-field]',
          );
          nextUnchecked?.focus();
        });
      }
    },
    [
      prefsMap,
      settings.restDefaults,
      settings.training.autoStartRest,
      settings.training.sound,
      workout,
    ],
  );

  // Keep the row being edited in view between the sticky header and the docked pad (Q3-3-2):
  // runs when the pad opens, moves to another cell or row, or changes height.
  const keypadRowId = keypad?.rowId;
  const keypadField = keypad?.field;
  const keypadOpener = keypad?.opener ?? null;
  useLayoutEffect(() => {
    if (keypadRowId === undefined || keypadHeight <= 0) return;
    const row =
      (keypadOpener?.isConnected
        ? keypadOpener.closest<HTMLElement>('[data-ui="set-row"]')
        : null) ??
      document.querySelector<HTMLElement>(
        `[data-ui="set-row"][data-row-id="${CSS.escape(keypadRowId)}"]`,
      );
    if (!row || typeof window.scrollBy !== 'function') return;
    const gap = 12;
    const rect = row.getBoundingClientRect();
    const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
    const padTop = viewportHeight - keypadHeight;
    const headerBottom = headerRef.current?.getBoundingClientRect().bottom ?? 0;
    let delta = 0;
    if (rect.bottom > padTop - gap) delta = rect.bottom - (padTop - gap);
    else if (rect.top < headerBottom + gap) delta = rect.top - (headerBottom + gap);
    if (Math.abs(delta) < 1) return;
    const reduceMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollBy({ top: delta, behavior: reduceMotion ? 'auto' : 'smooth' });
  }, [keypadRowId, keypadField, keypadOpener, keypadHeight]);

  // Loading & not-found states.
  if (workout === undefined || storedSets === undefined) {
    return (
      <div className="flex flex-col gap-4 p-4 lg:p-6">
        <LoadingSkeleton className="h-14 w-full" label="Loading workout" />
        <LoadingSkeleton className="h-48 w-full" label="Loading exercises" />
      </div>
    );
  }

  if (workout === null || workout.status === 'discarded') {
    return (
      <div className="mx-auto max-w-2xl p-4 lg:p-6">
        {/* The whole page: its title is the page's h1 on phone and desktop (Q4-BUG-1). */}
        <EmptyState
          headingLevel={1}
          title="Workout not found"
          description="This workout doesn't exist or was removed."
          action={
            <Link
              to="/train"
              data-ui="control"
              className="inline-flex min-h-[44px] items-center rounded-[8px] bg-accent px-4 text-[length:var(--text-base)] font-semibold text-fg-on-accent no-underline hover:bg-accent-hover"
            >
              Back to Train
            </Link>
          }
        />
      </div>
    );
  }

  const otherActiveWorkouts = (activeWorkouts ?? []).filter((w) => w.id !== workout.id);
  const activeBlockingWorkout = otherActiveWorkouts[0] ?? null;
  const isRepeatBlocked =
    repeating || activeWorkouts === undefined || activeBlockingWorkout !== null;
  // Each other workout is handled on its own: one failure is reported by name and does not stop the rest, and the
  // success toast shows only when nothing failed.
  const handleFinishOthers = async () => {
    let failed = false;
    for (const other of otherActiveWorkouts) {
      try {
        const res = await finishActiveWorkout(other.id);
        if (res.finishedNow && res.workout) {
          const otherSets = await listByIndex('sets', 'workoutId', { equals: other.id });
          try {
            await advanceProgramOnWorkoutFinish(res.workout, otherSets);
          } catch (err) {
            failed = true;
            pushToast({
              variant: 'error',
              message: PROGRAM_COPY.programProgressUpdateFailed(
                err instanceof Error ? err.message : undefined,
              ),
            });
          }
        }
      } catch (err) {
        failed = true;
        handleWriteError(err);
        pushToast({
          variant: 'error',
          message: LOGGER_COPY.finishOtherFailed(other.name.trim() || LOGGER_COPY.unnamedWorkout),
        });
      }
    }
    if (!failed) {
      setWriteError(null);
      pushToast({ variant: 'success', message: LOGGER_COPY.finishedOtherWorkout });
    }
  };

  const handleDiscardOthers = async () => {
    let failed = false;
    for (const other of otherActiveWorkouts) {
      try {
        await discardWorkout(other);
      } catch (err) {
        failed = true;
        handleWriteError(err);
        pushToast({
          variant: 'error',
          message: LOGGER_COPY.discardOtherFailed(other.name.trim() || LOGGER_COPY.unnamedWorkout),
        });
      }
    }
    if (!failed) {
      setWriteError(null);
      pushToast({ variant: 'neutral', message: LOGGER_COPY.discardedOtherWorkout });
    }
  };

  const routineSaved = savedRoutineWorkoutId === workout.id;
  const routineCheck = !isActive ? canSaveWorkoutAsRoutine(workout, storedSets) : null;

  const hasBodyweightExercise = workout.exercises.some(
    (slot) => exercisesById.get(slot.exerciseId)?.loadType === 'bodyweight',
  );

  const handleAddExercise = async (exercise: ExerciseRecord) => {
    const newSlot: WorkoutExercise = {
      key: crypto.randomUUID(),
      exerciseId: exercise.id,
      supersetGroup: null,
      restSec: null,
      notes: '',
      target: { sets: [], suggestion: null },
    };
    const ok = await updateWorkout((base) => ({
      ...base,
      exercises: [...base.exercises, newSlot],
    }));
    if (ok) {
      setFocusedSlotKey(newSlot.key);
    }
  };

  const handleReplaceExercise = async (slotKey: string, nextExercise: ExerciseRecord) => {
    const slotSets = setsBySlotKey.get(slotKey) ?? [];
    try {
      await replaceWorkoutExercise(workout, slotKey, nextExercise.id, slotSets);
      setWriteError(null);
      setSizeWarning(null);
      pushToast({ variant: 'success', message: `Replaced with ${nextExercise.name}` });
    } catch (err) {
      handleWriteError(err);
    }
  };

  const handleMoveSlot = async (fromIndex: number, toIndex: number) => {
    if (toIndex < 0 || toIndex >= workout.exercises.length || fromIndex === toIndex) return;
    await updateWorkout((base) => {
      const next = [...base.exercises];
      const [moved] = next.splice(fromIndex, 1);
      if (moved) next.splice(toIndex, 0, moved);
      return { ...base, exercises: next };
    });
  };

  const handleToggleSuperset = async (slotIndex: number) => {
    const slot = workout.exercises[slotIndex];
    if (!slot) return;
    if (slot.supersetGroup !== null) {
      // Remove this slot from its superset; if only 1 slot remains in that group, clear it too.
      const oldGroup = slot.supersetGroup;
      await updateWorkout((base) => {
        const remainingInGroup = base.exercises.filter(
          (s) => s.key !== slot.key && s.supersetGroup === oldGroup,
        );
        return {
          ...base,
          exercises: base.exercises.map((s) => {
            if (s.key === slot.key) return { ...s, supersetGroup: null };
            if (remainingInGroup.length <= 1 && s.supersetGroup === oldGroup) {
              return { ...s, supersetGroup: null };
            }
            return s;
          }),
        };
      });
      return;
    }

    // Group with the next exercise (or previous if last).
    const partnerIndex = slotIndex + 1 < workout.exercises.length ? slotIndex + 1 : slotIndex - 1;
    const partner = workout.exercises[partnerIndex];
    if (!partner) {
      pushToast({ variant: 'neutral', message: 'Add another exercise to create a superset.' });
      return;
    }
    const groupLabel = partner.supersetGroup ?? nextSupersetLetter(workout.exercises);
    await updateWorkout((base) => ({
      ...base,
      exercises: base.exercises.map((s) =>
        s.key === slot.key || s.key === partner.key ? { ...s, supersetGroup: groupLabel } : s,
      ),
    }));
  };

  const handleRemoveSlot = async (slot: WorkoutExercise) => {
    const slotSets = setsBySlotKey.get(slot.key) ?? [];
    const exName = exercisesById.get(slot.exerciseId)?.name ?? 'Exercise';
    try {
      const { undo } = await removeWorkoutExercise(workout, slot.key, slotSets);
      pushToast({
        variant: 'undo',
        message: `Removed ${exName}`,
        action: {
          label: 'Undo',
          onAction: async () => {
            await undo();
          },
        },
      });
    } catch (err) {
      handleWriteError(err);
    }
  };

  const handleFinish = async () => {
    if (finishingWorkoutIdRef.current === workout.id) return;
    finishingWorkoutIdRef.current = workout.id;
    setFinishingWorkoutId(workout.id);
    let result: FinishActiveWorkoutResult;
    try {
      result = await finishActiveWorkout(workout.id);
    } catch (err) {
      if (finishingWorkoutIdRef.current === workout.id) {
        finishingWorkoutIdRef.current = null;
      }
      setFinishingWorkoutId((prev) => (prev === workout.id ? null : prev));
      handleWriteError(err);
      return;
    }
    const completed = result.workout ?? workout;
    setFinishedSnapshot(completed);
    setSummaryOpen(true);
    if (result.finishedNow) {
      try {
        await advanceProgramOnWorkoutFinish(completed, storedSets);
      } catch (err) {
        pushToast({
          variant: 'error',
          message: PROGRAM_COPY.programProgressUpdateFailed(
            err instanceof Error ? err.message : undefined,
          ),
        });
      }
    }
  };

  // Finish stays one tap for a fully logged workout; with planned working sets still undone it
  // asks first, naming how many, because finishing cannot be undone from the logger (Q3-3-4).
  const requestFinish = (opener: HTMLElement | null) => {
    if (finishingWorkoutIdRef.current === workout.id) return;
    const done = computeWorkoutKpiTotals({
      workout,
      sets: storedSets,
      exercisesById,
      weightMetrics: [],
    }).workingSetsDone;
    const total = Math.max(plannedWorkingSets, done);
    if (done < total) {
      setFinishGuard({ done, total, opener });
      return;
    }
    void handleFinish();
  };

  const handleDiscardConfirmed = async () => {
    setDiscardOpen(false);
    const workoutName = workout.name || 'Workout';
    try {
      const { undo } = await discardWorkout(workout);
      pushToast({
        variant: 'undo',
        message: `Discarded ${workoutName}`,
        action: {
          label: 'Undo',
          onAction: async () => {
            const restored = await undo();
            void navigate({ to: '/train/workout/$id', params: { id: restored.id } });
          },
        },
      });
      void navigate({ to: '/train' });
    } catch (err) {
      handleWriteError(err);
    }
  };

  const handleDeleteConfirmed = async () => {
    setDeleteOpen(false);
    const workoutName = workout.name || 'Workout';
    try {
      const { undo } = await deleteWorkoutAndSets(workout.id);
      pushToast({
        variant: 'undo',
        message: `Deleted ${workoutName}`,
        action: {
          label: 'Undo',
          onAction: async () => {
            await undo();
          },
        },
      });
      // Back where the workout was opened from (History keeps its filters and scroll); a deep link replaces this
      // entry with History, so Forward never lands on the deleted workout.
      if (navPrevious) navBack();
      else void navigate({ href: historyFallback, replace: true });
    } catch (err) {
      handleWriteError(err);
    }
  };

  const handleToggleUnitPref = async () => {
    const nextUnit: MassUnit = massUnit === 'kg' ? 'lb' : 'kg';
    try {
      const current = await getSettings();
      await put('settings', {
        ...current,
        units: { ...current.units, mass: nextUnit },
      });
    } catch (err) {
      handleWriteError(err);
    }
  };

  const handleSaveInlineBodyweight = async () => {
    const res = parseDecimal(bwInputText, {
      decimalSeparator,
      allowNegative: false,
    });
    if (!res.ok || res.value <= 0) {
      setBwInputError('Enter a positive body weight.');
      return;
    }
    setBwInputError(null);
    await updateWorkout((base) => ({
      ...base,
      bodyweight: { value: res.value, unit: massUnit },
    }));
    setBwInputText('');
  };

  const plannedWorkingSets = workout.exercises.reduce(
    (sum, slot) => sum + (workingRowCounts.get(slot.key) ?? 0),
    0,
  );

  const replaceSlot =
    sheetState.mode === 'replace' && sheetState.replaceSlotKey
      ? (workout.exercises.find((s) => s.key === sheetState.replaceSlotKey) ?? null)
      : null;
  const replaceTargetExercise = replaceSlot
    ? (exercisesById.get(replaceSlot.exerciseId) ?? null)
    : null;
  const excludeForSwap = replaceSlot
    ? workout.exercises.filter((s) => s.key !== replaceSlot.key).map((s) => s.exerciseId)
    : [];

  // Draft-only keypad helpers (item 1 & item 6): typing NEVER writes to IndexedDB;
  // writes happen ONCE on Next, Done & ✓, Close, or switching cells, looking up the live row.
  const keypadSlot = keypad
    ? (workout.exercises.find((s) => s.key === keypad.slotKey) ?? null)
    : null;
  const keypadExercise = keypadSlot ? (exercisesById.get(keypadSlot.exerciseId) ?? null) : null;
  const keypadPref = keypadSlot ? (prefsMap.get(keypadSlot.exerciseId) ?? null) : null;
  const keypadLoadType: ExerciseRecord['loadType'] = keypadExercise?.loadType ?? 'barbell';
  const keypadSlotIndex = keypadSlot
    ? workout.exercises.findIndex((s) => s.key === keypadSlot.key)
    : -1;
  const keypadExerciseName = keypadSlot
    ? (keypadExercise?.name ??
      (!keypadSlot.exerciseId.startsWith('custom:') && isCatalogLoading
        ? `Exercise ${String(Math.max(1, keypadSlotIndex + 1))}`
        : humanizeExerciseId(keypadSlot.exerciseId)))
    : 'Exercise';

  const parseKeypadDraft = (
    session: KeypadSession,
    loadTypeForSession: ExerciseRecord['loadType'],
  ): Partial<SetRowValues> | null => {
    const trimmed = session.rawText.trim();
    if (trimmed.length === 0) {
      if (session.field === 'weight') return { weight: null };
      if (session.field === 'reps') return { reps: null };
      if (session.field === 'effort') {
        return settings.training.effort === 'rpe' ? { rpe: null } : { rir: null };
      }
      return null;
    }
    const parsed = parseDecimal(trimmed, {
      decimalSeparator,
      allowNegative: loadTypeForSession === 'bodyweight' && session.field === 'weight',
    });
    if (!parsed.ok) return null;
    if (session.field === 'weight') {
      return { weight: { value: parsed.value, unit: session.unit } };
    }
    if (session.field === 'reps') {
      const r = Math.round(parsed.value);
      return Number.isInteger(parsed.value) && r >= 0 && r <= 1000 ? { reps: r } : null;
    }
    if (session.field === 'effort') {
      if (settings.training.effort === 'rpe') {
        return parsed.value >= 1 && parsed.value <= 10 ? { rpe: parsed.value } : null;
      }
      return parsed.value >= 0 && parsed.value <= 10 ? { rir: parsed.value } : null;
    }
    return null;
  };

  const commitKeypadSession = async (
    session: KeypadSession,
    options: { readonly complete?: boolean; readonly forcePatch?: Partial<SetRowValues> } = {},
  ): Promise<{
    readonly ok: boolean;
    readonly setId?: string;
    readonly record?: TableRecord<'sets'>;
  }> => {
    const controller = slotControllersRef.current.get(session.slotKey);
    if (!controller) return { ok: false };
    const slotObj = workout.exercises.find((s) => s.key === session.slotKey);
    const slotEx = slotObj ? (exercisesById.get(slotObj.exerciseId) ?? null) : null;
    const slotLoadType: ExerciseRecord['loadType'] = slotEx?.loadType ?? 'barbell';

    const patch: Partial<SetRowValues> =
      options.forcePatch ?? (session.dirty ? (parseKeypadDraft(session, slotLoadType) ?? {}) : {});

    if (!options.complete && Object.keys(patch).length === 0) {
      return session.rowId.startsWith('planned-')
        ? { ok: true }
        : { ok: true, setId: session.rowId };
    }
    return controller.commitDraft(session.rowId, session.rowOrder, patch, options.complete);
  };

  const openKeypadForCell = (
    slotKey: string,
    row: DisplaySetRow,
    field: EditableCellField,
    opener: HTMLElement | null,
  ) => {
    if (keypad && keypad.dirty) {
      void commitKeypadSession(keypad);
    }
    const initialText = formatFieldForKeypad(row.values, field, settings.training.effort, locale);
    setKeypad({
      slotKey,
      rowId: row.rowId,
      rowOrder: row.order,
      workingIndex: row.workingIndex,
      setLabel: kindLabel(row.values.kind, row.workingIndex),
      field,
      opener,
      rawText: initialText,
      dirty: false,
      unit: row.values.weight?.unit ?? massUnit,
    });
  };

  const handleRepeatPastWorkout = (opener: HTMLElement | null) => {
    if (isActive || readOnly || isRepeatBlocked) return;
    startWithReadiness({
      workoutLabel: workout.name || HISTORY_COPY.fallbackWorkoutName,
      opener,
      onStart: async (readiness) => {
        if (repeatingRef.current) return;
        repeatingRef.current = true;
        setRepeating(true);
        try {
          const res = await repeatWorkout(workout, {
            sets: storedSets,
            readiness,
          });
          if (res.ok) {
            void navigate({ to: '/train/workout/$id', params: { id: res.workout.id } });
          }
        } finally {
          repeatingRef.current = false;
          setRepeating(false);
        }
      },
    });
  };

  const handleSavePastWorkoutRoutine = async () => {
    if (isActive || readOnly || !routineCheck?.ok || savingRoutine || routineSaved) return;
    setSavingRoutine(true);
    try {
      const saved = await saveWorkoutAsRoutine(workout, storedSets);
      setSavedRoutineWorkoutId(workout.id);
      pushToast({ variant: 'success', message: HISTORY_COPY.savedRoutineToast(saved.name) });
    } catch (err) {
      pushToast({
        variant: 'error',
        message: err instanceof Error ? err.message : HISTORY_COPY.couldNotSaveRoutine,
      });
    } finally {
      setSavingRoutine(false);
    }
  };

  const handleSaveWorkoutTimes = async (patch: WorkoutTimesPatch): Promise<boolean> => {
    const prevDay = workout.day;
    const prevStartedAt = workout.startedAt;
    const prevEndedAt = workout.endedAt;
    const targetWorkoutId = workout.id;
    const targetEndedAt = workout.status === 'active' ? null : patch.endedAt;

    if (
      patch.day === prevDay &&
      patch.startedAt === prevStartedAt &&
      targetEndedAt === prevEndedAt
    ) {
      return true;
    }

    const ok = await updateWorkout((base) => ({
      ...base,
      day: patch.day,
      startedAt: patch.startedAt,
      endedAt: base.status === 'active' ? null : patch.endedAt,
    }));
    if (!ok) return false;

    pushToast({
      variant: 'undo',
      message: HISTORY_COPY.timesUpdatedToast,
      action: {
        label: HISTORY_COPY.undoAction,
        onAction: async () => {
          const current = await getRecord('workouts', targetWorkoutId);
          if (!current || current.deleted || isReadOnlyRecord('workouts', current)) return;
          const restoredEndedAt =
            current.status === 'active'
              ? null
              : (prevEndedAt ?? Math.max(prevStartedAt, current.endedAt ?? prevStartedAt));
          try {
            await put('workouts', {
              ...workoutToPutInput(current),
              day: prevDay,
              startedAt: prevStartedAt,
              endedAt: restoredEndedAt,
            });
          } catch (err) {
            handleWriteError(err);
          }
        },
      },
    });
    return true;
  };

  const handleApplyDeload = async () => {
    const nextExercises = applyDeloadToWorkoutSlots({
      slots: workout.exercises,
      routineSlots: workoutRoutine?.exercises,
      exercisesById,
      prefsByExId: prefsMap,
      massUnit,
    });
    const ok = await updateWorkout((base) => ({
      ...base,
      isDeload: true,
      exercises: nextExercises,
    }));
    if (ok) {
      pushToast({ variant: 'success', message: DELOAD_COPY.deloadAppliedToast });
    }
  };

  const loggerPrimary = (
    <ReadOnlyGuard isReadOnly={readOnly}>
      <div
        className="flex flex-col gap-3 pb-20"
        // While the pad is docked, reserve its full height (plus a gap) so the last rows can
        // still scroll above it (Q3-3-2).
        style={
          keypad && keypadHeight > 0
            ? { paddingBottom: `max(5rem, calc(${String(keypadHeight)}px + var(--space-4)))` }
            : undefined
        }
      >
        {/* Deload suggestion banner in logger start header (PG-5) */}
        <LoggerDeloadBanner
          workout={workout}
          isActive={isActive}
          readOnly={readOnly}
          onApplyDeload={handleApplyDeload}
        />
        {/* Assertive write-error banner */}
        {writeError ? (
          <Banner
            variant="danger"
            title={TRAINING_COPY.writeFailedTitle}
            onDismiss={() => {
              setWriteError(null);
            }}
            actions={
              <>
                <Link
                  to="/data"
                  className="inline-flex min-h-[44px] items-center rounded-[var(--radius-md)] bg-surface-interactive px-3 text-[length:var(--text-sm)] font-semibold text-fg no-underline"
                >
                  Export data
                </Link>
                <Link
                  to="/diagnostics"
                  className="inline-flex min-h-[44px] items-center rounded-[var(--radius-md)] bg-surface-interactive px-3 text-[length:var(--text-sm)] font-semibold text-fg no-underline"
                >
                  Open diagnostics
                </Link>
              </>
            }
          >
            {writeError}
          </Banner>
        ) : null}

        {/* Size guard warning */}
        {sizeWarning ? (
          <Banner
            variant="warning"
            onDismiss={() => {
              setSizeWarning(null);
            }}
          >
            {sizeWarning}
          </Banner>
        ) : null}

        {/* Dual-active-workout conflict banner (ARCH §4.9) */}
        {isActive && otherActiveWorkouts.length > 0 ? (
          <Banner
            variant="warning"
            title="Another active workout is open"
            actions={
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  onPress={() => {
                    void handleFinishOthers();
                  }}
                >
                  Finish other
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onPress={() => {
                    void handleDiscardOthers();
                  }}
                >
                  Discard other
                </Button>
              </>
            }
          >
            &ldquo;{otherActiveWorkouts[0]?.name || 'Workout'}&rdquo; is also active (for example
            from another device).
          </Banner>
        ) : null}

        {/* Bodyweight exercise context / inline prompt (TR-7, WB-2 Numbers-light safe) */}
        {hasBodyweightExercise && !settings.wellbeing.numbersLight ? (
          workout.bodyweight !== null ? (
            <p className="m-0 rounded-[var(--radius-md)] border border-line-subtle bg-surface-sunken px-3 py-2 text-[length:var(--text-xs)] text-fg-muted">
              Bodyweight load uses{' '}
              <strong className="text-fg">
                {workout.bodyweight.unit === massUnit
                  ? formatMeasureMass(workout.bodyweight)
                  : formatMass(
                      workout.bodyweight.unit === 'kg'
                        ? workout.bodyweight.value
                        : lbToKg(workout.bodyweight.value),
                      massUnit,
                      { precision: 'bodyweight' },
                    )}
              </strong>
              {latestTrend
                ? ` (trend from ${formatDayHeading(latestTrend.day)})`
                : ' (entered for this workout)'}
              .
            </p>
          ) : (
            <Card title="Bodyweight for this workout">
              <div className="flex flex-col gap-2">
                <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
                  No weigh-in is logged yet. Enter today&apos;s bodyweight so bodyweight exercises
                  can calculate system load (stored only on this workout).
                </p>
                <div className="flex flex-wrap items-end gap-2">
                  <TextField
                    label={`Today's bodyweight (${massUnit})`}
                    inputMode="decimal"
                    value={bwInputText}
                    onChange={setBwInputText}
                    {...(bwInputError ? { errorMessage: bwInputError } : {})}
                    className="min-w-[160px] flex-1"
                  />
                  <Button
                    variant="primary"
                    onPress={() => {
                      void handleSaveInlineBodyweight();
                    }}
                  >
                    Save
                  </Button>
                </div>
              </div>
            </Card>
          )
        ) : null}

        {/* Empty workout prompt + recent quick chips */}
        {workout.exercises.length === 0 ? (
          <Card title="Add your first exercise">
            <div className="flex flex-col gap-3">
              <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
                Pick an exercise from the library or tap a recent lift below to start logging.
              </p>
              <div>
                <Button
                  variant="primary"
                  leadingIcon={<Plus className="h-4 w-4" />}
                  isDisabled={readOnly || !canAddExerciseCheck.ok}
                  onPress={(e) => {
                    setSheetState({
                      open: true,
                      mode: 'add',
                      replaceSlotKey: null,
                      opener: e.target instanceof HTMLElement ? e.target : null,
                    });
                  }}
                >
                  Add exercise
                </Button>
              </div>
              {recentIds.length > 0 ? (
                <div className="flex flex-col gap-1.5">
                  <span className="text-[length:var(--text-xs)] font-medium text-fg-muted">
                    Recent exercises
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {recentIds.map((exId) => {
                      const ex = exercisesById.get(exId);
                      if (!ex || ex.archived) return null;
                      return (
                        <Button
                          key={exId}
                          variant="secondary"
                          size="sm"
                          onPress={() => {
                            void handleAddExercise(ex);
                          }}
                        >
                          + {ex.name}
                        </Button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          </Card>
        ) : null}

        {/* Exercise cards */}
        {workout.exercises.map((slot, index) => {
          const ex = exercisesById.get(slot.exerciseId) ?? null;
          const pref = prefsMap.get(slot.exerciseId) ?? null;
          const slotSets = setsBySlotKey.get(slot.key) ?? [];
          const routineSlot =
            workoutRoutine?.exercises.find((rs) => rs.key === slot.key) ??
            workoutRoutine?.exercises.find((rs) => rs.exerciseId === slot.exerciseId);
          const slotExerciseLoading =
            ex === null && !slot.exerciseId.startsWith('custom:') && isCatalogLoading;
          const slotFallbackName = slotExerciseLoading
            ? `Exercise ${String(index + 1)}`
            : humanizeExerciseId(slot.exerciseId);
          return (
            <ExerciseSlotCard
              key={slot.key}
              workout={workout}
              slot={slot}
              slotIndex={index}
              totalSlots={workout.exercises.length}
              exercise={ex}
              exerciseLoading={slotExerciseLoading}
              pref={pref}
              storedSets={slotSets}
              {...(routineSlot
                ? {
                    progressionRule: routineSlot.progression.rule,
                    progressionIncrement: routineSlot.progression.increment,
                  }
                : {})}
              massUnit={massUnit}
              distanceUnit={distanceUnit}
              isCoarsePointer={isCoarsePointer}
              isFocused={focusedSlot?.key === slot.key}
              activeKeypadTarget={
                keypad && keypad.slotKey === slot.key
                  ? { rowId: keypad.rowId, field: keypad.field }
                  : null
              }
              readOnly={readOnly}
              {...(locale ? { locale } : {})}
              onFocusSlot={() => {
                setFocusedSlotKey(slot.key);
              }}
              onMoveSlot={(dir) => {
                void handleMoveSlot(index, dir === 'up' ? index - 1 : index + 1);
              }}
              onDragStartSlot={() => {
                dragIndexRef.current = index;
              }}
              onDropOnSlot={() => {
                if (dragIndexRef.current !== null) {
                  void handleMoveSlot(dragIndexRef.current, index);
                  dragIndexRef.current = null;
                }
              }}
              onOpenReplace={(opener) => {
                setSheetState({
                  open: true,
                  mode: 'replace',
                  replaceSlotKey: slot.key,
                  opener,
                });
              }}
              onOpenHistory={(opener) => {
                if (!ex) return;
                setHistoryState({
                  open: true,
                  exerciseId: ex.id,
                  exerciseName: ex.name,
                  opener,
                });
              }}
              onToggleSuperset={() => {
                void handleToggleSuperset(index);
              }}
              onUpdateSlotMeta={(patch) =>
                updateWorkout((base) => ({
                  ...base,
                  exercises: base.exercises.map((s) =>
                    s.key === slot.key ? { ...s, ...patch } : s,
                  ),
                }))
              }
              onRemoveSlot={() => {
                void handleRemoveSlot(slot);
              }}
              onOpenPlates={(target, onApply) => {
                setPlateState({
                  open: true,
                  exerciseName: ex?.name ?? slotFallbackName,
                  target,
                  barId: pref?.barId ?? null,
                  loadType: ex?.loadType === 'plateLoaded' ? 'plateLoaded' : 'barbell',
                  onApply,
                });
              }}
              onOpenKeypad={(row, field, opener) => {
                openKeypadForCell(slot.key, row, field, opener);
              }}
              onRegisterController={registerSlotController}
              onSetCompleted={handleSetCompleted}
              onWriteError={handleWriteError}
              onWorkingRowCount={handleWorkingRowCount}
            />
          );
        })}

        {/* Bottom actions: Add exercise, Edit times, past-workout Repeat / Save routine, Workout notes, Discard / Delete */}
        {!readOnly ? (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="secondary"
                  leadingIcon={<Plus className="h-4 w-4" />}
                  isDisabled={!canAddExerciseCheck.ok}
                  onPress={(e) => {
                    setSheetState({
                      open: true,
                      mode: 'add',
                      replaceSlotKey: null,
                      opener: e.target instanceof HTMLElement ? e.target : null,
                    });
                  }}
                >
                  Add exercise
                </Button>

                <Button
                  variant="secondary"
                  leadingIcon={<Clock className="h-4 w-4" />}
                  onPress={(e) => {
                    setTimesDialogState({
                      open: true,
                      ...(e.target instanceof HTMLElement ? { opener: e.target } : {}),
                    });
                  }}
                >
                  {HISTORY_COPY.editTimes}
                </Button>

                {isActive ? (
                  <Button
                    variant="ghost"
                    onPress={() => {
                      setDiscardOpen(true);
                    }}
                  >
                    Discard workout
                  </Button>
                ) : (
                  <Button
                    variant="ghost"
                    leadingIcon={<Trash2 className="h-4 w-4 text-danger-text" />}
                    onPress={() => {
                      setDeleteOpen(true);
                    }}
                  >
                    Delete workout
                  </Button>
                )}
              </div>
              {!canAddExerciseCheck.ok ? (
                <p className="m-0 text-[length:var(--text-xs)] text-warning-text">
                  {canAddExerciseCheck.reason}
                </p>
              ) : null}
            </div>

            {!isActive ? (
              <div className="flex flex-col gap-1.5">
                <div className="flex flex-wrap items-start gap-2">
                  <Button
                    variant={workout.exercises.length > 0 ? 'primary' : 'secondary'}
                    leadingIcon={<RotateCcw className="h-4 w-4" />}
                    isDisabled={isRepeatBlocked}
                    {...(activeBlockingWorkout ? { 'aria-describedby': repeatGuardId } : {})}
                    onPress={(e) => {
                      handleRepeatPastWorkout(e.target instanceof HTMLElement ? e.target : null);
                    }}
                  >
                    {HISTORY_COPY.repeatWorkout}
                  </Button>

                  <div className="flex flex-col gap-0.5">
                    <Button
                      variant="secondary"
                      isDisabled={!routineCheck?.ok || routineSaved || savingRoutine}
                      onPress={() => {
                        void handleSavePastWorkoutRoutine();
                      }}
                    >
                      {routineSaved ? HISTORY_COPY.routineSaved : HISTORY_COPY.saveAsNewRoutine}
                    </Button>
                    {routineCheck && !routineCheck.ok ? (
                      <span className="max-w-[280px] text-[length:var(--text-xs)] text-fg-muted">
                        {routineCheck.reason}
                      </span>
                    ) : null}
                  </div>
                </div>

                {activeBlockingWorkout ? (
                  <p
                    id={repeatGuardId}
                    className="m-0 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[length:var(--text-xs)] text-fg-muted"
                  >
                    <span>{HISTORY_COPY.repeatActiveGuard}</span>
                    <Link
                      to="/train/workout/$id"
                      params={{ id: activeBlockingWorkout.id }}
                      className="inline-flex min-h-[44px] items-center font-semibold text-accent-text underline"
                    >
                      {HISTORY_COPY.resumeWorkout}
                    </Link>
                  </p>
                ) : null}
              </div>
            ) : null}

            <TextAreaField
              label="Workout notes"
              value={notesDraft}
              maxLength={NOTE_MAX}
              rows={2}
              placeholder="Energy, sleep, cues for next time…"
              {...(notesDraft.length >= NOTE_MAX - 200
                ? {
                    description: `${String(notesDraft.length)} / ${String(NOTE_MAX)} characters`,
                  }
                : {})}
              onChange={(val) => {
                setNotesDraft(val.slice(0, NOTE_MAX));
              }}
              onBlur={() => {
                const trimmed = notesDraft.trim();
                if (trimmed !== workout.notes) {
                  void updateWorkout((base) => ({ ...base, notes: trimmed }));
                }
              }}
            />
          </div>
        ) : null}
      </div>
    </ReadOnlyGuard>
  );

  const inspectorPane = (
    <div className="flex flex-col gap-4">
      {focusedExercise ? (
        <>
          <Card title={`${focusedExercise.name} — history`}>
            <div className="flex flex-col gap-4">
              {/* An active workout's ticks write only that workout, which the stats ignore: no recompute per tick
                  (K68). Edits to a completed workout do change the stats, so they refresh the panel (K68 review F1). */}
              <ExerciseHistoryPanel exerciseId={focusedExercise.id} revalidateOnWrite={!isActive} />
              <div className="border-t border-line-subtle pt-3">
                <MuscleMap
                  mode="roles"
                  primary={focusedExercise.primaryMuscles}
                  secondary={focusedExercise.secondaryMuscles}
                />
              </div>
              {focusedPref?.notes ? (
                <p className="m-0 border-t border-line-subtle pt-3 text-[length:var(--text-sm)] text-fg-muted">
                  Notes: {focusedPref.notes}
                </p>
              ) : null}
            </div>
          </Card>
        </>
      ) : (
        <EmptyState
          title="Exercise details"
          description="Select or add an exercise to inspect its history, personal records and target muscles."
        />
      )}
    </div>
  );

  // Under the name: an active workout started today says just "Today" (the weekday and date add
  // nothing there), which leaves room for "· Screen awake" on one line at 390 px. Any other day
  // keeps the full heading, e.g. "Yesterday · Mon, Dec 7".
  const headerDay =
    (isActive && workout.day === currentDay ? formatRelativeDay(workout.day, currentDay) : null) ??
    formatDayHeading(workout.day, { today: currentDay });

  return (
    <div className="flex flex-col">
      {/* Sticky logger header: back, name, unit, Finish; the KPI strip rides inside it so the
          totals stay in view while the sets scroll (UI-refresh B4). */}
      <header
        ref={headerRef}
        className="sticky top-0 z-[var(--z-sticky)] data-[sticky-fit=tall]:static flex flex-col gap-1.5 border-b border-line-subtle bg-surface-raised px-3 pt-[calc(var(--space-1)+var(--safe-top))] pb-1.5 lg:px-6 lg:pt-3 lg:pb-2"
      >
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          {/* A past workout's labelled back link needs more room than the minimize icon, so its basis is larger; with
              the short "Share" label, back link, name, unit and Share still fit on one row at 390 px, and with large
              text the buttons wrap under the name instead of squeezing it (NAV-B). */}
          <div
            className={`flex min-w-0 flex-wrap items-center gap-1 ${isActive ? 'flex-[1_1_7.5rem]' : 'flex-[1_1_12rem]'}`}
          >
            {/* An active workout minimizes into the floating bar and goes back to where it was opened from; a past
                workout goes back. The origin's name is visible, so the control says where it goes (NAV-B P7). */}
            <a
              href={backTarget.href}
              onClick={backTarget.onClick}
              aria-label={
                isActive ? `Minimize workout, back to ${backTarget.label}` : backTarget.ariaLabel
              }
              data-back-source={backTarget.fromStack ? 'stack' : 'fallback'}
              className="-ml-1 inline-flex min-h-[44px] min-w-[44px] max-w-[min(14rem,55vw)] shrink-0 items-center justify-center gap-1 rounded-[var(--radius-sm)] px-1.5 text-[length:var(--text-sm)] font-medium text-fg-muted no-underline motion-safe:transition-colors hover:bg-surface-interactive-hover hover:text-fg"
            >
              {isActive ? (
                <Minimize2 className="h-5 w-5 shrink-0" aria-hidden="true" />
              ) : (
                <ChevronLeft className="h-5 w-5 shrink-0" aria-hidden="true" />
              )}
              <span className="min-w-0 truncate">{backTarget.label}</span>
            </a>

            {/* With large text on a narrow screen the name moves under the back link instead of breaking mid-word. */}
            <div className="flex min-w-0 flex-[1_1_6rem] flex-col">
              <h1 className="sr-only">{workout.name || 'Workout'}</h1>
              <WorkoutNameField
                value={nameDraft}
                disabled={readOnly}
                onChange={setNameDraft}
                onCommit={() => {
                  const trimmed = nameDraft.trim() || 'Workout';
                  if (trimmed !== workout.name) {
                    void updateWorkout((base) => ({ ...base, name: trimmed }));
                  }
                }}
              />
              <span className="px-1 text-[length:var(--text-xs)] leading-tight text-fg-tertiary">
                {headerDay}
                {workout.isDeload ? ` · ${DELOAD_COPY.deloadBadge}` : ''}
                {workout.readiness !== null
                  ? ` · ${READINESS_COPY.loggerBadge(workout.readiness)}`
                  : ''}
                {/* Visible words, the same idea as the Settings switch ("Screen wake lock"), so a
                    sighted touch or keyboard user can read the status without a hover. */}
                {wakeLockHeld ? ` · ${LOGGER_COPY.wakeLockOn}` : ''}
              </span>
            </div>
          </div>

          {/* May shrink: with 200% text this row wraps under the name and the share label wraps
              inside its button instead of widening the page. */}
          <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5">
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Switch display unit, currently ${massUnit}`}
              onPress={() => {
                void handleToggleUnitPref();
              }}
            >
              {massUnit}
            </Button>

            {isActive && !readOnly ? (
              <Button
                variant="primary"
                size="sm"
                isDisabled={finishing}
                leadingIcon={<Check className="h-4 w-4" />}
                onPress={(e) => {
                  requestFinish(e.target instanceof HTMLElement ? e.target : null);
                }}
              >
                Finish
              </Button>
            ) : !isActive ? (
              <ShareSummaryButton
                workout={workout}
                sets={storedSets}
                exercisesById={exercisesById}
                compactLabel
              />
            ) : null}
          </div>
        </div>

        <WorkoutKpiStrip
          workout={workout}
          sets={storedSets}
          exercisesById={exercisesById}
          massUnit={massUnit}
          plannedWorkingSets={plannedWorkingSets}
        />
      </header>

      <div className="px-3 pt-2 pb-3 lg:p-6">
        <SplitPane
          variant="main-inspector"
          primary={loggerPrimary}
          secondary={<div className="hidden lg:block">{inspectorPane}</div>}
        />
      </div>

      {/* Add / Replace Exercise Sheet */}
      <AddExerciseSheet
        isOpen={sheetState.open}
        onOpenChange={(open) => {
          setSheetState((prev) => ({ ...prev, open }));
        }}
        mode={sheetState.mode}
        targetExercise={replaceTargetExercise}
        excludeIds={excludeForSwap}
        fitsOnly={fitsOnlyInWorkout}
        onFitsOnlyChange={setFitsOnlyInWorkout}
        opener={sheetState.opener}
        onPick={(ex) => {
          if (sheetState.mode === 'replace' && sheetState.replaceSlotKey) {
            void handleReplaceExercise(sheetState.replaceSlotKey, ex);
          } else {
            void handleAddExercise(ex);
          }
        }}
      />

      {/* Plate Calculator Sheet */}
      <PlateCalculatorSheet
        isOpen={plateState.open}
        onOpenChange={(open) => {
          setPlateState((prev) => ({ ...prev, open }));
        }}
        exerciseName={plateState.exerciseName}
        initialTarget={plateState.target}
        defaultBarId={plateState.barId}
        loadType={plateState.loadType}
        {...(plateState.onApply ? { onApplyWeight: plateState.onApply } : {})}
      />

      {/* Exercise history (Q3-3-5): the lazy panel host, so the panel loads only when asked for. */}
      <Sheet
        isOpen={historyState.open}
        onOpenChange={(open) => {
          setHistoryState((prev) => ({ ...prev, open }));
        }}
        title={LOGGER_COPY.history.dialogTitle(historyState.exerciseName)}
        desktopMode="drawer"
        opener={historyState.opener}
        footer={
          historyState.exerciseId ? (
            <Link
              to="/train/exercises/$id"
              params={{ id: historyState.exerciseId }}
              className="inline-flex min-h-[44px] items-center rounded-[var(--radius-sm)] px-2 text-[length:var(--text-sm)] font-semibold text-accent-text no-underline motion-safe:transition-colors hover:bg-surface-interactive-hover"
            >
              {LOGGER_COPY.history.infoLink}
            </Link>
          ) : null
        }
      >
        {historyState.exerciseId ? (
          <ExerciseHistoryPanel
            exerciseId={historyState.exerciseId}
            revalidateOnWrite={!isActive}
          />
        ) : null}
      </Sheet>

      {/* Mobile WorkoutNumberPad */}
      {keypad ? (
        <WorkoutNumberPad
          isOpen
          summary={LOGGER_COPY.keypadSummary(
            keypad.setLabel,
            LOGGER_COPY.keypadField(
              keypad.field,
              settings.training.effort === 'rpe' ? 'rpe' : 'rir',
            ),
          )}
          context={keypadExerciseName}
          onHeightChange={setKeypadHeight}
          field={keypad.field}
          rawText={keypad.rawText}
          unit={keypad.unit}
          increment={resolveExerciseIncrement(keypadExercise, keypadPref, keypad.unit)}
          allowNegative={keypadLoadType === 'bodyweight' && keypad.field === 'weight'}
          showPlateShortcut={keypadLoadType === 'barbell' || keypadLoadType === 'plateLoaded'}
          effortMode={settings.training.effort === 'rpe' ? 'rpe' : 'rir'}
          {...(locale ? { locale } : {})}
          decimalSeparator={decimalSeparator}
          opener={keypad.opener}
          onChangeText={(nextText) => {
            setKeypad((prev) => (prev ? { ...prev, rawText: nextText, dirty: true } : null));
          }}
          onNudge={(delta) => {
            setKeypad((prev) => {
              if (!prev) return null;
              const parsed = parseDecimal(prev.rawText, {
                decimalSeparator,
                allowNegative: keypadLoadType === 'bodyweight' && prev.field === 'weight',
              });
              const base = parsed.ok ? parsed.value : 0;
              const rawNext = Number((base + delta).toPrecision(10));
              const clamped =
                keypadLoadType === 'bodyweight' && prev.field === 'weight'
                  ? rawNext
                  : Math.max(0, rawNext);
              return {
                ...prev,
                rawText: formatPadNumber(clamped, prev.field === 'reps' ? 0 : 2, locale),
                dirty: true,
              };
            });
          }}
          onToggleUnit={(nextUnit) => {
            setKeypad((prev) => (prev ? { ...prev, unit: nextUnit, dirty: true } : null));
          }}
          onOpenPlates={() => {
            const parsed = parseDecimal(keypad.rawText, {
              decimalSeparator,
              allowNegative: false,
            });
            const val = parsed.ok && parsed.value > 0 ? parsed.value : 60;
            const currentSession = keypad;
            setPlateState({
              open: true,
              exerciseName: keypadExerciseName,
              target: { value: val, unit: keypad.unit },
              barId: keypadPref?.barId ?? null,
              loadType: keypadLoadType === 'plateLoaded' ? 'plateLoaded' : 'barbell',
              onApply: (applied) => {
                setKeypad((prev) =>
                  prev
                    ? {
                        ...prev,
                        rawText: formatPadNumber(applied.value, 2, locale),
                        unit: applied.unit,
                        dirty: false,
                        optimisticValues: { ...prev.optimisticValues, weight: applied },
                      }
                    : null,
                );
                void commitKeypadSession(currentSession, {
                  forcePatch: { weight: applied },
                }).then((res) => {
                  if (res.ok && res.setId) {
                    setKeypad((prev) =>
                      prev &&
                      prev.slotKey === currentSession.slotKey &&
                      prev.rowOrder === currentSession.rowOrder
                        ? { ...prev, rowId: res.setId as string }
                        : prev,
                    );
                  }
                });
              },
            });
          }}
          onNextField={() => {
            const currentSession = keypad;
            const order: EditableCellField[] =
              settings.training.effort !== 'off'
                ? ['weight', 'reps', 'effort']
                : ['weight', 'reps'];
            const idx = order.indexOf(currentSession.field);
            const nextField = order[(idx + 1) % order.length] ?? 'reps';

            // Switch the keypad field synchronously so rapid taps after Next never hit the prior field.
            const pendingPatch: Partial<SetRowValues> = currentSession.dirty
              ? (parseKeypadDraft(currentSession, keypadLoadType) ?? {})
              : {};
            const accumulatedPatch: Partial<SetRowValues> = {
              ...currentSession.optimisticValues,
              ...pendingPatch,
            };
            const baseValues =
              slotControllersRef.current
                .get(currentSession.slotKey)
                ?.getRow(currentSession.rowId, currentSession.rowOrder)?.values ?? null;
            const mergedValues: SetRowValues | null = baseValues
              ? { ...baseValues, ...accumulatedPatch }
              : null;
            const nextVal = mergedValues
              ? formatFieldForKeypad(mergedValues, nextField, settings.training.effort, locale)
              : '';

            setKeypad((prev) =>
              prev
                ? {
                    ...prev,
                    field: nextField,
                    rawText: nextVal,
                    dirty: false,
                    unit: mergedValues?.weight?.unit ?? prev.unit,
                    optimisticValues: accumulatedPatch,
                  }
                : null,
            );

            if (currentSession.dirty) {
              void commitKeypadSession(currentSession, { forcePatch: pendingPatch }).then((res) => {
                if (res.ok && res.setId) {
                  setKeypad((prev) =>
                    prev &&
                    prev.slotKey === currentSession.slotKey &&
                    prev.rowOrder === currentSession.rowOrder
                      ? { ...prev, rowId: res.setId as string }
                      : prev,
                  );
                }
              });
            }
          }}
          onDoneAndComplete={() => {
            const currentSession = keypad;
            setKeypad(null);
            void commitKeypadSession(currentSession, { complete: true });
          }}
          onClose={() => {
            const currentSession = keypad;
            setKeypad(null);
            if (currentSession.dirty) {
              void commitKeypadSession(currentSession);
            }
          }}
        />
      ) : null}

      {/* Finish Summary Sheet */}
      {finishedSnapshot ? (
        <FinishSummarySheet
          isOpen={summaryOpen}
          onOpenChange={(open) => {
            setSummaryOpen(open);
            if (!open) void navigate({ to: '/train' });
          }}
          workout={finishedSnapshot}
          sets={storedSets}
          onDone={() => {
            setSummaryOpen(false);
            void navigate({ to: '/train' });
          }}
        />
      ) : null}

      {/* Finish guard: planned working sets are still undone (Q3-3-4) */}
      <AlertDialog
        isOpen={finishGuard !== null}
        opener={finishGuard ? finishGuard.opener : null}
        onOpenChange={(open) => {
          if (!open) setFinishGuard(null);
        }}
        title={LOGGER_COPY.finishGuard.title(
          finishGuard ? finishGuard.total - finishGuard.done : 0,
        )}
        footer={
          <>
            <Button
              variant="secondary"
              onPress={() => {
                setFinishGuard(null);
              }}
            >
              {LOGGER_COPY.finishGuard.keepTraining}
            </Button>
            <Button
              variant="primary"
              isDisabled={finishing}
              onPress={() => {
                setFinishGuard(null);
                void handleFinish();
              }}
            >
              {LOGGER_COPY.finishGuard.finish}
            </Button>
          </>
        }
      >
        <p className="m-0">
          {finishGuard
            ? LOGGER_COPY.finishGuard.body(
                formatNumber(finishGuard.done),
                formatNumber(finishGuard.total),
              )
            : null}
        </p>
      </AlertDialog>

      {/* Discard Confirmation Dialog */}
      <AlertDialog
        isOpen={discardOpen}
        onOpenChange={setDiscardOpen}
        title="Discard this workout?"
        footer={
          <>
            <Button
              variant="secondary"
              onPress={() => {
                setDiscardOpen(false);
              }}
            >
              Keep training
            </Button>
            <Button
              variant="danger"
              onPress={() => {
                void handleDiscardConfirmed();
              }}
            >
              Discard workout
            </Button>
          </>
        }
      >
        <p className="m-0">
          This session won&apos;t appear in history, stats, or personal records. You can undo
          immediately if you change your mind.
        </p>
      </AlertDialog>

      {/* Delete Completed Workout Dialog */}
      <AlertDialog
        isOpen={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete this workout?"
        footer={
          <>
            <Button
              variant="secondary"
              onPress={() => {
                setDeleteOpen(false);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              onPress={() => {
                void handleDeleteConfirmed();
              }}
            >
              Delete workout
            </Button>
          </>
        }
      >
        <p className="m-0">
          Delete &ldquo;{workout.name || 'Workout'}&rdquo; and all of its sets? You can undo
          immediately afterwards.
        </p>
      </AlertDialog>
      {/* Workout Times Dialog (TR-13) */}
      <WorkoutTimesDialog
        isOpen={timesDialogState.open}
        onOpenChange={(open) => {
          setTimesDialogState((prev) => ({ ...prev, open }));
        }}
        workout={workout}
        opener={timesDialogState.opener}
        onSave={handleSaveWorkoutTimes}
      />

      {readinessPrompt}
    </div>
  );
}
