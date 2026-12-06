// Test-only: the two storage backends every SQL-touching suite runs against (ARCHITECTURE §14, Server row).
// - node:sqlite: a fresh in-memory database per test.
// - d1: Cloudflare's local D1 (workerd + Miniflare) through wrangler's getPlatformProxy, with no persistence and
//   no remote bindings, so it needs no Cloudflare login. One instance per test file, emptied between tests.
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import { createD1Db, type D1Like } from '../db/d1.ts';
import { migrate } from '../db/migrate.ts';
import { loadMigrations, MIGRATIONS_DIR } from '../db/migrations-fs.ts';
import { createNodeSqliteDb, type NodeSqliteDb } from '../db/node-sqlite.ts';
import { denseMax } from '../db/queries.ts';
import type { Db } from '../db/types.ts';

export type BackendName = 'node:sqlite' | 'd1';
export const BACKENDS: readonly BackendName[] = ['node:sqlite', 'd1'];

const D1_TEST_CONFIG = resolve(import.meta.dirname, '../../test/wrangler.d1-test.jsonc');
const MIGRATIONS = loadMigrations(MIGRATIONS_DIR);
/** Children first, so the deletes work whether or not foreign keys are enforced. */
const TABLES = ['records', 'push_batches', 'sessions', 'recovery_tokens', 'rate_limits', 'users'];

/** Opens a raw, unmigrated database on a backend. Returns it with its disposer. */
export async function openRaw(
  name: BackendName,
): Promise<{ db: Db; dispose: () => Promise<void> }> {
  if (name === 'node:sqlite') {
    const db: NodeSqliteDb = createNodeSqliteDb(':memory:');
    return {
      db,
      dispose: () => {
        db.close();
        return Promise.resolve();
      },
    };
  }
  const proxy = await getPlatformProxy<{ DB: D1Like }>({
    configPath: D1_TEST_CONFIG,
    persist: false,
    remoteBindings: false,
  });
  return { db: createD1Db(proxy.env.DB), dispose: () => proxy.dispose() };
}

/** Throws unless `sql` numbers its parameters densely and `params` binds exactly that many (fix round 2 X1). */
function checkStatement(sql: string, params: readonly unknown[] = []): void {
  const max = denseMax(sql);
  if (params.length !== max) {
    throw new Error(
      `SQL uses ${String(max)} parameters but ${String(params.length)} are bound: ${sql}`,
    );
  }
}

/**
 * `db`, checking every statement before it runs (fix round 2 X1): dense `?1`..`?N` numbering and exactly N
 * bound values. Every suite that uses {@link useDb} thereby checks all the SQL it executes, on both backends,
 * including the unexported statements (session lookup, rate limits, replay reads, the daily job).
 */
export function denseChecked(db: Db): Db {
  return {
    all: (sql, params) => {
      checkStatement(sql, params);
      return db.all(sql, params);
    },
    first: (sql, params) => {
      checkStatement(sql, params);
      return db.first(sql, params);
    },
    run: (sql, params) => {
      checkStatement(sql, params);
      return db.run(sql, params);
    },
    batch: (stmts) => {
      for (const { sql, params } of stmts) checkStatement(sql, params);
      return db.batch(stmts);
    },
  };
}

/**
 * Registers hooks that give each test an empty, migrated database on `name`, wrapped in {@link denseChecked}. Call inside a `describe`;
 * read the database with the returned getter inside tests.
 */
export function useDb(name: BackendName): () => Db {
  let current: Db | undefined;
  let shared: { db: Db; dispose: () => Promise<void> } | undefined;
  let perTest: (() => Promise<void>) | undefined;

  if (name === 'd1') {
    beforeAll(async () => {
      shared = await openRaw('d1');
      await migrate(shared.db, MIGRATIONS);
    });
    afterAll(async () => {
      await shared?.dispose();
    });
  }

  beforeEach(async () => {
    await perTest?.();
    perTest = undefined;
    if (shared !== undefined) {
      await shared.db.batch(TABLES.map((table) => ({ sql: `DELETE FROM ${table}` })));
      current = shared.db;
    } else {
      const opened = await openRaw('node:sqlite');
      await migrate(opened.db, MIGRATIONS);
      current = opened.db;
      perTest = opened.dispose;
    }
  });
  afterAll(async () => {
    await perTest?.();
  });

  return () => {
    if (current === undefined) throw new Error('useDb: no database outside a test');
    return denseChecked(current);
  };
}
