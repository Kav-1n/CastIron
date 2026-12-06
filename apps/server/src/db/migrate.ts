import type { Db } from './types.ts';

/**
 * Forward-only migrations for the Node entry (ARCHITECTURE §9.2, §15). Applied migrations are tracked in the
 * same `d1_migrations` table that `wrangler d1 migrations apply` uses, so a database can move between the two
 * tools. On Workers, migrations are applied with wrangler instead:
 *
 *   npx wrangler d1 migrations apply castiron --local     (local development, from apps/server)
 *
 * Each migration runs in one `db.batch()` together with its tracking row: it applies completely or not at all.
 */
export interface Migration {
  /** File name, e.g. `0001_init.sql`; the tracking key. */
  name: string;
  sql: string;
}

const TRACKING_TABLE = `CREATE TABLE IF NOT EXISTS d1_migrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT UNIQUE,
  applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
)`;

/**
 * Splits a migration into statements: removes `--` line comments and splits on `;`, both outside quoted
 * strings and identifiers. Enough for plain DDL and DML; migrations must not contain triggers (whose bodies
 * hold `;`) or block comments.
 */
export function splitSql(sql: string): string[] {
  const statements: string[] = [];
  let current = '';
  let quote: string | null = null;
  for (let i = 0; i < sql.length; i++) {
    const char = sql.charAt(i);
    if (quote !== null) {
      current += char;
      if (char === quote) quote = null;
      continue;
    }
    if (char === '-' && sql.charAt(i + 1) === '-') {
      const end = sql.indexOf('\n', i);
      if (end === -1) break;
      i = end - 1;
      continue;
    }
    if (char === "'" || char === '"' || char === '`') {
      quote = char;
      current += char;
      continue;
    }
    if (char === ';') {
      if (current.trim() !== '') statements.push(current.trim());
      current = '';
      continue;
    }
    current += char;
  }
  if (current.trim() !== '') statements.push(current.trim());
  return statements;
}

/** Applies every migration not yet recorded, in name order. Returns the names applied. */
export async function migrate(db: Db, migrations: readonly Migration[]): Promise<string[]> {
  await db.run(TRACKING_TABLE);
  const done = new Set(
    (await db.all<{ name: string }>('SELECT name FROM d1_migrations')).map((row) => row.name),
  );
  const applied: string[] = [];
  for (const migration of [...migrations].sort((a, b) => a.name.localeCompare(b.name))) {
    if (done.has(migration.name)) continue;
    await db.batch([
      ...splitSql(migration.sql).map((sql) => ({ sql })),
      { sql: 'INSERT INTO d1_migrations (name) VALUES (?1)', params: [migration.name] },
    ]);
    applied.push(migration.name);
  }
  return applied;
}
