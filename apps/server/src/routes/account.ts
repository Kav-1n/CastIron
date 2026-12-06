import { Hono } from 'hono';
import {
  DeleteAccountRequest,
  Kdf,
  PassphraseChangeRequest,
  RecoveryKitRequest,
  ResetRequest,
  resetConfirmation,
  type AccountKeysResponse,
  type AccountResponse,
  type ResetResponse,
  type SessionsResponse,
} from '@castiron/core/sync';
import type { AppEnv, SessionContext, Services } from '../context.ts';
import { ApiError, unauthorized } from '../errors.ts';
import { readBody } from '../http.ts';
import { UserLock } from '../rate-limit.ts';
import { timingSafeEqual } from '../auth/crypto.ts';
import { clearSessionCookie, requireSession, sessionLoader } from '../auth/session.ts';
import {
  accountSummary,
  deleteAccountBatch,
  listSessions,
  passphraseChangeBatch,
  recoveryKitBatch,
  resetBatch,
  revokeSessionBatch,
  userById,
  type Actor,
  type UserRow,
} from '../db/queries.ts';

/**
 * `/api/account/*` (ARCHITECTURE §8.2, §9.5). Every route needs a session and is scoped to its user. Each
 * mutation reads its snapshot, does its crypto work, then commits one guarded batch (B3 review F4): the batch
 * applies only if the snapshot (hash or key generation) and the acting session are still current, so the
 * loser of any race between two account operations changes nothing.
 */
