import { Component, type ReactNode } from 'react';
import { setLogSink, type LogEntry } from '../lib/log.ts';
import { deleteDatabase, wipeSyncedStores } from './account.ts';
import * as catalogReads from './read/catalog.ts';
import { listAll } from './read/records.ts';
import { act, render, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  catalogVersionKey,
  readCatalogExerciseList,
  resetCatalogExerciseList,
  useCatalogExercises,
} from './catalogExerciseList.ts';
import { bumpTableVersions, getMeta, getTableVersions, setMeta, type CatalogMeta } from './meta.ts';
import {
  keptReadCount,
  listAllVersioned,
  resetVersionedReads,
  VERSIONED_READ_TTL_MS,
} from './versionedRead.ts';
import type { CastironDb } from './schema.ts';
import { catalogExercise, freshDb, resetDatabase, water } from './test/helpers.ts';
import { put, putMany } from './write.ts';

// PERF-K96d: the catalog list follows `meta.catalog` (one shared read per catalog version), and derived computes keep
// whole-table history reads per table version, so a catalog-only change re-reads neither the catalog stores on each
// loader commit nor the history.

let db: CastironDb;

const META: CatalogMeta = {
  source: 'fixtures',
  release: 'r1',
  hashes: { exercises: 'a' },
  loadedAt: 1,
};

beforeEach(async () => {
  db = await freshDb();
  resetCatalogExerciseList();
  resetVersionedReads();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await resetDatabase();
});

/** The loader's swap (§3.2): `meta.catalog` and the version bump in one transaction. */
async function swap(meta: CatalogMeta): Promise<void> {
  await db.transaction('rw', db.meta, async () => {
    await setMeta(db, 'catalog', meta);
    await bumpTableVersions(db, ['catalogExercises']);
  });
}

async function settle(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 150));
  });
}

describe('catalogVersionKey', () => {
  it('changes with the release, the hashes and the load time, not with countsVerified', () => {
    expect(catalogVersionKey(null)).toBeNull();
    expect(catalogVersionKey(undefined)).toBeNull();
    const key = catalogVersionKey(META);
    expect(catalogVersionKey({ ...META, countsVerified: true })).toBe(key);
    expect(catalogVersionKey({ ...META, loadedAt: 2 })).not.toBe(key);
    expect(catalogVersionKey({ ...META, release: 'r2' })).not.toBe(key);
    expect(catalogVersionKey({ ...META, hashes: { exercises: 'b' } })).not.toBe(key);
    expect(catalogVersionKey({ ...META, source: 'other' })).not.toBe(key);
  });
});

describe('readCatalogExerciseList', () => {
  it('reads once per catalog version and database, and every call before the first load', async () => {
    await db.catalogExercises.bulkPut([catalogExercise('fx:A')]);
    const reads = vi.spyOn(db.catalogExercises, 'toArray');
    const [a, b] = await Promise.all([
      readCatalogExerciseList('k1', db),
      readCatalogExerciseList('k1', db),
    ]);
    expect(a).toBe(b);
    expect(reads).toHaveBeenCalledTimes(1);
    await db.catalogExercises.bulkPut([catalogExercise('fx:B')]);
    expect((await readCatalogExerciseList('k2', db)).map((r) => r.id)).toEqual(['fx:A', 'fx:B']);
    expect(reads).toHaveBeenCalledTimes(2);
    await readCatalogExerciseList(null, db);
    await readCatalogExerciseList(null, db);
    expect(reads).toHaveBeenCalledTimes(4);
  });

  it('does not keep a failed read', async () => {
    const reads = vi
      .spyOn(db.catalogExercises, 'toArray')
      .mockRejectedValueOnce(new Error('aborted'));
    await expect(readCatalogExerciseList('k1', db)).rejects.toThrow('aborted');
    expect(await readCatalogExerciseList('k1', db)).toEqual([]);
    expect(reads).toHaveBeenCalledTimes(2);
  });
});

