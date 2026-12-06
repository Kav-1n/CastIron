import { describe, expect, it } from 'vitest';
import { DEVICE_NAME_MAX, V1_KDF, PreloginResponse, Salt } from '@castiron/core/sync';
import { BACKENDS, useDb } from '../test/backends.ts';
import {
  DAY,
  HOUR,
  MINUTE,
  expectNoSecretsInLogs,
  loginBody,
  makeHarness,
  newCredentials,
  rand,
  resetBody,
  signedIn,
  type Client,
  type Credentials,
  type Harness,
} from '../test/harness.ts';
import { UNAUTHORIZED_MESSAGE } from '../errors.ts';
import { IP_LIMIT, USER_FAILURE_LIMIT } from '../rate-limit.ts';
import { SESSION_ABSOLUTE_MS, SESSION_SLIDING_MS, cookieName } from '../auth/session.ts';

const UNAUTHORIZED = { error: { code: 'unauthorized', message: UNAUTHORIZED_MESSAGE } };

/** Response headers minus those that legitimately differ per request. */
function comparableHeaders(headers: Headers): [string, string][] {
  return [...headers.entries()].filter(
    ([name]) => !['date', 'x-request-id', 'cf-ray'].includes(name.toLowerCase()),
  );
}

const prelogin = (client: Client, username: string) =>
  client.call<PreloginResponse>('POST', '/api/auth/prelogin', { username });

const session = (client: Client) =>
  client.call<{ userId: string; username: string; dekGen: number; sessionId: string }>(
    'GET',
    '/api/auth/session',
  );

/** A failed login from a fresh device (and IP), so only the per-username limit applies. */
const failLogin = (h: Harness, username: string) =>
  h.client().login({ ...newCredentials(username), authKey: rand(32) });

function sessionCookie(res: { headers: Headers }): string | undefined {
  return res.headers.getSetCookie().find((line) => /^(__Host-)?sid=/.test(line));
}

async function sessionRow(h: Harness, client: Client) {
  const me = await session(client);
  return h.db.first<{ last_used_at: number; expires_at: number }>(
    'SELECT last_used_at, expires_at FROM sessions WHERE id = ?1',
    [me.body.sessionId],
  );
}

function recoverFinishBody(token: string, next: Credentials) {
  return {
    token,
    salt: next.salt,
    kdf: next.kdf,
    authKey: next.authKey,
    wrappedDekPw: next.wrappedDekPw,
    recoveryAuthKey: next.recoveryAuthKey,
    wrappedDekRec: next.wrappedDekRec,
    deviceName: 'Recovered laptop',
  };
}

describe.each(BACKENDS)('POST /api/auth/prelogin (%s)', (backend) => {
  const db = useDb(backend);

  it("returns a registered user's salt and KDF parameters", async () => {
    const h = makeHarness(db());
    const { creds } = await signedIn(h, 'alice');
    const res = await prelogin(h.client(), 'Alice');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ salt: creds.salt, kdf: creds.kdf });
  });

  it('returns a deterministic fake salt for an unknown user, indistinguishable from a real one', async () => {
    const h = makeHarness(db());
    const real = await prelogin(h.client(), (await signedIn(h, 'alice')).creds.username);
    const fake = await prelogin(h.client(), 'ghost');
    expect(fake.status).toBe(real.status);
    expect(Object.keys(fake.body).sort()).toEqual(Object.keys(real.body).sort());
    expect(Salt.safeParse(fake.body.salt).success).toBe(true);
    expect(fake.body.salt).toHaveLength(real.body.salt.length);
    expect(fake.body.kdf).toEqual(V1_KDF);
    // Same answer every time, and for every spelling that normalizes to the same name.
    expect((await prelogin(h.client(), 'ghost')).body).toEqual(fake.body);
    expect((await prelogin(h.client(), ' GHOST ')).body).toEqual(fake.body);
    // Different per username, and per server pepper.
    expect((await prelogin(h.client(), 'ghost2')).body.salt).not.toBe(fake.body.salt);
    const other = makeHarness(db(), { pepper: new Uint8Array(32).fill(0x33) });
    expect((await prelogin(other.client(), 'ghost')).body.salt).not.toBe(fake.body.salt);
  });

  it('rejects an invalid username with 400', async () => {
    const h = makeHarness(db());
    const res = await prelogin(h.client(), '   ');
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ error: { code: 'bad_request' } });
  });
});

