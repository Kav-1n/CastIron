import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getDerived, isDerivedFresh, useDerived } from './derived.ts';
import { getTableVersions } from './meta.ts';
import type { CastironDb } from './schema.ts';
import { put } from './write.ts';
import { freshDb, resetDatabase, water } from './test/helpers.ts';

let db: CastironDb;

beforeEach(async () => {
  db = await freshDb();
});

afterEach(async () => {
  await resetDatabase();
});

/** A compute that waits for `release()` before it counts the water logs, and counts its own runs. */
function gated(): {
  runs: () => number;
  release: () => void;
  compute: (d: CastironDb) => Promise<number>;
} {
  let runs = 0;
  let open: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    open = resolve;
  });
  return {
    runs: () => runs,
    release: () => {
      open();
    },
    compute: async (d) => {
      runs += 1;
      await gate;
      return d.waterLogs.count();
    },
  };
}

/** Idle callbacks run on a timer in tests; this gives a scheduled recompute every chance to start. */
async function settle(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 150));
  });
}

describe('useDerived with revalidateOnWrite: false while the first compute runs (K96b)', () => {
  it('starts no second full read for writes that land while the first compute of the mount runs', async () => {
    const c = gated();
    const { result } = renderHook(() =>
      useDerived('k96b-ticks', ['waterLogs'], 1, c.compute, { revalidateOnWrite: false }),
    );
    await waitFor(() => {
      expect(c.runs()).toBe(1);
    });
    // Two ticks of the logger while the inspector's first compute still reads.
    await act(async () => {
      await put('waterLogs', water());
    });
    await settle();
    await act(async () => {
      await put('waterLogs', water());
    });
    await settle();
    expect(c.runs()).toBe(1);
    expect(result.current).toEqual({ value: undefined, status: 'computing', stale: true });

    c.release();
    // The compute read the versions before the writes, so its value shows but stays stale for this mount (K68).
    await waitFor(() => {
      expect(result.current.value).toBeDefined();
    });
    await settle();
    expect(c.runs()).toBe(1);
    expect(result.current.status).toBe('stale');
  });

  it('ends in a fresh, correct value when writes land during the compute', async () => {
    const c = gated();
    const first = renderHook(() =>
      useDerived('k96b-fresh', ['waterLogs'], 1, c.compute, { revalidateOnWrite: false }),
    );
    await waitFor(() => {
      expect(c.runs()).toBe(1);
    });
    await act(async () => {
      await put('waterLogs', water());
      await put('waterLogs', water());
    });
    c.release();
    await waitFor(() => {
      expect(first.result.current.value).toBeDefined();
    });
    // The stored row carries the versions read before the writes, so it is never wrongly fresh.
    const row = await db.derived.get('k96b-fresh');
    expect(row?.inputs).toEqual({ waterLogs: 0 });
    expect(isDerivedFresh(row, 1, ['waterLogs'], await getTableVersions(db))).toBe(false);
    first.unmount();

    // The next mount recomputes from current data and lands fresh.
    const again = renderHook(() =>
      useDerived('k96b-fresh', ['waterLogs'], 1, (d) => d.waterLogs.count(), {
        revalidateOnWrite: false,
      }),
    );
    await waitFor(() => {
      expect(again.result.current).toEqual({ value: 2, status: 'fresh', stale: false });
    });
    expect(await getDerived('k96b-fresh', ['waterLogs'], 1, () => Promise.resolve(-1), db)).toBe(2);
  });

  it('retries after a failed first compute even when writes landed while it ran', async () => {
    let fail = true;
    let runs = 0;
    let open: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    const compute = async (d: CastironDb): Promise<number> => {
      runs += 1;
      if (fail) {
        await gate;
        throw new TypeError('boom');
      }
      return d.waterLogs.count();
    };
    const { result } = renderHook(() =>
      useDerived('k96b-retry', ['waterLogs'], 1, compute, { revalidateOnWrite: false }),
    );
    await waitFor(() => {
      expect(runs).toBe(1);
    });
    await act(async () => {
      await put('waterLogs', water());
    });
    fail = false;
    open();
    await waitFor(() => {
      expect(result.current.value).toBe(1);
    });
    expect(runs).toBe(2);
  });
});
