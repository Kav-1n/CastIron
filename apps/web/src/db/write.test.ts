import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_RECORD_BYTES, TABLES } from '@castiron/core/schema';
import {
  canonicalByteLength,
  compareHlc,
  initialClock,
  RecordTooLargeError,
  stamp,
  type StampInput,
} from '@castiron/core/sync';
import { getMeta, getTableVersions, afterCommit } from './meta.ts';
import { getDb } from './open.ts';
import { createDb, type CastironDb } from './schema.ts';
import {
  isReadOnlyRecord,
  put,
  putMany,
  putMerged,
  putMergedMany,
  remove,
  requestPersistenceOnce,
  resetPersistenceRequest,
  restore,
  upsertByKey,
  WriteValidationError,
} from './write.ts';
import {
  dumpStores,
  freshDb,
  resetDatabase,
  signIn,
  testId,
  water,
  weight,
} from './test/helpers.ts';

const OTHER_NODE = 'aaaaaaaaaaaaaaaa';
const ALL_TOUCHED = ['waterLogs', 'bodyMetrics', 'outbox', 'meta', 'syncState'];

let db: CastironDb;
let posts: unknown[];

beforeEach(async () => {
  db = await freshDb();
  posts = [];
  vi.spyOn(BroadcastChannel.prototype, 'postMessage').mockImplementation(function (
    this: BroadcastChannel,
    message: unknown,
  ) {
    // Dexie's own liveQuery channel (`x-storagemutated-1`) is not ours.
    if (this.name.startsWith('castiron-')) posts.push({ channel: this.name, message });
  });
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await resetDatabase();
});

/** A record stamped by another device, as sync pull or an import would deliver it. */
function remoteRecord(fields: StampInput, now: number = Date.now()): Record<string, unknown> {
  return stamp('waterLogs', null, fields, initialClock(OTHER_NODE), OTHER_NODE, now).record;
}

describe('put', () => {
  it('stamps the record, advances meta.clock and bumps the table version once', async () => {
    const before = (await getMeta(db, 'clock')) as string;
    const record = await put('waterLogs', water());
    const clock = (await getMeta(db, 'clock')) as string;
    expect(record.hlc).toBe(clock);
    expect(compareHlc(clock, before)).toBeGreaterThan(0);
    expect(record.v).toBe(TABLES.waterLogs.version);
    expect(record.deleted).toBe(false);
    expect((await getTableVersions(db)).waterLogs).toBe(1);
    expect(await db.waterLogs.get(record.id)).toEqual(record);
  });

  it('writes no outbox row and posts no dirty without an identity', async () => {
    await put('waterLogs', water());
    expect(await db.outbox.count()).toBe(0);
    expect(posts).toEqual([
      { channel: 'castiron-data', message: { type: 'tables', tables: ['waterLogs'] } },
    ]);
  });

  it('upserts the outbox when signed in: rev + 1, keeping queuedAt', async () => {
    await signIn(db);
    const now = vi.spyOn(Date, 'now');
    now.mockReturnValue(1_800_000_000_000);
    const first = await put('waterLogs', water());
    now.mockReturnValue(1_800_000_060_000);
    await put('waterLogs', { ...water({}, first.id), day: '2026-12-07' });
    expect(await db.outbox.toArray()).toEqual([
      { id: first.id, table: 'waterLogs', rev: 2, queuedAt: 1_800_000_000_000 },
    ]);
    expect(posts).toContainEqual({ channel: 'castiron-sync', message: { type: 'dirty' } });
  });

  it('issues strictly increasing stamps across two connections writing at once', async () => {
    const a = createDb();
    const b = createDb();
    try {
      const writes = Array.from({ length: 40 }, (_, i) =>
        put('waterLogs', water({ loggedAt: i }), i % 2 === 0 ? a : b),
      );
      const records = await Promise.all(writes);
      const stamps = records.map((r) => r.hlc);
      expect(new Set(stamps).size).toBe(stamps.length);
      // IndexedDB serializes the read-write transactions, so commit order is stamp order.
      const sorted = [...stamps].sort(compareHlc);
      expect(await getMeta(db, 'clock')).toBe(sorted.at(-1));
      expect((await getTableVersions(db)).waterLogs).toBe(40);
    } finally {
      a.close();
      b.close();
    }
  });

  it('never goes backwards when the wall clock does', async () => {
    const now = vi.spyOn(Date, 'now');
    now.mockReturnValue(1_900_000_000_000);
    const first = await put('waterLogs', water());
    now.mockReturnValue(1_800_000_000_000);
    const second = await put('waterLogs', water());
    expect(compareHlc(second.hlc, first.hlc)).toBeGreaterThan(0);
  });

  it('writes nothing when a record fails its schema', async () => {
    await signIn(db);
    await put('waterLogs', water());
    const before = await dumpStores(db, ALL_TOUCHED);
    posts.length = 0;
    await expect(
      put('waterLogs', water({ amount: { value: -1, unit: 'ml' } })),
    ).rejects.toBeInstanceOf(WriteValidationError);
    await expect(
      putMany([
        { op: 'put', table: 'waterLogs', record: water() },
        {
          op: 'put',
          table: 'bodyMetrics',
          record: weight(80, { measure: { value: 80, unit: 'cm' } }),
        },
      ]),
    ).rejects.toMatchObject({ name: 'WriteValidationError', table: 'bodyMetrics' });
    expect(await dumpStores(db, ALL_TOUCHED)).toEqual(before);
    expect(posts).toEqual([]);
  });

  it('creates meta.nodeId when a context writes before boot', async () => {
    await db.meta.clear();
    const record = await put('waterLogs', water());
    const nodeId = await getMeta(db, 'nodeId');
    expect(nodeId).toMatch(/^[0-9a-f]{16}$/);
    expect(record.hlc.endsWith(nodeId as string)).toBe(true);
  });
});