describe.each(BACKENDS)('POST /api/auth/register (%s)', (backend) => {
  const db = useDb(backend);

  it('creates the account, stores only server-side derivations and sets a __Host- session cookie', async () => {
    const h = makeHarness(db());
    const client = h.client();
    const creds = newCredentials('Alice');
    const res = await client.register(creds);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ userId: expect.any(String) as string, dekGen: 1 });

    const cookie = sessionCookie(res) ?? '';
    expect(cookie).toMatch(/^__Host-sid=[A-Za-z0-9_-]{43};/);
    expect(cookie).toMatch(/; HttpOnly/i);
    expect(cookie).toMatch(/; Secure/i);
    expect(cookie).toMatch(/; SameSite=Strict/i);
    expect(cookie).toMatch(/; Path=\//i);
    expect(cookie).not.toMatch(/Domain=/i);
    expect(cookie).toContain(`Max-Age=${String(SESSION_SLIDING_MS / 1000)}`);

    const row = await h.db.first<Record<string, unknown>>('SELECT * FROM users WHERE id = ?1', [
      res.body.userId,
    ]);
    expect(row).toMatchObject({ username: 'alice', salt: creds.salt, dek_gen: 1, seq: 0 });
    const stored = JSON.stringify(row);
    for (const secret of [
      creds.authKey,
      creds.recoveryAuthKey,
      creds.wrappedDekPw,
      creds.wrappedDekRec,
    ]) {
      expect(stored).not.toContain(secret);
    }
    const token = (client.cookie ?? '').slice(0, 20);
    expect(JSON.stringify(await h.db.all('SELECT * FROM sessions'))).not.toContain(token);

    expect((await session(client)).body).toMatchObject({
      userId: res.body.userId,
      username: 'alice',
    });
  });

  it.each(['alice', 'ALICE', 'ａｌｉｃｅ', ' Alice '])(
    'refuses %j once alice exists (409 username_taken)',
    async (name) => {
      const h = makeHarness(db());
      await signedIn(h, 'alice');
      const res = await h.client().register(newCredentials(name));
      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({ error: { code: 'username_taken' } });
    },
  );

  it.each(['  ', 'al', 'аlice', 'al__ice', 'admin'])(
    'rejects the username %j with 400',
    async (name) => {
      const h = makeHarness(db());
      const res = await h.client().register(newCredentials(name));
      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ error: { code: 'bad_request' } });
    },
  );

  it('rejects malformed key material with 400', async () => {
    const h = makeHarness(db());
    const res = await h.client().register({ ...newCredentials('alice'), authKey: 'short' });
    expect(res.status).toBe(400);
  });

  it('is closed when ALLOW_SIGNUP is false (403 signup_closed)', async () => {
    const h = makeHarness(db(), { allowSignup: false });
    const res = await h.client().register(newCredentials('alice'));
    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ error: { code: 'signup_closed' } });
  });

  it('is closed once MAX_USERS accounts exist (403 signup_closed), without leaving a session', async () => {
    const h = makeHarness(db(), { maxUsers: 1 });
    await signedIn(h, 'alice');
    const client = h.client();
    const res = await client.register(newCredentials('bob'));
    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ error: { code: 'signup_closed' } });
    expect(client.cookie).toBeUndefined();
    expect(await h.db.all('SELECT id FROM sessions')).toHaveLength(1);
  });
});

