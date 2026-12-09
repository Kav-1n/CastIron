import { describe, expect, it } from 'vitest';
import type { TableRecord } from '@castiron/core/schema';
import { catalogRowToExercise, type ExerciseRecord } from '../data';
import { SAMPLE_CATALOG, makeSetInput, makeUuid, makeWorkoutInput } from '../test/fixtures';
import {
  buildSessionComparison,
  isDefaultWorkoutName,
  isSameRoutineWorkout,
} from './sessionComparisonModel';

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

function makeCompletedSession(opts: {
  idNum: number;
  day: string;
  startedAt: number;
  durationMin: number;
  name: string;
  routineId?: string | null;
  isDeload?: boolean;
  deleted?: boolean;
  status?: 'completed' | 'active' | 'discarded';
  loadKg?: number | null;
  reps?: number | null;
}) {
  const id = makeUuid(opts.idNum);
  const workout = asRecord(
    makeWorkoutInput({
      id,
      day: opts.day,
      startedAt: opts.startedAt,
      endedAt: opts.startedAt + opts.durationMin * 60_000,
      status: opts.status ?? 'completed',
      name: opts.name,
      routineId: opts.routineId ?? null,
      isDeload: opts.isDeload ?? false,
    }),
    opts.deleted ?? false,
  ) as TableRecord<'workouts'>;

  const sets: TableRecord<'sets'>[] =
    opts.loadKg === null
      ? []
      : ([
          asRecord(
            makeSetInput(id, 'ex-1', BENCH, {
              weight: { value: opts.loadKg ?? 100, unit: 'kg' },
              reps: opts.reps ?? 10,
            }),
          ),
        ] as TableRecord<'sets'>[]);

  return { workout, sets };
}

