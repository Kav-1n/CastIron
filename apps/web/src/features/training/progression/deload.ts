/**
 * Deload fatigue signals, scheduled cadence, snooze state, and deload prescription transforms
 * (PRD PG-5; `docs/task-specs/B6b-2.md` §2; ARCHITECTURE §4.9 & §6).
 *
 * Pure helpers compute core `deloadSignals` and `deloadPrescription` inputs with zero
 * re-implemented formulas. Live hooks use separate single-store reads (KNOWN_ISSUES K25).
 * Snooze state lives in `program.schemeState.deloadDismissedUntil` when a program is active,
 * or in module memory for the session when no program is active (never adds `localStorage` keys).
 */
import { useMemo, useSyncExternalStore } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  toKg,
  type Day,
  type ExerciseId,
  type MassUnit,
  type PlannedSet,
  type RoutineExercise,
  type Suggestion,
  type TableRecord,
  type WorkoutExercise,
} from '@castiron/core/schema';
import {
  PROGRESSION_RULE,
  defaultIncrementKg,
  deloadPrescription,
  deloadSignals,
  e1rm,
  type FatigueSession,
} from '@castiron/core/training';
import { isReadOnlyRecord, listByIndex, put, useByIndex, type PutInput } from '@/db';
import { addDays, diffDays, isDay, todayDay } from '@/lib/dates';
import { useCurrentDay } from '@/lib/useCurrentDay';
import {
  buildTrendWeightLookup,
  useAllExercises,
  useCompletedWorkouts,
  type ExerciseRecord,
} from '../data';
import { useActiveProgram } from '../routines/data';
import { formatDeloadBannerMessage } from './copy';
import { kgToDisplayLoad, progressionLoadKg, resolveProgressionIncrementKg } from './engine';

export type DeloadSignalsResult = ReturnType<typeof deloadSignals>;

// ----------------------------------------------------------------------------------------------------------
// FatigueSession mapping & weeksSinceDeload (pure)
// ----------------------------------------------------------------------------------------------------------

export interface BuildFatigueSessionsInput {
  readonly completedWorkouts: readonly TableRecord<'workouts'>[];
  readonly allSets: readonly TableRecord<'sets'>[];
  readonly exercisesById: ReadonlyMap<ExerciseId, ExerciseRecord>;
  readonly bodyweightKgOn: (day: Day) => number | null;
  readonly today: Day;
}

function setRpeValue(set: Pick<TableRecord<'sets'>, 'rpe' | 'rir'>): number | null {
  if (set.rpe !== null && Number.isFinite(set.rpe) && set.rpe >= 0 && set.rpe <= 10) {
    return set.rpe;
  }
  if (set.rir !== null && Number.isFinite(set.rir)) {
    const derived = Number((10 - set.rir).toPrecision(4));
    if (derived >= 0 && derived <= 10) return derived;
  }
  return null;
}

/**
 * The workouts whose sets feed the fatigue signals, oldest `startedAt` first: completed, not deloads, not tombstoned,
 * `0 <= daysAgo < PROGRESSION_RULE.fatigueDays`, and after the latest completed deload (completed deload workouts
 * reset fatigue tracking, so the banner stays hidden right after finishing a deload).
 *
 * {@link buildFatigueSessions} reads only the sets of these workouts, so callers may pass just their sets (K68).
 */
export function selectFatigueWorkouts(
  completedWorkouts: readonly TableRecord<'workouts'>[],
  today: Day,
): TableRecord<'workouts'>[] {
  let latestCompletedDeload: TableRecord<'workouts'> | null = null;
  for (const w of completedWorkouts) {
    if (w.deleted || w.status !== 'completed' || !w.isDeload) continue;
    if (latestCompletedDeload === null || compareWorkoutOrder(w, latestCompletedDeload) > 0) {
      latestCompletedDeload = w;
    }
  }

  return completedWorkouts
    .filter((w) => {
      if (w.deleted || w.status !== 'completed' || w.isDeload) return false;
      if (latestCompletedDeload !== null && compareWorkoutOrder(w, latestCompletedDeload) <= 0) {
        return false;
      }
      const daysAgo = diffDays(w.day, today);
      return daysAgo >= 0 && daysAgo < PROGRESSION_RULE.fatigueDays;
    })
    .sort((a, b) => a.startedAt - b.startedAt || a.id.localeCompare(b.id));
}

