import { describe, expect, it } from 'vitest';
import { AccountResponse, SessionsResponse } from '@castiron/core/sync';
import { BACKENDS, useDb } from '../test/backends.ts';
import {
  makeBlob,
  makeHarness,
  newCredentials,
  rand,
  resetBody,
  signedIn,
  uuid,
  type Client,
  type Credentials,
  type Harness,
} from '../test/harness.ts';
import { USER_FAILURE_LIMIT } from '../rate-limit.ts';
import type { PausePoint } from '../context.ts';
import type { Db } from '../db/types.ts';
import { RECOVERY_TOKEN_MS } from './auth.ts';

const session = (client: Client) => client.call('GET', '/api/auth/session');

async function pushOne(client: Client, dekGen = 1) {
  const res = await client.call('POST', '/api/sync/push', {
    batchId: uuid(),
    dekGen,
    changes: [{ id: uuid(), baseSeq: 0, deleted: false, blob: makeBlob(dekGen) }],
  });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
}

/** A second device signed in to the same account. */
async function secondDevice(h: Harness, creds: Credentials): Promise<Client> {
  const device = h.client();
  expect((await device.login(creds)).status).toBe(200);
  return device;
}

function passphraseBody(oldAuthKey: string, next: Credentials) {
  return {
    oldAuthKey,
    salt: next.salt,
    kdf: next.kdf,
    authKey: next.authKey,
    wrappedDekPw: next.wrappedDekPw,
  };
}

