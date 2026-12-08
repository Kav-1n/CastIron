/**
 * Routine worst-case size guard (KNOWN_ISSUES K17; B6b-1 deliverable 2).
 *
 * Calls B6a's exported `worstCaseWorkoutBytes` so only one worst-case workout calculation exists
 * in the codebase. Checks:
 * 1. `exercises.length <= ROUTINE_EXERCISES_MAX` (30)
 * 2. Every slot's `sets.length <= PLANNED_SETS_MAX` (20)
 * 3. `RoutineFields` Zod schema validation
 * 4. `canonicalByteLength(stampedRoutine) <= MAX_RECORD_BYTES` (40,960)
 * 5. `worstCaseWorkoutBytes(routineDraft) <= MAX_RECORD_BYTES` (40,960)
 */
import {
  MAX_RECORD_BYTES,
  PLANNED_SETS_MAX,
  ROUTINE_EXERCISES_MAX,
  RoutineFields,
  type RoutineExercise,
} from '@castiron/core/schema';
import { canonicalByteLength, initialClock, stamp } from '@castiron/core/sync';
import type { PutInput } from '@/db';
import { ROUTINE_COPY } from '../progression/copy';
import { worstCaseWorkoutBytes } from '../sizeGuards';

const WORST_CASE_NODE = 'ffffffffffffffff';
const WORST_CASE_NOW = 9_999_999_999_999;
const WORST_CASE_UUID = 'ffffffff-ffff-4fff-bfff-ffffffffffff';

export type RoutineGuardFailureCode =
  'maxExercises' | 'maxPlannedSets' | 'maxBytes' | 'invalidSchema';

export type RoutineSizeGuardResult =
  | {
      readonly ok: true;
      readonly routineBytes: number;
      readonly worstCaseWorkoutBytes: number;
    }
  | {
      readonly ok: false;
      readonly code: RoutineGuardFailureCode;
      readonly reason: string;
      readonly routineBytes: number;
      readonly worstCaseWorkoutBytes: number;
    };

export interface RoutineSizeCandidate {
  readonly id?: string;
  readonly name: string;
  readonly folder: string;
  readonly notes: string;
  readonly archived: boolean;
  readonly exercises: readonly RoutineExercise[];
}

/**
 * Validates a routine draft against all K17 limits before any growing edit or Save.
 * Never throws; returns a calm user-facing reason string when blocked.
 */
export function validateRoutineSizeGuard(candidate: RoutineSizeCandidate): RoutineSizeGuardResult {
  if (candidate.exercises.length > ROUTINE_EXERCISES_MAX) {
    return {
      ok: false,
      code: 'maxExercises',
      reason: ROUTINE_COPY.maxExercises,
      routineBytes: MAX_RECORD_BYTES + 1,
      worstCaseWorkoutBytes: MAX_RECORD_BYTES + 1,
    };
  }

  for (const slot of candidate.exercises) {
    if (slot.sets.length > PLANNED_SETS_MAX) {
      return {
        ok: false,
        code: 'maxPlannedSets',
        reason: ROUTINE_COPY.maxPlannedSets,
        routineBytes: MAX_RECORD_BYTES + 1,
        worstCaseWorkoutBytes: MAX_RECORD_BYTES + 1,
      };
    }
  }

  const probeName = candidate.name.trim().length > 0 ? candidate.name.trim() : 'Routine';
  const normalized: PutInput<'routines'> = {
    id: candidate.id ?? WORST_CASE_UUID,
    name: probeName,
    folder: candidate.folder,
    notes: candidate.notes,
    archived: candidate.archived,
    exercises: [...candidate.exercises],
  };

  const fieldsCheck = RoutineFields.safeParse(normalized);
  if (!fieldsCheck.success) {
    return {
      ok: false,
      code: 'invalidSchema',
      reason: fieldsCheck.error.issues[0]?.message ?? 'Routine contains an invalid field.',
      routineBytes: 0,
      worstCaseWorkoutBytes: 0,
    };
  }

  let routineBytes: number;
  try {
    const stamped = stamp(
      'routines',
      null,
      normalized as unknown as Parameters<typeof stamp>[2],
      initialClock(WORST_CASE_NODE),
      WORST_CASE_NODE,
      WORST_CASE_NOW,
    );
    routineBytes = canonicalByteLength(stamped.record);
  } catch {
    return {
      ok: false,
      code: 'maxBytes',
      reason: ROUTINE_COPY.maxBytes,
      routineBytes: MAX_RECORD_BYTES + 1,
      worstCaseWorkoutBytes: MAX_RECORD_BYTES + 1,
    };
  }

  const workoutBytes = worstCaseWorkoutBytes({
    id: normalized.id,
    name: normalized.name,
    folder: normalized.folder,
    notes: normalized.notes,
    archived: normalized.archived,
    exercises: normalized.exercises,
  });

  if (routineBytes > MAX_RECORD_BYTES || workoutBytes > MAX_RECORD_BYTES) {
    return {
      ok: false,
      code: 'maxBytes',
      reason: ROUTINE_COPY.maxBytes,
      routineBytes,
      worstCaseWorkoutBytes: workoutBytes,
    };
  }

  return {
    ok: true,
    routineBytes,
    worstCaseWorkoutBytes: workoutBytes,
  };
}
