import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Migration } from './migrate.ts';

/** Node only: reads `NNNN_name.sql` files from `dir` in name order. */
export function loadMigrations(dir: string): Migration[] {
  return readdirSync(dir)
    .filter((name) => /^\d{4}_[\w-]+\.sql$/.test(name))
    .sort()
    .map((name) => ({ name, sql: readFileSync(join(dir, name), 'utf8') }));
}

/** The server's `migrations/` directory. */
export const MIGRATIONS_DIR = join(import.meta.dirname, '../../migrations');
