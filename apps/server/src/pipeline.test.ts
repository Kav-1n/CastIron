import { describe, expect, it } from 'vitest';
import { CLIENT_VERSION_HEADER, MIN_CLIENT_VERSION, PROTOCOL_HEADER } from '@castiron/core/sync';
import { useDb } from './test/backends.ts';
import { makeHarness, signedIn } from './test/harness.ts';

// The pipeline runs before any SQL, so one backend is enough here; the routes' suites cover both.
describe('the /api request pipeline (ARCHITECTURE §9.1)', () => {
  const db = useDb('node:sqlite');

  describe('1. protocol gate', () => {
    it.each([
      ['no protocol header', { [PROTOCOL_HEADER]: undefined }],
      ['another protocol version', { [PROTOCOL_HEADER]: '2' }],
      ['no client version', { [CLIENT_VERSION_HEADER]: undefined }],
      ['an older client', { [CLIENT_VERSION_HEADER]: '0.9.9' }],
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
});
