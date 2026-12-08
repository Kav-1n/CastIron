/**
 * Deterministic routine duration estimator (PRD PG-9, HV-2 deliverable 2).
 *
 * Pure function — no IndexedDB or React dependencies.
 *
 * Rules (coordinator decision, HV-2):
 * - Work per planned set = `durationSec` when positive & finite, else 45 s.
 * - Rest after each set = slot's resolved rest (as `resolveRestDurationSec`; 0 when Off);
 *   a warm-up set rests `min(resolved, 60 s)`.
 * - Superset rounds: slots sharing a non-empty `supersetGroup` are done in rounds (the i-th set of
 *   each member, in routine order); one rest per round after the last active member's set, using
 *   that member's rest; members with fewer sets drop out of later rounds.
 * - 60 s setup per slot (counted for slots that have planned sets).
 * - No rest after the routine's last set.
 * - Rounded to the nearest 5 minutes, minimum 5 minutes; returns `null` when the routine has no
 *   planned sets.
 */
import type { ExerciseId, PlannedSet, RestDefaults, TableRecord } from '@castiron/core/schema';
import type { ExerciseRecord } from '../data';
import { resolveRestDurationSec } from '../logger/restTimer';

export const DEFAULT_SET_WORK_SEC = 45;
export const WARMUP_MAX_REST_SEC = 60;
export const SETUP_PER_SLOT_SEC = 60;
export const ESTIMATE_ROUND_STEP_SEC = 300;
export const ESTIMATE_MIN_SEC = 300;

export interface EstimateRoutineSlot {
  readonly exerciseId: ExerciseId;
  readonly supersetGroup: string | null;
  readonly restSec: number | null;
  readonly sets: readonly Pick<PlannedSet, 'kind' | 'durationSec'>[];
}

export interface EstimateRoutineDurationOptions {
  /** Returns the resolved rest in seconds for `slot` (`0` when Off). */
  readonly restFor: (slot: EstimateRoutineSlot) => number;
}

interface ExecutionStep {
  readonly workSec: number;
  readonly restAfterSec: number;
}

function workSecForSet(set: Pick<PlannedSet, 'durationSec'>): number {
  if (set.durationSec !== null && Number.isFinite(set.durationSec) && set.durationSec > 0) {
    return set.durationSec;
  }
  return DEFAULT_SET_WORK_SEC;
}

function clampRestSec(raw: number): number {
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  return raw;
}

function restAfterSet(kind: PlannedSet['kind'], resolvedRestSec: number): number {
  const rest = clampRestSec(resolvedRestSec);
  if (kind === 'warmup') {
    return Math.min(rest, WARMUP_MAX_REST_SEC);
  }
  return rest;
}

/**
 * Estimates total routine duration in seconds (rounded to the nearest 5 minutes, minimum 5 minutes),
 * or returns `null` when the routine contains no planned sets.
 */
export function estimateRoutineDurationSec(
  exercises: readonly EstimateRoutineSlot[],
  options: EstimateRoutineDurationOptions,
): number | null {
  const steps: ExecutionStep[] = [];
  const visitedGroups = new Set<string>();
  let slotsWithSets = 0;

  for (const slot of exercises) {
    const group =
      slot.supersetGroup !== null && slot.supersetGroup.length > 0 ? slot.supersetGroup : null;

    if (group === null) {
      if (slot.sets.length === 0) continue;
      slotsWithSets += 1;
      const slotRest = clampRestSec(options.restFor(slot));
      for (const ps of slot.sets) {
        steps.push({
          workSec: workSecForSet(ps),
          restAfterSec: restAfterSet(ps.kind, slotRest),
        });
      }
      continue;
    }

    if (visitedGroups.has(group)) continue;
    visitedGroups.add(group);

    // All members of this superset group, in routine order.
    const members = exercises.filter(
      (candidate) => candidate.supersetGroup === group && candidate.sets.length > 0,
    );
    if (members.length === 0) continue;

    slotsWithSets += members.length;
    const memberRests = members.map((m) => clampRestSec(options.restFor(m)));
    const maxRounds = members.reduce((max, m) => Math.max(max, m.sets.length), 0);

    for (let roundIdx = 0; roundIdx < maxRounds; roundIdx += 1) {
      const activeIndices: number[] = [];
      for (let mIdx = 0; mIdx < members.length; mIdx += 1) {
        const member = members[mIdx];
        if (member && roundIdx < member.sets.length) {
          activeIndices.push(mIdx);
        }
      }
      const lastPos = activeIndices.length - 1;
      for (let pos = 0; pos <= lastPos; pos += 1) {
        const mIdx = activeIndices[pos];
        if (mIdx === undefined) continue;
        const member = members[mIdx];
        const ps = member?.sets[roundIdx];
        if (!member || !ps) continue;
        const isLastInRound = pos === lastPos;
        steps.push({
          workSec: workSecForSet(ps),
          restAfterSec: isLastInRound ? restAfterSet(ps.kind, memberRests[mIdx] ?? 0) : 0,
        });
      }
    }
  }

  if (steps.length === 0) {
    return null;
  }

  let totalSec = slotsWithSets * SETUP_PER_SLOT_SEC;
  for (let i = 0; i < steps.length; i += 1) {
    const step = steps[i];
    if (!step) continue;
    totalSec += step.workSec;
    // No rest after the routine's last set.
    if (i < steps.length - 1) {
      totalSec += step.restAfterSec;
    }
  }

  const rounded = Math.round(totalSec / ESTIMATE_ROUND_STEP_SEC) * ESTIMATE_ROUND_STEP_SEC;
  return Math.max(ESTIMATE_MIN_SEC, rounded);
}

/**
 * Builds the `restFor` callback from already-loaded exercise catalog, preferences map,
 * and `settings.restDefaults` so callers avoid duplicating rest resolution logic.
 */
export function createRoutineRestResolver(input: {
  readonly exercisesById: ReadonlyMap<ExerciseId, Pick<ExerciseRecord, 'restClass'>>;
  readonly prefsById: ReadonlyMap<ExerciseId, Pick<TableRecord<'exercisePrefs'>, 'restSec'>>;
  readonly restDefaults: RestDefaults;
}): (slot: EstimateRoutineSlot) => number {
  const { exercisesById, prefsById, restDefaults } = input;
  return (slot) =>
    resolveRestDurationSec({
      restClass: exercisesById.get(slot.exerciseId)?.restClass ?? 'compound',
      slotRestSec: slot.restSec,
      prefRestSec: prefsById.get(slot.exerciseId)?.restSec ?? null,
      restDefaults,
    });
}
