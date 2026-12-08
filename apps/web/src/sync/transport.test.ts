import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CLIENT_VERSION_HEADER,
  PROTOCOL_HEADER,
  PROTOCOL_VERSION,
  V1_KDF,
} from '@castiron/core/sync';
import { setLogSink, type LogEntry } from '../lib/log.ts';
import { createTransport, parseRetryAfter, pushBodyBytes } from './transport.ts';
import {
  CLIENT_VERSION_WAIT_MS,
  getClientVersion,
  resetClientVersionForTests,
  setClientVersion,
} from './shared.ts';

const CLIENT_VERSION = '1.2.3';

const UUID = '0190a6e0-0000-4000-8000-000000000001';
const UUID2 = '0190a6e0-0000-4000-8000-000000000002';
const KEY32 = 'A'.repeat(43);
const SALT = 'A'.repeat(22);
const WRAPPED = 'A'.repeat(80);
const BLOB = 'A'.repeat(44);

interface Call {
  readonly url: string;
  readonly init: RequestInit;
}

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function fake(responder: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const transport = createTransport({
    fetch: (url, init) => {
      const call = { url, init };
      calls.push(call);
      return Promise.resolve(responder(call));
    },
  });
  return { transport, calls };
}

function headersOf(call: Call | undefined): Record<string, string> {
  return (call?.init.headers ?? {}) as Record<string, string>;
}

let logs: LogEntry[] = [];
beforeEach(() => {
  logs = [];
  setLogSink((entry) => logs.push(entry));
  setClientVersion(CLIENT_VERSION);
});
afterEach(() => {
  setLogSink(null);
  vi.useRealTimers();
});

describe('client version', () => {
  it('waits for the boot sync step to configure it', async () => {
    resetClientVersionForTests();
    expect(getClientVersion()).toBeNull();
    const { transport, calls } = fake(() => json(200, { ok: true }));
    const pending = transport.logout();
    await Promise.resolve();
    expect(calls).toHaveLength(0);
    setClientVersion('4.5.6');
    expect((await pending).ok).toBe(true);
    expect(headersOf(calls[0])[CLIENT_VERSION_HEADER]).toBe('4.5.6');
    expect(getClientVersion()).toBe('4.5.6');
  });

  it('fails as invalid, without a request, when it is never configured', async () => {
    vi.useFakeTimers();
    resetClientVersionForTests();
    const { transport, calls } = fake(() => json(200, { ok: true }));
    const pending = transport.logout();
    await vi.advanceTimersByTimeAsync(CLIENT_VERSION_WAIT_MS);
    expect(await pending).toEqual({ ok: false, kind: 'invalid', status: 0 });
    expect(calls).toHaveLength(0);
    expect(logs.map((entry) => entry.code)).toContain('transport.noVersion');
    // A version set later does not reach the request that gave up.
    setClientVersion(CLIENT_VERSION);
    expect(calls).toHaveLength(0);
  });
});

describe('parseRetryAfter', () => {
  it('reads seconds, HTTP dates and nothing else', () => {
    const now = Date.parse('2026-12-06T12:00:00Z');
    expect(parseRetryAfter(null, now)).toBeNull();
    expect(parseRetryAfter('120', now)).toBe(120);
    expect(parseRetryAfter(' 0 ', now)).toBe(0);
    expect(parseRetryAfter('Sun, 06 Dec 2026 12:01:30 GMT', now)).toBe(90);
    expect(parseRetryAfter('Sun, 06 Dec 2026 11:00:00 GMT', now)).toBe(0);
    expect(parseRetryAfter('soon', now)).toBeNull();
    expect(parseRetryAfter('-5', now)).toBeNull();
  });

  it('defaults to the current time', () => {
    expect(parseRetryAfter(new Date(Date.now() + 10_000).toUTCString())).toBeGreaterThanOrEqual(9);
  });
});

