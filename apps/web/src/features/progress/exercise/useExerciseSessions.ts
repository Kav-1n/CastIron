import { useLiveQuery } from 'dexie-react-hooks';
import { listAll, listByIndex } from '@/db';
import type { ExerciseSession, ExerciseSessionRows } from './sessions';
import { computeExerciseSessions } from './sessions';

/** Completed sessions of one exercise, newest first (`undefined` while loading). Reads each store on its own (K25). */
export function useExerciseSessions(
  exerciseId: string,
  info: ExerciseSessionRows['info'] | null,
): readonly ExerciseSession[] | undefined {
  return useLiveQuery(async () => {
    if (info === null) return [];
    const [sets, workouts, bodyMetrics] = await Promise.all([
      // The `[exerciseId+completedAt]` index holds exactly this exercise's completed sets (an unfinished set has no key).
      listByIndex('sets', '[exerciseId+completedAt]', {
        between: [
          [exerciseId, 0],
          [exerciseId, Number.MAX_SAFE_INTEGER],
        ],
      }),
      listAll('workouts'),
      listAll('bodyMetrics'),
    ]);
    return computeExerciseSessions(exerciseId, { sets, workouts, bodyMetrics, info });
  }, [exerciseId, info?.equipment, info?.loadType, info?.bodyweightFraction, info?.unilateral]);
}
