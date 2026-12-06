import { Hono, type Context } from 'hono';
import { LIMITS, PROTOCOL_VERSION, type HealthResponse } from '@castiron/core/sync';
import { createSecrets } from './auth/secrets.ts';
import type { Config } from './config.ts';
import type { AppEnv, Services } from './context.ts';
import type { Db } from './db/types.ts';
import { ApiError, errorResponse } from './errors.ts';
import { consoleLogger, type Logger } from './log.ts';
import { bodyRules, originCheck, protocolGate } from './pipeline.ts';
import { SyncLimiter } from './rate-limit.ts';
import { accountRoutes } from './routes/account.ts';
import { authRoutes } from './routes/auth.ts';
import { syncRoutes } from './routes/sync.ts';
import { securityHeaders } from './security-headers.ts';

export type { AppEnv } from './context.ts';

export interface AppDeps {
  db: Db;
  config: Config;
  /** Server version reported by `/api/health` (from package.json in both entry points). */
  version: string;
  /**
   * Serves everything outside `/api`. Provided by the Node entry (static files + SPA fallback).
   * The Worker entry omits it: Workers Static Assets serves those requests without running the Worker.
   */
  assets?: (request: Request) => Promise<Response>;
  /** The client IP, used only as an HMAC input for rate limits. Defaults to `CF-Connecting-IP` or `''`. */
  clientIp?: (c: Context) => string;
  /** Epoch ms; tests inject a fake clock. */
  now?: () => number;
  log?: Logger;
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
  };

  const app = new Hono<AppEnv>();
  app.use('*', securityHeaders());

  // Registered before the pipeline: health is exempt from the protocol gate (§8.1) so any client can read it.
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

  // The pipeline runs on the endpoint groups, so an unknown path is a plain 404 whatever its headers.
  // (`/x/*` also matches `/x` itself, e.g. `GET /api/account`.)
  const pipeline = [protocolGate(deps.config), bodyRules(), originCheck(deps.config)] as const;
  app.use('/api/auth/*', ...pipeline);
  app.use('/api/account/*', ...pipeline);
  app.use('/api/sync/*', ...pipeline);
  app.route('/api/auth', authRoutes(services));
  app.route('/api/account', accountRoutes(services));
  app.route('/api/sync', syncRoutes(services));

  // Unknown API routes are JSON 404s, never the SPA shell.
  app.all('/api/*', () => {
    throw new ApiError('not_found', 'No such endpoint');
  });

  const { assets } = deps;
  if (assets) {
    app.get('*', (c) => assets(c.req.raw));
  }

  app.notFound((c) => c.text('Not found', 404));
  app.onError((error) => {
    if (error instanceof ApiError) return errorResponse(error);
    // Auth events and errors only (ADR-0005 §7): the error name, never request data or the message text,
    // which can contain SQL values.
    services.log({ level: 'error', event: 'unhandled_error', name: error.name });
    return errorResponse(new ApiError('server_error', 'Something went wrong'));
  });

  return app;
}
