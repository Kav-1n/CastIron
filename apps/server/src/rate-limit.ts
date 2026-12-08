import type { MiddlewareHandler } from 'hono';
import type { AppEnv, Services } from './context.ts';
import type { Db } from './db/types.ts';
import { rateLimited } from './errors.ts';

/** Auth requests per IP per window (§9.6). */
export const IP_LIMIT = 10;
export const IP_WINDOW_MS = 60_000;
/** Failed logins or recovery starts per username per window before a lockout (§9.6). */
export const USER_FAILURE_LIMIT = 10;
export const USER_WINDOW_MS = 15 * 60_000;
/** The first lockout; each further lockout of the same username within 24 h doubles it, up to 1 h (F6). */
export const LOCK_BASE_MS = 15 * 60_000;
export const LOCK_MAX_MS = 60 * 60_000;
/** How far back earlier lockouts count towards the next one's length. */
export const LOCK_MEMORY_MS = 24 * 60 * 60_000;
/** Doubling stops after this many earlier lockouts (keeps the SQL shift small; the cap is reached far sooner). */
const LOCK_MAX_SHIFT = 10;

/** Length of a lockout after `earlier` lockouts in the last 24 h: 15, 30, 60, 60, … minutes. */
export function lockDuration(earlier: number): number {
  return Math.min(LOCK_BASE_MS * 2 ** Math.min(earlier, LOCK_MAX_SHIFT), LOCK_MAX_MS);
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

function parseStrictIpv4(text: string): string | null {
  const parts = text.split('.');
  if (parts.length !== 4) return null;
  const octets: number[] = [];
  for (const part of parts) {
    if (!/^(?:0|[1-9]\d{0,2})$/.test(part)) return null;
    const n = Number(part);
    if (n > 255) return null;
    octets.push(n);
  }
  return octets.join('.');
}

/**
 * Maps a client address to its auth rate-limit bucket (§9.6, Q2V-1):
 * - IPv4 and IPv4-mapped IPv6 (`::ffff:a.b.c.d` / `::ffff:xxxx:xxxx`) -> canonical IPv4 (`a.b.c.d`);
 * - other IPv6 (compressed `::`, bracketed, mixed-case, or carrying a `%zone` suffix) -> its `/64`
 *   prefix (`h0:h1:h2:h3::/64`);
 * - invalid or empty input -> `raw` unchanged.
 * Uses only Web-standard `URL` parsing so both the Cloudflare Worker and Node entries share one rule.
 */
export function rateLimitIpBucket(raw: string): string {
  let text = raw.trim();
  if (text === '') return raw;
  if (text.startsWith('[') && text.endsWith(']')) text = text.slice(1, -1);

  const v4 = parseStrictIpv4(text);
  if (v4 !== null) return v4;

  const zoneIdx = text.indexOf('%');
  if (zoneIdx !== -1) {
    const zone = text.slice(zoneIdx + 1);
    if (zone === '' || zone.includes('%')) return raw;
    text = text.slice(0, zoneIdx);
  }

  if (!text.includes(':') || !/^[0-9a-fA-F:.]+$/.test(text)) return raw;

  let canonical: string;
  try {
    canonical = new URL(`http://[${text}]`).hostname.slice(1, -1);
  } catch {
    return raw;
  }

  const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(canonical);
  if (mapped !== null) {
    const high = Number.parseInt(mapped[1] ?? '0', 16);
    const low = Number.parseInt(mapped[2] ?? '0', 16);
    return [high >> 8, high & 0xff, low >> 8, low & 0xff].join('.');
  }

  const halves = canonical.split('::');
  const parseSide = (side: string | undefined): number[] =>
    side === undefined || side === ''
      ? []
      : side.split(':').map((part) => Number.parseInt(part, 16));
  const hextets =
    halves.length === 1
      ? parseSide(halves[0])
      : (() => {
          const left = parseSide(halves[0]);
          const right = parseSide(halves[1]);
          return [
            ...left,
            ...new Array<number>(Math.max(0, 8 - left.length - right.length)).fill(0),
            ...right,
          ];
        })();

  if (hextets.length !== 8) return raw;
  return `${hextets
    .slice(0, 4)
    .map((h) => h.toString(16))
    .join(':')}::/64`;
}

/**
 * The per-IP limit on prelogin, login, register and recovery start: 10 requests per 60 s per IPv4 address
 * or IPv6 /64 prefix, shared across the four endpoints. The bucket is stored only as an HMAC.
 */
export function ipRateLimit(services: Services): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const now = services.now();
    const start = windowStart(now, IP_WINDOW_MS);
    const key = await services.secrets.rateKey('ip', rateLimitIpBucket(services.clientIp(c)));
    const count = await hit(services.db, key, start);
    if (count > IP_LIMIT) {
      services.log({ level: 'warn', event: 'rate_limited', scope: 'ip' });
      throw rateLimited(start + IP_WINDOW_MS - now);
    }
    await next();
  };
}