describe('putMany', () => {
  it('bumps each touched table once per transaction and posts once', async () => {
    await putMany([
      { op: 'put', table: 'waterLogs', record: water() },
      { op: 'put', table: 'waterLogs', record: water() },
      { op: 'put', table: 'bodyMetrics', record: weight(80) },
    ]);
    expect(await getTableVersions(db)).toMatchObject({ waterLogs: 1, bodyMetrics: 1 });
    expect(posts).toHaveLength(1);
    expect(posts[0]).toEqual({
      channel: 'castiron-data',
      message: { type: 'tables', tables: ['waterLogs', 'bodyMetrics'] },
    });
  });

  it('does nothing for an empty batch', async () => {
    expect(await putMany([])).toEqual([]);
    expect(await getTableVersions(db)).toEqual({});
  });
});

describe('post-commit effects', () => {
  it('posts only after the outer transaction commits', async () => {
    await db.transaction('rw', ALL_TOUCHED, async () => {
      await put('waterLogs', water());
      expect(posts).toEqual([]);
    });
    expect(posts).toHaveLength(1);
  });

  it('never posts, stamps or enqueues when the outer transaction aborts', async () => {
    await signIn(db);
    const before = await dumpStores(db, ALL_TOUCHED);
    await expect(
      db.transaction('rw', ALL_TOUCHED, async () => {
        await put('waterLogs', water());
        throw new Error('abort');
      }),
    ).rejects.toThrow('abort');
    expect(posts).toEqual([]);
    expect(await dumpStores(db, ALL_TOUCHED)).toEqual(before);
  });

  it('afterCommit runs at once outside a transaction and after the outermost commit inside one', async () => {
    const calls: string[] = [];
    afterCommit(() => calls.push('now'));
    expect(calls).toEqual(['now']);
    await db.transaction('rw', db.meta, async () => {
      await db.transaction('rw', db.meta, () => {
        afterCommit(() => calls.push('nested'));
      });
      calls.push('outer body');
    });
    expect(calls).toEqual(['now', 'outer body', 'nested']);
  });
});

