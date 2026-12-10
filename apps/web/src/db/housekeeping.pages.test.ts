import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { purgeTombstones, PURGE_PAGE_SIZE, TOMBSTONE_TTL_MS } from './housekeeping.ts';
import type { CastironDb } from './schema.ts';
import { put, remove } from './write.ts';
import { freshDb, resetDatabase, water } from './test/helpers.ts';

// PERF-K96c: a ticked set's save makes several round trips to IndexedDB, and each can wait for one page of the purge's
// read-only scan, so the pages stay short. housekeeping.test.ts and housekeeping.paged.test.ts keep the purge's
// results covered unchanged.

const DAY = 86_400_000;
const T0 = Date.parse('2026-06-01T12:00:00Z');
const NOW = T0 + TOMBSTONE_TTL_MS + DAY;
const TOMBSTONES = 600;

let db: CastironDb;

beforeEach(async () => {
  db = await freshDb();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await resetDatabase();
});

describe('purgeTombstones pages (PERF-K96c)', () => {
  it('reads at most 50 rows per read-only transaction', async () => {
    expect(PURGE_PAGE_SIZE).toBe(50);
    const now = vi.spyOn(Date, 'now').mockReturnValue(T0);
    const base = await put('waterLogs', water());
    await remove('waterLogs', base.id);
    now.mockRestore();
    const tomb = await db.waterLogs.get(base.id);
    if (tomb === undefined) throw new Error('missing tombstone');
    await db.waterLogs.delete(base.id);
    await db.outbox.clear();
    const ids = Array.from({ length: TOMBSTONES }, (_, i) => `t-${String(i).padStart(5, '0')}`);
    await db.waterLogs.bulkPut(ids.map((id) => ({ ...tomb, id })));

    let readPages = 0;
    const transaction = db.transaction.bind(db) as (...args: unknown[]) => unknown;
    vi.spyOn(db, 'transaction').mockImplementation(((...args: unknown[]) => {
      const scope = args.find((a) => Array.isArray(a)) as unknown[] | undefined;
      if (args[0] === 'r' && scope?.length === 1 && scope[0] === 'waterLogs') readPages += 1;
      return transaction(...args);
    }) as typeof db.transaction);

    expect(await purgeTombstones(NOW, db)).toBe(TOMBSTONES);
    expect(readPages).toBeGreaterThanOrEqual(TOMBSTONES / 50);
    expect(await db.waterLogs.count()).toBe(0);
  });
});
