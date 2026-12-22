/**
 * The catalog loader (ARCHITECTURE §3.2, §11): brings the `catalogFoods` and `catalogExercises` stores in line with
 * the data bundles the app was built with. Loaded lazily at idle by `catalogStatus.ts`, so B2's bundle schemas stay
 * out of the initial route; callers use `loadCatalog()`/`reloadCatalog()` from there, never {@link runCatalogLoad}.
 *
 * One load, under the Web Lock `castiron-catalog` so two tabs never load at once (unlocked when the API is missing):
 * 1. Fetch `/data/manifest.json` and validate it (`CatalogManifest`).
 * 2. Compare each stored bundle's SHA-256 (`meta.catalog.hashes`) with the manifest, and, on the first start after a
 *    load that wrote a bundle, its store's row count with the manifest's count (`meta.catalog.countsVerified` then
 *    records a match, and later starts skip the counts). Unchanged bundles are never fetched. Only `foods` and
 *    `exercises` live in IndexedDB; the crypto worker reads `words` and `blocklist` itself.
 * 3. Fetch every changed bundle, verify its SHA-256 against the manifest, parse it with B2's schema
 *    (`CatalogFoodsFile`, `CatalogExercisesFile`) and check its count. Any failure here writes nothing.
 * 4. Per changed bundle: bulk-put its rows in transactions of {@link CATALOG_CHUNK_SIZE} (yielding between them), then
 *    delete the rows whose keys are absent from the new bundle (B2's ETL can drop items), reading the stored keys in
 *    pages. A failure stops before any delete.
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
/**
 * Rows per write transaction, per bundle (§3.2). IndexedDB runs one origin's requests one after another, so a set the
 * user ticks while the first-boot load runs waits for the chunk ahead of it (PERF-K96c): 2,000 food rows held a tick
 * for about 100 ms on Chromium and 200 ms on WebKit, 400 hold it for a fifth of that. Each commit costs WebKit a few
 * milliseconds, so much smaller chunks would slow the load; on Chromium the catalog writes' relaxed durability
 * (`schema.ts`) removes the flush that made every commit cost about 20 ms. The exercises stay in one transaction: the
 * logger's live queries read that whole store again after every commit to it, and each re-read holds IndexedDB longer
 * than the write does.
 */
export const CATALOG_CHUNK_SIZE: Readonly<Record<CatalogBundleName, number>> = {
  foods: 400,
  exercises: 2000,
};
/**
 * Keys per read of the delete pass, as a multiple of the chunk size: a key is a few bytes and a row about a kilobyte,
 * so a page of keys holds IndexedDB no longer than a chunk write, and reading the whole store at once held a tick for
 * about 100 ms.
 */
const KEY_PAGE_CHUNKS = 8;
export const CATALOG_LOCK = 'castiron-catalog';

/** What a load did: nothing to do, a new catalog swapped in, or the previous catalog kept. */
export type CatalogLoadResult = 'unchanged' | 'updated' | 'failed';

export interface CatalogLoadOptions {
  /** Diagnostics verifies stored counts even after an earlier successful check. */
  readonly verifyCounts?: boolean;
  readonly db?: CastironDb;
  /** Fetches a same-origin URL. Default: the global `fetch`. */
  readonly fetch?: (url: string) => Promise<Response>;
  /** Rows per write transaction, for every bundle. Default: {@link CATALOG_CHUNK_SIZE} of the bundle. */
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
  // Only after every row is in: an interrupted load may leave extra rows, never a missing one. The stored keys are
  // read in pages, in key order, so no single read holds IndexedDB for the whole store either.
  const keep = new Set(bundle.keys);
  const absent: string[] = [];
  const keyPage = chunkSize * KEY_PAGE_CHUNKS;
  let after: string | null = null;
  for (;;) {
    const range = after === null ? table.orderBy(':id') : table.where(':id').above(after);
    const page: string[] = await range.limit(keyPage).primaryKeys();
    for (const key of page) if (!keep.has(key)) absent.push(key);
    const last = page.at(-1);
    if (last === undefined || page.length < keyPage) break;
    after = last;
  }
  for (let i = 0; i < absent.length; i += chunkSize) {
    const chunk = absent.slice(i, i + chunkSize);
    await db.transaction('rw', store, () => table.bulkDelete(chunk));
  }
  return absent.length;
}

