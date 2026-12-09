import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useCatalogStatus, type CatalogStatusValue } from '@/db';
import type { SearchApi, SearchResult } from '@/workers/search.worker';
import { REFRESH_WAIT_MS, createSearchClient, type SearchClient } from './client';
import { useCatalogSearchGate, useCatalogSearchGateFor } from './useCatalogSearchGate';

vi.mock('@/db', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useCatalogStatus: vi.fn(),
}));

const UNRESOLVED: CatalogStatusValue = {
  status: 'loading',
  release: null,
  source: null,
  resolved: false,
};
const LOADING: CatalogStatusValue = {
  status: 'loading',
  release: null,
  source: null,
  resolved: true,
};
const READY_1: CatalogStatusValue = {
  status: 'ready',
  release: '2026.10',
  source: 'full',
  resolved: true,
};
const READY_2: CatalogStatusValue = {
  status: 'ready',
  release: '2026.11',
  source: 'full',
  resolved: true,
};

function fakeClient(refreshImpl: () => Promise<boolean> = () => Promise.resolve(true)): {
  client: SearchClient;
  refresh: ReturnType<typeof vi.fn<SearchClient['refresh']>>;
} {
  const refresh = vi.fn<SearchClient['refresh']>(refreshImpl);
  const client: SearchClient = {
    ready: () => Promise.resolve(1),
    search: () => Promise.resolve({ query: '', hits: [], total: 0 }),
    matchLines: () => Promise.resolve([]),
    setUsage: () => Promise.resolve(),
    refresh,
    failed: false,
    dispose: () => undefined,
  };
  return { client, refresh };
}

beforeEach(() => {
  vi.mocked(useCatalogStatus).mockReset();
  vi.mocked(useCatalogStatus).mockReturnValue(LOADING);
});

