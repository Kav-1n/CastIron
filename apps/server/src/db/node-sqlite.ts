import { chmodSync, closeSync, openSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { BatchResult, Db, Statement } from './types.ts';

export interface NodeSqliteDb extends Db {
  close(): void;
}

// node:sqlite binds null | number | bigint | string | Uint8Array. Callers pass `unknown[]` to stay
// portable with D1, which accepts the same primitive set, so the cast below is the single narrowing point.
type SqlValue = null | number | bigint | string | Uint8Array;
const bind = (params: unknown[] | undefined): SqlValue[] => (params ?? []) as SqlValue[];

/**
 * Ensures a file-backed SQLite database on POSIX is created and kept mode `0600` regardless of the
 * process umask (SQLite copies the main database file's mode onto `-wal` and `-shm`). Never touches
 * `:memory:` or Windows paths.
 */
function ensurePrivateDbMode(path: string): void {
  if (process.platform === 'win32' || path === ':memory:' || path === '') return;
  const fd = openSync(path, 'a', 0o600);
  closeSync(fd);
  chmodSync(path, 0o600);
  for (const suffix of ['-wal', '-shm']) {
    try {
      chmodSync(`${path}${suffix}`, 0o600);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
}

/**
 * Adapter over the built-in `node:sqlite` (`DatabaseSync`). `path` is a file path or `:memory:`.
 * Foreign keys are always on; file databases use WAL, mode `0600` on POSIX, and a busy timeout so
 * concurrent readers do not block.
 */
export function createNodeSqliteDb(path: string): NodeSqliteDb {
  ensurePrivateDbMode(path);
  const sqlite = new DatabaseSync(path);
  sqlite.exec('PRAGMA foreign_keys = ON');
  sqlite.exec('PRAGMA busy_timeout = 5000');
  if (path !== ':memory:') sqlite.exec('PRAGMA journal_mode = WAL');

  const totalChanges = (): number =>
    Number((sqlite.prepare('SELECT total_changes() AS n').get() as { n: number | bigint }).n);

  const execOne = (stmt: Statement): BatchResult => {
    const prepared = sqlite.prepare(stmt.sql);
    const params = bind(stmt.params);
    if (prepared.columns().length === 0) {
      return { changes: Number(prepared.run(...params).changes), rows: [] };
    }
    const before = totalChanges();
    const rows = prepared.all(...params);
    return { changes: totalChanges() - before, rows };
  };

  // Methods return promises to match D1, but the underlying calls are synchronous, so no other task can
  // interleave inside a single method (the event loop is the serialisation point). A synchronous throw
  // becomes a rejected promise, as it would with D1.
  const settle = <T>(work: () => T): Promise<T> =>
    new Promise<T>((resolve) => {
      resolve(work());
    });

  return {
    all<T>(sql: string, params?: unknown[]): Promise<T[]> {
      return settle(() => sqlite.prepare(sql).all(...bind(params)) as T[]);
    },
    first<T>(sql: string, params?: unknown[]): Promise<T | null> {
      return settle(() => (sqlite.prepare(sql).get(...bind(params)) as T | undefined) ?? null);
    },
    run(sql: string, params?: unknown[]): Promise<{ changes: number }> {
      return settle(() => ({ changes: Number(sqlite.prepare(sql).run(...bind(params)).changes) }));
    },
    batch(stmts: Statement[]): Promise<BatchResult[]> {
      return settle(() => {
        sqlite.exec('BEGIN IMMEDIATE');
        try {
          const results = stmts.map(execOne);
          sqlite.exec('COMMIT');
          return results;
        } catch (error) {
          sqlite.exec('ROLLBACK');
          throw error;
        }
      });
    },
    close() {
      sqlite.close();
    },
  };
}
