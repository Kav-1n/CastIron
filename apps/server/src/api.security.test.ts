import { Buffer } from 'node:buffer';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import {
  CLIENT_VERSION_HEADER,
  LIMITS,
  MIN_CLIENT_VERSION,
  PROTOCOL_HEADER,
  PROTOCOL_VERSION,
  V1_KDF,
} from '@castiron/core/sync';
import { afterEach, describe, expect, it } from 'vitest';
import {
  normalizeIp,
  normalizeSocketIp,
  parseTrustedProxies,
  resolveClientIp,
} from './client-ip.ts';
import { runDailyJob } from './jobs/daily.ts';
import { BACKENDS, useDb } from './test/backends.ts';
import {
  DAY,
  HOUR,
  MINUTE,
  TEST_ORIGIN,
  b64,
  blobOfBytes,
  expectNoSecretsInLogs,
  makeBlob,
  makeHarness,
  newCredentials,
  rand,
  resetBody,
  signedIn,
  uuid,
  type Harness,
} from './test/harness.ts';

const CANARY_USER = 'canarysec18user';
const CANARY_DEVICE = 'Canary-Sec18-iPhone';
const CANARY_IP = '203.0.113.199';

function sha256Base64Url(input: string): string {
  return createHash('sha256').update(input, 'utf8').digest('base64url');
}

function hmacBase64Url(pepper: Uint8Array, data: string): string {
  return createHmac('sha256', pepper).update(data, 'utf8').digest('base64url');
}

function hmacFirst16Base64Url(pepper: Uint8Array, data: string): string {
  return createHmac('sha256', pepper)
    .update(data, 'utf8')
    .digest()
    .subarray(0, 16)
    .toString('base64url');
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted[mid] ?? 0;
}

