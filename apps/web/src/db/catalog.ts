/**
 * The catalog loader (ARCHITECTURE §3.2, §11): brings the `catalogFoods` and `catalogExercises` stores in line with
 * the data bundles the app was built with. Loaded lazily at idle by `catalogStatus.ts`, so B2's bundle schemas stay
 * out of the initial route; callers use `loadCatalog()`/`reloadCatalog()` from there, never {@link runCatalogLoad}.
 *
 * One load, under the Web Lock `castiron-catalog` so two tabs never load at once (unlocked when the API is missing):
 * 1. Fetch `/data/manifest.json` and validate it (`CatalogManifest`).
 * 2. Compare each stored bundle's SHA-256 (`meta.catalog.hashes`) with the manifest. Unchanged bundles are never
 *    fetched. Only `foods` and `exercises` live in IndexedDB; the crypto worker reads `words` and `blocklist` itself.
 * 3. Fetch every changed bundle, verify its SHA-256 against the manifest, parse it with B2's schema
 *    (`CatalogFoodsFile`, `CatalogExercisesFile`) and check its count. Any failure here writes nothing.
 * 4. Per changed bundle: bulk-put its rows in transactions of 2,000 (yielding at idle between them), then delete the
 *    rows whose keys are absent from the new bundle (B2's ETL can drop items). A failure stops before any delete.
 * 5. Swap `meta.catalog` last, in one transaction that also bumps `meta.tableVersions` of every store the load
 *    changed; after it commits, `{type: 'tables', tables}` goes out on `castiron-data`, so derived caches with a
 *    catalog input and the search worker recompute without waiting for a user write.
 *
 * A failed or invalid bundle leaves the previous catalog fully usable (an interrupted load may leave extra rows until
 * the next load, never a missing one) and logs `catalog/failed` with a reason code. Diary entries hold snapshots, so
 * nothing the user logged depends on a catalog row.
 */
import { CatalogExercisesFile, CatalogFoodsFile, CatalogManifest } from '@castiron/core/schema';
import { idle } from '../lib/idle.ts';
import { errorCode, log } from '../lib/log.ts';
import { bumpLocalStores, getMeta, setMeta, type CatalogMeta } from './meta.ts';
import { getDb } from './open.ts';
import type { CastironDb, LocalStoreName } from './schema.ts';

export const MANIFEST_URL = '/data/manifest.json';
/** Rows per write transaction (§3.2). */
export const CATALOG_CHUNK_SIZE = 2000;
export const CATALOG_LOCK = 'castiron-catalog';

/** What a load did: nothing to do, a new catalog swapped in, or the previous catalog kept. */
export type CatalogLoadResult = 'unchanged' | 'updated' | 'failed';

export interface CatalogLoadOptions {
  readonly db?: CastironDb;
  /** Fetches a same-origin URL. Default: the global `fetch`. */
  readonly fetch?: (url: string) => Promise<Response>;
  /** Rows per write transaction. Default {@link CATALOG_CHUNK_SIZE}. */
  readonly chunkSize?: number;
  /** Awaited between write transactions so the UI stays responsive. Default: the next idle period. */
  readonly pause?: () => Promise<void>;
  readonly now?: () => number;
}

/** The bundles stored in IndexedDB, keyed by their manifest name. */
export const CATALOG_BUNDLES = ['foods', 'exercises'] as const;
export type CatalogBundleName = (typeof CATALOG_BUNDLES)[number];

const STORE_OF: Readonly<Record<CatalogBundleName, LocalStoreName>> = {
  foods: 'catalogFoods',
  exercises: 'catalogExercises',
};

/** A validated bundle: its rows and their primary keys, in bundle order. */
interface ParsedBundle {
  readonly name: CatalogBundleName;
  readonly sha256: string;
  readonly rows: readonly object[];
  readonly keys: readonly string[];
}

/** A load step failed. `reason` is a code; `bundle` names the bundle when there is one. */
export class CatalogLoadError extends Error {
  readonly reason: string;
  readonly bundle: CatalogBundleName | null;
  readonly status: number | null;

  constructor(
    reason: string,
    bundle: CatalogBundleName | null = null,
    status: number | null = null,
  ) {
    super(reason);
    this.name = 'CatalogLoadError';
    this.reason = reason;
    this.bundle = bundle;
    this.status = status;
  }
}

function parseBundle(name: CatalogBundleName, json: unknown): Omit<ParsedBundle, 'sha256'> | null {
  if (name === 'foods') {
    const parsed = CatalogFoodsFile.safeParse(json);
    if (!parsed.success) return null;
    return { name, rows: parsed.data.foods, keys: parsed.data.foods.map((f) => f.key) };
  }
  const parsed = CatalogExercisesFile.safeParse(json);
  if (!parsed.success) return null;
  return { name, rows: parsed.data.exercises, keys: parsed.data.exercises.map((e) => e.id) };
}

async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  let hex = '';
  for (const byte of digest) hex += byte.toString(16).padStart(2, '0');
  return hex;
}

async function fetchOk(
  fetchFn: (url: string) => Promise<Response>,
  url: string,
  bundle: CatalogBundleName | null,
): Promise<Response> {
  let response: Response;
  try {
    response = await fetchFn(url);
  } catch {
    throw new CatalogLoadError('fetch', bundle);
  }
  if (!response.ok) throw new CatalogLoadError('fetch', bundle, response.status);
  return response;
}

async function fetchManifest(
  fetchFn: (url: string) => Promise<Response>,
): Promise<CatalogManifest> {
  const response = await fetchOk(fetchFn, MANIFEST_URL, null);
  let json: unknown;
  try {
    json = await response.json();
  } catch {
    throw new CatalogLoadError('manifest.json');
  }
  const parsed = CatalogManifest.safeParse(json);
  if (!parsed.success) throw new CatalogLoadError('manifest.invalid');
  return parsed.data;
}