describe('remove and restore (Undo)', () => {
  it('tombstones a record keeping its fields, then restores it', async () => {
    await signIn(db);
    const record = await put('waterLogs', water());
    const ref = await remove('waterLogs', record.id);
    expect(ref).toEqual({ table: 'waterLogs', id: record.id });
    const tomb = await db.waterLogs.get(record.id);
    expect(tomb).toMatchObject({ deleted: true, amount: record.amount, day: record.day });
    const back = await restore(ref.table, ref.id);
    expect(back).toMatchObject({ deleted: false, amount: record.amount });
    expect(compareHlc(back.hlc, tomb?.hlc ?? '')).toBeGreaterThan(0);
    expect((await db.outbox.get(record.id))?.rev).toBe(3);
  });

  it('is a no-op to remove a tombstone or restore a live record', async () => {
    const record = await put('waterLogs', water());
    await remove('waterLogs', record.id);
    const versions = await getTableVersions(db);
    await remove('waterLogs', record.id);
    const back = await restore('waterLogs', record.id);
    await restore('waterLogs', record.id);
    expect(back.deleted).toBe(false);
    expect((await getTableVersions(db)).waterLogs).toBe((versions.waterLogs ?? 0) + 1);
  });

  it('throws for a record that does not exist', async () => {
    await expect(remove('waterLogs', testId())).rejects.toThrow();
    await expect(restore('waterLogs', testId())).rejects.toBeInstanceOf(RangeError);
  });
});

describe('upsertByKey', () => {
  it('creates the logical-key record once and then updates it', async () => {
    const first = await upsertByKey('dayStatus', '2026-12-06', { complete: true, note: '' });
    const second = await upsertByKey('dayStatus', '2026-12-06', { complete: false });
    expect(second.id).toBe(first.id);
    expect(second.complete).toBe(false);
    expect(await db.dayStatus.count()).toBe(1);
  });

  it('updates the dedupe winner when two devices created one', async () => {
    const make = (id: string, now: number): Record<string, unknown> =>
      stamp(
        'dayStatus',
        null,
        { id, day: '2026-12-06', complete: null, note: '' },
        initialClock(OTHER_NODE),
        OTHER_NODE,
        now,
      ).record;
    // Two records with the same hlc tie on the larger id.
    const ids = [testId(), testId(), testId()].sort();
    const older = make(ids[2] as string, 1_700_000_000_000);
    const tied = make(ids[0] as string, 1_700_000_001_000);
    const newer = make(ids[1] as string, 1_700_000_001_000);
    expect(tied['hlc']).toBe(newer['hlc']);
    await putMerged('dayStatus', older);
    await putMerged('dayStatus', tied);
    await putMerged('dayStatus', newer);
    const updated = await upsertByKey('dayStatus', '2026-12-06', { complete: true });
    expect(updated.id).toBe(newer.id);
  });
});

