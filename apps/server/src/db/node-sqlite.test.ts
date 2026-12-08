import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

  it.skipIf(process.platform === 'win32')(
    'creates missing database files and tightens existing ones to mode 0600 on POSIX even under umask 0002',
    async () => {
      const dir = mkdtempSync(join(tmpdir(), 'castiron-sqlite-mode-'));
      const prevUmask = process.umask(0o002);
      try {
        // 1. Missing database file under umask 0002 -> 0600 on main db, -wal, and -shm.
        const freshPath = join(dir, 'fresh.sqlite');
        const freshDb = createNodeSqliteDb(freshPath);
        try {
          await freshDb.run('CREATE TABLE t (x INTEGER)');
          await freshDb.run('INSERT INTO t (x) VALUES (1)');
          expect(statSync(freshPath).mode & 0o777).toBe(0o600);
          if (existsSync(`${freshPath}-wal`)) {
            expect(statSync(`${freshPath}-wal`).mode & 0o777).toBe(0o600);
          }
          if (existsSync(`${freshPath}-shm`)) {
            expect(statSync(`${freshPath}-shm`).mode & 0o777).toBe(0o600);
          }
        } finally {
          freshDb.close();
        }

        // 2. Pre-existing 0644 database file under umask 0002 -> tightened to 0600 with data intact.
        const legacyPath = join(dir, 'legacy.sqlite');
        const seedDb = createNodeSqliteDb(legacyPath);
        await seedDb.run('CREATE TABLE notes (v TEXT)');
        await seedDb.run('INSERT INTO notes (v) VALUES (?)', ['kept']);
        seedDb.close();

        // Simulate an older install that left 0644 permissions on disk.
        const { chmodSync } = await import('node:fs');
        chmodSync(legacyPath, 0o644);
        writeFileSync(`${legacyPath}-wal`, '', { mode: 0o644 });
        chmodSync(`${legacyPath}-wal`, 0o644);
        expect(statSync(legacyPath).mode & 0o777).toBe(0o644);

        const reopened = createNodeSqliteDb(legacyPath);
        try {
          expect(statSync(legacyPath).mode & 0o777).toBe(0o600);
          if (existsSync(`${legacyPath}-wal`)) {
            expect(statSync(`${legacyPath}-wal`).mode & 0o777).toBe(0o600);
          }
          expect(await reopened.first<{ v: string }>('SELECT v FROM notes')).toEqual({ v: 'kept' });
        } finally {
          reopened.close();
        }

        // 3. `:memory:` never creates a literal `:memory:` file on disk.
        const memDb = createNodeSqliteDb(':memory:');
        memDb.close();
        expect(existsSync(':memory:')).toBe(false);
      } finally {
        process.umask(prevUmask);
        rmSync(dir, { recursive: true, force: true });
      }
    },
  );
});
