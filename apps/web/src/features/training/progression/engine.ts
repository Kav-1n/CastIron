/**
 * Progression target computation and RPE backoff helper (PRD PG-4, PG-6; B6b-1 deliverable 5).
 *
 * Bridges Dexie records (`workouts`, `sets`, `routines`, `programs`, `exercisePrefs`, `settings`)
 * to `@castiron/core/training` (`progression`, `rpeBackoff`, `defaultIncrementKg`, `bodyweightLoadKg`,
 * `roundLoadDownOnTie`) and `progression/schemes.ts` (5/3/1, GZCLP).
 *
 * Key invariants:
 * - Chronological `Exposure[]` (oldest first) from `completed` workouts only (active/discarded/deleted ignored).
 * - Per-hand `availableLoadsKg` from `settings.equipment.dumbbells` — NEVER doubles dumbbell loads in progression.
 * - `targetRpe` = `10 - rir` of the slot's first working `PlannedSet`, or `null` when that `rir` is null.
 * - `paused: pref?.progressionPaused === true`.
 */
import {
  toKg,
  type Day,
  type ExerciseId,
  type MassUnit,
  type Measure,
  type PlannedSet,
  type RoutineExercise,
  type SettingsFields,
  type Suggestion,
  type TableRecord,
  type WorkoutExercise,
} from '@castiron/core/schema';
import {
  bodyweightLoadKg,
  defaultIncrementKg,
  progression,
  rpeBackoff,
  type Exposure,
  type LiftSet,
  type ProgressionInput,
} from '@castiron/core/training';
import { kgToLb, roundToStep } from '@castiron/core/units';
import { type ExerciseRecord } from '../data';
import { targetRpeFromPlannedSets } from './copy';
import {
  mainLiftForExerciseId,
  prescribe531Sets,
  prescribeGzclpSets,
  readSchemeState531,
  readSchemeStateGzclp,
  resolve531MainLiftForDay,
  resolveGzclpTierForDay,
  week531ForDayIndex,
} from './schemes';

export interface BuildExposuresContext {
  readonly exercise: ExerciseRecord;
  readonly completedWorkouts: readonly TableRecord<'workouts'>[];
  readonly setsForExercise: readonly TableRecord<'sets'>[];
  readonly bodyweightKgOn: (day: Day) => number | null;
}

/**
 * Resolves a set's progression load in kg:
 * - External load (`barbell`, `dumbbell`, `stack`, `plateLoaded`): per-hand for dumbbells (NEVER doubled!).
 * - Bodyweight load (`loadType === 'bodyweight'`): system load via `bodyweightLoadKg(bwKg, fraction, addedKg)`.
 * - `loadType === 'none'`: returns `null`.
 */
export function progressionLoadKg(
  set: Pick<TableRecord<'sets'>, 'weight'>,
  exercise: Pick<ExerciseRecord, 'loadType' | 'bodyweightFraction'>,
  bodyweightKg: number | null,
): number | null {
  if (exercise.loadType === 'none') return null;
  if (exercise.loadType === 'bodyweight') {
    if (bodyweightKg === null || bodyweightKg <= 0) return null;
    const addedKg = set.weight !== null ? toKg(set.weight) : 0;
    return bodyweightLoadKg(bodyweightKg, exercise.bodyweightFraction, addedKg);
  }
  if (set.weight === null) return null;
  const kg = toKg(set.weight);
  return Number.isFinite(kg) && kg > 0 ? kg : null;
}

/**
 * Converts completed workouts + live sets for one exercise into chronological `Exposure[]` (oldest first).
 * Ignores active, discarded, and deleted workouts, and ignores deleted or incomplete sets.
 */
