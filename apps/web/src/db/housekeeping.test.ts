import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLogSink, type LogEntry } from '../lib/log.ts';
import {
  deletedAt,
  DISCARDED_DISMISSAL_TTL_MS,
  FOOD_CACHE_MAX,
  HOUSEKEEPING_INTERVAL_MS,
  HOUSEKEEPING_LOCK,
  purgeTombstones,
  retryForeign,
  runHousekeeping,
  setForeignRetry,
  sweepDismissedOrders,
  TOMBSTONE_TTL_MS,
  trimFoodCache,
} from './housekeeping.ts';
import { dismissedOrdersMetaKey, getMeta, getTableVersions, setMeta } from './meta.ts';
import type { CastironDb, ForeignRow } from './schema.ts';
import { put, remove } from './write.ts';
import { freshDb, resetDatabase, signIn, water } from './test/helpers.ts';

const DAY = 86_400_000;
const T0 = Date.parse('2026-06-01T12:00:00Z');

let db: CastironDb;
let logs: LogEntry[];

beforeEach(async () => {
  db = await freshDb();
  logs = [];
  setLogSink((entry) => {
    logs.push(entry);
  });
});

afterEach(async () => {
  setLogSink(null);
  vi.unstubAllGlobals();
  await resetDatabase();
});

/** A tombstone deleted at `at`. */
async function tombstone(at: number): Promise<string> {
  const now = vi.spyOn(Date, 'now').mockReturnValue(at);
  const record = await put('waterLogs', water());
  await remove('waterLogs', record.id);
  now.mockRestore();
  return record.id;
}

function foreignRow(id: string): ForeignRow {
  return {
    id,
    seq: 1,
    deleted: false,
    blob: new Uint8Array([1, 2, 3]),
    error: 'newerVersion',
    receivedAt: T0,
    appVersion: '0.9.0',
  };
}

describe('purgeTombstones', () => {
  it('hard-deletes tombstones older than 90 days and their recordSeq rows, without a version bump', async () => {
    const old = await tombstone(T0);
    const recent = await tombstone(T0 + 2 * DAY);
    const live = await put('waterLogs', water());
    await db.recordSeq.bulkPut([
      { id: old, table: 'waterLogs', seq: 10 },
      { id: recent, table: 'waterLogs', seq: 11 },
    ]);
    const versions = await getTableVersions(db);

    // 91 days after the first delete, 89 after the second.
    expect(await purgeTombstones(T0 + 91 * DAY)).toBe(1);
    expect(await db.waterLogs.get(old)).toBeUndefined();
    expect(await db.recordSeq.get(old)).toBeUndefined();
    expect(await db.waterLogs.get(recent)).toBeDefined();
    expect(await db.recordSeq.get(recent)).toBeDefined();
    expect(await db.waterLogs.get(live.id)).toBeDefined();
    expect(await getTableVersions(db)).toEqual(versions);
  });

  it('keeps an old tombstone that is still in the outbox', async () => {
    await signIn(db);
    const id = await tombstone(T0);
    expect(await purgeTombstones(T0 + TOMBSTONE_TTL_MS + DAY)).toBe(0);
    expect(await db.waterLogs.get(id)).toBeDefined();
    await db.outbox.clear();
    expect(await purgeTombstones(T0 + TOMBSTONE_TTL_MS + DAY)).toBe(1);
  });

  it('reads the deletion time from the deleted unit, falling back to the record HLC', async () => {
    const id = await tombstone(T0);
    const record = await db.waterLogs.get(id);
    if (record === undefined) throw new Error('missing');
    expect(deletedAt(record)).toBe(T0);
    expect(deletedAt({ ...record, fieldHlc: {} })).toBe(T0);
    expect(deletedAt({ ...record, fieldHlc: { deleted: 'not-an-hlc' } })).toBeNull();
  });
});

describe('trimFoodCache', () => {
  it('deletes the least recently used rows beyond the limit, bumping foodCache', async () => {
    await db.foodCache.bulkPut(
      [5, 1, 4, 2, 3].map((n) => ({
        key: `off:${String(n)}`,
        gtin: null,
        food: { n },
        fetchedAt: T0,
        lastUsedAt: T0 + n,
      })),
    );
    expect(await trimFoodCache(3)).toBe(2);
    expect((await db.foodCache.toArray()).map((r) => r.key).sort()).toEqual([
      'off:3',
      'off:4',
      'off:5',
    ]);
    expect((await getTableVersions(db)).foodCache).toBe(1);
    expect(await trimFoodCache(3)).toBe(0);
    expect((await getTableVersions(db)).foodCache).toBe(1);
  });

  it('keeps 5,000 rows by default', () => {
    expect(FOOD_CACHE_MAX).toBe(5000);
  });
});

