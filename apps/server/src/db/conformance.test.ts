// The storage adapter conformance suite (ARCHITECTURE §14, Server row): the same tests against node:sqlite and
// Cloudflare's local D1. Proves ARCHITECTURE §19 #1 (the §9.3 SQL runs as written on both) and #2 (a failing
// statement rolls back the whole batch).
import { describe, expect, it } from 'vitest';
import { LIMITS } from '@castiron/core/sync';
import { insertUserIfRoom, resetBatch } from './queries.ts';
import { migrate } from './migrate.ts';
import { loadMigrations, MIGRATIONS_DIR } from './migrations-fs.ts';
import type { Db } from './types.ts';
import {
  FRESH_CONFLICTS,
  LAST_RECORD_BATCH,
  QUOTA_DELTA,
  REPLAY_CONFLICTS,
  S0_RESERVE,
  SI_UPSERT,
} from '../sync/push.ts';
import { PULL_ROWS } from '../sync/pull.ts';
import { BACKENDS, useDb } from '../test/backends.ts';

const T = 1_700_000_000_000;
const HOUR = 3_600_000;

/** The session every user gets: valid for an hour around `T`, so the push guards pass. */
const sessionOf = (userId: string): string => `sess-${userId}`;

async function addUser(db: Db, id: string, username = id): Promise<void> {
  const insert = insertUserIfRoom(
    {
      id,
      username,
      salt: 's',
      kdf: '{}',
      authHash: 'a',
      recoveryHash: 'r',
      wrappedDekPw: 'w',
      wrappedDekRec: 'w',
      now: T,
    },
    1000,
  );
  expect((await db.batch([insert]))[0]?.changes).toBe(1);
  await db.run(
    `INSERT INTO sessions (id, user_id, token_hash, device_name, created_at, last_used_at, expires_at,
       absolute_expires_at) VALUES (?1, ?2, ?3, 'd', ?4, ?4, ?5, ?5)`,
    [sessionOf(id), id, `token-${id}`, T - HOUR, T + HOUR],
  );
}

/**
 * The §9.3 push batch for `changes` = [id, baseSeq, blob], exactly as push.ts builds it: key generation 1 (a
 * new user's) and the user's valid session, unless overridden.
 */
function pushBatch(
  userId: string,
  batchId: string,
  changes: [string, number, string][],
  { gen = 1, sid = sessionOf(userId) }: { gen?: number; sid?: string } = {},
) {
  const n = changes.length;
  const meta = JSON.stringify(changes.map(([id, base, blob]) => [id, base, blob.length]));
  return [
    { sql: S0_RESERVE, params: [userId, n, meta, T, gen, sid] },
    ...changes.map(([id, base, blob], i) => ({
      sql: SI_UPSERT,
      params: [userId, id, n - 1 - i, 0, blob, blob.length, T, base, gen, sid],
    })),
    { sql: LAST_RECORD_BATCH, params: [userId, batchId, 'hash', n, T, gen, sid] },
  ];
}

