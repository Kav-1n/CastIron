import { afterEach, expect, it, vi } from 'vitest';
import { setLogSink, type LogEntry } from '../lib/log.ts';
import { getCatalogLoadState, loadCatalog, resetCatalogLoadState } from './catalogStatus.ts';

// The loader chunk cannot be fetched (offline before the service worker cached it, or a stale deploy).
vi.mock('./catalog.ts', () => {
  throw new Error('Failed to fetch dynamically imported module');
});

afterEach(() => {
  resetCatalogLoadState();
  setLogSink(null);
});

it('resolves failed and logs reason chunk when the loader chunk fails to load', async () => {
  const logs: LogEntry[] = [];
  setLogSink((entry) => {
    logs.push(entry);
  });
  expect(await loadCatalog()).toBe('failed');
  expect(getCatalogLoadState()).toEqual({ running: false, lastResult: 'failed' });
  expect(logs.find((e) => e.area === 'catalog')).toMatchObject({
    level: 'error',
    code: 'failed',
    data: { reason: 'chunk' },
  });
});
