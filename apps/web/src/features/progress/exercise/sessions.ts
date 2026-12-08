/**
 * Per-session numbers for one exercise (`/progress/exercise/$id`): the best e1RM, the heaviest set and the total
 * volume of each completed workout. Pure: the rows come from the caller. The load rule is the one B6a's
 * `exerciseStats` uses (`resolveSetLoadKg`, per-hand dumbbell loads not doubled), so the page agrees with the
 * personal records it sits beside.
 */
import { e1rm } from '@castiron/core/training';
import { toKg, type DistanceUnit, type TableRecord } from '@castiron/core/schema';
import { miToM } from '@castiron/core/units';
import { resolveSetLoadKg, type ExerciseInfo } from '@/features/training';
import { strictTrendLookup, trendEntries } from '../strength/strengthHistory';

export interface ExerciseSession {
  readonly workoutId: string;
  readonly workoutName: string;
  readonly day: string;
  readonly startedAt: number;
  /** Working sets counted (warm-ups excluded). */
  readonly sets: number;
  readonly bestE1rmKg: number | null;
  readonly topSetKg: number | null;
  /** Sum of load × reps over the sets that have both, in kg. */
  readonly volumeKg: number | null;
  readonly bestDurationSec: number | null;
  readonly bestDistanceM: number | null;
  /** The unit the longest distance of this session was logged in (what the person chose to type). */
  readonly distanceUnit: DistanceUnit | null;
}

export interface ExerciseSessionRows {
  readonly sets: readonly TableRecord<'sets'>[];
  readonly workouts: readonly TableRecord<'workouts'>[];
  readonly bodyMetrics: readonly TableRecord<'bodyMetrics'>[];
  readonly info: Pick<ExerciseInfo, 'equipment' | 'loadType' | 'bodyweightFraction' | 'unilateral'>;
}

function distanceMeters(distance: NonNullable<TableRecord<'sets'>['distance']>): number {
  switch (distance.unit) {
    case 'm':
      return distance.value;
    case 'km':
      return distance.value * 1000;
    case 'mi':
      return miToM(distance.value);
    default:
      return distance.value;
  }
}

function max(values: readonly number[]): number | null {
  return values.length === 0 ? null : Math.max(...values);
}

/** Completed sessions of an exercise, newest first. Deleted and unfinished workouts and warm-up sets never count. */
export function computeExerciseSessions(
  exerciseId: string,
  rows: ExerciseSessionRows,
): ExerciseSession[] {
  const workouts = new Map<string, TableRecord<'workouts'>>();
  for (const w of rows.workouts) if (!w.deleted && w.status === 'completed') workouts.set(w.id, w);
  const bodyweightOn = strictTrendLookup(trendEntries(rows.bodyMetrics));

  const byWorkout = new Map<string, TableRecord<'sets'>[]>();
  for (const set of rows.sets) {
    if (
      set.deleted ||
      set.exerciseId !== exerciseId ||
      set.completedAt === null ||
      set.kind === 'warmup'
    )
      continue;
    if (!workouts.has(set.workoutId)) continue;
    const list = byWorkout.get(set.workoutId);
    if (list === undefined) byWorkout.set(set.workoutId, [set]);
    else list.push(set);
  }

  const sessions: ExerciseSession[] = [];
  for (const [workoutId, sets] of byWorkout) {
    const workout = workouts.get(workoutId);
    if (workout === undefined) continue;
    const bodyweightKg =
      workout.bodyweight !== null ? toKg(workout.bodyweight) : bodyweightOn(workout.day);
    const estimates: number[] = [];
    const loads: number[] = [];
    const durations: number[] = [];
    let bestDistance: { readonly meters: number; readonly unit: DistanceUnit } | null = null;
    let volume = 0;
    let hasVolume = false;
    for (const set of sets) {
      const loadKg = resolveSetLoadKg(set, rows.info, bodyweightKg, {
        doublePerHandDumbbell: false,
      });
      if (loadKg !== null) {
        loads.push(loadKg);
        if (set.reps !== null && set.reps > 0) {
          volume += loadKg * set.reps;
          hasVolume = true;
        }
        const estimate = e1rm({
          loadKg,
          reps: set.reps,
          rir: set.rir,
          rpe: set.rpe,
          kind: set.kind,
        });
        if (estimate !== null) estimates.push(estimate);
      }
      if (set.durationSec !== null && set.durationSec > 0) durations.push(set.durationSec);
      if (set.distance !== null && set.distance.value > 0) {
        const meters = distanceMeters(set.distance);
        if (bestDistance === null || meters > bestDistance.meters)
          bestDistance = { meters, unit: set.distance.unit };
      }
    }
    sessions.push({
      workoutId,
      workoutName: workout.name,
      day: workout.day,
      startedAt: workout.startedAt,
      sets: sets.length,
      bestE1rmKg: max(estimates),
      topSetKg: max(loads),
      volumeKg: hasVolume ? volume : null,
      bestDurationSec: max(durations),
      bestDistanceM: bestDistance === null ? null : bestDistance.meters,
      distanceUnit: bestDistance === null ? null : bestDistance.unit,
    });
  }
  return sessions.sort((a, b) => b.startedAt - a.startedAt || (a.workoutId < b.workoutId ? -1 : 1));
}