describe('sweepDismissedOrders', () => {
  const WORKOUT_ID_PREFIX = '00000000-0000-4000-8000-';

  async function workout(
    n: number,
    overrides: {
      readonly status?: 'active' | 'completed' | 'discarded';
      readonly endedAt?: number | null;
      readonly at?: number;
    } = {},
  ): Promise<string> {
    const nowSpy =
      overrides.at !== undefined ? vi.spyOn(Date, 'now').mockReturnValue(overrides.at) : null;
    try {
      const record = await put('workouts', {
        id: `${WORKOUT_ID_PREFIX}${String(n).padStart(12, '0')}`,
        day: '2026-06-01',
        startedAt: T0,
        endedAt: overrides.endedAt ?? null,
        status: overrides.status ?? 'active',
        name: 'Workout',
        routineId: null,
        programId: null,
        programDayIndex: null,
        isDeload: false,
        notes: '',
        readiness: null,
        bodyweight: null,
        exercises: [],
        gymAdapt: null,
      });
      return record.id;
    } finally {
      nowSpy?.mockRestore();
    }
  }

  it('deletes the rows of workouts that are missing or deleted, and keeps the rest', async () => {
    const live = await workout(1);
    const deleted = await workout(2);
    await remove('workouts', deleted);
    const missing = `${WORKOUT_ID_PREFIX}000000000003`;
    for (const id of [live, deleted, missing]) {
      await setMeta(db, dismissedOrdersMetaKey(id), { 'slot-1': [1000] });
    }
    await setMeta(db, 'storagePersisted', true);

    expect(await sweepDismissedOrders(db)).toBe(2);
    expect(await getMeta(db, dismissedOrdersMetaKey(live))).toEqual({ 'slot-1': [1000] });
    expect(await getMeta(db, dismissedOrdersMetaKey(deleted))).toBeUndefined();
    expect(await getMeta(db, dismissedOrdersMetaKey(missing))).toBeUndefined();
    expect(await getMeta(db, 'storagePersisted')).toBe(true);
    expect(await sweepDismissedOrders(db)).toBe(0);
  });

  it('leaves a leftover row of a live workout alone, whatever its value', async () => {
    const live = await workout(1);
    await db.meta.put({ key: dismissedOrdersMetaKey(live), value: 'old format' });
    expect(await sweepDismissedOrders(db)).toBe(0);
    expect(await db.meta.get(dismissedOrdersMetaKey(live))).toBeDefined();
  });

  it('sweeps discarded workouts older than the Undo window, keeps recent discards and completed workouts', async () => {
    const now = T0 + 2 * DAY;
    // Stamp at T0 first before any later HLC ticks advance the monotonic clock past T0.
    const discardedNullEndedOld = await workout(15, {
      status: 'discarded',
      endedAt: null,
      at: T0,
    });
    const active = await workout(10, { status: 'active', at: T0 });
    const completedOld = await workout(11, { status: 'completed', endedAt: T0, at: T0 });
    const discardedRecent = await workout(12, {
      status: 'discarded',
      endedAt: now - DISCARDED_DISMISSAL_TTL_MS + 60_000,
      at: now - DISCARDED_DISMISSAL_TTL_MS + 60_000,
    });
    const discardedBoundary = await workout(13, {
      status: 'discarded',
      endedAt: now - DISCARDED_DISMISSAL_TTL_MS,
      at: now - DISCARDED_DISMISSAL_TTL_MS,
    });
    const discardedOld = await workout(14, {
      status: 'discarded',
      endedAt: now - DISCARDED_DISMISSAL_TTL_MS - 1,
      at: now - DISCARDED_DISMISSAL_TTL_MS - 1,
    });
    const missing = `${WORKOUT_ID_PREFIX}000000000016`;

    for (const id of [
      active,
      completedOld,
      discardedRecent,
      discardedBoundary,
      discardedOld,
      discardedNullEndedOld,
      missing,
    ]) {
      await setMeta(db, dismissedOrdersMetaKey(id), { 'slot-1': [1000] });
    }

    expect(await sweepDismissedOrders(db, now)).toBe(3);
    expect(await getMeta(db, dismissedOrdersMetaKey(active))).toEqual({ 'slot-1': [1000] });
    expect(await getMeta(db, dismissedOrdersMetaKey(completedOld))).toEqual({ 'slot-1': [1000] });
    expect(await getMeta(db, dismissedOrdersMetaKey(discardedRecent))).toEqual({
      'slot-1': [1000],
    });
    expect(await getMeta(db, dismissedOrdersMetaKey(discardedBoundary))).toEqual({
      'slot-1': [1000],
    });
    expect(await getMeta(db, dismissedOrdersMetaKey(discardedOld))).toBeUndefined();
    expect(await getMeta(db, dismissedOrdersMetaKey(discardedNullEndedOld))).toBeUndefined();
    expect(await getMeta(db, dismissedOrdersMetaKey(missing))).toBeUndefined();
  });

  it('runs as a housekeeping step and reports the count', async () => {
    vi.stubGlobal('navigator', {});
    const discardedOld = await workout(18, { status: 'discarded', endedAt: T0 });
    await setMeta(db, dismissedOrdersMetaKey(discardedOld), { 'slot-1': [1000] });
    await setMeta(db, dismissedOrdersMetaKey(`${WORKOUT_ID_PREFIX}000000000009`), {
      'slot-1': [1000],
    });
    expect(
      await runHousekeeping({ appVersion: '1.0.0', now: T0 + DISCARDED_DISMISSAL_TTL_MS + 1 }),
    ).toMatchObject({
      status: 'ran',
      dismissalsSwept: 2,
    });
  });
});