describe.each(BACKENDS)('POST /api/auth/login (%s)', (backend) => {
  const db = useDb(backend);

  it('signs in with the right authKey and returns the client-wrapped DEK unchanged', async () => {
    const h = makeHarness(db());
    const { creds, userId } = await signedIn(h, 'alice');
    const device = h.client();
    const res = await device.login({ ...creds, username: 'ALICE' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ userId, wrappedDekPw: creds.wrappedDekPw, dekGen: 1 });
    expect(device.cookie).toBeDefined();
    expect((await session(device)).body.userId).toBe(userId);
  });

  it('answers a wrong key and an unknown user with the same 401', async () => {
    const h = makeHarness(db());
    const { creds } = await signedIn(h, 'alice');
    const wrong = await h.client().login({ ...creds, authKey: rand(32) });
    const unknown = await h.client().login(newCredentials('nobody'));
    const invalid = await h.client().login(newCredentials('a'));
    for (const res of [wrong, unknown, invalid]) {
      expect(res.status).toBe(401);
      expect(res.body).toEqual(UNAUTHORIZED);
    }
  });

  it('locks a username after 10 failures and doubles the lockout the next time within 24 h', async () => {
    const h = makeHarness(db());
    const { creds } = await signedIn(h, 'alice');
    for (let i = 0; i < USER_FAILURE_LIMIT; i++) {
      expect((await failLogin(h, 'alice')).status).toBe(401);
    }
    const locked = await h.client().login(creds);
    expect(locked.status).toBe(429);
    expect(locked.body).toMatchObject({ error: { code: 'rate_limited' } });
    expect(locked.headers.get('Retry-After')).toBe(String(15 * 60));

    h.clock.advance(15 * MINUTE);
    expect((await h.client().login(creds)).status).toBe(200);

    for (let i = 0; i < USER_FAILURE_LIMIT; i++) await failLogin(h, 'alice');
    const again = await h.client().login(creds);
    expect(again.status).toBe(429);
    expect(again.headers.get('Retry-After')).toBe(String(30 * 60));
    h.clock.advance(15 * MINUTE);
    expect((await h.client().login(creds)).status).toBe(429);
    h.clock.advance(15 * MINUTE);
    expect((await h.client().login(creds)).status).toBe(200);
  });

  it('locks unknown usernames exactly like real ones', async () => {
    const h = makeHarness(db());
    for (let i = 0; i < USER_FAILURE_LIMIT; i++) await failLogin(h, 'ghost');
    expect((await failLogin(h, 'ghost')).status).toBe(429);
    // Other usernames are unaffected.
    expect((await failLogin(h, 'ghost2')).status).toBe(401);
  });

  it('limits auth requests per IP (11th in a minute is 429), across the auth endpoints', async () => {
    const h = makeHarness(db());
    const client = h.client();
    for (let i = 0; i < IP_LIMIT - 1; i++) {
      expect((await prelogin(client, `user${String(i)}`)).status).toBe(200);
    }
    expect((await client.login(newCredentials('someone'))).status).toBe(401);
    const limited = await prelogin(client, 'another');
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get('Retry-After'))).toBeGreaterThan(0);
    // Another IP is not affected; the window resets after a minute.
    expect((await prelogin(h.client(), 'another')).status).toBe(200);
    h.clock.advance(MINUTE);
    expect((await prelogin(client, 'another')).status).toBe(200);
  });
});

describe.each(BACKENDS)('sessions (%s)', (backend) => {
  const db = useDb(backend);

  it('GET /api/auth/session describes the session; without one it is 401', async () => {
    const h = makeHarness(db());
    const { client, userId } = await signedIn(h, 'alice');
    const res = await session(client);
    expect(res.body).toEqual({
      userId,
      username: 'alice',
      dekGen: 1,
      sessionId: expect.any(String) as string,
    });
    expect((await session(h.client())).body).toEqual(UNAUTHORIZED);
    const forged = h.client();
    forged.cookie = rand(32);
    expect((await session(forged)).status).toBe(401);
  });

  it('logout deletes the session and clears the cookie', async () => {
    const h = makeHarness(db());
    const { client } = await signedIn(h, 'alice');
    const token = client.cookie;
    const res = await client.call('POST', '/api/auth/logout');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(client.cookie).toBeUndefined();
    client.cookie = token;
    expect((await session(client)).status).toBe(401);
    expect((await client.call('POST', '/api/auth/logout')).status).toBe(401);
  });

  it('slides the expiry at most once an hour and re-sends the cookie when it does', async () => {
    const h = makeHarness(db());
    const { client } = await signedIn(h, 'alice');
    const start = h.clock.now;
    h.clock.advance(30 * MINUTE);
    const quiet = await session(client);
    expect(sessionCookie(quiet)).toBeUndefined();
    expect(await sessionRow(h, client)).toEqual({
      last_used_at: start,
      expires_at: start + SESSION_SLIDING_MS,
    });

    h.clock.advance(30 * MINUTE);
    const touched = await session(client);
    expect(sessionCookie(touched)).toContain(`Max-Age=${String(SESSION_SLIDING_MS / 1000)}`);
    expect(await sessionRow(h, client)).toEqual({
      last_used_at: start + HOUR,
      expires_at: start + HOUR + SESSION_SLIDING_MS,
    });
  });

  it('expires after 60 days without use, but not while in use', async () => {
    const h = makeHarness(db());
    const { client } = await signedIn(h, 'alice');
    h.clock.advance(59 * DAY);
    expect((await session(client)).status).toBe(200);
    h.clock.advance(59 * DAY);
    expect((await session(client)).status).toBe(200);
    h.clock.advance(60 * DAY);
    expect((await session(client)).status).toBe(401);
  });

  it('expires 400 days after sign-in however active it is', async () => {
    const h = makeHarness(db());
    const { client } = await signedIn(h, 'alice');
    for (let day = 50; day < 400; day += 50) {
      h.clock.advance(50 * DAY);
      const res = await session(client);
      expect(res.status, `day ${String(day)}`).toBe(200);
      if (day === 350) {
        // The cookie never outlives the absolute expiry.
        expect(sessionCookie(res)).toContain(
          `Max-Age=${String((SESSION_ABSOLUTE_MS - 350 * DAY) / 1000)}`,
        );
      }
    }
    h.clock.advance(50 * DAY);
    expect((await session(client)).status).toBe(401);
  });
});