describe('putMerged', () => {
  it('stores the record as given (no new stamp) and advances the clock with recv', async () => {
    const now = Date.now();
    const incoming = remoteRecord(water(), now + 60_000);
    const result = await putMerged('waterLogs', incoming);
    expect(result).toEqual({ changed: true, future: false });
    const stored = await db.waterLogs.get(incoming.id as string);
    expect(stored?.hlc).toBe(incoming.hlc);
    const clock = (await getMeta(db, 'clock')) as string;
    expect(clock.slice(0, 18)).toBe((incoming.hlc as string).slice(0, 18));
    expect(clock.endsWith((await getMeta(db, 'nodeId')) as string)).toBe(true);
    // A later local write sorts after the merged record.
    const local = await put('waterLogs', {
      ...water({}, incoming.id as string),
      day: '2026-12-05',
    });
    expect(compareHlc(local.hlc, incoming.hlc as string)).toBeGreaterThan(0);
  });

  it('is a no-op for an equal record, with and without enqueue', async () => {
    await signIn(db);
    const incoming = remoteRecord(water());
    await putMerged('waterLogs', incoming);
    const before = await dumpStores(db, ALL_TOUCHED);
    posts.length = 0;
    expect(await putMerged('waterLogs', structuredClone(incoming))).toEqual({
      changed: false,
      future: false,
    });
    expect(await putMerged('waterLogs', structuredClone(incoming), { enqueue: true })).toEqual({
      changed: false,
      future: false,
    });
    expect(await dumpStores(db, ALL_TOUCHED)).toEqual(before);
    expect(posts).toEqual([]);
  });

  it('enqueues only with enqueue: true and an identity', async () => {
    await putMerged('waterLogs', remoteRecord(water()), { enqueue: true });
    expect(await db.outbox.count()).toBe(0);
    await signIn(db);
    await putMerged('waterLogs', remoteRecord(water()));
    expect(await db.outbox.count()).toBe(0);
    const enqueued = remoteRecord(water());
    await putMerged('waterLogs', enqueued, { enqueue: true });
    expect(await db.outbox.get(enqueued.id as string)).toMatchObject({ rev: 1 });
  });

  it('flags a future-dated record and leaves the clock alone', async () => {
    const clock = await getMeta(db, 'clock');
    const result = await putMerged('waterLogs', remoteRecord(water(), Date.now() + 3 * 86_400_000));
    expect(result).toEqual({ changed: true, future: true });
    expect(await getMeta(db, 'clock')).toBe(clock);
  });

  it('stores a newer-client record raw, enqueueing it only with enqueue (B4a review, issue 3)', async () => {
    await signIn(db);
    const base = remoteRecord(water());
    const incoming = { ...base, v: 99, futureField: 'x' };
    // A pulled record (no enqueue) is stored with no outbox row.
    await putMerged('waterLogs', incoming);
    const stored = await db.waterLogs.get(String(base['id']));
    expect(stored).toMatchObject({ v: 99, futureField: 'x' });
    expect(isReadOnlyRecord('waterLogs', stored as { v: number })).toBe(true);
    expect(isReadOnlyRecord('waterLogs', { v: 1 })).toBe(false);
    expect(await db.outbox.count()).toBe(0);
    // An imported one gets its outbox row, which waits until the app updates (push skips it, §7.3).
    const imported: Record<string, unknown> = { ...remoteRecord(water()), v: 2 };
    expect(await putMerged('waterLogs', imported, { enqueue: true })).toMatchObject({
      changed: true,
    });
    expect(await db.outbox.toArray()).toEqual([
      expect.objectContaining({ id: imported['id'], table: 'waterLogs', rev: 1 }),
    ]);
  });

  it('refuses a newer-client record over MAX_RECORD_BYTES with enqueue (B4a review, issue 3)', async () => {
    await signIn(db);
    const base = { ...remoteRecord({ ...water(), x_pad: '' }), v: 2 };
    const big = { ...base, x_pad: 'a'.repeat(42_370 - canonicalByteLength(base)) };
    expect(canonicalByteLength(big)).toBe(42_370);
    const before = await dumpStores(db, ALL_TOUCHED);
    const skipped = await putMergedMany('waterLogs', [big], { enqueue: true, onInvalid: 'skip' });
    expect(skipped.changed).toBe(0);
    expect(skipped.invalid[0]?.error).toBeInstanceOf(RecordTooLargeError);
    await expect(putMerged('waterLogs', big, { enqueue: true })).rejects.toBeInstanceOf(
      RecordTooLargeError,
    );
    expect(await dumpStores(db, ALL_TOUCHED)).toEqual(before);
  });

  it('overwrites a stored row holding a non-JSON value (B4a re-review 1, new issue 2)', async () => {
    const id = testId();
    // A stored row the canonical form can't encode never equals an incoming record: it is replaced.
    await db.waterLogs.put({ ...remoteRecord(water({}, id)), x_bad: Number.NaN } as never);
    const incoming = remoteRecord({ ...water({}, id), day: '2026-12-05' });
    expect(await putMerged('waterLogs', incoming)).toEqual({ changed: true, future: false });
    const stored = await db.waterLogs.get(id);
    expect(stored).toMatchObject({ day: '2026-12-05' });
    expect(stored).not.toHaveProperty('x_bad');
  });

  it('throws on an invalid record and writes nothing', async () => {
    await expect(putMerged('waterLogs', { id: testId(), junk: true })).rejects.toBeInstanceOf(
      WriteValidationError,
    );
    expect(await db.waterLogs.count()).toBe(0);
  });
});

