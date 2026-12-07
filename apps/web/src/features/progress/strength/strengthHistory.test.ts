import { beforeEach, describe, expect, it } from 'vitest';
import type { TableRecord } from '@castiron/core/schema';
import { strengthLevel } from '@castiron/core/training';
import { getSettings, listAll, listCatalogExercises, put, type CastironDb } from '@/db';
import type { Day } from '@/lib/dates';
import {
  BENCH_ID,
  CURL_ID,
  PRESS_ID,
  ROW_ID,
  SQUAT_ID,
  freshDb,
  putSession,
  putSettings,
  putWeighIn,
  seedCatalog,
  uuid,
  weighInFields,
} from '../test/helpers';
import { WINDOW_DAYS, computeStrengthHistory, type StrengthHistoryRows } from './strengthHistory';

const TODAY = '2026-12-09' as Day;

async function rows(db: CastironDb, today: Day = TODAY): Promise<StrengthHistoryRows> {
  const [sets, workouts, settings, bodyMetrics, prefs, custom, catalog] = await Promise.all([
    listAll('sets', db),
    listAll('workouts', db),
    getSettings(db),
    listAll('bodyMetrics', db),
    listAll('exercisePrefs', db),
    listAll('customExercises', db),
    listCatalogExercises(db),
  ]);
  return { sets, workouts, settings, bodyMetrics, prefs, custom, catalog, today };
}

async function compute(db: CastironDb, today: Day = TODAY) {
  return computeStrengthHistory(await rows(db, today));
}

