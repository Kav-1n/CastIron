import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  catalogStatusOf,
  getCatalogLoadState,
  loadCatalog,
  reloadCatalog,
  resetCatalogLoadState,
  useCatalogStatus,
} from './catalogStatus.ts';
import type { CatalogMeta } from './meta.ts';
import type { CastironDb } from './schema.ts';
import { makeRelease, noPause, serveRelease, TEST_RELEASE } from './test/catalogFixtures.ts';
import { freshDb, resetDatabase } from './test/helpers.ts';

const STORED: CatalogMeta = { source: 'fixtures', release: TEST_RELEASE, hashes: {}, loadedAt: 1 };
const offline = (): Promise<Response> => Promise.reject(new TypeError('Failed to fetch'));

let db: CastironDb;

beforeEach(async () => {
  db = await freshDb();
  resetCatalogLoadState();
});

afterEach(async () => {
  resetCatalogLoadState();
  await resetDatabase();
});

describe('catalogStatusOf', () => {
  it('is ready with the release and source once a catalog is stored, whatever the load state', () => {
    const value = { status: 'ready', release: TEST_RELEASE, source: 'fixtures', resolved: true };
    expect(catalogStatusOf(STORED, { running: false, lastResult: 'failed' })).toEqual(value);
    expect(catalogStatusOf(STORED, { running: true, lastResult: null })).toEqual(value);
  });

  it('distinguishes unresolved (undefined) from resolved empty (null) and error (K65 n-4)', () => {
    const empty = { release: null, source: null };
    expect(catalogStatusOf(undefined, { running: false, lastResult: null })).toEqual({
      status: 'loading',
      ...empty,
      resolved: false,
    });
    expect(catalogStatusOf(null, { running: false, lastResult: null })).toEqual({
      status: 'loading',
      ...empty,
      resolved: true,
    });
    expect(catalogStatusOf(null, { running: true, lastResult: 'failed' })).toEqual({
      status: 'loading',
      ...empty,
      resolved: true,
    });
    expect(catalogStatusOf(null, { running: false, lastResult: 'failed' })).toEqual({
      status: 'error',
      ...empty,
      resolved: true,
    });
  });
});

describe('loadCatalog and reloadCatalog', () => {
  it('joins a load already running in this context', async () => {
    const server = serveRelease(await makeRelease());
    const first = loadCatalog({ db, fetch: server.fetch, pause: noPause });
    const second = loadCatalog({ db, fetch: offline });
    expect(second).toBe(first);
    expect(getCatalogLoadState()).toEqual({ running: true, lastResult: null });
    expect(await first).toBe('updated');
    expect(getCatalogLoadState()).toEqual({ running: false, lastResult: 'updated' });
  });

  it('resolves updated, unchanged and failed from the same entry point', async () => {
    const served = await makeRelease();
    const server = serveRelease(served);
    expect(await reloadCatalog({ db, fetch: server.fetch, pause: noPause })).toBe('updated');
    expect(await reloadCatalog({ db, fetch: server.fetch, pause: noPause })).toBe('unchanged');
    expect(await reloadCatalog({ db, fetch: offline })).toBe('failed');
    expect(getCatalogLoadState().lastResult).toBe('failed');
  });
});

describe('useCatalogStatus', () => {
  it('goes from loading to ready with the stored release', async () => {
    const { result } = renderHook(() => useCatalogStatus());
    expect(result.current.status).toBe('loading');
    expect(result.current.resolved).toBe(false);
    await waitFor(() => {
      expect(result.current.resolved).toBe(true);
    });
    expect(result.current.status).toBe('loading');
    const server = serveRelease(await makeRelease());
    await act(async () => {
      await loadCatalog({ db, fetch: server.fetch, pause: noPause });
    });
    await waitFor(() => {
      expect(result.current).toEqual({
        status: 'ready',
        release: TEST_RELEASE,
        source: 'fixtures',
        resolved: true,
      });
    });
  });

  it('shows error when the first load fails, and recovers on a retry', async () => {
    const { result } = renderHook(() => useCatalogStatus());
    await act(async () => {
      await loadCatalog({ db, fetch: offline });
    });
    await waitFor(() => {
      expect(result.current.status).toBe('error');
    });
    const server = serveRelease(await makeRelease());
    await act(async () => {
      await reloadCatalog({ db, fetch: server.fetch, pause: noPause });
    });
    await waitFor(() => {
      expect(result.current.status).toBe('ready');
    });
  });
});
