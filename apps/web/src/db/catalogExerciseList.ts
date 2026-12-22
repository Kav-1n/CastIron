/**
 * The catalog exercise list for screens (ARCHITECTURE §11), read once per catalog version (PERF-K96d).
 *
 * The rows change only when a catalog load swaps `meta.catalog` (the loader writes the rows first, then swaps
 * `meta.catalog` last, §3.2), so the hook follows `meta.catalog` and never subscribes to the `catalogExercises`
 * store itself: the loader's commits to that store (and to `catalogFoods`) re-run no read, and after the swap every
 * screen that shows the list shares one read of the store. Before the first load (`meta.catalog` absent) the store
 * is read once per mount.
 */
import { useEffect, useState } from 'react';
import { errorCode, log } from '../lib/log.ts';
import { useLiveQuery } from 'dexie-react-hooks';
import { getMeta, type CatalogMeta } from './meta.ts';
import { getDb } from './open.ts';
import { listCatalogExercises } from './read/catalog.ts';
import type { CastironDb, CatalogExerciseRow } from './schema.ts';

/** The version of the stored catalog, or `null` before the first load. */
export function catalogVersionKey(catalog: CatalogMeta | null | undefined): string | null {
  if (catalog === null || catalog === undefined) return null;
  return JSON.stringify([catalog.source, catalog.release, catalog.hashes, catalog.loadedAt]);
}

interface SharedRead {
  readonly db: CastironDb;
  readonly key: string;
  readonly rows: Promise<readonly CatalogExerciseRow[]>;
}

/** The last read per catalog version (one entry: the list of the current version only). */
let shared: SharedRead | null = null;

/**
 * Every catalog exercise, read once per catalog version `key` and shared by every caller; `key` null (no catalog
 * swapped yet) reads the store each time. A failed read is not kept.
 */
export function readCatalogExerciseList(
  key: string | null,
  db: CastironDb = getDb(),
): Promise<readonly CatalogExerciseRow[]> {
  if (key === null) return listCatalogExercises(db);
  if (shared?.db === db && shared.key === key) return shared.rows;
  const entry: SharedRead = { db, key, rows: listCatalogExercises(db) };
  shared = entry;
  entry.rows.catch(() => {
    if (shared === entry) shared = null;
  });
  return entry.rows;
}

/** Every catalog exercise outside React (derived computes), from the read shared for the stored catalog version. */
export async function listCatalogExercisesShared(
  db: CastironDb = getDb(),
): Promise<readonly CatalogExerciseRow[]> {
  return readCatalogExerciseList(catalogVersionKey(await getMeta(db, 'catalog')), db);
}

/** Forgets the shared read. For tests. */
export function resetCatalogExerciseList(): void {
  shared = null;
}

/**
 * Every catalog exercise, live per catalog version: `undefined` until the first read lands, then the rows of the
 * latest version read (the previous version's rows stay until the next version's read lands).
 */
export function useCatalogExercises(): readonly CatalogExerciseRow[] | undefined {
  const catalog = useLiveQuery(async () => (await getMeta(getDb(), 'catalog')) ?? null, []);
  const key = catalog === undefined ? undefined : catalogVersionKey(catalog);
  const [rows, setRows] = useState<readonly CatalogExerciseRow[] | undefined>(undefined);
  const [failure, setFailure] = useState<{ error: unknown }>();
  useEffect(() => {
    if (key === undefined) return;
    let active = true;
    readCatalogExerciseList(key).then(
      (next) => {
        if (active) setRows(next);
      },
      (error: unknown) => {
        if (!active) return;
        log('error', 'catalog', 'exercises.read.failed', { error: errorCode(error) });
        setFailure({ error });
      },
    );
    return () => {
      active = false;
    };
  }, [key]);
  if (rows === undefined && failure) throw failure.error;
  return rows;
}
