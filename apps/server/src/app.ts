import { Hono } from 'hono';
import { PROTOCOL_VERSION } from '@castiron/core/sync';
import { securityHeaders } from './security-headers.ts';
import type { Db } from './db/types.ts';

export interface AppDeps {
  db: Db;
  /** Server version reported by `/api/health` (from package.json in both entry points). */
  version: string;
  /**
   * Serves everything outside `/api`. Provided by the Node entry (static files + SPA fallback).
   * The Worker entry omits it: Workers Static Assets serves those requests without running the Worker.
   */
  assets?: (request: Request) => Promise<Response>;
}

export interface AppEnv {
  Variables: { db: Db };
}

/** Builds the Hono app shared by the Worker and Node entry points. */
export function createApp(deps: AppDeps): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.use('*', securityHeaders());
  app.use('*', async (c, next) => {
    c.set('db', deps.db);
    await next();
  });

  app.get('/api/health', (c) =>
    c.json({ ok: true, version: deps.version, protocol: PROTOCOL_VERSION }),
  );

  // Unknown API routes are JSON 404s, never the SPA shell.
  app.all('/api/*', (c) => c.json({ error: 'not_found' }, 404));

  const { assets } = deps;
  if (assets) {
    app.get('*', (c) => assets(c.req.raw));
  }

  app.notFound((c) => c.text('Not found', 404));
  app.onError((error, c) => {
    // Auth events and errors only (ADR-0005 §7): log the message, never request data.
    console.error('unhandled error', error.message);
    return c.json({ error: 'internal' }, 500);
  });

  return app;
}
