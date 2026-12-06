import type { ExecutionContext } from 'hono';
import pkg from '../package.json' with { type: 'json' };
import { createApp } from './app.ts';
import { createD1Db, type D1Like } from './db/d1.ts';

interface Env {
  DB: D1Like;
}

// Cloudflare Workers entry. Static files are served by Workers Static Assets (see wrangler.jsonc), which
// runs this Worker first only for /api/*. Secrets and vars (ADR-0004 §9) arrive on `env`.
let app: ReturnType<typeof createApp> | undefined;

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Response | Promise<Response> {
    app ??= createApp({ db: createD1Db(env.DB), version: pkg.version });
    return app.fetch(request, env, ctx);
  },
};
