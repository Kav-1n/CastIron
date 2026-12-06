import { describe, expect, it } from 'vitest';
import { createApp } from './app.ts';
import { SECURITY_HEADERS } from './security-headers.ts';
import { createNodeSqliteDb } from './db/node-sqlite.ts';

function makeApp(assets?: (request: Request) => Promise<Response>) {
  const db = createNodeSqliteDb(':memory:');
  return createApp({ db, version: '1.2.3', ...(assets ? { assets } : {}) });
}

/** Real hosts are https; plain-http loopback (what pp.request('/x') uses) legitimately omits HSTS and upgrade-insecure-requests. */
const url = (path: string): string => `https://castiron.example${path}`;

function expectSecurityHeaders(res: Response): void {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    expect(res.headers.get(name), name).toBe(value);
  }
}

describe('GET /api/health', () => {
  it('reports ok, version and protocol', async () => {
    const res = await makeApp().request(url('/api/health'));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(await res.json()).toEqual({ ok: true, version: '1.2.3', protocol: 1 });
  });

  it('sets the full security header set', async () => {
    expectSecurityHeaders(await makeApp().request(url('/api/health')));
  });
});

describe('routing', () => {
  it('omits HSTS and upgrade-insecure-requests only on plain-http loopback', async () => {
    const res = await makeApp().request('/api/health');
    expect(res.headers.get('Strict-Transport-Security')).toBeNull();
    expect(res.headers.get('Content-Security-Policy')).not.toContain('upgrade-insecure-requests');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
  });

  it('returns a JSON 404 with security headers for unknown API routes', async () => {
    const res = await makeApp(() => Promise.resolve(new Response('shell'))).request(
      url('/api/nope'),
    );
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not_found' });
    expectSecurityHeaders(res);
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

  it('turns thrown errors into a JSON 500 with security headers', async () => {
    const app = makeApp(() => Promise.reject(new Error('boom')));
    const res = await app.request(url('/anything'));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'internal' });
    expectSecurityHeaders(res);
  });
});
