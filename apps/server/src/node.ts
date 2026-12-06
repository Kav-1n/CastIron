import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { serve } from '@hono/node-server';
import { compress } from 'hono/compress';
import { Hono } from 'hono';
import pkg from '../package.json' with { type: 'json' };
import { createApp } from './app.ts';
import { createNodeSqliteDb } from './db/node-sqlite.ts';
import { createStaticHandler } from './static.ts';

// Run directly by Node 26 from TypeScript source (built-in type stripping): `node src/node.ts`.
// Configuration (all optional):
//   PORT        listen port (default 8787)
//   HOST        listen address (default: all interfaces; use 127.0.0.1 to keep it local)
//   DB_PATH     SQLite file (default apps/server/data/castiron.sqlite; ":memory:" for a throwaway db)
//   STATIC_DIR  built PWA directory (default apps/web/dist)
const port = Number(process.env['PORT'] ?? 8787);
const hostname = process.env['HOST'];
const dbPath = process.env['DB_PATH'] ?? resolve(import.meta.dirname, '../data/castiron.sqlite');
const staticDir = process.env['STATIC_DIR'] ?? resolve(import.meta.dirname, '../../web/dist');

if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true });
const db = createNodeSqliteDb(dbPath);

const api = createApp({ db, version: pkg.version, assets: createStaticHandler(staticDir) });
const app = new Hono();
app.use('*', compress());
app.route('/', api);

const server = serve({ fetch: app.fetch, port, ...(hostname ? { hostname } : {}) }, (info) => {
  console.log(`castiron server listening on port ${String(info.port)} (static: ${staticDir})`);
});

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
