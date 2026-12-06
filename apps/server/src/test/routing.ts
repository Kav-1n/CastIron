// Test-only: the static routing cases of B3 fix round 2 M3, shared by the Worker suite (Miniflare, the real
// wrangler.jsonc assets block) and the Node suite (createApp + createStaticHandler), so both entries are held
// to the same table.
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect } from 'vitest';
import { SECURITY_HEADERS } from '../security-headers.ts';

export const SHELL_MARKER = 'castiron-shell-marker';
export const IMMUTABLE = 'public, max-age=31536000, immutable';
export const HEADERS_FILE = resolve(import.meta.dirname, '../../../web/public/_headers');

/** A build-output directory: the shell, a copy of the committed `_headers`, reference data and a chunk. */
export function makeAssetsFixture(): string {
  const root = mkdtempSync(join(tmpdir(), 'castiron-routing-'));
  writeFileSync(join(root, 'index.html'), `<!doctype html><title>${SHELL_MARKER}</title>`);
  copyFileSync(HEADERS_FILE, join(root, '_headers'));
  mkdirSync(join(root, 'data', 'upc', '2026-12-01'), { recursive: true });
  writeFileSync(join(root, 'data', 'manifest.json'), '{"release":"2026-12-01"}');
  writeFileSync(join(root, 'data', 'upc', '2026-12-01', '123.json'), '{"0001230000001":{}}');
  mkdirSync(join(root, 'assets'));
  writeFileSync(join(root, 'assets', 'app-abc123.js'), 'console.log(1)');
  return root;
}

const NAVIGATE = { 'sec-fetch-mode': 'navigate', accept: 'text/html,application/xhtml+xml' };
const CORS = { 'sec-fetch-mode': 'cors', accept: '*/*' };

export interface RoutingCase {
  name: string;
  path: string;
  headers: Record<string, string>;
  status: number;
  cacheControl: string;
  /** `shell`: the SPA shell; `plain`: the text 404; `json-404`: the API not_found error; `json`: any JSON. */
  body: 'shell' | 'plain' | 'json-404' | 'json' | 'file';
}

export const ROUTING_CASES: readonly RoutingCase[] = [
  {
    name: 'a missing UPC shard (cors)',
    path: '/data/upc/2026-12-01/999.json',
    headers: CORS,
    status: 404,
    cacheControl: 'no-store',
    body: 'plain',
  },
  {
    name: 'a missing UPC shard (navigate)',
    path: '/data/upc/2026-12-01/999.json',
    headers: NAVIGATE,
    status: 404,
    cacheControl: 'no-store',
    body: 'plain',
  },
  {
    name: 'an existing UPC shard',
    path: '/data/upc/2026-12-01/123.json',
    headers: CORS,
    status: 200,
    cacheControl: IMMUTABLE,
    body: 'file',
  },
  {
    name: 'the data manifest',
    path: '/data/manifest.json',
    headers: CORS,
    status: 200,
    cacheControl: 'no-cache',
    body: 'file',
  },
  {
    name: 'a missing /data path without an extension (navigate)',
    path: '/data/foo',
    headers: NAVIGATE,
    status: 404,
    cacheControl: 'no-store',
    body: 'plain',
  },
  {
    name: '/api (navigate)',
    path: '/api',
    headers: NAVIGATE,
    status: 404,
    cacheControl: 'no-store',
    body: 'json-404',
  },
  {
    name: '/api/ (navigate)',
    path: '/api/',
    headers: NAVIGATE,
    status: 404,
    cacheControl: 'no-store',
    body: 'json-404',
  },
  {
    name: 'an unknown API path (navigate)',
    path: '/api/nope',
    headers: NAVIGATE,
    status: 404,
    cacheControl: 'no-store',
    body: 'json-404',
  },
  {
    name: '/api/health',
    path: '/api/health',
    headers: CORS,
    status: 200,
    cacheControl: 'no-store',
    body: 'json',
  },
  {
    name: 'a /today navigation',
    path: '/today',
    headers: NAVIGATE,
    status: 200,
    cacheControl: 'no-cache',
    body: 'shell',
  },
  {
    name: 'a navigation without Fetch Metadata (Accept: text/html)',
    path: '/diary/2026-12-06',
    headers: { accept: 'text/html,application/xhtml+xml' },
    status: 200,
    cacheControl: 'no-cache',
    body: 'shell',
  },
  {
    name: 'an HTML-accepting fetch that is not a navigation',
    path: '/today',
    headers: { 'sec-fetch-mode': 'cors', accept: 'text/html' },
    status: 404,
    cacheControl: 'no-store',
    body: 'plain',
  },
  {
    name: 'a missing hashed chunk (navigate)',
    path: '/assets/app-missing.js',
    headers: NAVIGATE,
    status: 404,
    cacheControl: 'no-store',
    body: 'plain',
  },
  {
    name: 'an existing hashed chunk',
    path: '/assets/app-abc123.js',
    headers: { 'sec-fetch-mode': 'no-cors', accept: '*/*' },
    status: 200,
    cacheControl: IMMUTABLE,
    body: 'file',
  },
];

/**
 * Asserts one case's response: status, caching, body kind and every header in `security`. Files served by
 * Workers Static Assets carry the `_headers` set (`SECURITY_HEADERS`); responses the app builds carry
 * `securityHeadersFor(url)`, which differs from it only on plain-http loopback.
 */
export async function expectRoutingCase(
  c: RoutingCase,
  res: Response,
  security: Readonly<Record<string, string>> = SECURITY_HEADERS,
): Promise<void> {
  expect(res.status, c.name).toBe(c.status);
  expect(res.headers.get('cache-control'), c.name).toBe(c.cacheControl);
  for (const [name, value] of Object.entries(security)) {
    expect(res.headers.get(name), `${c.name}: ${name}`).toBe(value);
  }
  const text = await res.text();
  switch (c.body) {
    case 'shell':
      expect(res.headers.get('content-type'), c.name).toContain('text/html');
      expect(text, c.name).toContain(SHELL_MARKER);
      break;
    case 'plain':
      expect(res.headers.get('content-type'), c.name).toContain('text/plain');
      expect(text, c.name).toBe('Not found');
      break;
    case 'json-404':
      expect(res.headers.get('content-type'), c.name).toContain('application/json');
      expect(JSON.parse(text), c.name).toMatchObject({ error: { code: 'not_found' } });
      break;
    case 'json':
      expect(res.headers.get('content-type'), c.name).toContain('application/json');
      expect(() => JSON.parse(text) as unknown, c.name).not.toThrow();
      break;
    case 'file':
      expect(text, c.name).not.toContain(SHELL_MARKER);
      break;
  }
}
