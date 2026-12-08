/**
 * Program & workout-start write orchestration (PRD PG-2, PG-3, PG-4, PG-8, TD-2; B6b-1 D3–D6).
 *
 * All reads use separate single-store queries (K25); all multi-record writes run in one `putMany`.
 */
import {
  toKg,
  type Day,
  type GymAdapt,
  type GymProfile,
  type ProgramSchedule,
  type ProgramTemplate,
  type RoutineExercise,
  type TableRecord,
  type WorkoutExercise,
} from '@castiron/core/schema';
import { activeGym } from '@castiron/core/training';
import {
  getRecord,
  getSettings,
  listAll,
  listByIndex,
  put,
  putMany,
  type PutInput,
  type WriteOp,
} from '@/db';
import { todayDay } from '@/lib/dates';
import { startEmptyWorkout } from '../actions';
import {
  buildTrendWeightLookup,
  listAllExercises,
  listActiveWorkouts,
  type ExerciseRecord,
} from '../data';
import { getSubstitutionLookup } from '../gyms';
import { applyDeloadToWorkoutSlots } from '../progression/deload';
import type { ReadinessScore } from '../progression/copy';
import { buildExerciseExposures, computeWorkoutSlotTarget } from '../progression/engine';
import {
  advance531OnWorkoutComplete,
  advanceGzclpOnWorkoutComplete,
  readSchemeState531,
  readSchemeStateGzclp,
  resolve531MainLiftForDay,
  resolveGzclpTierForDay,
  week531ForDayIndex,
  type CompletedGzclpSlot,
  type GzclpTier,
} from '../progression/schemes';
import { getActiveProgram, routineToPutInput } from '../routines/data';
import { validateRoutineSizeGuard } from '../routines/sizeGuard';
import { checkWorkoutSize } from '../sizeGuards';
import {
  adaptRoutineSlotsToGym,
  findUnfittingRoutineSlots,
  previewProgramAdaptForGym,
  programTemplateOps,
} from './adapt';
import {
  buildRotationAdvanceSchemeState,
  buildSkippedSchemeState,
  resolveUpNext,
  withHiddenGymNotice,
} from './schedule';

