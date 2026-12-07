import { SINGLETON_IDS, type TableRecord } from '@castiron/core/schema';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CastironDb } from '../db/schema.ts';
import { freshDb, resetDatabase, testId } from '../db/test/helpers.ts';
import { dropLocalCheckIns } from './merge.ts';

/** `dropLocalCheckIns` reads only primary keys, so a minimal row is enough here. */
function checkIn(id: string): TableRecord<'checkIns'> {
  return { id } as unknown as TableRecord<'checkIns'>;
}

describe('sync/merge dropLocalCheckIns', () => {
  let db: CastironDb;

  beforeEach(async () => {
    db = await freshDb();
  });

  afterEach(async () => {
    await resetDatabase();
  });

  it('does nothing when the account has no targets', async () => {
    await db.checkIns.put(checkIn(testId()));
    expect(await dropLocalCheckIns({ db })).toBe(0);
    expect(await db.checkIns.count()).toBe(1);
  });

  it('does nothing when the targets seq is not a server seq', async () => {
    await db.recordSeq.put({ id: SINGLETON_IDS.targets, table: 'targets', seq: 0 });
    await db.checkIns.put(checkIn(testId()));
    expect(await dropLocalCheckIns({ db })).toBe(0);
    expect(await db.checkIns.count()).toBe(1);
  });

  it('does nothing when there are no check-ins', async () => {
    await db.recordSeq.put({ id: SINGLETON_IDS.targets, table: 'targets', seq: 4 });
    expect(await dropLocalCheckIns({ db })).toBe(0);
  });

  it('does nothing when every check-in came from the server', async () => {
    const remote = testId();
    await db.recordSeq.put({ id: SINGLETON_IDS.targets, table: 'targets', seq: 4 });
    await db.recordSeq.put({ id: remote, table: 'checkIns', seq: 3 });
    await db.checkIns.put(checkIn(remote));
    expect(await dropLocalCheckIns({ db })).toBe(0);
    expect(await db.checkIns.count()).toBe(1);
  });

  it('hard-deletes the local check-ins and their outbox rows, keeping the server ones', async () => {
    const remote = testId();
    const localA = testId();
    const localB = testId();
    await db.recordSeq.put({ id: SINGLETON_IDS.targets, table: 'targets', seq: 4 });
    await db.recordSeq.put({ id: remote, table: 'checkIns', seq: 3 });
    await db.checkIns.bulkPut([checkIn(remote), checkIn(localA), checkIn(localB)]);
    await db.outbox.bulkPut([
      { id: localA, table: 'checkIns', rev: 1, queuedAt: 1 },
      { id: localB, table: 'checkIns', rev: 2, queuedAt: 1 },
    ]);

    expect(await dropLocalCheckIns({ db })).toBe(2);
    expect(await db.checkIns.toCollection().primaryKeys()).toEqual([remote]);
    expect(await db.outbox.count()).toBe(0);
  });
});
