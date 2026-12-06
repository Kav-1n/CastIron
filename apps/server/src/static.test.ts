import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cacheControlFor, createStaticHandler } from './static.ts';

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
  });

  it('refuses path traversal and malformed paths', async () => {
    expect((await get('/%2e%2e/%2e%2e/package.json', nav)).status).not.toBe(200);
    expect((await get('/..%2f..%2fpackage.json')).status).not.toBe(200);
    expect((await get('/%E0%A4%A')).status).toBe(400);
    expect((await get('/a%00b')).status).toBe(400);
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

  it('cacheControlFor only marks /assets/ as immutable', () => {
    expect(cacheControlFor('/assets/x.js')).toContain('immutable');
    expect(cacheControlFor('/index.html')).toBe('no-cache');
    expect(cacheControlFor('/data/foods-v1/shard.json')).toBe('no-cache');
  });
});