describe.each(BACKENDS)('server API security controls (%s)', (backend) => {
  const getDb = useDb(backend);
  let activeHarness: Harness | undefined;
  let activeCanaries: string[] = [];

  function track(h: Harness, extras: string[] = []): Harness {
    activeHarness = h;
    activeCanaries = [CANARY_USER, CANARY_DEVICE, CANARY_IP, ...extras];
    return h;
  }

  afterEach(() => {
    if (activeHarness !== undefined) {
      expectNoSecretsInLogs(activeHarness.logs, activeCanaries);
      for (const entry of activeHarness.logs) {
        const line = JSON.stringify(entry);
        expect(line.includes('\n') || line.includes('\r')).toBe(false);
      }
    }
    activeHarness = undefined;
    activeCanaries = [];
  });

  it('[SEC-23] enforces pipeline and handler error precedence, including 401 before 409 on push guard failure', async () => {
    const h = track(makeHarness(getDb(), { quotaBytes: 200 }, { hostCheck: true }));

    // 1. Unknown route/method -> 404 + no-store before Host, protocol, Content-Type, or Origin checks.
    const unknown = await h.app.request('https://castiron.test/api/does-not-exist', {
      method: 'POST',
      headers: {
        Host: 'evil.example',
        'Content-Type': 'text/plain',
        Origin: 'https://evil.example',
      },
      body: 'bad',
    });
    expect(unknown.status).toBe(404);
    expect(unknown.headers.get('Cache-Control')).toBe('no-store');

    // 2. Host check (403) precedes protocol version check (426).
    const badHost = await h.app.request('https://castiron.test/api/sync/push', {
      method: 'POST',
      headers: { Host: 'evil.example' },
      body: '{}',
    });
    expect(badHost.status).toBe(403);

    // 3. Protocol gate (426) precedes Content-Type / body size / Origin.
    const badProto = await h.app.request('https://castiron.test/api/sync/push', {
      method: 'POST',
      headers: {
        Host: 'castiron.test',
        'Content-Type': 'text/plain',
        Origin: 'https://evil.example',
      },
      body: 'not-json',
    });
    expect(badProto.status).toBe(426);

    const protoHeaders = {
      Host: 'castiron.test',
      [PROTOCOL_HEADER]: String(PROTOCOL_VERSION),
      [CLIENT_VERSION_HEADER]: MIN_CLIENT_VERSION,
    };

    // 4. Media-type check (400) precedes reading >1 MiB body stream and precedes Origin (403).
    // highWaterMark: 0 prevents ReadableStream construction from pre-pulling before app.request() inspects headers.
    let streamPulled = false;
    const unlabelledStream = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          streamPulled = true;
          controller.enqueue(new Uint8Array(LIMITS.maxBodyBytes + 1024));
          controller.close();
        },
      },
      { highWaterMark: 0 },
    );
    const unlabelledInit: RequestInit = {
      method: 'POST',
      headers: {
        ...protoHeaders,
        'Content-Type': 'text/plain',
        Origin: 'https://evil.example',
      },
      body: unlabelledStream,
      duplex: 'half',
    };
    const wrongMediaOversize = await h.app.request(
      'https://castiron.test/api/sync/push',
      unlabelledInit,
    );
    expect(wrongMediaOversize.status).toBe(400);
    expect(streamPulled).toBe(false);

    // 5. 1 MiB body limit (413) precedes JSON parsing (400), even with invalid JSON syntax.
    const oversizeBadJson = '{not-valid-json-' + 'x'.repeat(LIMITS.maxBodyBytes);
    const tooBig = await h.app.request('https://castiron.test/api/sync/push', {
      method: 'POST',
      headers: {
        ...protoHeaders,
        'Content-Type': 'application/json',
        Origin: TEST_ORIGIN,
      },
      body: oversizeBadJson,
    });
    expect(tooBig.status).toBe(413);

    // 6. Origin check (403) precedes session authentication (401).
    const badOrigin = await h.app.request('https://castiron.test/api/sync/push', {
      method: 'POST',
      headers: {
        ...protoHeaders,
        'Content-Type': 'application/json',
        Origin: 'https://evil.example',
      },
      body: '{invalid-json',
    });
    expect(badOrigin.status).toBe(403);

    // 7. Session auth (401) precedes JSON parsing (400), schema, limits, 422, 409, and 507.
    const unauthBadJson = await h.app.request('https://castiron.test/api/sync/push', {
      method: 'POST',
      headers: {
        ...protoHeaders,
        'Content-Type': 'application/json',
        Origin: TEST_ORIGIN,
      },
      body: '{invalid-json',
    });
    expect(unauthBadJson.status).toBe(401);

    // Register a real user and second device to verify handler-level precedence (400 -> 413 -> 422 -> 409 -> 507).
    const creds = newCredentials(CANARY_USER, CANARY_DEVICE);
    activeCanaries.push(
      creds.authKey,
      creds.recoveryAuthKey,
      creds.wrappedDekPw,
      creds.wrappedDekRec,
    );
    const devA = h.client(CANARY_IP);
    expect((await devA.register(creds)).status).toBe(200);

    // 8a. Invalid JSON -> 400.
    const badJson = await devA.call('POST', '/api/sync/push', undefined, { raw: '{bad-json' });
    expect(badJson.status).toBe(400);

    // 8b. Schema failure (empty changes) -> 400 before stale_key (dekGen: 99).
    const badSchema = await devA.call('POST', '/api/sync/push', {
      batchId: uuid(),
      dekGen: 99,
      changes: [],
    });
    expect(badSchema.status).toBe(400);

    // 8c. Blob framing mismatch (header dekGen 2 !== body dekGen 1, or bad version 0x02) -> 400 before count >200 (413).
    const wrongGenBlob = makeBlob(2);
    const badFraming = await devA.call('POST', '/api/sync/push', {
      batchId: uuid(),
      dekGen: 1,
      changes: Array.from({ length: LIMITS.maxChanges + 1 }, () => ({
        id: uuid(),
        baseSeq: 0,
        deleted: false,
        blob: wrongGenBlob,
      })),
    });
    expect(badFraming.status).toBe(400);

    const badVerBytes = randomBytes(48);
    badVerBytes[0] = 0x02;
    badVerBytes.writeUInt32BE(1, 1);
    const badVer = await devA.call('POST', '/api/sync/push', {
      batchId: uuid(),
      dekGen: 1,
      changes: [{ id: uuid(), baseSeq: 0, deleted: false, blob: b64(badVerBytes) }],
    });
    expect(badVer.status).toBe(400);

    // 9. Protocol count/size limits (413) precede batch_id_reused (422) and stale_key (409).
    const firstBatchId = uuid();
    const firstBlob = blobOfBytes(180, 1);
    activeCanaries.push(firstBlob);
    const okPush = await devA.call('POST', '/api/sync/push', {
      batchId: firstBatchId,
      dekGen: 1,
      changes: [{ id: uuid(), baseSeq: 0, deleted: false, blob: firstBlob }],
    });
    expect(okPush.status).toBe(200);

    const overCountWithReusedId = await devA.call('POST', '/api/sync/push', {
      batchId: firstBatchId,
      dekGen: 99,
      changes: Array.from({ length: LIMITS.maxChanges + 1 }, () => ({
        id: uuid(),
        baseSeq: 0,
        deleted: false,
        blob: makeBlob(99),
      })),
    });
    expect(overCountWithReusedId.status).toBe(413);

    // 10. batch_id_reused (422) precedes stale_key (409) and quota_exceeded (507).
    const reusedBatch = await devA.call('POST', '/api/sync/push', {
      batchId: firstBatchId,
      dekGen: 99,
      changes: [{ id: uuid(), baseSeq: 0, deleted: false, blob: makeBlob(99) }],
    });
    expect(reusedBatch.status).toBe(422);
    expect(reusedBatch.body).toMatchObject({ error: { code: 'batch_id_reused' } });

    // 11. Quota exceeded (507): firstBlob (240 base64url chars) already pushed bytes_used above soft quotaBytes (200),
    // so the next net-positive push is rejected with 507 quota_exceeded.
    const quotaHit = await devA.call('POST', '/api/sync/push', {
      batchId: uuid(),
      dekGen: 1,
      changes: [{ id: uuid(), baseSeq: 0, deleted: false, blob: makeBlob(1) }],
    });
    expect(quotaHit.status).toBe(507);
    expect(quotaHit.body).toMatchObject({ error: { code: 'quota_exceeded' } });

    // 12. stale_key (409) precedes quota_exceeded (507).
    const staleBeforeQuota = await devA.call('POST', '/api/sync/push', {
      batchId: uuid(),
      dekGen: 2,
      changes: [{ id: uuid(), baseSeq: 0, deleted: false, blob: makeBlob(2) }],
    });
    expect(staleBeforeQuota.status).toBe(409);
    expect(staleBeforeQuota.body).toMatchObject({ error: { code: 'stale_key' } });

    // 13. Failed push guard: if another device resets the account during pause('push'), devA's session is
    // revoked AND dek_gen becomes 2 -> guardFailure returns 401 BEFORE 409 stale_key.
    const devB = h.client('198.51.100.77');
    expect((await devB.login(creds)).status).toBe(200);
    // Shrink/delete existing records or raise config not needed if we reset on devB inside pause('pushHash').
    h.onPause('pushHash', async () => {
      const next = newCredentials(CANARY_USER, 'Reset Device');
      const r = await devB.call('POST', '/api/account/reset', resetBody(CANARY_USER, next));
      expect(r.status).toBe(200);
    });
    const racedPush = await devA.call('POST', '/api/sync/push', {
      batchId: uuid(),
      dekGen: 1,
      changes: [{ id: uuid(), baseSeq: 0, deleted: false, blob: makeBlob(1) }],
    });
    expect(racedPush.status).toBe(401);
    expect(racedPush.body).toMatchObject({ error: { code: 'unauthorized' } });

    // And if the SAME session resets during pause('push'), session stays valid while dek_gen becomes 3 -> 409 stale_key.
    const creds3 = newCredentials(CANARY_USER, 'Gen3');
    h.onPause('push', async () => {
      const r = await devB.call('POST', '/api/account/reset', resetBody(CANARY_USER, creds3));
      expect(r.status).toBe(200);
    });
    const sameSessionRace = await devB.call('POST', '/api/sync/push', {
      batchId: uuid(),
      dekGen: 2,
      changes: [{ id: uuid(), baseSeq: 0, deleted: false, blob: makeBlob(2) }],
    });
    expect(sameSessionRace.status).toBe(409);
    expect(sameSessionRace.body).toMatchObject({ error: { code: 'stale_key' } });
  });

  it('[SEC-23] enforces exact count, body byte (Content-Length and chunked), blob char, and Content-Type boundaries', async () => {
    const h = track(makeHarness(getDb()));
    const { client } = await signedIn(h, CANARY_USER);

    // 200 changes allowed, 201 changes -> 413.
    const at200 = await client.call('POST', '/api/sync/push', {
      batchId: uuid(),
      dekGen: 1,
      changes: Array.from({ length: 200 }, () => ({
        id: uuid(),
        baseSeq: 0,
        deleted: false,
        blob: makeBlob(1),
      })),
    });
    expect(at200.status).toBe(200);

    const at201 = await client.call('POST', '/api/sync/push', {
      batchId: uuid(),
      dekGen: 1,
      changes: Array.from({ length: 201 }, () => ({
        id: uuid(),
        baseSeq: 0,
        deleted: false,
        blob: makeBlob(1),
      })),
    });
    expect(at201.status).toBe(413);

    // 87,382 base64url chars (65,536 decoded bytes) allowed; 87,383 base64url chars -> rejected (400/413).
    const maxBlob = blobOfBytes(65_536, 1);
    expect(maxBlob.length).toBe(LIMITS.maxBlobChars);
    expect(LIMITS.maxBlobChars).toBe(87_382);

    const okMaxBlob = await client.call('POST', '/api/sync/push', {
      batchId: uuid(),
      dekGen: 1,
      changes: [{ id: uuid(), baseSeq: 0, deleted: false, blob: maxBlob }],
    });
    expect(okMaxBlob.status).toBe(200);

    const overBlob65537 = blobOfBytes(65_537, 1);
    expect(overBlob65537.length).toBe(87_383);
    const tooLargeBlob = await client.call('POST', '/api/sync/push', {
      batchId: uuid(),
      dekGen: 1,
      changes: [{ id: uuid(), baseSeq: 0, deleted: false, blob: overBlob65537 }],
    });
    expect(tooLargeBlob.status).toBe(413);

    // Exact 1,048,576-byte body passes; 1,048,577-byte body -> 413 (both with Content-Length and chunked stream without Content-Length).
    const baseBodyObj = {
      batchId: uuid(),
      dekGen: 1,
      changes: [{ id: uuid(), baseSeq: 0, deleted: false, blob: makeBlob(1) }],
    };
    const baseJson = JSON.stringify(baseBodyObj);
    const padExact = ' '.repeat(LIMITS.maxBodyBytes - Buffer.byteLength(baseJson, 'utf8'));
    const exact1MiB = baseJson + padExact;
    expect(Buffer.byteLength(exact1MiB, 'utf8')).toBe(1_048_576);

    const resExact = await client.call('POST', '/api/sync/push', undefined, { raw: exact1MiB });
    expect(resExact.status).toBe(200);

    const over1MiB = exact1MiB + ' ';
    expect(Buffer.byteLength(over1MiB, 'utf8')).toBe(1_048_577);
    const resOver = await client.call('POST', '/api/sync/push', undefined, { raw: over1MiB });
    expect(resOver.status).toBe(413);

    // Chunked stream without Content-Length header over 1,048,576 bytes -> 413.
    const chunkA = new TextEncoder().encode(exact1MiB.slice(0, 600_000));
    const chunkB = new TextEncoder().encode(exact1MiB.slice(600_000) + ' ');
    let idx = 0;
    const chunks = [chunkA, chunkB];
    const chunkedStream = new ReadableStream<Uint8Array>({
      pull(controller) {
        const next = chunks[idx++];
        if (next !== undefined) controller.enqueue(next);
        else controller.close();
      },
    });
    const chunkedInit: RequestInit = {
      method: 'POST',
      headers: {
        [PROTOCOL_HEADER]: String(PROTOCOL_VERSION),
        [CLIENT_VERSION_HEADER]: MIN_CLIENT_VERSION,
        Origin: TEST_ORIGIN,
        'Content-Type': 'application/json',
        Cookie: `__Host-sid=${client.cookie ?? ''}`,
      },
      body: chunkedStream,
      duplex: 'half',
    };
    const chunkedRes = await h.app.request(`${TEST_ORIGIN}/api/sync/push`, chunkedInit);
    expect(chunkedRes.status).toBe(413);

    // Content-Type matrix: missing with body, wrong media types, and parameterized JSON.
    const validPrelogin = JSON.stringify({ username: CANARY_USER });
    for (const badType of [
      undefined,
      '',
      'text/plain',
      'application/x-www-form-urlencoded',
      'multipart/form-data; boundary=xyz',
      'application/ld+json',
    ]) {
      const headers: Record<string, string> = {
        [PROTOCOL_HEADER]: String(PROTOCOL_VERSION),
        [CLIENT_VERSION_HEADER]: MIN_CLIENT_VERSION,
        Origin: TEST_ORIGIN,
        'CF-Connecting-IP': '198.51.100.200',
      };
      if (badType !== undefined) headers['Content-Type'] = badType;
      const res = await h.app.request(`${TEST_ORIGIN}/api/auth/prelogin`, {
        method: 'POST',
        headers,
        body: validPrelogin,
      });
      expect(res.status, `Content-Type: ${String(badType)}`).toBe(400);
    }

    for (const goodType of [
      'application/json',
      'application/json; charset=utf-8',
      'APPLICATION/JSON; Charset="UTF-8"',
    ]) {
      const res = await h.app.request(`${TEST_ORIGIN}/api/auth/prelogin`, {
        method: 'POST',
        headers: {
          [PROTOCOL_HEADER]: String(PROTOCOL_VERSION),
          [CLIENT_VERSION_HEADER]: MIN_CLIENT_VERSION,
          Origin: TEST_ORIGIN,
          'CF-Connecting-IP': '198.51.100.201',
          'Content-Type': goodType,
        },
        body: validPrelogin,
      });
      expect(res.status, `Content-Type: ${goodType}`).toBe(200);
    }
  });

  it('[SEC-12] enforces originCheck CSRF and hostCheck across every non-GET/HEAD route', async () => {
    const h = track(makeHarness(getDb(), {}, { hostCheck: true }));
    const nonGetRoutes: readonly { method: string; path: string; hasBody: boolean }[] = [
      { method: 'POST', path: '/api/auth/prelogin', hasBody: true },
      { method: 'POST', path: '/api/auth/register', hasBody: true },
      { method: 'POST', path: '/api/auth/login', hasBody: true },
      { method: 'POST', path: '/api/auth/logout', hasBody: false },
      { method: 'POST', path: '/api/auth/recover/start', hasBody: true },
      { method: 'POST', path: '/api/auth/recover/finish', hasBody: true },
      { method: 'POST', path: '/api/account/passphrase', hasBody: true },
      { method: 'POST', path: '/api/account/recovery-kit', hasBody: true },
      { method: 'POST', path: '/api/account/reset', hasBody: true },
      { method: 'DELETE', path: '/api/account', hasBody: true },
      {
        method: 'DELETE',
        path: '/api/account/sessions/00000000-0000-4000-8000-000000000000',
        hasBody: false,
      },
      { method: 'POST', path: '/api/sync/push', hasBody: true },
    ];

    for (const route of nonGetRoutes) {
      const baseHeaders: Record<string, string> = {
        Host: 'castiron.test',
        [PROTOCOL_HEADER]: String(PROTOCOL_VERSION),
        [CLIENT_VERSION_HEADER]: MIN_CLIENT_VERSION,
        ...(route.hasBody ? { 'Content-Type': 'application/json' } : {}),
      };
      const body = route.hasBody ? '{}' : undefined;

      // Wrong Origin -> 403
      const wrongOrigin = await h.app.request(`${TEST_ORIGIN}${route.path}`, {
        method: route.method,
        headers: {
          ...baseHeaders,
          Origin: 'https://attacker.example',
          'Sec-Fetch-Site': 'same-origin',
        },
        ...(body !== undefined ? { body } : {}),
      });
      expect(wrongOrigin.status, `${route.method} ${route.path} wrong Origin`).toBe(403);

      // Null Origin (sandboxed iframe / data: URI) -> 403
      const nullOrigin = await h.app.request(`${TEST_ORIGIN}${route.path}`, {
        method: route.method,
        headers: { ...baseHeaders, Origin: 'null', 'Sec-Fetch-Site': 'same-origin' },
        ...(body !== undefined ? { body } : {}),
      });
      expect(nullOrigin.status, `${route.method} ${route.path} null Origin`).toBe(403);

      // Absent Origin without Sec-Fetch-Site -> 403
      const noOriginNoFetch = await h.app.request(`${TEST_ORIGIN}${route.path}`, {
        method: route.method,
        headers: baseHeaders,
        ...(body !== undefined ? { body } : {}),
      });
      expect(noOriginNoFetch.status, `${route.method} ${route.path} absent Origin`).toBe(403);

      // Absent Origin with Sec-Fetch-Site: cross-site or same-site -> 403
      for (const site of ['cross-site', 'same-site', 'none']) {
        const crossFetch = await h.app.request(`${TEST_ORIGIN}${route.path}`, {
          method: route.method,
          headers: { ...baseHeaders, 'Sec-Fetch-Site': site },
          ...(body !== undefined ? { body } : {}),
        });
        expect(crossFetch.status, `${route.method} ${route.path} Sec-Fetch-Site=${site}`).toBe(403);
      }

      // Absent Origin WITH Sec-Fetch-Site: same-origin -> passes originCheck (reaches 400 or 401, never 403).
      const sameOriginFetch = await h.app.request(`${TEST_ORIGIN}${route.path}`, {
        method: route.method,
        headers: { ...baseHeaders, 'Sec-Fetch-Site': 'same-origin' },
        ...(body !== undefined ? { body } : {}),
      });
      expect(sameOriginFetch.status, `${route.method} ${route.path} same-origin`).not.toBe(403);
    }

    // CORS preflight OPTIONS has no registered route -> rejected 404 before CORS could ever grant cross-origin access.
    const optionsRes = await h.app.request(`${TEST_ORIGIN}/api/sync/push`, {
      method: 'OPTIONS',
      headers: { Host: 'castiron.test', Origin: 'https://attacker.example' },
    });
    expect(optionsRes.status).toBe(404);
    expect(optionsRes.headers.get('Access-Control-Allow-Origin')).toBeNull();

    // Host header attacks on Node entry: wrong host, non-default port, userinfo, path injection.
    for (const badHost of [
      'evil.example',
      'castiron.test.evil.example',
      'castiron.test:8443',
      'user:pass@castiron.test',
      'castiron.test/evil',
      'localhost:8787',
    ]) {
      const res = await h.app.request(`${TEST_ORIGIN}/api/sync/pull?since=0`, {
        headers: {
          Host: badHost,
          [PROTOCOL_HEADER]: String(PROTOCOL_VERSION),
          [CLIENT_VERSION_HEADER]: MIN_CLIENT_VERSION,
        },
      });
      expect(res.status, `Host: ${badHost}`).toBe(403);
    }

    // Default port :443 on https://castiron.test is canonicalized and passes hostCheck (reaching 401 session check).
    const defaultPort = await h.app.request(`${TEST_ORIGIN}/api/sync/pull?since=0`, {
      headers: {
        Host: 'castiron.test:443',
        [PROTOCOL_HEADER]: String(PROTOCOL_VERSION),
        [CLIENT_VERSION_HEADER]: MIN_CLIENT_VERSION,
      },
    });
    expect(defaultPort.status).toBe(401);
  });

  it('[SEC-20] sets __Host-sid with Secure/HttpOnly/SameSite=Strict/Path=/ in production HTTPS and plain sid only on dev loopback', async () => {
    const prod = track(
      makeHarness(getDb(), { origin: 'https://castiron.test', environment: 'production' }),
    );
    const creds = newCredentials(CANARY_USER, CANARY_DEVICE);
    const prodClient = prod.client(CANARY_IP);
    const prodReg = await prodClient.register(creds);
    expect(prodReg.status).toBe(200);
    const prodCookie = prodReg.headers.getSetCookie()[0] ?? '';
    expect(prodCookie).toMatch(/^__Host-sid=[A-Za-z0-9_-]{43};/);
    expect(prodCookie).toContain('HttpOnly');
    expect(prodCookie).toContain('Secure');
    expect(prodCookie).toContain('SameSite=Strict');
    expect(prodCookie).toContain('Path=/');
    expect(prodCookie.toLowerCase()).not.toContain('domain=');
    activeCanaries.push(prodClient.cookie ?? '');

    // Development on http://localhost uses plain sid without Secure and without Domain.
    const dev = makeHarness(getDb(), {
      origin: 'http://localhost:4962',
      environment: 'development',
    });
    const devCreds = newCredentials('devcookieuser', 'Dev Browser');
    const devRes = await dev.app.request('http://localhost:4962/api/auth/register', {
      method: 'POST',
      headers: {
        [PROTOCOL_HEADER]: String(PROTOCOL_VERSION),
        [CLIENT_VERSION_HEADER]: MIN_CLIENT_VERSION,
        Origin: 'http://localhost:4962',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(devCreds),
    });
    expect(devRes.status).toBe(200);
    const devCookie = devRes.headers.getSetCookie()[0] ?? '';
    expect(devCookie).toMatch(/^sid=[A-Za-z0-9_-]{43};/);
    expect(devCookie).toContain('HttpOnly');
    expect(devCookie).toContain('SameSite=Strict');
    expect(devCookie).toContain('Path=/');
    expect(devCookie).not.toContain('Secure');
    expect(devCookie.toLowerCase()).not.toContain('domain=');
  });

  it('[SEC-21] [SEC-22] stores only SHA-256(token), rotates on login, enforces 60d sliding / 400d absolute / hourly touch, and revokes on credential change', async () => {
    const h = track(makeHarness(getDb()));
    const creds = newCredentials(CANARY_USER, CANARY_DEVICE);
    const dev1 = h.client('198.51.100.10');
    expect((await dev1.register(creds)).status).toBe(200);
    const token1 = dev1.cookie ?? '';
    activeCanaries.push(token1);

    // 32 random bytes -> 43 base64url chars, decodes to 32 bytes; DB stores only SHA-256(token).
    expect(token1).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(token1, 'base64url').byteLength).toBe(32);

    const row1 = await h.db.first<{
      id: string;
      token_hash: string;
      created_at: number;
      last_used_at: number;
      expires_at: number;
      absolute_expires_at: number;
    }>(
      'SELECT id, token_hash, created_at, last_used_at, expires_at, absolute_expires_at FROM sessions WHERE id IS NOT NULL',
    );
    expect(row1).not.toBeNull();
    expect(row1?.token_hash).toBe(sha256Base64Url(token1));
    expect(JSON.stringify(row1)).not.toContain(token1);
    expect((row1?.expires_at ?? 0) - (row1?.created_at ?? 0)).toBe(60 * DAY);
    expect((row1?.absolute_expires_at ?? 0) - (row1?.created_at ?? 0)).toBe(400 * DAY);

    // Second login creates a new session id and new token.
    const dev2 = h.client('198.51.100.11');
    expect((await dev2.login(creds)).status).toBe(200);
    expect(dev2.cookie).not.toBe(token1);
    activeCanaries.push(dev2.cookie ?? '');
    const listBefore = await dev1.call<{ sessions: { id: string; current: boolean }[] }>(
      'GET',
      '/api/account/sessions',
    );
    expect(listBefore.status).toBe(200);
    expect(listBefore.body.sessions).toHaveLength(2);

    // Hourly last_used_at throttling: at +30m last_used_at does NOT write; at +61m it writes and slides expires_at.
    const tStart = h.clock.now;
    h.clock.advance(30 * MINUTE);
    expect((await dev1.call('GET', '/api/sync/pull?since=0')).status).toBe(200);
    const after30m = await h.db.first<{ last_used_at: number; expires_at: number }>(
      'SELECT last_used_at, expires_at FROM sessions WHERE id = ?1',
      [row1?.id ?? ''],
    );
    expect(after30m?.last_used_at).toBe(tStart);

    h.clock.advance(31 * MINUTE);
    expect((await dev1.call('GET', '/api/sync/pull?since=0')).status).toBe(200);
    const after61m = await h.db.first<{ last_used_at: number; expires_at: number }>(
      'SELECT last_used_at, expires_at FROM sessions WHERE id = ?1',
      [row1?.id ?? ''],
    );
    expect(after61m?.last_used_at).toBe(h.clock.now);
    expect(after61m?.expires_at).toBe(h.clock.now + 60 * DAY);

    // Idle >60 days on dev2 (created at tStart) -> 401 everywhere, while dev1 (slid at +61m to tStart + 61m + 60d) still has 10m left -> 200!
    h.clock.advance(60 * DAY - 10 * MINUTE);
    for (const [method, path, body] of [
      ['GET', '/api/sync/pull?since=0', undefined],
      [
        'POST',
        '/api/sync/push',
        {
          batchId: uuid(),
          dekGen: 1,
          changes: [{ id: uuid(), baseSeq: 0, deleted: false, blob: makeBlob(1) }],
        },
      ],
      ['GET', '/api/account/sessions', undefined],
      ['POST', '/api/account/passphrase', {}],
      ['POST', '/api/account/recovery-kit', {}],
      ['POST', '/api/account/reset', {}],
      ['DELETE', '/api/account', {}],
      ['DELETE', `/api/account/sessions/${row1?.id ?? uuid()}`, undefined],
    ] as const) {
      const r = await dev2.call(method, path, body);
      expect(r.status, `expired dev2 on ${method} ${path}`).toBe(401);
    }

    // dev1 was touched at +61m, so at tStart + 60d + 51m it still has 10m left and slides forward!
    expect((await dev1.call('GET', '/api/sync/pull?since=0')).status).toBe(200);

    // Keep sliding dev1 every 30 days until >400 days from tStart -> absolute 400-day cap forces 401!
    for (let step = 0; step < 11; step += 1) {
      h.clock.advance(30 * DAY);
      expect((await dev1.call('GET', '/api/sync/pull?since=0')).status).toBe(200);
    }
    // Now at 60d + 51m + 330d = 390d + 51m (< 400d); advancing 10 more days crosses 400d absolute cap!
    h.clock.advance(10 * DAY);
    expect((await dev1.call('GET', '/api/sync/pull?since=0')).status).toBe(401);

    // Passphrase change revokes other sessions; recovery revokes all existing sessions.
    const devA = h.client('198.51.100.12');
    const devB = h.client('198.51.100.13');
    expect((await devA.login(creds)).status).toBe(200);
    expect((await devB.login(creds)).status).toBe(200);

    const nextPw = newCredentials(CANARY_USER, CANARY_DEVICE);
    const pwRes = await devA.call('POST', '/api/account/passphrase', {
      oldAuthKey: creds.authKey,
      salt: nextPw.salt,
      kdf: nextPw.kdf,
      authKey: nextPw.authKey,
      wrappedDekPw: nextPw.wrappedDekPw,
    });
    expect(pwRes.status).toBe(200);
    expect((await devA.call('GET', '/api/sync/pull?since=0')).status).toBe(200);
    expect((await devB.call('GET', '/api/sync/pull?since=0')).status).toBe(401);

    // Recovery revokes devA too and mints a fresh session for the recovering client.
    const devRec = h.client('198.51.100.14');
    const startRes = await devRec.call<{ token: string }>('POST', '/api/auth/recover/start', {
      username: CANARY_USER,
      recoveryAuthKey: creds.recoveryAuthKey,
    });
    expect(startRes.status).toBe(200);
    const recoveredCreds = newCredentials(CANARY_USER, 'Recovered Phone');
    const finishRes = await devRec.call('POST', '/api/auth/recover/finish', {
      token: startRes.body.token,
      salt: recoveredCreds.salt,
      kdf: recoveredCreds.kdf,
      authKey: recoveredCreds.authKey,
      wrappedDekPw: recoveredCreds.wrappedDekPw,
      recoveryAuthKey: recoveredCreds.recoveryAuthKey,
      wrappedDekRec: recoveredCreds.wrappedDekRec,
      deviceName: 'Recovered Phone',
    });
    expect(finishRes.status).toBe(200);
    expect((await devA.call('GET', '/api/sync/pull?since=0')).status).toBe(401);
    expect((await devRec.call('GET', '/api/sync/pull?since=0')).status).toBe(200);
  });

  it('[SEC-26] [SEC-41] scopes every query to session userId, rejects userId in bodies, blocks cross-user session revoke, and parameterizes SQL', async () => {
    const h = track(makeHarness(getDb()));
    const alice = await signedIn(h, CANARY_USER);
    const bob = await signedIn(h, 'bobsec26');

    const sharedRecordId = uuid();
    const aliceBlob = makeBlob(1);
    const bobBlob = makeBlob(1);
    activeCanaries.push(aliceBlob, bobBlob);

    expect(
      (
        await alice.client.call('POST', '/api/sync/push', {
          batchId: uuid(),
          dekGen: 1,
          changes: [{ id: sharedRecordId, baseSeq: 0, deleted: false, blob: aliceBlob }],
        })
      ).status,
    ).toBe(200);

    // Bob cannot see Alice's record via pull.
    const bobPullEmpty = await bob.client.call<{ changes: unknown[] }>(
      'GET',
      '/api/sync/pull?since=0',
    );
    expect(bobPullEmpty.status).toBe(200);
    expect(bobPullEmpty.body.changes).toEqual([]);

    // Bob pushing the same record UUID writes only to Bob's composite (user_id, id) partition; Alice's blob is untouched.
    expect(
      (
        await bob.client.call('POST', '/api/sync/push', {
          batchId: uuid(),
          dekGen: 1,
          changes: [{ id: sharedRecordId, baseSeq: 0, deleted: false, blob: bobBlob }],
        })
      ).status,
    ).toBe(200);

    const alicePull = await alice.client.call<{ changes: { id: string; blob: string }[] }>(
      'GET',
      '/api/sync/pull?since=0',
    );
    expect(alicePull.body.changes).toHaveLength(1);
    expect(alicePull.body.changes[0]?.blob).toBe(aliceBlob);

    // Injecting userId in JSON request bodies is rejected as 400 by strict schemas (never honoured).
    const bodyWithUserId = await bob.client.call('POST', '/api/sync/push', {
      userId: alice.userId,
      batchId: uuid(),
      dekGen: 1,
      changes: [{ id: uuid(), baseSeq: 0, deleted: false, blob: bobBlob }],
    });
    expect(bodyWithUserId.status).toBe(400);

    const deleteWithUserId = await bob.client.call('DELETE', '/api/account', {
      userId: alice.userId,
      authKey: bob.creds.authKey,
    });
    expect(deleteWithUserId.status).toBe(400);

    // Bob revoking Alice's session id gets 404 and Alice stays signed in.
    const aliceSessions = await alice.client.call<{ sessions: { id: string }[] }>(
      'GET',
      '/api/account/sessions',
    );
    const aliceSessionId = aliceSessions.body.sessions[0]?.id ?? '';
    expect(aliceSessionId).not.toBe('');

    const crossRevoke = await bob.client.call('DELETE', `/api/account/sessions/${aliceSessionId}`);
    expect(crossRevoke.status).toBe(404);
    expect((await alice.client.call('GET', '/api/sync/pull?since=0')).status).toBe(200);

    // SQL injection & CRLF payloads: control chars in deviceName are rejected 400 at schema boundary;
    // printable SQLi syntax in deviceName and URL params executes strictly via bound ?N parameters.
    const crlfDevice = 'iPhone\r\n{"injected":true}';
    expect(
      (await h.client('198.51.100.54').register(newCredentials('crlftestuser', crlfDevice))).status,
    ).toBe(400);

    const sqliDevice = "iPhone'); DROP TABLE users; --";
    activeCanaries.push(sqliDevice);
    const sqliCreds = newCredentials('sqlitestuser', sqliDevice);
    const sqliClient = h.client('198.51.100.55');
    expect((await sqliClient.register(sqliCreds)).status).toBe(200);
    const listed = await sqliClient.call<{ sessions: { deviceName: string }[] }>(
      'GET',
      '/api/account/sessions',
    );
    expect(listed.body.sessions[0]?.deviceName).toBe(sqliDevice);
    const badRevokeParam = await sqliClient.call(
      'DELETE',
      `/api/account/sessions/${encodeURIComponent("' OR '1'='1")}`,
    );
    expect([400, 404]).toContain(badRevokeParam.status);
    const usersLeft = await h.db.first<{ n: number }>('SELECT COUNT(*) AS n FROM users');
    expect(usersLeft?.n).toBe(3);
  });

  it('[SEC-13] prevents account enumeration: deterministic fake salt, uniform 401, and signup_closed before username_taken', async () => {
    const h = track(makeHarness(getDb(), { syncRatePerMin: 1000 }));
    const alice = await signedIn(h, CANARY_USER);

    // Prelogin for unknown user returns exact same keys/shape and deterministic HMAC(PEPPER, "salt|" + username)[0..16].
    const unknownPre1 = await h
      .client('198.51.100.60')
      .call<{ salt: string; kdf: unknown }>('POST', '/api/auth/prelogin', {
        username: 'No_Such_User',
      });
    const unknownPre2 = await h
      .client('198.51.100.61')
      .call<{ salt: string; kdf: unknown }>('POST', '/api/auth/prelogin', {
        username: 'no_such_user',
      });
    const knownPre = await h
      .client('198.51.100.62')
      .call<{ salt: string; kdf: unknown }>('POST', '/api/auth/prelogin', {
        username: CANARY_USER,
      });
    expect(unknownPre1.status).toBe(200);
    expect(Object.keys(unknownPre1.body).sort()).toEqual(['kdf', 'salt']);
    expect(Object.keys(knownPre.body).sort()).toEqual(['kdf', 'salt']);
    expect(unknownPre1.body.kdf).toEqual(V1_KDF);
    expect(unknownPre1.body.salt).toBe(unknownPre2.body.salt);
    expect(unknownPre1.body.salt).toBe(hmacFirst16Base64Url(h.config.pepper, 'salt|no_such_user'));

    // Uniform 401 body across unknown login, wrong authKey, unknown recover/start, wrong recoveryAuthKey, and bad cookie.
    const c1 = await h.client('198.51.100.63').call('POST', '/api/auth/login', {
      username: 'ghost_user',
      authKey: rand(32),
      deviceName: 'Web',
    });
    const c2 = await h.client('198.51.100.64').call('POST', '/api/auth/login', {
      username: CANARY_USER,
      authKey: rand(32),
      deviceName: 'Web',
    });
    const c3 = await h.client('198.51.100.65').call('POST', '/api/auth/recover/start', {
      username: 'ghost_user',
      recoveryAuthKey: rand(32),
    });
    const c4 = await h.client('198.51.100.66').call('POST', '/api/auth/recover/start', {
      username: CANARY_USER,
      recoveryAuthKey: rand(32),
    });
    const badCookieClient = h.client('198.51.100.67');
    badCookieClient.cookie = rand(32);
    const c5 = await badCookieClient.call('GET', '/api/sync/pull?since=0');

    for (const r of [c1, c2, c3, c4, c5]) {
      expect(r.status).toBe(401);
      expect(r.body).toEqual(c1.body);
      expect(r.body).toMatchObject({ error: { code: 'unauthorized' } });
    }

    // Open signup reveals 409 username_taken on taken username; closed signup (allowSignup: false or maxUsers) returns 403 signup_closed first.
    const dupOpen = await h.client('198.51.100.68').register(newCredentials(CANARY_USER));
    expect(dupOpen.status).toBe(409);
    expect(dupOpen.body).toMatchObject({ error: { code: 'username_taken' } });

    const closed = makeHarness(getDb(), { allowSignup: false });
    const dupClosed = await closed
      .client('198.51.100.69')
      .register(newCredentials(alice.creds.username));
    expect(dupClosed.status).toBe(403);
    expect(dupClosed.body).toMatchObject({ error: { code: 'signup_closed' } });

    const full = makeHarness(getDb(), { allowSignup: true, maxUsers: 1 });
    const dupFull = await full
      .client('198.51.100.70')
      .register(newCredentials(alice.creds.username));
    expect(dupFull.status).toBe(403);
    expect(dupFull.body).toMatchObject({ error: { code: 'signup_closed' } });
  });

  it('[SEC-3] [SEC-14] enforces per-IP limits, per-username doubling lockouts (1h cap), HMAC-only IP storage, and daily cleanup', async () => {
    const h = track(makeHarness(getDb()));
    const { client: authed, creds } = await signedIn(h, CANARY_USER);

    // 1. Shared per-IP limit: 10 auth requests / 60s across prelogin, login, recover/start, register; 11th -> 429 + Retry-After.
    const sameIp = h.client(CANARY_IP);
    for (let i = 0; i < 4; i += 1) {
      expect(
        (await sameIp.call('POST', '/api/auth/prelogin', { username: `usr${String(i)}` })).status,
      ).toBe(200);
    }
    for (let i = 0; i < 3; i += 1) {
      expect(
        (
          await sameIp.call('POST', '/api/auth/login', {
            username: `usr${String(i)}`,
            authKey: rand(32),
            deviceName: 'Web',
          })
        ).status,
      ).toBe(401);
    }
    for (let i = 0; i < 3; i += 1) {
      expect(
        (
          await sameIp.call('POST', '/api/auth/recover/start', {
            username: `usr${String(i)}`,
            recoveryAuthKey: rand(32),
          })
        ).status,
      ).toBe(401);
    }
    const ip11 = await sameIp.call('POST', '/api/auth/prelogin', { username: 'usr99' });
    expect(ip11.status).toBe(429);
    expect(Number(ip11.headers.get('Retry-After'))).toBeGreaterThan(0);

    // 2. Per-username failure counter across login, recover/start, and authenticated reauth -> doubling lockouts: 15m -> 30m -> 60m -> 60m cap.
    const expectedLockMinutes = [15, 30, 60, 60];
    for (const lockMin of expectedLockMinutes) {
      for (let fail = 0; fail < 10; fail += 1) {
        const probe = h.client(`192.0.2.${String(((lockMin + fail) % 250) + 1)}`);
        if (fail < 4) {
          const r = await probe.call('POST', '/api/auth/login', {
            username: CANARY_USER,
            authKey: rand(32),
            deviceName: 'Guess',
          });
          expect(r.status).toBe(401);
        } else if (fail < 7) {
          const r = await probe.call('POST', '/api/auth/recover/start', {
            username: CANARY_USER,
            recoveryAuthKey: rand(32),
          });
          expect(r.status).toBe(401);
        } else {
          // Authenticated reauth failures also share the username failure counter!
          const r = await authed.call('DELETE', '/api/account', { authKey: rand(32) });
          expect(r.status).toBe(401);
        }
      }
      // Locked out even with the RIGHT credentials!
      const lockedLogin = await h.client('198.51.100.222').login(creds);
      expect(lockedLogin.status).toBe(429);
      const retrySec = Number(lockedLogin.headers.get('Retry-After'));
      expect(retrySec).toBe(lockMin * 60);

      // Advance just past the lockout (staying within the 24h strike memory window).
      h.clock.advance(lockMin * MINUTE + 1_000);
    }

    // 3. Unknown username also locks out identically after 10 failures (no existence oracle via lockout).
    for (let i = 0; i < 10; i += 1) {
      const r = await h.client(`198.18.0.${String(i + 1)}`).call('POST', '/api/auth/login', {
        username: 'never_registered',
        authKey: rand(32),
        deviceName: 'Bot',
      });
      expect(r.status).toBe(401);
    }
    const ghostLocked = await h.client('198.18.0.99').call('POST', '/api/auth/login', {
      username: 'never_registered',
      authKey: rand(32),
      deviceName: 'Bot',
    });
    expect(ghostLocked.status).toBe(429);

    // 4. Rate-limit rows hold only HMAC-SHA256(pepper, ...) keys, never raw IP or username, and runDailyJob purges expired rows.
    const rlRows = await h.db.all<{ key: string }>('SELECT key FROM rate_limits');
    expect(rlRows.length).toBeGreaterThan(0);
    const expectedIpKey = `ip:${hmacBase64Url(h.config.pepper, `ip|${CANARY_IP}`)}`;
    expect(rlRows.map((r) => r.key)).toContain(expectedIpKey);
    for (const { key } of rlRows) {
      expect(key).toMatch(/^(ip|user|lock):[A-Za-z0-9_-]{43}$/);
      expect(key).not.toContain(CANARY_IP);
      expect(key).not.toContain(CANARY_USER);
    }

    h.clock.advance(25 * HOUR);
    await runDailyJob(h.db, h.clock.now, (entry) => h.logs.push(entry));
    const remaining = await h.db.all<{ key: string }>('SELECT key FROM rate_limits');
    expect(remaining).toEqual([]);
  });

  it('[SEC-1] [SEC-7] [SEC-27] verifies envelope-wrapped storage, RESET <username>, single-use 10m recovery tokens, and full cascading delete', async () => {
    const h = track(makeHarness(getDb()));
    const { client: devA, creds, userId } = await signedIn(h, CANARY_USER);
    activeCanaries.push(
      creds.authKey,
      creds.recoveryAuthKey,
      creds.wrappedDekPw,
      creds.wrappedDekRec,
    );

    // Server DB never stores raw authKey or client wrappedDekPw verbatim (it stores HMAC(PEPPER, authKey) and WRAP_KEY AES-GCM envelope).
    const storedUser = await h.db.first<{
      auth_hash: string;
      recovery_hash: string;
      wrapped_dek_pw: string;
      wrapped_dek_rec: string;
    }>(
      'SELECT auth_hash, recovery_hash, wrapped_dek_pw, wrapped_dek_rec FROM users WHERE id = ?1',
      [userId],
    );
    expect(storedUser).not.toBeNull();
    expect(storedUser?.auth_hash).not.toBe(creds.authKey);
    expect(storedUser?.recovery_hash).not.toBe(creds.recoveryAuthKey);
    expect(storedUser?.wrapped_dek_pw).not.toBe(creds.wrappedDekPw);
    // 12B IV + 60B wrappedDek + 16B tag = 88 bytes under WRAP_KEY
    expect(Buffer.from(storedUser?.wrapped_dek_pw ?? '', 'base64url').byteLength).toBe(88);

    // Push a record so records & push_batches are populated.
    expect(
      (
        await devA.call('POST', '/api/sync/push', {
          batchId: uuid(),
          dekGen: 1,
          changes: [{ id: uuid(), baseSeq: 0, deleted: false, blob: makeBlob(1) }],
        })
      ).status,
    ).toBe(200);

    // Reset requires exact `RESET <normalized_username>`.
    const nextReset = newCredentials(CANARY_USER, 'After Reset');
    for (const badConfirm of [
      '',
      'RESET',
      `reset ${CANARY_USER}`,
      'RESET someoneelse',
      `RESET ${CANARY_USER} `,
    ]) {
      const bad = await devA.call('POST', '/api/account/reset', {
        ...resetBody(CANARY_USER, nextReset),
        confirm: badConfirm,
      });
      expect(bad.status, `confirm=${badConfirm}`).toBe(400);
    }

    const devOther = h.client('198.51.100.80');
    expect((await devOther.login(creds)).status).toBe(200);

    const okReset = await devA.call<{ dekGen: number }>(
      'POST',
      '/api/account/reset',
      resetBody(CANARY_USER, nextReset),
    );
    expect(okReset.status).toBe(200);
    expect(okReset.body.dekGen).toBe(2);
    expect((await devOther.call('GET', '/api/sync/pull?since=0')).status).toBe(401);

    // Recovery token: stored hashed, expires after 10 minutes, and is strictly single-use.
    const recClient = h.client('198.51.100.81');
    const expiredStart = await recClient.call<{ token: string }>(
      'POST',
      '/api/auth/recover/start',
      {
        username: CANARY_USER,
        recoveryAuthKey: nextReset.recoveryAuthKey,
      },
    );
    expect(expiredStart.status).toBe(200);
    activeCanaries.push(expiredStart.body.token);

    const tokRow = await h.db.first<{ token_hash: string }>(
      'SELECT token_hash FROM recovery_tokens WHERE user_id = ?1',
      [userId],
    );
    expect(tokRow?.token_hash).toBe(sha256Base64Url(expiredStart.body.token));

    h.clock.advance(10 * MINUTE + 1);
    const afterExpiry = newCredentials(CANARY_USER, 'Expired Try');
    const expiredFinish = await recClient.call('POST', '/api/auth/recover/finish', {
      token: expiredStart.body.token,
      salt: afterExpiry.salt,
      kdf: afterExpiry.kdf,
      authKey: afterExpiry.authKey,
      wrappedDekPw: afterExpiry.wrappedDekPw,
      recoveryAuthKey: afterExpiry.recoveryAuthKey,
      wrappedDekRec: afterExpiry.wrappedDekRec,
      deviceName: 'Expired Try',
    });
    expect(expiredFinish.status).toBe(401);

    // Mint fresh recovery token, consume once (200), replay same token (401).
    const validStart = await recClient.call<{ token: string }>('POST', '/api/auth/recover/start', {
      username: CANARY_USER,
      recoveryAuthKey: nextReset.recoveryAuthKey,
    });
    expect(validStart.status).toBe(200);
    activeCanaries.push(validStart.body.token);

    const finalCreds = newCredentials(CANARY_USER, 'Recovered Final');
    activeCanaries.push(finalCreds.authKey, finalCreds.recoveryAuthKey);
    const finishPayload = {
      token: validStart.body.token,
      salt: finalCreds.salt,
      kdf: finalCreds.kdf,
      authKey: finalCreds.authKey,
      wrappedDekPw: finalCreds.wrappedDekPw,
      recoveryAuthKey: finalCreds.recoveryAuthKey,
      wrappedDekRec: finalCreds.wrappedDekRec,
      deviceName: 'Recovered Final',
    };
    expect((await recClient.call('POST', '/api/auth/recover/finish', finishPayload)).status).toBe(
      200,
    );
    expect(
      (await h.client('198.51.100.82').call('POST', '/api/auth/recover/finish', finishPayload))
        .status,
    ).toBe(401);

    // Push a record under gen 2, trigger a failed reauth so rate_limits has a user: row, then DELETE /api/account -> 0 rows left!
    expect(
      (
        await recClient.call('POST', '/api/sync/push', {
          batchId: uuid(),
          dekGen: 2,
          changes: [{ id: uuid(), baseSeq: 0, deleted: false, blob: makeBlob(2) }],
        })
      ).status,
    ).toBe(200);
    expect((await recClient.call('DELETE', '/api/account', { authKey: rand(32) })).status).toBe(
      401,
    );

    const delRes = await recClient.call('DELETE', '/api/account', { authKey: finalCreds.authKey });
    expect(delRes.status).toBe(200);

    for (const table of ['users', 'records', 'sessions', 'push_batches', 'recovery_tokens']) {
      const count = await h.db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`);
      expect(count?.n, `leftover rows in ${table}`).toBe(0);
    }
    const userRateRows = await h.db.all<{ key: string }>(
      "SELECT key FROM rate_limits WHERE key LIKE 'user:%' OR key LIKE 'lock:%'",
    );
    expect(userRateRows).toEqual([]);
    expect((await recClient.call('GET', '/api/sync/pull?since=0')).status).toBe(401);
  });
});

describe('prelogin timing parity and TRUSTED_PROXIES client-IP resolution', () => {
  const getSqliteDb = useDb('node:sqlite');

  it('[SEC-13] keeps prelogin timing medians over >=200 requests for known and unknown users within noise', async () => {
    const h = makeHarness(getSqliteDb(), { syncRatePerMin: 100_000 });
    await signedIn(h, 'known_timing_user');

    // Warm up JIT and SQLite statement cache before measuring.
    for (let i = 0; i < 30; i += 1) {
      await h.client(`10.1.0.${String((i % 250) + 1)}`).call('POST', '/api/auth/prelogin', {
        username: 'known_timing_user',
      });
      await h.client(`10.2.0.${String((i % 250) + 1)}`).call('POST', '/api/auth/prelogin', {
        username: `unknown_timing_${String(i)}`,
      });
    }

    const knownTimes: number[] = [];
    const unknownTimes: number[] = [];
    const SAMPLES = 220;

    // Interleave known and unknown requests so any GC or CPU jitter affects both equally.
    for (let i = 0; i < SAMPLES; i += 1) {
      const ipA = `10.10.${String(Math.floor(i / 250))}.${String((i % 250) + 1)}`;
      const ipB = `10.20.${String(Math.floor(i / 250))}.${String((i % 250) + 1)}`;

      const t0 = performance.now();
      const rKnown = await h.client(ipA).call('POST', '/api/auth/prelogin', {
        username: 'known_timing_user',
      });
      knownTimes.push(performance.now() - t0);
      expect(rKnown.status).toBe(200);

      const t1 = performance.now();
      const rUnknown = await h.client(ipB).call('POST', '/api/auth/prelogin', {
        username: `unknown_sample_${String(i)}`,
      });
      unknownTimes.push(performance.now() - t1);
      expect(rUnknown.status).toBe(200);
    }

    const knownMedianMs = median(knownTimes);
    const unknownMedianMs = median(unknownTimes);
    const deltaMs = Math.abs(knownMedianMs - unknownMedianMs);
    // Both execute sub-millisecond in-memory SQLite + WebCrypto HMAC; median difference must stay within 1.5 ms noise.
    expect(deltaMs).toBeLessThan(1.5);
  });

  it('[SEC-14] resolves client IPs safely: untrusted peers, spoofed X-Forwarded-For chains, IPv4-mapped IPv6, and zone IDs', () => {
    // Untrusted peer: X-Forwarded-For is completely ignored.
    const noProxies = parseTrustedProxies(undefined);
    expect(resolveClientIp('203.0.113.9', '1.2.3.4', noProxies)).toBe('203.0.113.9');

    const trusted = parseTrustedProxies('127.0.0.1, ::1, 10.0.0.1');
    expect(resolveClientIp('203.0.113.9', '1.2.3.4, 10.0.0.1', trusted)).toBe('203.0.113.9');

    // Trusted proxy chain walked right-to-left: leftmost spoofed hop `1.2.3.4` is ignored; real client `198.51.100.42` wins!
    expect(resolveClientIp('127.0.0.1', '1.2.3.4, 198.51.100.42, 10.0.0.1', trusted)).toBe(
      '198.51.100.42',
    );

    // IPv4-mapped IPv6 (`::ffff:127.0.0.1` on dual-stack Node socket and in XFF) canonicalizes to IPv4.
    expect(normalizeIp('::ffff:192.0.2.55')).toBe('192.0.2.55');
    expect(resolveClientIp('::ffff:127.0.0.1', '::ffff:198.51.100.88', trusted)).toBe(
      '198.51.100.88',
    );

    // Zone IDs: allowed on socket IPv6 peer (`fe80::1%eth0` -> `fe80::1`), rejected on IPv4 socket, XFF, and TRUSTED_PROXIES.
    expect(normalizeSocketIp('fe80::1%eth0')).toBe('fe80::1');
    expect(normalizeSocketIp('192.0.2.1%eth0')).toBe('');
    expect(normalizeIp('fe80::1%eth0')).toBe('');
    expect(resolveClientIp('127.0.0.1', 'fe80::1%eth0', trusted)).toBe('127.0.0.1');
    expect(() => parseTrustedProxies('fe80::1%eth0')).toThrow(/TRUSTED_PROXIES/);

    // Junk hop right before trusted proxy stops walk and falls back to socket peer, never trusting leftmost spoofed hop.
    expect(resolveClientIp('127.0.0.1', '1.2.3.4, not-an-ip, 10.0.0.1', trusted)).toBe('127.0.0.1');
  });
});
