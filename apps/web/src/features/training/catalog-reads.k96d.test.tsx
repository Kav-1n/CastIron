/**
 * PERF-K96d: a catalog-only change (the loader's commits to `catalogExercises`/`catalogFoods`, then its
 * `meta.catalog` swap) must not re-read the history on the logger, and the new catalog must still reach the screen.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bumpTableVersions, getDb, put, setMeta, type PutInput } from '@/db';
import { useAllExercises } from './data.ts';
import { useSubstitutionLookup } from './gyms.ts';
import { readAllExerciseStats, readExerciseStats } from './stats.ts';
import {
  makeCatalogExercise,
  makeSetInput,
  makeUuid,
  makeWorkoutInput,
  resetTrainingTestDb,
  SAMPLE_CATALOG,
  seedCatalogExercises,
} from './test/fixtures.ts';

const BENCH = 'fx:Barbell_Bench_Press_-_Medium_Grip';
const ZERCHER = 'fx:Zercher_Squat';

beforeEach(async () => {
  vi.restoreAllMocks();
  await resetTrainingTestDb();
});

/** The loader's last step (§3.2): swap `meta.catalog` and bump the catalog stores' versions in one transaction. */
async function swapCatalog(loadedAt: number): Promise<void> {
  const db = getDb();
  await db.transaction('rw', db.meta, async () => {
    await setMeta(db, 'catalog', { source: 'fixtures', release: 'test', hashes: {}, loadedAt });
    await bumpTableVersions(db, ['catalogExercises', 'catalogFoods']);
  });
}

/** A live custom exercise. */
function meadowsRow(id: string): PutInput<'customExercises'> {
  return {
    id,
    name: 'Meadows Row',
    aliases: [],
    equipment: 'barbell',
    loadType: 'plateLoaded',
    trackingMode: 'weightReps',
    muscles: { primary: ['lats'], secondary: ['biceps'] },
    unilateral: true,
    increment: { value: 2.5, unit: 'kg' },
    bodyweightFraction: 0,
    restClass: 'compound',
    archived: false,
  };
}

/** Gives every live query and effect a chance to re-run. */
async function settle(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 150));
  });
}

describe('catalog lists on the logger (PERF-K96d)', () => {
  it("re-reads nothing on the loader's commits to the catalog stores, and shows the new rows after the swap", async () => {
    await seedCatalogExercises(SAMPLE_CATALOG);
    await swapCatalog(1);
    const { result } = renderHook(() => useAllExercises());
    await waitFor(() => {
      expect(result.current.byId.has(BENCH)).toBe(true);
    });
    const db = getDb();
    const reads = vi.spyOn(db.catalogExercises, 'toArray');

    // The loader's chunk commits: rows change, `meta.catalog` does not (yet).
    await act(async () => {
      await db.catalogExercises.bulkPut([makeCatalogExercise(ZERCHER)]);
      await db.catalogFoods.clear();
    });
    await settle();
    expect(reads).not.toHaveBeenCalled();

    // The swap: one read, and the new row reaches the screen without a reload.
    await act(async () => {
      await swapCatalog(2);
    });
    await waitFor(() => {
      expect(result.current.byId.has(ZERCHER)).toBe(true);
    });
    expect(result.current.byId.has(BENCH)).toBe(true);
    expect(reads).toHaveBeenCalledTimes(1);
  });

  it('shares one read of the catalog between the screens that list it', async () => {
    await seedCatalogExercises(SAMPLE_CATALOG);
    await swapCatalog(1);
    const db = getDb();
    const reads = vi.spyOn(db.catalogExercises, 'toArray');
    const { result } = renderHook(() => ({
      all: useAllExercises(),
      lookup: useSubstitutionLookup(),
    }));
    await waitFor(() => {
      expect(result.current.all.byId.has(BENCH)).toBe(true);
      expect(result.current.lookup.has(BENCH)).toBe(true);
    });
    await settle();
    expect(reads).toHaveBeenCalledTimes(1);
  });

  it('still shows custom exercises, and their edits, next to the catalog', async () => {
    await seedCatalogExercises(SAMPLE_CATALOG);
    await swapCatalog(1);
    const customId = makeUuid();
    const custom = meadowsRow(customId);
    await put('customExercises', custom);
    const { result } = renderHook(() => useAllExercises());
    await waitFor(() => {
      expect(result.current.byId.get(`custom:${customId}`)?.name).toBe('Meadows Row');
      expect(result.current.byId.has(BENCH)).toBe(true);
    });
    await act(async () => {
      await put('customExercises', { ...custom, name: 'Landmine Row' });
    });
    await waitFor(() => {
      expect(result.current.byId.get(`custom:${customId}`)?.name).toBe('Landmine Row');
    });
  });

  it('reads the store once per mount before the first catalog load', async () => {
    await seedCatalogExercises(SAMPLE_CATALOG);
    const { result } = renderHook(() => useAllExercises());
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
      expect(result.current.byId.has(BENCH)).toBe(true);
    });
  });
});

describe('readExerciseStats on a catalog swap (PERF-K96d)', () => {
  /** One completed workout with sets of a catalog exercise and of a custom one, plus another workout without them. */
  async function seed(): Promise<string> {
    await seedCatalogExercises(SAMPLE_CATALOG);
    const customId = makeUuid();
    await put('customExercises', meadowsRow(customId));
    for (const day of ['2026-12-01', '2026-12-03'] as const) {
      const workoutId = makeUuid();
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
      await put(
        'sets',
        makeSetInput(workoutId, makeUuid(), BENCH, {
          weight: { value: 100, unit: 'kg' },
          reps: 5,
          completedAt: at(5),
        }),
      );
      await put(
        'sets',
        makeSetInput(workoutId, makeUuid(), `custom:${customId}`, {
          weight: { value: 40, unit: 'kg' },
          reps: 10,
          completedAt: at(20),
        }),
      );
    }
    await put(
      'workouts',
      makeWorkoutInput({
        id: makeUuid(),
        day: '2026-12-05',
        status: 'completed',
        startedAt: Date.parse('2026-12-05T10:00:00Z'),
        endedAt: Date.parse('2026-12-05T11:00:00Z'),
      }),
    );
    return `custom:${customId}`;
  }

  it('reads neither the whole catalog, the custom exercises nor the workouts, and equals the full map', async () => {
    const customExerciseId = await seed();
    const all = await readAllExerciseStats();
    const db = getDb();
    const whole = [
      vi.spyOn(db.catalogExercises, 'toArray'),
      vi.spyOn(db.table('customExercises'), 'toArray'),
      vi.spyOn(db.table('workouts'), 'toArray'),
      vi.spyOn(db.table('sets'), 'toArray'),
    ];
    for (const id of [BENCH, customExerciseId]) {
      expect(all[id]).toBeDefined();
      expect(await readExerciseStats(id, db)).toEqual(all[id]);
    }
    for (const spy of whole) expect(spy).not.toHaveBeenCalled();
  });
});