describe('createTransport', () => {
  it('sends the protocol headers, the session cookie and no-store on every API call', async () => {
    const { transport, calls } = fake(() =>
      json(200, { userId: UUID, username: 'ada', dekGen: 1, sessionId: UUID2 }),
    );
    const result = await transport.session();
    expect(result).toEqual({
      ok: true,
      value: { userId: UUID, username: 'ada', dekGen: 1, sessionId: UUID2 },
    });
    const call = calls[0];
    expect(call?.url).toBe('/api/auth/session');
    expect(call?.init.method).toBe('GET');
    expect(call?.init.credentials).toBe('same-origin');
    expect(call?.init.cache).toBe('no-store');
    expect(call?.init.body).toBeUndefined();
    expect(call?.init.keepalive).toBeUndefined();
    expect(headersOf(call)[PROTOCOL_HEADER]).toBe(String(PROTOCOL_VERSION));
    expect(headersOf(call)[CLIENT_VERSION_HEADER]).toBe(CLIENT_VERSION);
    expect(headersOf(call)['Content-Type']).toBeUndefined();
  });

  it('omits the protocol headers on health', async () => {
    const { transport, calls } = fake(() =>
      json(200, {
        ok: true,
        version: '0.1.0',
        protocol: 1,
        minClientVersion: '0.1.0',
        limits: { maxChanges: 200, maxBodyBytes: 1, maxBlobBytes: 1, pullLimit: 500 },
      }),
    );
    expect((await transport.health()).ok).toBe(true);
    expect(headersOf(calls[0])[PROTOCOL_HEADER]).toBeUndefined();
    expect(headersOf(calls[0])[CLIENT_VERSION_HEADER]).toBeUndefined();
  });

  it('uses the injected base URL and client version', async () => {
    const calls: Call[] = [];
    const transport = createTransport({
      baseUrl: 'https://example.test',
      clientVersion: '9.9.9',
      fetch: (url, init) => {
        calls.push({ url, init });
        return Promise.resolve(json(200, { ok: true }));
      },
    });
    await transport.logout();
    expect(calls[0]?.url).toBe('https://example.test/api/auth/logout');
    expect(headersOf(calls[0])[CLIENT_VERSION_HEADER]).toBe('9.9.9');
  });

  it('calls every endpoint with its path, method and JSON body', async () => {
    const responses: Record<string, unknown> = {
      'POST /api/auth/prelogin': { salt: SALT, kdf: V1_KDF },
      'POST /api/auth/register': { userId: UUID, dekGen: 1 },
      'POST /api/auth/login': { userId: UUID, wrappedDekPw: WRAPPED, dekGen: 2 },
      'POST /api/auth/logout': { ok: true },
      'POST /api/auth/recover/start': {
        userId: UUID,
        wrappedDekRec: WRAPPED,
        dekGen: 1,
        token: KEY32,
      },
      'POST /api/auth/recover/finish': { userId: UUID, dekGen: 1 },
      'GET /api/account': {
        username: 'ada',
        createdAt: 1,
        bytesUsed: 2,
        quotaBytes: 3,
        recordCount: 4,
      },
      'GET /api/account/keys': { salt: SALT, kdf: V1_KDF, wrappedDekPw: WRAPPED, dekGen: 1 },
      'POST /api/account/passphrase': { ok: true },
      'POST /api/account/recovery-kit': { ok: true },
      'POST /api/account/reset': { dekGen: 2 },
      'DELETE /api/account': { ok: true },
      'GET /api/account/sessions': {
        sessions: [{ id: UUID, deviceName: 'iPhone', createdAt: 1, lastUsedAt: 2, current: true }],
      },
      [`DELETE /api/account/sessions/${UUID2}`]: { ok: true },
      'GET /api/sync/pull?since=7': {
        changes: [],
        nextSeq: 7,
        hasMore: false,
        dekGen: 1,
        minValidSeq: 0,
      },
      'GET /api/sync/pull?since=0&mode=full': {
        changes: [{ id: UUID, seq: 3, deleted: false, blob: BLOB }],
        nextSeq: 3,
        hasMore: false,
        dekGen: 1,
        minValidSeq: 0,
      },
      'POST /api/sync/push': { results: [{ id: UUID, status: 'ok', seq: 9 }] },
    };
    const { transport, calls } = fake((call) => {
      const key = `${String(call.init.method)} ${call.url}`;
      const body = responses[key];
      if (body === undefined) return json(404, { error: { code: 'not_found', message: key } });
      return json(200, body);
    });
    const deviceName = 'Kitchen iPad';
    const pushBody = {
      batchId: UUID2,
      dekGen: 1,
      changes: [{ id: UUID, baseSeq: 0, deleted: false, blob: BLOB }],
    };
    const results = await Promise.all([
      transport.prelogin({ username: 'ada' }),
      transport.register({
        username: 'ada',
        salt: SALT,
        kdf: V1_KDF,
        authKey: KEY32,
        recoveryAuthKey: KEY32,
        wrappedDekPw: WRAPPED,
        wrappedDekRec: WRAPPED,
        deviceName,
      }),
      transport.login({ username: 'ada', authKey: KEY32, deviceName }),
      transport.logout(),
      transport.recoverStart({ username: 'ada', recoveryAuthKey: KEY32 }),
      transport.recoverFinish({
        token: KEY32,
        salt: SALT,
        kdf: V1_KDF,
        authKey: KEY32,
        wrappedDekPw: WRAPPED,
        recoveryAuthKey: KEY32,
        wrappedDekRec: WRAPPED,
        deviceName,
      }),
      transport.account(),
      transport.accountKeys(),
      transport.changePassphrase({
        oldAuthKey: KEY32,
        salt: SALT,
        kdf: V1_KDF,
        authKey: KEY32,
        wrappedDekPw: WRAPPED,
      }),
      transport.rotateRecoveryKit({
        authKey: KEY32,
        recoveryAuthKey: KEY32,
        wrappedDekRec: WRAPPED,
      }),
      transport.reset({
        confirm: 'RESET ada',
        salt: SALT,
        kdf: V1_KDF,
        authKey: KEY32,
        wrappedDekPw: WRAPPED,
        recoveryAuthKey: KEY32,
        wrappedDekRec: WRAPPED,
      }),
      transport.deleteAccount({ authKey: KEY32 }),
      transport.sessions(),
      transport.revokeSession(UUID2),
      transport.pull(7, false),
      transport.pull(0, true),
      transport.push(pushBody),
    ]);
    expect(results.filter((result) => !result.ok)).toEqual([]);
    expect(calls).toHaveLength(17);
    const push = calls.find((call) => call.url === '/api/sync/push');
    expect(push?.init.body).toBe(JSON.stringify(pushBody));
    expect(headersOf(push)['Content-Type']).toBe('application/json');
    const del = calls.find((call) => call.url === '/api/account' && call.init.method === 'DELETE');
    expect(del?.init.body).toBe(JSON.stringify({ authKey: KEY32 }));
    expect(calls.find((call) => call.url === '/api/auth/logout')?.init.body).toBe('{}');
  });

  it('encodes a session id in the path', async () => {
    const { transport, calls } = fake(() => json(200, { ok: true }));
    await transport.revokeSession('a/b?c');
    expect(calls[0]?.url).toBe('/api/account/sessions/a%2Fb%3Fc');
  });

  it('passes keepalive and the abort signal through', async () => {
    const { transport, calls } = fake(() => json(200, { results: [] }));
    const controller = new AbortController();
    await transport.push(
      { batchId: UUID, dekGen: 1, changes: [{ id: UUID2, baseSeq: 0, deleted: true, blob: BLOB }] },
      { keepalive: true, signal: controller.signal },
    );
    expect(calls[0]?.init.keepalive).toBe(true);
    // The request's own signal combines the caller's, so the caller's abort still reaches it.
    const sent = calls[0]?.init.signal;
    expect(sent).toBeInstanceOf(AbortSignal);
    expect(sent?.aborted).toBe(false);
    controller.abort();
    expect(sent?.aborted).toBe(true);
    await transport.pull(1, false, { keepalive: false });
    expect(calls[1]?.init.keepalive).toBeUndefined();
  });

  it('maps a thrown fetch to offline', async () => {
    const transport = createTransport({
      fetch: () => Promise.reject(new TypeError('Failed to fetch')),
    });
    expect(await transport.session()).toEqual({ ok: false, kind: 'offline' });
  });

  it('maps a non-JSON server error to offline and a non-JSON success to invalid', async () => {
    const html = (status: number) => () =>
      new Response('<html>Bad gateway</html>', {
        status,
        headers: { 'Content-Type': 'text/html' },
      });
    expect(await fake(html(502)).transport.session()).toEqual({ ok: false, kind: 'offline' });
    expect(await fake(html(200)).transport.session()).toEqual({
      ok: false,
      kind: 'invalid',
      status: 200,
    });
    expect(await fake(html(404)).transport.session()).toEqual({
      ok: false,
      kind: 'invalid',
      status: 404,
    });
  });

  it('rejects a success body that does not match its schema', async () => {
    const { transport } = fake(() => json(200, { userId: 'not-a-uuid', username: 'ada' }));
    expect(await transport.session()).toEqual({ ok: false, kind: 'invalid', status: 200 });
    expect(logs.at(-1)).toMatchObject({
      code: 'transport.invalid',
      data: { route: 'session', status: 200 },
    });
  });

  it('rejects an error body that does not match the error schema', async () => {
    const { transport } = fake(() => json(500, { message: 'boom' }));
    expect(await transport.session()).toEqual({ ok: false, kind: 'invalid', status: 500 });
  });

  it('reads 429 with Retry-After in seconds, as a date, and missing', async () => {
    const limited = (headers: Record<string, string>) => () =>
      json(429, { error: { code: 'rate_limited', message: 'Slow down' } }, headers);
    expect(
      await fake(limited({ 'Retry-After': '42' })).transport.login({
        username: 'a',
        authKey: KEY32,
        deviceName: 'd',
      }),
    ).toEqual({
      ok: false,
      kind: 'http',
      status: 429,
      code: 'rate_limited',
      retryAfterSec: 42,
      minClientVersion: null,
      minValidSeq: null,
      reason: null,
    });
    const at = new Date(Date.now() + 61_000).toUTCString();
    const dated = await fake(limited({ 'Retry-After': at })).transport.session();
    expect(!dated.ok && dated.kind === 'http' ? dated.retryAfterSec : -1).toBeGreaterThanOrEqual(
      59,
    );
    const missing = await fake(limited({})).transport.session();
    expect(!missing.ok && missing.kind === 'http' ? missing.retryAfterSec : -1).toBeNull();
  });

  it('reads 410 reason and minValidSeq, and keeps an unknown reason as a short token', async () => {
    const gone = (reason: unknown) => () =>
      json(410, { error: { code: 'gone', message: 'Gone' }, minValidSeq: 40, reason });
    expect(await fake(gone('purged')).transport.pull(3, false)).toMatchObject({
      kind: 'http',
      status: 410,
      code: 'gone',
      minValidSeq: 40,
      reason: 'purged',
    });
    expect(await fake(gone('cursorAhead')).transport.pull(3, false)).toMatchObject({
      reason: 'cursorAhead',
    });
    expect(await fake(gone('somethingNew')).transport.pull(3, false)).toMatchObject({
      kind: 'http',
      code: 'gone',
      minValidSeq: 40,
      reason: 'somethingNew',
    });
    for (const odd of ['has spaces', 'x'.repeat(33), '', 7, null, { nested: true }]) {
      expect(await fake(gone(odd)).transport.pull(3, false)).toMatchObject({
        kind: 'http',
        code: 'gone',
        reason: 'unknown',
      });
    }
    const noReason = await fake(() =>
      json(410, { error: { code: 'gone', message: 'Gone' }, minValidSeq: 40 }),
    ).transport.pull(3, false);
    expect(noReason).toMatchObject({ kind: 'http', status: 410, reason: 'unknown' });
  });

  it('rejects a 410 without minValidSeq or with another code, and a 426 without minClientVersion', async () => {
    const invalid = (status: number) => ({ ok: false, kind: 'invalid', status });
    expect(
      await fake(() =>
        json(410, { error: { code: 'gone', message: 'Gone' }, reason: 'purged' }),
      ).transport.pull(3, false),
    ).toEqual(invalid(410));
    expect(
      await fake(() =>
        json(410, { error: { code: 'not_found', message: 'Gone' }, minValidSeq: 4 }),
      ).transport.pull(3, false),
    ).toEqual(invalid(410));
    expect(
      await fake(() =>
        json(426, { error: { code: 'update_required', message: 'Update' } }),
      ).transport.pull(0, false),
    ).toEqual(invalid(426));
    expect(
      await fake(() =>
        json(426, { error: { code: 'bad_request', message: 'Update' }, minClientVersion: '1.0.0' }),
      ).transport.pull(0, false),
    ).toEqual(invalid(426));
  });

  it('gives no reason on statuses other than 410', async () => {
    const result = await fake(() =>
      json(409, { error: { code: 'stale_key', message: 'Stale' }, reason: 'purged' }),
    ).transport.pull(3, false);
    expect(result).toMatchObject({ kind: 'http', status: 409, reason: null });
  });

  it('reads 426 minClientVersion', async () => {
    const { transport } = fake(() =>
      json(426, {
        error: { code: 'update_required', message: 'Update' },
        minClientVersion: '0.2.0',
      }),
    );
    expect(await transport.pull(0, false)).toMatchObject({
      kind: 'http',
      status: 426,
      code: 'update_required',
      minClientVersion: '0.2.0',
    });
  });

  it('never logs a request or response body', async () => {
    const secret = 'correct horse battery staple';
    const { transport } = fake(() => json(200, { userId: secret }));
    await transport.login({ username: secret, authKey: KEY32, deviceName: secret });
    await fake(() => new Response(secret, { status: 400 })).transport.session();
    expect(logs.length).toBeGreaterThan(0);
    expect(JSON.stringify(logs)).not.toContain(secret);
    expect(JSON.stringify(logs)).not.toContain(KEY32);
  });

  it('uses the global fetch by default', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, { ok: true }));
    try {
      expect(await createTransport().logout()).toEqual({ ok: true, value: { ok: true } });
      expect(spy).toHaveBeenCalledWith(
        '/api/auth/logout',
        expect.objectContaining({ method: 'POST' }),
      );
    } finally {
      spy.mockRestore();
    }
  });
});

