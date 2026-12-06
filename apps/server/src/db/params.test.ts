// Fix round 2 X1: every statement numbers its parameters densely (`?1`..`?N`, each used) and binds exactly N
// values, so D1, which counts parameters by the highest index, never depends on holes. The builders are
// checked here directly; every statement the DB-backed suites execute is also checked at run time by
// `denseChecked` (src/test/backends.ts).
import { describe, expect, it } from 'vitest';
import { prepareSession, sessionInsert } from '../auth/session.ts';
import { NO_HOOKS } from '../context.ts';
import { PULL_ROWS, PULL_USER } from '../sync/pull.ts';
import {
  FRESH_CONFLICTS,
  GUARD_PROBE,
  LAST_RECORD_BATCH,
  QUOTA_DELTA,
  REPLAY_CONFLICTS,
  S0_RESERVE,
  SI_UPSERT,
} from '../sync/push.ts';
import {
  bound,
  clearUsernameLimits,
  deleteAccountBatch,
  denseMax,
  insertUserIfRoom,
  loginCondition,
  loginKeys,
  paramIndexes,
  passphraseChangeBatch,
  recoverFinishBatch,
  recoverStartBatch,
  recoveryKitBatch,
  recoveryTokenCondition,
  resetBatch,
  revokeSessionBatch,
} from './queries.ts';
import { denseChecked } from '../test/backends.ts';
import type { Db, Statement } from './types.ts';

const actor = { userId: 'u1', sessionId: 's1', now: 1_000 };
const snap = { userId: 'u1', hash: 'h', dekGen: 1 };
const keys = { salt: 'salt', kdf: 'kdf', authHash: 'a', wrappedDekPw: 'w' };
const recovery = { recoveryHash: 'r', wrappedDekRec: 'wr' };

function expectDense({ sql, params = [] }: Statement): void {
  const max = denseMax(sql);
  expect([...paramIndexes(sql)].sort((a, b) => a - b)).toEqual(
    Array.from({ length: max }, (_, i) => i + 1),
  );
  expect(params).toHaveLength(max);
}

