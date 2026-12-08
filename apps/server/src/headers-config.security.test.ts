import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { ExecutionContext } from 'hono';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { unstable_dev, unstable_readConfig, type Unstable_DevWorker } from 'wrangler';
import {
  CLIENT_VERSION_HEADER,
  MIN_CLIENT_VERSION,
  PROTOCOL_HEADER,
  PROTOCOL_VERSION,
} from '@castiron/core/sync';
import { createApp } from './app.ts';
import type { D1Like } from './db/d1.ts';
import { createNodeSqliteDb } from './db/node-sqlite.ts';
import { CSP } from './security-headers.ts';
import { createStaticHandler } from './static.ts';
import { testConfig } from './test/harness.ts';
import { makeAssetsFixture } from './test/routing.ts';
import workerEntry from './worker.ts';

const NODE_MAIN = resolve(import.meta.dirname, 'node.ts');
const WORKER_MAIN = resolve(import.meta.dirname, 'worker.ts');
const WRANGLER_CONFIG = resolve(import.meta.dirname, '../wrangler.jsonc');

const VALID_KEY_A = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8';
const VALID_KEY_B = 'ICEiIyQlJicoKSorLC0uLzAxMjM0NTY3ODk6Ozw9Pj8';

/** Literal baseline security headers from ADR-0005 §7 (independent of `./security-headers.ts`). */
const ADR_0005_CSP_BASE = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "font-src 'self'",
  "connect-src 'self' https://world.openfoodfacts.org https://search.openfoodfacts.org",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
].join('; ');

const ADR_0005_HTTPS_HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy': `${ADR_0005_CSP_BASE}; upgrade-insecure-requests`,
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=(), payment=(), usb=()',
};

const ADR_0005_HTTP_LOOPBACK_HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy': ADR_0005_CSP_BASE,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=(), payment=(), usb=()',
};

function cspDirectives(headerValue: string | null): Set<string> {
  if (headerValue === null || headerValue.trim() === '') return new Set();
  return new Set(
    headerValue
      .split(';')
      .map((part) => part.trim())
      .filter((part) => part.length > 0),
  );
}

function assertSecurityHeaders(
  res: Response,
  expected: Readonly<Record<string, string>>,
  label: string,
): void {
  expect(cspDirectives(res.headers.get('content-security-policy')), `${label} CSP`).toEqual(
    cspDirectives(expected['Content-Security-Policy'] ?? null),
  );
  for (const [name, value] of Object.entries(expected)) {
    if (name === 'Content-Security-Policy') continue;
    expect(res.headers.get(name), `${label}: ${name}`).toBe(value);
  }
  if (!('Strict-Transport-Security' in expected)) {
    expect(
      res.headers.get('strict-transport-security'),
      `${label}: no HSTS on http loopback`,
    ).toBeNull();
  }
}

function sendHttp(
  port: number,
  path: string,
  headers: Record<string, string> = {},
): Promise<Response> {
  return new Promise((resolvePromise, reject) => {
    const req = httpRequest({ host: '127.0.0.1', port, path, method: 'GET', headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('error', reject);
      res.on('end', () => {
        const out = new Headers();
        for (let i = 0; i < res.rawHeaders.length; i += 2) {
          out.append(res.rawHeaders[i] ?? '', res.rawHeaders[i + 1] ?? '');
        }
        resolvePromise(
          new Response(new Uint8Array(Buffer.concat(chunks)), {
            status: res.statusCode ?? 0,
            headers: out,
          }),
        );
      });
    });
    req.on('error', reject);
    req.end();
  });
}