/**
 * Live sets of the given workouts: one `workoutId` index lookup per workout, in parallel (K25), never the whole
 * table (K68).
 *
 * Dexie's live queries observe the exact `workoutId` keys queried plus the primary keys returned. A write to a set
 * of any other workout (such as ticking a set in the active workout) therefore does not re-run this read.
 */
export async function listSetsOfWorkouts(
  workoutIds: readonly string[],
): Promise<TableRecord<'sets'>[]> {
  const perWorkout = await Promise.all(
    workoutIds.map((id) => listByIndex('sets', 'workoutId', { equals: id })),
  );
  return perWorkout.flat();
}

/** Oldest-first order for workouts: day, then start time, then id as the tie-break. */
function compareWorkoutOrder(
  a: Pick<TableRecord<'workouts'>, 'day' | 'startedAt' | 'id'>,
  b: Pick<TableRecord<'workouts'>, 'day' | 'startedAt' | 'id'>,
): number {
  return a.day.localeCompare(b.day) || a.startedAt - b.startedAt || a.id.localeCompare(b.id);
}

/**
 * Builds one core `FatigueSession` per completed workout in the last 14 days (`0 <= daysAgo < 14`).
 *
 * Rules (`docs/task-specs/B6b-2.md` §2):
 * - `daysAgo` = `diffDays(workout.day, today)`.
 * - `readiness` = `workout.readiness`.
 * - `lifts` has at most one entry per `exerciseId` per workout (even across duplicate slots),
 *   built from its completed working set (`completedAt` set, `kind !== 'warmup'`) with the highest
 *   core `e1rm`, or its last such set with `e1rmKg: null` when none has an estimate.
 * - `loadKg` follows B6b-1's `Exposure` mapping (`toKg`, `bodyweightLoadKg`); `rpe` falls back to
 *   `10 - rir`, else `null`. Exercises with no completed working set get no entry.
 */
