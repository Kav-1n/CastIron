/**
 * Live workout totals for the logger KPI strip (UI-refresh B4).
 *
 * Volume and working sets come from core `workoutStats` over the same `HistorySet` mapping the finish
 * summary uses (`FinishSummarySheet.tsx`: completed, non-deleted sets; load via `resolveSetLoadKg`
 * with the workout's own body weight, else the EWMA trend weight on the workout's day), so the strip
 * and the summary always show the same figures. When CH-1's `training/sessionTotals.ts` merges, both
 * switch to `computeSessionTotals` together.
 */
import { useMemo } from 'react';
import { toKg, type ExerciseId, type TableRecord } from '@castiron/core/schema';
import { workoutStats, type HistorySet } from '@castiron/core/training';
import { useByIndex } from '@/db';
import { buildTrendWeightLookup, exerciseToInfo, type ExerciseRecord } from '../data';
import { resolveSetLoadKg } from '../strength';

export interface WorkoutKpiTotals {
  /** Completed working (non-warm-up) sets, equal to the finish summary's "Working sets". */
  readonly workingSetsDone: number;
  /** Total volume in kg (load × reps over completed working sets), or `null` when not finite. */
  readonly volumeKg: number | null;
}

export interface WorkoutKpiInput {
  readonly workout: Pick<TableRecord<'workouts'>, 'startedAt' | 'bodyweight' | 'day'>;
  readonly sets: readonly TableRecord<'sets'>[];
  readonly exercisesById: ReadonlyMap<ExerciseId, ExerciseRecord>;
  readonly weightMetrics: readonly TableRecord<'bodyMetrics'>[];
}

/** Pure totals: the finish summary's `workoutStats` input, without the duration. */
export function computeWorkoutKpiTotals({
  workout,
  sets,
  exercisesById,
  weightMetrics,
}: WorkoutKpiInput): WorkoutKpiTotals {
  const { bodyweightKgOn } = buildTrendWeightLookup(weightMetrics);
  const bwKg = workout.bodyweight !== null ? toKg(workout.bodyweight) : bodyweightKgOn(workout.day);

  const history: HistorySet[] = [];
  for (const s of sets) {
    if (s.deleted || s.completedAt === null) continue;
    const ex = exercisesById.get(s.exerciseId);
    const loadKg = ex
      ? resolveSetLoadKg(s, exerciseToInfo(ex), bwKg, { doublePerHandDumbbell: false })
      : s.weight
        ? toKg(s.weight)
        : null;
    history.push({
      exerciseId: s.exerciseId,
      loadKg,
      reps: s.reps,
      rir: s.rir,
      rpe: s.rpe,
      kind: s.kind,
      completedAt: s.completedAt,
    });
  }

  const stats = workoutStats({
    startedAt: workout.startedAt,
    endedAt: workout.startedAt,
    sets: history,
  });
  return {
    workingSetsDone: stats?.workingSetCount ?? 0,
    volumeKg: stats ? stats.volumeKg : null,
  };
}

/** Live totals for the KPI strip; recomputes only when sets, exercises or weigh-ins change. */
export function useWorkoutKpiTotals(
  workout: WorkoutKpiInput['workout'],
  sets: readonly TableRecord<'sets'>[],
  exercisesById: ReadonlyMap<ExerciseId, ExerciseRecord>,
): WorkoutKpiTotals {
  const weightMetrics = useByIndex('bodyMetrics', '[kind+loggedAt]', {
    between: [
      ['weight', 0],
      ['weight', Number.MAX_SAFE_INTEGER],
    ],
  });
  const { startedAt, bodyweight, day } = workout;
  return useMemo(
    () =>
      computeWorkoutKpiTotals({
        workout: { startedAt, bodyweight, day },
        sets,
        exercisesById,
        weightMetrics: weightMetrics ?? [],
      }),
    [bodyweight, day, exercisesById, sets, startedAt, weightMetrics],
  );
}
