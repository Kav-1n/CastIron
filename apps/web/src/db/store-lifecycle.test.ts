import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SINGLETON_IDS, TABLE_NAMES } from '@castiron/core/schema';
import { deleteDatabase, enqueueAllSynced, clearOutbox, wipeSyncedStores } from './account.ts';
import { BOOT_SNAPSHOT_TABLES, fillBootSnapshot, getBootSnapshot } from './bootSnapshot.ts';
import { getMeta, getTableVersions, setMeta } from './meta.ts';
import { closeDb, ensureMeta, getDb, lastDbEvent, newNodeId, onDbEvent, openDb } from './open.ts';
import {
  createDb,
  DB_NAME,
  LOCAL_STORES,
  STORES,
  SYNCED_STORE_INDEXES,
  SYNCED_TABLES,
  syncedTable,
  type CastironDb,
} from './schema.ts';
import { put, remove, type PutInput } from './write.ts';
import { catalogFood, freshDb, resetDatabase, signIn, water, weight } from './test/helpers.ts';
import { DEVICE_KEYS, subscribeDeviceKey } from '../lib/storage.ts';

const DAY = 86_400_000;
const T0 = Date.parse('2026-06-01T12:00:00Z');

let db: CastironDb;
let posts: { channel: string; message: unknown }[];

beforeEach(async () => {
  db = await freshDb();
  posts = [];
  vi.spyOn(BroadcastChannel.prototype, 'postMessage').mockImplementation(function (
    this: BroadcastChannel,
    message: unknown,
  ) {
    if (this.name.startsWith('castiron-')) posts.push({ channel: this.name, message });
  });
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await resetDatabase();
});

describe('schema', () => {
  it('declares one store per synced table and the local stores of §5.1', () => {
    expect(Object.keys(SYNCED_STORE_INDEXES).sort()).toEqual([...TABLE_NAMES].sort());
    expect(SYNCED_TABLES).toEqual(TABLE_NAMES);
    expect(Object.keys(STORES).sort()).toEqual([...TABLE_NAMES, ...LOCAL_STORES].sort());
    expect(STORES.foodCache).toBe('key, lastUsedAt, gtin');
    expect(STORES.diagnostics).toBe('++seq, at');
    expect(Object.isFrozen(STORES)).toBe(true);
  });

  it('opens with every store and index', () => {
    const names = db.tables.map((t) => t.name).sort();
    expect(names).toEqual(Object.keys(STORES).sort());
    expect(db.verno).toBe(1);
    expect(db.foodCache.schema.indexes.map((i) => i.name).sort()).toEqual(['gtin', 'lastUsedAt']);
    expect(db.diaryEntries.schema.indexes.map((i) => i.name)).toContain('[day+loggedAt]');
  });
});