describe('[SEC-28] startup secret and proxy misconfiguration fail-closed', () => {
  it('[SEC-28] stops Node with exit code 1 on missing/malformed PEPPER or WRAP_KEY or set TRUST_PROXY without leaking secret values', () => {
    const secretCanary = 'SUPER_SECRET_CANARY_DO_NOT_LOG_987654';
    const cases: readonly { label: string; env: Record<string, string>; expectName: string }[] = [
      {
        label: 'missing PEPPER',
        env: { WRAP_KEY: VALID_KEY_B, ORIGIN: 'https://castiron.test', ENVIRONMENT: 'production' },
        expectName: 'PEPPER',
      },
      {
        label: 'malformed PEPPER',
        env: {
          PEPPER: secretCanary,
          WRAP_KEY: VALID_KEY_B,
          ORIGIN: 'https://castiron.test',
          ENVIRONMENT: 'production',
        },
        expectName: 'PEPPER',
      },
      {
        label: 'missing WRAP_KEY',
        env: { PEPPER: VALID_KEY_A, ORIGIN: 'https://castiron.test', ENVIRONMENT: 'production' },
        expectName: 'WRAP_KEY',
      },
      {
        label: 'malformed WRAP_KEY',
        env: {
          PEPPER: VALID_KEY_A,
          WRAP_KEY: secretCanary,
          ORIGIN: 'https://castiron.test',
          ENVIRONMENT: 'production',
        },
        expectName: 'WRAP_KEY',
      },
      {
        label: 'deprecated TRUST_PROXY set',
        env: {
          PEPPER: VALID_KEY_A,
          WRAP_KEY: VALID_KEY_B,
          ORIGIN: 'https://castiron.test',
          ENVIRONMENT: 'production',
          TRUST_PROXY: secretCanary,
        },
        expectName: 'TRUST_PROXY',
      },
      {
        label: 'invalid TRUSTED_PROXIES',
        env: {
          PEPPER: VALID_KEY_A,
          WRAP_KEY: VALID_KEY_B,
          ORIGIN: 'https://castiron.test',
          ENVIRONMENT: 'production',
          TRUSTED_PROXIES: secretCanary,
        },
        expectName: 'TRUSTED_PROXIES',
      },
    ];

    for (const c of cases) {
      const proc = spawnSync(process.execPath, [NODE_MAIN], {
        env: {
          PATH: process.env['PATH'] ?? '',
          PORT: '0',
          DB_PATH: ':memory:',
          ...c.env,
        },
        encoding: 'utf8',
        timeout: 15_000,
      });
      expect(proc.status, c.label).toBe(1);
      const combined = `${proc.stdout}\n${proc.stderr}`;
      expect(combined, c.label).toContain(c.expectName);
      expect(combined, `${c.label} must never print canary`).not.toContain(secretCanary);
      expect(combined, `${c.label} must never print valid key A`).not.toContain(VALID_KEY_A);
      expect(combined, `${c.label} must never print valid key B`).not.toContain(VALID_KEY_B);
    }
  });

  it('[SEC-28] Worker returns generic 500 misconfiguredResponse with security headers and no-store, logging variable names and never values', async () => {
    const canaryValue = 'WORKER_SECRET_CANARY_NEVER_LOG_12345';
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const ctx = {
        waitUntil: () => undefined,
        passThroughOnException: () => undefined,
        props: {},
      } as unknown as ExecutionContext;
      const badEnv = {
        DB: {} as D1Like,
        ASSETS: { fetch: () => Promise.resolve(new Response('not used')) },
        PEPPER: canaryValue,
        WRAP_KEY: '',
        ORIGIN: 'https://castiron.test',
        ENVIRONMENT: 'production',
        TRUST_PROXY: canaryValue,
      };

      const res = await workerEntry.fetch(
        new Request('https://castiron.test/api/health'),
        badEnv,
        ctx,
      );
      expect(res.status).toBe(500);
      expect(res.headers.get('cache-control')).toBe('no-store');
      assertSecurityHeaders(res, ADR_0005_HTTPS_HEADERS, 'misconfigured Worker response');

      const bodyText = await res.text();
      expect(JSON.parse(bodyText)).toEqual({
        error: { code: 'server_error', message: 'Something went wrong' },
      });
      expect(bodyText).not.toContain(canaryValue);

      const logged = errSpy.mock.calls.map((args) => args.map(String).join(' ')).join('\n');
      expect(logged).toContain('config_invalid');
      expect(logged).toContain('PEPPER');
      expect(logged).toContain('WRAP_KEY');
      expect(logged).toContain('TRUST_PROXY');
      expect(logged).not.toContain(canaryValue);
    } finally {
      errSpy.mockRestore();
    }
  });
});