export function buildExerciseExposures(ctx: BuildExposuresContext): Exposure[] {
  const { exercise, completedWorkouts, setsForExercise, bodyweightKgOn } = ctx;

  const workoutById = new Map<string, TableRecord<'workouts'>>();
  for (const w of completedWorkouts) {
    if (!w.deleted && w.status === 'completed') {
      workoutById.set(w.id, w);
    }
  }

  const setsByWorkout = new Map<string, TableRecord<'sets'>[]>();
  for (const s of setsForExercise) {
    if (s.deleted || s.completedAt === null || s.exerciseId !== exercise.id) continue;
    if (!workoutById.has(s.workoutId)) continue;
    const list = setsByWorkout.get(s.workoutId);
    if (list === undefined) setsByWorkout.set(s.workoutId, [s]);
    else list.push(s);
  }

  const orderedWorkouts = [...setsByWorkout.keys()]
    .map((id) => workoutById.get(id))
    .filter((w): w is TableRecord<'workouts'> => w !== undefined)
    .sort((a, b) => a.startedAt - b.startedAt || a.id.localeCompare(b.id));

  const exposures: Exposure[] = [];
  for (const w of orderedWorkouts) {
    const sets = [...(setsByWorkout.get(w.id) ?? [])].sort((a, b) => a.order - b.order);
    const workingSets = sets.filter((s) => s.kind !== 'warmup' && s.kind !== 'drop');
    if (workingSets.length === 0) continue;

    const bwKg = w.bodyweight !== null ? toKg(w.bodyweight) : bodyweightKgOn(w.day);
    const liftSets: LiftSet[] = workingSets.map((s) => ({
      loadKg: progressionLoadKg(s, exercise, bwKg),
      reps: s.reps,
      rir: s.rir,
      rpe: s.rpe,
      kind: s.kind,
    }));

    const loads = liftSets
      .map((s) => s.loadKg)
      .filter((v): v is number => v !== null && Number.isFinite(v) && v > 0);
    if (loads.length === 0) continue;

    // Use the session's top working load as the exposure's loadKg.
    const topLoadKg = Math.max(...loads);
    const matchingSlot = w.exercises.find((slot) => slot.exerciseId === exercise.id);
    const plannedWorking = matchingSlot?.target.sets.filter((ps) => ps.kind === 'working') ?? [];
    const expectedSets = plannedWorking.length > 0 ? plannedWorking.length : undefined;
    const expectedRepMin = plannedWorking[0]?.reps?.min;

    exposures.push({
      loadKg: topLoadKg,
      sets: liftSets,
      ...(expectedSets !== undefined ? { expectedSets } : {}),
      ...(expectedRepMin !== undefined ? { expectedRepMin } : {}),
      isDeload: w.isDeload,
    });
  }

  return exposures;
}

/** Resolves the barbell origin in kg for plate-grid rounding, or `0` for non-barbell exercises. */
export function resolveBarOriginKg(
  exercise: Pick<ExerciseRecord, 'loadType'>,
  pref: Pick<TableRecord<'exercisePrefs'>, 'barId'> | null | undefined,
  settings: Pick<SettingsFields, 'equipment'>,
): number {
  if (exercise.loadType !== 'barbell') return 0;
  const bar =
    (pref?.barId ? settings.equipment.bars.find((b) => b.id === pref.barId) : undefined) ??
    settings.equipment.bars[0];
  return bar ? toKg(bar.weight) : 20;
}

/**
 * Resolves per-hand `availableLoadsKg` from `settings.equipment.dumbbells` for dumbbell exercises.
 * Returns `undefined` when not a dumbbell exercise or no dumbbell inventory is configured.
 */
export function resolveDumbbellLoadsKg(
  exercise: Pick<ExerciseRecord, 'equipment' | 'loadType'>,
  settings: Pick<SettingsFields, 'equipment'>,
): readonly number[] | undefined {
  if (exercise.equipment !== 'dumbbell' && exercise.loadType !== 'dumbbell') return undefined;
  const list = settings.equipment.dumbbells;
  if (list.length === 0) return undefined;
  const loadsKg = list
    .map((m) => toKg(m))
    .filter((v) => Number.isFinite(v) && v > 0)
    .sort((a, b) => a - b);
  return loadsKg.length > 0 ? loadsKg : undefined;
}

/** Resolves progression increment in kg: slot override → exercisePref → exercise default → core default. */
export function resolveProgressionIncrementKg(
  slot: Pick<RoutineExercise, 'progression'>,
  exercise: Pick<ExerciseRecord, 'equipment' | 'defaultIncrement'>,
  pref: Pick<TableRecord<'exercisePrefs'>, 'increment'> | null | undefined,
  massUnit: MassUnit,
): number {
  if (slot.progression.increment !== null) {
    return toKg(slot.progression.increment);
  }
  if (pref?.increment != null) {
    return toKg(pref.increment);
  }
  const exInc = exercise.defaultIncrement[massUnit];
  if (Number.isFinite(exInc) && exInc > 0) {
    return toKg({ value: exInc, unit: massUnit });
  }
  return defaultIncrementKg(exercise.equipment, massUnit);
}

