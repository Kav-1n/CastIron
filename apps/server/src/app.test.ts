import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HealthResponse, LIMITS, MIN_CLIENT_VERSION } from '@castiron/core/sync';
import { createApp } from './app.ts';
import { ERROR_MESSAGES } from './errors.ts';
import { SECURITY_HEADERS } from './security-headers.ts';
import { createNodeSqliteDb } from './db/node-sqlite.ts';
import type { LogEntry } from './log.ts';
import { testConfig } from './test/harness.ts';

function makeApp(assets?: (request: Request) => Promise<Response>, logs: LogEntry[] = []) {
  const db = createNodeSqliteDb(':memory:');
  return createApp({
    db,
    config: testConfig(),
    version: '1.2.3',
    log: (entry) => logs.push(entry),
    ...(assets ? { assets } : {}),
  });
}

/** Real hosts are https; plain-http loopback (what `app.request('/x')` uses) legitimately omits HSTS and upgrade-insecure-requests. */
const url = (path: string): string => `https://castiron.example${path}`;

function expectSecurityHeaders(res: Response): void {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    expect(res.headers.get(name), name).toBe(value);
  }
}

describe('GET /api/health', () => {
  it('reports ok, version, protocol, the minimum client version and the limits (§8.2)', async () => {
    const res = await makeApp().request(url('/api/health'));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/json');
    const body: unknown = await res.json();
    expect(body).toEqual({
      ok: true,
      version: '1.2.3',
      protocol: 1,
      minClientVersion: MIN_CLIENT_VERSION,
      limits: {
        maxChanges: LIMITS.maxChanges,
        maxBodyBytes: LIMITS.maxBodyBytes,
        maxBlobBytes: LIMITS.maxBlobBytes,
        pullLimit: LIMITS.pullLimit,
      },
    });
    expect(HealthResponse.safeParse(body).success).toBe(true);
  });

  it('needs no protocol headers (it is exempt from the 426 gate)', async () => {
    const res = await makeApp().request(url('/api/health'), {
      headers: { 'X-Castiron-Protocol': '0' },
    });
    expect(res.status).toBe(200);
  });

  it('sets the full security header set', async () => {
    expectSecurityHeaders(await makeApp().request(url('/api/health')));
  });

  it('is Cache-Control: no-store (B3 review F9)', async () => {
    const res = await makeApp().request(url('/api/health'));
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });
});

describe('server version (B3 review V)', () => {
  const root = resolve(import.meta.dirname, '../../..');
  const versionOf = (path: string): unknown =>
    (JSON.parse(readFileSync(resolve(root, path), 'utf8')) as { version?: unknown }).version;

  it('both entry points report the root package.json version', () => {
    for (const entry of ['apps/server/src/node.ts', 'apps/server/src/worker.ts']) {
      const source = readFileSync(resolve(root, entry), 'utf8');
      expect(source, entry).toContain(
        "import pkg from '../../../package.json' with { type: 'json' }",
      );
      expect(source, entry).toContain('version: pkg.version');
    }
  });

  it('is 0.1.0, the same in every workspace package.json', () => {
    expect(versionOf('package.json')).toBe('0.1.0');
    for (const path of [
      'apps/server/package.json',
      'apps/web/package.json',
      'packages/core/package.json',
    ]) {
      expect(versionOf(path), path).toBe('0.1.0');
    }
  });
});

describe('routing', () => {
  it('omits HSTS and upgrade-insecure-requests only on plain-http loopback', async () => {
    const res = await makeApp().request('/api/health');
    expect(res.headers.get('Strict-Transport-Security')).toBeNull();
    expect(res.headers.get('Content-Security-Policy')).not.toContain('upgrade-insecure-requests');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
  });

  it('returns the JSON not_found envelope with security headers for unknown API routes', async () => {
    const res = await makeApp(() => Promise.resolve(new Response('shell'))).request(
      url('/api/nope'),
    );
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      error: { code: 'not_found', message: ERROR_MESSAGES.not_found },
    });
    expectSecurityHeaders(res);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('sends non-API GET requests to the assets handler and adds security headers to its response', async () => {
    const app = makeApp(() =>
      Promise.resolve(new Response('<html></html>', { headers: { 'Content-Type': 'text/html' } })),
    );
    const res = await app.request(url('/workouts'));
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('<html></html>');
    expectSecurityHeaders(res);
  });

  it('keeps security headers on a handler that returns an immutable Response', async () => {
    const immutable = Response.redirect('https://example.test/', 302);
    const res = await makeApp(() => Promise.resolve(immutable)).request(url('/redirect-me'));
    expect(res.status).toBe(302);
    expectSecurityHeaders(res);
  });

  it('is a plain 404 outside /api when no assets handler is configured', async () => {
    const res = await makeApp().request(url('/'));
    expect(res.status).toBe(404);
    expectSecurityHeaders(res);
  });

  it('turns thrown errors into the server_error envelope and logs only the error name', async () => {
    const logs: LogEntry[] = [];
    const app = makeApp(() => Promise.reject(new Error('boom: secret detail')), logs);
    const res = await app.request(url('/anything'));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      error: { code: 'server_error', message: ERROR_MESSAGES.server_error },
    });
    expectSecurityHeaders(res);
    expect(logs).toEqual([{ level: 'error', event: 'unhandled_error', name: 'Error' }]);
  });
});