describe('training/logger/sessionComparisonModel', () => {
  it('excludes default workout names from name matching while matching routineId or custom names', () => {
    expect(isDefaultWorkoutName('Morning workout')).toBe(true);
    expect(isDefaultWorkoutName('  afternoon   WORKOUT ')).toBe(true);
    expect(isDefaultWorkoutName('Evening workout')).toBe(true);
    expect(isDefaultWorkoutName('Workout')).toBe(true);
    expect(isDefaultWorkoutName('')).toBe(true);
    expect(isDefaultWorkoutName('Push A')).toBe(false);

    const r1 = makeUuid(901);
    const r2 = makeUuid(902);
    // Same routineId matches even with default or renamed titles.
    expect(
      isSameRoutineWorkout(
        { routineId: r1, name: 'Morning workout' },
        { routineId: r1, name: 'Push A' },
      ),
    ).toBe(true);
    // Different routineId with default name does NOT match.
    expect(
      isSameRoutineWorkout(
        { routineId: r1, name: 'Morning workout' },
        { routineId: r2, name: 'Morning workout' },
      ),
    ).toBe(false);
    // Repeat workout clears routineId but keeps custom name → matches!
    expect(
      isSameRoutineWorkout(
        { routineId: null, name: '  Push   A ' },
        { routineId: r1, name: 'push a' },
      ),
    ).toBe(true);
    // Two ad-hoc default-named workouts do NOT match.
    expect(
      isSameRoutineWorkout(
        { routineId: null, name: 'Evening workout' },
        { routineId: null, name: 'Evening workout' },
      ),
    ).toBe(false);
  });

  it('keeps at most 5 prior completed, non-deleted sessions at or before start time, oldest first, and marks deloads', () => {
    const routineId = makeUuid(500);
    const base = Date.parse('2026-11-01T10:00:00Z');
    const dayMs = 86_400_000;

    // 7 earlier matching sessions (only the 5 latest should be kept), plus 1 deleted, 1 active, 1 later, 1 unrelated.
    const prior = [
      makeCompletedSession({
        idNum: 1,
        day: '2026-11-01',
        startedAt: base,
        durationMin: 40,
        name: 'Push A',
        routineId,
        loadKg: 60,
      }),
      makeCompletedSession({
        idNum: 2,
        day: '2026-11-04',
        startedAt: base + 3 * dayMs,
        durationMin: 42,
        name: 'Push A',
        routineId,
        loadKg: 65,
      }),
      makeCompletedSession({
        idNum: 3,
        day: '2026-11-08',
        startedAt: base + 7 * dayMs,
        durationMin: 45,
        name: 'Push A',
        routineId,
        loadKg: 70,
      }),
      makeCompletedSession({
        idNum: 4,
        day: '2026-11-12',
        startedAt: base + 11 * dayMs,
        durationMin: 50,
        name: 'Push A',
        routineId,
        loadKg: 75,
      }),
      makeCompletedSession({
        idNum: 5,
        day: '2026-11-16',
        startedAt: base + 15 * dayMs,
        durationMin: 35,
        name: 'Push A',
        routineId,
        isDeload: true,
        loadKg: 50,
      }),
      makeCompletedSession({
        idNum: 6,
        day: '2026-11-20',
        startedAt: base + 19 * dayMs,
        durationMin: 55,
        name: 'Push A',
        routineId,
        loadKg: 80,
      }),
      makeCompletedSession({
        idNum: 7,
        day: '2026-11-24',
        startedAt: base + 23 * dayMs,
        durationMin: 52,
        name: 'Push A',
        routineId,
        loadKg: 85,
      }),
      // Should be excluded:
      makeCompletedSession({
        idNum: 8,
        day: '2026-11-25',
        startedAt: base + 24 * dayMs,
        durationMin: 60,
        name: 'Push A',
        routineId,
        deleted: true,
        loadKg: 99,
      }),
      makeCompletedSession({
        idNum: 9,
        day: '2026-11-26',
        startedAt: base + 25 * dayMs,
        durationMin: 60,
        name: 'Push A',
        routineId,
        status: 'active',
        loadKg: 99,
      }),
      makeCompletedSession({
        idNum: 10,
        day: '2026-12-02',
        startedAt: base + 31 * dayMs,
        durationMin: 60,
        name: 'Push A',
        routineId,
        loadKg: 99,
      }),
      makeCompletedSession({
        idNum: 11,
        day: '2026-11-27',
        startedAt: base + 26 * dayMs,
        durationMin: 60,
        name: 'Pull A',
        routineId: makeUuid(501),
        loadKg: 99,
      }),
    ];

    const current = makeCompletedSession({
      idNum: 12,
      day: '2026-11-28',
      startedAt: base + 27 * dayMs,
      durationMin: 50,
      name: 'Push A',
      routineId,
      loadKg: 90,
    });

    const model = buildSessionComparison({
      workout: current.workout,
      currentSets: current.sets,
      priorWorkouts: prior.map((p) => p.workout),
      allSets: prior.flatMap((p) => p.sets),
      exercisesById: EXERCISES,
      bodyweightKgOn: () => null,
      massUnit: 'kg',
      locale: 'en-US',
    });

    expect(model).not.toBeNull();
    // 5 prior (idNum 3..7) + current (idNum 12) = 6 points in chronological order.
    expect(model?.sessions.map((s) => s.workoutId)).toEqual([
      makeUuid(3),
      makeUuid(4),
      makeUuid(5),
      makeUuid(6),
      makeUuid(7),
      makeUuid(12),
    ]);
    expect(model?.sessions[2]?.isDeload).toBe(true);
    expect(model?.sessions[2]?.fullLabel).toContain('Deload');
    expect(model?.sessions[5]?.isCurrent).toBe(true);
    expect(model?.sessions[5]?.shortLabel).toBe('This session');
    expect(model?.summary).toContain('Volume 900 kg');
    expect(model?.summary).toContain('last 5 Push A sessions');
    expect(model?.summary).toContain('Duration 50 min');
    expect(model?.summary).toContain('Includes 1 deload session.');
    // Adherence-neutral: no judgement words.
    expect(model?.summary).not.toMatch(/better|worse|great|awesome|crushed/i);
  });

  it('returns null when there is no earlier matching session', () => {
    const current = makeCompletedSession({
      idNum: 20,
      day: '2026-12-06',
      startedAt: Date.parse('2026-12-06T10:00:00Z'),
      durationMin: 45,
      name: 'Morning workout',
      loadKg: 80,
    });
    const other = makeCompletedSession({
      idNum: 21,
      day: '2026-12-04',
      startedAt: Date.parse('2026-12-04T10:00:00Z'),
      durationMin: 40,
      name: 'Morning workout',
      loadKg: 75,
    });

    const model = buildSessionComparison({
      workout: current.workout,
      currentSets: current.sets,
      priorWorkouts: [other.workout],
      allSets: other.sets,
      exercisesById: EXERCISES,
      bodyweightKgOn: () => null,
      massUnit: 'kg',
    });

    expect(model).toBeNull();
  });

  it('hides the volume group when all sessions have null volume while keeping duration', () => {
    const routineId = makeUuid(600);
    const base = Date.parse('2026-12-01T10:00:00Z');
    const prior = makeCompletedSession({
      idNum: 30,
      day: '2026-12-01',
      startedAt: base,
      durationMin: 30,
      name: 'Core circuit',
      routineId,
      loadKg: null,
    });
    const current = makeCompletedSession({
      idNum: 31,
      day: '2026-12-05',
      startedAt: base + 4 * 86_400_000,
      durationMin: 35,
      name: 'Core circuit',
      routineId,
      loadKg: null,
    });

    const model = buildSessionComparison({
      workout: current.workout,
      currentSets: current.sets,
      priorWorkouts: [prior.workout],
      allSets: prior.sets,
      exercisesById: EXERCISES,
      bodyweightKgOn: () => null,
      massUnit: 'kg',
    });

    expect(model).not.toBeNull();
    expect(model?.hasVolume).toBe(false);
    expect(model?.hasDuration).toBe(true);
    expect(model?.summary).toBe('Duration 35 min, 5 min longer than previous.');
  });

  it('counts all drawn prior sessions in "last N" and notes how many had volume when some lack volume', () => {
    const routineId = makeUuid(610);
    const base = Date.parse('2026-12-01T10:00:00Z');
    const dayMs = 86_400_000;
    const p1 = makeCompletedSession({
      idNum: 40,
      day: '2026-12-01',
      startedAt: base,
      durationMin: 40,
      name: 'Push A',
      routineId,
      loadKg: 80,
    });
    const p2 = makeCompletedSession({
      idNum: 41,
      day: '2026-12-03',
      startedAt: base + 2 * dayMs,
      durationMin: 35,
      name: 'Push A',
      routineId,
      loadKg: null,
    });
    const p3 = makeCompletedSession({
      idNum: 42,
      day: '2026-12-05',
      startedAt: base + 4 * dayMs,
      durationMin: 45,
      name: 'Push A',
      routineId,
      loadKg: 100,
    });
    const current = makeCompletedSession({
      idNum: 43,
      day: '2026-12-07',
      startedAt: base + 6 * dayMs,
      durationMin: 40,
      name: 'Push A',
      routineId,
      loadKg: 99,
    });

    const model = buildSessionComparison({
      workout: current.workout,
      currentSets: current.sets,
      priorWorkouts: [p1.workout, p2.workout, p3.workout],
      allSets: [...p1.sets, ...p2.sets, ...p3.sets],
      exercisesById: EXERCISES,
      bodyweightKgOn: () => null,
      massUnit: 'kg',
      locale: 'en-US',
    });

    expect(model?.sessions).toHaveLength(4);
    expect(model?.summary).toContain('last 3 Push A sessions (2 with volume)');
  });
});