/** Converts a kg load into a `Measure<MassUnit>` in the user's display unit (rounded cleanly for lb). */
export function kgToDisplayLoad(loadKg: number, massUnit: MassUnit): Measure<MassUnit> {
  if (massUnit === 'kg') {
    return { value: Number(loadKg.toFixed(2)), unit: 'kg' };
  }
  const rawLb = kgToLb(loadKg);
  return { value: Number(roundToStep(rawLb, 0.5).toFixed(2)), unit: 'lb' };
}

/**
 * Converts a kg load into an external load measure for bodyweight exercises by subtracting
 * `bodyweightKg * bodyweightFraction` (may be negative for assisted work).
 */
function systemKgToStoredLoad(
  systemKg: number,
  exercise: Pick<ExerciseRecord, 'loadType' | 'bodyweightFraction'>,
  currentBodyweightKg: number | null,
  massUnit: MassUnit,
): Measure<MassUnit> {
  if (
    exercise.loadType === 'bodyweight' &&
    currentBodyweightKg !== null &&
    currentBodyweightKg > 0
  ) {
    const addedKg = systemKg - currentBodyweightKg * exercise.bodyweightFraction;
    return kgToDisplayLoad(addedKg, massUnit);
  }
  return kgToDisplayLoad(systemKg, massUnit);
}

export interface ComputeSlotTargetInput {
  readonly slot: RoutineExercise;
  readonly slotIndex: number;
  readonly exercise: ExerciseRecord | null;
  readonly pref: TableRecord<'exercisePrefs'> | null | undefined;
  readonly settings: SettingsFields;
  readonly exposures: readonly Exposure[];
  readonly currentBodyweightKg: number | null;
  readonly program?: TableRecord<'programs'> | null | undefined;
  readonly programDayIndex?: number | null | undefined;
}

/**
 * Computes `workoutSlot.target` (`sets` snapshot + `suggestion`) when starting a workout from a routine.
 * Checks 5/3/1 and GZCLP schemes first (when the workout belongs to a 5/3/1 or GZCLP program and this slot
 * is a main lift), otherwise delegates to core `progression(...)`.
 */
export function computeWorkoutSlotTarget(input: ComputeSlotTargetInput): WorkoutExercise['target'] {
  const { slot, exercise, pref, settings, exposures, currentBodyweightKg, program } = input;
  const massUnit = settings.units.mass;

  // 1. Check 5/3/1 scheme by matching the day's canonical main lift (never by slot position).
  if (program && program.templateId === '531') {
    const state531 = readSchemeState531(program.schemeState);
    const lift = resolve531MainLiftForDay(
      input.programDayIndex ?? null,
      program.routineIds.length,
      slot.exerciseId,
    );
    if (state531 && lift && pref?.progressionPaused !== true) {
      const week = week531ForDayIndex(
        input.programDayIndex ?? 0,
        Math.max(1, program.routineIds.length),
      );
      const stepOverride =
        slot.progression.increment !== null
          ? slot.progression.increment.value
          : pref?.increment != null
            ? pref.increment.value
            : undefined;
      const prescribed = prescribe531Sets(state531.trainingMaxes[lift], week, stepOverride);
      if (prescribed) {
        return {
          sets: prescribed.sets,
          suggestion: prescribed.suggestion,
        };
      }
    }
  }

  // 2. Check GZCLP scheme by matching the day's canonical T1/T2 lift (never by slot position).
  if (program && program.templateId === 'gzclp') {
    const stateGzclp = readSchemeStateGzclp(program.schemeState);
    const matched = resolveGzclpTierForDay(
      input.programDayIndex ?? null,
      program.routineIds.length,
      slot.exerciseId,
    );
    if (stateGzclp && matched && pref?.progressionPaused !== true) {
      const liftState =
        matched.tier === 't1' ? stateGzclp.t1[matched.lift] : stateGzclp.t2[matched.lift];
      const prescribed = prescribeGzclpSets(matched.tier, liftState);
      if (prescribed) {
        return {
          sets: prescribed.sets,
          suggestion: prescribed.suggestion,
        };
      }
    }
  }

  // 3. Standard progression via `@castiron/core/training` `progression(...)`.
  const snapshotSets: PlannedSet[] = slot.sets.map((s) => ({ ...s }));
  const workingPlanned = snapshotSets.filter((s) => s.kind === 'working');
  const firstWorking = workingPlanned[0];

  if (!exercise || !firstWorking || slot.progression.rule === 'none') {
    return { sets: snapshotSets, suggestion: null };
  }

  const repMin = firstWorking.reps?.min ?? 1;
  const repMax = firstWorking.reps?.max ?? repMin;
  const targetRir = firstWorking.rir;
  const targetRpe = targetRpeFromPlannedSets(snapshotSets);
  const incrementKg = resolveProgressionIncrementKg(slot, exercise, pref, massUnit);
  const originKg = resolveBarOriginKg(exercise, pref, settings);
  const availableLoadsKg = resolveDumbbellLoadsKg(exercise, settings);

  // Trailing deload sessions never advance progression or replace the working-load baseline (PG-5).
  let effectiveHistory = exposures;
  while (effectiveHistory.length > 0 && effectiveHistory[effectiveHistory.length - 1]?.isDeload) {
    effectiveHistory = effectiveHistory.slice(0, -1);
  }

  const progInput: ProgressionInput = {
    rule: slot.progression.rule,
    repMin,
    repMax,
    incrementKg,
    originKg,
    targetRir,
    targetRpe,
    paused: pref?.progressionPaused === true,
    history: effectiveHistory,
    ...(availableLoadsKg ? { availableLoadsKg } : {}),
  };

  const result = progression(progInput);
  if (!result) {
    return { sets: snapshotSets, suggestion: null };
  }

  const suggestedLoad = systemKgToStoredLoad(
    result.loadKg,
    exercise,
    currentBodyweightKg,
    massUnit,
  );
  const suggestedReps = result.reps[0] ?? repMin;

  const suggestion: Suggestion = {
    load: suggestedLoad,
    reps: suggestedReps,
    reason: result.reason,
  };

  return {
    sets: snapshotSets,
    suggestion,
  };
}