describe('runHousekeeping', () => {
  it('runs unlocked (logging it) when Web Locks are missing, then is not due for a day', async () => {
    vi.stubGlobal('navigator', {});
    await tombstone(T0);
    const result = await runHousekeeping({ appVersion: '1.0.0', now: T0 + 100 * DAY });
    expect(result).toEqual({
      status: 'ran',
      purged: 1,
      foodCacheTrimmed: 0,
      diagnosticsTrimmed: 0,
      dismissalsSwept: 0,
      foreignRetried: false,
    });
    expect(logs).toContainEqual(expect.objectContaining({ code: 'lock.unavailable' }));
    expect(await getMeta(db, 'housekeepingAt')).toBe(T0 + 100 * DAY);
    expect(await getMeta(db, 'lastAppVersion')).toBe('1.0.0');

    const later = T0 + 100 * DAY + HOUSEKEEPING_INTERVAL_MS - 1;
    expect(await runHousekeeping({ appVersion: '1.0.0', now: later })).toEqual({
      status: 'notDue',
    });
    expect(await runHousekeeping({ appVersion: '1.0.0', now: later, force: true })).toMatchObject({
      status: 'ran',
    });
    // A clock that went backwards makes it due again.
    expect(await runHousekeeping({ appVersion: '1.0.0', now: T0 })).toMatchObject({
      status: 'ran',
    });
  });

  it('takes the castiron-housekeeping lock, and resolves locked when another tab holds it', async () => {
    let held = false;
    const request = vi.fn(
      async (name: string, options: LockOptions, fn: (lock: Lock | null) => Promise<unknown>) => {
        expect(name).toBe(HOUSEKEEPING_LOCK);
        expect(options).toEqual({ ifAvailable: true });
        return fn(held ? null : { name, mode: 'exclusive' });
      },
    );
    vi.stubGlobal('navigator', { locks: { request } });
    expect(await runHousekeeping({ appVersion: '1.0.0', now: T0 })).toMatchObject({
      status: 'ran',
    });
    held = true;
    expect(await runHousekeeping({ appVersion: '1.0.0', now: T0, force: true })).toEqual({
      status: 'locked',
    });
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('never rejects: a failure is logged and resolves failed', async () => {
    vi.stubGlobal('navigator', {});
    db.close();
    expect(await runHousekeeping({ appVersion: '1.0.0', now: T0 }, db)).toEqual({
      status: 'failed',
    });
    expect(logs).toContainEqual(expect.objectContaining({ level: 'error', code: 'failed' }));
  });

  it('retries foreign rows after an app-version change, once a retry is registered', async () => {
    vi.stubGlobal('navigator', {});
    await setMeta(db, 'lastAppVersion', '0.9.0');
    await db.foreign.put(foreignRow('f1'));

    // No retry registered yet: lastAppVersion stays, so the retry happens once B4b registers.
    expect(await runHousekeeping({ appVersion: '1.0.0', now: T0 })).toMatchObject({
      foreignRetried: false,
    });
    expect(await getMeta(db, 'lastAppVersion')).toBe('0.9.0');

    const retry = vi.fn(async () => {
      await db.foreign.clear();
    });
    setForeignRetry(retry);
    expect(await runHousekeeping({ appVersion: '1.0.0', now: T0, force: true })).toMatchObject({
      foreignRetried: true,
    });
    expect(retry).toHaveBeenCalledOnce();
    expect(await getMeta(db, 'lastAppVersion')).toBe('1.0.0');

    // Same version again: no retry.
    await db.foreign.put(foreignRow('f2'));
    await runHousekeeping({ appVersion: '1.0.0', now: T0, force: true });
    expect(retry).toHaveBeenCalledOnce();
  });

  it('logs a failing foreign retry and still finishes', async () => {
    vi.stubGlobal('navigator', {});
    await db.foreign.put(foreignRow('f1'));
    setForeignRetry(() => Promise.reject(new TypeError('boom')));
    expect(await runHousekeeping({ appVersion: '1.0.0', now: T0 })).toMatchObject({
      status: 'ran',
      foreignRetried: false,
    });
    expect(logs).toContainEqual(
      expect.objectContaining({ code: 'foreign.failed', data: { error: 'TypeError' } }),
    );
    expect(await getMeta(db, 'lastAppVersion')).toBeUndefined();
  });
});

describe('retryForeign', () => {
  it('resolves false without a registered retry and true after running it', async () => {
    expect(await retryForeign()).toBe(false);
    const retry = vi.fn(() => Promise.resolve());
    setForeignRetry(retry);
    expect(await retryForeign()).toBe(true);
    expect(retry).toHaveBeenCalledOnce();
    setForeignRetry(() => Promise.reject(new Error('x')));
    await expect(retryForeign()).rejects.toThrow('x');
  });
});
