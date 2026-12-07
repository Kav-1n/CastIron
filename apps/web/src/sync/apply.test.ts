/**
 * `apply.ts` branches on one fake-indexeddb database: the table checks (`expectedTables`, `heldTables` and the
 * in-transaction re-check), the outbox rule after a merge (B3 follow-up 5) and which `deleted` flag wins.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Envelope, TableName } from '@castiron/core/schema';
import { initialClock, stamp, type StampInput } from '@castiron/core/sync';
import { SYNCED_TABLES, type CastironDb } from '../db/schema.ts';
import { put } from '../db/write.ts';
import { freshDb, resetDatabase, testId, water, weight } from '../db/test/helpers.ts';
import type { DecryptedItem } from '../workers/crypto.worker.ts';
import {
  APPLY_LOCAL_STORES,
  applyServerRow,
  expectedTables,
  heldTables,
  type ApplyOptions,
  type ServerRow,
} from './apply.ts';

const NODE = 'dddddddddddddddd';
const DAY_MS = 86_400_000;
let db: CastironDb;

beforeEach(async () => {
  db = await freshDb();
});
afterEach(async () => {
  await resetDatabase();
});

/** A record stamped by another device at `at`. */
function remote(table: TableName, input: object, at = Date.now()): Envelope {
  return stamp(table, null, input as unknown as StampInput, initialClock(NODE), NODE, at).record;
}

function row(id: string, seq = 1, deleted = false): ServerRow {
  return { id, seq, deleted, blob: 'AQAAAAEA' };
}

function item(table: string, record: unknown): DecryptedItem {
  const id = (record as { id: string }).id;
  return { id, ok: true, table, record };
}

async function apply(
  server: ServerRow,
  decrypted: DecryptedItem | undefined,
  options: Partial<ApplyOptions> = {},
): ReturnType<typeof applyServerRow> {
  // An async callback, as in pull and push: Dexie keeps the transaction alive across its awaits.
  return db.transaction('rw', [...SYNCED_TABLES, ...APPLY_LOCAL_STORES], async () => {
    return await applyServerRow(db, server, decrypted, { now: Date.now(), ...options });
  });
}

describe('table checks', () => {
  it('resolves ids through recordSeq, then outbox, then the synced tables', async () => {
    const [seqId, queuedId, localId, unknown] = [testId(), testId(), testId(), testId()];
    await db.recordSeq.put({ id: seqId, table: 'waterLogs', seq: 3 });
    await db.outbox.put({ id: queuedId, table: 'dayStatus', rev: 1, queuedAt: 1 });
    await put('bodyMetrics', weight(80, {}, localId), db);
    const map = await expectedTables(db, [seqId, queuedId, localId, unknown]);
    expect(Object.fromEntries(map)).toEqual({
      [seqId]: 'waterLogs',
      [queuedId]: 'dayStatus',
      [localId]: 'bodyMetrics',
    });
    expect((await expectedTables(db, [])).size).toBe(0);
  });

  it('lists every table an id is held under', async () => {
    const id = testId();
    await db.recordSeq.put({ id, table: 'waterLogs', seq: 3 });
    await put('bodyMetrics', weight(80, {}, id), db);
    const held = await heldTables(db, [id, testId()]);
    expect([...(held.get(id) ?? [])].sort()).toEqual(['bodyMetrics', 'waterLogs']);
    expect(held.size).toBe(1);
    expect((await heldTables(db, [])).size).toBe(0);
  });

  it('re-checks inside the transaction: a local record written after expectedTables still wins', async () => {
    const id = testId();
    expect((await expectedTables(db, [id])).size).toBe(0);
    // The worker decrypted with no expected table; a local write in another table lands before the apply.
    const local = await put('bodyMetrics', weight(80, {}, id), db);
    const result = await apply(row(id), item('waterLogs', remote('waterLogs', water({}, id))));
    expect(result).toEqual({ kind: 'foreign', error: 'decrypt' });
    expect(await db.waterLogs.get(id)).toBeUndefined();
    expect(await db.bodyMetrics.get(id)).toEqual(local);
    expect(await db.foreign.get(id)).toMatchObject({ error: 'decrypt', seq: 1 });
  });

  it('uses the precomputed held map when given', async () => {
    const id = testId();
    const held = new Map([[id, new Set<TableName>(['bodyMetrics'])]]);
    const result = await apply(row(id), item('waterLogs', remote('waterLogs', water({}, id))), {
      held,
    });
    expect(result).toEqual({ kind: 'foreign', error: 'decrypt' });
  });

  it('quarantines a missing or failed decrypt and an unknown table', async () => {
    const [a, b, c] = [testId(), testId(), testId()];
    expect(await apply(row(a), undefined)).toEqual({ kind: 'foreign', error: 'missing' });
    expect(await apply(row(b), { id: b, ok: false, error: 'decrypt' })).toEqual({
      kind: 'foreign',
      error: 'decrypt',
    });
    expect(await apply(row(c), item('nope', { id: c }))).toEqual({
      kind: 'foreign',
      error: 'unknownTable',
    });
    expect(await db.foreign.count()).toBe(3);
  });

  it('keeps an empty blob for a row whose blob is not base64url', async () => {
    const id = testId();
    await apply({ ...row(id), blob: 'not base64url!' }, undefined);
    expect((await db.foreign.get(id))?.blob.byteLength).toBe(0);
  });
});

