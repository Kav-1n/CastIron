/** Pull-side helpers: the logical-key dedupe (§4.10) a pull, a `foreign` retry and a push conflict run. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { put, type PutInput } from '../db/write.ts';
import { freshDb, resetDatabase, signIn, testId } from '../db/test/helpers.ts';
import type { CastironDb } from '../db/schema.ts';
import { dedupeTable, dedupeTables } from './pull.ts';

let db: CastironDb;

beforeEach(async () => {
  await resetDatabase();
  db = await freshDb();
  await signIn(db);
});
afterEach(async () => {
  await resetDatabase([db]);
});

const day = (id: string, d: string, note = ''): PutInput<'dayStatus'> => ({
  id,
  day: d,
  complete: null,
  note,
});

describe('dedupeTable', () => {
  it('keeps one record per logical key: the merged winner is stored and the loser deleted', async () => {
    const [x, y] = [testId(), testId()];
    await put('dayStatus', day(x, '2026-12-01', 'first'), db);
    await put('dayStatus', day(y, '2026-12-01', 'second'), db);
    expect(await dedupeTables(db, ['dayStatus', 'waterLogs'])).toBe(1);
    const live = (await db.dayStatus.toArray()).filter((r) => !r.deleted);
    expect(live).toHaveLength(1);
    expect(live[0]?.note).toBe('second');
  });

  it('leaves a group alone when its merged winner is invalid', async () => {
    const [x, y] = [testId(), testId()];
    await put('dayStatus', day(x, '2026-12-01', 'first'), db);
    await put('dayStatus', day(y, '2026-12-01', 'second'), db);
    // X wins (the newest note) but absorbs Y's newer `complete` stamp, so the merged winner must be written.
    await put('dayStatus', day(x, '2026-12-01', 'third'), db);
    // A corrupt winner (as from a buggy client): its `note` fails the schema, so nothing in the group changes.
    await db.dayStatus.update(x, { note: 5 as unknown as string });
    const outbox = await db.outbox.count();
    expect(await dedupeTable(db, 'dayStatus')).toBe(0);
    const rows = await db.dayStatus.toArray();
    expect(rows.filter((r) => !r.deleted)).toHaveLength(2);
    expect(await db.outbox.count()).toBe(outbox);
  });

  it('does nothing for a table without duplicates', async () => {
    await put('dayStatus', day(testId(), '2026-12-01'), db);
    expect(await dedupeTable(db, 'dayStatus')).toBe(0);
  });
});
