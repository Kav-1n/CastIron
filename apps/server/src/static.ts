import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { servesShell, staticBadRequest, staticNotFound, staticPath } from './spa.ts';

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  // Must be application/wasm for streaming compilation.
  '.wasm': 'application/wasm',
};

const IMMUTABLE = 'public, max-age=31536000, immutable';
const REVALIDATE = 'no-cache';
const DATA_MANIFEST = '/data/manifest.json';
const INDEX = 'index.html';

/**
 * ADR-0004 §8: hashed assets are immutable; the shell, service worker and manifest always revalidate.
 * Reference data (B3 addendum A1): `/data/manifest.json` names the current content-hashed files, so it
 * revalidates like the shell, and every other file under `/data/` (hashed bundles, UPC shards under a
 * release directory) is immutable. `apps/web/public/_headers` applies the same rules on Workers;
 * `static.test.ts` checks the two agree.
 */
export function cacheControlFor(pathname: string): string {
  if (pathname === DATA_MANIFEST) return REVALIDATE;
  if (pathname.startsWith('/assets/') || pathname.startsWith('/data/')) return IMMUTABLE;
  return REVALIDATE;
}

async function fileInfo(path: string): Promise<{ size: number; mtimeMs: number } | null> {
  try {
    const info = await stat(path);
    return info.isFile() ? { size: info.size, mtimeMs: info.mtimeMs } : null;
  } catch {
    return null;
  }
}

/**
 * Static file handler for the Node entry. Serves `root` (the web `dist` directory); a miss gets the SPA shell
 * or a plain no-store `404` by the same rules as the Worker (`spa.ts`, B3 fix round 2 M3). Security headers
 * are added by the app middleware.
 *
 * B3 fix round 3 #3: routing uses `staticPath` like the Worker. A path that does not decode or holds a NUL is
 * a `400`; a path whose decoding changed under dot-segment removal names no file and is routed as a miss on
 * the normalized path; and an existing `…/index.html` redirects (`307`) to its directory, which is what Workers
 * Static Assets does under the default `html_handling` (`auto-trailing-slash`), so `/data/../index.html`
 * (parsed as `/index.html`) gets the same answer from both entries.
 */
export function createStaticHandler(root: string): (request: Request) => Promise<Response> {
  const rootDir = resolve(root);

  return async (request) => {
    const url = new URL(request.url);
    const target = staticPath(url.pathname);
    if (target === null) return staticBadRequest();
    const pathname = target.path;

    let relative = normalize(pathname).replace(/^[\\/]+/, '');
    if (relative === '' || relative.endsWith('/') || relative.endsWith('\\')) {
      relative = join(relative, INDEX);
    }
    let filePath = resolve(rootDir, relative);
    if (filePath !== rootDir && !filePath.startsWith(rootDir + sep)) {
      return staticNotFound();
    }

    let servedPath = pathname;
    let info = target.canonical ? await fileInfo(filePath) : null;
    if (info && pathname.endsWith(`/${INDEX}`)) {
      return new Response(null, {
        status: 307,
        headers: {
          Location: `${pathname.slice(0, -INDEX.length)}${url.search}`,
          'Cache-Control': cacheControlFor(pathname),
        },
      });
    }
    if (!info) {
      if (!servesShell(request, pathname)) return staticNotFound();
      filePath = join(rootDir, INDEX);
      servedPath = `/${INDEX}`;
      info = await fileInfo(filePath);
      if (!info) return staticNotFound();
    }

    const etag = `W/"${info.size.toString(16)}-${Math.trunc(info.mtimeMs).toString(16)}"`;
    const headers = new Headers({
      'Content-Type': CONTENT_TYPES[extname(filePath).toLowerCase()] ?? 'application/octet-stream',
      'Cache-Control': cacheControlFor(servedPath),
      ETag: etag,
    });
    if (request.headers.get('if-none-match') === etag) {
      return new Response(null, { status: 304, headers });
    }
    headers.set('Content-Length', String(info.size));
    if (request.method === 'HEAD') return new Response(null, { status: 200, headers });
    const body = Readable.toWeb(createReadStream(filePath)) as ReadableStream<Uint8Array>;
    return new Response(body, { status: 200, headers });
  };
}