/** Fetches, hash-checks and validates one bundle. Throws {@link CatalogLoadError}; writes nothing. */
async function fetchBundle(
  fetchFn: (url: string) => Promise<Response>,
  manifest: CatalogManifest,
  name: CatalogBundleName,
): Promise<ParsedBundle> {
  const entry = manifest[name];
  const response = await fetchOk(fetchFn, entry.url, name);
  const bytes = await response.arrayBuffer();
  if ((await sha256Hex(bytes)) !== entry.sha256) throw new CatalogLoadError('bundle.hash', name);
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new CatalogLoadError('bundle.json', name);
  }
  const parsed = parseBundle(name, json);
  if (parsed === null) throw new CatalogLoadError('bundle.invalid', name);
  if (parsed.rows.length !== entry.count) throw new CatalogLoadError('bundle.count', name);
  return { ...parsed, sha256: entry.sha256 };
}

/** Writes one validated bundle in chunks, then deletes the rows its release dropped. Returns how many it deleted. */
async function writeBundle(
  db: CastironDb,
  bundle: ParsedBundle,
  chunkSize: number,
  pause: () => Promise<void>,
): Promise<number> {
  const store = STORE_OF[bundle.name];
  const table = db.table<object, string>(store);
  for (let i = 0; i < bundle.rows.length; i += chunkSize) {
    const chunk = bundle.rows.slice(i, i + chunkSize);
    await db.transaction('rw', store, () => table.bulkPut(chunk));
    await pause();
  }
  // Only after every row is in: an interrupted load may leave extra rows, never a missing one.
  const keep = new Set(bundle.keys);
  const stored = await table.toCollection().primaryKeys();
  const absent = stored.filter((key) => !keep.has(key));
  for (let i = 0; i < absent.length; i += chunkSize) {
    const chunk = absent.slice(i, i + chunkSize);
    await db.transaction('rw', store, () => table.bulkDelete(chunk));
  }
  return absent.length;
}

function changedBundles(
  manifest: CatalogManifest,
  current: CatalogMeta | null,
): CatalogBundleName[] {
  return CATALOG_BUNDLES.filter((name) => current?.hashes[name] !== manifest[name].sha256);
}

async function loadUnlocked(options: CatalogLoadOptions): Promise<CatalogLoadResult> {
  const db = options.db ?? getDb();
  const fetchFn = options.fetch ?? ((url: string) => fetch(url));
  const chunkSize = Math.max(1, options.chunkSize ?? CATALOG_CHUNK_SIZE);
  const pause = options.pause ?? (() => idle({ timeout: 1000 }));
  const now = options.now ?? Date.now;
  const started = now();

  const manifest = await fetchManifest(fetchFn);
  const current = (await getMeta(db, 'catalog')) ?? null;
  const changed = changedBundles(manifest, current);
  const sameRelease =
    current !== null &&
    current.release === manifest.upc.release &&
    current.source === manifest.source;
  if (changed.length === 0 && sameRelease) {
    log('info', 'catalog', 'unchanged', { release: manifest.upc.release });
    return 'unchanged';
  }

  // Validate every changed bundle before writing any, so an invalid one leaves everything as it was.
  const bundles: ParsedBundle[] = [];
  for (const name of changed) bundles.push(await fetchBundle(fetchFn, manifest, name));

  const counts: Record<string, number> = {};
  let deleted = 0;
  for (const bundle of bundles) {
    try {
      deleted += await writeBundle(db, bundle, chunkSize, pause);
    } catch (err) {
      log('error', 'catalog', 'failed', {
        reason: 'write',
        bundle: bundle.name,
        error: errorCode(err),
      });
      return 'failed';
    }
    counts[bundle.name] = bundle.rows.length;
  }

  const hashes: Record<string, string> = {};
  for (const name of CATALOG_BUNDLES) hashes[name] = manifest[name].sha256;
  const next: CatalogMeta = {
    source: manifest.source,
    release: manifest.upc.release,
    hashes,
    loadedAt: now(),
  };
  const stores = bundles.map((bundle) => STORE_OF[bundle.name]);
  await db.transaction('rw', 'meta', async () => {
    await setMeta(db, 'catalog', next);
    await bumpLocalStores(db, stores);
  });
  log('info', 'catalog', 'updated', {
    validated: bundles.length,
    ...counts,
    deleted,
    release: manifest.upc.release,
    ms: now() - started,
  });
  return 'updated';
}

/**
 * Runs one catalog load now. Never rejects: a failure is logged as `catalog/failed` (with `reason` and `bundle`
 * codes) and resolves `'failed'`, keeping the previous catalog.
 */
export async function runCatalogLoad(options: CatalogLoadOptions = {}): Promise<CatalogLoadResult> {
  const run = async (): Promise<CatalogLoadResult> => {
    try {
      return await loadUnlocked(options);
    } catch (err) {
      if (err instanceof CatalogLoadError) {
        log('warn', 'catalog', 'failed', {
          reason: err.reason,
          bundle: err.bundle,
          status: err.status,
        });
      } else {
        log('error', 'catalog', 'failed', { reason: 'unexpected', error: errorCode(err) });
      }
      return 'failed';
    }
  };
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  if (typeof locks?.request !== 'function') return run();
  try {
    return await locks.request(CATALOG_LOCK, run);
  } catch (err) {
    log('error', 'catalog', 'failed', { reason: 'lock', error: errorCode(err) });
    return 'failed';
  }
}