export interface ComputeRpeBackoffInput {
  readonly slot: WorkoutExercise;
  readonly rule: 'double' | 'linear' | 'rpe' | 'none';
  readonly topLoad: Measure<MassUnit>;
  readonly loggedRpe: number;
  readonly exercise: ExerciseRecord;
  readonly pref: TableRecord<'exercisePrefs'> | null | undefined;
  readonly settings: SettingsFields;
  readonly incrementOverride?: Measure<MassUnit> | null | undefined;
}

/**
 * Computes the RPE-backoff adjusted load for remaining unchecked working sets after a top set logs RPE.
 * Applies ONLY when `rule === 'rpe'` and the slot's first working planned set has a non-null `rir`.
 */
export function computeRpeBackoffLoad(input: ComputeRpeBackoffInput): Measure<MassUnit> | null {
  if (input.rule !== 'rpe') return null;
  const targetRpe = targetRpeFromPlannedSets(input.slot.target.sets);
  if (targetRpe === null) return null;

  const massUnit = input.settings.units.mass;
  const topLoadKg = toKg(input.topLoad);
  const firstWorking = input.slot.target.sets.find((s) => s.kind === 'working');
  const repMin = firstWorking?.reps?.min ?? 1;
  const repMax = firstWorking?.reps?.max ?? repMin;
  const incrementKg = resolveProgressionIncrementKg(
    { progression: { rule: 'rpe', increment: input.incrementOverride ?? null } },
    input.exercise,
    input.pref,
    massUnit,
  );
  const originKg = resolveBarOriginKg(input.exercise, input.pref, input.settings);
  const availableLoadsKg = resolveDumbbellLoadsKg(input.exercise, input.settings);

  const backoffKg = rpeBackoff(
    {
      rule: 'rpe',
      repMin,
      repMax,
      incrementKg,
      originKg,
      targetRpe,
      history: [],
      ...(availableLoadsKg ? { availableLoadsKg } : {}),
    },
    topLoadKg,
    input.loggedRpe,
    targetRpe,
  );

  if (backoffKg === null) return null;
  return kgToDisplayLoad(backoffKg, input.topLoad.unit);
}

/** Finds the top working load from a list of completed sets (for `{delta}` formatting in reason banner). */
export function topWorkingLoadOfSets(
  sets: readonly Pick<TableRecord<'sets'>, 'deleted' | 'completedAt' | 'kind' | 'weight'>[],
): Measure<MassUnit> | null {
  let best: Measure<MassUnit> | null = null;
  let bestKg = -1;
  for (const s of sets) {
    if (s.deleted || s.completedAt === null || s.kind === 'warmup' || s.kind === 'drop') continue;
    if (s.weight === null) continue;
    const kg = toKg(s.weight);
    if (kg > bestKg) {
      bestKg = kg;
      best = s.weight;
    }
  }
  return best;
}

/** Helper to check if a given exerciseId is one of the 4 main barbell lifts. */
export function isMainBarbellLift(exerciseId: ExerciseId): boolean {
  return mainLiftForExerciseId(exerciseId) !== null;
}
