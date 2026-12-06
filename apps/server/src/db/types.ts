/**
 * The tiny async storage adapter from ADR-0004 §2. No ORM. All SQL uses positional `?` parameters and
 * only SQL that runs on both Cloudflare D1 and current SQLite.
 */

export interface Statement {
  sql: string;
  params?: unknown[];
}

export interface BatchResult {
  /** Rows written by this statement (0 or 1 for the conditional upserts in the sync protocol). */
  changes: number;
  /** Rows returned by the statement (`SELECT` or `... RETURNING`), else an empty array. */
  rows: unknown[];
}

export interface Db {
  all<T>(sql: string, params?: unknown[]): Promise<T[]>;
  first<T>(sql: string, params?: unknown[]): Promise<T | null>;
  run(sql: string, params?: unknown[]): Promise<{ changes: number }>;
  /** Runs all statements atomically, in order. Either every statement applies or none does. */
  batch(stmts: Statement[]): Promise<BatchResult[]>;
}