/** Why a bundle reloads: its hash changed, or its store holds a different number of rows than the manifest says. */
type ReloadReason = 'hash' | 'count';

/**
 * The row count of each stored bundle whose hash matches the manifest (the others reload anyway), or `null` when the
 * counts were already verified after the last load and are not read again.
 */
type StoredCounts = Partial<Record<CatalogBundleName, number>> | null;

/**
 * Diagnostics counts every store. Startup skips unneeded counts. The catalog writes are relaxed (`schema.ts`), so a crash can
 * keep the `meta.catalog` swap and lose a chunk written before it; a count that differs from the manifest heals that
 * on the next start instead of at the next data release. Once a start found every count matching
 * (`countsVerified`), later starts skip the reads (41–55 ms on iphone-webkit with the full catalog, PERF-K96c) until
 * the next load that writes a bundle.
 */
async function storedCounts(
  db: CastironDb,
  manifest: CatalogManifest,
  current: CatalogMeta | null,
  verifyCounts = false,
): Promise<StoredCounts> {
  const counts: Partial<Record<CatalogBundleName, number>> = {};
  if (current === null && !verifyCounts) return counts;
  if (!verifyCounts && current?.countsVerified === true) return null;
  for (const name of CATALOG_BUNDLES) {
    if (verifyCounts || current?.hashes[name] === manifest[name].sha256) {
      counts[name] = await db.table(STORE_OF[name]).count();
    }
  }
  return counts;
}

function changedBundles(
  manifest: CatalogManifest,
  current: CatalogMeta | null,
  counts: StoredCounts,
): { readonly name: CatalogBundleName; readonly reason: ReloadReason }[] {
  const changed: { name: CatalogBundleName; reason: ReloadReason }[] = [];
  for (const name of CATALOG_BUNDLES) {
    if (current?.hashes[name] !== manifest[name].sha256) changed.push({ name, reason: 'hash' });
    else if (counts !== null && counts[name] !== manifest[name].count) {
      changed.push({ name, reason: 'count' });
    }
  }
  return changed;
}

async function loadUnlocked(options: CatalogLoadOptions): Promise<CatalogLoadResult> {
  const db = options.db ?? getDb();
  const fetchFn = options.fetch ?? ((url: string) => fetch(url));
  const pause = options.pause ?? (() => idle({ timeout: 1000 }));
  const now = options.now ?? Date.now;
  const started = now();

  const manifest = await fetchManifest(fetchFn);
  const current = (await getMeta(db, 'catalog')) ?? null;
  const stored = await storedCounts(db, manifest, current, options.verifyCounts);
  const changed = changedBundles(manifest, current, stored);
  const sameRelease =
    current !== null &&
    current.release === manifest.upc.release &&
    current.source === manifest.source;
  if (changed.length === 0 && sameRelease) {
    if (stored !== null && !current.countsVerified) {
      // Every count matched: record it so the next starts skip the reads. Default durability (`meta` is not a catalog
      // store, so `relaxedCatalogWrites` leaves it alone).
      await setMeta(db, 'catalog', { ...current, countsVerified: true });
    }
    log('info', 'catalog', 'unchanged', { release: manifest.upc.release });
    return 'unchanged';
  }

  // Validate every changed bundle before writing any, so an invalid one leaves everything as it was.
  const bundles: ParsedBundle[] = [];
  for (const { name } of changed) bundles.push(await fetchBundle(fetchFn, manifest, name));

  const counts: Record<string, number> = {};
  const reasons: Record<string, ReloadReason> = {};
  for (const { name, reason } of changed) reasons[`${name}Reason`] = reason;
  let deleted = 0;
  for (const bundle of bundles) {
    try {
      const chunkSize = Math.max(1, options.chunkSize ?? CATALOG_CHUNK_SIZE[bundle.name]);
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
    // A load that wrote a bundle leaves `countsVerified` out, so the next start reads the counts again. One that wrote
    // none (only the release changed) found every count matching this start, or had them verified before.
    ...(bundles.length === 0 ? { countsVerified: true } : {}),
  };
  const stores = bundles.map((bundle) => STORE_OF[bundle.name]);
  await db.transaction('rw', 'meta', async () => {
    await setMeta(db, 'catalog', next);
    await bumpLocalStores(db, stores);
  });
  log('info', 'catalog', 'updated', {
    validated: bundles.length,
    ...counts,
    ...reasons,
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
