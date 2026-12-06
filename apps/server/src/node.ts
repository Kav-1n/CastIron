import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { serve } from '@hono/node-server';
import { getConnInfo } from '@hono/node-server/conninfo';
import { compress } from 'hono/compress';
import { Hono, type Context } from 'hono';
import pkg from '../package.json' with { type: 'json' };
import { createApp } from './app.ts';
import { ConfigError, loadConfig, type Config } from './config.ts';
import { migrate } from './db/migrate.ts';
import { loadMigrations, MIGRATIONS_DIR } from './db/migrations-fs.ts';
import { createNodeSqliteDb } from './db/node-sqlite.ts';
import { runDailyJob } from './jobs/daily.ts';
import { consoleLogger } from './log.ts';
import { createStaticHandler } from './static.ts';

// Run directly by Node 26 from TypeScript source (built-in type stripping):
//   node --env-file-if-exists=.dev.vars src/node.ts      (`npm run dev` / `npm start` in apps/server)
// Server configuration (PEPPER, WRAP_KEY, ORIGIN, ENVIRONMENT, ...) is validated by loadConfig (§9.8);
// `npm run dev:secrets` writes a local .dev.vars. Process settings (all optional):
//   PORT        listen port (default 8787)
//   HOST        listen address (default: all interfaces; use 127.0.0.1 to keep it local)
//   DB_PATH     SQLite file (default apps/server/data/castiron.sqlite; ":memory:" for a throwaway db)
//   STATIC_DIR  built PWA directory (default apps/web/dist)
//   TRUST_PROXY true behind a reverse proxy: the client IP is the first X-Forwarded-For hop
const port = Number(process.env['PORT'] ?? 8787);
const hostname = process.env['HOST'];
const dbPath = process.env['DB_PATH'] ?? resolve(import.meta.dirname, '../data/castiron.sqlite');
const staticDir = process.env['STATIC_DIR'] ?? resolve(import.meta.dirname, '../../web/dist');

let config: Config;
try {
  config = loadConfig(process.env);
} catch (error) {
  if (error instanceof ConfigError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}

if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true });
const db = createNodeSqliteDb(dbPath);
const applied = await migrate(db, loadMigrations(MIGRATIONS_DIR));
if (applied.length > 0) {
  consoleLogger({ level: 'info', event: 'migrations_applied', names: applied.join(',') });
}

function clientIp(c: Context): string {
  if (config.trustProxy) {
    const forwarded = c.req.header('X-Forwarded-For')?.split(',')[0]?.trim();
    if (forwarded) return forwarded;
  }
  return getConnInfo(c).remote.address ?? '';
}

const api = createApp({
  db,
  config,
  version: pkg.version,
  assets: createStaticHandler(staticDir),
  clientIp,
});
const app = new Hono();
app.use('*', compress());
app.route('/', api);

const server = serve({ fetch: app.fetch, port, ...(hostname ? { hostname } : {}) }, (info) => {
  console.log(`castiron server listening on port ${String(info.port)} (static: ${staticDir})`);
});

// The §9.7 daily job: once a minute after start, then every 24 hours.
function daily(): void {
  runDailyJob(db, Date.now(), consoleLogger).catch((error: unknown) => {
    consoleLogger({
      level: 'error',
      event: 'daily_job_failed',
      name: error instanceof Error ? error.name : 'unknown',
    });
  });
}
const DAY_MS = 24 * 60 * 60 * 1000;
setTimeout(() => {
  daily();
  setInterval(daily, DAY_MS).unref();
}, 60_000).unref();

function shutdown(): void {
  server.close(() => {
    db.close();
    process.exit(0);
  });
  // Do not hang on keep-alive connections.
  setTimeout(() => {
    db.close();
    process.exit(0);
  }, 2000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
