import { describe, expect, it } from 'vitest';
import { createD1Db, type D1Like, type D1PreparedLike, type D1ResultLike } from './d1.ts';

/** Records calls and returns canned results, mimicking the D1 binding surface. */
function fakeD1() {
  const calls: { sql: string; params: unknown[] }[] = [];
  const batches: { sql: string; params: unknown[] }[][] = [];
  const makePrepared = (sql: string, params: unknown[] = []): D1PreparedLike => {
    const result = (): D1ResultLike => ({
      results: sql.startsWith('SELECT') ? [{ n: 1 }] : [],
      meta: { changes: sql.startsWith('SELECT') ? 0 : 2 },
    });
    const self: D1PreparedLike & { sql: string; params: unknown[] } = {
      sql,
      params,
      bind: (...values) => makePrepared(sql, values),
      all: () => {
        calls.push({ sql, params });
        return Promise.resolve(result());
      },
      first: () => {
        calls.push({ sql, params });
        return Promise.resolve(sql.includes('missing') ? null : { n: 1 });
      },
      run: () => {
        calls.push({ sql, params });
        return Promise.resolve(result());
      },
    };
    return self;
  };
  const d1: D1Like = {
    prepare: (sql) => makePrepared(sql),
    batch: (statements) => {
      const recorded = statements.map((s) => {
        const p = s as unknown as { sql: string; params: unknown[] };
        return { sql: p.sql, params: p.params };
      });
      batches.push(recorded);
      return Promise.resolve(
        recorded.map((r) => ({
          results: r.sql.startsWith('SELECT') ? [{ n: 1 }] : [],
          meta: { changes: r.sql.startsWith('SELECT') ? 0 : 1 },
        })),
      );
    },
  };
  return { d1, calls, batches };
}

describe('D1 adapter', () => {
  it('maps all / first / run onto prepared statements with bound params', async () => {
    const { d1, calls } = fakeD1();
    const db = createD1Db(d1);
    expect(await db.all('SELECT n FROM t WHERE id = ?', [3])).toEqual([{ n: 1 }]);
    expect(await db.first('SELECT n FROM t')).toEqual({ n: 1 });
    expect(await db.first('SELECT missing')).toBeNull();
    expect(await db.run('UPDATE t SET n = ?', [1])).toEqual({ changes: 2 });
    expect(calls[0]).toEqual({ sql: 'SELECT n FROM t WHERE id = ?', params: [3] });
    expect(calls[3]).toEqual({ sql: 'UPDATE t SET n = ?', params: [1] });
  });

  it('batch hands every statement to D1.batch in order and maps the results', async () => {
    const { d1, batches } = fakeD1();
    const db = createD1Db(d1);
    const out = await db.batch([
      { sql: 'INSERT INTO t VALUES (?)', params: [1] },
      { sql: 'SELECT n FROM t' },
    ]);
    expect(batches).toHaveLength(1);
    expect(batches[0]?.map((s) => s.sql)).toEqual(['INSERT INTO t VALUES (?)', 'SELECT n FROM t']);
    expect(batches[0]?.[0]?.params).toEqual([1]);
    expect(out).toEqual([
      { changes: 1, rows: [] },
      { changes: 0, rows: [{ n: 1 }] },
    ]);
  });

  it('an empty batch does not call D1', async () => {
    const { d1, batches } = fakeD1();
    expect(await createD1Db(d1).batch([])).toEqual([]);
    expect(batches).toHaveLength(0);
  });

  it('tolerates missing results / changes in D1 metadata', async () => {
    const bare: D1Like = {
      prepare: () => {
        const p: D1PreparedLike = {
          bind: () => p,
          all: () => Promise.resolve({ meta: {} }),
          first: () => Promise.resolve(undefined),
          run: () => Promise.resolve({ meta: {} }),
        };
        return p;
      },
      batch: () => Promise.resolve([{ meta: {} }]),
    };
    const db = createD1Db(bare);
    expect(await db.all('SELECT 1')).toEqual([]);
    expect(await db.first('SELECT 1')).toBeNull();
    expect(await db.run('UPDATE t SET a = 1')).toEqual({ changes: 0 });
    expect(await db.batch([{ sql: 'UPDATE t SET a = 1' }])).toEqual([{ changes: 0, rows: [] }]);
  });
});
