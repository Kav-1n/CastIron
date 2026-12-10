import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { purgeTombstones, TOMBSTONE_TTL_MS } from './housekeeping.ts';
import type { CastironDb } from './schema.ts';
import { put, remove } from './write.ts';
import { freshDb, resetDatabase, water } from './test/helpers.ts';

// PERF-K96: purgeTombstones must never hold one long transaction over a synced table, or a set the user ticks waits
// behind it. These tests sit beside housekeeping.test.ts, which keeps the purge's results covered unchanged.

const DAY = 86_400_000;
const T0 = Date.parse('2026-06-01T12:00:00Z');
const NOW = T0 + TOMBSTONE_TTL_MS + DAY;
/** Many pages of the purge's read-only scan (it reads `PURGE_PAGE_SIZE` rows per page, 50 today). */
const EXPIRED = 1_200;

let db: CastironDb;

beforeEach(async () => {
  db = await freshDb();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await resetDatabase();
});

/** Seeds `count` water-log tombstones deleted at `at`, each with a recordSeq row; returns their ids in key order. */
async function seedTombstones(count: number, at: number, prefix: string): Promise<string[]> {
  const now = vi.spyOn(Date, 'now').mockReturnValue(at);
  const base = await put('waterLogs', water());
  await remove('waterLogs', base.id);
  now.mockRestore();
  const tomb = await db.waterLogs.get(base.id);
  if (tomb === undefined) throw new Error('missing tombstone');
  await db.waterLogs.delete(base.id);
  await db.outbox.clear();
  const ids = Array.from({ length: count }, (_, i) => `${prefix}-${String(i).padStart(5, '0')}`);
  await db.waterLogs.bulkPut(ids.map((id) => ({ ...tomb, id })));
  await db.recordSeq.bulkPut(ids.map((id, i) => ({ id, table: 'waterLogs', seq: i + 1 })));
  return ids;
}

describe('purgeTombstones (PERF-K96)', () => {
  it('lets a write to the same table land before the purge has finished scanning it', async () => {
    const expired = await seedTombstones(EXPIRED, T0, 'b');
    const recent = await seedTombstones(30, NOW - DAY, 'a');
    const live = await Promise.all(Array.from({ length: 20 }, () => put('waterLogs', water())));

    let deleted = 0;
    const waterLogs = db.table('waterLogs');
    const bulkDelete = waterLogs.bulkDelete.bind(waterLogs);
    vi.spyOn(waterLogs, 'bulkDelete').mockImplementation((keys) => {
      deleted += keys.length;
      return bulkDelete(keys);
    });

    // The first time the purge opens a transaction over waterLogs, the user saves a water log, as a tick saves a set.
    let write: Promise<{ id: string; deletedSoFar: number }> | null = null;
    const transaction = db.transaction.bind(db) as (...args: unknown[]) => unknown;
    vi.spyOn(db, 'transaction').mockImplementation(((...args: unknown[]) => {
      const scope = args.find((a) => Array.isArray(a)) as unknown[] | undefined;
      if (write === null && scope?.includes('waterLogs') === true) {
        write = new Promise((resolve, reject) => {
          setTimeout(() => {
            put('waterLogs', water()).then((r) => {
              resolve({ id: r.id, deletedSoFar: deleted });
            }, reject);
          }, 0);
        });
      }
      return transaction(...args);
    }) as typeof db.transaction);

    const purged = await purgeTombstones(NOW, db);
    expect(write).not.toBeNull();
    const saved = await (write as unknown as Promise<{ id: string; deletedSoFar: number }>);

    // The old purge deleted every expired tombstone in one read-write scan before the write could start.
    expect(saved.deletedSoFar).toBeLessThan(EXPIRED);
    expect(purged).toBe(EXPIRED);
    expect(deleted).toBe(EXPIRED);
    expect(await db.waterLogs.get(saved.id)).toBeDefined();
    expect(await db.waterLogs.bulkGet(expired)).toEqual(expired.map(() => undefined));
    expect(await db.recordSeq.bulkGet(expired)).toEqual(expired.map(() => undefined));
    expect((await db.waterLogs.bulkGet(recent)).every((r) => r?.deleted === true)).toBe(true);
    expect(await db.recordSeq.count()).toBe(recent.length);
    expect(
      (await db.waterLogs.bulkGet(live.map((r) => r.id))).every((r) => r?.deleted === false),
    ).toBe(true);
  });

  it('keeps a candidate restored or queued in the outbox between the scan and the delete', async () => {
    const expired = await seedTombstones(EXPIRED, T0, 'b');
    const [restoredId, queuedId] = [expired[3], expired[4]];
    if (restoredId === undefined || queuedId === undefined) throw new Error('missing ids');

    // Just before the purge's first delete transaction (the only read-write one with recordSeq in its scope), another
    // tab restores one candidate and queues another for sync.
    let raced = false;
    const transaction = db.transaction.bind(db) as (...args: unknown[]) => Promise<unknown>;
    vi.spyOn(db, 'transaction').mockImplementation(((...args: unknown[]) => {
      const scope = args.find((a) => Array.isArray(a)) as unknown[] | undefined;
      if (raced || args[0] !== 'rw' || scope?.includes('recordSeq') !== true)
        return transaction(...args);
      raced = true;
      return (async () => {
        const tomb = await db.waterLogs.get(restoredId);
        if (tomb === undefined) throw new Error('missing candidate');
        await db.waterLogs.put({ ...tomb, deleted: false });
        await db.outbox.put({ id: queuedId, table: 'waterLogs', rev: 1, queuedAt: NOW });
        return transaction(...args);
      })();
    }) as typeof db.transaction);

    expect(await purgeTombstones(NOW, db)).toBe(EXPIRED - 2);
    expect(raced).toBe(true);
    expect((await db.waterLogs.get(restoredId))?.deleted).toBe(false);
    expect((await db.waterLogs.get(queuedId))?.deleted).toBe(true);
    expect(await db.recordSeq.get(restoredId)).toBeDefined();
    expect(await db.recordSeq.get(queuedId)).toBeDefined();
    expect(await db.waterLogs.count()).toBe(2);
    expect(await db.recordSeq.count()).toBe(2);
  });
});