function kitBody(authKey: string, next: Credentials) {
  return { authKey, recoveryAuthKey: next.recoveryAuthKey, wrappedDekRec: next.wrappedDekRec };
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

/** Starts recovery from a new device and returns the token. */
async function recoveryToken(h: Harness, recoveryAuthKey: string): Promise<string> {
  const res = await h.client().call<{ token: string }>('POST', '/api/auth/recover/start', {
    username: 'alice',
    recoveryAuthKey,
  });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body.token;
}

/** Every row an account operation can touch for `userId`. */
async function rows(h: Harness, userId: string) {
  return {
    user: await h.db.first('SELECT * FROM users WHERE id = ?1', [userId]),
    sessions: await h.db.all('SELECT * FROM sessions WHERE user_id = ?1 ORDER BY id', [userId]),
    records: await h.db.all('SELECT * FROM records WHERE user_id = ?1 ORDER BY id', [userId]),
    batches: await h.db.all('SELECT * FROM push_batches WHERE user_id = ?1 ORDER BY batch_id', [
      userId,
    ]),
    tokens: await h.db.all('SELECT * FROM recovery_tokens WHERE user_id = ?1 ORDER BY token_hash', [
      userId,
    ]),
  };
}

async function count(h: Harness, table: string, userId: string): Promise<number> {
  const row = await h.db.first<{ n: number }>(
    `SELECT COUNT(*) AS n FROM ${table} WHERE user_id = ?1`,
    [userId],
  );
  return row?.n ?? 0;
}

describe.each(BACKENDS)('/api/account (%s)', (backend) => {
  const db = useDb(backend);

  it('GET /api/account reports usage against the quota', async () => {
    const h = makeHarness(db());
    const { client } = await signedIn(h, 'alice');
    await pushOne(client);
    await pushOne(client);
    const res = await client.call('GET', '/api/account');
    expect(res.status).toBe(200);
    expect(AccountResponse.safeParse(res.body).success).toBe(true);
    expect(res.body).toEqual({
      username: 'alice',
      createdAt: h.clock.now,
      bytesUsed: 2 * makeBlob().length,
      quotaBytes: h.config.quotaBytes,
      recordCount: 2,
    });
  });

  it('GET /api/account/keys returns what a signed-in device needs to unlock', async () => {
    const h = makeHarness(db());
    const { client, creds } = await signedIn(h, 'alice');
    const res = await client.call('GET', '/api/account/keys');
    expect(res.body).toEqual({
      salt: creds.salt,
      kdf: creds.kdf,
      wrappedDekPw: creds.wrappedDekPw,
      dekGen: 1,
    });
  });

  it.each([
    ['GET', '/api/account'],
    ['GET', '/api/account/keys'],
    ['GET', '/api/account/sessions'],
    ['DELETE', '/api/account/sessions/x'],
    ['POST', '/api/account/reset'],
  ])('%s %s needs a session (401)', async (method, path) => {
    const h = makeHarness(db());
    const res = await h.client().call(method, path, method === 'GET' ? undefined : {});
    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ error: { code: 'unauthorized' } });
  });

  it('changes the passphrase: other sessions are revoked, this one stays, the new key works', async () => {
    const h = makeHarness(db());
    const { client, creds } = await signedIn(h, 'alice');
    const other = await secondDevice(h, creds);
    const next = newCredentials('alice');
    const res = await client.call('POST', '/api/account/passphrase', {
      oldAuthKey: creds.authKey,
      salt: next.salt,
      kdf: next.kdf,
      authKey: next.authKey,
      wrappedDekPw: next.wrappedDekPw,
    });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect((await session(client)).status).toBe(200);
    expect((await session(other)).status).toBe(401);
    expect((await h.client().login(creds)).status).toBe(401);
    const login = await h.client().login(next);
    expect(login.body).toMatchObject({ wrappedDekPw: next.wrappedDekPw, dekGen: 1 });
  });

  it('A3: wrong keys on re-authenticated operations lock the account; sync keeps working', async () => {
    const h = makeHarness(db());
    const { client, creds } = await signedIn(h, 'alice');
    const next = newCredentials('alice');
    const wrong = passphraseBody(rand(32), next);
    const first = await client.call('POST', '/api/account/passphrase', wrong);
    expect(first.status).toBe(401);
    for (let i = 1; i < USER_FAILURE_LIMIT; i++) {
      expect((await client.call('POST', '/api/account/passphrase', wrong)).status).toBe(401);
    }

    // Locked for login, recovery start and all three re-authenticated operations, even with the right key.
    const locked = [
      await h.client().login(creds),
      await h.client().call('POST', '/api/auth/recover/start', {
        username: 'alice',
        recoveryAuthKey: creds.recoveryAuthKey,
      }),
      await client.call('POST', '/api/account/passphrase', passphraseBody(creds.authKey, next)),
      await client.call('POST', '/api/account/recovery-kit', kitBody(creds.authKey, next)),
      await client.call('DELETE', '/api/account', { authKey: creds.authKey }),
    ];
    for (const res of locked) {
      expect(res.status).toBe(429);
      expect(res.body).toMatchObject({ error: { code: 'rate_limited' } });
      expect(Number(res.headers.get('Retry-After'))).toBeGreaterThan(0);
    }

    // The existing session still syncs and reads its account.
    await pushOne(client);
    expect((await client.call('GET', '/api/sync/pull?since=0')).status).toBe(200);
    expect((await session(client)).status).toBe(200);
    expect((await client.call('GET', '/api/account')).status).toBe(200);
  });

  it('A3: failed kit rotations and deletions count towards the same lockout', async () => {
    const h = makeHarness(db());
    const { client, creds } = await signedIn(h, 'alice');
    const next = newCredentials('alice');
    for (let i = 0; i < USER_FAILURE_LIMIT; i++) {
      const res =
        i % 2 === 0
          ? await client.call('POST', '/api/account/recovery-kit', kitBody(rand(32), next))
          : await client.call('DELETE', '/api/account', { authKey: rand(32) });
      expect(res.status).toBe(401);
    }
    expect((await h.client().login(creds)).status).toBe(429);
  });

  it('rotates the recovery kit after re-proving the passphrase', async () => {
    const h = makeHarness(db());
    const { client, creds } = await signedIn(h, 'alice');
    const next = newCredentials('alice');
    const rotate = (authKey: string) =>
      client.call('POST', '/api/account/recovery-kit', {
        authKey,
        recoveryAuthKey: next.recoveryAuthKey,
        wrappedDekRec: next.wrappedDekRec,
      });
    expect((await rotate(rand(32))).status).toBe(401);
    expect((await rotate(creds.authKey)).status).toBe(200);
    const start = (recoveryAuthKey: string) =>
      h.client().call('POST', '/api/auth/recover/start', { username: 'alice', recoveryAuthKey });
    expect((await start(creds.recoveryAuthKey)).status).toBe(401);
    const ok = await start(next.recoveryAuthKey);
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ wrappedDekRec: next.wrappedDekRec });
  });

  it('resets the account: data wiped, key generation bumped, other sessions revoked, old cursors gone', async () => {
    const h = makeHarness(db());
    const { client, creds, userId } = await signedIn(h, 'alice');
    const other = await secondDevice(h, creds);
    await pushOne(client);
    await pushOne(client);

    const next = newCredentials('alice');
    const wrongConfirm = await client.call('POST', '/api/account/reset', {
      ...resetBody('alice', next),
      confirm: 'RESET bob',
    });
    expect(wrongConfirm.status).toBe(400);
    expect(await count(h, 'records', userId)).toBe(2);

    const res = await client.call('POST', '/api/account/reset', resetBody('alice', next));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ dekGen: 2 });
    expect(await count(h, 'records', userId)).toBe(0);
    expect(await count(h, 'push_batches', userId)).toBe(0);
    expect((await session(other)).status).toBe(401);
    expect((await session(client)).body).toMatchObject({ dekGen: 2 });
    expect((await client.call('GET', '/api/account')).body).toMatchObject({
      bytesUsed: 0,
      recordCount: 0,
    });

    const gone = await client.call('GET', '/api/sync/pull?since=2');
    expect(gone.status).toBe(410);
    expect(gone.body).toMatchObject({ error: { code: 'gone' }, minValidSeq: 3 });
    expect((await client.call('GET', '/api/sync/pull?since=0')).body).toMatchObject({
      changes: [],
    });

    // Pushes must use the new key generation.
    const stale = await client.call('POST', '/api/sync/push', {
      batchId: uuid(),
      dekGen: 1,
      changes: [{ id: uuid(), baseSeq: 0, deleted: false, blob: makeBlob(1) }],
    });
    expect(stale.status).toBe(409);
    expect(stale.body).toMatchObject({ error: { code: 'stale_key' } });
    await pushOne(client, 2);

    expect((await h.client().login(creds)).status).toBe(401);
    expect((await h.client().login(next)).body).toMatchObject({ dekGen: 2 });
  });

  it('deletes the account and everything in it, and clears the cookie', async () => {
    const h = makeHarness(db());
    const { client, creds, userId } = await signedIn(h, 'alice');
    const bob = await signedIn(h, 'bob');
    await secondDevice(h, creds);
    await pushOne(client);
    await pushOne(bob.client);
    await h.client().call('POST', '/api/auth/recover/start', {
      username: 'alice',
      recoveryAuthKey: creds.recoveryAuthKey,
    });

    const wrong = await client.call('DELETE', '/api/account', { authKey: rand(32) });
    expect(wrong.status).toBe(401);
    expect(client.cookie).toBeDefined();

    const res = await client.call('DELETE', '/api/account', { authKey: creds.authKey });
    expect(res.status).toBe(200);
    expect(client.cookie).toBeUndefined();
    for (const table of ['records', 'sessions', 'push_batches', 'recovery_tokens']) {
      expect(await count(h, table, userId), table).toBe(0);
    }
    expect(await h.db.first('SELECT id FROM users WHERE id = ?1', [userId])).toBeNull();
    expect((await h.client().login(creds)).status).toBe(401);
    // The username is free again; other accounts are untouched.
    expect((await h.client().register(newCredentials('alice'))).status).toBe(200);
    expect(await count(h, 'records', bob.userId)).toBe(1);
    expect((await session(bob.client)).status).toBe(200);
  });

  it('lists sessions and revokes one; revoking the current session clears the cookie', async () => {
    const h = makeHarness(db());
    const { client, creds } = await signedIn(h, 'alice');
    const other = await secondDevice(h, { ...creds, deviceName: 'Desktop' });
    const bob = await signedIn(h, 'bob');

    const list = await client.call<SessionsResponse>('GET', '/api/account/sessions');
    expect(SessionsResponse.safeParse(list.body).success).toBe(true);
    expect(list.body.sessions).toHaveLength(2);
    const mine = list.body.sessions.find((s) => s.current);
    const theirs = list.body.sessions.find((s) => !s.current);
    expect(mine?.deviceName).toBe('Test iPhone');
    expect(theirs?.deviceName).toBe('Desktop');
    if (mine === undefined || theirs === undefined) throw new Error('sessions');

    // Another user's session id is not found, and stays valid.
    const bobId = ((await session(bob.client)).body as { sessionId: string }).sessionId;
    expect((await client.call('DELETE', `/api/account/sessions/${bobId}`)).status).toBe(404);
    expect((await session(bob.client)).status).toBe(200);

    expect((await client.call('DELETE', `/api/account/sessions/${theirs.id}`)).status).toBe(200);
    expect((await session(other)).status).toBe(401);
    expect((await client.call('DELETE', `/api/account/sessions/${theirs.id}`)).status).toBe(404);

    const self = await client.call('DELETE', `/api/account/sessions/${mine.id}`);
    expect(self.status).toBe(200);
    expect(client.cookie).toBeUndefined();
  });
});

