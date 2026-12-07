/**
 * Record size guards (KNOWN_ISSUES K17, B6a deliverable 20).
 *
 * Ensures no write to `workouts` or `routines` can ever fail on `MAX_RECORD_BYTES` (40,960)
 * or slot / note limits by checking the would-be stamped record in memory beforehand.
 */
import {
  MAX_RECORD_BYTES,
  NOTE_MAX,
  PROGRAM_DAY_INDEX_MAX,
  ROUTINE_EXERCISES_MAX,
  SLOT_NOTE_MAX,
  SUGGESTION_REASON_MAX,
  WORKOUT_EXERCISES_MAX,
  parseRecord,
  type RoutineExercise,
  type RoutineFields,
  type WorkoutFields,
} from '@castiron/core/schema';
import { canonicalByteLength, initialClock, stamp } from '@castiron/core/sync';
import type { PutInput } from '@/db';

const WORST_CASE_NODE = 'ffffffffffffffff';
const WORST_CASE_NOW = 9_999_999_999_999;
const WORST_CASE_UUID = 'ffffffff-ffff-4fff-bfff-ffffffffffff';
const MAX_WORKOUT_EXERCISES_MSG =
  'A workout can have up to 40 exercises. Finish this workout or remove an exercise to add another.';
const WORKOUT_TOO_LARGE_MSG =
  'This workout has reached the sync size limit. Shorten a note or remove an exercise to keep going.';
const ROUTINE_TOO_MANY_EXERCISES_MSG =
  'Routines can have up to 30 exercises. Trim exercises in the workout before saving as a routine.';
const ROUTINE_TOO_LARGE_MSG =
  'This routine is too large to sync safely (including targets and notes). Shorten notes or remove an exercise.';

function worstCaseClock() {
  return initialClock(WORST_CASE_NODE);
}

function worstCaseReason() {
  return 'a'.repeat(SUGGESTION_REASON_MAX);
}

export type SizeCheckResult =
  | { readonly ok: true; readonly bytes: number }
  | { readonly ok: false; readonly bytes: number; readonly reason: string };

/** Measures the canonical byte size of a stamped `workouts` record candidate. */
export function measureWorkoutBytes(candidate: PutInput<'workouts'>): {
  readonly valid: boolean;
  readonly bytes: number;
} {
  try {
    const stamped = stamp(
      'workouts',
      null,
      candidate as unknown as Parameters<typeof stamp>[2],
      worstCaseClock(),
      WORST_CASE_NODE,
      WORST_CASE_NOW,
    );
    const parsed = parseRecord('workouts', stamped.record);
    const bytes = canonicalByteLength(stamped.record);
    return { valid: parsed.ok, bytes };
  } catch {
    return { valid: false, bytes: MAX_RECORD_BYTES + 1 };
  }
}

/**
 * Checks whether a would-be `workouts` record passes schema validation and stays within `MAX_RECORD_BYTES`.
 * Returns a calm, user-facing explanation when it does not fit.
 */
export function checkWorkoutSize(candidate: PutInput<'workouts'>): SizeCheckResult {
  if (candidate.exercises.length > WORKOUT_EXERCISES_MAX) {
    return {
      ok: false,
      bytes: MAX_RECORD_BYTES + 1,
      reason: MAX_WORKOUT_EXERCISES_MSG,
    };
  }
  if (candidate.notes.length > NOTE_MAX) {
    return {
      ok: false,
      bytes: MAX_RECORD_BYTES + 1,
      reason: `Workout notes can be at most ${String(NOTE_MAX)} characters.`,
    };
  }
  for (const slot of candidate.exercises) {
    if (slot.notes.length > SLOT_NOTE_MAX) {
      return {
        ok: false,
        bytes: MAX_RECORD_BYTES + 1,
        reason: `Exercise notes can be at most ${String(SLOT_NOTE_MAX)} characters.`,
      };
    }
  }
  const { valid, bytes } = measureWorkoutBytes(candidate);
  if (!valid || bytes > MAX_RECORD_BYTES) {
    return { ok: false, bytes, reason: WORKOUT_TOO_LARGE_MSG };
  }
  return { ok: true, bytes };
}

export type RoutineDraftForSize = Pick<RoutineFields, 'name' | 'notes' | 'exercises'> & {
  readonly id?: string;
  readonly folder?: string;
  readonly archived?: boolean;
};