describe('open', () => {
  it('creates nodeId and clock once (idempotent), and repairs a clock on another node id', async () => {
    const first = await ensureMeta(db);
    expect(first.nodeId).toMatch(/^[0-9a-f]{16}$/);
    expect(first.clock.endsWith(first.nodeId)).toBe(true);
    expect(await ensureMeta(db)).toEqual(first);

    await setMeta(db, 'clock', `${first.clock.slice(0, 19)}0123456789abcdef`);
    const repaired = await ensureMeta(db);
    expect(repaired.nodeId).toBe(first.nodeId);
    expect(repaired.clock.slice(0, 19)).toBe(first.clock.slice(0, 19));
    expect(repaired.clock.endsWith(first.nodeId)).toBe(true);

    await setMeta(db, 'nodeId', 'not hex');
    expect((await ensureMeta(db)).nodeId).not.toBe('not hex');
  });

  it('makes random 16-hex node ids', () => {
    const ids = new Set(Array.from({ length: 50 }, newNodeId));
    expect(ids.size).toBe(50);
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{16}$/);
  });

  it('reuses one handle per context and emits ready on open', async () => {
    closeDb();
    expect(lastDbEvent()).toBeNull();
    const events: unknown[] = [];
    const off = onDbEvent((e) => events.push(e));
    const handle = await openDb();
    expect(handle).toBe(getDb());
    expect(await openDb()).toBe(handle);
    expect(events).toEqual([{ type: 'ready' }, { type: 'ready' }]);
    expect(lastDbEvent()).toEqual({ type: 'ready' });
    off();
    await openDb();
    expect(events).toHaveLength(2);
  });

  it('closes for good and tells the shell when another tab deletes the database', async () => {
    const events: unknown[] = [];
    onDbEvent(() => {
      throw new Error('a failing listener does not stop the others');
    });
    onDbEvent((e) => events.push(e));
    const handle = await openDb();
    await Dexie.delete(DB_NAME);
    expect(events).toContainEqual({ type: 'versionchange', deleted: true });
    expect(handle.isOpen()).toBe(false);
    await expect(handle.meta.get('clock')).rejects.toThrow();
  });

  it('tells the shell when an upgrade in another tab is blocked by this one', async () => {
    const events: unknown[] = [];
    onDbEvent((e) => events.push(e));
    const handle = await openDb();
    // A newer schema opening while this tab's handle stays open (its versionchange closes it).
    const newer = new Dexie(DB_NAME);
    newer.version(2).stores({ ...STORES, extra: 'id' });
    await newer.open();
    expect(events).toContainEqual({ type: 'versionchange', deleted: false });
    expect(handle.isOpen()).toBe(false);
    newer.close();

    // And the blocked side: this handle opening while an older connection refuses to close.
    await Dexie.delete(DB_NAME);
    closeDb();
    const old = new Dexie(DB_NAME);
    old.version(1).stores(STORES);
    await old.open();
    old.on('versionchange', () => false);
    const upgraded = createDb();
    upgraded.version(2).stores({ ...STORES, extra2: 'id' });
    upgraded.on('blocked', () => events.push({ type: 'blocked-raw' }));
    const opening = upgraded.open();
    await new Promise((r) => setTimeout(r, 50));
    old.close();
    await opening;
    upgraded.close();
  });
});

describe('boot snapshot', () => {
  it('reads defaults before boot, then the stored settings', async () => {
    expect(getBootSnapshot().hasSyncedRecords).toBe(false);
    expect(getBootSnapshot().settings.units.mass).toBe('kg');
    await put('settings', {
      id: SINGLETON_IDS.settings,
      units: { mass: 'lb', length: 'in', volume: 'floz', energy: 'kcal' },
    } as unknown as PutInput<'settings'>);
    const snap = await fillBootSnapshot(db);
    expect(snap.settings.units.mass).toBe('lb');
    // settings alone does not count: onboarding writes it before it finishes.
    expect(snap.hasSyncedRecords).toBe(false);
    expect(getBootSnapshot()).toBe(snap);
  });

  it('counts a tombstone as a synced record', async () => {
    const r = await put('waterLogs', water());
    await remove('waterLogs', r.id);
    expect((await fillBootSnapshot(db)).hasSyncedRecords).toBe(true);
  });

  it('costs one keyed limit(1) read per store, each in its own transaction', async () => {
    const transaction = vi.spyOn(db, 'transaction');
    const limits: string[] = [];
    for (const table of BOOT_SNAPSHOT_TABLES) {
      const tbl = syncedTable(db, table);
      const original = tbl.toCollection.bind(tbl);
      vi.spyOn(tbl, 'toCollection').mockImplementation(() => {
        const collection = original();
        const limit = collection.limit.bind(collection);
        vi.spyOn(collection, 'limit').mockImplementation((n: number) => {
          limits.push(`${table}:${String(n)}`);
          return limit(n);
        });
        vi.spyOn(collection, 'toArray').mockImplementation(() => {
          throw new Error('the snapshot must not read whole rows');
        });
        return collection;
      });
    }
    const expected = BOOT_SNAPSHOT_TABLES.map((t) => `${t}:1`).sort();
    expect((await fillBootSnapshot(db)).hasSyncedRecords).toBe(false);
    expect([...limits].sort()).toEqual(expected);
    // No transaction over every store: WebKit makes that slow at boot.
    expect(transaction).not.toHaveBeenCalled();

    limits.length = 0;
    await db.waterLogs.put(await put('waterLogs', water()));
    transaction.mockClear();
    expect((await fillBootSnapshot(db)).hasSyncedRecords).toBe(true);
    expect([...limits].sort()).toEqual(expected);
    expect(transaction).not.toHaveBeenCalled();
  });
});

