import { describe, expect, it } from 'vitest';
import {
  isNavigationAllowed,
  isUntouched,
  isUpcShardRequest,
  NAVIGATION_DENYLIST,
  staleUpcCaches,
  upcCacheName,
} from './dataRoutes.ts';

const ORIGIN = 'https://castiron.example';
const RELEASE = '2026-10-29';
const url = (path: string, origin = ORIGIN): URL => new URL(path, origin);

describe('service worker routes', () => {
  it('matches same-origin UPC shards of the build release only', () => {
    expect(isUpcShardRequest(url('/data/upc/2026-10-29/042.json'), ORIGIN, RELEASE)).toBe(true);
    expect(isUpcShardRequest(url('/data/upc/2026-10-29/042.json?v=1'), ORIGIN, RELEASE)).toBe(true);
    expect(isUpcShardRequest(url('/data/upc/2026-09-01/042.json'), ORIGIN, RELEASE)).toBe(false);
    expect(isUpcShardRequest(url('/data/upc/2026-10-29/'), ORIGIN, RELEASE)).toBe(false);
    expect(isUpcShardRequest(url('/data/upc/2026-10-29/a/042.json'), ORIGIN, RELEASE)).toBe(false);
    expect(isUpcShardRequest(url('/data/manifest.json'), ORIGIN, RELEASE)).toBe(false);
    expect(
      isUpcShardRequest(
        url('/data/upc/2026-10-29/042.json', 'https://cdn.example'),
        ORIGIN,
        RELEASE,
      ),
    ).toBe(false);
  });

  it('never gives /api or /data/* navigations the app shell, while allowing exact /data', () => {
    expect(NAVIGATION_DENYLIST).toHaveLength(2);
    for (const path of [
      '/api',
      '/api/v1/sync',
      '/data/',
      '/data/x',
      '/data/manifest.json',
      '/data/upc/2026-10-29/1.json',
    ]) {
      expect(isNavigationAllowed(path)).toBe(false);
    }
    for (const path of [
      '/',
      '/today',
      '/data',
      '/data?tab=import',
      '/apidocs',
      '/database',
      '/settings/data',
    ]) {
      expect(isNavigationAllowed(path)).toBe(true);
    }
  });

  it('leaves /api and every cross-origin request untouched', () => {
    expect(isUntouched(url('/api/v1/sync'), ORIGIN)).toBe(true);
    expect(isUntouched(url('/api'), ORIGIN)).toBe(true);
    expect(
      isUntouched(url('/api/v2/product/1.json', 'https://world.openfoodfacts.org'), ORIGIN),
    ).toBe(true);
    expect(isUntouched(url('/today'), ORIGIN)).toBe(false);
    expect(isUntouched(url('/apidocs'), ORIGIN)).toBe(false);
  });

  it('names the release cache and finds the stale upc-* caches', () => {
    expect(upcCacheName(RELEASE)).toBe('upc-2026-10-29');
    expect(
      staleUpcCaches(
        ['upc-2026-09-01', 'upc-2026-10-29', 'workbox-precache-v2-x', 'upc-old'],
        RELEASE,
      ),
    ).toEqual(['upc-2026-09-01', 'upc-old']);
  });
});
