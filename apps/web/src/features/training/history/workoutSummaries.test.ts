import { describe, expect, it } from 'vitest';
import type { TableRecord } from '@castiron/core/schema';
import { workoutPrs, type HistorySet } from '@castiron/core/training';
import { catalogRowToExercise, type ExerciseRecord } from '../data';
import { computeSessionTotals, toWorkoutHistorySets } from '../sessionTotals';
import { SAMPLE_CATALOG, makeSetInput, makeUuid, makeWorkoutInput } from '../test/fixtures';
import { computeWorkoutSummaries } from './workoutSummaries';

function asRecord<T extends object>(input: T, deleted = false) {
  return { ...input, v: 1, hlc: '0000000000001-0000-test', fieldHlc: {}, deleted, updatedAt: 1 };
}

const EXERCISES: ReadonlyMap<string, ExerciseRecord> = new Map(
  SAMPLE_CATALOG.map((row) => [row.id, catalogRowToExercise(row)]),
);
const BENCH = 'fx:Barbell_Bench_Press_-_Medium_Grip';
const SQUAT = 'fx:Barbell_Squat';
const PULLUP = 'fx:Pullups';
const PLANK = 'fx:Plank';
const DB_BENCH = 'fx:Dumbbell_Bench_Press';
const LIFTS = [BENCH, SQUAT, PULLUP, PLANK, DB_BENCH] as const;

/** A small seeded PRNG (mulberry32), so the generated history is the same on every run. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildHistory(seed: number) {
  const rand = rng(seed);
  const pick = <T>(items: readonly T[]): T => items[Math.floor(rand() * items.length)] as T;
  const workouts: TableRecord<'workouts'>[] = [];
  const sets: TableRecord<'sets'>[] = [];
  const base = Date.parse('2026-06-01T10:00:00Z');
  let startedAt = base;
  for (let i = 0; i < 60; i += 1) {
    // About one in six workouts starts at the same moment as the one before (two devices, an import).
    if (i === 0 || rand() > 0.17) startedAt += Math.floor(1 + rand() * 4) * 86_400_000;
    const status = rand() < 0.08 ? 'discarded' : 'completed';
    const workout = asRecord(
      makeWorkoutInput({
        id: makeUuid(),
        day: new Date(startedAt).toISOString().slice(0, 10),
        startedAt,
        endedAt: startedAt + 45 * 60_000,
        status,
        bodyweight: rand() < 0.5 ? { value: 80 + Math.floor(rand() * 6), unit: 'kg' } : null,
      }),
      rand() < 0.04,
    ) as TableRecord<'workouts'>;
    workouts.push(workout);
    const lifts = new Set([pick(LIFTS), pick(LIFTS), pick(LIFTS)]);
    for (const lift of lifts) {
      const count = 1 + Math.floor(rand() * 4);
      for (let s = 0; s < count; s += 1) {
        const roll = rand();
        const unit = rand() < 0.2 ? 'lb' : 'kg';
        sets.push(
          asRecord(
            makeSetInput(workout.id, `k-${lift}`, lift, {
              id: makeUuid(),
              order: 1000 * (s + 1),
              kind: roll < 0.15 ? 'warmup' : roll < 0.2 ? 'failure' : 'working',
              weight:
                lift === PLANK || (lift === PULLUP && rand() < 0.6)
                  ? null
                  : { value: 20 + Math.floor(rand() * 12) * 5, unit },
              reps: lift === PLANK ? null : 1 + Math.floor(rand() * 12),
              durationSec: lift === PLANK ? 30 + Math.floor(rand() * 60) : null,
              completedAt: rand() < 0.07 ? null : startedAt + (s + 1) * 60_000,
            }),
            rand() < 0.04,
          ),
        );
      }
    }
  }
  return { workouts, sets };
}

/** What the finish summary sheet computes for one workout, done the slow way. */
function naive(
  workout: TableRecord<'workouts'>,
  workouts: readonly TableRecord<'workouts'>[],
  sets: readonly TableRecord<'sets'>[],
) {
  const noWeighIns = () => null;
  const own = sets.filter((s) => s.workoutId === workout.id);
  const current = toWorkoutHistorySets(workout, own, EXERCISES, noWeighIns);
  const previous: HistorySet[] = [];
  for (const prior of workouts) {
    if (prior.deleted || prior.status !== 'completed' || prior.id === workout.id) continue;
    if (prior.startedAt > workout.startedAt) continue;
    previous.push(
      ...toWorkoutHistorySets(
        prior,
        sets.filter((s) => s.workoutId === prior.id),
        EXERCISES,
        noWeighIns,
      ),
    );
  }
  return {
    workingSets: current.filter((h) => h.kind !== 'warmup').length,
    volumeKg: computeSessionTotals(workout, own, {
      exercisesById: EXERCISES,
      bodyweightKgOn: noWeighIns,
    }).volumeKg,
    prCount: workoutPrs(current, previous).length,
  };
}

