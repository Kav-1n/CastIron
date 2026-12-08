/**
 * What a request that matched no file and no API route gets (B3 fix round 2 M3). Shared by the Node static
 * handler and the Worker, which sees only these misses (`not_found_handling: "none"` in wrangler.jsonc), so
 * both entries answer the same way. No Node imports: the Worker bundles this file.
 *
 * - `/api`, `/api/` and `/api/*` belong to Hono and never reach this code.
 * - Under `/data/` (reference data bundles and UPC shards; exact `/data` is the Export & Import SPA route)
 *   and at `/assets` or under `/assets/` (hashed build output), a miss is always a plain `404`, whatever the
 *   request looks like.
 * - Anywhere else, a navigation gets the SPA shell; everything else gets the plain `404`.
 * - These rules see the decoded, dot-segment-free path (`staticPath`), so `/%64ata/foo` is `/data/foo`.
 */

/** The API namespace: `/api` itself and everything below it. */
export const isApiPath = (pathname: string): boolean =>
  pathname === '/api' || pathname.startsWith('/api/');

/**
 * True for static file-only paths whose misses are never answered with the SPA shell: everything under
 * `/data/` (reference data and UPC shards; exact `/data` is the app's Export & Import route) and `/assets`
 * or anything under `/assets/` (hashed build output).
 */
const isFileOnlyPath = (pathname: string): boolean =>
  pathname.startsWith('/data/') || pathname === '/assets' || pathname.startsWith('/assets/');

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
  if (isApiPath(pathname) || isFileOnlyPath(pathname)) return false;
  if (looksLikeFile(pathname)) return false;
  return isNavigation(request);
}

/**
 * RFC 3986 §5.2.4 `remove_dot_segments` for an absolute path: `.` segments are dropped, `..` drops the
 * segment before it (never climbing above `/`), and a trailing `.`/`..` leaves a trailing slash. Empty
 * segments (`//`) are kept, as the RFC does.
 */
export function removeDotSegments(path: string): string {
  const input = path.split('/').slice(1);
  const out: string[] = [];
  for (const [i, segment] of input.entries()) {
    if (segment === '.' || segment === '..') {
      if (segment === '..') out.pop();
      if (i === input.length - 1) out.push('');
    } else {
      out.push(segment);
    }
  }
  return `/${out.join('/')}`;
}

/**
 * The path a static request is routed by (B3 fix round 3 #3), the same on Node and on the Worker: the URL
 * pathname percent-decoded, with `\` read as `/` and dot segments removed. `null` for a malformed escape or
 * a NUL, which both entries answer with `staticBadRequest()`.
 *
 * The URL parser has already removed literal and `%2e` dot segments; decoding can create new ones (`%2F..`),
 * which is what the removal is for. `canonical` is false when it changed anything: the decoded name is not
 * the name of any file, so Node does not look one up (Workers Static Assets, which matches the decoded name
 * literally, finds none either) and the request is routed as a miss on `path`.
 */
export function staticPath(pathname: string): { path: string; canonical: boolean } | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  const path = removeDotSegments(decoded.replaceAll('\\', '/'));
  return { path, canonical: path === decoded };
}

/** The answer to a static request whose path does not decode (`/%zz`) or holds a NUL. */
export function staticBadRequest(): Response {
  return new Response('Bad request', {
    status: 400,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });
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
