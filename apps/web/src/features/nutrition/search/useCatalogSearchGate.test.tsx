import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useCatalogStatus, type CatalogStatusValue } from '@/db';
import type { SearchApi, SearchResult } from '@/workers/search.worker';
import { createSearchClient, type SearchClient } from './client';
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
});