type Operation = 'passphrase' | 'recoveryKit' | 'delete' | 'reset' | 'recoverFinish';
type Competitor = 'reset' | 'passphrase' | 'recoveryKit' | 'recoverFinish' | 'revoke';

/**
 * F4: the status each operation gets when a competitor commits inside its window (after its snapshot and
 * crypto work, before its batch). 401 means the competitor changed what the operation's guard checks (the
 * verified hash, the key generation, the token or the acting session), so it must change nothing; 200 means
 * the two don't conflict (e.g. a kit rotation does not change the passphrase hash a passphrase change checks).
 */
const RACES: Record<Operation, Record<Competitor, 200 | 401>> = {
  passphrase: { reset: 401, passphrase: 401, recoveryKit: 200, recoverFinish: 401, revoke: 401 },
  recoveryKit: { reset: 401, passphrase: 401, recoveryKit: 200, recoverFinish: 401, revoke: 401 },
  delete: { reset: 401, passphrase: 401, recoveryKit: 200, recoverFinish: 401, revoke: 401 },
  reset: { reset: 401, passphrase: 200, recoveryKit: 200, recoverFinish: 401, revoke: 401 },
  // Recovery finish has no session to revoke, and a passphrase change leaves its token alone.
  recoverFinish: { reset: 401, passphrase: 200, recoveryKit: 401, recoverFinish: 401, revoke: 200 },
};

