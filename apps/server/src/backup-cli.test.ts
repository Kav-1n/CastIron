import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BACKUP_USAGE, runBackupCli } from '../scripts/backup.ts';
import { migrate } from './db/migrate.ts';
import { loadMigrations, MIGRATIONS_DIR } from './db/migrations-fs.ts';
import { createNodeSqliteDb } from './db/node-sqlite.ts';
import { backupFileName } from './jobs/backup.ts';
import type { LogEntry } from './log.ts';

const SERVER_DIR = resolve(import.meta.dirname, '..');

describe('runBackupCli', () => {
  let root: string;
  let openDbs: { close(): void }[];

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'castiron-b3b-'));
    openDbs = [];
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const db of openDbs) db.close();
    rmSync(root, { recursive: true, force: true });
  });

  async function makeMigratedDb(name = 'castiron.sqlite'): Promise<string> {
    const dbPath = join(root, name);
    const db = createNodeSqliteDb(dbPath);
    openDbs.push(db);
    await migrate(db, loadMigrations(MIGRATIONS_DIR));
    db.close();
    openDbs.pop();
    return dbPath;
  }

  it('exits 1 with warn backups_off when BACKUP_KEEP is 0 or DB_PATH is :memory:', () => {
    const logsKeep0: LogEntry[] = [];
    expect(
      runBackupCli({ DB_PATH: join(root, 'castiron.sqlite'), BACKUP_KEEP: '0' }, (entry) =>
        logsKeep0.push(entry),
      ),
    ).toBe(1);
    expect(logsKeep0).toEqual([{ level: 'warn', event: 'backups_off', reason: 'keep_0' }]);

    const logsMem: LogEntry[] = [];
    expect(runBackupCli({ DB_PATH: ':memory:' }, (entry) => logsMem.push(entry))).toBe(1);
    expect(logsMem).toEqual([{ level: 'warn', event: 'backups_off', reason: 'no_file' }]);
  });

  it('exits 1 with backup_config_invalid for invalid BACKUP_KEEP without logging the value', () => {
    const logs: LogEntry[] = [];
    expect(
      runBackupCli({ DB_PATH: join(root, 'castiron.sqlite'), BACKUP_KEEP: 'seven' }, (entry) =>
        logs.push(entry),
      ),
    ).toBe(1);
    expect(logs).toEqual([
      {
        level: 'error',
        event: 'backup_config_invalid',
        problems: 'BACKUP_KEEP must be an integer ≥ 0',
      },
    ]);
    expect(JSON.stringify(logs)).not.toContain('seven');
  });

  it('exits 1 with backup_config_invalid when BACKUP_DIR is the database folder', () => {
    const logs: LogEntry[] = [];
    expect(
      runBackupCli({ DB_PATH: join(root, 'castiron.sqlite'), BACKUP_DIR: root }, (entry) =>
        logs.push(entry),
      ),
    ).toBe(1);
    expect(logs).toEqual([
      {
        level: 'error',
        event: 'backup_config_invalid',
        problems:
          'BACKUP_DIR must not be the database\'s own folder; use a subfolder (the default is "backups")',
      },
    ]);
  });

  it('exits 1 with backup_failed at stage open when the database file is missing', () => {
    const logs: LogEntry[] = [];
    const missing = join(root, 'missing.sqlite');
    const dir = join(root, 'backups');
    expect(runBackupCli({ DB_PATH: missing, BACKUP_DIR: dir }, (entry) => logs.push(entry))).toBe(
      1,
    );
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      level: 'error',
      event: 'backup_failed',
      stage: 'open',
      code: 'ERR_SQLITE_ERROR',
      errcode: 14,
    });
    expect(JSON.stringify(logs)).not.toContain(missing);
    expect(JSON.stringify(logs)).not.toContain(dir);
  });

  it('exits 0 and writes a verified copy on success', async () => {
    const dbPath = await makeMigratedDb();
    const dir = join(root, 'backups');
    const logs: LogEntry[] = [];

    expect(runBackupCli({ DB_PATH: dbPath, BACKUP_DIR: dir }, (entry) => logs.push(entry))).toBe(0);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      level: 'info',
      event: 'backup_done',
      file: backupFileName(Date.now()),
      deleted: 0,
    });
    expect(readdirSync(dir)).toEqual([backupFileName(Date.now())]);
  });

  it('exits 2 on any CLI argument, prints BACKUP_USAGE to stderr, and logs or writes nothing', async () => {
    const dbPath = await makeMigratedDb();
    const dir = join(root, 'backups');
    const logs: LogEntry[] = [];
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(
      runBackupCli({ DB_PATH: dbPath, BACKUP_DIR: dir }, (entry) => logs.push(entry), ['--help']),
    ).toBe(2);
    expect(errSpy).toHaveBeenCalledWith(BACKUP_USAGE);
    expect(logs).toEqual([]);
    expect(readdirSync(root)).toEqual(['castiron.sqlite']);
  });

  it('runs as a real child process without secrets and copies only committed rows while BEGIN IMMEDIATE is open', () => {
    const dbPath = join(root, 'live.sqlite');
    const dir = join(root, 'backups');
    const writer = new DatabaseSync(dbPath);
    openDbs.push(writer);
    writer.exec('PRAGMA journal_mode = WAL');
    writer.exec('CREATE TABLE items (id INTEGER PRIMARY KEY, label TEXT NOT NULL)');
    writer.prepare('INSERT INTO items (label) VALUES (?)').run('committed-1');
    writer.prepare('INSERT INTO items (label) VALUES (?)').run('committed-2');

    // Hold an uncommitted write transaction open while the separate backup process runs.
    writer.exec('BEGIN IMMEDIATE');
    writer.prepare('INSERT INTO items (label) VALUES (?)').run('uncommitted-row');

    const childEnv: NodeJS.ProcessEnv = { ...process.env };
    delete childEnv['PEPPER'];
    delete childEnv['WRAP_KEY'];
    childEnv['DB_PATH'] = dbPath;
    childEnv['BACKUP_DIR'] = dir;
    childEnv['BACKUP_KEEP'] = '7';

    const proc = spawnSync(process.execPath, ['scripts/backup.ts'], {
      cwd: SERVER_DIR,
      env: childEnv,
      encoding: 'utf8',
    });

    writer.exec('ROLLBACK');
    writer.close();
    openDbs.pop();

    expect(proc.status, proc.stderr).toBe(0);
    const files = readdirSync(dir);
    expect(files).toHaveLength(1);
    const [copyFile] = files;
    if (copyFile === undefined) throw new Error('expected backup file');
    const copy = new DatabaseSync(join(dir, copyFile), { readOnly: true });
    openDbs.push(copy);
    const rows = copy.prepare('SELECT label FROM items ORDER BY id').all() as { label: string }[];
    expect(rows.map((r) => r.label)).toEqual(['committed-1', 'committed-2']);
  });
});