/**
 * Computes the worst-case canonical byte size of a `workouts` record that could later be started
 * from `routineDraft`:
 * - every slot carrying a 32-character suggestion reason (`SUGGESTION_REASON_MAX`),
 * - header carrying `programId`, `programDayIndex: PROGRAM_DAY_INDEX_MAX` (100,000), `routineId`,
 * - a full `gymAdapt` holding `ROUTINE_EXERCISES_MAX` (30) keys (15 swapped + 15 left out),
 * - realistic full envelope stamps.
 *
 * Exported from `features/training/index.ts` so B6b's routine editor reuses the single source of truth.
 */
export function worstCaseWorkoutBytes(routineDraft: RoutineDraftForSize): number {
  const makeAdaptKey = (index: number): string =>
    `ffffffff-ffff-4fff-bfff-${index.toString(16).padStart(12, '0')}`;

  const half = Math.floor(ROUTINE_EXERCISES_MAX / 2);
  const swappedKeys = Array.from({ length: half }, (_, i) => makeAdaptKey(i + 1));
  const leftOutKeys = Array.from({ length: ROUTINE_EXERCISES_MAX - half }, (_, i) =>
    makeAdaptKey(half + i + 1),
  );

  const workoutCandidate: WorkoutFields & { readonly id: string } = {
    id: WORST_CASE_UUID,
    day: '2026-12-06',
    startedAt: WORST_CASE_NOW,
    endedAt: WORST_CASE_NOW,
    status: 'completed',
    name: routineDraft.name,
    routineId: routineDraft.id ?? WORST_CASE_UUID,
    programId: WORST_CASE_UUID,
    programDayIndex: PROGRAM_DAY_INDEX_MAX,
    isDeload: true,
    notes: routineDraft.notes,
    readiness: 5,
    bodyweight: { value: 123.45, unit: 'kg' },
    exercises: routineDraft.exercises.map((slot: RoutineExercise) => ({
      key: slot.key,
      exerciseId: slot.exerciseId,
      supersetGroup: slot.supersetGroup,
      restSec: slot.restSec,
      notes: slot.notes,
      target: {
        sets: slot.sets,
        suggestion: {
          load: { value: 999.75, unit: 'kg' },
          reps: 100,
          reason: worstCaseReason(),
        },
      },
    })),
    gymAdapt: {
      gymId: WORST_CASE_UUID,
      swappedKeys,
      leftOutKeys,
    },
  };

  try {
    const stamped = stamp(
      'workouts',
      null,
      workoutCandidate as unknown as Parameters<typeof stamp>[2],
      worstCaseClock(),
      WORST_CASE_NODE,
      WORST_CASE_NOW,
    );
    return canonicalByteLength(stamped.record);
  } catch {
    return MAX_RECORD_BYTES + 1;
  }
}

/**
 * Checks whether a routine draft is valid, stays within `ROUTINE_EXERCISES_MAX` (30),
 * fits `MAX_RECORD_BYTES` itself, AND its worst-case started workout stays within `MAX_RECORD_BYTES`.
 */
export function checkRoutineSize(candidate: PutInput<'routines'>): SizeCheckResult {
  if (candidate.exercises.length > ROUTINE_EXERCISES_MAX) {
    return {
      ok: false,
      bytes: MAX_RECORD_BYTES + 1,
      reason: ROUTINE_TOO_MANY_EXERCISES_MSG,
    };
  }
  try {
    const stamped = stamp(
      'routines',
      null,
      candidate as unknown as Parameters<typeof stamp>[2],
      worstCaseClock(),
      WORST_CASE_NODE,
      WORST_CASE_NOW,
    );
    const parsed = parseRecord('routines', stamped.record);
    const routineBytes = canonicalByteLength(stamped.record);
    if (!parsed.ok || routineBytes > MAX_RECORD_BYTES) {
      return { ok: false, bytes: routineBytes, reason: ROUTINE_TOO_LARGE_MSG };
    }
    const workoutBytes = worstCaseWorkoutBytes(candidate);
    if (workoutBytes > MAX_RECORD_BYTES) {
      return { ok: false, bytes: workoutBytes, reason: ROUTINE_TOO_LARGE_MSG };
    }
    return { ok: true, bytes: Math.max(routineBytes, workoutBytes) };
  } catch {
    return { ok: false, bytes: MAX_RECORD_BYTES + 1, reason: ROUTINE_TOO_LARGE_MSG };
  }
}
