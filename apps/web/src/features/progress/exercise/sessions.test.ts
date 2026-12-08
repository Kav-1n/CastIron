import { beforeEach, describe, expect, it } from 'vitest';
import { miToM } from '@castiron/core/units';
import { listAll, put, type CastironDb } from '@/db';
import {
  freshDb,
  putSession,
  putWeighIn,
  setInput,
  workoutInput,
  BENCH_ID,
  SQUAT_ID,
  PULLUP_ID,
  seedCatalog,
} from '../test/helpers';
import { computeExerciseSessions, type ExerciseSessionRows } from './sessions';

const BARBELL: ExerciseSessionRows['info'] = {
  equipment: 'barbell',
  loadType: 'barbell',
  bodyweightFraction: 0,
  unilateral: false,
};

async function sessions(db: CastironDb, id: string, info = BARBELL) {
  const [sets, workouts, bodyMetrics] = await Promise.all([
    listAll('sets', db),
    listAll('workouts', db),
    listAll('bodyMetrics', db),
  ]);
  return computeExerciseSessions(id, { sets, workouts, bodyMetrics, info });
}

describe('computeExerciseSessions', () => {
  let db: CastironDb;
  beforeEach(async () => {
    db = await freshDb();
    await seedCatalog();
  });

  it('is empty for an exercise that was never done', async () => {
    await putSession('2026-12-01', SQUAT_ID, 100, 5);
    expect(await sessions(db, BENCH_ID)).toEqual([]);
  });

  it('gives the best e1RM, heaviest set and total volume of each session, newest first', async () => {
    await putSession('2026-12-01', BENCH_ID, 100, 5, 3);
    await putSession('2026-12-03', BENCH_ID, 110, 5, 2);
    const result = await sessions(db, BENCH_ID);
    expect(result.map((s) => s.day)).toEqual(['2026-12-03', '2026-12-01']);
    expect(result[1]?.sets).toBe(3);
    expect(result[1]?.topSetKg).toBe(100);
    expect(result[1]?.volumeKg).toBe(1500);
    expect(result[0]?.volumeKg).toBe(1100);
    expect(result[0]?.bestE1rmKg).toBeGreaterThan(result[1]?.bestE1rmKg ?? 0);
  });

  it('leaves out warm-ups, active workouts and sets that are not completed', async () => {
    const done = workoutInput('2026-12-01');
    await put('workouts', done);
    await put(
      'sets',
      setInput(done.id, BENCH_ID, '2026-12-01', {
        kind: 'warmup',
        weight: { value: 200, unit: 'kg' },
      }),
    );
    await put(
      'sets',
      setInput(done.id, BENCH_ID, '2026-12-01', {
        completedAt: null,
        weight: { value: 300, unit: 'kg' },
      }),
    );
    await put(
      'sets',
      setInput(done.id, BENCH_ID, '2026-12-01', { weight: { value: 90, unit: 'kg' } }),
    );
    const active = workoutInput('2026-12-02', { status: 'active', endedAt: null });
    await put('workouts', active);
    await put('sets', setInput(active.id, BENCH_ID, '2026-12-02'));
    const result = await sessions(db, BENCH_ID);
    expect(result).toHaveLength(1);
    expect(result[0]?.sets).toBe(1);
    expect(result[0]?.topSetKg).toBe(90);
  });

  it('adds the body weight to a bodyweight lift from the nearest earlier weigh-in', async () => {
    await putWeighIn('2026-11-20', 80);
    await putSession('2026-12-01', PULLUP_ID, 0, 5, 1);
    const info: ExerciseSessionRows['info'] = {
      equipment: 'bodyweight',
      loadType: 'bodyweight',
      bodyweightFraction: 1,
      unilateral: false,
    };
    const [session] = await sessions(db, PULLUP_ID, info);
    expect(session?.topSetKg).toBe(80);
  });

  it('records time and distance for cardio-style sets without a load', async () => {
    const workout = workoutInput('2026-12-01');
    await put('workouts', workout);
    await put(
      'sets',
      setInput(workout.id, BENCH_ID, '2026-12-01', {
        weight: null,
        reps: null,
        durationSec: 600,
        distance: { value: 2, unit: 'km' },
      }),
    );
    const [session] = await sessions(db, BENCH_ID);
    expect(session?.bestDurationSec).toBe(600);
    expect(session?.bestDistanceM).toBe(2000);
    expect(session?.volumeKg).toBeNull();
  });

  it('converts miles through core and keeps the unit the longest distance was logged in', async () => {
    const workout = workoutInput('2026-12-01');
    await put('workouts', workout);
    await put(
      'sets',
      setInput(workout.id, BENCH_ID, '2026-12-01', {
        weight: null,
        reps: null,
        durationSec: 900,
        distance: { value: 1, unit: 'mi' },
      }),
    );
    await put(
      'sets',
      setInput(workout.id, BENCH_ID, '2026-12-01', {
        order: 2000,
        weight: null,
        reps: null,
        durationSec: 900,
        distance: { value: 1, unit: 'km' },
      }),
    );
    const [session] = await sessions(db, BENCH_ID);
    expect(session?.bestDistanceM).toBeCloseTo(miToM(1), 6);
    expect(session?.distanceUnit).toBe('mi');
  });
});
