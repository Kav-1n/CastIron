import { chmodSync, closeSync, openSync, statSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { consoleLogger, type Logger } from '../log.ts';
import type { BatchResult, Db, Statement } from './types.ts';

export interface NodeSqliteDb extends Db {
  close(): void;
}

export interface NodeSqliteOptions {
  log?: Logger;
  /** Test seam for `chmodSync` on POSIX. */
  chmod?: (path: string, mode: number) => void;
}

// node:sqlite binds null | number | bigint | string | Uint8Array. Callers pass `unknown[]` to stay
// portable with D1, which accepts the same primitive set, so the cast below is the single narrowing point.
type SqlValue = null | number | bigint | string | Uint8Array;
const bind = (params: unknown[] | undefined): SqlValue[] => (params ?? []) as SqlValue[];

function readOctalMode(path: string): string | null {
  try {
    return (statSync(path).mode & 0o777).toString(8).padStart(4, '0');
  } catch {
    return null;
  }
}

/**
 * Ensures a file-backed SQLite database on POSIX is created and kept mode `0600` regardless of the
 * process umask (SQLite copies the main database file's mode onto `-wal` and `-shm`). If `chmod`
 * fails with `EPERM` or `EACCES` (for example when another user owns a writable database file), logs
 * one `db_mode_unchanged` warning with the octal mode and no path and continues; `openSync` errors
 * and any other `chmod` errors remain fatal. Never touches `:memory:` or Windows paths.
 */
function ensurePrivateDbMode(
  path: string,
  log: Logger,
  chmod: (target: string, mode: number) => void,
): void {
  if (process.platform === 'win32' || path === ':memory:' || path === '') return;
  const fd = openSync(path, 'a', 0o600);
  closeSync(fd);

  let unchangedCode: string | null = null;
  let unchangedTarget: string | null = null;
  for (const [index, target] of [path, `${path}-wal`, `${path}-shm`].entries()) {
    try {
      chmod(target, 0o600);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (index > 0 && code === 'ENOENT') continue;
      if (code === 'EPERM' || code === 'EACCES') {
        if (unchangedCode === null) {
          unchangedCode = code;
          unchangedTarget = target;
        }
        continue;
      }
      throw error;
    }
  }

  if (unchangedCode !== null && unchangedTarget !== null) {
    log({
      level: 'warn',
      event: 'db_mode_unchanged',
      mode: readOctalMode(unchangedTarget),
      code: unchangedCode,
    });
  }
}

/**
 * Adapter over the built-in `node:sqlite` (`DatabaseSync`). `path` is a file path or `:memory:`.
 * Foreign keys are always on; file databases use WAL, mode `0600` on POSIX, and a busy timeout so
 * concurrent readers do not block.
 */
export function createNodeSqliteDb(path: string, options?: NodeSqliteOptions): NodeSqliteDb {
  ensurePrivateDbMode(path, options?.log ?? consoleLogger, options?.chmod ?? chmodSync);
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
