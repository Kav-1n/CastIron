import { describe, expect, it } from 'vitest';
import { splitSql } from './migrate.ts';
import { loadMigrations, MIGRATIONS_DIR } from './migrations-fs.ts';

describe('splitSql', () => {
  it('splits on semicolons and drops line comments and blank statements', () => {
    expect(
      splitSql(`-- header comment
CREATE TABLE a (x INTEGER); -- trailing comment
;
CREATE INDEX a_x ON a (x)`),
    ).toEqual(['CREATE TABLE a (x INTEGER)', 'CREATE INDEX a_x ON a (x)']);
  });

  it('keeps semicolons and dashes inside quoted strings and identifiers', () => {
    expect(splitSql(`INSERT INTO "we;ird" VALUES ('a;b', '--c', \`d;\`); SELECT 1;`)).toEqual([
      `INSERT INTO "we;ird" VALUES ('a;b', '--c', \`d;\`)`,
      'SELECT 1',
    ]);
  });

  it('handles a comment on the last line without a newline', () => {
    expect(splitSql('SELECT 1; -- done')).toEqual(['SELECT 1']);
  });
});

describe('migrations on disk', () => {
  it('are numbered SQL files, starting with 0001_init.sql', () => {
    const migrations = loadMigrations(MIGRATIONS_DIR);
    expect(migrations.map((m) => m.name)[0]).toBe('0001_init.sql');
    for (const m of migrations) expect(m.name).toMatch(/^\d{4}_[a-z0-9_]+\.sql$/);
    expect(splitSql(migrations[0]?.sql ?? '').length).toBeGreaterThan(5);
  });
});
