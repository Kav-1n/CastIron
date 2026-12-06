/**
 * Logical-key dedupe (ARCHITECTURE §4.10). `dayStatus` (key `day`) and `exercisePrefs` (key `exerciseId`) allow
 * one live record per key, but two offline devices can each create one. After every pull and import, the sync
 * engine asks this module which records to fold together. It is pure: it returns the writes as data and the write
 * path applies them.
 */
import { TABLES, type Envelope, type TableName } from '../schema/index.ts';
import { canonicalJson } from './canonical.ts';
import { merge } from './merge.ts';

/** One logical key held by more than one live record, and how to resolve it. */
export interface DedupeGroup {
  /** The canonical JSON of the shared key value, for example `"2026-12-06"` with its quotes. */
  readonly key: string;
  /**
   * The winning record (max `hlc`, ties to the larger id) after absorbing every loser's units through `merge`.
   * Store it with `putMerged` when `changed` is true; it is not stamped.
   */
  readonly winner: Envelope;
  /** True when absorbing the losers changed the winner, so it must be written. */
  readonly changed: boolean;
  /** The losers, ordered by id. Delete each with a normal stamp (`{id, deleted: true}`). */
  readonly losers: readonly Envelope[];
}

function byWinOrder(a: Envelope, b: Envelope): number {
  if (a.hlc !== b.hlc) return a.hlc > b.hlc ? -1 : 1;
  return a.id > b.id ? -1 : a.id < b.id ? 1 : 0;
}

/**
 * Finds the logical keys of a table held by more than one live record and resolves each deterministically (§4.10):
 * the max `hlc` wins, a tie goes to the larger id, and the winner absorbs each loser (whose id is rewritten first,
 * so its units keep their HLCs). The result doesn't depend on the order of `records`, and is ordered by key.
 *
 * `records` are a table's stored records with distinct ids; tombstones are ignored. Returns `[]` for a table
 * without a logical key. A group with a record from a newer client (`v` above the table's version) is left alone
 * until the app updates, because its losers can't be stamped.
 */
export function dedupeLogicalKeys(table: TableName, records: readonly Envelope[]): DedupeGroup[] {
  const def = TABLES[table];
  const keyField = def.logicalKey;
  if (keyField === null) return [];
  const byKey = new Map<string, Envelope[]>();
  for (const record of records) {
    if (record.deleted || !Object.hasOwn(record, keyField)) continue;
    const key = canonicalJson(record[keyField]);
    const group = byKey.get(key);
    if (group === undefined) byKey.set(key, [record]);
    else group.push(record);
  }
  const result: DedupeGroup[] = [];
  for (const [key, group] of byKey) {
    if (group.length < 2 || group.some((r) => r.v > def.version)) continue;
    const [first, ...rest] = [...group].sort(byWinOrder);
    if (first === undefined) continue;
    let winner = first;
    for (const loser of rest) winner = merge(table, winner, { ...loser, id: first.id });
    result.push({
      key,
      winner,
      changed: canonicalJson(winner) !== canonicalJson(first),
      losers: rest.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
    });
  }
  return result.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}
