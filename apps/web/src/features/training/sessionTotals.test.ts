import { describe, expect, it } from 'vitest';
import type { TableRecord } from '@castiron/core/schema';
import { workoutStats } from '@castiron/core/training';
import { catalogRowToExercise, type ExerciseRecord } from './data';
import { computeSessionTotals, toWorkoutHistorySets } from './sessionTotals';
import { SAMPLE_CATALOG, makeSetInput, makeUuid, makeWorkoutInput } from './test/fixtures';

function asRecord<T extends object>(
  input: T,
  deleted = false,
): T & {
  v: 1;
  hlc: string;
  fieldHlc: Record<string, string>;
  deleted: boolean;
  updatedAt: number;
} {
  return {
    ...input,
    v: 1,
    hlc: '0000000000001-0000-test',
    fieldHlc: {},
    deleted,
    updatedAt: 1,
  };
}

const EXERCISES: ReadonlyMap<string, ExerciseRecord> = new Map(
  SAMPLE_CATALOG.map((row) => [row.id, catalogRowToExercise(row)]),
);

const BENCH = 'fx:Barbell_Bench_Press_-_Medium_Grip';
const PULLUP = 'fx:Pullups';
const PLANK = 'fx:Plank';

describe('training/sessionTotals', () => {
  it('computes volume equal to core workoutStats and duration from startedAt/endedAt', () => {
    const start = Date.parse('2026-12-06T10:00:00Z');
    const end = Date.parse('2026-12-06T10:48:00Z');
    const workout = asRecord(
      makeWorkoutInput({ id: makeUuid(1), status: 'completed', startedAt: start, endedAt: end }),
    ) as TableRecord<'workouts'>;
    const sets = [
      asRecord(
        makeSetInput(workout.id, 'ex-1', BENCH, {
          kind: 'working',
          weight: { value: 100, unit: 'kg' },
          reps: 5,
        }),
      ),
      asRecord(
        makeSetInput(workout.id, 'ex-1', BENCH, {
          kind: 'working',
          weight: { value: 100, unit: 'kg' },
          reps: 5,
        }),
      ),
    ] as TableRecord<'sets'>[];

    const totals = computeSessionTotals(workout, sets, {
      exercisesById: EXERCISES,
      bodyweightKgOn: () => null,
    });
    const coreStats = workoutStats({
      startedAt: start,
      endedAt: end,
      sets: toWorkoutHistorySets(workout, sets, EXERCISES, () => null),
    });

    expect(totals.volumeKg).toBe(1000);
    expect(totals.volumeKg).toBe(coreStats?.volumeKg);
    expect(totals.durationSec).toBe(48 * 60);
    expect(totals.durationSec).toBe(coreStats?.durationSec);
  });

  it('uses the workout bodyweight snapshot first, else trend weight on that day for bodyweight lifts', () => {
    const start = Date.parse('2026-12-06T10:00:00Z');
    const end = Date.parse('2026-12-06T10:30:00Z');

    const withSnapshot = asRecord(
      makeWorkoutInput({
        id: makeUuid(2),
        day: '2026-12-06',
        status: 'completed',
        startedAt: start,
        endedAt: end,
        bodyweight: { value: 82, unit: 'kg' },
      }),
    ) as TableRecord<'workouts'>;
    const bwSet = asRecord(
      makeSetInput(withSnapshot.id, 'ex-bw', PULLUP, {
        weight: { value: 10, unit: 'kg' },
        reps: 8,
      }),
    ) as TableRecord<'sets'>;

    // 82 kg bodyweight + 10 kg added = 92 kg × 8 reps = 736 kg (ignores trend weight 75 kg).
    const snapTotals = computeSessionTotals(withSnapshot, [bwSet], {
      exercisesById: EXERCISES,
      bodyweightKgOn: () => 75,
    });
    expect(snapTotals.volumeKg).toBe(736);

    const withoutSnapshot = asRecord(
      makeWorkoutInput({
        id: makeUuid(3),
        day: '2026-12-05',
        status: 'completed',
        startedAt: start,
        endedAt: end,
        bodyweight: null,
      }),
    ) as TableRecord<'workouts'>;
    const bwSet2 = asRecord(
      makeSetInput(withoutSnapshot.id, 'ex-bw', PULLUP, {
        weight: null,
        reps: 10,
      }),
    ) as TableRecord<'sets'>;

    // Trend weight on 2026-12-05 is 78 kg → 78 × 10 = 780 kg.
    const trendTotals = computeSessionTotals(withoutSnapshot, [bwSet2], {
      exercisesById: EXERCISES,
      bodyweightKgOn: (day) => (day === '2026-12-05' ? 78 : 80),
    });
    expect(trendTotals.volumeKg).toBe(780);
  });

  it('excludes warm-ups, incomplete sets, and deleted sets', () => {
    const start = Date.parse('2026-12-06T10:00:00Z');
    const end = Date.parse('2026-12-06T10:40:00Z');
    const workout = asRecord(
      makeWorkoutInput({ id: makeUuid(4), status: 'completed', startedAt: start, endedAt: end }),
    ) as TableRecord<'workouts'>;
    const sets = [
      asRecord(
        makeSetInput(workout.id, 'ex-1', BENCH, {
          kind: 'warmup',
          weight: { value: 40, unit: 'kg' },
          reps: 10,
        }),
      ),
      asRecord(
        makeSetInput(workout.id, 'ex-1', BENCH, {
          kind: 'working',
          weight: { value: 80, unit: 'kg' },
          reps: 8,
          completedAt: null,
        }),
      ),
      asRecord(
        makeSetInput(workout.id, 'ex-1', BENCH, {
          kind: 'working',
          weight: { value: 90, unit: 'kg' },
          reps: 5,
        }),
        true,
      ),
      asRecord(
        makeSetInput(workout.id, 'ex-1', BENCH, {
          kind: 'working',
          weight: { value: 80, unit: 'kg' },
          reps: 6,
        }),
      ),
    ] as TableRecord<'sets'>[];

    const totals = computeSessionTotals(workout, sets, {
      exercisesById: EXERCISES,
      bodyweightKgOn: () => null,
    });
    expect(totals.volumeKg).toBe(480);
  });

  it('returns null volume when no completed working set has both load and reps, and null duration without endedAt', () => {
    const start = Date.parse('2026-12-06T10:00:00Z');
    const workout = asRecord(
      makeWorkoutInput({ id: makeUuid(5), status: 'completed', startedAt: start, endedAt: null }),
    ) as TableRecord<'workouts'>;
    const plankSet = asRecord(
      makeSetInput(workout.id, 'ex-plank', PLANK, {
        weight: null,
        reps: null,
        durationSec: 60,
      }),
    ) as TableRecord<'sets'>;

    const totals = computeSessionTotals(workout, [plankSet], {
      exercisesById: EXERCISES,
      bodyweightKgOn: () => null,
    });
    expect(totals.volumeKg).toBeNull();
    expect(totals.durationSec).toBeNull();
  });
});
