import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.ts';
import { createNodeSqliteDb } from './db/node-sqlite.ts';
import { cacheControlFor, createStaticHandler } from './static.ts';
import { removeDotSegments, staticPath } from './spa.ts';
import { testConfig, TEST_ORIGIN } from './test/harness.ts';
import { ROUTING_CASES, expectRoutingCase, makeAssetsFixture } from './test/routing.ts';

let root: string;
let handle: (request: Request) => Promise<Response>;

const get = (path: string, headers: Record<string, string> = {}, method = 'GET') =>
  handle(new Request(`http://localhost${path}`, { method, headers }));
const nav = { accept: 'text/html,application/xhtml+xml' };

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'castiron-static-'));
  mkdirSync(join(root, 'assets'));
  writeFileSync(join(root, 'index.html'), '<!doctype html><title>shell</title>');
  writeFileSync(join(root, 'sw.js'), 'self.skipWaiting');
  writeFileSync(join(root, 'manifest.webmanifest'), '{}');
  writeFileSync(join(root, 'assets', 'app-abc123.js'), 'console.log(1)');
  writeFileSync(join(root, 'assets', 'engine.wasm'), new Uint8Array([0, 97, 115, 109]));
  mkdirSync(join(root, 'data', 'upc', '2026-12-01'), { recursive: true });
  writeFileSync(join(root, 'data', 'manifest.json'), '{"foods":"foods-generic.abc123.json"}');
  writeFileSync(join(root, 'data', 'foods-generic.abc123.json'), '[]');
  writeFileSync(join(root, 'data', 'upc', '2026-12-01', '123.json'), '{}');
  handle = createStaticHandler(root);
});
afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('static handler', () => {
  it('serves index.html at / with revalidation', async () => {
    const res = await get('/', nav);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(res.headers.get('cache-control')).toBe('no-cache');
    expect(await res.text()).toContain('shell');
  });

  it('serves hashed assets as immutable with the right content types', async () => {
    const js = await get('/assets/app-abc123.js');
    expect(js.status).toBe(200);
    expect(js.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(js.headers.get('content-type')).toBe('text/javascript; charset=utf-8');
    expect((await get('/assets/engine.wasm')).headers.get('content-type')).toBe('application/wasm');
  });

  it('serves sw.js and the manifest with no-cache', async () => {
    expect((await get('/sw.js')).headers.get('cache-control')).toBe('no-cache');
    const manifest = await get('/manifest.webmanifest');
    expect(manifest.headers.get('cache-control')).toBe('no-cache');
    expect(manifest.headers.get('content-type')).toContain('application/manifest+json');
  });

  it('falls back to index.html for navigations to unknown routes', async () => {
    const res = await get('/workouts/2026-12-06', nav);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('shell');
    expect(res.headers.get('cache-control')).toBe('no-cache');
    const byFetchMode = await get('/diary', { 'sec-fetch-mode': 'navigate' });
    expect(byFetchMode.status).toBe(200);
  });

  it('404s missing files and non-navigation requests instead of returning the shell', async () => {
    expect((await get('/assets/missing-123.js', nav)).status).toBe(404);
    expect((await get('/nope.png', nav)).status).toBe(404);
    expect((await get('/workouts', { accept: 'application/json' })).status).toBe(404);
    // An HTML Accept is not enough when Fetch Metadata says the request is not a navigation.
    expect((await get('/workouts', { ...nav, 'sec-fetch-mode': 'cors' })).status).toBe(404);
    expect((await get('/data/foo', { 'sec-fetch-mode': 'navigate' })).status).toBe(404);
    const miss = await get('/workouts', { accept: 'application/json' });
    expect(miss.headers.get('cache-control')).toBe('no-store');
    expect(await miss.text()).toBe('Not found');
  });

  it('refuses path traversal and malformed paths', async () => {
    expect((await get('/%2e%2e/%2e%2e/package.json', nav)).status).not.toBe(200);
    expect((await get('/..%2f..%2fpackage.json')).status).not.toBe(200);
    expect((await get('/..%5c..%5cpackage.json')).status).not.toBe(200);
    for (const path of ['/%E0%A4%A', '/a%00b', '/%zz']) {
      const res = await get(path, nav);
      expect(res.status, path).toBe(400);
      expect(res.headers.get('cache-control'), path).toBe('no-store');
      expect(res.headers.get('content-type'), path).toBe('text/plain; charset=utf-8');
      expect(await res.text(), path).toBe('Bad request');
    }
  });

  it('routes by the decoded, dot-segment-free path (B3 fix round 3 #3)', async () => {
    // An encoded file name is the file; a name that only exists after dot-segment removal is not.
    expect((await get('/%64ata/manifest.json')).status).toBe(200);
    expect((await get('/data/x%2F..%2Fmanifest.json')).status).toBe(404);
    // Caching follows the routed path, not the raw one.
    const shard = await get('/%64ata/upc/2026-12-01/123.json');
    expect(shard.headers.get('cache-control')).toBe(IMMUTABLE);
    // `…/index.html` redirects to its directory, keeping the query, as Workers Static Assets does.
    const index = await get('/index.html?x=1', nav);
    expect(index.status).toBe(307);
    expect(index.headers.get('location')).toBe('/?x=1');
    expect(index.headers.get('cache-control')).toBe('no-cache');
    // A HEAD request to the shell route keeps working.
    expect((await get('/', nav, 'HEAD')).status).toBe(200);
  });

  it('staticPath decodes, reads backslashes as slashes and removes dot segments', () => {
    expect(staticPath('/%64ata/foo')).toEqual({ path: '/data/foo', canonical: true });
    expect(staticPath('/today%2F..%2Fdata%2Ffoo')).toEqual({ path: '/data/foo', canonical: false });
    expect(staticPath('/a%5C..%5Cb')).toEqual({ path: '/b', canonical: false });
    expect(staticPath('/%2e%2e%2F%2e%2e%2Fetc')).toEqual({ path: '/etc', canonical: false });
    expect(staticPath('/%zz')).toBeNull();
    expect(staticPath('/%E0%A4%A')).toBeNull();
    expect(staticPath('/a%00b')).toBeNull();
    expect(removeDotSegments('/')).toBe('/');
    expect(removeDotSegments('/..')).toBe('/');
    expect(removeDotSegments('/a/b/../c')).toBe('/a/c');
    expect(removeDotSegments('/a/./b/.')).toBe('/a/b/');
    expect(removeDotSegments('/a/b/..')).toBe('/a/');
    expect(removeDotSegments('/a//b')).toBe('/a//b');
  });

  it('supports conditional requests via ETag', async () => {
    const first = await get('/assets/app-abc123.js');
    const etag = first.headers.get('etag');
    expect(etag).toMatch(/^W\//);
    const second = await get('/assets/app-abc123.js', { 'if-none-match': etag ?? '' });
    expect(second.status).toBe(304);
  });

  it('answers HEAD without a body', async () => {
    const res = await get('/assets/app-abc123.js', {}, 'HEAD');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-length')).toBe('14');
    expect(await res.text()).toBe('');
  });

  it('404s when the build output is missing', async () => {
    const missing = createStaticHandler(join(root, 'does-not-exist'));
    const res = await missing(new Request('http://localhost/', { headers: nav }));
    expect(res.status).toBe(404);
  });

  it('cacheControlFor marks /assets/ and /data/ (except the data manifest) as immutable', () => {
    expect(cacheControlFor('/assets/x.js')).toContain('immutable');
    expect(cacheControlFor('/index.html')).toBe('no-cache');
    expect(cacheControlFor('/data/manifest.json')).toBe('no-cache');
    expect(cacheControlFor('/data/foods-generic.abc123.json')).toBe(IMMUTABLE);
    expect(cacheControlFor('/data/upc/2026-12-01/123.json')).toBe(IMMUTABLE);
    expect(cacheControlFor('/database')).toBe('no-cache');
  });
});

const IMMUTABLE = 'public, max-age=31536000, immutable';

describe('reference data under /data (B3 addendum A1)', () => {
  it('serves the data manifest with no-cache', async () => {
    const res = await get('/data/manifest.json');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-cache');
    expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
  });

  it('serves a content-hashed bundle and a UPC shard as immutable', async () => {
    const bundle = await get('/data/foods-generic.abc123.json');
    expect(bundle.status).toBe(200);
    expect(bundle.headers.get('cache-control')).toBe(IMMUTABLE);
    const shard = await get('/data/upc/2026-12-01/123.json');
    expect(shard.status).toBe(200);
    expect(shard.headers.get('cache-control')).toBe(IMMUTABLE);
  });

  it('answers a missing shard with a plain 404, never the shell', async () => {
    for (const headers of [{}, nav, { accept: 'application/json' }]) {
      const res = await get('/data/upc/2026-12-01/999.json', headers);
      expect(res.status).toBe(404);
      expect(await res.text()).not.toContain('shell');
    }
  });

  /**
   * The effective Cache-Control of a path under `_headers`: every matching block applies in file order, a
   * `! Name` line detaches the value inherited from earlier blocks, and repeated values are comma-joined
   * (https://developers.cloudflare.com/workers/static-assets/headers/).
   */
  function headersFileCacheControl(text: string, path: string): string | undefined {
    const values: string[] = [];
    let matches = false;
    for (const raw of text.split(/\r?\n/)) {
      if (raw.trim() === '' || raw.trimStart().startsWith('#')) continue;
      if (!raw.startsWith(' ') && !raw.startsWith('\t')) {
        const pattern = raw.trim();
        matches = pattern.endsWith('*') ? path.startsWith(pattern.slice(0, -1)) : path === pattern;
        continue;
      }
      if (!matches) continue;
      const line = raw.trim();
      if (line.startsWith('!')) {
        if (line.slice(1).trim().toLowerCase() === 'cache-control') values.length = 0;
        continue;
      }
      const idx = line.indexOf(':');
      if (line.slice(0, idx).trim().toLowerCase() === 'cache-control') {
        values.push(line.slice(idx + 1).trim());
      }
    }
    return values.length === 0 ? undefined : values.join(', ');
  }

  it('apps/web/public/_headers agrees with cacheControlFor for /data and the shell', () => {
    const text = readFileSync(resolve(import.meta.dirname, '../../web/public/_headers'), 'utf8');
    expect(text).toMatch(/^\/data\/\*$/m);
    expect(text).toMatch(/^\/data\/manifest\.json$/m);
    for (const path of [
      '/data/manifest.json',
      '/data/foods-generic.abc123.json',
      '/data/exercises.def456.json',
      '/data/words.0a1b.json',
      '/data/blocklist.ffee.json',
      '/data/upc/2026-12-01/123.json',
      '/assets/app-abc123.js',
      '/',
      '/index.html',
      '/sw.js',
      '/manifest.webmanifest',
    ]) {
      expect(headersFileCacheControl(text, path), path).toBe(cacheControlFor(path));
    }
  });
});

/**
 * B3 fix round 2 M3: the Node entry answers the same routing table as the Worker (worker-routing.test.ts),
 * through the whole app so `/api`, the security headers and the static handler are all in play.
 */
describe('Node static routing matches the Worker (B3 fix round 2 M3)', () => {
  let fixture: string;
  let app: ReturnType<typeof createApp>;

  beforeAll(() => {
    fixture = makeAssetsFixture();
    app = createApp({
      db: createNodeSqliteDb(':memory:'),
      config: testConfig(),
      version: '0.0.0-test',
      assets: createStaticHandler(fixture),
    });
  });
  afterAll(() => {
    rmSync(fixture, { recursive: true, force: true });
  });

  for (const c of ROUTING_CASES) {
    it(`${c.name}: ${String(c.status)}`, async () => {
      const res = await app.fetch(new Request(`${TEST_ORIGIN}${c.path}`, { headers: c.headers }));
      await expectRoutingCase(c, res);
    });
  }

  it('answers a non-GET request outside /api with the plain 404', async () => {
    const res = await app.fetch(
      new Request(`${TEST_ORIGIN}/today`, {
        method: 'POST',
        headers: { 'sec-fetch-mode': 'navigate' },
      }),
    );
    expect(res.status).toBe(404);
    expect(res.headers.get('cache-control')).toBe('no-store');
  });
});
