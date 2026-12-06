// B3 fix round 2 M3: the Worker's static routing, run in Miniflare (wrangler's local workerd) with the
// assets settings and compatibility date read from the committed wrangler.jsonc, over a fixture build
// directory that holds a copy of the committed apps/web/public/_headers. Local only: no Cloudflare login.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { unstable_dev, unstable_readConfig, type Unstable_DevWorker } from 'wrangler';
import {
  CLIENT_VERSION_HEADER,
  MIN_CLIENT_VERSION,
  PROTOCOL_HEADER,
  PROTOCOL_VERSION,
} from '@castiron/core/sync';
import { securityHeadersFor } from './security-headers.ts';
import { ROUTING_CASES, expectRoutingCase, makeAssetsFixture } from './test/routing.ts';

const WRANGLER_CONFIG = resolve(import.meta.dirname, '../wrangler.jsonc');
const WORKER_MAIN = resolve(import.meta.dirname, 'worker.ts');
/** 32 bytes each, unpadded base64url: the shape loadConfig requires. Throwaway test values. */
const TEST_KEY_A = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8';
const TEST_KEY_B = 'ICEiIyQlJicoKSorLC0uLzAxMjM0NTY3ODk6Ozw9Pj8';

const config = unstable_readConfig({ config: WRANGLER_CONFIG }, { hideWarnings: true });

/**
 * A request to the dev server over node:http. `fetch()` cannot be used: undici sets `Sec-Fetch-Mode` to the
 * request mode (`cors`) itself, so navigations and Fetch-Metadata-less clients could not be expressed.
 */
function send(path: string, headers: Record<string, string>, method = 'GET'): Promise<Response> {
  return new Promise((resolvePromise, reject) => {
    const req = httpRequest(
      { host: '127.0.0.1', port: worker.port, path, method, headers },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('error', reject);
        res.on('end', () => {
          const out = new Headers();
          for (let i = 0; i < res.rawHeaders.length; i += 2) {
            out.append(res.rawHeaders[i] ?? '', res.rawHeaders[i + 1] ?? '');
          }
          const body = method === 'HEAD' ? null : new Uint8Array(Buffer.concat(chunks));
          resolvePromise(new Response(body, { status: res.statusCode ?? 0, headers: out }));
        });
      },
    );
    req.on('error', reject);
    req.end();
  });
}

let assetsDir: string;
let configDir: string;
let worker: Unstable_DevWorker;

beforeAll(async () => {
  assetsDir = makeAssetsFixture();
  // The committed config with only the paths changed: the asset directory points at the fixture and `main`
  // is absolute. Everything that decides routing is copied from wrangler.jsonc as read by wrangler itself.
  configDir = mkdtempSync(join(tmpdir(), 'castiron-wrangler-'));
  const testConfig = join(configDir, 'wrangler.json');
  writeFileSync(
    testConfig,
    JSON.stringify({
      name: config.name,
      main: WORKER_MAIN,
      compatibility_date: config.compatibility_date,
      compatibility_flags: config.compatibility_flags,
      assets: { ...config.assets, directory: assetsDir },
      d1_databases: config.d1_databases.map(({ binding, database_name, database_id }) => ({
        binding,
        database_name,
        database_id,
      })),
    }),
  );
  worker = await unstable_dev(WORKER_MAIN, {
    config: testConfig,
    local: true,
    persist: false,
    logLevel: 'none',
    vars: {
      PEPPER: TEST_KEY_A,
      WRAP_KEY: TEST_KEY_B,
      ORIGIN: 'http://localhost:8787',
      ENVIRONMENT: 'development',
    },
    experimental: { disableExperimentalWarning: true, disableDevRegistry: true },
  });
});

afterAll(async () => {
  await worker.stop();
  rmSync(assetsDir, { recursive: true, force: true });
  rmSync(configDir, { recursive: true, force: true });
});

describe('Worker static routing in Miniflare (B3 fix round 2 M3)', () => {
  it('reads the routing settings from the committed wrangler.jsonc', () => {
    expect(config.compatibility_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(config.assets).toMatchObject({
      binding: 'ASSETS',
      not_found_handling: 'none',
      run_worker_first: ['/api', '/api/*'],
    });
  });

  for (const c of ROUTING_CASES) {
    it(`${c.name}: ${String(c.status)}`, async () => {
      // Files, `/` (index.html) and the asset layer's own redirects come from the asset layer with the
      // `_headers` set; the app's own responses carry securityHeadersFor(url), and the Worker sees this
      // plain-http loopback URL.
      const security =
        c.body === 'file' || c.body === 'redirect' || c.assetLayer === true
          ? undefined
          : securityHeadersFor(`http://127.0.0.1:${String(worker.port)}`);
      await expectRoutingCase(c, await send(c.path, c.headers), security);
    });
  }

  it('answers HEAD for a navigation with the shell headers and no body', async () => {
    const res = await send('/today', { 'sec-fetch-mode': 'navigate' }, 'HEAD');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-cache');
    expect(await res.text()).toBe('');
  });

  it('answers a non-GET request outside /api with the plain 404', async () => {
    const res = await send('/today', { 'sec-fetch-mode': 'navigate' }, 'POST');
    expect(res.status).toBe(404);
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  // m6 on workerd: a bodyless DELETE (no Content-Length, no Content-Type) and a POST with Content-Length: 0
  // pass the body rules and reach the session check (401), so the Worker sees no phantom body stream.
  it('lets bodyless DELETE and Content-Length: 0 POST requests through the body rules', async () => {
    const api = {
      [PROTOCOL_HEADER]: String(PROTOCOL_VERSION),
      [CLIENT_VERSION_HEADER]: MIN_CLIENT_VERSION,
      origin: 'http://localhost:8787',
    };
    const revoke = await send('/api/account/sessions/x', api, 'DELETE');
    expect(revoke.status).toBe(401);
    const logout = await send('/api/auth/logout', { ...api, 'content-length': '0' }, 'POST');
    expect(logout.status).toBe(401);
  });
});