export function accountRoutes(services: Services): Hono<AppEnv> {
  const { db, secrets, config, log, hooks } = services;
  const app = new Hono<AppEnv>();
  const lock = new UserLock(services);
  app.use('*', sessionLoader(services));

  async function currentUser(session: SessionContext): Promise<UserRow> {
    const user = await userById(db, session.userId);
    if (user === null) throw unauthorized();
    return user;
  }

  /**
   * Proves the passphrase again with `authKey` and returns the user row it was checked against.
   *
   * Wrong keys count against the same per-username failure counter as failed logins and can trigger the
   * same lockout, and an active lockout blocks these re-authenticated operations as well as login and
   * recovery start (B3 addendum A3, superseding fix round 1's F6 decision not to count them). Sync and other
   * session use are unaffected. The trade-off: a hijacked session can lock its owner out of logging in for
   * up to an hour at a time (docs/notes/B3.md).
   */
  async function provePassphrase(session: SessionContext, authKey: string): Promise<UserRow> {
    await lock.check(session.username);
    const [user, hash] = await Promise.all([currentUser(session), secrets.authHash(authKey)]);
    if (!timingSafeEqual(hash, user.auth_hash)) {
      await lock.fail(session.username);
      log({ level: 'info', event: 'reauth_failed', userId: session.userId });
      throw unauthorized();
    }
    return user;
  }

  /**
   * The acting session at commit time. Called synchronously while building a batch, after the crypto work and
   * the test pause point, so its `now` is read right before the guarded batch is sent (fix round 2 M1).
   */
  const actor = (session: SessionContext): Actor => ({
    userId: session.userId,
    sessionId: session.id,
    now: services.now(),
  });

  app.get('/', async (c) => {
    const session = requireSession(c);
    const row = await accountSummary(db, session.userId);
    if (row === null) throw unauthorized();
    const response: AccountResponse = {
      username: row.username,
      createdAt: row.created_at,
      bytesUsed: row.bytes_used,
      quotaBytes: config.quotaBytes,
      recordCount: row.record_count,
    };
    return c.json(response);
  });

  app.get('/keys', async (c) => {
    const session = requireSession(c);
    const user = await currentUser(session);
    const response: AccountKeysResponse = {
      salt: user.salt,
      kdf: Kdf.parse(JSON.parse(user.kdf)),
      wrappedDekPw: await secrets.unwrap(user.id, 'pw', user.wrapped_dek_pw),
      dekGen: user.dek_gen,
    };
    return c.json(response);
  });

  app.post('/passphrase', async (c) => {
    const session = requireSession(c);
    const body = await readBody(c, PassphraseChangeRequest);
    const user = await provePassphrase(session, body.oldAuthKey);
    const [authHash, wrappedDekPw] = await Promise.all([
      secrets.authHash(body.authKey),
      secrets.wrap(user.id, 'pw', body.wrappedDekPw),
    ]);
    await hooks.pause('passphrase');
    const results = await db.batch(
      passphraseChangeBatch(actor(session), user.auth_hash, {
        salt: body.salt,
        kdf: JSON.stringify(body.kdf),
        authHash,
        wrappedDekPw,
      }),
    );
    if (results[1]?.changes !== 1) throw unauthorized();
    log({ level: 'info', event: 'passphrase_changed', userId: user.id });
    return c.json({ ok: true });
  });

  app.post('/recovery-kit', async (c) => {
    const session = requireSession(c);
    const body = await readBody(c, RecoveryKitRequest);
    const user = await provePassphrase(session, body.authKey);
    const [recoveryHash, wrappedDekRec] = await Promise.all([
      secrets.authHash(body.recoveryAuthKey),
      secrets.wrap(user.id, 'rec', body.wrappedDekRec),
    ]);
    await hooks.pause('recoveryKit');
    const results = await db.batch(
      recoveryKitBatch(actor(session), user.auth_hash, { recoveryHash, wrappedDekRec }),
    );
    if (results[1]?.changes !== 1) throw unauthorized();
    log({ level: 'info', event: 'recovery_kit_rotated', userId: user.id });
    return c.json({ ok: true });
  });

  app.post('/reset', async (c) => {
    const session = requireSession(c);
    const body = await readBody(c, ResetRequest);
    if (body.confirm !== resetConfirmation(session.username)) {
      throw new ApiError('bad_request', { field: 'confirm' });
    }
    const userId = session.userId;
    const [authHash, recoveryHash, wrappedDekPw, wrappedDekRec] = await Promise.all([
      secrets.authHash(body.authKey),
      secrets.authHash(body.recoveryAuthKey),
      secrets.wrap(userId, 'pw', body.wrappedDekPw),
      secrets.wrap(userId, 'rec', body.wrappedDekRec),
    ]);
    await hooks.pause('reset');
    // Guarded by the key generation the session loader read at the start of the request: of two racing
    // resets only the first commits.
    const results = await db.batch(
      resetBatch(actor(session), session.dekGen, {
        salt: body.salt,
        kdf: JSON.stringify(body.kdf),
        authHash,
        wrappedDekPw,
        recoveryHash,
        wrappedDekRec,
      }),
    );
    const updated = results[4]?.rows[0] as { dek_gen: number } | undefined;
    if (updated === undefined) throw unauthorized();
    log({ level: 'info', event: 'account_reset', userId });
    const response: ResetResponse = { dekGen: updated.dek_gen };
    return c.json(response);
  });

  app.delete('/', async (c) => {
    const session = requireSession(c);
    const body = await readBody(c, DeleteAccountRequest);
    const user = await provePassphrase(session, body.authKey);
    const { userKey, lockKey } = await lock.keys(session.username);
    await hooks.pause('delete');
    const results = await db.batch(
      deleteAccountBatch(actor(session), user.auth_hash, userKey, lockKey),
    );
    if ((results[1]?.rows.length ?? 0) !== 1) throw unauthorized();
    clearSessionCookie(c, services);
    log({ level: 'info', event: 'account_deleted', userId: user.id });
    return c.json({ ok: true });
  });

  app.get('/sessions', async (c) => {
    const session = requireSession(c);
    const rows = await listSessions(db, session.userId, services.now());
    const response: SessionsResponse = {
      sessions: rows.map((row) => ({
        id: row.id,
        deviceName: row.device_name,
        createdAt: row.created_at,
        lastUsedAt: row.last_used_at,
        current: row.id === session.id,
      })),
    };
    return c.json(response);
  });

  app.delete('/sessions/:id', async (c) => {
    const session = requireSession(c);
    const id = c.req.param('id');
    // Guarded by the acting session at a time read right before the batch (fix round 2 M1).
    const [probe, deleted] = await db.batch(revokeSessionBatch(actor(session), id));
    if ((probe?.rows.length ?? 0) === 0) throw unauthorized();
    if ((deleted?.rows.length ?? 0) === 0) throw new ApiError('not_found');
    if (id === session.id) clearSessionCookie(c, services);
    log({ level: 'info', event: 'session_revoked', userId: session.userId });
    return c.json({ ok: true });
  });

  return app;
}