describe('useCatalogExercises', () => {
  it('throws an initial failure to the boundary and retries on remount', async () => {
    class Boundary extends Component<{ children: ReactNode }, { error: Error | null }> {
      override state: { error: Error | null } = { error: null };
      static getDerivedStateFromError(error: Error) {
        return { error };
      }
      override render() {
        return this.state.error?.message ?? this.props.children;
      }
    }
    function List() {
      return useCatalogExercises()?.[0]?.id ?? 'Loading';
    }
    await swap(META);
    await db.catalogExercises.put(catalogExercise('fx:A'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(db.catalogExercises, 'toArray').mockRejectedValueOnce(new Error('read aborted'));
    const view = render(
      <Boundary>
        <List />
      </Boundary>,
    );
    expect(await view.findByText('read aborted')).toBeInTheDocument();
    view.unmount();
    expect(await render(<List />).findByText('fx:A')).toBeInTheDocument();
  });

  it('keeps mounted rows, logs a failed refresh and retries on a new version', async () => {
    const logs: LogEntry[] = [];
    setLogSink((entry) => {
      logs.push(entry);
    });
    await db.catalogExercises.put(catalogExercise('fx:A'));
    await swap(META);
    const { result } = renderHook(() => useCatalogExercises());
    await waitFor(() => {
      expect(result.current?.[0]?.id).toBe('fx:A');
    });
    vi.spyOn(db.catalogExercises, 'toArray').mockRejectedValueOnce(
      new TypeError('private message'),
    );
    await act(async () => {
      await swap({ ...META, loadedAt: 2 });
    });
    await waitFor(() => {
      expect(logs).toContainEqual(
        expect.objectContaining({
          area: 'catalog',
          code: 'exercises.read.failed',
          data: { error: 'TypeError' },
        }),
      );
    });
    expect(result.current?.[0]?.id).toBe('fx:A');
    await db.catalogExercises.put(catalogExercise('fx:B'));
    await act(async () => {
      await swap({ ...META, loadedAt: 3 });
    });
    await waitFor(() => {
      expect(result.current?.map((row) => row.id)).toEqual(['fx:A', 'fx:B']);
    });
  });

  it('ignores a superseded read that finishes after the newer list', async () => {
    await swap(META);
    let finish!: (rows: ReturnType<typeof catalogExercise>[]) => void;
    const slow = new Promise<ReturnType<typeof catalogExercise>[]>((resolve) => {
      finish = resolve;
    });
    const reads = vi.spyOn(catalogReads, 'listCatalogExercises').mockReturnValueOnce(slow);
    const { result } = renderHook(() => useCatalogExercises());
    await waitFor(() => {
      expect(reads).toHaveBeenCalledTimes(1);
    });
    await db.catalogExercises.put(catalogExercise('fx:new'));
    await act(async () => {
      await swap({ ...META, loadedAt: 2 });
    });
    await waitFor(() => {
      expect(result.current?.[0]?.id).toBe('fx:new');
    });
    await act(async () => {
      finish([catalogExercise('fx:old')]);
      await slow;
    });
    expect(result.current?.[0]?.id).toBe('fx:new');
  });

  it('follows meta.catalog: no read on store commits or on the counts flag, one read on a swap', async () => {
    await db.catalogExercises.bulkPut([catalogExercise('fx:A')]);
    await swap(META);
    const { result } = renderHook(() => useCatalogExercises());
    await waitFor(() => {
      expect(result.current?.map((r) => r.id)).toEqual(['fx:A']);
    });
    const reads = vi.spyOn(db.catalogExercises, 'toArray');

    await act(async () => {
      await db.catalogExercises.bulkPut([catalogExercise('fx:B')]);
      await db.catalogFoods.clear();
      await setMeta(db, 'catalog', { ...META, countsVerified: true });
    });
    await settle();
    expect(reads).not.toHaveBeenCalled();
    // The previous version's rows stay on screen until the swap.
    expect(result.current?.map((r) => r.id)).toEqual(['fx:A']);

    await act(async () => {
      await swap({ ...META, loadedAt: 2 });
    });
    await waitFor(() => {
      expect(result.current?.map((r) => r.id)).toEqual(['fx:A', 'fx:B']);
    });
    expect(reads).toHaveBeenCalledTimes(1);
  });

  it('shows the first load when it lands after mount', async () => {
    const { result } = renderHook(() => useCatalogExercises());
    await waitFor(() => {
      expect(result.current).toEqual([]);
    });
    await act(async () => {
      await db.catalogExercises.bulkPut([catalogExercise('fx:A')]);
      await swap(META);
    });
    await waitFor(() => {
      expect(result.current?.map((r) => r.id)).toEqual(['fx:A']);
    });
    expect((await getMeta(db, 'catalog'))?.release).toBe('r1');
  });
});

describe('listAllVersioned', () => {
  it('isolates the kept array from mutations on both misses and hits', async () => {
    await put('waterLogs', water());
    const first = await listAllVersioned('waterLogs', db);
    first.pop();
    const hit = await listAllVersioned('waterLogs', db);
    expect(hit).toHaveLength(1);
    hit.pop();
    expect(await listAllVersioned('waterLogs', db)).toHaveLength(1);
  });

  it('does not label a snapshot with the version of a later write', async () => {
    await put('waterLogs', water());
    const first = await listAllVersioned('waterLogs', db, async (table, handle) => {
      const snapshot = await listAll(table, handle);
      await put('waterLogs', water());
      return snapshot;
    });
    expect(first).toHaveLength(1);
    expect(await listAllVersioned('waterLogs', db)).toHaveLength(2);
  });

  it.each(['wipe', 'delete'])('releases cached history and its timer on %s', async (action) => {
    await put('waterLogs', water());
    const timers = vi.spyOn(globalThis, 'setTimeout');
    const cancel = vi.spyOn(globalThis, 'clearTimeout');
    await listAllVersioned('waterLogs', db);
    const index = timers.mock.calls.findIndex(([, ms]) => ms === VERSIONED_READ_TTL_MS);
    expect(index).toBeGreaterThanOrEqual(0);
    expect(keptReadCount()).toBe(1);
    if (action === 'wipe') await wipeSyncedStores({ keepPhotos: true }, db);
    else await deleteDatabase();
    expect(keptReadCount()).toBe(0);
    expect(cancel).toHaveBeenCalledWith(timers.mock.results[index]?.value);
  });

  it('reads a table once per version, returns fresh arrays, and reads again after a write', async () => {
    await put('waterLogs', water());
    const reads = vi.spyOn(db.table('waterLogs'), 'toArray');
    const first = await listAllVersioned('waterLogs', db);
    const second = await listAllVersioned('waterLogs', db);
    expect(second).toEqual(first);
    expect(second).not.toBe(first);
    expect(reads).toHaveBeenCalledTimes(1);

    await put('waterLogs', water());
    expect(await listAllVersioned('waterLogs', db)).toHaveLength(2);
    expect(reads).toHaveBeenCalledTimes(2);
  });

  it('keeps its read across a catalog swap, which bumps only the catalog versions', async () => {
    await put('waterLogs', water());
    const reads = vi.spyOn(db.table('waterLogs'), 'toArray');
    await listAllVersioned('waterLogs', db);
    await swap(META);
    await listAllVersioned('waterLogs', db);
    expect(reads).toHaveBeenCalledTimes(1);
  });

  it(`forgets a read after ${VERSIONED_READ_TTL_MS} ms, a failed read at once, and another database's`, async () => {
    await put('waterLogs', water());
    const timers: (() => void)[] = [];
    const setTimer = globalThis.setTimeout;
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void, ms?: number) => {
      if (ms === VERSIONED_READ_TTL_MS) {
        timers.push(fn);
        return 0;
      }
      return setTimer(fn, ms);
    }) as typeof setTimeout);
    const reads = vi.spyOn(db.table('waterLogs'), 'toArray');
    await listAllVersioned('waterLogs', db);
    expect(timers).toHaveLength(1);
    for (const fn of timers) fn();
    await listAllVersioned('waterLogs', db);
    expect(reads).toHaveBeenCalledTimes(2);

    reads.mockRejectedValueOnce(new Error('aborted'));
    resetVersionedReads();
    await expect(listAllVersioned('waterLogs', db)).rejects.toThrow('aborted');
    await listAllVersioned('waterLogs', db);
    expect(reads).toHaveBeenCalledTimes(4);

    // A new database (after a wipe) at the same table version: two rows in one batch, one version bump.
    const other = await freshDb();
    await putMany(
      [
        { op: 'put', table: 'waterLogs', record: water() },
        { op: 'put', table: 'waterLogs', record: water() },
      ],
      other,
    );
    expect((await getTableVersions(other)).waterLogs).toBe(1);
    expect(await listAllVersioned('waterLogs', other)).toHaveLength(2);
  });
});