describe('nutrition/search/useCatalogSearchGate', () => {
  it('remembers the last catalog key per SearchClient across unmount and remount (K65 r-1)', () => {
    const { client, refresh } = fakeClient();

    // First mount searches while the catalog is still loading, then unmounts (e.g. tab switch).
    vi.mocked(useCatalogStatus).mockReturnValue(LOADING);
    const first = renderHook(() => useCatalogSearchGate());
    first.result.current.prepare(client);
    expect(refresh).not.toHaveBeenCalled();
    first.unmount();

    // The catalog finishes loading before a fresh mount uses the same shared client.
    vi.mocked(useCatalogStatus).mockReturnValue(READY_1);
    const second = renderHook(() => useCatalogSearchGate());
    second.result.current.prepare(client);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledWith(['catalogFoods']);

    // Another call under the same release does not refresh again.
    second.result.current.prepare(client);
    expect(refresh).toHaveBeenCalledTimes(1);
    second.unmount();
  });

  it('retries catalog refresh on the next search when a re-read fails on the loading -> ready edge (K65 r-2)', async () => {
    let failRefresh = true;
    const lost = new Error('DatabaseClosedError: connection lost');
    lost.name = 'DatabaseClosedError';
    const refreshMock = vi.fn(() => (failRefresh ? Promise.reject(lost) : Promise.resolve()));
    const api: SearchApi = {
      init: vi.fn(() => Promise.resolve(0)),
      search: vi.fn((query: string): Promise<SearchResult> =>
        Promise.resolve({ query, hits: [], total: failRefresh ? 0 : 1 }),
      ),
      matchLines: vi.fn(() => Promise.resolve([])),
      setUsage: vi.fn(() => Promise.resolve()),
      refresh: refreshMock,
      size: () => 0,
    };
    const client = createSearchClient(() => ({ api }));

    const { result, rerender } = renderHook(
      ({ catalog }: { readonly catalog: CatalogStatusValue }) => useCatalogSearchGateFor(catalog),
      { initialProps: { catalog: LOADING } },
    );

    // Search #1 while loading.
    result.current.prepare(client);
    await client.search('oats');
    expect(refreshMock).not.toHaveBeenCalled();

    // Catalog turns ready, but the worker rejects the re-read (lost IDB connection).
    rerender({ catalog: READY_1 });
    result.current.prepare(client);
    const afterFailedRefresh = await client.search('oats');
    expect(client.failed).toBe(false);
    expect(afterFailedRefresh?.total).toBe(0);
    expect(refreshMock).toHaveBeenCalledTimes(1);

    // Dexie reopens; the next search retries the refresh and gets the indexed rows.
    failRefresh = false;
    result.current.prepare(client);
    const afterRetry = await client.search('oats');
    expect(refreshMock).toHaveBeenCalledTimes(2);
    expect(afterRetry?.total).toBe(1);

    // Once a refresh succeeds for READY_1, subsequent searches do not refresh again.
    result.current.prepare(client);
    await client.search('oats');
    expect(refreshMock).toHaveBeenCalledTimes(2);
  });

  it('treats unresolved catalog status as no key yet without blocking or triggering an extra re-read on mount (K65 n-4)', () => {
    const { client, refresh } = fakeClient();

    const { result, rerender } = renderHook(
      ({ catalog }: { readonly catalog: CatalogStatusValue }) => useCatalogSearchGateFor(catalog),
      { initialProps: { catalog: UNRESOLVED } },
    );

    // Search ran during the unresolved first tick: no refresh and no stale `null` key recorded.
    result.current.prepare(client);
    expect(refresh).not.toHaveBeenCalled();

    // Live query resolves directly to a stored catalog: still no extra re-read on mount.
    const prepareBefore = result.current.prepare;
    rerender({ catalog: READY_1 });
    expect(result.current.prepare).not.toBe(prepareBefore);
    result.current.prepare(client);
    expect(refresh).not.toHaveBeenCalled();

    // A genuinely new release later still triggers a refresh.
    rerender({ catalog: READY_2 });
    result.current.prepare(client);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledWith(['catalogFoods']);
  });

  it('useCatalogSearchGateFor uses the caller-supplied status without subscribing to useCatalogStatus (K65 r-4)', () => {
    const { result } = renderHook(() => useCatalogSearchGateFor(READY_1));
    expect(useCatalogStatus).not.toHaveBeenCalled();
    expect(Object.keys(result.current)).toEqual(['prepare']);
  });

  it('coordinates two concurrent mounts on one client and retries on the second mount after a failed refresh (R2F nit-5 probe 1)', async () => {
    let resolveFirst: (() => void) | null = null;
    let rejectFirst: ((err: Error) => void) | null = null;
    let refreshAttempt = 0;
    const refreshMock = vi.fn(() => {
      refreshAttempt += 1;
      if (refreshAttempt === 1) {
        return new Promise<void>((resolve, reject) => {
          resolveFirst = resolve;
          rejectFirst = reject;
        });
      }
      return Promise.resolve();
    });
    const searchMock = vi.fn((query: string): Promise<SearchResult> =>
      Promise.resolve({ query, hits: [], total: refreshAttempt >= 2 ? 1 : 0 }),
    );
    const api: SearchApi = {
      init: vi.fn(() => Promise.resolve(0)),
      search: searchMock,
      matchLines: vi.fn(() => Promise.resolve([])),
      setUsage: vi.fn(() => Promise.resolve()),
      refresh: refreshMock,
      size: () => 0,
    };
    const client = createSearchClient(() => ({ api }));

    const mountA = renderHook(
      ({ catalog }: { readonly catalog: CatalogStatusValue }) => useCatalogSearchGateFor(catalog),
      { initialProps: { catalog: LOADING } },
    );
    const mountB = renderHook(
      ({ catalog }: { readonly catalog: CatalogStatusValue }) => useCatalogSearchGateFor(catalog),
      { initialProps: { catalog: LOADING } },
    );

    // Both mounts search while loading: key is recorded as `null`, no refresh yet.
    mountA.result.current.prepare(client);
    await client.search('oats');
    mountB.result.current.prepare(client);
    await client.search('oats');
    expect(refreshMock).not.toHaveBeenCalled();

    // Both switch to READY_1. Mount A starts refresh #1; mount B skips a duplicate refresh but still waits on A's.
    mountA.rerender({ catalog: READY_1 });
    mountB.rerender({ catalog: READY_1 });
    mountA.result.current.prepare(client);
    expect(refreshMock).toHaveBeenCalledTimes(1);

    mountB.result.current.prepare(client);
    expect(refreshMock).toHaveBeenCalledTimes(1);
    searchMock.mockClear();
    let mountBSettled = false;
    const mountBSearch = client.search('oats').then((res) => {
      mountBSettled = true;
      return res;
    });
    for (let i = 0; i < 10; i += 1) await Promise.resolve();
    expect(mountBSettled).toBe(false);
    expect(searchMock).not.toHaveBeenCalled();

    // Refresh #1 rejects: key reverts to `null`, mount B's in-flight search finishes from memory, and B's next search retries.
    expect(resolveFirst).not.toBeNull();
    (rejectFirst as ((err: Error) => void) | null)?.(new Error('DatabaseClosedError'));
    expect((await mountBSearch)?.total).toBe(0);

    mountB.result.current.prepare(client);
    const retried = await client.search('oats');
    expect(refreshMock).toHaveBeenCalledTimes(2);
    expect(retried?.total).toBe(1);

    // Once succeeded, neither mount refreshes again under READY_1.
    mountA.result.current.prepare(client);
    mountB.result.current.prepare(client);
    expect(refreshMock).toHaveBeenCalledTimes(2);
    mountA.unmount();
    mountB.unmount();
  });

  it('ignores a superseded refresh failure and reverts only when the latest refresh fails (R2F nit-5 probe 3)', async () => {
    const READY_3: CatalogStatusValue = {
      status: 'ready',
      release: '2026.12',
      source: 'full',
      resolved: true,
    };
    const resolvers: ((ok: boolean) => void)[] = [];
    const { client, refresh } = fakeClient(
      () =>
        new Promise<boolean>((resolve) => {
          resolvers.push(resolve);
        }),
    );

    const { result, rerender } = renderHook(
      ({ catalog }: { readonly catalog: CatalogStatusValue }) => useCatalogSearchGateFor(catalog),
      { initialProps: { catalog: LOADING } },
    );

    // Search #1 records `null`.
    result.current.prepare(client);
    expect(refresh).not.toHaveBeenCalled();

    // Transition #1 (`null -> READY_1`) starts refresh #1 (pending).
    rerender({ catalog: READY_1 });
    result.current.prepare(client);
    expect(refresh).toHaveBeenCalledTimes(1);

    // Transition #2 (`READY_1 -> READY_2`) starts refresh #2 before refresh #1 settles.
    rerender({ catalog: READY_2 });
    result.current.prepare(client);
    expect(refresh).toHaveBeenCalledTimes(2);

    // Refresh #1 fails after READY_2 already took over: the compare-and-revert guard ignores the stale failure.
    resolvers[0]?.(false);
    resolvers[1]?.(true);
    await Promise.resolve();
    await Promise.resolve();

    // Because refresh #1 did not clobber READY_2, a search under READY_2 does not trigger a 3rd refresh.
    result.current.prepare(client);
    expect(refresh).toHaveBeenCalledTimes(2);

    // Transition #3 (`READY_2 -> READY_3`): when the latest refresh fails, the key reverts so the next search retries.
    rerender({ catalog: READY_3 });
    result.current.prepare(client);
    expect(refresh).toHaveBeenCalledTimes(3);
    resolvers[2]?.(false);
    await Promise.resolve();
    await Promise.resolve();

    result.current.prepare(client);
    expect(refresh).toHaveBeenCalledTimes(4);
  });

  it('reverts the gate key and retries after a hung gate refresh hits REFRESH_WAIT_MS (R2F2 minor-1 probe P2)', async () => {
    vi.useFakeTimers();
    try {
      let hangRefresh = true;
      const refreshMock = vi.fn(() =>
        hangRefresh ? new Promise<void>(() => undefined) : Promise.resolve(),
      );
      const api: SearchApi = {
        init: vi.fn(() => Promise.resolve(0)),
        search: vi.fn((query: string): Promise<SearchResult> =>
          Promise.resolve({ query, hits: [], total: hangRefresh ? 0 : 1 }),
        ),
        matchLines: vi.fn(() => Promise.resolve([])),
        setUsage: vi.fn(() => Promise.resolve()),
        refresh: refreshMock,
        size: () => 0,
      };
      const client = createSearchClient(() => ({ api }));

      const { result, rerender } = renderHook(
        ({ catalog }: { readonly catalog: CatalogStatusValue }) => useCatalogSearchGateFor(catalog),
        { initialProps: { catalog: LOADING } },
      );

      // Search #1 while loading.
      result.current.prepare(client);
      await client.search('oats');
      expect(refreshMock).not.toHaveBeenCalled();

      // Transition to READY_1 with a hung worker refresh: client unblocks at REFRESH_WAIT_MS without failing.
      rerender({ catalog: READY_1 });
      result.current.prepare(client);
      let firstDone = false;
      const firstSearch = client.search('oats').then((res) => {
        firstDone = true;
        return res;
      });
      await vi.advanceTimersByTimeAsync(REFRESH_WAIT_MS - 1);
      expect(firstDone).toBe(false);

      await vi.advanceTimersByTimeAsync(1);
      expect((await firstSearch)?.total).toBe(0);
      expect(client.failed).toBe(false);
      expect(refreshMock).toHaveBeenCalledTimes(1);

      // Gate reverted its key on timeout; the next search retries once the worker recovers.
      hangRefresh = false;
      result.current.prepare(client);
      const retried = await client.search('oats');
      expect(refreshMock).toHaveBeenCalledTimes(2);
      expect(retried?.total).toBe(1);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
