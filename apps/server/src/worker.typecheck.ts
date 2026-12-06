import type { D1Database, ExportedHandler } from '@cloudflare/workers-types';
import worker from './worker.ts';
import { createD1Db } from './db/d1.ts';

// Compile-time proofs, checked only by tsconfig.worker.json (Workers types). Never imported at runtime.
// 1. The real D1Database satisfies the structural D1Like the adapter is written against.
export function adapterAcceptsRealD1(d1: D1Database) {
  return createD1Db(d1);
}

// 2. The default export is a valid Workers module handler.
export const handler: ExportedHandler<{ DB: D1Database }> = worker;
