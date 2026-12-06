import { Hono } from 'hono';
import {
  DEFAULT_KDF,
  Kdf,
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
  newSession,
  newToken,
  requireSession,
  sessionLoader,
  setSessionCookie,
} from '../auth/session.ts';
import {
  insertRecoveryToken,
  insertUserIfRoom,
  recoverFinishBatch,
  recoveryTokenCondition,
  recoveryTokenUser,
  userById,
  userByUsername,
} from '../db/queries.ts';

/** A recovery token is single-use and valid for 10 minutes (§8.2). */
export const RECOVERY_TOKEN_MS = 10 * 60_000;

const isUniqueViolation = (error: unknown, target: string): boolean =>
  error instanceof Error && error.message.includes(`UNIQUE constraint failed: ${target}`);

/** `/api/auth/*` (ARCHITECTURE §8.2). */
export function authRoutes(services: Services): Hono<AppEnv> {
  const { db, secrets, config, log } = services;
  const app = new Hono<AppEnv>();
  const ipLimit = ipRateLimit(services);
  const session = sessionLoader(services);
  const lock = new UserLock(services);

  /**
   * Verifies a credential for a username in the same amount of work whether or not the user exists. Returns
   * the user on success; on failure counts it against the username and throws the uniform `401`.
   */
  async function verify(
    rawUsername: string,
    key: string,
    which: 'auth_hash' | 'recovery_hash',
  ): Promise<NonNullable<Awaited<ReturnType<typeof userByUsername>>>> {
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
    const checked = checkUsername(body.username);
    if (!checked.ok) throw new ApiError('bad_request', `Invalid username: ${checked.reason}`);
    // Compute the fake salt for every request, so known and unknown usernames take the same work.
    const [user, fake] = await Promise.all([
      userByUsername(db, checked.username),
      secrets.fakeSalt(checked.username),
    ]);
    const response: PreloginResponse = user
      ? { salt: user.salt, kdf: Kdf.parse(JSON.parse(user.kdf)) }
      : { salt: fake, kdf: DEFAULT_KDF };
    return c.json(response);
  });

  app.post('/register', ipLimit, async (c) => {
    if (!config.allowSignup) throw new ApiError('signup_closed', 'Sign-ups are closed');
    const body = await readBody(c, RegisterRequest);
    const checked = checkUsername(body.username);
    if (!checked.ok) throw new ApiError('bad_request', `Invalid username: ${checked.reason}`);
    if ((await userByUsername(db, checked.username)) !== null) {
      throw new ApiError('username_taken', 'That username is taken');
    }
    const now = services.now();
    const userId = crypto.randomUUID();
    const [authHash, recoveryHash, wrappedDekPw, wrappedDekRec] = await Promise.all([
      secrets.authHash(body.authKey),
      secrets.authHash(body.recoveryAuthKey),
      secrets.wrap(userId, 'pw', body.wrappedDekPw),
      secrets.wrap(userId, 'rec', body.wrappedDekRec),
    ]);
    const created = await newSession(userId, body.deviceName, now, {
      sql: 'EXISTS (SELECT 1 FROM users WHERE id = ?9)',
      params: [userId],
    });
    let results;
    try {
      results = await db.batch([
        insertUserIfRoom(
          {
            id: userId,
            username: checked.username,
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
      ]);
    } catch (error) {
      if (isUniqueViolation(error, 'users.username')) {
        throw new ApiError('username_taken', 'That username is taken');
      }
      throw error;
    }
    if (results[0]?.changes !== 1) throw new ApiError('signup_closed', 'This server is full');
    setSessionCookie(c, services, created.token, created.expiresAt);
    log({ level: 'info', event: 'register', userId });
    const response: RegisterResponse = { userId, dekGen: 1 };
    return c.json(response);
  });

  app.post('/login', ipLimit, async (c) => {
    const body = await readBody(c, LoginRequest);
    const user = await verify(body.username, body.authKey, 'auth_hash');
    const created = await newSession(user.id, body.deviceName, services.now());
    await db.run(created.statement.sql, created.statement.params);
    setSessionCookie(c, services, created.token, created.expiresAt);
    log({ level: 'info', event: 'login', userId: user.id });
    const response: LoginResponse = {
      userId: user.id,
      wrappedDekPw: await secrets.unwrap(user.id, 'pw', user.wrapped_dek_pw),
      dekGen: user.dek_gen,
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
    const token = newToken();
    await insertRecoveryToken(
      db,
      await hashToken(token),
      user.id,
      services.now() + RECOVERY_TOKEN_MS,
    );
    log({ level: 'info', event: 'recover_start', userId: user.id });
    const response: RecoverStartResponse = {
      userId: user.id,
      wrappedDekRec: await secrets.unwrap(user.id, 'rec', user.wrapped_dek_rec),
      dekGen: user.dek_gen,
      token,
    };
    return c.json(response);
  });

  app.post('/recover/finish', async (c) => {
    const body = await readBody(c, RecoverFinishRequest);
    const now = services.now();
    const tokenHash = await hashToken(body.token);
    const holder = await recoveryTokenUser(db, tokenHash, now);
    if (holder === null) throw unauthorized();
    const userId = holder.user_id;
    const [authHash, recoveryHash, wrappedDekPw, wrappedDekRec] = await Promise.all([
      secrets.authHash(body.authKey),
      secrets.authHash(body.recoveryAuthKey),
      secrets.wrap(userId, 'pw', body.wrappedDekPw),
      secrets.wrap(userId, 'rec', body.wrappedDekRec),
    ]);
    const created = await newSession(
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
    // Another request used the token first.
    if (results[0]?.changes !== 1) throw unauthorized();
    const user = await userById(db, userId);
    setSessionCookie(c, services, created.token, created.expiresAt);
    log({ level: 'info', event: 'recover_finish', userId });
    const response: RecoverFinishResponse = { userId, dekGen: user?.dek_gen ?? 1 };
    return c.json(response);
  });

  return app;
}
