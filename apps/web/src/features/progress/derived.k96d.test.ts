/**
 * PERF-K96d: the catalog swap bumps `catalogExercises`' table version, so Today's Strength Score and weekly volume
 * recompute. That recompute must join the new catalog with the history rows already read for the same table
 * versions, not read the whole history again; a user write must still make it read again.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bumpTableVersions, getDb, setMeta, type CastironDb } from '@/db';
import { readStrengthHistory, readWeeklyVolume } from './derived';
import {
  BENCH_ID,
  SAMPLE_CATALOG,
  ago,
  freshDb,
  putSession,
  putSettings,
  putWeighIn,
  seedCatalog,
} from './test/helpers';

const HISTORY = ['sets', 'workouts', 'bodyMetrics', 'exercisePrefs', 'customExercises'] as const;

let db: CastironDb;

beforeEach(async () => {
  vi.restoreAllMocks();
  db = await freshDb();
  await seedCatalog();
  await putSettings({ profile: { equationSex: 'male' } });
  await putWeighIn(ago(20), 80);
  await putSession(ago(3), BENCH_ID, 100, 5);
});

/** The loader's last steps (§3.2): rows first, then the `meta.catalog` swap with the version bump. */
async function releaseCatalog(rows: typeof SAMPLE_CATALOG, loadedAt: number): Promise<void> {
  await getDb().catalogExercises.bulkPut([...rows]);
  await db.transaction('rw', db.meta, async () => {
    await setMeta(db, 'catalog', { source: 'fixtures', release: 'next', hashes: {}, loadedAt });
    await bumpTableVersions(db, ['catalogExercises', 'catalogFoods']);
  });
}

function spyHistoryReads() {
  return HISTORY.map((table) => vi.spyOn(db.table(table), 'toArray'));
}

/** The bench press with another anchor mapping and muscles, as a data release could ship it. */
function benchChanged(): typeof SAMPLE_CATALOG {
  return SAMPLE_CATALOG.map((row) =>
    row.id === BENCH_ID
      ? { ...row, anchor: null, kx: null, primaryMuscles: ['quadriceps'], secondaryMuscles: [] }
      : row,
  );
}

describe('Today after a catalog-only change (PERF-K96d)', () => {
  it('recomputes the Strength Score from the new catalog without reading the history again', async () => {
    const before = await readStrengthHistory(db);
    expect(before.scoredSetCount).toBeGreaterThan(0);

    await releaseCatalog(benchChanged(), Date.parse('2026-02-01T00:00:00Z'));
    const reads = spyHistoryReads();
    const after = await readStrengthHistory(db);
    // The bench press no longer maps to an anchor, so its sets no longer score.
    expect(after.scoredSetCount).toBe(0);
    for (const spy of reads) expect(spy).not.toHaveBeenCalled();
  });

  it('recomputes the weekly volume from the new catalog without reading the history again', async () => {
    const before = await readWeeklyVolume(db);
    expect(JSON.stringify(before.weeks)).toContain('chest');

    await releaseCatalog(benchChanged(), Date.parse('2026-02-01T00:00:00Z'));
    const reads = spyHistoryReads();
    const after = await readWeeklyVolume(db);
    expect(JSON.stringify(after.weeks)).not.toContain('chest');
    expect(JSON.stringify(after.weeks)).toContain('quadriceps');
    for (const spy of reads) expect(spy).not.toHaveBeenCalled();
  });

  it('reads the history again after a user write, and counts the new rows', async () => {
    const before = await readWeeklyVolume(db);
    const setsBefore = before.recentSets.length;
    const strengthBefore = await readStrengthHistory(db);

    await putSession(ago(1), BENCH_ID, 105, 5);
    const sets = vi.spyOn(db.table('sets'), 'toArray');
    const workouts = vi.spyOn(db.table('workouts'), 'toArray');
    const after = await readWeeklyVolume(db);
    expect(after.recentSets.length).toBeGreaterThan(setsBefore);
    expect(sets).toHaveBeenCalled();
    expect(workouts).toHaveBeenCalled();
    expect((await readStrengthHistory(db)).scoredSetCount).toBeGreaterThan(
      strengthBefore.scoredSetCount,
    );
  });

  it('reads the catalog again after the swap, once for both values', async () => {
    await readStrengthHistory(db);
    await readWeeklyVolume(db);
    await releaseCatalog(benchChanged(), Date.parse('2026-02-01T00:00:00Z'));
    const catalogReads = vi.spyOn(db.catalogExercises, 'toArray');
    await Promise.all([readStrengthHistory(db), readWeeklyVolume(db)]);
    expect(catalogReads).toHaveBeenCalledTimes(1);
  });
});