export function buildFatigueSessions(input: BuildFatigueSessionsInput): FatigueSession[] {
  const { completedWorkouts, allSets, exercisesById, bodyweightKgOn, today } = input;

  const eligibleWorkouts = selectFatigueWorkouts(completedWorkouts, today);
  if (eligibleWorkouts.length === 0) return [];

  const eligibleIds = new Set(eligibleWorkouts.map((w) => w.id));
  const setsByWorkout = new Map<string, TableRecord<'sets'>[]>();
  for (const s of allSets) {
    if (s.deleted || s.completedAt === null || s.kind === 'warmup') continue;
    if (!eligibleIds.has(s.workoutId)) continue;
    const list = setsByWorkout.get(s.workoutId);
    if (list === undefined) setsByWorkout.set(s.workoutId, [s]);
    else list.push(s);
  }

  return eligibleWorkouts.map((w) => {
    const daysAgo = diffDays(w.day, today);
    const bwKg = w.bodyweight !== null ? toKg(w.bodyweight) : bodyweightKgOn(w.day);
    const slotOrder = new Map<string, number>();
    w.exercises.forEach((slot, idx) => {
      slotOrder.set(slot.key, idx);
    });

    const workoutSets = [...(setsByWorkout.get(w.id) ?? [])].sort((a, b) => {
      const slotA = slotOrder.get(a.exerciseKey) ?? Number.MAX_SAFE_INTEGER;
      const slotB = slotOrder.get(b.exerciseKey) ?? Number.MAX_SAFE_INTEGER;
      if (slotA !== slotB) return slotA - slotB;
      if (a.order !== b.order) return a.order - b.order;
      const cA = a.completedAt ?? 0;
      const cB = b.completedAt ?? 0;
      if (cA !== cB) return cA - cB;
      return a.id.localeCompare(b.id);
    });

    // Group completed working sets by exerciseId (one entry per exerciseId per workout).
    const grouped = new Map<ExerciseId, TableRecord<'sets'>[]>();
    for (const s of workoutSets) {
      const list = grouped.get(s.exerciseId);
      if (list === undefined) grouped.set(s.exerciseId, [s]);
      else list.push(s);
    }

    const lifts: FatigueSession['lifts'][number][] = [];
    for (const [exerciseId, exSets] of grouped) {
      if (exSets.length === 0) continue;
      const ex = exercisesById.get(exerciseId) ?? null;

      let bestSet: TableRecord<'sets'> | null = null;
      let bestLoadKg: number | null = null;
      let bestE1rmKg: number | null = null;

      for (const s of exSets) {
        const loadKg = ex
          ? progressionLoadKg(s, ex, bwKg)
          : s.weight !== null
            ? (() => {
                const kg = toKg(s.weight);
                return Number.isFinite(kg) && kg > 0 ? kg : null;
              })()
            : null;
        const est = e1rm({
          loadKg,
          reps: s.reps,
          rir: s.rir,
          rpe: s.rpe,
          kind: s.kind,
        });
        if (est !== null && Number.isFinite(est) && est > 0) {
          if (bestE1rmKg === null || est > bestE1rmKg) {
            bestE1rmKg = est;
            bestSet = s;
            bestLoadKg = loadKg;
          }
        }
      }

      if (bestSet !== null && bestE1rmKg !== null) {
        lifts.push({
          id: exerciseId,
          loadKg: bestLoadKg ?? 0,
          e1rmKg: bestE1rmKg,
          rpe: setRpeValue(bestSet),
        });
      } else {
        const lastSet = exSets[exSets.length - 1];
        if (!lastSet) continue;
        const lastLoadKg = ex
          ? progressionLoadKg(lastSet, ex, bwKg)
          : lastSet.weight !== null
            ? (() => {
                const kg = toKg(lastSet.weight);
                return Number.isFinite(kg) && kg > 0 ? kg : null;
              })()
            : null;
        lifts.push({
          id: exerciseId,
          loadKg: lastLoadKg ?? 0,
          e1rmKg: null,
          rpe: setRpeValue(lastSet),
        });
      }
    }

    return {
      daysAgo,
      readiness: w.readiness,
      lifts,
    };
  });
}

/**
 * Computes `weeksSinceDeload = Math.floor(diffDays(from, today) / 7)`, where `from` is the `day`
 * of the latest completed `isDeload: true` workout, else of the first completed workout, and `0`
 * when there is no completed workout. Never returns `NaN` or a negative number.
 */
export function computeWeeksSinceDeload(
  completedWorkouts: readonly TableRecord<'workouts'>[],
  today: Day,
): number {
  let latestDeloadDay: Day | null = null;
  let earliestCompletedDay: Day | null = null;

  for (const w of completedWorkouts) {
    if (w.deleted || w.status !== 'completed') continue;
    if (earliestCompletedDay === null || w.day < earliestCompletedDay) {
      earliestCompletedDay = w.day;
    }
    if (w.isDeload && (latestDeloadDay === null || w.day > latestDeloadDay)) {
      latestDeloadDay = w.day;
    }
  }

  const from = latestDeloadDay ?? earliestCompletedDay;
  if (from === null) return 0;

  const span = diffDays(from, today);
  const weeks = Math.floor(span / 7);
  return Number.isFinite(weeks) ? Math.max(0, weeks) : 0;
}

export interface EvaluateDeloadInput extends BuildFatigueSessionsInput {
  readonly deloadEveryWeeks: number | null;
}

export function evaluateDeloadSignals(input: EvaluateDeloadInput): {
  readonly signals: DeloadSignalsResult;
  readonly weeksSinceDeload: number;
  readonly sessions: readonly FatigueSession[];
} {
  const sessions = buildFatigueSessions(input);
  const weeksSinceDeload = computeWeeksSinceDeload(input.completedWorkouts, input.today);
  const signals = deloadSignals(sessions, weeksSinceDeload, input.deloadEveryWeeks);
  return { signals, weeksSinceDeload, sessions };
}

// ----------------------------------------------------------------------------------------------------------
// Snooze state (`program.schemeState.deloadDismissedUntil` or session memory when no program active)
// ----------------------------------------------------------------------------------------------------------

