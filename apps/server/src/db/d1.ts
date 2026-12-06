import type { BatchResult, Db, Statement } from './types.ts';

/**
 * The slice of Cloudflare's `D1Database` that the adapter uses. Declared structurally so this file compiles
 * under both the Node and the Workers type sets; `src/worker.typecheck.ts` proves the real `D1Database`
 * satisfies it.
 */
export interface D1Like {
  prepare(sql: string): D1PreparedLike;
  batch(statements: D1PreparedLike[]): Promise<D1ResultLike[]>;
}

export interface D1PreparedLike {
  bind(...values: unknown[]): D1PreparedLike;
  all(): Promise<D1ResultLike>;
  first(): Promise<unknown>;
  run(): Promise<D1ResultLike>;
}

export interface D1ResultLike {
  results?: unknown[];
  meta: { changes?: number };
}

/** Adapter over D1. `batch` uses `D1Database.batch()`, which is atomic. */
export function createD1Db(d1: D1Like): Db {
  const stmt = (sql: string, params: unknown[] | undefined): D1PreparedLike => {
    const prepared = d1.prepare(sql);
    return params && params.length > 0 ? prepared.bind(...params) : prepared;
  };

  return {
    async all<T>(sql: string, params?: unknown[]): Promise<T[]> {
      const result = await stmt(sql, params).all();
      return (result.results ?? []) as T[];
    },
    async first<T>(sql: string, params?: unknown[]): Promise<T | null> {
      return ((await stmt(sql, params).first()) as T | null) ?? null;
    },
    async run(sql: string, params?: unknown[]): Promise<{ changes: number }> {
      const result = await stmt(sql, params).run();
      return { changes: result.meta.changes ?? 0 };
    },
    async batch(stmts: Statement[]): Promise<BatchResult[]> {
      if (stmts.length === 0) return [];
      const results = await d1.batch(stmts.map((s) => stmt(s.sql, s.params)));
      return results.map((r) => ({ changes: r.meta.changes ?? 0, rows: r.results ?? [] }));
    },
  };
}
