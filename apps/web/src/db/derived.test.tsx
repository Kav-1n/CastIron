import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLogSink, type LogEntry } from '../lib/log.ts';
import { clearDerived, getDerived, inputVersions, isDerivedFresh, useDerived } from './derived.ts';
import { getTableVersions } from './meta.ts';
import type { CastironDb, DerivedRow } from './schema.ts';
import { put } from './write.ts';
import { freshDb, resetDatabase, water, weight } from './test/helpers.ts';

let db: CastironDb;

beforeEach(async () => {
  db = await freshDb();
});

afterEach(async () => {
  await resetDatabase();
});

/** A compute that counts its runs and returns the number of water logs. */
function counter(): { runs: () => number; compute: (d: CastironDb) => Promise<number> } {
  let runs = 0;
  return {
    runs: () => runs,
    compute: async (d) => {
      runs += 1;
      return d.waterLogs.count();
    },
  };
}

describe('inputVersions and isDerivedFresh', () => {
  it('counts a table that was never written as version 0', () => {
    expect(inputVersions({ waterLogs: 3 }, ['waterLogs', 'sets'])).toEqual({
      waterLogs: 3,
      sets: 0,
    });
  });

  it('is fresh only for the same calcVersion and every input at its current version', () => {
    const row: DerivedRow = {
      key: 'k',
      calcVersion: 2,
      inputs: { waterLogs: 3 },
      value: 1,
      computedAt: 0,
    };
    expect(isDerivedFresh(row, 2, ['waterLogs'], { waterLogs: 3 })).toBe(true);
    expect(isDerivedFresh(row, 3, ['waterLogs'], { waterLogs: 3 })).toBe(false);
    expect(isDerivedFresh(row, 2, ['waterLogs'], { waterLogs: 4 })).toBe(false);
    expect(isDerivedFresh(row, 2, ['waterLogs', 'sets'], { waterLogs: 3 })).toBe(false);
    expect(isDerivedFresh(undefined, 2, ['waterLogs'], { waterLogs: 3 })).toBe(false);
  });
});

describe('getDerived', () => {
  it('computes on a miss, stores the inputs it read, then serves the cached value', async () => {
    await put('waterLogs', water());
    const c = counter();
    expect(await getDerived('water', ['waterLogs'], 1, c.compute, db)).toBe(1);
    const row = await db.derived.get('water');
    expect(row).toMatchObject({ key: 'water', calcVersion: 1, inputs: { waterLogs: 1 }, value: 1 });
    expect(await getDerived('water', ['waterLogs'], 1, c.compute, db)).toBe(1);
    expect(c.runs()).toBe(1);
  });

  it('recomputes when an input table changes, but not when another table does', async () => {
    const c = counter();
    await getDerived('water', ['waterLogs'], 1, c.compute, db);
    await put('bodyMetrics', weight(80));
    await getDerived('water', ['waterLogs'], 1, c.compute, db);
    expect(c.runs()).toBe(1);
    await put('waterLogs', water());
    expect(await getDerived('water', ['waterLogs'], 1, c.compute, db)).toBe(1);
    expect(c.runs()).toBe(2);
    expect((await db.derived.get('water'))?.inputs).toEqual({ waterLogs: 1 });
  });

  it('recomputes when calcVersion changes', async () => {
    const c = counter();
    await getDerived('water', ['waterLogs'], 1, c.compute, db);
    await getDerived('water', ['waterLogs'], 2, c.compute, db);
    expect(c.runs()).toBe(2);
    expect((await db.derived.get('water'))?.calcVersion).toBe(2);
  });

  it('records the versions read before computing, so a write during the compute leaves the row stale', async () => {
    const value = await getDerived(
      'water',
      ['waterLogs'],
      1,
      async (d) => {
        const n = await d.waterLogs.count();
        await put('waterLogs', water(), d);
        return n;
      },
      db,
    );
    expect(value).toBe(0);
    const row = await db.derived.get('water');
    expect(row?.inputs).toEqual({ waterLogs: 0 });
    expect(isDerivedFresh(row, 1, ['waterLogs'], await getTableVersions(db))).toBe(false);
  });

  it('shares one compute between concurrent callers', async () => {
    const c = counter();
    const [a, b] = await Promise.all([
      getDerived('water', ['waterLogs'], 1, c.compute, db),
      getDerived('water', ['waterLogs'], 1, c.compute, db),
    ]);
    expect([a, b]).toEqual([0, 0]);
    expect(c.runs()).toBe(1);
  });

  it('rejects and stores nothing when the compute fails, then computes again on the next call', async () => {
    await expect(
      getDerived('water', ['waterLogs'], 1, () => Promise.reject(new TypeError('boom')), db),
    ).rejects.toThrow('boom');
    expect(await db.derived.count()).toBe(0);
    expect(await getDerived('water', ['waterLogs'], 1, counter().compute, db)).toBe(0);
  });

  it('clears one key or every key', async () => {
    await getDerived('a', [], 1, () => Promise.resolve('a'), db);
    await getDerived('b', [], 1, () => Promise.resolve('b'), db);
    await clearDerived('a', db);
    expect((await db.derived.toArray()).map((r) => r.key)).toEqual(['b']);
    await clearDerived(undefined, db);
    expect(await db.derived.count()).toBe(0);
  });

  it('never writes sync state', async () => {
    const before = { clock: await db.meta.get('clock'), outbox: await db.outbox.count() };
    await getDerived('water', ['waterLogs'], 1, counter().compute, db);
    expect({ clock: await db.meta.get('clock'), outbox: await db.outbox.count() }).toEqual(before);
    expect(await getTableVersions(db)).toEqual({});
  });
});