export function readDeloadDismissedUntil(
  schemeState: Readonly<Record<string, unknown>> | null | undefined,
): Day | null {
  if (!schemeState) return null;
  const raw = schemeState['deloadDismissedUntil'];
  return typeof raw === 'string' && isDay(raw) ? raw : null;
}

export function withDeloadDismissedUntil(
  schemeState: Readonly<Record<string, unknown>>,
  today: Day,
): Record<string, unknown> {
  return {
    ...schemeState,
    deloadDismissedUntil: addDays(today, 7),
  };
}

export function isDeloadBannerVisible(
  signals: Pick<DeloadSignalsResult, 'suggest'>,
  today: Day,
  dismissedUntil: Day | null,
): boolean {
  if (!signals.suggest) return false;
  return today >= (dismissedUntil ?? '');
}

// In-memory session-only snooze store (used ONLY when no active program exists; never localStorage).
let sessionDismissedUntil: Day | null = null;
const sessionListeners = new Set<() => void>();

function notifySessionDismissal(): void {
  for (const listener of sessionListeners) {
    listener();
  }
}

function subscribeSessionDismissal(listener: () => void): () => void {
  sessionListeners.add(listener);
  return () => {
    sessionListeners.delete(listener);
  };
}

export function getSessionDeloadDismissedUntil(): Day | null {
  return sessionDismissedUntil;
}

export function setSessionDeloadDismissedUntil(day: Day | null): void {
  if (sessionDismissedUntil === day) return;
  sessionDismissedUntil = day;
  notifySessionDismissal();
}

export function resetSessionDeloadDismissalForTests(): void {
  sessionDismissedUntil = null;
  notifySessionDismissal();
}

export function useSessionDeloadDismissedUntil(): Day | null {
  return useSyncExternalStore(
    subscribeSessionDismissal,
    getSessionDeloadDismissedUntil,
    getSessionDeloadDismissedUntil,
  );
}

function programPutInput(program: TableRecord<'programs'>): PutInput<'programs'> {
  return {
    id: program.id,
    name: program.name,
    templateId: program.templateId,
    routineIds: program.routineIds,
    schedule: program.schedule,
    startDay: program.startDay,
    deloadEveryWeeks: program.deloadEveryWeeks,
    active: program.active,
    endedDay: program.endedDay,
    schemeState: program.schemeState,
  };
}

/**
 * Dismisses the deload banner for 7 days (`addDays(today, 7)`):
 * - When an active writable program exists: persists `deloadDismissedUntil` inside `program.schemeState`,
 *   spreading all existing keys (`trainingMaxes`, `skippedDays`, `rotationCursor`, `hiddenGymNotices`, etc.).
 * - Otherwise: keeps the dismissal in module memory for the current session only (zero `localStorage` keys).
 */
export async function dismissDeloadForWeek(
  activeProgram: TableRecord<'programs'> | null | undefined,
  today: Day = todayDay(),
): Promise<Day> {
  const until = addDays(today, 7);
  if (activeProgram && !activeProgram.deleted && !isReadOnlyRecord('programs', activeProgram)) {
    await put('programs', {
      ...programPutInput(activeProgram),
      schemeState: withDeloadDismissedUntil(activeProgram.schemeState, today),
    });
    return until;
  }
  setSessionDeloadDismissedUntil(until);
  return until;
}

// ----------------------------------------------------------------------------------------------------------
// Deload prescription transform (`deloadPrescription`, B6b-2 §2)
// ----------------------------------------------------------------------------------------------------------

export interface ApplyDeloadToSlotTargetInput {
  readonly target: WorkoutExercise['target'];
  readonly incrementKg: number;
  readonly massUnit: MassUnit;
}

/**
 * Transforms a single slot's `target` (`sets` and `suggestion`) using core `deloadPrescription`:
 * - A slot with no working `PlannedSet` (`kind !== 'warmup'`) is returned unchanged.
 * - Warm-ups stay untouched; only the first `rx.sets` working sets (`−50%`, min 1) stay.
 * - Loaded slot (working load > 0 kg from `target.suggestion.load`, else first working `PlannedSet.load`):
 *   replaces load of kept working sets & `target.suggestion` with −10% `roundLoadDownOnTie` load; keeps `rir`.
 * - Unloaded / bodyweight / assisted slot (`<= 0 kg` or `null`): passes `loadKg: 0`, keeps loads;
 *   when first working set's `rir` is non-null, writes `Math.min(10, alternativeRir)` to kept working sets.
 * - Stamps `suggestion.reason = 'deload'`.
 */
