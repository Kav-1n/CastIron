import { Hono } from 'hono';
import {
  V1_KDF,
  LoginRequest,
  PreloginRequest,
  RecoverFinishRequest,
  RecoverStartRequest,
  RegisterRequest,
  type LoginResponse,
  type PreloginResponse,
  type RecoverFinishResponse,
  type RecoverStartResponse,
  type RegisterResponse,
  type SessionResponse,
} from '@castiron/core/sync';
import { checkUsername } from '@castiron/core/text';
import type { AppEnv, Services } from '../context.ts';
import { ApiError, unauthorized } from '../errors.ts';
import { readBody } from '../http.ts';
import { ipRateLimit, UserLock } from '../rate-limit.ts';
import { timingSafeEqual } from '../auth/crypto.ts';
import {
  clearSessionCookie,
  hashToken,
  newToken,
  prepareSession,
  requireSession,
  sessionInsert,
  sessionLoader,
  setSessionCookie,
} from '../auth/session.ts';
import {
  clearUsernameLimits,
  insertUserIfRoom,
  loginCondition,
  loginKeys,
  recoverFinishBatch,
  recoverStartBatch,
  recoveryTokenCondition,
  recoveryTokenUser,
  saltByUsername,
  userByUsername,
  userCount,
  type UserRow,
} from '../db/queries.ts';

/** A recovery token is single-use and valid for 10 minutes (§8.2). */
export const RECOVERY_TOKEN_MS = 10 * 60_000;

const isUniqueViolation = (error: unknown, target: string): boolean =>
  error instanceof Error && error.message.includes(`UNIQUE constraint failed: ${target}`);

