import { describe, expect, it } from 'vitest';
import { AccountResponse, SessionsResponse, resetConfirmation } from '@castiron/core/sync';
import { BACKENDS, useDb } from '../test/backends.ts';
import {
  makeBlob,
  makeHarness,
  newCredentials,
  rand,
  signedIn,
  uuid,
  type Client,
  type Credentials,
  type Harness,
} from '../test/harness.ts';
import { USER_FAILURE_LIMIT } from '../rate-limit.ts';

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

function resetBody(username: string, next: Credentials) {
  return {
    confirm: resetConfirmation(username),
    salt: next.salt,
    kdf: next.kdf,
    authKey: next.authKey,
    wrappedDekPw: next.wrappedDekPw,
    recoveryAuthKey: next.recoveryAuthKey,
    wrappedDekRec: next.wrappedDekRec,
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

  it('refuses a passphrase change with the wrong old key and counts it towards the lockout', async () => {
    const h = makeHarness(db());
    const { client, creds } = await signedIn(h, 'alice');
    const next = newCredentials('alice');
    const body = {
      oldAuthKey: rand(32),
      salt: next.salt,
      kdf: next.kdf,
      authKey: next.authKey,
      wrappedDekPw: next.wrappedDekPw,
    };
    const wrong = await client.call('POST', '/api/account/passphrase', body);
    expect(wrong.status).toBe(401);
    for (let i = 1; i < USER_FAILURE_LIMIT; i++)
      await client.call('POST', '/api/account/passphrase', body);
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
