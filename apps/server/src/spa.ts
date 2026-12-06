/**
 * What a request that matched no file and no API route gets (B3 fix round 2 M3). Shared by the Node static
 * handler and the Worker, which sees only these misses (`not_found_handling: "none"` in wrangler.jsonc), so
 * both entries answer the same way. No Node imports: the Worker bundles this file.
 *
 * - `/api`, `/api/` and `/api/*` belong to Hono and never reach this code.
 * - Under `/data` and `/assets` a miss is always a plain `404` (a missing UPC shard is a cache miss to the
 *   client, and a missing hashed chunk must not turn into HTML), whatever the request looks like.
 * - Anywhere else, a navigation gets the SPA shell; everything else gets the plain `404`.
 */

/** The API namespace: `/api` itself and everything below it. */
export const isApiPath = (pathname: string): boolean =>
  pathname === '/api' || pathname.startsWith('/api/');

/** Directories whose misses are never the shell: reference data and hashed build output. */
const FILE_ONLY_DIRS = ['/data', '/assets'];

const isUnder = (pathname: string, dir: string): boolean =>
  pathname === dir || pathname.startsWith(`${dir}/`);

/**
 * A browser navigation: `Sec-Fetch-Mode: navigate`, or (from a client that sends no Fetch Metadata) an
 * `Accept` that asks for HTML. A request that says it is `cors`, `no-cors` or `same-origin` is not one,
 * whatever its `Accept`.
 */
export function isNavigation(request: Request): boolean {
  const mode = request.headers.get('sec-fetch-mode');
  if (mode !== null) return mode === 'navigate';
  return (request.headers.get('accept') ?? '').includes('text/html');
}

/** True if the last path segment looks like a file name (`/nope.png`): a miss there is a 404, not the shell. */
const looksLikeFile = (pathname: string): boolean => /\.[^/]*$/.test(pathname);

/** Whether a request for `pathname` that matched no file gets the SPA shell. */
export function servesShell(request: Request, pathname: string): boolean {
  if (request.method !== 'GET' && request.method !== 'HEAD') return false;
  if (isApiPath(pathname) || FILE_ONLY_DIRS.some((dir) => isUnder(pathname, dir))) return false;
  if (looksLikeFile(pathname)) return false;
  return isNavigation(request);
}

/** The plain 404 for a static miss: never cached, so a file published later is picked up. */
export function staticNotFound(): Response {
  return new Response('Not found', {
    status: 404,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

/** The shell's caching: it names the current hashed bundles, so it always revalidates. */
export const SHELL_CACHE_CONTROL = 'no-cache';
