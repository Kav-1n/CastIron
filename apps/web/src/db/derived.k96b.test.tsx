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

describe('useDerived when the key changes while mounted (PERF-K96b round 3)', () => {
  // The logger keeps its inspector mounted across exercise switches, with `revalidateOnWrite: false` during a workout,
  // and the key follows the focused exercise (`exerciseStats:<id>`).
  interface Props {
    readonly k: string;
  }
  const options = { revalidateOnWrite: false };

  it('computes the new key when it changes while the first key still computes', async () => {
    const a = gated();
    const runs: string[] = [];
    const compute = (k: string) => (d: CastironDb) => {
      runs.push(k);
      return k === 'k96b-sw1-a' ? a.compute(d) : d.waterLogs.count().then((n) => n + 100);
    };
    await put('waterLogs', water());
    const { result, rerender } = renderHook(
      ({ k }: Props) => useDerived(k, ['waterLogs'], 1, compute(k), options),
      { initialProps: { k: 'k96b-sw1-a' } },
    );
    await waitFor(() => {
      expect(runs).toEqual(['k96b-sw1-a']);
    });
    rerender({ k: 'k96b-sw1-b' });
    await waitFor(() => {
      expect(result.current).toEqual({ value: 101, status: 'fresh', stale: false });
    });
    a.release();
    await settle();
    expect(result.current).toEqual({ value: 101, status: 'fresh', stale: false });
    expect(runs).toEqual(['k96b-sw1-a', 'k96b-sw1-b']);
  });

  it('recomputes a new key whose stored value is stale after the first key has computed', async () => {
    const runs: string[] = [];
    const compute = (k: string) => (d: CastironDb) => {
      runs.push(k);
      return d.waterLogs.count();
    };
    // Key B holds a value computed before a write, so it is stale.
    await getDerived('k96b-sw2-b', ['waterLogs'], 1, () => Promise.resolve(0), db);
    await put('waterLogs', water());
    const { result, rerender } = renderHook(
      ({ k }: Props) => useDerived(k, ['waterLogs'], 1, compute(k), options),
      { initialProps: { k: 'k96b-sw2-a' } },
    );
    await waitFor(() => {
      expect(result.current).toEqual({ value: 1, status: 'fresh', stale: false });
    });
    rerender({ k: 'k96b-sw2-b' });
    await waitFor(() => {
      expect(result.current).toEqual({ value: 1, status: 'fresh', stale: false });
    });
    await settle();
    expect(runs).toEqual(['k96b-sw2-a', 'k96b-sw2-b']);
  });

  it("never renders the previous key's value under the new key", async () => {
    await getDerived('k96b-sw3-a', ['waterLogs'], 1, () => Promise.resolve(111), db);
    await getDerived('k96b-sw3-b', ['waterLogs'], 1, () => Promise.resolve(222), db);
    const renders: { k: string; value: number | undefined; status: string }[] = [];
    const { result, rerender } = renderHook(
      ({ k }: Props) => {
        const state = useDerived(k, ['waterLogs'], 1, () => Promise.resolve(-1), options);
        renders.push({ k, value: state.value, status: state.status });
        return state;
      },
      { initialProps: { k: 'k96b-sw3-a' } },
    );
    await waitFor(() => {
      expect(result.current.value).toBe(111);
    });
    rerender({ k: 'k96b-sw3-b' });
    await waitFor(() => {
      expect(result.current).toEqual({ value: 222, status: 'fresh', stale: false });
    });
    const underB = renders.filter((r) => r.k === 'k96b-sw3-b');
    expect(underB.some((r) => r.value === 111)).toBe(false);
    expect(underB.filter((r) => r.status === 'fresh').every((r) => r.value === 222)).toBe(true);
  });

  it("ignores a late failure of the previous key's compute", async () => {
    let open: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    const runs: string[] = [];
    const compute = (k: string) => async (d: CastironDb) => {
      runs.push(k);
      if (k === 'k96b-sw4-a') {
        await gate;
        throw new TypeError('boom');
      }
      return d.waterLogs.count();
    };
    const statuses: string[] = [];
    const { result, rerender } = renderHook(
      ({ k }: Props) => {
        const state = useDerived(k, ['waterLogs'], 1, compute(k), options);
        if (k === 'k96b-sw4-b') statuses.push(state.status);
        return state;
      },
      { initialProps: { k: 'k96b-sw4-a' } },
    );
    await waitFor(() => {
      expect(runs).toEqual(['k96b-sw4-a']);
    });
    rerender({ k: 'k96b-sw4-b' });
    // Key B does not wait for key A's compute to settle.
    await waitFor(() => {
      expect(result.current).toEqual({ value: 0, status: 'fresh', stale: false });
    });
    open();
    await settle();
    await settle();
    expect(result.current).toEqual({ value: 0, status: 'fresh', stale: false });
    expect(statuses).not.toContain('error');
    expect(runs).toEqual(['k96b-sw4-a', 'k96b-sw4-b']);
  });
});