describe.each(BACKENDS)('account recovery (%s)', (backend) => {
  const db = useDb(backend);

  async function start(h: Harness, creds: Credentials) {
    return h
      .client()
      .call<{ userId: string; wrappedDekRec: string; dekGen: number; token: string }>(
        'POST',
        '/api/auth/recover/start',
        { username: creds.username, recoveryAuthKey: creds.recoveryAuthKey },
      );
  }

  it('recovers with the recovery key: new keys work, old ones and every old session stop working', async () => {
    const h = makeHarness(db());
    const { client: oldDevice, creds, userId } = await signedIn(h, 'alice');
    const started = await start(h, creds);
    expect(started.status).toBe(200);
    expect(started.body).toMatchObject({ userId, wrappedDekRec: creds.wrappedDekRec, dekGen: 1 });

    const next = { ...newCredentials('alice'), deviceName: 'Recovered laptop' };
    const device = h.client();
    const finished = await device.call(
      'POST',
      '/api/auth/recover/finish',
      recoverFinishBody(started.body.token, next),
    );
    expect(finished.status).toBe(200);
    expect(finished.body).toEqual({ userId, dekGen: 1 });
    expect(device.cookie).toBeDefined();
    expect((await session(device)).status).toBe(200);

    expect((await session(oldDevice)).status).toBe(401);
    expect((await h.client().login(creds)).status).toBe(401);
    const login = await h.client().login(next);
    expect(login.status).toBe(200);
    expect(login.body.wrappedDekPw).toBe(next.wrappedDekPw);
    expect((await start(h, creds)).status).toBe(401);
    expect((await start(h, next)).status).toBe(200);
    expect((await prelogin(h.client(), 'alice')).body.salt).toBe(next.salt);
  });

  it('uses a recovery token once', async () => {
    const h = makeHarness(db());
    const { creds } = await signedIn(h, 'alice');
    const { token } = (await start(h, creds)).body;
    const body = recoverFinishBody(token, newCredentials('alice'));
    expect((await h.client().call('POST', '/api/auth/recover/finish', body)).status).toBe(200);
    const reused = await h.client().call('POST', '/api/auth/recover/finish', body);
    expect(reused.status).toBe(401);
    expect(reused.body).toEqual(UNAUTHORIZED);
  });

  it('expires a recovery token after 10 minutes', async () => {
    const h = makeHarness(db());
    const { creds } = await signedIn(h, 'alice');
    const { token } = (await start(h, creds)).body;
    h.clock.advance(10 * MINUTE);
    const res = await h
      .client()
      .call('POST', '/api/auth/recover/finish', recoverFinishBody(token, newCredentials('alice')));
    expect(res.status).toBe(401);
  });

  it('rejects an unknown token and a wrong recovery key with the uniform 401', async () => {
    const h = makeHarness(db());
    const { creds } = await signedIn(h, 'alice');
    const forged = await h
      .client()
      .call(
        'POST',
        '/api/auth/recover/finish',
        recoverFinishBody(rand(32), newCredentials('alice')),
      );
    expect(forged.body).toEqual(UNAUTHORIZED);
    const wrong = await start(h, { ...creds, recoveryAuthKey: rand(32) });
    expect(wrong.status).toBe(401);
    expect(wrong.body).toEqual(UNAUTHORIZED);
    // The login key is not a recovery key.
    expect((await start(h, { ...creds, recoveryAuthKey: creds.authKey })).status).toBe(401);
  });

  it('counts failed recovery attempts towards the username lockout', async () => {
    const h = makeHarness(db());
    const { creds } = await signedIn(h, 'alice');
    for (let i = 0; i < USER_FAILURE_LIMIT; i++) {
      await start(h, { ...creds, recoveryAuthKey: rand(32) });
    }
    expect((await start(h, creds)).status).toBe(429);
    expect((await h.client().login(creds)).status).toBe(429);
  });

  it('M1: a token that expires while the new session token is hashed is 401 and changes nothing', async () => {
    const h = makeHarness(db());
    const { creds } = await signedIn(h, 'alice');
    const { token } = (await start(h, creds)).body;
    h.clock.advance(9 * MINUTE);
    const before = await everyTable(h);
    // A slow hash: the clock passes the token's expiry after the pre-checks and the crypto work.
    h.onPause('sessionHash', () => {
      h.clock.advance(2 * MINUTE);
      return Promise.resolve();
    });
    const res = await h
      .client()
      .call('POST', '/api/auth/recover/finish', recoverFinishBody(token, newCredentials('alice')));
    expect(res.status).toBe(401);
    expect(res.body).toEqual(UNAUTHORIZED);
    expect(sessionCookie(res)).toBeUndefined();
    expect(await everyTable(h)).toEqual(before);
  });
});

