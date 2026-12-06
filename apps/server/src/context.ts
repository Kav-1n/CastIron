import type { Context } from 'hono';
import type { Config } from './config.ts';
import type { Secrets } from './auth/secrets.ts';
import type { Db } from './db/types.ts';
import type { Logger } from './log.ts';
import type { SyncLimiter } from './rate-limit.ts';

/** The signed-in user of a request, set by the session loader (§9.1). */
export interface SessionContext {
  id: string;
  userId: string;
  username: string;
  dekGen: number;
}

export interface AppEnv {
  Variables: { session: SessionContext | undefined };
}

export type AppContext = Context<AppEnv>;

/**
 * Where an operation pauses between reading its snapshot (and doing its crypto work) and committing its
 * guarded batch. Tests use {@link Hooks.pause} to run a competing request exactly there.
 */
export type PausePoint =
  | 'login'
  | 'recoverStart'
  | 'recoverFinish'
  | 'passphrase'
  | 'recoveryKit'
  | 'reset'
  | 'delete'
  | 'push';

/** Test seams. Production uses the no-op default. */
export interface Hooks {
  pause(point: PausePoint): Promise<void>;
}

export const NO_HOOKS: Hooks = { pause: () => Promise.resolve() };

/** Shared, per-app dependencies of every route. */
export interface Services {
  db: Db;
  config: Config;
  secrets: Secrets;
  log: Logger;
  /** Epoch ms; injectable so tests can move time. */
  now: () => number;
  /** The client IP for rate limiting, or `''` if unknown. Only ever used as an HMAC input. */
  clientIp: (c: Context) => string;
  syncLimiter: SyncLimiter;
  hooks: Hooks;
}
