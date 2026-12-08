/**
 * Live workout totals for the logger KPI strip (UI-refresh B4).
 *
 * Volume comes from CH-1's `computeSessionTotals` (`training/sessionTotals.ts`), the helper the finish
 * summary uses, so the strip and the summary always show the same figure (`—` when no weighted working
 * set is done). Working sets come from core `workoutStats` over the same `toWorkoutHistorySets` mapping,
 * equal to the summary's "Working sets".
 */
import { useMemo } from 'react';
import type { ExerciseId, TableRecord } from '@castiron/core/schema';
import { workoutStats } from '@castiron/core/training';
import { useByIndex } from '@/db';
import { buildTrendWeightLookup, type ExerciseRecord } from '../data';
import { computeSessionTotals, toWorkoutHistorySets } from '../sessionTotals';

export interface WorkoutKpiTotals {
  /** Completed working (non-warm-up) sets, equal to the finish summary's "Working sets". */
  readonly workingSetsDone: number;
  /** Total volume in kg, equal to the finish summary's "Volume", or `null` when no weighted working set is done. */
  readonly volumeKg: number | null;
}

export interface WorkoutKpiInput {
  readonly workout: Pick<TableRecord<'workouts'>, 'startedAt' | 'bodyweight' | 'day'>;
  readonly sets: readonly TableRecord<'sets'>[];
  readonly exercisesById: ReadonlyMap<ExerciseId, ExerciseRecord>;
  readonly weightMetrics: readonly TableRecord<'bodyMetrics'>[];
}

/** Pure totals: the finish summary's volume and working-set count, without the duration. */
export function computeWorkoutKpiTotals({
  workout,
  sets,
  exercisesById,
  weightMetrics,
}: WorkoutKpiInput): WorkoutKpiTotals {
  const { bodyweightKgOn } = buildTrendWeightLookup(weightMetrics);
  // The strip has its own duration tick, so no end time is passed: only the volume is used.
  const { volumeKg } = computeSessionTotals({ ...workout, endedAt: null }, sets, {
    exercisesById,
    bodyweightKgOn,
  });
  const stats = workoutStats({
    startedAt: workout.startedAt,
    endedAt: workout.startedAt,
    sets: toWorkoutHistorySets(workout, sets, exercisesById, bodyweightKgOn),
  });
  return { workingSetsDone: stats?.workingSetCount ?? 0, volumeKg };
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