const PAUSE_POINT: Record<Operation, PausePoint> = {
  passphrase: 'passphrase',
  recoveryKit: 'recoveryKit',
  delete: 'delete',
  reset: 'reset',
  recoverFinish: 'recoverFinish',
};

const CASES = (Object.keys(RACES) as Operation[]).flatMap((op) =>
  (Object.keys(RACES[op]) as Competitor[]).map((competitor) => ({
    op,
    competitor,
    expected: RACES[op][competitor],
  })),
);

describe.each(BACKENDS)('F4: account operations under concurrency (%s)', (backend) => {
  const db = useDb(backend);

  it.each(CASES)(
    '$op against a concurrent $competitor: $expected',
    async ({ op, competitor, expected }) => {
      const h = makeHarness(db());
      const { client, creds, userId } = await signedIn(h, 'alice');
      const other = await secondDevice(h, creds);
      await pushOne(client);
      const clientSession = ((await session(client)).body as { sessionId: string }).sessionId;
      const opToken = await recoveryToken(h, creds.recoveryAuthKey);
      const rivalToken = await recoveryToken(h, creds.recoveryAuthKey);
      const next = newCredentials('alice');
      const rival = newCredentials('alice');

      const compete: Record<Competitor, () => Promise<{ status: number }>> = {
        reset: () => client.call('POST', '/api/account/reset', resetBody('alice', rival)),
        passphrase: () =>
          client.call('POST', '/api/account/passphrase', passphraseBody(creds.authKey, rival)),
        recoveryKit: () =>
          client.call('POST', '/api/account/recovery-kit', kitBody(creds.authKey, rival)),
        recoverFinish: () =>
          h.client().call('POST', '/api/auth/recover/finish', recoverFinishBody(rivalToken, rival)),
        revoke: () => other.call('DELETE', `/api/account/sessions/${clientSession}`),
      };
      const run: Record<Operation, () => Promise<{ status: number; body: unknown }>> = {
        passphrase: () =>
          client.call('POST', '/api/account/passphrase', passphraseBody(creds.authKey, next)),
        recoveryKit: () =>
          client.call('POST', '/api/account/recovery-kit', kitBody(creds.authKey, next)),
        delete: () => client.call('DELETE', '/api/account', { authKey: creds.authKey }),
        reset: () => client.call('POST', '/api/account/reset', resetBody('alice', next)),
        recoverFinish: () =>
          h.client().call('POST', '/api/auth/recover/finish', recoverFinishBody(opToken, next)),
      };

      let between: Awaited<ReturnType<typeof rows>> | undefined;
      h.onPause(PAUSE_POINT[op], async () => {
        expect((await compete[competitor]()).status).toBe(200);
        between = await rows(h, userId);
      });
      const res = await run[op]();
      expect(between, 'the competitor ran inside the window').toBeDefined();
      expect(res.status, JSON.stringify(res.body)).toBe(expected);
      if (expected === 401) {
        expect(res.body).toMatchObject({ error: { code: 'unauthorized' } });
        expect(await rows(h, userId)).toEqual(between);
      }
    },
  );

  it('a failed kit rotation does not delete a recovery token issued after its snapshot', async () => {
    const h = makeHarness(db());
    const { client, creds, userId } = await signedIn(h, 'alice');
    const next = newCredentials('alice');
    let token = '';
    h.onPause('recoveryKit', async () => {
      const change = await client.call(
        'POST',
        '/api/account/passphrase',
        passphraseBody(creds.authKey, next),
      );
      expect(change.status).toBe(200);
      token = await recoveryToken(h, creds.recoveryAuthKey);
    });
    const res = await client.call(
      'POST',
      '/api/account/recovery-kit',
      kitBody(creds.authKey, newCredentials('alice')),
    );
    expect(res.status).toBe(401);
    expect(await count(h, 'recovery_tokens', userId)).toBe(1);
    const finish = await h
      .client()
      .call('POST', '/api/auth/recover/finish', recoverFinishBody(token, newCredentials('alice')));
    expect(finish.status).toBe(200);
  });

  it('a failed recovery finish does not delete a recovery token issued after its snapshot', async () => {
    const h = makeHarness(db());
    const { creds, userId } = await signedIn(h, 'alice');
    const mine = await recoveryToken(h, creds.recoveryAuthKey);
    const theirs = await recoveryToken(h, creds.recoveryAuthKey);
    const rival = newCredentials('alice');
    let later = '';
    h.onPause('recoverFinish', async () => {
      // The rival recovery uses the other token, which drops this one, then starts again with its new kit.
      const finish = await h
        .client()
        .call('POST', '/api/auth/recover/finish', recoverFinishBody(theirs, rival));
      expect(finish.status).toBe(200);
      later = await recoveryToken(h, rival.recoveryAuthKey);
    });
    const res = await h
      .client()
      .call('POST', '/api/auth/recover/finish', recoverFinishBody(mine, newCredentials('alice')));
    expect(res.status).toBe(401);
    expect(await count(h, 'recovery_tokens', userId)).toBe(1);
    const finish = await h
      .client()
      .call('POST', '/api/auth/recover/finish', recoverFinishBody(later, newCredentials('alice')));
    expect(finish.status).toBe(200);
  });

  it('recovery finish with a token that expires during its crypto work is 401 and changes nothing', async () => {
    const h = makeHarness(db());
    const { creds, userId } = await signedIn(h, 'alice');
    const token = await recoveryToken(h, creds.recoveryAuthKey);
    const before = await rows(h, userId);
    h.onPause('recoverFinish', () => {
      h.clock.advance(RECOVERY_TOKEN_MS + 1);
      return Promise.resolve();
    });
    const device = h.client();
    const res = await device.call(
      'POST',
      '/api/auth/recover/finish',
      recoverFinishBody(token, newCredentials('alice')),
    );
    expect(res.status).toBe(401);
    expect(device.cookie).toBeUndefined();
    expect(await rows(h, userId)).toEqual(before);
  });

  it('M1: a revoke whose acting session logs out just before the revoke batch is 401; the target stays', async () => {
    const inner = db();
    let logout: (() => Promise<unknown>) | undefined;
    // Commits the competing logout right before the first revoke batch reaches the database.
    const gated: Db = {
      all: (sql, params) => inner.all(sql, params),
      first: (sql, params) => inner.first(sql, params),
      run: (sql, params) => inner.run(sql, params),
      batch: async (stmts) => {
        const fn = logout;
        if (
          fn !== undefined &&
          stmts.some((s) => s.sql.includes('DELETE FROM sessions WHERE id = ?4'))
        ) {
          logout = undefined;
          await fn();
        }
        return inner.batch(stmts);
      },
    };
    const h = makeHarness(gated);
    const { client, creds } = await signedIn(h, 'alice');
    const other = await secondDevice(h, creds);
    const target = ((await session(other)).body as { sessionId: string }).sessionId;
    const twin = h.client();
    twin.cookie = client.cookie;
    logout = async () => {
      expect((await twin.call('POST', '/api/auth/logout')).status).toBe(200);
    };
    const res = await client.call('DELETE', `/api/account/sessions/${target}`);
    expect(logout).toBeUndefined();
    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ error: { code: 'unauthorized' } });
    expect((await session(other)).status).toBe(200);
  });
});
