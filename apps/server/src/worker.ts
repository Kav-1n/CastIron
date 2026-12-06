import type { ExecutionContext } from 'hono';
import pkg from '../../../package.json' with { type: 'json' };
import { createApp } from './app.ts';
import { ConfigError, loadConfig } from './config.ts';
import { createD1Db, type D1Like } from './db/d1.ts';
import { runDailyJob } from './jobs/daily.ts';
import { consoleLogger } from './log.ts';
import { misconfiguredResponse } from './misconfigured.ts';
import {
  SHELL_CACHE_CONTROL,
  servesShell,
  staticBadRequest,
  staticNotFound,
  staticPath,
} from './spa.ts';

/** The Workers Static Assets binding (`assets.binding` in wrangler.jsonc); only `fetch` is used. */
export interface AssetsBinding {
  fetch(request: Request): Promise<Response>;
}

/**
 * Bindings, vars (wrangler.jsonc) and secrets (`wrangler secret put`, or `.dev.vars` under `wrangler dev`).
 * Everything except `DB` is read and validated by `loadConfig` (ARCHITECTURE §9.8). A type alias, not an
 * interface, so it is assignable to the config loader's string-keyed record.
 */
type Env = {
  DB: D1Like;
  ASSETS: AssetsBinding;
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

/**
 * What the Worker answers for a request that matched no static file (B3 fix round 2 M3). Workers Static
 * Assets serves existing files itself, with `_headers` applied, and runs this Worker first only for `/api`
 * and `/api/*`; with `not_found_handling: "none"` every other miss reaches the Worker, which decides here:
 * the SPA shell for a navigation outside `/api`, `/data` and `/assets` (see `spa.ts`), else a plain `404`.
 *
 * The shell is fetched as `/`, not `/index.html`: under the default `html_handling` (`auto-trailing-slash`)
 * `/index.html` is a redirect to `/`. Its caching is set here rather than left to `_headers`, since whether
 * `_headers` applies to responses from `env.ASSETS.fetch` is not documented (unverified on hosted Workers).
 * The security headers come from the app middleware like every other response.
 *
 * The decision is made on the decoded, dot-segment-free path (`staticPath`, B3 fix round 3 #3), as on Node:
 * `/%64ata/foo` is a miss under `/data` (a plain `404`, not the shell), and a path that does not decode
 * (`/%zz`) or holds a NUL is a `400`, which is what the Node static handler answers.
 */
export function workerAssets(assets: AssetsBinding): (request: Request) => Promise<Response> {
  return async (request) => {
    const url = new URL(request.url);
    const target = staticPath(url.pathname);
    if (target === null) return staticBadRequest();
    if (!servesShell(request, target.path)) return staticNotFound();
    const shell = await assets.fetch(new Request(new URL('/', url), { method: request.method }));
    if (shell.status !== 200) return staticNotFound();
    const headers = new Headers(shell.headers);
    headers.set('Cache-Control', SHELL_CACHE_CONTROL);
    headers.delete('ETag');
    return new Response(request.method === 'HEAD' ? null : shell.body, { status: 200, headers });
  };
}

// Cloudflare Workers entry. The app is built once per isolate, on the first request.
let app: ReturnType<typeof createApp> | undefined;

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Response | Promise<Response> {
    if (app === undefined) {
      try {
        app = createApp({
          db: createD1Db(env.DB),
          config: loadConfig(env),
          version: pkg.version,
          assets: workerAssets(env.ASSETS),
        });
      } catch (error) {
        if (!(error instanceof ConfigError)) throw error;
        // The problems name variables only, never their values.
        consoleLogger({
          level: 'error',
          event: 'config_invalid',
          problems: error.problems.join('; '),
        });
        return misconfiguredResponse(request);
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
