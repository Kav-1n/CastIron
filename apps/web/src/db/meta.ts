/**
 * Typed `meta` store accessors (ARCHITECTURE §5.1). `meta` is local-only: nothing here stamps or enqueues.
 *
 * The functions that take a `db` run inside the caller's transaction when one is active (Dexie reuses it), so the
 * write path reads and writes the clock in the same transaction as the record.
 */
import Dexie, { type Transaction } from 'dexie';
import type { Hlc } from '@castiron/core/schema';
import { postData } from '../lib/broadcast.ts';
import type { CastironDb, LocalStoreName } from './schema.ts';

/** What the catalog loader last swapped in (§3.2, §11). */
export interface CatalogMeta {
  /** `manifest.source`: `full` or `fixtures`. */
  readonly source: string;
  /** The UPC release (`manifest.upc.release`), also the name suffix of the SW's `upc-<release>` cache. */
  readonly release: string;
  /** Bundle name (`foods`, `exercises`) → its SHA-256 from the manifest. */
  readonly hashes: Readonly<Record<string, string>>;
  readonly loadedAt: number;
  /**
   * True once an app start after this load found every stored bundle's row count equal to the manifest's, so later
   * starts skip the count reads until the next load that writes a bundle (which leaves it out). Absent before that.
   */
  readonly countsVerified?: boolean;
}

/** The running rest timer (§3.6), restored after a reload by B6. */
export interface RestTimerMeta {
  readonly workoutId: string;
  readonly exerciseKey: string;
  readonly startedAt: number;
  readonly endsAt: number;
  readonly durationSec: number;
  /** Seconds left when paused, or null while running. */
  readonly pausedRemainingSec: number | null;
}

/** A workout's dismissed suggested rows: slot key → the reserved set orders the user deleted (B6a). */
export type DismissedOrdersMap = Readonly<Record<string, readonly number[]>>;

/** The `meta` key prefix of {@link DismissedOrdersMap} rows (one row per workout). */
export const DISMISSED_ORDERS_PREFIX = 'training.dismissedOrders.';

/** `training.dismissedOrders.<workoutId>`. */
export type DismissedOrdersKey = `${typeof DISMISSED_ORDERS_PREFIX}${string}`;

export function dismissedOrdersMetaKey(workoutId: string): DismissedOrdersKey {
  return `${DISMISSED_ORDERS_PREFIX}${workoutId}`;
}

/** Every `meta` key and its value type (§5.1). */
export interface MetaValues {
  /** 16 lowercase hex digits, created once per install (§4.5). */
  nodeId: string;
  /** The device's HLC (§4.3). */
  clock: Hlc;
  /** A counter per table or store, bumped by every write transaction that changed it (§5.1, §6). */
  tableVersions: Readonly<Record<string, number>>;
  catalog: CatalogMeta | null;
  restTimer: RestTimerMeta | null;
  /** When housekeeping last finished (epoch ms). */
  housekeepingAt: number | null;
  /** `navigator.storage.persist()` result; null when the API is missing. */
  storagePersisted: boolean | null;
  /** The app version housekeeping last saw (for the `foreign` retry). */
  lastAppVersion: string | null;
  /** The active workout's dismissed suggested rows, device-local; the value is absent when none (§5.1). */
  [key: DismissedOrdersKey]: DismissedOrdersMap;
}

export type MetaKey = keyof MetaValues;

/** Reads one `meta` value, or `undefined` when unset. */
export async function getMeta<K extends MetaKey>(
  db: CastironDb,
  key: K,
): Promise<MetaValues[K] | undefined> {
  const row = await db.meta.get(key);
  return row === undefined ? undefined : (row.value as MetaValues[K]);
}

/** Writes one `meta` value. Use {@link bumpTableVersions} for `tableVersions`. */
export async function setMeta<K extends MetaKey>(
  db: CastironDb,
  key: K,
  value: MetaValues[K],
): Promise<void> {
  await db.meta.put({ key, value });
}

/** `meta.tableVersions`, `{}` when unset. */
export async function getTableVersions(db: CastironDb): Promise<Readonly<Record<string, number>>> {
  return (await getMeta(db, 'tableVersions')) ?? {};
}

/**
 * Bumps `meta.tableVersions` once for each name in `names`, inside the caller's read-write transaction (which must
 * include `meta`). Returns the new versions.
 */
export async function bumpTableVersions(
  db: CastironDb,
  names: Iterable<string>,
): Promise<Readonly<Record<string, number>>> {
  const versions = { ...(await getTableVersions(db)) };
  for (const name of new Set(names)) versions[name] = (versions[name] ?? 0) + 1;
  await setMeta(db, 'tableVersions', versions);
  return versions;
}

/**
 * Runs `fn` after the outermost transaction commits, or now when there is none. Effects of a nested call (for
 * example a `putMerged` inside B4b's pull transaction) must wait for the outer commit, and never run on abort.
 */
export function afterCommit(fn: () => void): void {
  let tx = Dexie.currentTransaction as Transaction | null;
  if (tx === null) {
    fn();
    return;
  }
  for (;;) {
    // Dexie's types say `parent?: Transaction`, but at runtime the root transaction has `parent: null`.
    const parent = tx.parent as Transaction | null | undefined;
    if (parent === undefined || parent === null) break;
    tx = parent;
  }
  tx.on('complete', fn);
}

/**
 * For local-only stores read by other contexts (`foodCache`, the catalog stores): bumps their version inside the
 * current read-write transaction (which must include `meta`) and posts `{type: 'tables'}` after it commits.
 */
export async function bumpLocalStores(
  db: CastironDb,
  stores: readonly LocalStoreName[],
): Promise<void> {
  if (stores.length === 0) return;
  await bumpTableVersions(db, stores);
  const tables = [...new Set(stores)];
  afterCommit(() => {
    postData({ type: 'tables', tables });
  });
}
