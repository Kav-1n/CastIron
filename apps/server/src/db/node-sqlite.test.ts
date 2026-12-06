import { afterEach, describe, expect, it } from 'vitest';
import { createNodeSqliteDb, type NodeSqliteDb } from './node-sqlite.ts';

let db: NodeSqliteDb | undefined;
const open = (): NodeSqliteDb => (db = createNodeSqliteDb(':memory:'));
afterEach(() => {
  db?.close();
  db = undefined;
});

const SCHEMA = [
  'CREATE TABLE parents (id INTEGER PRIMARY KEY)',
  'CREATE TABLE items (id INTEGER PRIMARY KEY, parent_id INTEGER REFERENCES parents(id), name TEXT NOT NULL UNIQUE, seq INTEGER NOT NULL DEFAULT 0)',
];

async function setup(): Promise<NodeSqliteDb> {
  const d = open();
  for (const sql of SCHEMA) await d.run(sql);
  return d;
}

describe('node:sqlite adapter', () => {
  it('runs all / first / run with positional parameters', async () => {
    const d = await setup();
    expect(await d.run('INSERT INTO parents (id) VALUES (?)', [1])).toEqual({ changes: 1 });
    await d.run('INSERT INTO items (parent_id, name) VALUES (?, ?)', [1, 'a']);
    await d.run('INSERT INTO items (parent_id, name) VALUES (?, ?)', [1, 'b']);
    expect(await d.all<{ name: string }>('SELECT name FROM items ORDER BY name')).toEqual([
      { name: 'a' },
      { name: 'b' },
    ]);
    expect(await d.first<{ name: string }>('SELECT name FROM items WHERE name = ?', ['b'])).toEqual(
      { name: 'b' },
    );
    expect(await d.first('SELECT name FROM items WHERE name = ?', ['zzz'])).toBeNull();
    expect(await d.run('UPDATE items SET seq = seq + 1')).toEqual({ changes: 2 });
  });

  it('enforces foreign keys (PRAGMA foreign_keys = ON)', async () => {
    const d = await setup();
    await expect(
      d.run('INSERT INTO items (parent_id, name) VALUES (?, ?)', [999, 'orphan']),
    ).rejects.toThrow(/FOREIGN KEY/i);
  });

  it('batch applies every statement and reports per-statement changes and rows', async () => {
    const d = await setup();
    const results = await d.batch([
      { sql: 'INSERT INTO parents (id) VALUES (?)', params: [1] },
      { sql: 'INSERT INTO items (parent_id, name) VALUES (?, ?)', params: [1, 'a'] },
      // Conditional upsert shape used by the sync protocol: applies only while seq still matches.
      { sql: 'UPDATE items SET seq = ? WHERE name = ? AND seq = ?', params: [5, 'a', 0] },
      { sql: 'UPDATE items SET seq = ? WHERE name = ? AND seq = ?', params: [9, 'a', 0] },
      {
        sql: 'INSERT INTO items (parent_id, name) VALUES (?, ?) RETURNING id, name',
        params: [1, 'b'],
      },
      { sql: 'SELECT name, seq FROM items ORDER BY name' },
    ]);
    expect(results.map((r) => r.changes)).toEqual([1, 1, 1, 0, 1, 0]);
    expect(results[4]?.rows).toEqual([{ id: 2, name: 'b' }]);
    expect(results[5]?.rows).toEqual([
      { name: 'a', seq: 5 },
      { name: 'b', seq: 0 },
    ]);
  });

  it('batch is atomic: a failing statement rolls back the earlier ones', async () => {
    const d = await setup();
    await d.run('INSERT INTO parents (id) VALUES (?)', [1]);
    await expect(
      d.batch([
        { sql: 'INSERT INTO items (parent_id, name) VALUES (?, ?)', params: [1, 'a'] },
        { sql: 'INSERT INTO items (parent_id, name) VALUES (?, ?)', params: [1, 'b'] },
        { sql: 'INSERT INTO items (parent_id, name) VALUES (?, ?)', params: [1, 'a'] }, // UNIQUE violation
      ]),
    ).rejects.toThrow(/UNIQUE/i);
    expect(await d.all('SELECT * FROM items')).toEqual([]);
    // The connection is usable afterwards (no dangling transaction).
    const ok = await d.batch([
      { sql: 'INSERT INTO items (parent_id, name) VALUES (?, ?)', params: [1, 'c'] },
    ]);
    expect(ok[0]?.changes).toBe(1);
  });

  it('batch rolls back on a foreign key violation', async () => {
    const d = await setup();
    await expect(
      d.batch([
        { sql: 'INSERT INTO parents (id) VALUES (?)', params: [7] },
        { sql: 'INSERT INTO items (parent_id, name) VALUES (?, ?)', params: [404, 'x'] },
      ]),
    ).rejects.toThrow(/FOREIGN KEY/i);
    expect(await d.all('SELECT * FROM parents')).toEqual([]);
  });

  it('an empty batch is a no-op', async () => {
    const d = await setup();
    expect(await d.batch([])).toEqual([]);
  });
});