describe('[SEC-19] [SEC-24] ADR-0005 §7 security headers across Node and Miniflare Worker', () => {
  let assetsDir: string;
  let configDir: string;
  let worker: Unstable_DevWorker;
  let sqliteDb: ReturnType<typeof createNodeSqliteDb>;
  let nodeHttpsApp: ReturnType<typeof createApp>;

  const PATH_CASES: readonly {
    label: string;
    path: string;
    headers: Record<string, string>;
    expectedStatus: number;
    workerAssetLayer: boolean;
  }[] = [
    {
      label: 'root /',
      path: '/',
      headers: { 'sec-fetch-mode': 'navigate', accept: 'text/html' },
      expectedStatus: 200,
      workerAssetLayer: true,
    },
    {
      label: '/index.html redirect',
      path: '/index.html',
      headers: { 'sec-fetch-mode': 'navigate', accept: 'text/html' },
      expectedStatus: 307,
      workerAssetLayer: true,
    },
    {
      label: 'hashed asset /assets/app-abc123.js',
      path: '/assets/app-abc123.js',
      headers: { 'sec-fetch-mode': 'no-cors', accept: '*/*' },
      expectedStatus: 200,
      workerAssetLayer: true,
    },
    {
      label: '/manifest.webmanifest',
      path: '/manifest.webmanifest',
      headers: { 'sec-fetch-mode': 'cors', accept: 'application/manifest+json' },
      expectedStatus: 200,
      workerAssetLayer: true,
    },
    {
      label: '/data/manifest.json',
      path: '/data/manifest.json',
      headers: { 'sec-fetch-mode': 'cors', accept: 'application/json' },
      expectedStatus: 200,
      workerAssetLayer: true,
    },
    {
      label: 'API 200 /api/health',
      path: '/api/health',
      headers: {
        [PROTOCOL_HEADER]: String(PROTOCOL_VERSION),
        [CLIENT_VERSION_HEADER]: MIN_CLIENT_VERSION,
      },
      expectedStatus: 200,
      workerAssetLayer: false,
    },
    {
      label: 'API 404 /api/nope',
      path: '/api/nope',
      headers: { 'sec-fetch-mode': 'navigate', accept: 'text/html' },
      expectedStatus: 404,
      workerAssetLayer: false,
    },
    {
      label: 'malformed path /%zz',
      path: '/%zz',
      headers: { 'sec-fetch-mode': 'navigate', accept: 'text/html' },
      expectedStatus: 400,
      workerAssetLayer: false,
    },
  ];

  beforeAll(async () => {
    assetsDir = makeAssetsFixture();
    writeFileSync(join(assetsDir, 'manifest.webmanifest'), '{"name":"Castiron"}');

    sqliteDb = createNodeSqliteDb(':memory:');
    nodeHttpsApp = createApp({
      db: sqliteDb,
      config: testConfig(),
      version: '0.1.0',
      assets: createStaticHandler(assetsDir),
      hostCheck: true,
    });

    const wranglerCfg = unstable_readConfig({ config: WRANGLER_CONFIG }, { hideWarnings: true });
    configDir = mkdtempSync(join(tmpdir(), 'castiron-q2-wrangler-'));
    const testConfigPath = join(configDir, 'wrangler.json');
    writeFileSync(
      testConfigPath,
      JSON.stringify({
        name: wranglerCfg.name,
        main: WORKER_MAIN,
        compatibility_date: wranglerCfg.compatibility_date,
        compatibility_flags: wranglerCfg.compatibility_flags,
        assets: { ...wranglerCfg.assets, directory: assetsDir },
        d1_databases: wranglerCfg.d1_databases.map(({ binding, database_name, database_id }) => ({
          binding,
          database_name,
          database_id,
        })),
      }),
    );

    worker = await unstable_dev(WORKER_MAIN, {
      config: testConfigPath,
      local: true,
      persist: false,
      logLevel: 'none',
      vars: {
        PEPPER: VALID_KEY_A,
        WRAP_KEY: VALID_KEY_B,
        ORIGIN: 'http://localhost:8787',
        ENVIRONMENT: 'development',
      },
      experimental: { disableExperimentalWarning: true, disableDevRegistry: true },
    });
  }, 60_000);

  afterAll(async () => {
    await worker.stop();
    sqliteDb.close();
    rmSync(assetsDir, { recursive: true, force: true });
    rmSync(configDir, { recursive: true, force: true });
  });

  it('[SEC-19] keeps CSP free of unsafe-inline, unsafe-eval, and non-OFF third-party origins', () => {
    const directives = cspDirectives(CSP);
    expect(CSP).not.toContain('unsafe-inline');
    expect(CSP).not.toMatch(/(?<!wasm-)unsafe-eval/);
    expect(directives.has("script-src 'self' 'wasm-unsafe-eval'")).toBe(true);
    expect(directives.has("style-src 'self'")).toBe(true);
    expect(
      directives.has(
        "connect-src 'self' https://world.openfoodfacts.org https://search.openfoodfacts.org",
      ),
    ).toBe(true);
    expect(directives.has("object-src 'none'")).toBe(true);
    expect(directives.has("base-uri 'none'")).toBe(true);
    expect(directives.has("frame-ancestors 'none'")).toBe(true);
    expect(directives.has("form-action 'self'")).toBe(true);
  });

  for (const c of PATH_CASES) {
    it(`[SEC-24] Node HTTPS serves full ADR-0005 §7 headers on ${c.label}`, async () => {
      const res = await nodeHttpsApp.request(`https://castiron.test${c.path}`, {
        headers: { Host: 'castiron.test', ...c.headers },
      });
      expect(res.status).toBe(c.expectedStatus);
      assertSecurityHeaders(res, ADR_0005_HTTPS_HEADERS, `Node HTTPS ${c.label}`);
    });

    it(`[SEC-24] Miniflare Worker serves ADR-0005 §7 headers on ${c.label}`, async () => {
      const res = await sendHttp(worker.port, c.path, c.headers);
      expect(res.status).toBe(c.expectedStatus);
      const expected = c.workerAssetLayer ? ADR_0005_HTTPS_HEADERS : ADR_0005_HTTP_LOOPBACK_HEADERS;
      assertSecurityHeaders(res, expected, `Worker ${c.label}`);
    });
  }
});
