import { afterEach, describe, expect, it, vi, type Mock } from 'vitest';
import type { SearchApi, SearchResult } from '@/workers/search.worker';
import {
  createSearchClient,
  getSearchClient,
  setSearchClientForTests,
  type SearchClient,
  type SearchConnection,
} from './client';

function result(query: string): SearchResult {
  return { query, hits: [], total: 7 };
}

/** The fake API's members are plain mock properties, so tests can assert on them without binding a method. */
type FakeSearchApi = { readonly [K in keyof SearchApi]: Mock<SearchApi[K]> };

function fakeApi(overrides: Partial<Record<keyof SearchApi, unknown>> = {}): FakeSearchApi {
  return {
    init: vi.fn(() => Promise.resolve(42)),
    search: vi.fn((query: string) => Promise.resolve(result(query))),
    matchLines: vi.fn((queries: readonly string[]) => Promise.resolve(queries.map(() => null))),
    setUsage: vi.fn(() => Promise.resolve()),
    refresh: vi.fn(() => Promise.resolve()),
    ...overrides,
  } as unknown as FakeSearchApi;
}

afterEach(() => {
  setSearchClientForTests(null);
});

describe('nutrition/search client', () => {
  it('starts the worker once and forwards calls', async () => {
    const api = fakeApi();
    const close = vi.fn();
    const factory = vi.fn((): SearchConnection => ({ api, close }));
    const client = createSearchClient(factory);

    expect(await client.ready()).toBe(42);
    expect(await client.ready()).toBe(42);
    expect((await client.search('oats'))?.total).toBe(7);
    expect(await client.matchLines(['a', 'b'])).toEqual([null, null]);
    await client.setUsage({});
    await client.refresh(['customFoods']);
    expect(factory).toHaveBeenCalledTimes(1);
    expect(api.init).toHaveBeenCalledTimes(1);
    expect(api.refresh).toHaveBeenCalledWith(['customFoods']);
    expect(client.failed).toBe(false);

    client.dispose();
    expect(close).toHaveBeenCalledTimes(1);
    await client.ready();
    expect(factory).toHaveBeenCalledTimes(2);
  });

  it('resolves an older query to null once a newer one was sent', async () => {
    let release: (value: SearchResult) => void = () => undefined;
    const api = fakeApi({
      search: vi
        .fn()
        .mockImplementationOnce(
          () =>
            new Promise<SearchResult>((resolve) => {
              release = resolve;
            }),
        )
        .mockImplementation((query: string) => Promise.resolve(result(query))),
    });
    const client = createSearchClient(() => ({ api }));
    await client.ready();
    const older = client.search('ch');
    await vi.waitFor(() => {
      expect(api.search).toHaveBeenCalledTimes(1);
    });
    const newer = client.search('chicken');
    expect((await newer)?.query).toBe('chicken');
    release(result('ch'));
    expect(await older).toBeNull();
  });

  it('holds a search and a line match back until a running refresh has finished (K65)', async () => {
    const order: string[] = [];
    let finishRefresh: () => void = () => undefined;
    const api = fakeApi({
      refresh: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            finishRefresh = () => {
              order.push('refresh done');
              resolve();
            };
          }),
      ),
      search: vi.fn((query: string) => {
        order.push('search');
        return Promise.resolve(result(query));
      }),
      matchLines: vi.fn((queries: readonly string[]) => {
        order.push('matchLines');
        return Promise.resolve(queries.map(() => null));
      }),
    });
    const client = createSearchClient(() => ({ api }));
    await client.ready();

    const refreshed = client.refresh(['catalogFoods']);
    const searched = client.search('olive oil');
    const matched = client.matchLines(['olive oil']);
    // Let every pending microtask run: neither call may reach the worker while the refresh is open.
    for (let i = 0; i < 20; i += 1) await Promise.resolve();
    expect(order).toEqual([]);

    finishRefresh();
    await refreshed;
    expect((await searched)?.query).toBe('olive oil');
    await matched;
    expect(order).toEqual(['refresh done', 'search', 'matchLines']);

    // Once it is done, later calls go straight through.
    await client.search('oats');
    expect(order.at(-1)).toBe('search');
  });

  it('drops a query superseded while the index was still building', async () => {
    const client = createSearchClient(() => ({ api: fakeApi() }));
    const first = client.search('a');
    const second = client.search('ab');
    expect(await first).toBeNull();
    expect((await second)?.query).toBe('ab');
  });

  it('falls back to empty answers when the worker cannot start', async () => {
    const client = createSearchClient(() => {
      throw new Error('no workers');
    });
    expect(await client.ready()).toBe(0);
    expect(await client.search('oats')).toEqual({ query: 'oats', hits: [], total: 0 });
    expect(await client.matchLines(['x'])).toEqual([null]);
    await expect(client.setUsage({})).resolves.toBeUndefined();
    expect(client.failed).toBe(true);
  });

  it('marks the client failed when the worker crashes mid-call', async () => {
    const failure = Promise.reject(new Error('crashed'));
    failure.catch(() => undefined);
    const api = fakeApi({ init: vi.fn(() => new Promise<number>(() => undefined)) });
    const client = createSearchClient(() => ({ api, failure }));
    expect(await client.ready()).toBe(0);
    expect(client.failed).toBe(true);
  });

  it('shares one client per tab and lets tests replace it', () => {
    const dispose = vi.fn();
    const fake = { dispose } as unknown as SearchClient;
    setSearchClientForTests(fake);
    expect(getSearchClient()).toBe(fake);
    setSearchClientForTests(null);
    expect(dispose).toHaveBeenCalledTimes(1);
    const created = getSearchClient();
    expect(created).not.toBe(fake);
    expect(getSearchClient()).toBe(created);
  });
});
