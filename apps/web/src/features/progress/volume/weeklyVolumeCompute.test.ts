import { beforeEach, describe, expect, it } from 'vitest';
import {
  getDerived,
  bumpTableVersions,
  getSettings,
  listAll,
  listCatalogExercises,
  put,
  type CastironDb,
} from '@/db';
import type { Day } from '@/lib/dates';
import {
  BENCH_ID,
  SQUAT_ID,
  freshDb,
  putSession,
  putSettings,
  seedCatalog,
  setInput,
  workoutInput,
} from '../test/helpers';
import {
  WEEKLY_VOLUME_CALC_VERSION,
  WEEKLY_VOLUME_INPUTS,
  WEEKLY_VOLUME_KEY,
  readWeeklyVolume,
} from '../derived';
import { RECENT_DAYS, computeWeeklyVolume } from './weeklyVolumeCompute';

const TODAY = '2026-12-09' as Day; // a Wednesday; the week starting Monday 2026-12-07
const WEEK = '2026-12-07';

async function compute(db: CastironDb) {
  const [sets, workouts, custom, catalog, settings] = await Promise.all([
    listAll('sets', db),
    listAll('workouts', db),
    listAll('customExercises', db),
    listCatalogExercises(db),
    getSettings(db),
  ]);
  return computeWeeklyVolume({ sets, workouts, custom, catalog, settings, today: TODAY });
}

describe('computeWeeklyVolume', () => {
  let db: CastironDb;
  beforeEach(async () => {
    db = await freshDb();
    await seedCatalog();
    await putSettings({ weekStart: 1 });
  });

  it('is empty with no workouts', async () => {
    const value = await compute(db);
    expect(value.weeks).toEqual({});
    expect(value.workoutDays).toEqual({});
    expect(value.firstWorkoutAtMs).toBeNull();
    expect(value.recentSets).toEqual([]);
    expect(value.computedOn).toBe(TODAY);
  });

  it('counts a primary muscle 1 and a secondary muscle half a set', async () => {
    await putSession('2026-12-08', BENCH_ID, 100, 5, 4);
    const week = (await compute(db)).weeks[WEEK];
    expect(week?.chest).toBe(4);
    expect(week?.triceps).toBe(2);
    expect(week?.shoulders).toBe(2);
    expect(week?.quadriceps).toBeUndefined();
  });

  it('leaves out warm-ups and sets far from failure (RIR above 4)', async () => {
    const workout = workoutInput('2026-12-08');
    await put('workouts', workout);
    await put('sets', setInput(workout.id, BENCH_ID, '2026-12-08', { kind: 'warmup' }));
    await put('sets', setInput(workout.id, BENCH_ID, '2026-12-08', { rir: 5 }));
    await put('sets', setInput(workout.id, BENCH_ID, '2026-12-08', { rir: 4 }));
    expect((await compute(db)).weeks[WEEK]?.chest).toBe(1);
  });

  it('ignores active and discarded workouts and sets without a completion time', async () => {
    const live = workoutInput('2026-12-08', { status: 'active', endedAt: null });
    await put('workouts', live);
    await put('sets', setInput(live.id, BENCH_ID, '2026-12-08'));
    const discarded = workoutInput('2026-12-08', { status: 'discarded' });
    await put('workouts', discarded);
    await put('sets', setInput(discarded.id, BENCH_ID, '2026-12-08'));
    const open = workoutInput('2026-12-08');
    await put('workouts', open);
    await put('sets', setInput(open.id, BENCH_ID, '2026-12-08', { completedAt: null }));
    const value = await compute(db);
    expect(value.weeks).toEqual({});
    expect(value.workoutDays['2026-12-08']).toBe(1);
  });

  it('splits weeks by the configured week start', async () => {
    await putSession('2026-12-06', SQUAT_ID, 100, 5, 2); // Sunday
    const monday = await compute(db);
    expect(Object.keys(monday.weeks)).toEqual(['2026-11-30']);
    await putSettings({ weekStart: 0 });
    const sunday = await compute(db);
    expect(Object.keys(sunday.weeks)).toEqual(['2026-12-06']);
    expect(sunday.weekStart).toBe(0);
  });

  it('caches only the trailing 14 days of sets for freshness, and the first workout time', async () => {
    await putSession('2026-11-01', BENCH_ID, 100, 5, 2);
    await putSession('2026-12-08', SQUAT_ID, 100, 5, 2);
    const value = await compute(db);
    expect(RECENT_DAYS).toBe(14);
    expect(value.recentSets).toHaveLength(2);
    expect(value.recentSets.every((s) => s.day === '2026-12-08')).toBe(true);
    expect(value.firstWorkoutAtMs).toBe(Date.parse('2026-11-01T10:00:00Z'));
  });
});

describe('weeklyVolume derived cache', () => {
  let db: CastironDb;
  beforeEach(async () => {
    db = await freshDb();
    await putSettings({ weekStart: 1 });
  });

  const get = () =>
    getDerived(
      WEEKLY_VOLUME_KEY,
      WEEKLY_VOLUME_INPUTS,
      WEEKLY_VOLUME_CALC_VERSION,
      (d) => readWeeklyVolume(d),
      db,
    );

  it('lists the settings and catalog among its inputs', () => {
    expect(WEEKLY_VOLUME_INPUTS).toContain('settings');
    expect(WEEKLY_VOLUME_INPUTS).toContain('catalogExercises');
  });

  it('recomputes when the catalog loads, with no set write', async () => {
    const workout = await putSession('2026-12-08', BENCH_ID, 100, 5, 3);
    expect(workout).toBeTruthy();
    const before = await get();
    expect(Object.keys(before.weeks)).toEqual([]);

    await seedCatalog();
    await bumpTableVersions(db, ['catalogExercises']);
    const after = await get();
    const total = Object.values(after.weeks).reduce((sum, w) => sum + (w.chest ?? 0), 0);
    expect(total).toBe(3);
  });

  it('recomputes when the week start changes', async () => {
    await seedCatalog();
    await putSession('2026-12-06', SQUAT_ID, 100, 5, 2);
    const monday = await get();
    await putSettings({ weekStart: 0 });
    const sunday = await get();
    expect(Object.keys(monday.weeks)).not.toEqual(Object.keys(sunday.weeks));
  });
});
