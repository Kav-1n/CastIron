import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { serve } from '@hono/node-server';
import { getConnInfo } from '@hono/node-server/conninfo';
import { compress } from 'hono/compress';
import { Hono } from 'hono';
import pkg from '../../../package.json' with { type: 'json' };
import { createApp } from './app.ts';
import { parseTrustedProxies, resolveClientIp } from './client-ip.ts';
import { ConfigError, loadConfig, type Config } from './config.ts';
import { migrate } from './db/migrate.ts';
import { loadMigrations, MIGRATIONS_DIR } from './db/migrations-fs.ts';
import { createNodeSqliteDb } from './db/node-sqlite.ts';
import { withHttp1Framing } from './http.ts';
import { runDailyJob } from './jobs/daily.ts';
import { consoleLogger } from './log.ts';
import { createStaticHandler } from './static.ts';

// Run directly by Node 26 from TypeScript source (built-in type stripping):
//   node --env-file-if-exists=.dev.vars src/node.ts      (`npm run dev` / `npm start` in apps/server)
// Server configuration (PEPPER, WRAP_KEY, ORIGIN, ENVIRONMENT, ...) is validated by loadConfig (§9.8);
// `npm run dev:secrets` writes a local .dev.vars. Process settings (all optional):
//   PORT             listen port (default 8787)
//   HOST             listen address (default 127.0.0.1: local only). Set 0.0.0.0 or :: only behind a
//                    firewall or reverse proxy you control.
//   DB_PATH          SQLite file (default apps/server/data/castiron.sqlite; ":memory:" for a throwaway db)
//   STATIC_DIR       built PWA directory (default apps/web/dist)
//   TRUSTED_PROXIES  comma-separated IPs of the reverse proxies in front of this server. Only requests from
//                    these peers have X-Forwarded-For honoured (walked right to left, skipping the proxies);
//                    each proxy must append the address it saw. Unset: the socket address is the client.
const port = Number(process.env['PORT'] ?? 8787);
const hostname = process.env['HOST'] ?? '127.0.0.1';
const dbPath = process.env['DB_PATH'] ?? resolve(import.meta.dirname, '../data/castiron.sqlite');
const staticDir = process.env['STATIC_DIR'] ?? resolve(import.meta.dirname, '../../web/dist');

let config: Config;
let trustedProxies: ReadonlySet<string>;
try {
  config = loadConfig(process.env);
  trustedProxies = parseTrustedProxies(process.env['TRUSTED_PROXIES']);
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

const api = createApp({
  db,
  config,
  version: pkg.version,
  assets: createStaticHandler(staticDir),
  clientIp: (c) =>
    resolveClientIp(getConnInfo(c).remote.address, c.req.header('X-Forwarded-For'), trustedProxies),
  hostCheck: true,
});
const app = new Hono();
app.use('*', compress());
app.route('/', api);

const server = serve(
  {
    // HTTP/1.1 framing is authoritative here: a request without Content-Length or Transfer-Encoding has no
    // body, whatever stream @hono/node-server attached (fix round 2 m6, http.ts withHttp1Framing).
    fetch: (request, env) => app.fetch(withHttp1Framing(request), env),
    port,
    hostname,
  },
  (info) => {
    console.log(
      `castiron server listening on ${hostname} port ${String(info.port)} (static: ${staticDir})`,
    );
  },
);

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