/** Every row of every table, to prove a request changed nothing. */
async function everyTable(h: Harness): Promise<Record<string, unknown[]>> {
  const tables = ['users', 'sessions', 'recovery_tokens', 'rate_limits', 'records', 'push_batches'];
  const rows: Record<string, unknown[]> = {};
  for (const table of tables) rows[table] = await h.db.all(`SELECT * FROM ${table} ORDER BY 1`);
  return rows;
}

describe.each(BACKENDS)('auth logging (%s)', (backend) => {
  const db = useDb(backend);

  it('logs auth events without usernames, IPs, keys or tokens', async () => {
    const h = makeHarness(db());
    const { client, creds, userId } = await signedIn(h, 'loggeduser');
    await h.client().login(creds);
    await h.client().login({ ...creds, authKey: rand(32) });
    await client.call('POST', '/api/auth/logout');
    expect(h.logs.map((entry) => entry.event)).toEqual([
      'register',
      'login',
      'login_failed',
      'logout',
    ]);
    expect(h.logs[0]).toEqual({ level: 'info', event: 'register', userId });
    expectNoSecretsInLogs(h.logs, [
      creds.username,
      client.ip,
      creds.authKey,
      creds.recoveryAuthKey,
      creds.wrappedDekPw,
      creds.salt,
      loginBody(creds).deviceName,
    ]);
  });
});