describe('outbox after a merge', () => {
  it('enqueues the merged winner when it differs from the server row', async () => {
    const id = testId();
    await put('bodyMetrics', weight(81, {}, id), db);
    expect(await db.outbox.get(id)).toBeUndefined();
    const older = remote('bodyMetrics', weight(79, {}, id), Date.now() - DAY_MS);
    const result = await apply(row(id, 4), item('bodyMetrics', older));
    expect(result).toMatchObject({ kind: 'applied', table: 'bodyMetrics' });
    expect((await db.bodyMetrics.get(id))?.measure.value).toBe(81);
    expect(await db.outbox.get(id)).toMatchObject({ table: 'bodyMetrics', rev: 1 });
    expect(await db.recordSeq.get(id)).toEqual({ id, table: 'bodyMetrics', seq: 4 });
  });

  it('adds no outbox row for a record that only lacks a defaulted field', async () => {
    const id = testId();
    const record = remote('bodyMetrics', weight(80, {}, id)) as Envelope & Record<string, unknown>;
    const lacking: Record<string, unknown> = { ...record };
    delete lacking['note'];
    const result = await apply(row(id), item('bodyMetrics', lacking));
    expect(result).toMatchObject({ kind: 'applied' });
    expect((await db.bodyMetrics.get(id))?.note).toBe('');
    expect(await db.outbox.count()).toBe(0);
  });

  it('deletes the outbox row on a push conflict only while its rev is the pushed one', async () => {
    const id = testId();
    const server = remote('waterLogs', water({}, id), Date.now() + 1000);
    await db.outbox.put({ id, table: 'waterLogs', rev: 2, queuedAt: 1 });
    await apply(row(id, 5), item('waterLogs', server), { pushedRev: 1 });
    expect(await db.outbox.get(id)).toMatchObject({ rev: 2 });
    await apply(row(id, 6), item('waterLogs', server), { pushedRev: 2 });
    expect(await db.outbox.get(id)).toBeUndefined();
  });

  it('never lowers recordSeq', async () => {
    const id = testId();
    await db.recordSeq.put({ id, table: 'waterLogs', seq: 9 });
    await apply(row(id, 5), item('waterLogs', remote('waterLogs', water({}, id))));
    expect((await db.recordSeq.get(id))?.seq).toBe(9);
  });
});

describe('deleted flags', () => {
  it('trusts the decrypted record over the wire deleted flag', async () => {
    const [live, gone] = [testId(), testId()];
    await apply(row(live, 1, true), item('waterLogs', remote('waterLogs', water({}, live))));
    expect((await db.waterLogs.get(live))?.deleted).toBe(false);
    const tombstone = { ...remote('waterLogs', water({}, gone)), deleted: true };
    await apply(row(gone, 2, false), item('waterLogs', tombstone));
    expect((await db.waterLogs.get(gone))?.deleted).toBe(true);
  });
});