describe('dense parameter numbering (B3 fix round 2 X1)', () => {
  it.each([
    ['S0_RESERVE', S0_RESERVE],
    ['SI_UPSERT', SI_UPSERT],
    ['LAST_RECORD_BATCH', LAST_RECORD_BATCH],
    ['QUOTA_DELTA', QUOTA_DELTA],
    ['GUARD_PROBE', GUARD_PROBE],
    ['FRESH_CONFLICTS', FRESH_CONFLICTS],
    ['REPLAY_CONFLICTS', REPLAY_CONFLICTS],
    ['PULL_USER', PULL_USER],
    ['PULL_ROWS', PULL_ROWS],
  ])('%s numbers its parameters densely', (_name, sql) => {
    expect(denseMax(sql)).toBeGreaterThan(0);
    expect(paramIndexes(sql).size).toBe(denseMax(sql));
  });

  it('every account and session builder binds exactly ?1..?N', async () => {
    const prepared = await prepareSession(NO_HOOKS);
    const statements: Statement[] = [
      insertUserIfRoom(
        {
          id: 'u1',
          username: 'name',
          salt: 'salt',
          kdf: 'kdf',
          authHash: 'a',
          recoveryHash: 'r',
          wrappedDekPw: 'w',
          wrappedDekRec: 'wr',
          now: 1,
        },
        500,
      ),
      clearUsernameLimits('u1', 'user:k', 'lock:k'),
      loginKeys(snap),
      sessionInsert(prepared, 'u1', 'Phone', 1).statement,
      sessionInsert(prepared, 'u1', 'Phone', 1, loginCondition(snap)).statement,
      sessionInsert(prepared, 'u1', 'Phone', 1, recoveryTokenCondition('u1', 't', 1)).statement,
      ...recoverStartBatch(snap, 't', 2),
      ...recoverFinishBatch('u1', 't', 1, { ...keys, ...recovery }, { sql: 'SELECT 1' }),
      ...passphraseChangeBatch(actor, 'old', keys),
      ...recoveryKitBatch(actor, 'a', recovery),
      ...resetBatch(actor, 1, { ...keys, ...recovery }),
      ...deleteAccountBatch(actor, 'a', 'user:k', 'lock:k'),
      ...revokeSessionBatch(actor, 's2'),
    ];
    for (const statement of statements) expectDense(statement);
  });

  it('bound and denseMax reject holes, unnumbered parameters and missing values', () => {
    expect(bound('SELECT ?1, ?2', ['a', 'b', 'c'])).toEqual({
      sql: 'SELECT ?1, ?2',
      params: ['a', 'b'],
    });
    expect(() => bound('SELECT ?1, ?3', ['a', 'b', 'c'])).toThrow(/skips a parameter number/);
    expect(() => bound('SELECT ?2', ['a', 'b'])).toThrow(/skips a parameter number/);
    expect(() => bound('SELECT ?1, ?2', ['a'])).toThrow(/uses \?2/);
    expect(() => denseMax('SELECT ?')).toThrow(/unnumbered/);
    expect(() => denseMax('SELECT ?1, ?')).toThrow(/unnumbered/);
    expect(denseMax('SELECT 1')).toBe(0);
    expect(denseMax('SELECT ?1, ?1, ?2')).toBe(2);
  });

  it('bound and denseMax reject ?0 and leading zeros (fix round 3 #4)', () => {
    expect(() => denseMax('SELECT ?0')).toThrow(/\?0 or a leading zero/);
    expect(() => denseMax('SELECT ?0, ?1')).toThrow(/\?0 or a leading zero/);
    expect(() => denseMax('SELECT ?01')).toThrow(/\?0 or a leading zero/);
    expect(() => denseMax('SELECT ?01, ?2')).toThrow(/\?0 or a leading zero/);
    expect(() => denseMax('SELECT ?1, ?02')).toThrow(/\?0 or a leading zero/);
    expect(() => bound('SELECT ?0', ['a'])).toThrow(/\?0 or a leading zero/);
    expect(() => bound('SELECT ?01, ?2', ['a', 'b'])).toThrow(/\?0 or a leading zero/);
    const ten = Array.from({ length: 10 }, (_, i) => `?${String(i + 1)}`).join(', ');
    expect(denseMax(`SELECT ${ten}`)).toBe(10);
    expect(
      denseMax(
        'SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?20, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19',
      ),
    ).toBe(20);
  });

  it('the test backends refuse a gapped or mis-bound statement before it reaches the database', async () => {
    const reached: string[] = [];
    const record = (sql: string): void => {
      reached.push(sql);
    };
    const inner: Db = {
      all: (sql) => {
        record(sql);
        return Promise.resolve([]);
      },
      first: (sql) => {
        record(sql);
        return Promise.resolve(null);
      },
      run: (sql) => {
        record(sql);
        return Promise.resolve({ changes: 0 });
      },
      batch: (stmts) => {
        for (const s of stmts) record(s.sql);
        return Promise.resolve([]);
      },
    };
    const db = denseChecked(inner);
    expect(() => db.first('SELECT ?1, ?3', ['a', 'b', 'c'])).toThrow(/skips/);
    expect(() => db.all('SELECT ?1', ['a', 'b'])).toThrow(/1 parameters but 2 are bound/);
    expect(() => db.run('SELECT ?1, ?2', ['a'])).toThrow(/2 parameters but 1 are bound/);
    expect(() => db.batch([{ sql: 'SELECT 1' }, { sql: 'SELECT ?2', params: ['a', 'b'] }])).toThrow(
      /skips/,
    );
    expect(reached).toEqual([]);
    await db.first('SELECT ?1, ?1, ?2', ['a', 'b']);
    expect(reached).toEqual(['SELECT ?1, ?1, ?2']);
  });
});
