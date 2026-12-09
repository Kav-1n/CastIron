import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb, put, remove } from '@/db';
import { readAllExerciseStats, readExerciseStats } from './stats.ts';
import {
  makeSetInput,
  makeUuid,
  makeWorkoutInput,
  resetTrainingTestDb,
  SAMPLE_CATALOG,
  seedCatalogExercises,
} from './test/fixtures.ts';

const BENCH = 'fx:Barbell_Bench_Press_-_Medium_Grip';
const DB_BENCH = 'fx:Dumbbell_Bench_Press';

beforeEach(async () => {
  vi.restoreAllMocks();
  await resetTrainingTestDb();
});

/** Two completed workouts and an active one, with sets of two exercises, warm-ups, a deleted set and an open set. */
async function seedHistory(): Promise<void> {
  await seedCatalogExercises(SAMPLE_CATALOG);
  const days = ['2026-12-01', '2026-12-03'] as const;
  for (const [i, day] of days.entries()) {
    const workoutId = makeUuid();
    const slotA = makeUuid();
    const slotB = makeUuid();
    await put(
      'workouts',
      makeWorkoutInput({
        id: workoutId,
        day,
        status: 'completed',
        startedAt: Date.parse(`${day}T10:00:00Z`),
        endedAt: Date.parse(`${day}T11:00:00Z`),
      }),
    );
    const at = (minute: number) => Date.parse(`${day}T10:${String(minute).padStart(2, '0')}:00Z`);
    // Ids in reverse completion order, so the index order differs from the id order.
    const ids = [makeUuid(900 - i * 10), makeUuid(899 - i * 10), makeUuid(898 - i * 10)] as const;
    await put(
      'sets',
      makeSetInput(workoutId, slotA, BENCH, { id: ids[0], kind: 'warmup', completedAt: at(1) }),
    );
    await put(
      'sets',
      makeSetInput(workoutId, slotA, BENCH, { id: ids[1], order: 2000, completedAt: at(5) }),
    );
    // Same `order` as the set above, completed later but with a lower id: the session keeps the two in input order
    // (a stable sort by `order`), so the summary matches the full map's only when the input is in id order.
    await put(
      'sets',
      makeSetInput(workoutId, slotA, BENCH, {
        id: makeUuid(897 - i * 10),
        order: 2000,
        weight: { value: 85, unit: 'kg' },
        reps: 6,
        completedAt: at(7),
      }),
    );
    await put(
      'sets',
      makeSetInput(workoutId, slotA, BENCH, {
        id: ids[2],
        order: 3000,
        weight: { value: 90 + i * 5, unit: 'kg' },
        reps: 5,
        completedAt: at(9),
      }),
    );
    await put('sets', makeSetInput(workoutId, slotB, DB_BENCH, { completedAt: at(20) }));
    await put('sets', makeSetInput(workoutId, slotB, DB_BENCH, { order: 2000, completedAt: null }));
    const gone = makeSetInput(workoutId, slotB, DB_BENCH, {
      order: 3000,
      weight: { value: 200, unit: 'kg' },
    });
    await put('sets', gone);
    await remove('sets', gone.id);
  }
  const activeId = makeUuid();
  await put('workouts', makeWorkoutInput({ id: activeId, status: 'active' }));
  await put(
    'sets',
    makeSetInput(activeId, makeUuid(), BENCH, { weight: { value: 300, unit: 'kg' } }),
  );
}

describe('readAllExerciseStats (PERF-K96b)', () => {
  it('never reads the whole sets table in one transaction', async () => {
    // One `toArray()` of the table held a read-only transaction over every set for 1.3 s on the heavy profile, and the
    // logger's tick saves waited behind it.
    const db = getDb();
    const whole = vi.spyOn(db.table('sets'), 'toArray');
    expect(await readAllExerciseStats(db)).toEqual({});
    expect(whole).not.toHaveBeenCalled();
  });
});

describe('readExerciseStats (PERF-K96b round 2)', () => {
  it("equals the full map's entry for each exercise, and null for one without history", async () => {
    await seedHistory();
    const all = await readAllExerciseStats();
    expect(Object.keys(all).sort()).toEqual([BENCH, DB_BENCH].sort());
    expect(all[BENCH]?.maxLoadKg).toBe(95);
    for (const id of [BENCH, DB_BENCH]) {
      expect(await readExerciseStats(id)).toEqual(all[id]);
    }
    expect(await readExerciseStats('fx:Pullups')).toBeNull();
    expect(await readExerciseStats('__proto__')).toBeNull();
  });

  it('reads only the sets of that exercise, never the whole table', async () => {
    await seedHistory();
    const db = getDb();
    const whole = vi.spyOn(db.table('sets'), 'toArray');
    const scan = vi.spyOn(db.table('sets'), 'where');
    await readExerciseStats(BENCH, db);
    expect(whole).not.toHaveBeenCalled();
    expect(scan).toHaveBeenCalledWith('[exerciseId+completedAt]');
  });
});