describe('putMergedMany', () => {
  it('skips invalid records when asked, reporting their index', async () => {
    const good = remoteRecord(water());
    const result = await putMergedMany('waterLogs', [{ id: 'nope' }, good], { onInvalid: 'skip' });
    expect(result.changed).toBe(1);
    expect(result.invalid.map((i) => i.index)).toEqual([0]);
    expect(await getTableVersions(db)).toMatchObject({ waterLogs: 1 });
    expect(posts).toHaveLength(1);
  });

  it('throws on the first invalid record by default and writes nothing', async () => {
    await expect(
      putMergedMany('waterLogs', [remoteRecord(water() as StampInput), { id: 'nope' }]),
    ).rejects.toBeInstanceOf(WriteValidationError);
    expect(await db.waterLogs.count()).toBe(0);
  });

  it('merges with the stored record, so an older copy never overwrites a newer edit', async () => {
    const local = await put('waterLogs', water());
    const older = stamp(
      'waterLogs',
      null,
      { ...water({ day: '2020-01-01' }, local.id) },
      initialClock(OTHER_NODE),
      OTHER_NODE,
      1_000_000_000_000,
    ).record;
    const result = await putMergedMany('waterLogs', [older], { mergeStored: true });
    expect(result.changed).toBe(0);
    expect((await db.waterLogs.get(local.id))?.day).toBe(local.day);
  });

  it('reports a stored record that cannot be upcast when skipping, and throws otherwise', async () => {
    const id = testId();
    // A stored row at a version no upcaster starts from (a corrupt row): the merge can't upcast it.
    const stored = { ...remoteRecord(water({}, id)), v: 0 };
    await db.waterLogs.put(stored as never);
    const incoming = remoteRecord(water({}, id), Date.now() + 1000);
    const skipped = await putMergedMany('waterLogs', [incoming], {
      mergeStored: true,
      onInvalid: 'skip',
    });
    expect(skipped.changed).toBe(0);
    expect(skipped.invalid).toHaveLength(1);
    expect(skipped.invalid[0]?.error.name).toBe('UpcastError');
    await expect(putMergedMany('waterLogs', [incoming], { mergeStored: true })).rejects.toThrow(
      /upcaster/,
    );
    expect(await db.waterLogs.get(id)).toEqual(stored);
  });

  it('reports a merge result that fails its schema when skipping, and throws otherwise', async () => {
    const id = testId();
    // A stored row whose newer `amount` is invalid wins that merge unit, so the merged record is invalid.
    const stored = {
      ...remoteRecord(water({}, id), Date.now() + 60_000),
      amount: { value: -5, unit: 'ml' },
    };
    await db.waterLogs.put(stored as never);
    const incoming = remoteRecord(water({}, id));
    const skipped = await putMergedMany('waterLogs', [incoming], {
      mergeStored: true,
      onInvalid: 'skip',
    });
    expect(skipped.changed).toBe(0);
    expect(skipped.invalid[0]?.error.name).toBe('RecordParseError');
    await expect(
      putMergedMany('waterLogs', [incoming], { mergeStored: true }),
    ).rejects.toBeInstanceOf(WriteValidationError);
    expect(await db.waterLogs.get(id)).toEqual(stored);
  });

  it('does nothing for an empty batch', async () => {
    expect(await putMergedMany('waterLogs', [])).toEqual({ changed: 0, future: 0, invalid: [] });
  });

  it('never enqueues a record over MAX_RECORD_BYTES, but stores one from a pull', async () => {
    await signIn(db);
    const base = remoteRecord({ ...water(), x_pad: '' });
    const big = { ...base, x_pad: 'a'.repeat(MAX_RECORD_BYTES) };
    expect(canonicalByteLength(big)).toBeGreaterThan(MAX_RECORD_BYTES);
    const before = await dumpStores(db, ALL_TOUCHED);
    const skipped = await putMergedMany('waterLogs', [big], { enqueue: true, onInvalid: 'skip' });
    expect(skipped.changed).toBe(0);
    expect(skipped.invalid[0]?.error).toBeInstanceOf(RecordTooLargeError);
    await expect(putMergedMany('waterLogs', [big], { enqueue: true })).rejects.toBeInstanceOf(
      RecordTooLargeError,
    );
    expect(await dumpStores(db, ALL_TOUCHED)).toEqual(before);
    // A pulled record was already accepted by the server; the client keeps it.
    expect((await putMergedMany('waterLogs', [big])).changed).toBe(1);
    expect(await db.outbox.count()).toBe(0);
  });

  const cyclic: Record<string, unknown> = {};
  cyclic['self'] = cyclic;
  it.each<[string, unknown]>([
    ['undefined', undefined],
    ['NaN', Number.NaN],
    ['Infinity', Number.NEGATIVE_INFINITY],
    ['a Date', new Date(0)],
    ['a function', () => 1],
    ['a BigInt', BigInt(1)],
    ['a cyclic reference', cyclic],
  ])(
    'refuses a record holding %s in an unknown key: reported when skipping, thrown otherwise',
    async (_name, bad) => {
      await signIn(db);
      const record = { ...remoteRecord(water()), x_bad: bad };
      const before = await dumpStores(db, ALL_TOUCHED);
      for (const enqueue of [false, true]) {
        const skipped = await putMergedMany('waterLogs', [record], { enqueue, onInvalid: 'skip' });
        expect(skipped).toMatchObject({ changed: 0 });
        expect(skipped.invalid.map((i) => [i.index, i.error.name])).toEqual([
          [0, 'CanonicalJsonError'],
        ]);
        await expect(putMergedMany('waterLogs', [record], { enqueue })).rejects.toMatchObject({
          name: 'CanonicalJsonError',
        });
      }
      expect(await dumpStores(db, ALL_TOUCHED)).toEqual(before);
    },
  );
});