describe('pushBodyBytes', () => {
  it('counts UTF-8 bytes of the serialized body', () => {
    const body = {
      batchId: UUID,
      dekGen: 1,
      changes: [{ id: UUID2, baseSeq: 0, deleted: false, blob: BLOB }],
    };
    expect(pushBodyBytes(body)).toBe(JSON.stringify(body).length);
  });
});

/** A fetch that never answers on its own; it rejects with an AbortError when its signal aborts. */
function hanging() {
  const calls: Call[] = [];
  const transport = createTransport({
    fetch: (url, init) => {
      calls.push({ url, init });
      return new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => {
          reject(new DOMException('The operation was aborted.', 'AbortError'));
        });
      });
    },
  });
  return { transport, calls };
}

describe('aborting requests (K42)', () => {
  it("returns 'aborted', not 'offline', and logs nothing when quiesce aborts a request in flight", async () => {
    const { transport, calls } = hanging();
    const pending = transport.account();
    await vi.waitFor(() => {
      expect(calls).toHaveLength(1);
    });
    transport.quiesce();
    expect(await pending).toEqual({ ok: false, kind: 'aborted' });
    expect(logs).toEqual([]);
  });

  it('aborts every request in flight, not only one', async () => {
    const { transport, calls } = hanging();
    const a = transport.account();
    const b = transport.sessions();
    const c = transport.pull(0, false);
    await vi.waitFor(() => {
      expect(calls).toHaveLength(3);
    });
    transport.quiesce();
    expect(await Promise.all([a, b, c])).toEqual([
      { ok: false, kind: 'aborted' },
      { ok: false, kind: 'aborted' },
      { ok: false, kind: 'aborted' },
    ]);
  });

  it("returns 'aborted' for a caller's own signal, and the other requests keep going", async () => {
    const { transport, calls } = hanging();
    const controller = new AbortController();
    const mine = transport.account({ signal: controller.signal });
    const other = transport.sessions();
    await vi.waitFor(() => {
      expect(calls).toHaveLength(2);
    });
    controller.abort();
    expect(await mine).toEqual({ ok: false, kind: 'aborted' });
    expect(calls[1]?.init.signal?.aborted).toBe(false);
    transport.quiesce();
    expect(await other).toEqual({ ok: false, kind: 'aborted' });
    expect(logs).toEqual([]);
  });

  it('refuses a request whose caller signal is already aborted, without calling fetch', async () => {
    const { transport, calls } = fake(() => json(200, { ok: true }));
    const controller = new AbortController();
    controller.abort();
    expect(await transport.account({ signal: controller.signal })).toEqual({
      ok: false,
      kind: 'aborted',
    });
    expect(calls).toHaveLength(0);
  });

  it('refuses new requests while quiesced, except logout, and serves them again after the release', async () => {
    const { transport, calls } = fake(() => json(200, { ok: true }));
    const release = transport.quiesce();
    expect(await transport.pull(0, false)).toEqual({ ok: false, kind: 'aborted' });
    expect(await transport.account()).toEqual({ ok: false, kind: 'aborted' });
    expect(calls).toHaveLength(0);
    expect(await transport.logout()).toEqual({ ok: true, value: { ok: true } });
    expect(calls.map((call) => call.url)).toEqual(['/api/auth/logout']);
    release();
    expect((await transport.logout()).ok).toBe(true);
    expect(calls).toHaveLength(2);
    expect(await transport.session()).not.toEqual({ ok: false, kind: 'aborted' });
    expect(calls).toHaveLength(3);
  });

  it('counts holders: an idempotent release of one does not lift the other', async () => {
    const { transport, calls } = fake(() => json(200, { ok: true }));
    const first = transport.quiesce();
    const second = transport.quiesce();
    first();
    first();
    expect(await transport.session()).toEqual({ ok: false, kind: 'aborted' });
    second();
    await transport.session();
    expect(calls).toHaveLength(1);
  });

  it('aborts a request still waiting for the client version, without fetching', async () => {
    resetClientVersionForTests();
    const calls: Call[] = [];
    const transport = createTransport({
      fetch: (url, init) => {
        calls.push({ url, init });
        return Promise.resolve(json(200, { ok: true }));
      },
    });
    const pending = transport.session();
    transport.quiesce();
    setClientVersion(CLIENT_VERSION);
    expect(await pending).toEqual({ ok: false, kind: 'aborted' });
    expect(calls).toHaveLength(0);
  });

  it('an abort while the response body is read is aborted too', async () => {
    let abort: (() => void) | undefined;
    const transport = createTransport({
      fetch: (_url, init) => {
        const body = {
          status: 200,
          ok: true,
          headers: new Headers(),
          json: () =>
            new Promise<unknown>((_resolve, reject) => {
              abort = () => {
                reject(new DOMException('aborted', 'AbortError'));
              };
              init.signal?.addEventListener('abort', abort);
            }),
        };
        return Promise.resolve(body as unknown as Response);
      },
    });
    const pending = transport.session();
    await vi.waitFor(() => {
      expect(abort).toBeDefined();
    });
    transport.quiesce();
    expect(await pending).toEqual({ ok: false, kind: 'aborted' });
    expect(logs).toEqual([]);
  });

  it('a genuine network failure stays offline', async () => {
    const transport = createTransport({
      fetch: () => Promise.reject(new TypeError('Failed to fetch')),
    });
    transport.quiesce()();
    expect(await transport.session()).toEqual({ ok: false, kind: 'offline' });
  });
});
