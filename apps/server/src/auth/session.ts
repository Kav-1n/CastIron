import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { MiddlewareHandler } from 'hono';
import type { Config } from '../config.ts';
import type { AppContext, AppEnv, SessionContext, Services } from '../context.ts';
import { unauthorized } from '../errors.ts';
import type { Statement } from '../db/types.ts';
import { base64urlEncode, randomBytes, sha256, utf8 } from './crypto.ts';

/** Sliding expiry (ADR-0005 §5). */
export const SESSION_SLIDING_MS = 60 * 24 * 60 * 60 * 1000;
/** Absolute maximum lifetime (ADR-0005 §5). */
export const SESSION_ABSOLUTE_MS = 400 * 24 * 60 * 60 * 1000;
/** `last_used_at` is written at most this often, to save D1 writes. */
export const SESSION_TOUCH_INTERVAL_MS = 60 * 60 * 1000;

/**
 * The cookie name (B3 review F12). `__Host-sid` (Secure, host-only, Path=/) everywhere except a development
 * server on a plain-http loopback origin, which uses `sid` without `Secure` because browsers reject `Secure`
 * and `__Host-` cookies there. Config already allows http only for loopback in development; checking both
 * here keeps a production server on `__Host-sid` whatever its origin.
 */
export function cookieName(config: Pick<Config, 'origin' | 'environment'>): '__Host-sid' | 'sid' {
  if (config.environment !== 'development') return '__Host-sid';
  const { protocol, hostname } = new URL(config.origin);
  const loopback = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
  return protocol === 'http:' && loopback ? 'sid' : '__Host-sid';
}

/** `SHA-256(token)` as base64url: the only form a session or recovery token is stored in. */
export async function hashToken(token: string): Promise<string> {
  return base64urlEncode(await sha256(utf8(token)));
}

/** A new random opaque token: base64url of 32 random bytes. */
export function newToken(): string {
  return base64urlEncode(randomBytes(32));
}

export interface NewSession {
  id: string;
  token: string;
  expiresAt: number;
  /** The `INSERT`, for the caller's batch. With `onlyIf`, it inserts only if that SQL condition holds. */
  statement: Statement;
}

/**
 * Prepares a session row for `userId`. `onlyIf` is an SQL boolean expression over `?9`, `?10`, … appended
 * as a `WHERE` (its parameters follow the eight of the insert), so the insert can join a conditional batch.
 */
export async function newSession(
  userId: string,
  deviceName: string,
  now: number,
  onlyIf?: { sql: string; params: unknown[] },
): Promise<NewSession> {
  const id = crypto.randomUUID();
  const token = newToken();
  const expiresAt = now + SESSION_SLIDING_MS;
  const params = [
    id,
    userId,
    await hashToken(token),
    deviceName,
    now,
    now,
    expiresAt,
    now + SESSION_ABSOLUTE_MS,
  ];
  const select = 'SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8';
  return {
    id,
    token,
    expiresAt,
    statement: {
      sql:
        'INSERT INTO sessions (id, user_id, token_hash, device_name, created_at, last_used_at, expires_at, absolute_expires_at) ' +
        (onlyIf ? `${select} WHERE ${onlyIf.sql}` : select),
      params: onlyIf ? [...params, ...onlyIf.params] : params,
    },
  };
}

export function setSessionCookie(
  c: AppContext,
  services: Services,
  token: string,
  expiresAt: number,
): void {
  const name = cookieName(services.config);
  setCookie(c, name, token, {
    path: '/',
    httpOnly: true,
    secure: name === '__Host-sid',
    sameSite: 'Strict',
    maxAge: Math.max(0, Math.floor((expiresAt - services.now()) / 1000)),
  });
}

export function clearSessionCookie(c: AppContext, services: Services): void {
  const name = cookieName(services.config);
  deleteCookie(c, name, { path: '/', secure: name === '__Host-sid' });
}

interface SessionRow {
  id: string;
  user_id: string;
  username: string;
  dek_gen: number;
  last_used_at: number;
  expires_at: number;
  absolute_expires_at: number;
}

/**
 * Loads the session from the cookie into `c.var.session` (or leaves it undefined). Slides the expiry and
 * re-sends the cookie at most once an hour. Never fails the request by itself: routes that need a session
 * call {@link requireSession}.
 */
export function sessionLoader(services: Services): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    c.set('session', undefined);
    const token = getCookie(c, cookieName(services.config));
    if (token !== undefined && token.length > 0 && token.length <= 64) {
      const now = services.now();
      const row = await services.db.first<SessionRow>(
        `SELECT s.id, s.user_id, u.username, u.dek_gen, s.last_used_at, s.expires_at, s.absolute_expires_at
         FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ?1`,
        [await hashToken(token)],
      );
      if (row !== null && row.expires_at > now && row.absolute_expires_at > now) {
        if (now - row.last_used_at >= SESSION_TOUCH_INTERVAL_MS) {
          const expiresAt = Math.min(now + SESSION_SLIDING_MS, row.absolute_expires_at);
          await services.db.run(
            'UPDATE sessions SET last_used_at = ?2, expires_at = ?3 WHERE id = ?1',
            [row.id, now, expiresAt],
          );
          setSessionCookie(c, services, token, expiresAt);
        }
        const session: SessionContext = {
          id: row.id,
          userId: row.user_id,
          username: row.username,
          dekGen: row.dek_gen,
        };
        c.set('session', session);
      }
    }
    await next();
  };
}

/** The request's session, or a uniform `401`. */
export function requireSession(c: AppContext): SessionContext {
  const session = c.get('session');
  if (session === undefined) throw unauthorized();
  return session;
}