describe('requestPersistenceOnce', () => {
  it.each([
    [true, true],
    [false, false],
  ])('stores persist() = %s', async (granted, stored) => {
    const persist = vi.fn(() => Promise.resolve(granted));
    vi.stubGlobal('navigator', { storage: { persist } });
    resetPersistenceRequest();
    expect(await requestPersistenceOnce(db)).toBe(granted);
    expect(await getMeta(db, 'storagePersisted')).toBe(stored);
    expect(await requestPersistenceOnce(db)).toBeNull();
    expect(persist).toHaveBeenCalledOnce();
  });

  it('stores null when the API is missing (older Safari)', async () => {
    vi.stubGlobal('navigator', { storage: undefined });
    resetPersistenceRequest();
    expect(await requestPersistenceOnce(db)).toBeNull();
    expect(await getMeta(db, 'storagePersisted')).toBeNull();
  });

  it('does not ask again once persisted', async () => {
    const persist = vi.fn(() => Promise.resolve(true));
    vi.stubGlobal('navigator', { storage: { persist } });
    await db.meta.put({ key: 'storagePersisted', value: true });
    resetPersistenceRequest();
    expect(await requestPersistenceOnce(db)).toBe(true);
    expect(persist).not.toHaveBeenCalled();
  });

  it('never throws', async () => {
    vi.stubGlobal('navigator', {
      storage: { persist: () => Promise.reject(new Error('denied')) },
    });
    resetPersistenceRequest();
    expect(await requestPersistenceOnce(db)).toBeNull();
  });

  it('is asked after the first stamped write of a session', async () => {
    const persist = vi.fn(() => Promise.resolve(true));
    vi.stubGlobal('navigator', { storage: { persist } });
    resetPersistenceRequest();
    await putMerged('waterLogs', remoteRecord(water()));
    expect(persist).not.toHaveBeenCalled();
    await put('waterLogs', water());
    await put('waterLogs', water());
    await vi.waitFor(async () => {
      expect(await getMeta(getDb(), 'storagePersisted')).toBe(true);
    });
    expect(persist).toHaveBeenCalledOnce();
  });
});

describe('Dexie handle', () => {
  it('a closed handle never silently reopens', async () => {
    const other = createDb();
    await other.open();
    other.close();
    await expect(other.waterLogs.count()).rejects.toBeInstanceOf(Dexie.DatabaseClosedError);
  });
});
