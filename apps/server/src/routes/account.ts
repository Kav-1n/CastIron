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
  deleteSession,
  deleteUser,
  listSessions,
  passphraseChangeBatch,
  recoveryKitBatch,
  resetBatch,
  userById,
  type UserRow,
} from '../db/queries.ts';

/** `/api/account/*` (ARCHITECTURE §8.2, §9.5). Every route needs a session and is scoped to its user. */
export function accountRoutes(services: Services): Hono<AppEnv> {
  const { db, secrets, config, log } = services;
  const app = new Hono<AppEnv>();
  const lock = new UserLock(services);
  app.use('*', sessionLoader(services));

  async function currentUser(session: SessionContext): Promise<UserRow> {
    const user = await userById(db, session.userId);
    if (user === null) throw unauthorized();
    return user;
  }

  /**
   * Proves the passphrase again with `authKey`. Wrong keys count towards the same lockout as failed logins,
   * so a stolen session can't be used to guess the passphrase.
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
    const results = await db.batch(
      passphraseChangeBatch(user.id, session.id, user.auth_hash, services.now(), {
        salt: body.salt,
        kdf: JSON.stringify(body.kdf),
        authHash,
        wrappedDekPw,
      }),
    );
    // A concurrent change won the race; the old passphrase is no longer current.
    if (results[0]?.changes !== 1) throw unauthorized();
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
    const results = await db.batch(
      recoveryKitBatch(user.id, user.auth_hash, services.now(), { recoveryHash, wrappedDekRec }),
    );
    if (results[0]?.changes !== 1) throw unauthorized();
    log({ level: 'info', event: 'recovery_kit_rotated', userId: user.id });
    return c.json({ ok: true });
  });

  app.post('/reset', async (c) => {
    const session = requireSession(c);
    const body = await readBody(c, ResetRequest);
    if (body.confirm !== resetConfirmation(session.username)) {
      throw new ApiError('bad_request', 'confirm must be "RESET <username>"');
    }
    const userId = session.userId;
    const [authHash, recoveryHash, wrappedDekPw, wrappedDekRec] = await Promise.all([
      secrets.authHash(body.authKey),
      secrets.authHash(body.recoveryAuthKey),
      secrets.wrap(userId, 'pw', body.wrappedDekPw),
      secrets.wrap(userId, 'rec', body.wrappedDekRec),
    ]);
    const results = await db.batch(
      resetBatch(userId, session.id, services.now(), {
        salt: body.salt,
        kdf: JSON.stringify(body.kdf),
        authHash,
        wrappedDekPw,
        recoveryHash,
        wrappedDekRec,
      }),
    );
    const updated = results[3]?.rows[0] as { dek_gen: number } | undefined;
    if (updated === undefined) throw unauthorized();
    log({ level: 'info', event: 'account_reset', userId });
    const response: ResetResponse = { dekGen: updated.dek_gen };
    return c.json(response);
  });

  app.delete('/', async (c) => {
    const session = requireSession(c);
    const body = await readBody(c, DeleteAccountRequest);
    const user = await provePassphrase(session, body.authKey);
    await deleteUser(db, user.id);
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
    const { changes } = await deleteSession(db, session.userId, id);
    if (changes === 0) throw new ApiError('not_found', 'No such session');
    if (id === session.id) clearSessionCookie(c, services);
    log({ level: 'info', event: 'session_revoked', userId: session.userId });
    return c.json({ ok: true });
  });

  return app;
}
