/**
 * The browser entry of the Playwright seeding helper (`e2e/support/seed.ts`). The helper bundles this file on demand
 * into an IIFE (global `castironSeed`) and serves it on a routed same-origin page, `/__e2e/seed.html`, the way
 * `e2e/db-perf.spec.ts` serves its page, so nothing here ships in the app bundle and the app CSP is unchanged.
 *
 * Seeding goes through the real import path (`importData`), so seeded rows are validated, merged and versioned
 * exactly like a user's import. Records get deterministic stamps: one fixed node id and one fixed time, so the same
 * input always produces the same envelopes.
 *
 * `importData` writes with `enqueue: true`, so seeding creates outbox rows only when `syncState.identity` is present
 * (none in a fresh signed-out context).
 *
 * Test-only. Never imported by production code.
 */
import type { Envelope, TableName } from '@castiron/core/schema';
import { initialClock, stamp, type StampInput } from '@castiron/core/sync';
import { openDb } from '../open.ts';
import { SYNCED_TABLES } from '../schema.ts';
import {
  EXPORT_FORMAT,
  EXPORT_VERSION,
  importData,
  type ExportFile,
  type ImportReport,
} from '../transfer.ts';

/** The node id of every seeded stamp: 16 lowercase hex digits, recognisable in an HLC. */
export const SEED_NODE_ID = 'e2e5eed000000001';

/** The wall-clock time of every seeded stamp (and the file's `exportedAt`). */
export const SEED_NOW_MS = Date.parse('2026-12-06T12:00:00.000Z');

/** Records to seed, per synced table, without envelopes (what a write takes). */
export type SeedRecords = { readonly [T in TableName]?: readonly StampInput<T>[] };

export interface SeedFileOptions {
  /** Default {@link SEED_NODE_ID}. */
  readonly nodeId?: string;
  /** Default {@link SEED_NOW_MS}. */
  readonly now?: number;
}

/**
 * Wraps the records in a Castiron export file with valid, deterministic stamps, in registry order. Throws on a key
 * that is not a synced table and on anything core `stamp` rejects (a malformed id or node id, an oversized record).
 */
export function buildSeedFile(records: SeedRecords, options: SeedFileOptions = {}): ExportFile {
  const { nodeId = SEED_NODE_ID, now = SEED_NOW_MS } = options;
  const known = new Set<string>(SYNCED_TABLES);
  for (const key of Object.keys(records)) {
    if (!known.has(key)) throw new Error(`seed: ${key} is not a synced table`);
  }
  let clock = initialClock(nodeId);
  const tables = {} as Record<TableName, Envelope[]>;
  for (const table of SYNCED_TABLES) {
    const stamped: Envelope[] = [];
    for (const input of records[table] ?? []) {
      const result = stamp(table, null, input, clock, nodeId, now);
      clock = result.clock;
      stamped.push(result.record);
    }
    tables[table] = stamped;
  }
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: new Date(now).toISOString(),
    app: { version: 'e2e-seed' },
    tables,
  };
}

/** Imports an export file (an object or its JSON text) into this origin's database and returns the report. */
export async function importFile(file: unknown): Promise<ImportReport> {
  const db = await openDb();
  return importData(file, db);
}

/** {@link buildSeedFile}, then {@link importFile}. */
export async function seedRecords(
  records: SeedRecords,
  options: SeedFileOptions = {},
): Promise<ImportReport> {
  return importFile(buildSeedFile(records, options));
}