/** `/api/auth/*` (ARCHITECTURE §8.2). */
export function authRoutes(services: Services): Hono<AppEnv> {
  const { db, secrets, config, log, hooks } = services;
  const app = new Hono<AppEnv>();
  const ipLimit = ipRateLimit(services);
  const session = sessionLoader(services);
  const lock = new UserLock(services);

  /** A syntactically invalid username in a request that creates or looks up an account. */
  function checkedUsername(raw: string): string {
    const checked = checkUsername(raw);
    if (!checked.ok) throw new ApiError('bad_request', { field: 'username' });
    return checked.username;
  }

  /**
   * Verifies a credential for a username in the same amount of work whether or not the user exists. Returns
   * the user row the check used (the snapshot the caller's guarded batch must still match); on failure counts
   * it against the username and throws the uniform `401`.
   */
  async function verify(
    rawUsername: string,
    key: string,
    which: 'auth_hash' | 'recovery_hash',
  ): Promise<UserRow> {
    const checked = checkUsername(rawUsername);
    if (!checked.ok) throw unauthorized();
    await lock.check(checked.username);
    const [user, hash, dummy] = await Promise.all([
      userByUsername(db, checked.username),
      secrets.authHash(key),
      secrets.dummyHash(),
    ]);
    const ok = timingSafeEqual(hash, user?.[which] ?? dummy) && user !== null;
    if (!ok) {
      await lock.fail(checked.username);
      log({ level: 'info', event: which === 'auth_hash' ? 'login_failed' : 'recover_failed' });
      throw unauthorized();
    }
    return user;
  }

  app.post('/prelogin', ipLimit, async (c) => {
    const body = await readBody(c, PreloginRequest);
    const username = checkedUsername(body.username);
    // Compute the fake salt for every request, so known and unknown usernames take the same work, and
    // answer with the protocol's one KDF either way (F8): the response shape never tells them apart.
    const [user, fake] = await Promise.all([
      saltByUsername(db, username),
      secrets.fakeSalt(username),
    ]);
    const response: PreloginResponse = { salt: user?.salt ?? fake, kdf: V1_KDF };
    return c.json(response);
  });

  app.post('/register', ipLimit, async (c) => {
    const body = await readBody(c, RegisterRequest);
    const username = checkedUsername(body.username);
    // A closed or full server says so before anything reveals whether the name exists (F8).
    const count = (await userCount(db))?.n ?? 0;
    if (!config.allowSignup || count >= config.maxUsers) throw new ApiError('signup_closed');
    if ((await saltByUsername(db, username)) !== null) throw new ApiError('username_taken');
    const userId = crypto.randomUUID();
    const [authHash, recoveryHash, wrappedDekPw, wrappedDekRec, limitKeys, prepared] =
      await Promise.all([
        secrets.authHash(body.authKey),
        secrets.authHash(body.recoveryAuthKey),
        secrets.wrap(userId, 'pw', body.wrappedDekPw),
        secrets.wrap(userId, 'rec', body.wrappedDekRec),
        lock.keys(username),
        prepareSession(hooks),
      ]);
    const now = services.now();
    const created = sessionInsert(prepared, userId, body.deviceName, now, {
      sql: 'EXISTS (SELECT 1 FROM users WHERE id = ?9)',
      params: [userId],
    });
    let results;
    try {
      results = await db.batch([
        insertUserIfRoom(
          {
            id: userId,
            username,
            salt: body.salt,
            kdf: JSON.stringify(body.kdf),
            authHash,
            recoveryHash,
            wrappedDekPw,
            wrappedDekRec,
            now,
          },
          config.maxUsers,
        ),
        created.statement,
        // A reused username (after a deletion) starts with no failure counters or lockouts (F6).
        clearUsernameLimits(userId, limitKeys.userKey, limitKeys.lockKey),
      ]);
    } catch (error) {
      if (isUniqueViolation(error, 'users.username')) throw new ApiError('username_taken');
      throw error;
    }
    // The conditional insert lost a race for the last free place.
    if (results[0]?.changes !== 1) throw new ApiError('signup_closed');
    setSessionCookie(c, services, created.token, created.expiresAt);
    log({ level: 'info', event: 'register', userId });
    const response: RegisterResponse = { userId, dekGen: 1 };
    return c.json(response);
  });

  app.post('/login', ipLimit, async (c) => {
    const body = await readBody(c, LoginRequest);
    const user = await verify(body.username, body.authKey, 'auth_hash');
    const snap = { userId: user.id, hash: user.auth_hash, dekGen: user.dek_gen };
    await hooks.pause('login');
    // Issue the session and read the wrapped DEK only if the verified hash and key generation are still
    // current (F2): a passphrase change, reset or recovery committed meanwhile makes this a 401.
    const prepared = await prepareSession(hooks);
    const created = sessionInsert(
      prepared,
      user.id,
      body.deviceName,
      services.now(),
      loginCondition(snap),
    );
    const results = await db.batch([created.statement, loginKeys(snap)]);
    const keys = results[1]?.rows[0] as { wrapped_dek_pw: string; dek_gen: number } | undefined;
    if (results[0]?.changes !== 1 || keys === undefined) throw unauthorized();
    setSessionCookie(c, services, created.token, created.expiresAt);
    log({ level: 'info', event: 'login', userId: user.id });
    const response: LoginResponse = {
      userId: user.id,
      wrappedDekPw: await secrets.unwrap(user.id, 'pw', keys.wrapped_dek_pw),
      dekGen: keys.dek_gen,
    };
    return c.json(response);
  });

  app.post('/logout', session, async (c) => {
    const current = requireSession(c);
    await db.run('DELETE FROM sessions WHERE id = ?1', [current.id]);
    clearSessionCookie(c, services);
    log({ level: 'info', event: 'logout', userId: current.userId });
    return c.json({ ok: true });
  });

  app.get('/session', session, (c) => {
    const current = requireSession(c);
    const response: SessionResponse = {
      userId: current.userId,
      username: current.username,
      dekGen: current.dekGen,
      sessionId: current.id,
    };
    return c.json(response);
  });

  app.post('/recover/start', ipLimit, async (c) => {
    const body = await readBody(c, RecoverStartRequest);
    const user = await verify(body.username, body.recoveryAuthKey, 'recovery_hash');
    const snap = { userId: user.id, hash: user.recovery_hash, dekGen: user.dek_gen };
    const token = newToken();
    const tokenHash = await hashToken(token);
    await hooks.pause('recoverStart');
    // As login (F2): the token exists only if the verified recovery hash and key generation still hold.
    const results = await db.batch(
      recoverStartBatch(snap, tokenHash, services.now() + RECOVERY_TOKEN_MS),
    );
    const keys = results[1]?.rows[0] as { wrapped_dek_rec: string; dek_gen: number } | undefined;
    if (results[0]?.changes !== 1 || keys === undefined) throw unauthorized();
    log({ level: 'info', event: 'recover_start', userId: user.id });
    const response: RecoverStartResponse = {
      userId: user.id,
      wrappedDekRec: await secrets.unwrap(user.id, 'rec', keys.wrapped_dek_rec),
      dekGen: keys.dek_gen,
      token,
    };
    return c.json(response);
  });

  app.post('/recover/finish', async (c) => {
    const body = await readBody(c, RecoverFinishRequest);
    const tokenHash = await hashToken(body.token);
    const holder = await recoveryTokenUser(db, tokenHash, services.now());
    if (holder === null) throw unauthorized();
    const userId = holder.user_id;
    const [authHash, recoveryHash, wrappedDekPw, wrappedDekRec] = await Promise.all([
      secrets.authHash(body.authKey),
      secrets.authHash(body.recoveryAuthKey),
      secrets.wrap(userId, 'pw', body.wrappedDekPw),
      secrets.wrap(userId, 'rec', body.wrappedDekRec),
    ]);
    await hooks.pause('recoverFinish');
    const prepared = await prepareSession(hooks);
    // The token must still be valid when the batch commits, so expiry is judged at a time read after all the
    // crypto work, including the new session token's hash (F4, fix round 2 M1).
    const now = services.now();
    const created = sessionInsert(
      prepared,
      userId,
      body.deviceName,
      now,
      recoveryTokenCondition(userId, tokenHash, now),
    );
    const results = await db.batch(
      recoverFinishBatch(
        userId,
        tokenHash,
        now,
        {
          salt: body.salt,
          kdf: JSON.stringify(body.kdf),
          authHash,
          wrappedDekPw,
          recoveryHash,
          wrappedDekRec,
        },
        created.statement,
      ),
    );
    // The final statement deletes the token; anything else means another request used it, it expired, or a
    // kit rotation or reset dropped it.
    const updated = results[2]?.rows[0] as { dek_gen: number } | undefined;
    if (results[4]?.changes !== 1 || updated === undefined) throw unauthorized();
    setSessionCookie(c, services, created.token, created.expiresAt);
    log({ level: 'info', event: 'recover_finish', userId });
    const response: RecoverFinishResponse = { userId, dekGen: updated.dek_gen };
    return c.json(response);
  });

  return app;
}