export function programToPutInput(program: TableRecord<'programs'>): PutInput<'programs'> {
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

// ----------------------------------------------------------------------------------------------------------
// Instantiate a starter template (exported from `features/training/index.ts`)
// ----------------------------------------------------------------------------------------------------------

export interface InstantiateProgramTemplateOptions {
  readonly startDay?: Day;
  readonly gym?: GymProfile;
  readonly name?: string;
  readonly schedule?: ProgramSchedule;
  readonly deloadEveryWeeks?: number | null;
  readonly schemeState?: Record<string, unknown>;
}

/**
 * Instantiates one of the 5 starter templates fitted to `gym` (default: active gym),
 * writing all routines, the new active program, and ending any previously active program
 * in ONE `putMany` transaction.
 */
export async function instantiateProgramTemplate(
  templateId: ProgramTemplate,
  options: InstantiateProgramTemplateOptions = {},
): Promise<{
  readonly programId: string;
  readonly routineIds: readonly string[];
}> {
  const [settings, lookup, activeProgram] = await Promise.all([
    getSettings(),
    getSubstitutionLookup(),
    getActiveProgram(),
  ]);
  const gym = options.gym ?? activeGym(settings.gyms);
  const startDay = options.startDay ?? todayDay();

  const built = programTemplateOps({
    templateId,
    startDay,
    gym,
    lookup,
    activeProgram,
    massUnit: settings.units.mass,
    ...(options.name !== undefined ? { name: options.name } : {}),
    ...(options.schedule !== undefined ? { schedule: options.schedule } : {}),
    ...(options.deloadEveryWeeks !== undefined
      ? { deloadEveryWeeks: options.deloadEveryWeeks }
      : {}),
    ...(options.schemeState !== undefined ? { schemeState: options.schemeState } : {}),
  });

  await putMany(built.ops);
  return { programId: built.programId, routineIds: built.routineIds };
}

// ----------------------------------------------------------------------------------------------------------
// Start workout from a routine (with optional gym adaptation & progression prefill)
// ----------------------------------------------------------------------------------------------------------

export interface StartWorkoutFromRoutineOptions {
  readonly routine: TableRecord<'routines'>;
  readonly program?: TableRecord<'programs'> | null;
  readonly programDayIndex?: number | null;
  /** When `true`, fits the routine's slots to `gym` for this session only and stores `gymAdapt`. */
  readonly adaptToGym?: boolean;
  readonly gym?: GymProfile;
  readonly now?: Date;
  readonly readiness?: ReadinessScore | null;
  readonly isDeload?: boolean;
}

/**
 * Starts a workout from `routine`, computing progression targets (`target.sets` + `target.suggestion`)
 * for each slot using chronological history of completed workouts (each exercise — including gym
 * substitutes — prefills from its own history).
 *
 * Enforces the `g:source` invariant (`programId` and `programDayIndex` are both set or both `null`)
 * and `gymAdapt` rules (`{ gymId, swappedKeys, leftOutKeys }` only when adapted, else `null`).
 */
export async function startWorkoutFromRoutine(
  options: StartWorkoutFromRoutineOptions,
): Promise<TableRecord<'workouts'>> {
  const now = options.now ?? new Date();
  const day = todayDay(now);

  // Separate parallel single-store reads (K25).
  const [settings, exercises, prefsRows, completedWorkouts, allSets, weightMetrics, lookup] =
    await Promise.all([
      getSettings(),
      listAllExercises(),
      listAll('exercisePrefs'),
      listByIndex('workouts', 'status', { equals: 'completed' }),
      listAll('sets'),
      listByIndex('bodyMetrics', '[kind+loggedAt]', {
        between: [
          ['weight', 0],
          ['weight', Number.MAX_SAFE_INTEGER],
        ],
      }),
      options.adaptToGym ? getSubstitutionLookup() : Promise.resolve(null),
    ]);

  const exercisesById = new Map<string, ExerciseRecord>(exercises.map((e) => [e.id, e]));
  const prefsByExId = new Map<string, TableRecord<'exercisePrefs'>>();
  for (const p of prefsRows) {
    if (p.deleted) continue;
    const prev = prefsByExId.get(p.exerciseId);
    if (!prev || p.hlc > prev.hlc || (p.hlc === prev.hlc && p.id > prev.id)) {
      prefsByExId.set(p.exerciseId, p);
    }
  }

  const { bodyweightKgOn, latest } = buildTrendWeightLookup(weightMetrics);
  const currentBwKg = latest?.weightKg ?? null;

  let slotsToUse: readonly RoutineExercise[] = options.routine.exercises;
  let gymAdapt: GymAdapt | null = null;

  if (options.adaptToGym && lookup) {
    const gym = options.gym ?? activeGym(settings.gyms);
    const adapted = adaptRoutineSlotsToGym(options.routine.exercises, gym, lookup);
    slotsToUse = adapted.slots;
    if (adapted.swappedKeys.length > 0 || adapted.leftOutKeys.length > 0) {
      gymAdapt = {
        gymId: gym.id,
        swappedKeys: [...adapted.swappedKeys],
        leftOutKeys: [...adapted.leftOutKeys],
      };
    }
  }

  const program = options.program ?? null;
  const hasProgramSource =
    program !== null && options.programDayIndex !== undefined && options.programDayIndex !== null;
  const programId = hasProgramSource ? program.id : null;
  const programDayIndex = hasProgramSource ? options.programDayIndex : null;

  // Determine whether this is a deload session (explicit `Start deload` or 5/3/1 Week 4).
  const is531Deload =
    program !== null &&
    program.templateId === '531' &&
    programDayIndex !== null &&
    week531ForDayIndex(programDayIndex, Math.max(1, program.routineIds.length)) === 4;
  const isDeload = options.isDeload === true || is531Deload;

  // Group completed sets by exerciseId for fast per-slot exposure building.
  const setsByExId = new Map<string, TableRecord<'sets'>[]>();
  for (const s of allSets) {
    if (s.deleted || s.completedAt === null) continue;
    const list = setsByExId.get(s.exerciseId);
    if (list === undefined) setsByExId.set(s.exerciseId, [s]);
    else list.push(s);
  }

  const baseWorkoutExercises: WorkoutExercise[] = slotsToUse.map((slot, slotIndex) => {
    const ex = exercisesById.get(slot.exerciseId) ?? null;
    const pref = prefsByExId.get(slot.exerciseId) ?? null;
    const exposures = ex
      ? buildExerciseExposures({
          exercise: ex,
          completedWorkouts,
          setsForExercise: setsByExId.get(ex.id) ?? [],
          bodyweightKgOn,
        })
      : [];

    const target = computeWorkoutSlotTarget({
      slot,
      slotIndex,
      exercise: ex,
      pref,
      settings,
      exposures,
      currentBodyweightKg: currentBwKg,
      program,
      programDayIndex,
    });

    return {
      key: slot.key,
      exerciseId: slot.exerciseId,
      supersetGroup: slot.supersetGroup,
      restSec: slot.restSec,
      notes: slot.notes,
      target,
    };
  });

  const workoutExercises: WorkoutExercise[] =
    options.isDeload === true
      ? applyDeloadToWorkoutSlots({
          slots: baseWorkoutExercises,
          routineSlots: slotsToUse,
          exercisesById,
          prefsByExId,
          massUnit: settings.units.mass,
        })
      : baseWorkoutExercises;

  const candidate: PutInput<'workouts'> = {
    id: crypto.randomUUID(),
    day,
    startedAt: now.getTime(),
    endedAt: null,
    status: 'active',
    name: options.routine.name.trim() || 'Workout',
    routineId: options.routine.id,
    programId,
    programDayIndex,
    isDeload,
    notes: '',
    readiness: options.readiness ?? null,
    bodyweight: currentBwKg !== null ? { value: Number(currentBwKg.toFixed(2)), unit: 'kg' } : null,
    exercises: workoutExercises,
    gymAdapt,
  };

  const check = checkWorkoutSize(candidate);
  if (!check.ok) {
    throw new Error(check.reason);
  }

  return put('workouts', candidate);
}

/**
 * Checks whether `routine` fits the active gym without needing the Start sheet.
 * If everything fits (zero unfitting slots), returns `true`; otherwise returns `false`.
 */
export async function routineFitsActiveGym(routine: TableRecord<'routines'>): Promise<boolean> {
  const [settings, lookup] = await Promise.all([getSettings(), getSubstitutionLookup()]);
  const gym = activeGym(settings.gyms);
  return findUnfittingRoutineSlots(routine.exercises, gym, lookup).length === 0;
}

/**
 * Quick action (`Start workout`) entry point (TD-2, PG-3, PG-8):
 * - Resumes active workout if one exists.
 * - Else if an active program has a scheduled routine today (or Up next):
 *   - If all slots fit the active gym, starts it immediately in 1 tap (returns `{ workout }`).
 *   - If some slots don't fit the active gym, returns `{ needsAdaptSheet: true }` so the caller
 *     can open `/train` (or show the start sheet).
 * - Else starts an empty workout.
 */
export interface StartOrResumeScheduledWorkoutOptions {
  readonly now?: Date;
  readonly readiness?: ReadinessScore | null;
  readonly isDeload?: boolean;
  /** When `true` and `settings.training.readinessPrompt` is enabled, returns `{ kind: 'needsReadiness' }` for new starts instead of writing immediately. */
  readonly respectReadinessPrompt?: boolean;
}

export async function startOrResumeScheduledWorkout(
  nowOrOptions: Date | StartOrResumeScheduledWorkoutOptions = {},
): Promise<
  | { readonly kind: 'started'; readonly workout: TableRecord<'workouts'> }
  | { readonly kind: 'needsAdapt'; readonly routineId: string }
  | { readonly kind: 'needsReadiness' }
> {
  const opts: StartOrResumeScheduledWorkoutOptions =
    nowOrOptions instanceof Date ? { now: nowOrOptions } : nowOrOptions;
  const now = opts.now ?? new Date();

  const active = await listActiveWorkouts();
  if (active[0]) {
    return { kind: 'started', workout: active[0] };
  }

  if (opts.respectReadinessPrompt) {
    const settings = await getSettings();
    if (settings.training.readinessPrompt) {
      return { kind: 'needsReadiness' };
    }
  }

  const [program, allWorkouts] = await Promise.all([getActiveProgram(), listAll('workouts')]);
  const upNext = resolveUpNext(program, todayDay(now), undefined, allWorkouts);
  if (upNext) {
    const routine = await getRecord('routines', upNext.routineId);
    if (routine && !routine.deleted) {
      const fits = await routineFitsActiveGym(routine);
      if (!fits) {
        return { kind: 'needsAdapt', routineId: routine.id };
      }
      const workout = await startWorkoutFromRoutine({
        routine,
        program: upNext.program,
        programDayIndex: upNext.programDayIndex,
        now,
        ...(opts.readiness !== undefined ? { readiness: opts.readiness } : {}),
        ...(opts.isDeload !== undefined ? { isDeload: opts.isDeload } : {}),
      });
      return { kind: 'started', workout };
    }
  }

  const empty = await startEmptyWorkout({
    now,
    ...(opts.readiness !== undefined ? { readiness: opts.readiness } : {}),
    ...(opts.isDeload !== undefined ? { isDeload: opts.isDeload } : {}),
  });
  return { kind: 'started', workout: empty };
}

/**
 * Navigation target for the `training.startWorkout` quick action (`features/training/index.ts`):
 * - Active workout present → resumes immediately (`/train/workout/<id>`, never prompts).
 * - `settings.training.readinessPrompt === true` → navigates to `/train?start=1` so the hub opens
 *   the shared `ReadinessPromptSheet` for the up-next (or empty) workout.
 * - Otherwise → starts immediately via `startOrResumeScheduledWorkout`.
 */
export async function runStartWorkoutQuickAction(now?: Date): Promise<string> {
  const result = await startOrResumeScheduledWorkout({
    ...(now ? { now } : {}),
    respectReadinessPrompt: true,
  });
  if (result.kind === 'started') return `/train/workout/${result.workout.id}`;
  if (result.kind === 'needsReadiness') return '/train?start=1';
  return '/train';
}

// ----------------------------------------------------------------------------------------------------------
// Skip day, Adapt program, Hide gym notice, Activate / End program
// ----------------------------------------------------------------------------------------------------------

/** Skips `targetDay` (or advances rotation cursor) on `program` in one write, returning Undo. */
export async function skipProgramDay(
  program: TableRecord<'programs'>,
  targetDay: Day,
  today: Day = todayDay(),
): Promise<{
  readonly updated: TableRecord<'programs'>;
  readonly undo: () => Promise<TableRecord<'programs'>>;
}> {
  const prev = programToPutInput(program);
  const nextSchemeState = buildSkippedSchemeState(program, targetDay, today);
  const updated = await put('programs', {
    ...prev,
    schemeState: nextSchemeState,
  });
  return {
    updated,
    undo: () => put('programs', prev),
  };
}

/**
 * Adapts every unfitting routine in `program` to `gym` in ONE `putMany` transaction,
 * validating every adapted routine with K17 size guards first.
 * Returns Undo which restores every previous routine in ONE `putMany`.
 */
export async function adaptProgramForGym(
  program: TableRecord<'programs'>,
  routinesById: ReadonlyMap<string, TableRecord<'routines'>>,
  gym: GymProfile,
): Promise<
  | {
      readonly ok: true;
      readonly swapsCount: number;
      readonly leftOutCount: number;
      readonly undo: () => Promise<void>;
    }
  | { readonly ok: false; readonly reason: string }
> {
  const lookup = await getSubstitutionLookup();
  const preview = previewProgramAdaptForGym(program, routinesById, gym, lookup);
  if (preview.adaptedRoutines.length === 0) {
    return {
      ok: true,
      swapsCount: 0,
      leftOutCount: 0,
      undo: () => Promise.resolve(),
    };
  }

  // Validate every adapted routine against K17 size guards before writing anything.
  for (const item of preview.adaptedRoutines) {
    const check = validateRoutineSizeGuard(item.next);
    if (!check.ok) {
      return { ok: false, reason: check.reason };
    }
  }

  const writeOps: WriteOp[] = preview.adaptedRoutines.map((item) => ({
    op: 'put',
    table: 'routines',
    record: item.next,
  }));
  await putMany(writeOps);

  const prevRecords = preview.adaptedRoutines.map((item) => routineToPutInput(item.previous));
  return {
    ok: true,
    swapsCount: preview.totalSwaps,
    leftOutCount: preview.totalLeftOut,
    undo: async () => {
      const restoreOps: WriteOp[] = prevRecords.map((record) => ({
        op: 'put',
        table: 'routines',
        record,
      }));
      await putMany(restoreOps);
    },
  };
}

/** Persists `gymId` into `program.schemeState.hiddenGymNotices` (pruned to live gyms, max GYMS_MAX). */
export async function hideProgramGymNotice(
  program: TableRecord<'programs'>,
  gymId: string,
): Promise<TableRecord<'programs'>> {
  const settings = await getSettings();
  const nextSchemeState = withHiddenGymNotice(program.schemeState, gymId, settings.gyms);
  return put('programs', {
    ...programToPutInput(program),
    schemeState: nextSchemeState,
  });
}

/**
 * Saves a program (create or update). If `candidate.active` is true, ends any other currently
 * active program (`active: false, endedDay: today`) in ONE `putMany` so at most one is active.
 */
export async function saveProgramWithSingleActive(
  candidate: PutInput<'programs'>,
  today: Day = todayDay(),
): Promise<void> {
  const ops: WriteOp[] = [];
  if (candidate.active) {
    const all = await listAll('programs');
    for (const other of all) {
      if (!other.deleted && other.active && other.id !== candidate.id) {
        ops.push({
          op: 'put',
          table: 'programs',
          record: {
            ...programToPutInput(other),
            active: false,
            endedDay: today,
          },
        });
      }
    }
  }
  ops.push({ op: 'put', table: 'programs', record: candidate });
  await putMany(ops);
}

/** Ends an active program (`active: false, endedDay: today`), returning Undo. */
export async function endProgram(
  program: TableRecord<'programs'>,
  today: Day = todayDay(),
): Promise<{
  readonly updated: TableRecord<'programs'>;
  readonly undo: () => Promise<TableRecord<'programs'>>;
}> {
  const prev = programToPutInput(program);
  const updated = await put('programs', {
    ...prev,
    active: false,
    endedDay: today,
  });
  return {
    updated,
    undo: () => put('programs', prev),
  };
}

// ----------------------------------------------------------------------------------------------------------
// Advance program state on workout finish (rotation cursor + 5/3/1 + GZCLP)
// ----------------------------------------------------------------------------------------------------------

/**
 * Advances program `schemeState` when a workout completes:
 * - `rotation` schedule: advances `rotationCursor` by 1.
 * - `531`: records Week 3 main lifts and advances cycle + TMs once all 4 main lifts finish Week 3
 *   (skipped when `workout.isDeload === true` or Week 4).
 * - `gzclp`: advances T1 (slot 0) and T2 (slot 1) lifts based on completed working sets
 *   (skipped when `workout.isDeload === true`).
 */
export async function advanceProgramOnWorkoutFinish(
  workout: TableRecord<'workouts'>,
  sets: readonly TableRecord<'sets'>[],
): Promise<boolean> {
  if (workout.programId === null) return false;
  const program = await getRecord('programs', workout.programId);
  if (!program || program.deleted) return false;

  let nextSchemeState: Record<string, unknown> = { ...program.schemeState };
  let changed = false;

  // 1. Rotation cursor advance (sets cursor = workout.programDayIndex + 1)
  const rotationNext = buildRotationAdvanceSchemeState(
    program,
    workout.day,
    workout.programDayIndex,
  );
  if (rotationNext) {
    nextSchemeState = { ...nextSchemeState, ...rotationNext };
    changed = true;
  }

  // 2. 5/3/1 cycle advance (non-deload only; matches main lift against the day's canonical lift)
  const state531 = readSchemeState531(nextSchemeState);
  if (state531 && program.templateId === '531') {
    const matchedMainSlotKeys = new Set(
      workout.exercises
        .filter(
          (slot) =>
            resolve531MainLiftForDay(
              workout.programDayIndex,
              program.routineIds.length,
              slot.exerciseId,
            ) !== null,
        )
        .map((slot) => slot.key),
    );
    const completedExIds = [
      ...new Set(
        sets
          .filter(
            (s) =>
              !s.deleted &&
              s.completedAt !== null &&
              s.kind === 'working' &&
              matchedMainSlotKeys.has(s.exerciseKey),
          )
          .map((s) => s.exerciseId),
      ),
    ];
    const res = advance531OnWorkoutComplete(state531, {
      isDeload: workout.isDeload,
      programDayIndex: workout.programDayIndex,
      routinesPerWeek: Math.max(1, program.routineIds.length),
      completedExerciseIds: completedExIds,
    });
    if (res.changed) {
      nextSchemeState = { ...nextSchemeState, ...res.next };
      changed = true;
    }
  }

  // 3. GZCLP T1/T2 stage advance (non-deload only; matches T1/T2 by exercise against the day's definition)
  const stateGzclp = readSchemeStateGzclp(nextSchemeState);
  if (stateGzclp && program.templateId === 'gzclp' && !workout.isDeload) {
    const gzclpSlots: CompletedGzclpSlot[] = [];
    const matchedTiers = new Set<GzclpTier>();
    for (const slot of workout.exercises) {
      const matched = resolveGzclpTierForDay(
        workout.programDayIndex,
        program.routineIds.length,
        slot.exerciseId,
      );
      if (!matched || matchedTiers.has(matched.tier)) continue;
      matchedTiers.add(matched.tier);
      const slotWorkingSets = sets
        .filter(
          (s) =>
            !s.deleted &&
            s.completedAt !== null &&
            s.exerciseKey === slot.key &&
            s.kind === 'working',
        )
        .sort((a, b) => a.order - b.order)
        .map((s) => ({
          load: s.weight ? { value: Number(toKg(s.weight).toFixed(2)), unit: 'kg' as const } : null,
          reps: s.reps,
        }));
      if (slotWorkingSets.length > 0) {
        gzclpSlots.push({ tier: matched.tier, lift: matched.lift, workingSets: slotWorkingSets });
      }
    }
    const res = advanceGzclpOnWorkoutComplete(stateGzclp, {
      isDeload: workout.isDeload,
      slots: gzclpSlots,
    });
    if (res.changed) {
      nextSchemeState = { ...nextSchemeState, ...res.next };
      changed = true;
    }
  }

  if (!changed) return false;
  await put('programs', {
    ...programToPutInput(program),
    schemeState: nextSchemeState,
  });
  return true;
}
