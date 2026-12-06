import type { ExecutionContext } from 'hono';
import pkg from '../package.json' with { type: 'json' };
import { createApp } from './app.ts';
import { ConfigError, loadConfig } from './config.ts';
import { createD1Db, type D1Like } from './db/d1.ts';
import { ApiError, errorResponse } from './errors.ts';
import { runDailyJob } from './jobs/daily.ts';
import { consoleLogger } from './log.ts';

/**
 * Bindings, vars (wrangler.jsonc) and secrets (`wrangler secret put`, or `.dev.vars` under `wrangler dev`).
 * Everything except `DB` is read and validated by `loadConfig` (ARCHITECTURE §9.8). A type alias, not an
 * interface, so it is assignable to the config loader's string-keyed record.
 */
type Env = {
  DB: D1Like;
  PEPPER?: string;
  WRAP_KEY?: string;
  ORIGIN?: string;
  ENVIRONMENT?: string;
  ALLOW_SIGNUP?: string;
  MAX_USERS?: string;
  QUOTA_BYTES?: string;
  SYNC_RATE_PER_MIN?: string;
  MIN_CLIENT_VERSION?: string;
};

/** Only the parts of the Workers scheduled-event context this entry uses. */
interface ScheduledContext {
  waitUntil(promise: Promise<unknown>): void;
}

// Cloudflare Workers entry. Static files are served by Workers Static Assets (see wrangler.jsonc), which
// runs this Worker first only for /api/*. The app is built once per isolate, on the first request.
let app: ReturnType<typeof createApp> | undefined;

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Response | Promise<Response> {
    if (app === undefined) {
      try {
        app = createApp({ db: createD1Db(env.DB), config: loadConfig(env), version: pkg.version });
      } catch (error) {
        if (!(error instanceof ConfigError)) throw error;
        // The problems name variables only, never their values.
        consoleLogger({
          level: 'error',
          event: 'config_invalid',
          problems: error.problems.join('; '),
        });
        return errorResponse(new ApiError('server_error', 'The server is misconfigured'));
      }
    }
    return app.fetch(request, env, ctx);
  },

  /** The §9.7 daily job, run by the Cron Trigger in wrangler.jsonc. */
  scheduled(_controller: unknown, env: Env, ctx: ScheduledContext): void {
    ctx.waitUntil(
      runDailyJob(createD1Db(env.DB), Date.now(), consoleLogger).catch((error: unknown) => {
        consoleLogger({
          level: 'error',
          event: 'daily_job_failed',
          name: error instanceof Error ? error.name : 'unknown',
        });
      }),
    );
  },
};
