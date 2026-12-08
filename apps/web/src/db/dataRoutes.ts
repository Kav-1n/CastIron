/**
 * Request routing rules of the service worker (ARCHITECTURE §12), kept pure so they are unit tested: `sw.ts` is a
 * build entry that coverage excludes. Imported by `sw.ts` only; no Dexie, no DOM.
 *
 * Lives under `db/` because it describes how the data bundles under `/data` are cached (ADR-0006), which B4a owns.
 */

/** Prefix of the per-release UPC shard caches. */
export const UPC_CACHE_PREFIX = 'upc-';

/** Most UPC shards kept per release (ExpirationPlugin `maxEntries`). */
export const UPC_CACHE_MAX_ENTRIES = 200;

/** The cache that holds the UPC shards of one release, for example `upc-2026-10-29`. */
export function upcCacheName(release: string): string {
  return `${UPC_CACHE_PREFIX}${release}`;
}

/**
 * Navigations never answered with the app shell: the API (`/api` and `/api/*`) and the reference data
 * files under `/data/` (exact `/data`, with or without a query string, is the Export & Import SPA route).
 */
export const NAVIGATION_DENYLIST: readonly RegExp[] = [/^\/api(\/|$)/, /^\/data\//];

/** Whether a navigation to this path gets the precached `/index.html`. */
export function isNavigationAllowed(pathname: string): boolean {
  return !NAVIGATION_DENYLIST.some((re) => re.test(pathname));
}

/** Requests the service worker must leave to the network: every cross-origin request and `/api/*`. */
export function isUntouched(url: URL, origin: string): boolean {
  return url.origin !== origin || /^\/api(\/|$)/.test(url.pathname);
}

/** A same-origin UPC shard of the build's release: `/data/upc/<release>/<file>.json`. */
export function isUpcShardRequest(url: URL, origin: string, release: string): boolean {
  if (isUntouched(url, origin)) return false;
  const prefix = `/data/upc/${release}/`;
  if (!url.pathname.startsWith(prefix)) return false;
  const file = url.pathname.slice(prefix.length);
  return /^[A-Za-z0-9._-]+\.json$/.test(file);
}

/** The `upc-*` caches that belong to another release and are deleted on `activate`. */
export function staleUpcCaches(names: readonly string[], release: string): string[] {
  const keep = upcCacheName(release);
  return names.filter((name) => name.startsWith(UPC_CACHE_PREFIX) && name !== keep);
}