export function applyDeloadToSlotTarget(
  input: ApplyDeloadToSlotTargetInput,
): WorkoutExercise['target'] {
  const { target, incrementKg, massUnit } = input;
  const workingSets = target.sets.filter((ps) => ps.kind !== 'warmup');
  if (workingSets.length === 0) {
    return target;
  }

  const firstWorking = workingSets[0];
  const rawLoad = target.suggestion?.load ?? firstWorking?.load ?? null;
  const workingLoadKg = rawLoad !== null ? toKg(rawLoad) : 0;
  const hasPositiveLoad = Number.isFinite(workingLoadKg) && workingLoadKg > 0;
  const safeIncrementKg = Number.isFinite(incrementKg) && incrementKg > 0 ? incrementKg : 2.5;

  if (hasPositiveLoad) {
    const rx = deloadPrescription(workingSets.length, workingLoadKg, safeIncrementKg);
    if (!rx) return target;

    const unit = rawLoad ? rawLoad.unit : massUnit;
    const nextLoad = kgToDisplayLoad(rx.loadKg, unit);
    const nextSets: PlannedSet[] = [];
    let keptWorking = 0;
    for (const ps of target.sets) {
      if (ps.kind === 'warmup') {
        nextSets.push({ ...ps });
        continue;
      }
      if (keptWorking < rx.sets) {
        nextSets.push({ ...ps, load: nextLoad });
        keptWorking += 1;
      }
    }

    const nextSuggestion: Suggestion = {
      load: nextLoad,
      reps: target.suggestion?.reps ?? firstWorking?.reps?.min ?? null,
      reason: 'deload',
    };

    return {
      sets: nextSets,
      suggestion: nextSuggestion,
    };
  }

  const firstRir = firstWorking?.rir ?? null;
  const rx = deloadPrescription(
    workingSets.length,
    0,
    safeIncrementKg,
    firstRir !== null ? firstRir : undefined,
  );
  if (!rx) return target;

  const nextRir =
    firstRir !== null && rx.alternativeRir !== null ? Math.min(10, rx.alternativeRir) : null;

  const nextSets: PlannedSet[] = [];
  let keptWorking = 0;
  for (const ps of target.sets) {
    if (ps.kind === 'warmup') {
      nextSets.push({ ...ps });
      continue;
    }
    if (keptWorking < rx.sets) {
      nextSets.push(firstRir !== null ? { ...ps, rir: nextRir } : { ...ps });
      keptWorking += 1;
    }
  }

  const nextSuggestion: Suggestion = {
    load: rawLoad,
    reps: target.suggestion?.reps ?? firstWorking?.reps?.min ?? null,
    reason: 'deload',
  };

  return {
    sets: nextSets,
    suggestion: nextSuggestion,
  };
}

export interface ApplyDeloadToWorkoutSlotsInput {
  readonly slots: readonly WorkoutExercise[];
  readonly routineSlots?: readonly RoutineExercise[] | undefined;
  readonly exercisesById: ReadonlyMap<ExerciseId, ExerciseRecord>;
  readonly prefsByExId: ReadonlyMap<ExerciseId, TableRecord<'exercisePrefs'>>;
  readonly massUnit: MassUnit;
}

/**
 * Applies `applyDeloadToSlotTarget` to every slot independently (including duplicate `exerciseId` slots),
 * using the same `incrementKg` lookup B6b-1 uses (`resolveProgressionIncrementKg`).
 */
