import { describe, expect, it } from 'vitest';
import { CLIENT_VERSION_HEADER, MIN_CLIENT_VERSION, PROTOCOL_HEADER } from '@castiron/core/sync';
import { cookieName } from './auth/session.ts';
import { ERROR_MESSAGES } from './errors.ts';
import { hasBody, withHttp1Framing } from './http.ts';
import { useDb } from './test/backends.ts';
import {
  TEST_ORIGIN,
  expectNoSecretsInLogs,
  makeHarness,
  signedIn,
  type Harness,
} from './test/harness.ts';

// The pipeline runs before any SQL, so one backend is enough here; the routes' suites cover both.
describe('the /api request pipeline (ARCHITECTURE §9.1)', () => {
  const db = useDb('node:sqlite');

  describe('1. protocol gate', () => {
    it.each([
      ['no protocol header', { [PROTOCOL_HEADER]: undefined }],
      ['another protocol version', { [PROTOCOL_HEADER]: '2' }],
      ['no client version', { [CLIENT_VERSION_HEADER]: undefined }],
      ['an older client', { [CLIENT_VERSION_HEADER]: '0.0.9' }],
      ['a client version that is not semver', { [CLIENT_VERSION_HEADER]: 'latest' }],
    ])('answers %s with 426 and the minimum client version', async (_name, headers) => {
      const h = makeHarness(db());
      const res = await h
        .client()
        .call('POST', '/api/auth/prelogin', { username: 'alice' }, { headers });
      expect(res.status).toBe(426);
      expect(res.body).toEqual({
        error: { code: 'update_required', message: expect.any(String) as string },
        minClientVersion: MIN_CLIENT_VERSION,
      });
    });

    it('applies to every endpoint group, including GET /api/account and pull', async () => {
      const h = makeHarness(db());
      const { client } = await signedIn(h);
      const headers = { [PROTOCOL_HEADER]: undefined };
      for (const path of [
        '/api/account',
        '/api/account/keys',
        '/api/auth/session',
        '/api/sync/pull?since=0',
      ]) {
        expect((await client.call('GET', path, undefined, { headers })).status, path).toBe(426);
      }
    });

    it('reports a raised MIN_CLIENT_VERSION and lets newer clients through', async () => {
      const h = makeHarness(db(), { minClientVersion: '1.4.0' });
      const old = await h.client().call('POST', '/api/auth/prelogin', { username: 'alice' });
      expect(old.status).toBe(426);
      expect(old.body).toMatchObject({ minClientVersion: '1.4.0' });
      const current = await h
        .client()
        .call(
          'POST',
          '/api/auth/prelogin',
          { username: 'alice' },
          { headers: { [CLIENT_VERSION_HEADER]: '1.10.0' } },
        );
      expect(current.status).toBe(200);
    });

    it('does not gate GET /api/health', async () => {
      const h = makeHarness(db());
      const res = await h.client().call('GET', '/api/health', undefined, {
        headers: { [PROTOCOL_HEADER]: undefined, [CLIENT_VERSION_HEADER]: undefined },
      });
      expect(res.status).toBe(200);
    });

    it('runs before the Origin check', async () => {
      const h = makeHarness(db());
      const res = await h.client().call(
        'POST',
        '/api/auth/prelogin',
        { username: 'alice' },
        {
          headers: { [PROTOCOL_HEADER]: undefined, Origin: 'https://evil.example' },
        },
      );
      expect(res.status).toBe(426);
    });
  });

  describe('2. body rules', () => {
    it.each(['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x'])(
      'rejects a %s body with 400',
      async (type) => {
        const h = makeHarness(db());
        const res = await h.client().call('POST', '/api/auth/prelogin', undefined, {
          raw: JSON.stringify({ username: 'alice' }),
          headers: { 'Content-Type': type },
        });
        expect(res.status).toBe(400);
        expect(res.body).toMatchObject({ error: { code: 'bad_request' } });
      },
    );

    it('accepts JSON with a charset parameter', async () => {
      const h = makeHarness(db());
      const res = await h.client().call('POST', '/api/auth/prelogin', undefined, {
        raw: JSON.stringify({ username: 'alice' }),
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      });
      expect(res.status).toBe(200);
    });

    it('rejects a body over 1 MiB on any endpoint with 413', async () => {
      const h = makeHarness(db());
      const res = await h.client().call('POST', '/api/auth/login', undefined, {
        raw: JSON.stringify({ username: 'x'.repeat(1_048_577) }),
      });
      expect(res.status).toBe(413);
      expect(res.body).toMatchObject({ error: { code: 'payload_too_large' } });
    });
  });

  describe('3. Origin / Sec-Fetch-Site (CSRF)', () => {
    it.each([
      ['a foreign Origin', { Origin: 'https://evil.example' }],
      ['a look-alike Origin', { Origin: 'https://castiron.test.evil.example' }],
      ['no Origin', { Origin: undefined }],
      ['a cross-site fetch', { Origin: undefined, 'Sec-Fetch-Site': 'cross-site' }],
      [
        'a same-site (sibling subdomain) fetch',
        { Origin: 'https://other.castiron.test', 'Sec-Fetch-Site': 'same-site' },
      ],
    ])('rejects a state-changing request with %s (403 forbidden)', async (_name, headers) => {
      const h = makeHarness(db());
      const res = await h
        .client()
        .call('POST', '/api/auth/prelogin', { username: 'alice' }, { headers });
      expect(res.status).toBe(403);
      expect(res.body).toMatchObject({ error: { code: 'forbidden' } });
    });

    it('rejects cross-origin logout and account deletion even with a valid session cookie', async () => {
      const h = makeHarness(db());
      const { client, creds } = await signedIn(h);
      const headers = { Origin: 'https://evil.example' };
      expect((await client.call('POST', '/api/auth/logout', undefined, { headers })).status).toBe(
        403,
      );
      expect(
        (await client.call('DELETE', '/api/account', { authKey: creds.authKey }, { headers }))
          .status,
      ).toBe(403);
      expect((await client.call('GET', '/api/auth/session')).status).toBe(200);
    });

    it('accepts Sec-Fetch-Site: same-origin without an Origin header', async () => {
      const h = makeHarness(db());
      const res = await h.client().call(
        'POST',
        '/api/auth/prelogin',
        { username: 'alice' },
        {
          headers: { Origin: undefined, 'Sec-Fetch-Site': 'same-origin' },
        },
      );
      expect(res.status).toBe(200);
    });

    it('lets GET requests through without an Origin', async () => {
      const h = makeHarness(db());
      const { client } = await signedIn(h);
      const res = await client.call('GET', '/api/auth/session', undefined, {
        headers: { Origin: undefined },
      });
      expect(res.status).toBe(200);
    });
  });

  it('keeps unknown /api paths a plain 404 whatever their headers', async () => {
    const h = makeHarness(db());
    const res = await h
      .client()
      .call('POST', '/api/does-not-exist', {}, { headers: { [PROTOCOL_HEADER]: undefined } });
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ error: { code: 'not_found' } });
  });

  it('answers a wrong method on a known path with 404', async () => {
    const h = makeHarness(db());
    expect((await h.client().call('GET', '/api/auth/login')).status).toBe(404);
  });

  describe('0. unknown endpoint 404 before every gate (B3 review item 7)', () => {
    it.each([
      ['POST', '/api/auth/x'],
      ['POST', '/api/account/x'],
      ['GET', '/api/sync/x'],
      ['GET', '/api/x'],
      ['PUT', '/api/sync/push'],
      ['GET', '/api/auth/login'],
      ['OPTIONS', '/api/auth/login'],
      ['POST', '/api/health'],
    ])(
      '%s %s is 404 with no protocol headers, Origin or JSON, and a foreign Host',
      async (method, path) => {
        const h = makeHarness(db(), {}, { hostCheck: true });
        const init: RequestInit = {
          method,
          headers: { Host: 'evil.example', 'Content-Type': 'text/plain' },
        };
        if (method !== 'GET') init.body = 'x'.repeat(2_000_000);
        const res = await h.app.request(`${TEST_ORIGIN}${path}`, init);
        expect(res.status).toBe(404);
        expect(await res.json()).toEqual({
          error: { code: 'not_found', message: ERROR_MESSAGES.not_found },
        });
        expect(res.headers.get('Cache-Control')).toBe('no-store');
      },
    );
  });

  describe('Cache-Control: no-store on every API response (B3 review F9)', () => {
    it('covers success, 400, 403, 404 and 426 responses', async () => {
      const h = makeHarness(db());
      const client = h.client();
      const responses = [
        await client.call('POST', '/api/auth/prelogin', { username: 'alice' }),
        await client.call('POST', '/api/auth/prelogin', { username: '' }),
        await client.call(
          'POST',
          '/api/auth/prelogin',
          { username: 'alice' },
          { headers: { Origin: 'https://evil.example' } },
        ),
        await client.call('GET', '/api/nope'),
        await client.call('GET', '/api/auth/session', undefined, {
          headers: { [PROTOCOL_HEADER]: undefined },
        }),
        await client.call('GET', '/api/auth/session'),
      ];
      expect(responses.map((r) => r.status)).toEqual([200, 400, 403, 404, 426, 401]);
      for (const res of responses) expect(res.headers.get('Cache-Control')).toBe('no-store');
    });
  });

  describe('Host check, Node entry only (B3 review F12)', () => {
    it.each([
      ['a foreign host', 'evil.example'],
      ['the right name on another port', 'castiron.test:8443'],
      ['a look-alike host', 'castiron.test.evil.example'],
      ['userinfo', 'user@castiron.test'],
      ['a path', 'castiron.test/x'],
      ['loopback in production', '127.0.0.1:8787'],
    ])('rejects %s with 403', async (_name, host) => {
      const h = makeHarness(db(), {}, { hostCheck: true });
      const res = await h
        .client()
        .call('POST', '/api/auth/prelogin', { username: 'alice' }, { headers: { Host: host } });
      expect(res.status).toBe(403);
      expect(res.body).toMatchObject({ error: { code: 'forbidden' } });
      expect(res.headers.get('Cache-Control')).toBe('no-store');
    });

    it('accepts the configured host and leaves health exempt', async () => {
      const h = makeHarness(db(), {}, { hostCheck: true });
      const client = h.client();
      const ok = await client.call(
        'POST',
        '/api/auth/prelogin',
        { username: 'alice' },
        { headers: { Host: 'castiron.test' } },
      );
      expect(ok.status).toBe(200);
      const health = await client.call('GET', '/api/health', undefined, {
        headers: { Host: 'evil.example' },
      });
      expect(health.status).toBe(200);
    });

    it('runs before the protocol gate', async () => {
      const h = makeHarness(db(), {}, { hostCheck: true });
      const res = await h.client().call(
        'POST',
        '/api/auth/prelogin',
        { username: 'alice' },
        {
          headers: { Host: 'evil.example', [PROTOCOL_HEADER]: undefined },
        },
      );
      expect(res.status).toBe(403);
    });

    it('is off unless the entry turns it on (the Worker)', async () => {
      const h = makeHarness(db());
      const res = await h
        .client()
        .call(
          'POST',
          '/api/auth/prelogin',
          { username: 'alice' },
          { headers: { Host: 'evil.example' } },
        );
      expect(res.status).toBe(200);
    });

    it('accepts any loopback name and port for a development server on a loopback origin', async () => {
      const h = makeHarness(
        db(),
        { origin: 'http://localhost:5173', environment: 'development' },
        { hostCheck: true },
      );
      for (const host of ['localhost:5173', 'localhost:8787', '127.0.0.1:8787', '[::1]:4310']) {
        const res = await h
          .client()
          .call('POST', '/api/auth/prelogin', { username: 'alice' }, { headers: { Host: host } });
        expect(res.status, host).toBe(200);
      }
      const res = await h
        .client()
        .call(
          'POST',
          '/api/auth/prelogin',
          { username: 'alice' },
          { headers: { Host: 'evil.example' } },
        );
      expect(res.status).toBe(403);
    });

    describe("ports are compared under ORIGIN's scheme (B3 fix round 2 m5)", () => {
      it.each([
        ['https://castiron.test', 'castiron.test', 200],
        ['https://castiron.test', 'castiron.test:443', 200],
        ['https://castiron.test', 'castiron.test:80', 403],
        ['https://castiron.test', 'castiron.test:8443', 403],
        ['https://castiron.test:80', 'castiron.test:80', 200],
        ['https://castiron.test:80', 'castiron.test', 403],
        ['https://castiron.test:80', 'castiron.test:443', 403],
        ['https://castiron.test:8443', 'castiron.test:8443', 200],
        ['https://castiron.test:8443', 'castiron.test', 403],
        ['http://castiron.test', 'castiron.test', 200],
        ['http://castiron.test', 'castiron.test:80', 200],
        ['http://castiron.test', 'castiron.test:443', 403],
        ['http://castiron.test:443', 'castiron.test:443', 200],
        ['http://castiron.test:443', 'castiron.test', 403],
        ['http://castiron.test:8080', 'castiron.test:8080', 200],
        ['http://castiron.test:8080', 'castiron.test:80', 403],
        ['https://castiron.test', 'castiron.test?x=1', 403],
        ['https://castiron.test', 'castiron.test#x', 403],
        ['https://castiron.test', 'user:pw@castiron.test', 403],
      ])('ORIGIN %s with Host %s is %i', async (origin, host, status) => {
        // A non-loopback http ORIGIN is only allowed in development.
        const environment = origin.startsWith('http:') ? 'development' : 'production';
        const h = makeHarness(db(), { origin, environment }, { hostCheck: true });
        const res = await h
          .client()
          .call(
            'POST',
            '/api/auth/prelogin',
            { username: 'alice' },
            { headers: { Host: host, Origin: origin } },
          );
        expect(res.status).toBe(status);
      });
    });
  });

  describe('Origin precedence details (B3 review item 1)', () => {
    it('rejects a mismatched Origin even with Sec-Fetch-Site: same-origin', async () => {
      const h = makeHarness(db());
      const res = await h.client().call(
        'POST',
        '/api/auth/prelogin',
        { username: 'alice' },
        {
          headers: { Origin: 'https://evil.example', 'Sec-Fetch-Site': 'same-origin' },
        },
      );
      expect(res.status).toBe(403);
    });

    it('rejects Origin: null', async () => {
      const h = makeHarness(db());
      const res = await h
        .client()
        .call('POST', '/api/auth/prelogin', { username: 'alice' }, { headers: { Origin: 'null' } });
      expect(res.status).toBe(403);
    });

    it('does not exempt OPTIONS: with no OPTIONS routes it is a 404, never a pass-through', async () => {
      const h = makeHarness(db());
      const res = await h.client().call('OPTIONS', '/api/auth/prelogin', undefined, {
        headers: { Origin: 'https://evil.example' },
      });
      expect(res.status).toBe(404);
      expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
    });
  });

  describe('body precedence (B3 review item 5)', () => {
    const send = (h: Harness, headers: Record<string, string>, body: Uint8Array | string) =>
      h.app.request(`${TEST_ORIGIN}/api/auth/prelogin`, {
        method: 'POST',
        headers: {
          [PROTOCOL_HEADER]: '1',
          [CLIENT_VERSION_HEADER]: MIN_CLIENT_VERSION,
          Origin: TEST_ORIGIN,
          ...headers,
        },
        body,
      });

    it('a body with no Content-Type is 400', async () => {
      const h = makeHarness(db());
      const bytes = new TextEncoder().encode(JSON.stringify({ username: 'alice' }));
      const res = await send(h, { 'Content-Length': String(bytes.length) }, bytes);
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ error: { code: 'bad_request' } });
    });

    it('a wrong Content-Type is 400 even when the body is also too large', async () => {
      const h = makeHarness(db());
      const res = await send(h, { 'Content-Type': 'text/plain' }, 'x'.repeat(1_048_577));
      expect(res.status).toBe(400);
    });

    it('an oversize JSON body is 413 before it is parsed', async () => {
      const h = makeHarness(db());
      const res = await send(h, { 'Content-Type': 'application/json' }, '{'.repeat(1_048_577));
      expect(res.status).toBe(413);
      expect(await res.json()).toMatchObject({ error: { code: 'payload_too_large' } });
    });

    it('invalid JSON is 400 and a schema failure is 400 naming only the field', async () => {
      const h = makeHarness(db());
      const bad = await send(h, { 'Content-Type': 'application/json' }, '{"username":');
      expect(bad.status).toBe(400);
      const schema = await send(h, { 'Content-Type': 'application/json' }, '{"username":7}');
      expect(schema.status).toBe(400);
      expect(await schema.json()).toEqual({
        error: { code: 'bad_request', message: `${ERROR_MESSAGES.bad_request} (username)` },
      });
    });
  });

  describe('media type before the stream is read (B3 fix round 2 m6)', () => {
    const OVERSIZE = 1_048_577;
    /** A lazy stream of `size` bytes that counts how many it handed out (highWaterMark 0: no read-ahead). */
    function countingStream(size: number): {
      stream: ReadableStream<Uint8Array>;
      read: () => number;
    } {
      let sent = 0;
      const chunk = new Uint8Array(64 * 1024).fill(0x7b);
      const stream = new ReadableStream<Uint8Array>(
        {
          pull(controller) {
            if (sent >= size) {
              controller.close();
              return;
            }
            const part = chunk.subarray(0, Math.min(chunk.length, size - sent));
            sent += part.length;
            controller.enqueue(part);
          },
        },
        { highWaterMark: 0 },
      );
      return { stream, read: () => sent };
    }
    const prelogin = (
      h: Harness,
      headers: Record<string, string>,
      body: ReadableStream<Uint8Array>,
    ) =>
      h.app.request(`${TEST_ORIGIN}/api/auth/prelogin`, {
        method: 'POST',
        headers: {
          [PROTOCOL_HEADER]: '1',
          [CLIENT_VERSION_HEADER]: MIN_CLIENT_VERSION,
          Origin: TEST_ORIGIN,
          ...headers,
        },
        body,
        duplex: 'half',
      });

    it('an oversize stream with no Content-Type and no framing headers is 400 and is never read', async () => {
      const h = makeHarness(db());
      const { stream, read } = countingStream(OVERSIZE);
      const res = await prelogin(h, {}, stream);
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ error: { code: 'bad_request' } });
      expect(read()).toBe(0);
    });

    it('the same stream sent as application/json is 413', async () => {
      const h = makeHarness(db());
      const { stream } = countingStream(OVERSIZE);
      const res = await prelogin(h, { 'Content-Type': 'application/json' }, stream);
      expect(res.status).toBe(413);
      expect(await res.json()).toMatchObject({ error: { code: 'payload_too_large' } });
    });

    it('bodyless logout and revoke still succeed, with Content-Length: 0 or no framing at all', async () => {
      const h = makeHarness(db());
      const { client, creds } = await signedIn(h, 'alice');
      const other = h.client();
      expect((await other.login({ ...creds, deviceName: 'Desktop' })).status).toBe(200);
      const list = await client.call<{ sessions: { id: string; current: boolean }[] }>(
        'GET',
        '/api/account/sessions',
      );
      const theirs = list.body.sessions.find((s) => !s.current);
      if (theirs === undefined) throw new Error('sessions');
      // A browser's bodyless DELETE carries no Content-Length; @hono/node-server still attaches an empty
      // stream, which the Node entry drops (withHttp1Framing) before the body rules run.
      const revoke = new Request(`${TEST_ORIGIN}/api/account/sessions/${theirs.id}`, {
        method: 'DELETE',
        headers: {
          [PROTOCOL_HEADER]: '1',
          [CLIENT_VERSION_HEADER]: MIN_CLIENT_VERSION,
          Origin: TEST_ORIGIN,
          Cookie: `${cookieName(h.config)}=${client.cookie ?? ''}`,
        },
        body: new ReadableStream<Uint8Array>({
          start(controller) {
            controller.close();
          },
        }),
        duplex: 'half',
      });
      expect(hasBody(revoke)).toBe(true);
      const framed = withHttp1Framing(revoke);
      expect(hasBody(framed)).toBe(false);
      expect((await h.app.request(framed)).status).toBe(200);
      // A browser's bodyless POST says Content-Length: 0.
      const logout = await client.call('POST', '/api/auth/logout', undefined, {
        headers: { 'Content-Length': '0' },
      });
      expect(logout.status).toBe(200);
      expect(client.cookie).toBeUndefined();
    });

    it('hasBody and withHttp1Framing follow the framing headers first', () => {
      const url = `${TEST_ORIGIN}/api/auth/logout`;
      const empty = () =>
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.close();
          },
        });
      const make = (headers: Record<string, string>, body: ReadableStream<Uint8Array> | null) =>
        new Request(url, { method: 'POST', headers, body, duplex: 'half' });
      expect(hasBody(make({}, null))).toBe(false);
      expect(hasBody(make({}, empty()))).toBe(true);
      expect(hasBody(make({ 'Content-Length': '0' }, empty()))).toBe(false);
      expect(hasBody(make({ 'Content-Length': '2' }, empty()))).toBe(true);
      expect(hasBody(make({ 'Transfer-Encoding': 'chunked' }, null))).toBe(true);
      const chunked = make({ 'Transfer-Encoding': 'chunked' }, empty());
      expect(withHttp1Framing(chunked)).toBe(chunked);
      const sized = make({ 'Content-Length': '2' }, empty());
      expect(withHttp1Framing(sized)).toBe(sized);
      const stripped = withHttp1Framing(make({ 'X-Test': '1' }, empty()));
      expect(stripped.body).toBeNull();
      expect(stripped.method).toBe('POST');
      expect(stripped.headers.get('X-Test')).toBe('1');
    });
  });

  describe('redaction (B3 review F14)', () => {
    it('never echoes an unknown body key or value in the response or the logs', async () => {
      const h = makeHarness(db());
      const secretKey = 'apiSecretToken_sk_live_KEYNAME';
      const secretValue = 'sk_live_VALUE_8f3a9c';
      for (const path of ['/api/auth/prelogin', '/api/auth/login', '/api/auth/register']) {
        const res = await h.app.request(`${TEST_ORIGIN}${path}`, {
          method: 'POST',
          headers: {
            [PROTOCOL_HEADER]: '1',
            [CLIENT_VERSION_HEADER]: MIN_CLIENT_VERSION,
            Origin: TEST_ORIGIN,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ username: 'alice', [secretKey]: secretValue }),
        });
        const text = await res.text();
        expect(text, path).not.toContain('KEYNAME');
        expect(text, path).not.toContain(secretValue);
      }
      expectNoSecretsInLogs(h.logs, ['KEYNAME', secretValue]);
    });
  });
});