describe.each(BACKENDS)('storage adapter conformance (%s)', (backend) => {
  const db = useDb(backend);

  it('all / first / run with numbered and repeated parameters', async () => {
    await addUser(db(), 'u1');
    expect(await db().first('SELECT ?1 AS a, ?1 AS b, ?2 AS c', ['x', 2])).toEqual({
      a: 'x',
      b: 'x',
      c: 2,
    });
    expect(await db().first('SELECT id FROM users WHERE id = ?1', ['nobody'])).toBeNull();
    expect(await db().all('SELECT id, username FROM users')).toEqual([
      { id: 'u1', username: 'u1' },
    ]);
    expect(await db().run('UPDATE users SET seq = seq + ?2 WHERE id = ?1', ['u1', 5])).toEqual({
      changes: 1,
    });
    expect(await db().run('UPDATE users SET seq = 0 WHERE id = ?1', ['nobody'])).toEqual({
      changes: 0,
    });
  });

  it('[§19 #1] UPDATE … RETURNING inside batch() returns the new row and its change count', async () => {
    await addUser(db(), 'u1');
    const results = await db().batch([
      { sql: 'UPDATE users SET seq = seq + ?2 WHERE id = ?1 RETURNING seq', params: ['u1', 3] },
      { sql: 'UPDATE users SET seq = seq + ?2 WHERE id = ?1 RETURNING seq', params: ['u1', 4] },
      { sql: 'SELECT seq FROM users WHERE id = ?1', params: ['u1'] },
    ]);
    expect(results.map((r) => r.rows)).toEqual([[{ seq: 3 }], [{ seq: 7 }], [{ seq: 7 }]]);
    expect(results.map((r) => r.changes)).toEqual([1, 1, 0]);
  });

  it('[§19 #1] json_each over a bound JSON parameter, as the §9.3 quota delta uses it', async () => {
    await addUser(db(), 'u1');
    expect(
      await db().all("SELECT json_extract(value, '$[0]') AS id FROM json_each(?1) ORDER BY id", [
        JSON.stringify([
          ['b', 0, 9],
          ['a', 0, 9],
        ]),
      ]),
    ).toEqual([{ id: 'a' }, { id: 'b' }]);
    await db().batch(pushBatch('u1', 'b1', [['r1', 0, 'x'.repeat(100)]]));
    // A new record adds its size; an update against the current seq adds the difference; a stale base adds 0.
    const delta = await db().first<{ delta: number }>(QUOTA_DELTA, [
      'u1',
      JSON.stringify([
        ['r2', 0, 50],
        ['r1', 1, 130],
        ['r1-stale', 7, 999],
      ]),
    ]);
    expect(delta).toEqual({ delta: 50 + 30 });
  });

  it('[§19 #1] the §9.3 push batch runs as written: S0 reserves, upsert WHERE applies or skips, Last records', async () => {
    await addUser(db(), 'u1');
    const first = await db().batch(
      pushBatch('u1', 'b1', [
        ['r1', 0, 'aaaa'],
        ['r2', 0, 'bbbbbb'],
      ]),
    );
    expect(first[0]?.rows).toEqual([{ seq: 2 }]);
    expect(first.slice(1, 3).map((r) => r.changes)).toEqual([1, 1]);
    expect(await db().all(PULL_ROWS, ['u1', 0, 0, sessionOf('u1'), T])).toEqual([
      { id: 'r1', seq: 1, deleted: 0, blob: 'aaaa', total: 2 },
      { id: 'r2', seq: 2, deleted: 0, blob: 'bbbbbb', total: 2 },
    ]);

    // r1 against its current seq applies (upsert WHERE true), r2 with a stale base does not (upsert WHERE false,
    // changes 0) and the new r3 applies.
    const second = await db().batch(
      pushBatch('u1', 'b2', [
        ['r1', 1, 'cc'],
        ['r2', 1, 'dd'],
        ['r3', 0, 'ee'],
      ]),
    );
    expect(second[0]?.rows).toEqual([{ seq: 5 }]);
    expect(second.slice(1, 4).map((r) => r.changes)).toEqual([1, 0, 1]);
    // baseSeq 0 on an existing record: the INSERT…SELECT's WHERE passes, the conflict's WHERE does not.
    const third = await db().batch(pushBatch('u1', 'b3', [['r3', 0, 'ff']]));
    expect(third[1]?.changes).toBe(0);

    const users = await db().first('SELECT seq, bytes_used FROM users WHERE id = ?1', ['u1']);
    // 4 + 6, then r1 4→2 and r3 +2 (r2 unchanged), then nothing: S0 counts only rows that will apply.
    expect(users).toEqual({ seq: 6, bytes_used: 10 - 2 + 2 });
    expect(await db().all('SELECT id, seq, blob FROM records ORDER BY seq')).toEqual([
      { id: 'r2', seq: 2, blob: 'bbbbbb' },
      { id: 'r1', seq: 3, blob: 'cc' },
      { id: 'r3', seq: 5, blob: 'ee' },
    ]);

    const stored = await db().all<{ batch_id: string; result: string }>(
      'SELECT batch_id, result FROM push_batches ORDER BY batch_id',
    );
    const parsed = stored.map((row) => {
      const result = JSON.parse(row.result) as { hi: number; n: number; applied: unknown };
      // json_group_array keeps its JSON subtype on some SQLite builds and not on others.
      const applied: unknown =
        typeof result.applied === 'string' ? JSON.parse(result.applied) : result.applied;
      return { batch: row.batch_id, hi: result.hi, n: result.n, applied };
    });
    expect(parsed).toEqual([
      {
        batch: 'b1',
        hi: 2,
        n: 2,
        applied: [
          ['r1', 1],
          ['r2', 2],
        ],
      },
      {
        batch: 'b2',
        hi: 5,
        n: 3,
        applied: expect.arrayContaining([
          ['r1', 3],
          ['r3', 5],
        ]) as unknown,
      },
      { batch: 'b3', hi: 6, n: 1, applied: [] },
    ]);
  });

  it('[§19 #2] a failing statement in batch() rolls back every statement of the batch', async () => {
    await addUser(db(), 'u1');
    await expect(
      db().batch([
        { sql: 'UPDATE users SET seq = 100 WHERE id = ?1', params: ['u1'] },
        {
          sql: `INSERT INTO push_batches (user_id, batch_id, request_hash, result, created_at)
                VALUES (?1, 'b1', 'h', '{}', 1)`,
          params: ['u1'],
        },
        {
          sql: `INSERT INTO push_batches (user_id, batch_id, request_hash, result, created_at)
                VALUES (?1, 'b1', 'h', '{}', 2)`,
          params: ['u1'],
        },
      ]),
    ).rejects.toThrow(/UNIQUE constraint failed: push_batches/);
    expect(await db().first('SELECT seq FROM users WHERE id = ?1', ['u1'])).toEqual({ seq: 0 });
    expect(await db().all('SELECT * FROM push_batches')).toEqual([]);
  });

  it('[§19 #2] a whole push batch rolls back when its Last statement fails (duplicate batch id)', async () => {
    await addUser(db(), 'u1');
    await db().batch(pushBatch('u1', 'b1', [['r1', 0, 'aaaa']]));
    await expect(db().batch(pushBatch('u1', 'b1', [['r2', 0, 'bbbb']]))).rejects.toThrow(
      /UNIQUE constraint failed: push_batches/,
    );
    expect(await db().first('SELECT seq, bytes_used FROM users')).toEqual({
      seq: 1,
      bytes_used: 4,
    });
    expect(await db().all('SELECT id FROM records')).toEqual([{ id: 'r1' }]);
  });

  it('the conditional user insert respects the cap inside the same statement', async () => {
    await addUser(db(), 'u1');
    const insert = insertUserIfRoom(
      {
        id: 'u2',
        username: 'u2',
        salt: 's',
        kdf: '{}',
        authHash: 'a',
        recoveryHash: 'r',
        wrappedDekPw: 'w',
        wrappedDekRec: 'w',
        now: T,
      },
      1,
    );
    expect((await db().batch([insert]))[0]?.changes).toBe(0);
  });

  it('deleting a user cascades to records, sessions, push batches and recovery tokens', async () => {
    await addUser(db(), 'u1');
    await addUser(db(), 'u2');
    await db().batch(pushBatch('u1', 'b1', [['r1', 0, 'aaaa']]));
    await db().batch(pushBatch('u2', 'b1', [['r1', 0, 'aaaa']]));
    await db().run(
      `INSERT INTO sessions (id, user_id, token_hash, device_name, created_at, last_used_at, expires_at,
         absolute_expires_at) VALUES ('s1', 'u1', 't1', 'd', 1, 1, 2, 2)`,
    );
    await db().run(
      "INSERT INTO recovery_tokens (token_hash, user_id, expires_at) VALUES ('t', 'u1', 1)",
    );
    await db().run("DELETE FROM users WHERE id = 'u1'");
    for (const table of ['records', 'push_batches', 'sessions', 'recovery_tokens']) {
      expect(await db().all(`SELECT user_id FROM ${table} WHERE user_id = 'u1'`), table).toEqual(
        [],
      );
    }
    expect(await db().all('SELECT user_id FROM records')).toEqual([{ user_id: 'u2' }]);
  });

  it('migrations are recorded and never re-applied', async () => {
    expect(await migrate(db(), loadMigrations(MIGRATIONS_DIR))).toEqual([]);
    expect(await db().all('SELECT name FROM d1_migrations')).toEqual([{ name: '0001_init.sql' }]);
  });

  it('[F3] every push statement is guarded: a wrong key generation or a dead session writes nothing', async () => {
    await addUser(db(), 'u1');
    await db().batch(pushBatch('u1', 'b0', [['r0', 0, 'zz']]));
    const before = await db().first('SELECT seq, bytes_used FROM users WHERE id = ?1', ['u1']);
    for (const [label, opts] of [
      ['stale key generation', { gen: 2 }],
      ['unknown session', { sid: 'nope' }],
      ['another user’s session', { sid: sessionOf('u2') }],
    ] as const) {
      if (label === 'another user’s session') await addUser(db(), 'u2');
      const results = await db().batch(pushBatch('u1', `b-${label}`, [['r1', 0, 'aaaa']], opts));
      expect(results[0]?.rows, label).toEqual([]);
      expect(
        results.map((r) => r.changes),
        label,
      ).toEqual([0, 0, 0]);
    }
    await db().run('UPDATE sessions SET expires_at = ?2 WHERE id = ?1', [sessionOf('u1'), T]);
    const expired = await db().batch(pushBatch('u1', 'b-expired', [['r1', 0, 'aaaa']]));
    expect(expired.map((r) => r.changes)).toEqual([0, 0, 0]);
    expect(await db().first('SELECT seq, bytes_used FROM users WHERE id = ?1', ['u1'])).toEqual(
      before,
    );
    expect(await db().all('SELECT id FROM records')).toEqual([{ id: 'r0' }]);
    expect(await db().all('SELECT batch_id FROM push_batches')).toEqual([{ batch_id: 'b0' }]);
  });

  it('[F1] PULL_ROWS reads nothing for a cursor ahead of the account or a purged cursor without full mode', async () => {
    await addUser(db(), 'u1');
    await db().batch(
      pushBatch('u1', 'b1', [
        ['r1', 0, 'aa'],
        ['r2', 0, 'bb'],
        ['r3', 0, 'cc'],
      ]),
    );
    await db().run('UPDATE users SET min_valid_seq = 2 WHERE id = ?1', ['u1']);
    const ids = async (since: number, full: number) =>
      (await db().all<{ id: string }>(PULL_ROWS, ['u1', since, full, sessionOf('u1'), T])).map(
        (r) => r.id,
      );
    expect(await ids(4, 0)).toEqual([]);
    expect(await ids(4, 1)).toEqual([]);
    expect(await ids(1, 0)).toEqual([]);
    expect(await ids(1, 1)).toEqual(['r2', 'r3']);
    expect(await ids(0, 0)).toEqual(['r1', 'r2', 'r3']);
    expect(await ids(2, 0)).toEqual(['r3']);
    expect(await ids(3, 0)).toEqual([]);
    // [M1] Only while the pulling session is valid at the given time.
    expect(await db().all(PULL_ROWS, ['u1', 0, 0, sessionOf('u1'), T + HOUR])).toEqual([]);
    expect(await db().all(PULL_ROWS, ['u1', 0, 0, 'nope', T])).toEqual([]);
  });

  it('[F5] FRESH_CONFLICTS carries blobs only while the running size is within one pull page', async () => {
    await addUser(db(), 'u1');
    const insert = (id: string, seq: number, size: number) =>
      db().run(
        `INSERT INTO records (user_id, id, seq, deleted, blob, size, updated_at)
         VALUES ('u1', ?1, ?2, 0, ?3, ?4, 1)`,
        [id, seq, `blob-${id}`, size],
      );
    const budget = LIMITS.pullPageBytes;
    await insert('a', 1, budget - 100);
    await insert('b', 2, 100);
    await insert('c', 3, 1);
    await insert('d', 4, 0);
    await db().run('UPDATE users SET seq = 4 WHERE id = ?1', ['u1']);
    // Request order, not seq order, decides; a missing id costs nothing and is absent. n = 0: every row is
    // below the (empty) reserved range, so every row is a conflict.
    const conflicts = (sid: string, gen: number, at: number) =>
      db().all<{ id: string; seq: number; blob: string | null }>(FRESH_CONFLICTS, [
        'u1',
        JSON.stringify(['b', 'missing', 'a', 'c', 'd']),
        0,
        gen,
        sid,
        at,
      ]);
    const rows = await conflicts(sessionOf('u1'), 1, T);
    expect(rows.map((r) => [r.id, r.seq, r.blob])).toEqual([
      ['b', 2, 'blob-b'],
      ['a', 1, 'blob-a'],
      ['c', 3, null],
      ['d', 4, null],
    ]);
    // [M2] The read is guarded like the batch it ends: another key generation, an unknown session or an
    // expired one reads nothing.
    expect(await conflicts(sessionOf('u1'), 2, T)).toEqual([]);
    expect(await conflicts('nope', 1, T)).toEqual([]);
    expect(await conflicts(sessionOf('u1'), 1, T + HOUR)).toEqual([]);
  });

  it('[M2] FRESH_CONFLICTS inside the push batch returns exactly the ids that did not apply', async () => {
    await addUser(db(), 'u1');
    await db().batch(pushBatch('u1', 'b1', [['r1', 0, 'aaaa']]));
    const batch = pushBatch('u1', 'b2', [
      ['r1', 0, 'stale'],
      ['r2', 0, 'new'],
      ['r3', 9, 'missing'],
    ]);
    const results = await db().batch([
      ...batch,
      {
        sql: FRESH_CONFLICTS,
        params: ['u1', JSON.stringify(['r1', 'r2', 'r3']), 3, 1, sessionOf('u1'), T],
      },
    ]);
    expect(results.slice(1, 4).map((r) => r.changes)).toEqual([0, 1, 0]);
    expect(results[5]?.rows).toEqual([{ id: 'r1', seq: 1, deleted: 0, blob: 'aaaa' }]);
  });

  it('[M2] REPLAY_CONFLICTS reads the current rows of the stored batch’s conflicts, only for its hash', async () => {
    await addUser(db(), 'u1');
    await db().batch(pushBatch('u1', 'b1', [['r1', 0, 'aaaa']]));
    await db().batch(
      pushBatch('u1', 'b2', [
        ['r1', 0, 'stale'],
        ['r2', 0, 'new'],
      ]),
    );
    // r1 changes after b2: a replay of b2 carries r1 as it is now.
    await db().batch(pushBatch('u1', 'b3', [['r1', 1, 'later']]));
    const replay = (hash: string, gen: number, sid: string, at: number) =>
      db().all(REPLAY_CONFLICTS, ['u1', JSON.stringify(['r1', 'r2']), 'b2', hash, gen, sid, at]);
    expect(await replay('hash', 1, sessionOf('u1'), T)).toEqual([
      { id: 'r1', seq: 4, deleted: 0, blob: 'later' },
    ]);
    expect(await replay('other', 1, sessionOf('u1'), T)).toEqual([]);
    expect(await replay('hash', 2, sessionOf('u1'), T)).toEqual([]);
    expect(await replay('hash', 1, 'nope', T)).toEqual([]);
    expect(await replay('hash', 1, sessionOf('u1'), T + HOUR)).toEqual([]);
  });

  it('[F1] reset keeps min_valid_seq ≤ seq: both become seq + 1', async () => {
    await addUser(db(), 'u1');
    await db().batch(
      pushBatch('u1', 'b1', [
        ['r1', 0, 'aa'],
        ['r2', 0, 'bb'],
      ]),
    );
    const results = await db().batch(
      resetBatch({ userId: 'u1', sessionId: sessionOf('u1'), now: T }, 1, {
        salt: 's2',
        kdf: '{}',
        authHash: 'a2',
        wrappedDekPw: 'w2',
        recoveryHash: 'r2',
        wrappedDekRec: 'w2',
      }),
    );
    expect(results[4]?.rows).toEqual([{ dek_gen: 2 }]);
    const user = await db().first<{ seq: number; min_valid_seq: number; bytes_used: number }>(
      'SELECT seq, min_valid_seq, bytes_used FROM users WHERE id = ?1',
      ['u1'],
    );
    expect(user).toEqual({ seq: 3, min_valid_seq: 3, bytes_used: 0 });
    expect(user !== null && user.min_valid_seq <= user.seq).toBe(true);
    expect(await db().all('SELECT id FROM records')).toEqual([]);
    expect(await db().all('SELECT batch_id FROM push_batches')).toEqual([]);
  });
});