describe('useDerived', () => {
  it('goes loading → fresh, and recomputes at idle after an input table changes', async () => {
    const c = counter();
    const { result } = renderHook(() => useDerived('water', ['waterLogs'], 1, c.compute));
    expect(result.current).toEqual({ value: undefined, status: 'loading', stale: true });
    await waitFor(() => {
      expect(result.current).toEqual({ value: 0, status: 'fresh', stale: false });
    });
    await act(async () => {
      await put('waterLogs', water());
    });
    await waitFor(() => {
      expect(result.current).toEqual({ value: 1, status: 'fresh', stale: false });
    });
    expect(c.runs()).toBe(2);
  });

  it('reports stale with the old value until the idle recompute lands', async () => {
    await getDerived('water', ['waterLogs'], 1, counter().compute, db);
    await put('waterLogs', water());
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { result } = renderHook(() =>
      useDerived('water', ['waterLogs'], 1, async (d) => {
        await gate;
        return d.waterLogs.count();
      }),
    );
    await waitFor(() => {
      expect(result.current).toEqual({ value: 0, status: 'stale', stale: true });
    });
    release();
    await waitFor(() => {
      expect(result.current).toEqual({ value: 1, status: 'fresh', stale: false });
    });
  });

  it('never shows a value from another calcVersion', async () => {
    await getDerived('water', ['waterLogs'], 1, () => Promise.resolve({ old: true }), db);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { result } = renderHook(() =>
      useDerived('water', ['waterLogs'], 2, async () => {
        await gate;
        return 7;
      }),
    );
    await waitFor(() => {
      expect(result.current).toEqual({ value: undefined, status: 'computing', stale: true });
    });
    release();
    await waitFor(() => {
      expect(result.current.value).toBe(7);
    });
  });

  it('logs a failed compute once and reports error with the last value', async () => {
    const logs: LogEntry[] = [];
    setLogSink((e) => {
      logs.push(e);
    });
    await getDerived('water', ['waterLogs'], 1, counter().compute, db);
    await put('waterLogs', water());
    const failing = vi.fn(() => Promise.reject(new TypeError('boom')));
    const { result } = renderHook(() => useDerived('water', ['waterLogs'], 1, failing));
    await waitFor(() => {
      expect(result.current).toEqual({ value: 0, status: 'error', stale: true });
    });
    expect(failing).toHaveBeenCalledTimes(1);
    expect(logs).toContainEqual(
      expect.objectContaining({
        level: 'error',
        area: 'derived',
        code: 'compute.failed',
        data: { key: 'water', error: 'TypeError' },
      }),
    );
  });
});

describe('useDerived with revalidateOnWrite: false (K68)', () => {
  it('computes once per mount, then keeps the stale value through later input writes', async () => {
    const c = counter();
    const { result } = renderHook(() =>
      useDerived('water', ['waterLogs'], 1, c.compute, { revalidateOnWrite: false }),
    );
    await waitFor(() => {
      expect(result.current).toEqual({ value: 0, status: 'fresh', stale: false });
    });
    await act(async () => {
      await put('waterLogs', water());
    });
    await waitFor(() => {
      expect(result.current).toEqual({ value: 0, status: 'stale', stale: true });
    });
    // Idle callbacks run on a timer in tests; give a recompute every chance to start.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(c.runs()).toBe(1);
    expect(result.current).toEqual({ value: 0, status: 'stale', stale: true });
  });

  it('still recomputes once at mount when the stored value is stale, and when there is no value', async () => {
    await getDerived('water', ['waterLogs'], 1, counter().compute, db);
    await put('waterLogs', water());
    const c = counter();
    const { result, unmount } = renderHook(() =>
      useDerived('water', ['waterLogs'], 1, c.compute, { revalidateOnWrite: false }),
    );
    await waitFor(() => {
      expect(result.current).toEqual({ value: 1, status: 'fresh', stale: false });
    });
    expect(c.runs()).toBe(1);
    unmount();

    await clearDerived('water', db);
    const fresh = counter();
    const second = renderHook(() =>
      useDerived('water', ['waterLogs'], 1, fresh.compute, { revalidateOnWrite: false }),
    );
    await waitFor(() => {
      expect(second.result.current).toEqual({ value: 1, status: 'fresh', stale: false });
    });
    expect(fresh.runs()).toBe(1);
  });
});
