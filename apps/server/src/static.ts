import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';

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

function wantsHtml(request: Request): boolean {
  if (request.headers.get('sec-fetch-mode') === 'navigate') return true;
  return (request.headers.get('accept') ?? '').includes('text/html');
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
 * Static file handler for the Node entry. Serves `root` (the web `dist` directory) and falls back to
 * `index.html` for extension-less navigation requests, like Workers Static Assets with
 * `not_found_handling = "single-page-application"`. Security headers are added by the app middleware.
 */
export function createStaticHandler(root: string): (request: Request) => Promise<Response> {
  const rootDir = resolve(root);

  return async (request) => {
    let pathname: string;
    try {
      pathname = decodeURIComponent(new URL(request.url).pathname);
    } catch {
      return new Response('Bad request', { status: 400 });
    }
    if (pathname.includes('\0')) return new Response('Bad request', { status: 400 });

    let relative = normalize(pathname).replace(/^[\\/]+/, '');
    if (relative === '' || relative.endsWith('/') || relative.endsWith('\\')) {
      relative = join(relative, 'index.html');
    }
    let filePath = resolve(rootDir, relative);
    if (filePath !== rootDir && !filePath.startsWith(rootDir + sep)) {
      return new Response('Not found', { status: 404 });
    }

    let servedPath = pathname;
    let info = await fileInfo(filePath);
    if (!info) {
      const isAssetLike = extname(pathname) !== '';
      if (isAssetLike || !wantsHtml(request)) return new Response('Not found', { status: 404 });
      filePath = join(rootDir, 'index.html');
      servedPath = '/index.html';
      info = await fileInfo(filePath);
      if (!info) return new Response('Not found', { status: 404 });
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