/**
 * The lockout row of a failure window (F6): key `lock:HMAC(username)`, `window_start` = the start of the
 * 15-minute failure window, `count` = the lockout's end in epoch ms. One row per window however many
 * failures race past the limit (`DO NOTHING`); its length doubles with each earlier lockout row in the last
 * 24 h, capped at {@link LOCK_MAX_MS}. `?1` key · `?2` window start · `?3` now · `?4` base · `?5` max ·
 * `?6` now − 24 h · `?7` max shift.
 */
export const LOCK_INSERT = `INSERT INTO rate_limits (key, window_start, count)
SELECT ?1, ?2, ?3 + MIN(?4 * (1 << MIN(COUNT(*), ?7)), ?5)
FROM rate_limits WHERE key = ?1 AND window_start > ?6
ON CONFLICT (key, window_start) DO NOTHING`;

/**
 * Per-username failure tracking with doubling lockouts on login and recovery start. Usernames are always
 * normalized first and stored only as HMACs. Unknown usernames are counted exactly like real ones, so a
 * lockout reveals nothing; a success does not reset the counter, so an attacker who also knows the
 * passphrase gains nothing by interleaving it.
 */
export class UserLock {
  private readonly services: Services;
  constructor(services: Services) {
    this.services = services;
  }

  /** The rate-limit keys of a username: its failure counter and its lockouts. */
  async keys(username: string): Promise<{ userKey: string; lockKey: string }> {
    const [userKey, lockKey] = await Promise.all([
      this.services.secrets.rateKey('user', username),
      this.services.secrets.rateKey('lock', username),
    ]);
    return { userKey, lockKey };
  }

  /** Throws `429` if `username` is locked out right now. Call before checking credentials. */
  async check(username: string): Promise<void> {
    const now = this.services.now();
    const key = await this.services.secrets.rateKey('lock', username);
    const lock = await this.services.db.first<{ until: number | null }>(
      'SELECT MAX(count) AS until FROM rate_limits WHERE key = ?1 AND window_start > ?2',
      [key, now - LOCK_MEMORY_MS],
    );
    const until = lock?.until ?? null;
    if (until !== null && until > now) throw rateLimited(until - now);
  }

  /** Records a failed attempt; from the 10th failure in a 15-minute window on, that window holds a lockout. */
  async fail(username: string): Promise<void> {
    const { db, now: clock, log } = this.services;
    const now = clock();
    const { userKey, lockKey } = await this.keys(username);
    const window = windowStart(now, USER_WINDOW_MS);
    const count = await hit(db, userKey, window);
    if (count < USER_FAILURE_LIMIT) return;
    const { changes } = await db.run(LOCK_INSERT, [
      lockKey,
      window,
      now,
      LOCK_BASE_MS,
      LOCK_MAX_MS,
      now - LOCK_MEMORY_MS,
      LOCK_MAX_SHIFT,
    ]);
    if (changes > 0) log({ level: 'warn', event: 'account_locked' });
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