describe.each(BACKENDS)('F2: guarded session and token issuance (%s)', (backend) => {
  const db = useDb(backend);

  /** A signed-in device for alice, plus a recovery token for the recovery-finish competitor. */
  async function setup(h: Harness) {
    const { client, creds, userId } = await signedIn(h, 'alice');
    const started = await h.client().call<{ token: string }>('POST', '/api/auth/recover/start', {
      username: 'alice',
      recoveryAuthKey: creds.recoveryAuthKey,
    });
    expect(started.status).toBe(200);
    const next = newCredentials('alice');
    const competitors = {
      'a passphrase change': () =>
        client.call('POST', '/api/account/passphrase', {
          oldAuthKey: creds.authKey,
          salt: next.salt,
          kdf: next.kdf,
          authKey: next.authKey,
          wrappedDekPw: next.wrappedDekPw,
        }),
      'a reset': () => client.call('POST', '/api/account/reset', resetBody('alice', next)),
      'a recovery finish': () =>
        h
          .client()
          .call('POST', '/api/auth/recover/finish', recoverFinishBody(started.body.token, next)),
      'a kit rotation': () =>
        client.call('POST', '/api/account/recovery-kit', {
          authKey: creds.authKey,
          recoveryAuthKey: next.recoveryAuthKey,
          wrappedDekRec: next.wrappedDekRec,
        }),
    };
    return { creds, userId, competitors };
  }

  const count = async (h: Harness, table: string, userId: string) =>
    (
      await h.db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table} WHERE user_id = ?1`, [
        userId,
      ])
    )?.n ?? 0;

  it.each(['a passphrase change', 'a reset', 'a recovery finish'] as const)(
    'login: %s committed between verification and issuance is 401, with no session row',
    async (name) => {
      const h = makeHarness(db());
      const { creds, userId, competitors } = await setup(h);
      let sessions = -1;
      h.onPause('login', async () => {
        expect((await competitors[name]()).status).toBe(200);
        sessions = await count(h, 'sessions', userId);
      });
      const device = h.client();
      const res = await device.login(creds);
      expect(res.status).toBe(401);
      expect(res.body).toEqual(UNAUTHORIZED);
      expect(device.cookie).toBeUndefined();
      expect(await count(h, 'sessions', userId)).toBe(sessions);
    },
  );

  it.each(['a reset', 'a recovery finish', 'a kit rotation'] as const)(
    'recovery start: %s committed between verification and issuance is 401, with no new token row',
    async (name) => {
      const h = makeHarness(db());
      const { creds, userId, competitors } = await setup(h);
      let tokens = -1;
      h.onPause('recoverStart', async () => {
        expect((await competitors[name]()).status).toBe(200);
        tokens = await count(h, 'recovery_tokens', userId);
      });
      const res = await h.client().call('POST', '/api/auth/recover/start', {
        username: 'alice',
        recoveryAuthKey: creds.recoveryAuthKey,
      });
      expect(res.status).toBe(401);
      expect(res.body).toEqual(UNAUTHORIZED);
      expect(await count(h, 'recovery_tokens', userId)).toBe(tokens);
    },
  );

  it('recovery start: a passphrase change in between does not invalidate the recovery key (200)', async () => {
    // The guard is the recovery hash and key generation (F2); a passphrase change touches neither.
    const h = makeHarness(db());
    const { creds, competitors } = await setup(h);
    h.onPause('recoverStart', async () => {
      expect((await competitors['a passphrase change']()).status).toBe(200);
    });
    const res = await h.client().call('POST', '/api/auth/recover/start', {
      username: 'alice',
      recoveryAuthKey: creds.recoveryAuthKey,
    });
    expect(res.status).toBe(200);
  });
});

describe.each(BACKENDS)('A2 and F6: lockouts (%s)', (backend) => {
  const db = useDb(backend);

  /** The response minus headers that legitimately differ per request. */
  function comparable(res: { status: number; body: unknown; headers: Headers }) {
    return { status: res.status, body: res.body, headers: comparableHeaders(res.headers) };
  }

  const attempts = {
    login: (h: Harness, username: string) =>
      h.client().login({ ...newCredentials(username), authKey: rand(32) }),
    'recovery start': (h: Harness, username: string) =>
      h.client().call('POST', '/api/auth/recover/start', { username, recoveryAuthKey: rand(32) }),
  };

  it.each(Object.keys(attempts) as (keyof typeof attempts)[])(
    '%s: a nonexistent and an existing username get identical 401s, then the identical 429',
    async (kind) => {
      const h = makeHarness(db());
      await signedIn(h, 'alice');
      const attempt = attempts[kind];
      for (let i = 1; i <= USER_FAILURE_LIMIT + 1; i++) {
        const real = comparable(await attempt(h, 'alice'));
        const ghost = comparable(await attempt(h, 'ghost'));
        expect(ghost, `attempt ${String(i)}`).toEqual(real);
        if (i <= USER_FAILURE_LIMIT) {
          expect(real.status).toBe(401);
          expect(real.body).toEqual(UNAUTHORIZED);
        } else {
          expect(real.status).toBe(429);
          expect(real.headers).toContainEqual(['retry-after', String(15 * 60)]);
        }
      }
    },
  );

  it('creates exactly one 15-minute lock when failures race past the limit', async () => {
    const h = makeHarness(db());
    const { creds } = await signedIn(h, 'alice');
    for (let i = 0; i < USER_FAILURE_LIMIT - 2; i++) await failLogin(h, 'alice');
    // Start the rest together, at distinct millisecond timestamps within one failure window.
    const racing: Promise<unknown>[] = [];
    for (let i = 0; i < 8; i++) {
      racing.push(failLogin(h, 'alice'));
      h.clock.advance(1);
    }
    await Promise.all(racing);
    // Lock rows hold the lock's end in epoch ms; failure counters hold small counts.
    const locks = await h.db.all<{ count: number }>(
      'SELECT count FROM rate_limits WHERE count > ?1',
      [1_000_000_000_000],
    );
    expect(locks).toHaveLength(1);
    const end = locks[0]?.count ?? 0;
    expect(end - h.clock.now).toBeGreaterThan(15 * MINUTE - 10);
    expect(end - h.clock.now).toBeLessThanOrEqual(15 * MINUTE);
    const locked = await h.client().login(creds);
    expect(locked.status).toBe(429);
  });

  it('escalates 15, 30, 60, 60 minutes across lock cycles within 24 h', async () => {
    const h = makeHarness(db());
    const { creds } = await signedIn(h, 'alice');
    for (const minutes of [15, 30, 60, 60]) {
      for (let i = 0; i < USER_FAILURE_LIMIT; i++) {
        expect((await failLogin(h, 'alice')).status).toBe(401);
      }
      const locked = await h.client().login(creds);
      expect(locked.status).toBe(429);
      expect(locked.headers.get('Retry-After')).toBe(String(minutes * 60));
      h.clock.advance(minutes * MINUTE - 1);
      expect((await h.client().login(creds)).status).toBe(429);
      h.clock.advance(1);
      expect((await h.client().login(creds)).status).toBe(200);
    }
    // A day later the history is forgotten.
    h.clock.advance(DAY);
    for (let i = 0; i < USER_FAILURE_LIMIT; i++) await failLogin(h, 'alice');
    expect((await h.client().login(creds)).headers.get('Retry-After')).toBe(String(15 * 60));
  });

  it('a reused username starts clean after deletion and registration', async () => {
    const h = makeHarness(db());
    const { client, creds } = await signedIn(h, 'alice');
    for (let i = 0; i < USER_FAILURE_LIMIT - 1; i++) await failLogin(h, 'alice');
    expect((await client.call('DELETE', '/api/account', { authKey: creds.authKey })).status).toBe(
      200,
    );
    const again = newCredentials('alice');
    expect((await h.client().register(again)).status).toBe(200);
    for (let i = 0; i < USER_FAILURE_LIMIT - 1; i++) await failLogin(h, 'alice');
    expect((await h.client().login(again)).status).toBe(200);
  });

  it('registering a locked-out unknown username clears its lockout', async () => {
    const h = makeHarness(db());
    for (let i = 0; i < USER_FAILURE_LIMIT; i++) await failLogin(h, 'carol');
    expect((await failLogin(h, 'carol')).status).toBe(429);
    const carol = newCredentials('carol');
    expect((await h.client().register(carol)).status).toBe(200);
    expect((await h.client().login(carol)).status).toBe(200);
  });
});

describe.each(BACKENDS)('F8: enumeration and the pinned KDF (%s)', (backend) => {
  const db = useDb(backend);
  const otherKdf = { ...V1_KDF, m: 131_072 };

  it('prelogin answers a known and an unknown user with the same shape and the constant KDF', async () => {
    const h = makeHarness(db());
    await signedIn(h, 'alice');
    const known = await prelogin(h.client(), 'alice');
    const unknown = await prelogin(h.client(), 'ghost');
    for (const res of [known, unknown]) {
      expect(res.status).toBe(200);
      expect(Object.keys(res.body).sort()).toEqual(['kdf', 'salt']);
      expect(res.body.kdf).toEqual(V1_KDF);
    }
    expect(comparableHeaders(known.headers)).toEqual(comparableHeaders(unknown.headers));
  });

  it('register with signup closed and a taken name is 403 signup_closed, not 409', async () => {
    const h = makeHarness(db(), { maxUsers: 1 });
    await signedIn(h, 'alice');
    const res = await h.client().register(newCredentials('alice'));
    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ error: { code: 'signup_closed' } });
  });

  it('rejects a non-v1 KDF with 400 on register, passphrase change, recovery finish and reset', async () => {
    const h = makeHarness(db());
    const bob = await h.client().call('POST', '/api/auth/register', {
      ...newCredentials('bob'),
      kdf: otherKdf,
    });
    expect(bob.status).toBe(400);
    const { client, creds } = await signedIn(h, 'alice');
    const next = newCredentials('alice');
    const passphrase = await client.call('POST', '/api/account/passphrase', {
      oldAuthKey: creds.authKey,
      salt: next.salt,
      kdf: otherKdf,
      authKey: next.authKey,
      wrappedDekPw: next.wrappedDekPw,
    });
    const reset = await client.call('POST', '/api/account/reset', {
      ...resetBody('alice', next),
      kdf: otherKdf,
    });
    const started = await h.client().call<{ token: string }>('POST', '/api/auth/recover/start', {
      username: 'alice',
      recoveryAuthKey: creds.recoveryAuthKey,
    });
    const finish = await h.client().call('POST', '/api/auth/recover/finish', {
      ...recoverFinishBody(started.body.token, next),
      kdf: otherKdf,
    });
    for (const res of [passphrase, reset, finish]) {
      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ error: { code: 'bad_request' } });
    }
    // Nothing changed: the old key still logs in.
    expect((await h.client().login(creds)).status).toBe(200);
  });
});

describe.each(BACKENDS)('A6: device names (%s)', (backend) => {
  const db = useDb(backend);
  const tooLong = 'x'.repeat(DEVICE_NAME_MAX + 1);

  async function storedNames(h: Harness): Promise<string[]> {
    const rows = await h.db.all<{ device_name: string }>(
      'SELECT device_name FROM sessions ORDER BY created_at, id',
    );
    return rows.map((r) => r.device_name);
  }

  it.each([
    ['101 characters', tooLong],
    ['only whitespace', ' \t '],
    ['a control character', 'Phone\u0007'],
  ])(
    'rejects a device name of %s with 400 on register, login and recovery finish',
    async (_n, name) => {
      const h = makeHarness(db());
      expect((await h.client().register(newCredentials('bob', name))).status).toBe(400);
      const { creds } = await signedIn(h, 'alice');
      expect((await h.client().login({ ...creds, deviceName: name })).status).toBe(400);
      const started = await h.client().call<{ token: string }>('POST', '/api/auth/recover/start', {
        username: 'alice',
        recoveryAuthKey: creds.recoveryAuthKey,
      });
      const finish = await h.client().call('POST', '/api/auth/recover/finish', {
        ...recoverFinishBody(started.body.token, newCredentials('alice')),
        deviceName: name,
      });
      expect(finish.status).toBe(400);
      expect(await storedNames(h)).toEqual(['Test iPhone']);
    },
  );

  it('stores device names NFC-normalized and trimmed, up to 100 characters', async () => {
    const h = makeHarness(db());
    const decomposed = ' Cafe\u0301 phone ';
    const { creds } = await signedIn(h, 'alice');
    await h.db.run('DELETE FROM sessions');
    expect((await h.client().login({ ...creds, deviceName: decomposed })).status).toBe(200);
    h.clock.advance(1);
    const max = '\u{1F4F1}'.repeat(DEVICE_NAME_MAX);
    expect((await h.client().login({ ...creds, deviceName: max })).status).toBe(200);
    expect(await storedNames(h)).toEqual(['Caf\u00e9 phone', max]);
  });
});

describe.each(BACKENDS)('F12: local development cookie (%s)', (backend) => {
  const db = useDb(backend);

  it('sets the plain sid cookie only in local development', async () => {
    const h = makeHarness(db(), { environment: 'development', origin: 'http://localhost:5173' });
    const client = h.client();
    const res = await client.register(newCredentials('alice'));
    expect(res.status).toBe(200);
    expect(sessionCookie(res)).toMatch(/^sid=/);
    expect((await session(client)).status).toBe(200);
  });
});

describe('F12: the session cookie name', () => {
  it.each([
    ['development', 'http://localhost:5173', 'sid'],
    ['development', 'http://127.0.0.1:8787', 'sid'],
    ['development', 'http://[::1]:8787', 'sid'],
    ['development', 'https://localhost:5173', '__Host-sid'],
    ['development', 'http://castiron.test', '__Host-sid'],
    ['production', 'http://localhost:5173', '__Host-sid'],
    ['production', 'https://castiron.example', '__Host-sid'],
  ] as const)('%s with ORIGIN %s uses %s', (environment, origin, name) => {
    expect(cookieName({ environment, origin })).toBe(name);
  });
});