describe('computeStrengthHistory', () => {
  let db: CastironDb;
  beforeEach(async () => {
    db = await freshDb();
    await seedCatalog();
    await putSettings({ profile: { equationSex: 'male' } });
    await putWeighIn('2026-11-01', 80);
  });

  it('is empty with no lifts', async () => {
    const value = await compute(db);
    expect(value.points).toEqual([]);
    expect(value.latest).toBeNull();
    expect(value.scoredSetCount).toBe(0);
    expect(value.hasWeighIn).toBe(true);
  });

  it('shows Building (no level) below 5/5 groups and a level at 5/5', async () => {
    await putSession('2026-12-01', BENCH_ID, 100, 5);
    await putSession('2026-12-02', SQUAT_ID, 120, 5);
    await putSession('2026-12-03', ROW_ID, 80, 5);
    await putSession('2026-12-04', PRESS_ID, 60, 5);
    const building = (await compute(db)).latest;
    expect(building?.scored).toBe(4);
    expect(building?.complete).toBe(false);
    expect(building?.level).toBeNull();
    expect(building?.overall).toEqual(expect.any(Number));

    await putSession('2026-12-05', CURL_ID, 40, 8);
    const full = (await compute(db)).latest;
    expect(full?.scored).toBe(5);
    expect(full?.complete).toBe(true);
    expect(full?.level).toBe(strengthLevel(full?.overall ?? 0));
    expect(full?.level).not.toBeNull();
  });

  it('never lowers the score when a lift gets heavier, is swapped up or a group is first trained', async () => {
    await putSession('2026-12-01', BENCH_ID, 100, 5);
    const base = (await compute(db)).latest?.overall ?? 0;
    expect(base).toBeGreaterThan(0);

    await putSession('2026-12-02', BENCH_ID, 110, 5);
    const heavier = (await compute(db)).latest?.overall ?? 0;
    expect(heavier).toBeGreaterThan(base);

    await putSession('2026-12-03', SQUAT_ID, 60, 5);
    const withLegs = (await compute(db)).latest?.overall ?? 0;
    expect(withLegs).toBeGreaterThanOrEqual(heavier);
  });

  it('marks weeks with no weigh-in and with no sex as gaps, not zero', async () => {
    const empty = await freshDb();
    await seedCatalog();
    await putSettings({ profile: { equationSex: 'male' } });
    await putSession('2026-12-01', BENCH_ID, 100, 5);
    const noWeighIn = await compute(empty);
    expect(noWeighIn.latest?.gap).toBe('noWeighIn');
    expect(noWeighIn.latest?.overall).toBeNull();
    expect(noWeighIn.hasWeighIn).toBe(false);
    expect(noWeighIn.scoredSetCount).toBeGreaterThan(0);

    await putSettings({ profile: { equationSex: null } });
    await putWeighIn('2026-11-01', 80);
    const noSex = await compute(empty);
    expect(noSex.latest?.gap).toBe('noSex');
  });

  it('ignores weigh-ins excluded from the trend', async () => {
    const other = await freshDb();
    await seedCatalog();
    await putSettings({ profile: { equationSex: 'male' } });
    await put('bodyMetrics', weighInFields('2026-11-01', 80, { excludeFromTrend: true }));
    await putSession('2026-12-01', BENCH_ID, 100, 5);
    const value = await compute(other);
    expect(value.hasWeighIn).toBe(false);
    expect(value.latest?.gap).toBe('noWeighIn');
  });

  it('does not leak sets from after today', async () => {
    await putSession('2026-12-01', BENCH_ID, 100, 5);
    const before = await compute(db);
    await putSession('2026-12-20', SQUAT_ID, 200, 5);
    const after = await compute(db);
    expect(after.points).toEqual(before.points);
    expect(after.latest).toEqual(before.latest);
    expect(after.points.at(-1)?.weekEnd).toBe(TODAY);
  });

  it('keeps a set in the window for 180 days, not 181', async () => {
    // Monday 2026-01-05; the window is `weekEnd − 180 < day ≤ weekEnd`.
    await putSession('2026-01-05', BENCH_ID, 100, 5);
    const inside = '2026-07-03' as Day; // day + 179
    const outside = '2026-07-04' as Day; // day + 180
    expect(WINDOW_DAYS).toBe(180);
    await putWeighIn('2026-01-01', 80);
    const kept = (await compute(db, inside)).latest;
    expect(kept?.scored).toBe(1);
    expect(kept?.overall).toBeGreaterThan(0);
    const gone = (await compute(db, outside)).latest;
    expect(gone?.scored).toBe(0);
    expect(gone?.gap).toBeNull();
    expect(gone?.complete).toBe(false);
  });

  it('ends weeks on the configured week start', async () => {
    await putSession('2026-11-17', BENCH_ID, 100, 5); // a Tuesday
    const monday = await compute(db);
    expect(monday.weekStart).toBe(1);
    expect(monday.points[0]?.weekEnd).toBe('2026-11-22'); // Sunday

    await putSettings({ profile: { equationSex: 'male' }, weekStart: 0 });
    const sunday = await compute(db);
    expect(sunday.weekStart).toBe(0);
    expect(sunday.points[0]?.weekEnd).toBe('2026-11-21'); // Saturday
  });

  // Measured ~1.8 s unloaded; coverage instrumentation on a busy CI server makes it 3x slower, so the guard is
  // a generous ceiling that still catches a quadratic regression (a naive per-week full scan takes minutes).
  it('computes about 260 weeks over 50,000 sets within a bounded time', { timeout: 60_000 }, () => {
    const setsList: TableRecord<'sets'>[] = [];
    const workoutsList: TableRecord<'workouts'>[] = [];
    const start = Date.parse('2021-12-13T10:00:00Z');
    const ids = [BENCH_ID, SQUAT_ID, ROW_ID, PRESS_ID, CURL_ID];
    for (let w = 0; w < 1300; w += 1) {
      const dayMs = start + w * 86_400_000 * 1.4;
      const dayIso = new Date(dayMs).toISOString().slice(0, 10);
      const workoutId = uuid();
      workoutsList.push({
        id: workoutId,
        day: dayIso,
        status: 'completed',
        bodyweight: null,
        deleted: false,
      } as unknown as TableRecord<'workouts'>);
      for (let s = 0; s < 38; s += 1) {
        const exerciseId = ids[s % ids.length] ?? BENCH_ID;
        setsList.push({
          id: uuid(),
          workoutId,
          exerciseId,
          exerciseKey: exerciseId,
          kind: 'working',
          weight: { value: 60 + (w % 40), unit: 'kg' },
          reps: 5,
          rir: 2,
          rpe: null,
          durationSec: null,
          distance: null,
          side: null,
          completedAt: dayMs,
          pain: false,
          deleted: false,
        } as unknown as TableRecord<'sets'>);
      }
    }
    expect(setsList.length).toBeGreaterThanOrEqual(49_000);
    const bodyMetrics = [
      { ...weighInFields('2021-12-01', 80), deleted: false },
    ] as unknown as TableRecord<'bodyMetrics'>[];
    const catalog = [BENCH_ID, SQUAT_ID, ROW_ID, PRESS_ID, CURL_ID].map((id, i) => ({
      id,
      anchor: (['bench', 'squat', 'row', 'ohp', 'curl'] as const)[i] ?? null,
      kx: 1,
      bodyweightFraction: 0,
      equipment: 'barbell',
      loadType: 'barbell',
      unilateral: false,
    })) as unknown as StrengthHistoryRows['catalog'];
    const settings = {
      profile: { equationSex: 'male' },
      training: { weekStart: 1 },
    } as unknown as StrengthHistoryRows['settings'];
    const started = performance.now();
    const value = computeStrengthHistory({
      sets: setsList,
      workouts: workoutsList,
      catalog,
      custom: [],
      prefs: [],
      bodyMetrics,
      settings,
      today: '2026-12-09',
    });
    const elapsed = performance.now() - started;
    expect(value.points.length).toBeGreaterThan(240);
    expect(elapsed).toBeLessThan(15_000);
  });
});