describe('account helpers', () => {
  it('queues nothing without an identity', async () => {
    await put('waterLogs', water());
    expect(await enqueueAllSynced()).toBe(0);
    expect(await db.outbox.count()).toBe(0);
    expect(posts.filter((p) => p.channel === 'castiron-sync')).toEqual([]);
  });

  it('queues live records and recent tombstones, keeping queuedAt and bumping rev', async () => {
    const now = vi.spyOn(Date, 'now');
    now.mockReturnValue(T0);
    const live = await put('waterLogs', water());
    const oldGone = await put('bodyMetrics', weight(80));
    await remove('bodyMetrics', oldGone.id);
    now.mockReturnValue(T0 + 80 * DAY);
    const recentGone = await put('bodyMetrics', weight(81));
    await remove('bodyMetrics', recentGone.id);
    now.mockRestore();

    await signIn(db);
    await db.outbox.put({ id: live.id, table: 'waterLogs', rev: 4, queuedAt: 123 });
    posts.length = 0;
    const queued = await enqueueAllSynced({ now: T0 + 95 * DAY });
    expect(queued).toBe(2);
    expect(await db.outbox.get(live.id)).toEqual({
      id: live.id,
      table: 'waterLogs',
      rev: 5,
      queuedAt: 123,
    });
    expect(await db.outbox.get(recentGone.id)).toEqual({
      id: recentGone.id,
      table: 'bodyMetrics',
      rev: 1,
      queuedAt: T0 + 95 * DAY,
    });
    expect(await db.outbox.get(oldGone.id)).toBeUndefined();
    expect(posts).toContainEqual({ channel: 'castiron-sync', message: { type: 'dirty' } });
  });

  it('queues only records the server never sent with withoutRecordSeq', async () => {
    const a = await put('waterLogs', water());
    const b = await put('waterLogs', water());
    await signIn(db);
    await db.recordSeq.put({ id: a.id, table: 'waterLogs', seq: 9 });
    expect(await enqueueAllSynced({ withoutRecordSeq: true })).toBe(1);
    expect((await db.outbox.toArray()).map((r) => r.id)).toEqual([b.id]);
    await clearOutbox();
    expect(await db.outbox.count()).toBe(0);
  });

  it.each([true, false])(
    'wipes the synced stores (keepPhotos: %s), keeping local state',
    async (keepPhotos) => {
      await signIn(db);
      await put('waterLogs', water());
      await put('bodyMetrics', weight(80));
      await db.recordSeq.put({ id: 'r', table: 'waterLogs', seq: 1 });
      await db.derived.put({ key: 'k', calcVersion: 1, inputs: {}, value: 1, computedAt: 0 });
      await db.foreign.put({
        id: 'f',
        seq: 2,
        deleted: false,
        blob: new Uint8Array([3]),
        error: 'decrypt',
        receivedAt: 0,
        appVersion: '0.1.0',
      });
      await db.photos.put({
        id: 'p',
        day: '2026-12-01',
        takenAt: 1,
        pose: 'front',
        blob: new Uint8Array([1]) as unknown as Blob,
        thumb: new Uint8Array([2]) as unknown as Blob,
        width: 1,
        height: 1,
      });
      await db.foodCache.put({ key: 'off:1', gtin: null, food: {}, fetchedAt: 0, lastUsedAt: 0 });
      await db.catalogFoods.put(catalogFood(1));
      await db.diagnostics.add({ at: 0, level: 'info', area: 'a', code: 'c', data: null });
      const clock = await getMeta(db, 'clock');
      const versionsBefore = await getTableVersions(db);
      posts.length = 0;

      await wipeSyncedStores({ keepPhotos });

      for (const table of SYNCED_TABLES) expect(await syncedTable(db, table).count()).toBe(0);
      expect(await db.outbox.count()).toBe(0);
      expect(await db.recordSeq.count()).toBe(0);
      expect(await db.derived.count()).toBe(0);
      expect(await db.foreign.count()).toBe(0);
      expect(await db.photos.count()).toBe(keepPhotos ? 1 : 0);
      expect(await db.foodCache.count()).toBe(1);
      expect(await db.catalogFoods.count()).toBe(1);
      expect(await db.diagnostics.count()).toBe(1);
      expect(await db.syncState.get('identity')).toBeDefined();
      expect(await getMeta(db, 'clock')).toBe(clock);
      const versions = await getTableVersions(db);
      expect(versions.waterLogs).toBe((versionsBefore.waterLogs ?? 0) + 1);
      expect(versions.recipes).toBe(1);
      expect(versions.photos).toBe(keepPhotos ? undefined : 1);
      expect(posts).toContainEqual({
        channel: 'castiron-data',
        message: { type: 'tables', tables: [...SYNCED_TABLES] },
      });
    },
  );

  it('deletes the database and every registered device key; the next start gets a new node id', async () => {
    const { nodeId } = await ensureMeta(db);
    await fillBootSnapshot(db);
    await put('waterLogs', water());
    expect(DEVICE_KEYS.length).toBeGreaterThan(0);
    for (const key of DEVICE_KEYS) localStorage.setItem(key, 'set-before-wipe');
    // Keys outside the registry (another app on the same origin, a dev tool) are left alone.
    localStorage.setItem('unrelated.key', 'kept');
    const [firstKey] = DEVICE_KEYS;
    const listener = vi.fn();
    const unsubscribe = subscribeDeviceKey(firstKey, listener);
    await deleteDatabase();
    unsubscribe();
    expect(await Dexie.exists(DB_NAME)).toBe(false);
    for (const key of DEVICE_KEYS) expect(localStorage.getItem(key), key).toBeNull();
    expect(localStorage.getItem('unrelated.key')).toBe('kept');
    localStorage.removeItem('unrelated.key');
    // Same-tab subscribers hear the removal, so device-key UI resets without a reload.
    expect(listener).toHaveBeenCalled();
    expect(getBootSnapshot().hasSyncedRecords).toBe(false);
    const next = await ensureMeta(getDb());
    expect(next.nodeId).not.toBe(nodeId);
  });

  it('still deletes the database when localStorage throws', async () => {
    const removeItem = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    await expect(deleteDatabase()).resolves.toBeUndefined();
    expect(removeItem).toHaveBeenCalledTimes(DEVICE_KEYS.length);
    expect(await Dexie.exists(DB_NAME)).toBe(false);
  });

  it('deletes only upc-* Cache Storage caches and ignores missing or failing caches APIs (Q2V-2)', async () => {
    const prevDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'caches');
    const deleted: string[] = [];
    const mockCaches = {
      keys: vi
        .fn<() => Promise<string[]>>()
        .mockResolvedValue([
          'workbox-precache-v2-https://castiron.local/',
          'upc-2026-10-29',
          'upc-2026-09-01',
          'other-cache',
        ]),
      delete: vi.fn((name: string) => {
        deleted.push(name);
        if (name === 'upc-2026-09-01') return Promise.reject(new Error('delete failed'));
        return Promise.resolve(true);
      }),
    };

    try {
      Object.defineProperty(globalThis, 'caches', {
        value: mockCaches,
        configurable: true,
        writable: true,
      });
      await expect(deleteDatabase()).resolves.toBeUndefined();
      expect(deleted).toEqual(['upc-2026-10-29', 'upc-2026-09-01']);

      // Rejecting caches.keys() is ignored cleanly.
      mockCaches.keys.mockRejectedValueOnce(new DOMException('blocked', 'SecurityError'));
      await expect(deleteDatabase()).resolves.toBeUndefined();

      // Missing caches global is ignored cleanly.
      Reflect.deleteProperty(globalThis, 'caches');
      await expect(deleteDatabase()).resolves.toBeUndefined();
    } finally {
      if (prevDescriptor) {
        Object.defineProperty(globalThis, 'caches', prevDescriptor);
      } else {
        Reflect.deleteProperty(globalThis, 'caches');
      }
    }
  });
});
