import type { MiddlewareHandler } from 'hono';
import type { AppEnv, Services } from './context.ts';
import type { Db } from './db/types.ts';
import { rateLimited } from './errors.ts';

/** Auth requests per IP per window (§9.6). */
export const IP_LIMIT = 10;
export const IP_WINDOW_MS = 60_000;
/** Failed logins or recovery attempts per username per window before a lockout (§9.6). */
export const USER_FAILURE_LIMIT = 10;
export const USER_WINDOW_MS = 15 * 60_000;
/** The first lockout; each further lockout of the same username within 24 h doubles it, up to 24 h. */
export const LOCK_BASE_MS = 15 * 60_000;
export const LOCK_MAX_MS = 24 * 60 * 60_000;
export const LOCK_MEMORY_MS = 24 * 60 * 60_000;

/** Lockout length for the `n`th lockout within 24 h: 15 min, 30 min, 1 h, … capped at 24 h. */
export function lockDuration(n: number): number {
  return Math.min(LOCK_BASE_MS * 2 ** Math.max(0, n - 1), LOCK_MAX_MS);
}

const windowStart = (now: number, windowMs: number): number =>
  Math.floor(now / windowMs) * windowMs;

/** Fixed-window counter in `rate_limits` (§9.6): one upsert that returns the new count. */
async function hit(db: Db, key: string, start: number): Promise<number> {
  const row = await db.first<{ count: number }>(
    `INSERT INTO rate_limits (key, window_start, count) VALUES (?1, ?2, 1)
     ON CONFLICT (key, window_start) DO UPDATE SET count = count + 1
     RETURNING count`,
    [key, start],
  );
  return row?.count ?? 1;
}

/**
 * The per-IP limit on prelogin, login, register and recovery start: 10 requests per 60 s, shared across
 * the four endpoints. The IP is stored only as an HMAC.
 */
export function ipRateLimit(services: Services): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const now = services.now();
    const start = windowStart(now, IP_WINDOW_MS);
    const key = await services.secrets.rateKey('ip', services.clientIp(c));
    const count = await hit(services.db, key, start);
    if (count > IP_LIMIT) {
      services.log({ level: 'warn', event: 'rate_limited', scope: 'ip' });
      throw rateLimited(start + IP_WINDOW_MS - now);
    }
    await next();
  };
}

/**
 * Per-username failure tracking with doubling lockouts. Usernames are always normalized first and stored only
 * as HMACs. Unknown usernames are tracked exactly like real ones, so lockouts reveal nothing.
 */
export class UserLock {
  private readonly services: Services;
  constructor(services: Services) {
    this.services = services;
  }

  /** Throws `429` if `username` is locked out right now. Call before checking credentials. */
  async check(username: string): Promise<void> {
    const now = this.services.now();
    const key = await this.services.secrets.rateKey('lock', username);
    const lock = await this.services.db.first<{ window_start: number; count: number }>(
      `SELECT window_start, count FROM rate_limits
       WHERE key = ?1 AND window_start > ?2 ORDER BY window_start DESC LIMIT 1`,
      [key, now - LOCK_MEMORY_MS],
    );
    if (lock !== null) {
      const until = lock.window_start + lockDuration(lock.count);
      if (until > now) throw rateLimited(until - now);
    }
  }

  /**
   * Records a failed attempt. The 10th failure in a 15-minute window starts a lockout; its length doubles
   * with each lockout of the same username in the last 24 h.
   */
  async fail(username: string): Promise<void> {
    const { db, secrets, now: clock, log } = this.services;
    const now = clock();
    const userKey = await secrets.rateKey('user', username);
    const count = await hit(db, userKey, windowStart(now, USER_WINDOW_MS));
    if (count < USER_FAILURE_LIMIT) return;
    const lockKey = await secrets.rateKey('lock', username);
    // n = 1 + earlier lockouts within 24 h. DO NOTHING keeps a concurrent duplicate harmless.
    await db.run(
      `INSERT INTO rate_limits (key, window_start, count)
       SELECT ?1, ?2, 1 + COUNT(*) FROM rate_limits WHERE key = ?1 AND window_start > ?3
       ON CONFLICT (key, window_start) DO NOTHING`,
      [lockKey, now, now - LOCK_MEMORY_MS],
    );
    log({ level: 'warn', event: 'account_locked' });
  }
}

/**
 * Sync requests per user per minute, counted in memory per isolate or process (§9.6). Best effort: D1 writes
 * are too scarce to count every sync request.
 */
export class SyncLimiter {
  private readonly perMinute: number;
  private readonly windows = new Map<string, { start: number; count: number }>();

  constructor(perMinute: number) {
    this.perMinute = perMinute;
  }

  /** Counts one request; returns the ms to wait if over the limit, else 0. */
  take(userId: string, now: number): number {
    const start = windowStart(now, 60_000);
    if (this.windows.size > 10_000) {
      for (const [id, w] of this.windows) if (w.start < start) this.windows.delete(id);
    }
    const current = this.windows.get(userId);
    if (current?.start !== start) {
      this.windows.set(userId, { start, count: 1 });
      return 0;
    }
    current.count += 1;
    return current.count > this.perMinute ? start + 60_000 - now : 0;
  }
}

/** Middleware for `/api/sync/*`; runs after the session loader. */
export function syncRateLimit(services: Services): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const session = c.get('session');
    if (session !== undefined) {
      const wait = services.syncLimiter.take(session.userId, services.now());
      if (wait > 0) throw rateLimited(wait);
    }
    await next();
  };
}