describe('training/history/workoutSummaries', () => {
  it.each([1, 2, 3, 4, 5])(
    'matches the finish sheet rules for every workout of a generated history (seed %i)',
    (seed) => {
      const { workouts, sets } = buildHistory(seed);
      const summaries = computeWorkoutSummaries({
        workouts,
        sets,
        exercises: EXERCISES,
        bodyMetrics: [],
      });
      const completed = workouts.filter((w) => !w.deleted && w.status === 'completed');
      expect(Object.keys(summaries).sort()).toEqual(completed.map((w) => w.id).sort());
      let prs = 0;
      for (const workout of completed) {
        const expected = naive(workout, workouts, sets);
        expect(summaries[workout.id], workout.id).toEqual(expected);
        prs += expected.prCount;
      }
      // The generated history must exercise the PR path, not only zeros.
      expect(prs).toBeGreaterThan(5);
    },
  );

  it('counts one PR per exercise that improved, and none for a repeat of the same session', () => {
    const day1 = Date.parse('2026-12-01T10:00:00Z');
    const day2 = Date.parse('2026-12-03T10:00:00Z');
    const day3 = Date.parse('2026-12-05T10:00:00Z');
    const workout = (id: number, startedAt: number) =>
      asRecord(
        makeWorkoutInput({
          id: makeUuid(id),
          status: 'completed',
          startedAt,
          endedAt: startedAt + 3_600_000,
          day: new Date(startedAt).toISOString().slice(0, 10),
        }),
      ) as TableRecord<'workouts'>;
    const set = (
      w: TableRecord<'workouts'>,
      lift: string,
      kg: number,
      reps: number,
      kind = 'working',
    ) =>
      asRecord(
        makeSetInput(w.id, `k-${lift}`, lift, {
          id: makeUuid(),
          kind: kind as 'working',
          weight: { value: kg, unit: 'kg' },
          reps,
          completedAt: w.startedAt + 60_000,
        }),
      ) as TableRecord<'sets'>;
    const w1 = workout(9001, day1);
    const w2 = workout(9002, day2);
    const w3 = workout(9003, day3);
    const sets = [
      set(w1, BENCH, 80, 8),
      set(w1, SQUAT, 100, 5),
      set(w1, SQUAT, 60, 10, 'warmup'),
      // Day 2: bench improves, squat repeats.
      set(w2, BENCH, 82.5, 8),
      set(w2, SQUAT, 100, 5),
      // Day 3: the same as day 2.
      set(w3, BENCH, 82.5, 8),
      set(w3, SQUAT, 100, 5),
    ];
    const summaries = computeWorkoutSummaries({
      workouts: [w3, w1, w2],
      sets,
      exercises: EXERCISES,
      bodyMetrics: [],
    });
    // The first session of each lift is its first record.
    expect(summaries[w1.id]).toEqual({ workingSets: 2, volumeKg: 80 * 8 + 100 * 5, prCount: 2 });
    expect(summaries[w2.id]).toEqual({ workingSets: 2, volumeKg: 82.5 * 8 + 100 * 5, prCount: 1 });
    expect(summaries[w3.id]?.prCount).toBe(0);
  });

  it('gives a workout with no weighted working set a null volume', () => {
    const startedAt = Date.parse('2026-12-01T10:00:00Z');
    const w = asRecord(
      makeWorkoutInput({
        id: makeUuid(9100),
        status: 'completed',
        startedAt,
        endedAt: startedAt + 600_000,
      }),
    ) as TableRecord<'workouts'>;
    const plank = asRecord(
      makeSetInput(w.id, 'k', PLANK, {
        weight: null,
        reps: null,
        durationSec: 60,
        completedAt: startedAt + 60_000,
      }),
    ) as TableRecord<'sets'>;
    const summaries = computeWorkoutSummaries({
      workouts: [w],
      sets: [plank],
      exercises: EXERCISES,
      bodyMetrics: [],
    });
    expect(summaries[w.id]).toEqual({ workingSets: 1, volumeKg: null, prCount: 0 });
  });
});
