import { Hono, type Context } from 'hono';
import { LIMITS, PROTOCOL_VERSION, type HealthResponse } from '@castiron/core/sync';
import { createSecrets } from './auth/secrets.ts';
import type { Config } from './config.ts';
import { NO_HOOKS, type AppEnv, type Hooks, type Services } from './context.ts';
import type { Db } from './db/types.ts';
import { ApiError, errorResponse } from './errors.ts';
import { consoleLogger, type Logger } from './log.ts';
import {
  apiNotFound,
  bodyRules,
  hostCheck,
  noStore,
  originCheck,
  protocolGate,
} from './pipeline.ts';
import { SyncLimiter } from './rate-limit.ts';
import { accountRoutes } from './routes/account.ts';
import { authRoutes } from './routes/auth.ts';
import { syncRoutes } from './routes/sync.ts';
import { securityHeaders } from './security-headers.ts';
import { staticNotFound } from './spa.ts';

export type { AppEnv } from './context.ts';

export interface AppDeps {
  db: Db;
  config: Config;
  /** Server version reported by `/api/health` (the root package.json version, in both entry points). */
  version: string;
  /**
   * Serves everything outside `/api`. The Node entry passes its static file handler; the Worker passes a
   * handler for asset misses only (Workers Static Assets serves existing files before the Worker runs).
   * Without it, every non-API path is the plain static 404.
   */
  assets?: (request: Request) => Promise<Response>;
  /** The client IP, used only as an HMAC input for rate limits. Defaults to `CF-Connecting-IP` or `''`. */
  clientIp?: (c: Context) => string;
  /**
   * Require `Host` to match `ORIGIN` on API requests (B3 review F12). The Node entry turns it on; on Workers
   * only the configured routes reach the Worker.
   */
  hostCheck?: boolean;
  /** Epoch ms; tests inject a fake clock. */
  now?: () => number;
  log?: Logger;
  /** Test seams (pause points before guarded batches); production uses the no-op default. */
  hooks?: Hooks;
}

/** On Workers the edge sets `CF-Connecting-IP`; elsewhere the Node entry passes its own resolver. */
const cfConnectingIp = (c: Context): string => c.req.header('CF-Connecting-IP') ?? '';

/** Builds the Hono app shared by the Worker and Node entry points (ARCHITECTURE §9.1). */
export function createApp(deps: AppDeps): Hono<AppEnv> {
  const services: Services = {
    db: deps.db,
    config: deps.config,
    secrets: createSecrets(deps.config),
    log: deps.log ?? consoleLogger,
    now: deps.now ?? Date.now,
    clientIp: deps.clientIp ?? cfConnectingIp,
    syncLimiter: new SyncLimiter(deps.config.syncRatePerMin),
    hooks: deps.hooks ?? NO_HOOKS,
  };

  const app = new Hono<AppEnv>();
  app.use('*', securityHeaders());

  // The gates, in the order of B3 review item 7. An unknown endpoint is a 404 before anything else looks at
  // the request; every API response is no-store. `/api` itself is covered too (fix round 2 M3).
  app.use('/api', noStore(), apiNotFound(app));
  app.use('/api/*', noStore(), apiNotFound(app));

  // Registered before the remaining gates: health is exempt from Host, protocol and the rest (§8.1), so any
  // client can read it. (`POST /api/health` is not a route, so the 404 matcher answers it.)
  const health: HealthResponse = {
    ok: true,
    version: deps.version,
    protocol: PROTOCOL_VERSION,
    minClientVersion: deps.config.minClientVersion,
    limits: {
      maxChanges: LIMITS.maxChanges,
      maxBodyBytes: LIMITS.maxBodyBytes,
      maxBlobBytes: LIMITS.maxBlobBytes,
      pullLimit: LIMITS.pullLimit,
    },
  };
  app.get('/api/health', (c) => c.json(health));

  if (deps.hostCheck === true) app.use('/api/*', hostCheck(deps.config));
  app.use('/api/*', protocolGate(deps.config), bodyRules(), originCheck(deps.config));
  app.route('/api/auth', authRoutes(services));
  app.route('/api/account', accountRoutes(services));
  app.route('/api/sync', syncRoutes(services));

  // Unreachable while the 404 matcher above works; kept so an API path can never fall through to the SPA.
  app.all('/api/*', () => {
    throw new ApiError('not_found');
  });

  const { assets } = deps;
  if (assets) {
    app.get('*', (c) => assets(c.req.raw));
  }

  app.notFound(() => staticNotFound());
  app.onError((error) => {
    if (error instanceof ApiError) return errorResponse(error);
    // Auth events and errors only (ADR-0005 §7): the error name, never request data or the message text,
    // which can contain SQL values.
    services.log({ level: 'error', event: 'unhandled_error', name: error.name });
    return errorResponse(new ApiError('server_error'));
  });

  return app;
}