export function applyDeloadToWorkoutSlots(
  input: ApplyDeloadToWorkoutSlotsInput,
): WorkoutExercise[] {
  const { slots, routineSlots, exercisesById, prefsByExId, massUnit } = input;
  const routineByKey = new Map<string, RoutineExercise>(
    (routineSlots ?? []).map((rs) => [rs.key, rs]),
  );

  return slots.map((slot) => {
    const ex = exercisesById.get(slot.exerciseId) ?? null;
    const pref = prefsByExId.get(slot.exerciseId) ?? null;
    const rSlot = routineByKey.get(slot.key);
    const incrementKg = ex
      ? resolveProgressionIncrementKg(
          rSlot ?? { progression: { rule: 'double', increment: null } },
          ex,
          pref,
          massUnit,
        )
      : pref?.increment != null
        ? toKg(pref.increment)
        : defaultIncrementKg('barbell', massUnit);

    return {
      ...slot,
      target: applyDeloadToSlotTarget({
        target: slot.target,
        incrementKg,
        massUnit,
      }),
    };
  });
}

// ----------------------------------------------------------------------------------------------------------
// Live React hook for `/train` and WorkoutLoggerPage banners (K25 separate single-store reads)
// ----------------------------------------------------------------------------------------------------------

export interface DeloadBannerState {
  readonly loading: boolean;
  readonly visible: boolean;
  readonly message: string;
  readonly signals: DeloadSignalsResult | null;
  readonly weeksSinceDeload: number;
  readonly activeProgram: TableRecord<'programs'> | null;
  readonly dismiss: () => Promise<void>;
}

export function useDeloadBannerState(todayOverride?: Day, locale?: string): DeloadBannerState {
  const currentDay = useCurrentDay();
  const today = todayOverride ?? currentDay;
  const completedWorkouts = useCompletedWorkouts();
  // Only the sets of the fatigue window's workouts (K68): reading the whole table re-ran on every set write and held
  // up the tick of a set on a large history. The read returns the workouts and day it used, and the banner is
  // evaluated from that snapshot: while a new window's read is in flight (a workout finishes, the day rolls over) the
  // previous whole result stays, never new workouts mixed with old sets and never a flash back to loading.
  const windowSets = useLiveQuery(async () => {
    if (completedWorkouts === undefined) return undefined;
    const ids = selectFatigueWorkouts(completedWorkouts, today).map((w) => w.id);
    return { completedWorkouts, today, sets: await listSetsOfWorkouts(ids) };
  }, [completedWorkouts, today]);
  const { byId: exercisesById } = useAllExercises();
  const activeProgram = useActiveProgram();
  const weightMetrics = useByIndex('bodyMetrics', '[kind+loggedAt]', {
    between: [
      ['weight', 0],
      ['weight', Number.MAX_SAFE_INTEGER],
    ],
  });
  const sessionDismissed = useSessionDeloadDismissedUntil();

  const loading =
    completedWorkouts === undefined ||
    windowSets === undefined ||
    activeProgram === undefined ||
    weightMetrics === undefined;

  const evaluated = useMemo(() => {
    if (loading) return null;
    const { bodyweightKgOn } = buildTrendWeightLookup(weightMetrics);
    return evaluateDeloadSignals({
      completedWorkouts: windowSets.completedWorkouts,
      allSets: windowSets.sets,
      exercisesById,
      bodyweightKgOn,
      today: windowSets.today,
      deloadEveryWeeks: activeProgram?.deloadEveryWeeks ?? null,
    });
  }, [activeProgram, exercisesById, loading, weightMetrics, windowSets]);

  const dismissedUntil =
    activeProgram && !activeProgram.deleted && !isReadOnlyRecord('programs', activeProgram)
      ? readDeloadDismissedUntil(activeProgram.schemeState)
      : sessionDismissed;

  const visible =
    evaluated !== null && isDeloadBannerVisible(evaluated.signals, today, dismissedUntil);

  const message =
    evaluated !== null
      ? formatDeloadBannerMessage(
          evaluated.signals,
          activeProgram?.deloadEveryWeeks ?? null,
          locale,
        )
      : '';

  const dismiss = async () => {
    await dismissDeloadForWeek(activeProgram ?? null, today);
  };

  return {
    loading,
    visible,
    message,
    signals: evaluated?.signals ?? null,
    weeksSinceDeload: evaluated?.weeksSinceDeload ?? 0,
    activeProgram: activeProgram ?? null,
    dismiss,
  };
}
