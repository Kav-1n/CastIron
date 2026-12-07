import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { migrate } from '../db/migrate.ts';
import { loadMigrations, MIGRATIONS_DIR } from '../db/migrations-fs.ts';
import { createNodeSqliteDb, type NodeSqliteDb } from '../db/node-sqlite.ts';
import type { LogEntry } from '../log.ts';
import {
  DAY,
  HOUR,
  expectNoSecretsInLogs,
  makeBlob,
  makeHarness,
  signedIn,
  uuid,
  type Client,
} from '../test/harness.ts';
import {
  BACKUP_FILE_PATTERN,
  BACKUP_TEMP_PATTERN,
  BackupFailedError,
  backupFileName,
  failureFrom,
  nodeDbPath,
  parseBackupReply,
  planBackups,
  runBackup,
  runBackupInWorker,
  startBackups,
  type BackupJob,
  type BackupResult,
} from './backup.ts';

async function pushChange(client: Client, id: string, baseSeq: number, deleted = false) {
  const res = await client.call('POST', '/api/sync/push', {
    batchId: uuid(),
    dekGen: 1,
    changes: [{ id, baseSeq, deleted, blob: makeBlob() }],
  });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
}

function readAllTables(dbPath: string): Record<string, string[]> {
  const sqlite = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const tables = (
      sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as {
        name: string;
      }[]
    ).map((row) => row.name);
    const dump: Record<string, string[]> = {};
    for (const table of tables) {
      const rows = sqlite.prepare(`SELECT * FROM "${table}"`).all();
      dump[table] = rows.map((row) => JSON.stringify(row)).sort();
    }
    return dump;
  } finally {
    sqlite.close();
  }
}

describe('backup', () => {
  let root: string;
  let openDbs: { close(): void }[];

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'castiron-b3b-'));
    openDbs = [];
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    for (const db of openDbs) db.close();
    rmSync(root, { recursive: true, force: true });
  });

  async function makeSampleDb(fileName = 'castiron.sqlite'): Promise<{
    dbPath: string;
    db: NodeSqliteDb;
    alice: Client;
  }> {
    const dbPath = join(root, fileName);
    const db = createNodeSqliteDb(dbPath);
    openDbs.push(db);
    await migrate(db, loadMigrations(MIGRATIONS_DIR));
    const h = makeHarness(db);
    const alice = await signedIn(h, 'alice');
    const bob = await signedIn(h, 'bob');
    await pushChange(alice.client, uuid(), 0);
    await pushChange(alice.client, uuid(), 0);
    await pushChange(bob.client, uuid(), 0);
    return { dbPath, db, alice: alice.client };
  }

  describe('backupFileName', () => {
    it.each(['Pacific/Pago_Pago', 'Pacific/Kiritimati'])(
      'uses the UTC date even when TZ is %s',
      (tz) => {
        vi.stubEnv('TZ', tz);
        expect(backupFileName(Date.UTC(2026, 11, 6, 2, 0, 0))).toBe('castiron-20261206.sqlite');
        expect(backupFileName(Date.UTC(2026, 11, 6, 22, 0, 0))).toBe('castiron-20261206.sqlite');
        expect(BACKUP_FILE_PATTERN.test('castiron-20261206.sqlite')).toBe(true);
      },
    );
  });

  describe('planBackups and nodeDbPath', () => {
    it('resolves the default database path when DB_PATH is unset', () => {
      expect(nodeDbPath({})).toBe(resolve(import.meta.dirname, '../../data/castiron.sqlite'));
      expect(nodeDbPath({ DB_PATH: ':memory:' })).toBe(':memory:');
    });

    it('turns backups off for :memory:, empty path and keep 0', () => {
      expect(planBackups(':memory:', { dir: undefined, keep: 7 })).toEqual({
        kind: 'off',
        reason: 'no_file',
      });
      expect(planBackups('', { dir: undefined, keep: 7 })).toEqual({
        kind: 'off',
        reason: 'no_file',
      });
      expect(planBackups(join(root, 'castiron.sqlite'), { dir: undefined, keep: 0 })).toEqual({
        kind: 'off',
        reason: 'keep_0',
      });
    });

    it('uses a sibling backups folder by default and resolves relative BACKUP_DIR from cwd', () => {
      const dbPath = join(root, 'castiron.sqlite');
      expect(planBackups(dbPath, { dir: undefined, keep: 7 })).toEqual({
        kind: 'on',
        dir: join(dirname(resolve(dbPath)), 'backups'),
        keep: 7,
      });
      expect(planBackups(dbPath, { dir: 'relative-backups', keep: 3 })).toEqual({
        kind: 'on',
        dir: resolve(process.cwd(), 'relative-backups'),
        keep: 3,
      });
    });

    it('rejects BACKUP_DIR equal to the database folder (including trailing separator)', () => {
      const dbPath = join(root, 'castiron.sqlite');
      const expected = {
        kind: 'invalid',
        problem:
          'BACKUP_DIR must not be the database\'s own folder; use a subfolder (the default is "backups")',
      };
      expect(planBackups(dbPath, { dir: root, keep: 7 })).toEqual(expected);
      expect(planBackups(dbPath, { dir: `${root}${sep}`, keep: 7 })).toEqual(expected);
    });

    it.runIf(process.platform === 'win32')(
      'compares BACKUP_DIR case-insensitively on Windows',
      () => {
        const dbPath = join(root, 'castiron.sqlite');
        const swapped = root === root.toUpperCase() ? root.toLowerCase() : root.toUpperCase();
        expect(planBackups(dbPath, { dir: swapped, keep: 7 })).toEqual({
          kind: 'invalid',
          problem:
            'BACKUP_DIR must not be the database\'s own folder; use a subfolder (the default is "backups")',
        });
      },
    );
  });

  describe('runBackup', () => {
    it('copies every table faithfully, verifies with quick_check, and reports file and bytes', async () => {
      const { dbPath } = await makeSampleDb();
      const dir = join(root, 'backups');
      const now = Date.UTC(2026, 11, 6, 12, 0, 0);

      const result = runBackup({ dbPath, dir, keep: 7, now });
      expect(result.file).toBe('castiron-20261206.sqlite');
      expect(result.deleted).toBe(0);
      expect(result.ms).toBeGreaterThanOrEqual(0);

      const copyPath = join(dir, result.file);
      expect(result.bytes).toBe(statSync(copyPath).size);

      const sourceDump = readAllTables(dbPath);
      const copyDump = readAllTables(copyPath);
      expect(Object.keys(copyDump)).toContain('d1_migrations');
      expect(copyDump['users']?.length).toBeGreaterThan(0);
      expect(copyDump['records']?.length).toBeGreaterThan(0);
      expect(copyDump).toEqual(sourceDump);

      const verify = new DatabaseSync(copyPath, { readOnly: true });
      openDbs.push(verify);
      const rows = verify.prepare('PRAGMA quick_check').all() as { quick_check: string }[];
      expect(rows).toEqual([{ quick_check: 'ok' }]);
    });

    it('replaces the same-day copy on a second run with the same now', async () => {
      const { dbPath, alice } = await makeSampleDb();
      const dir = join(root, 'backups');
      const now = Date.UTC(2026, 11, 6, 12, 0, 0);

      const first = runBackup({ dbPath, dir, keep: 7, now });
      const extraId = uuid();
      await pushChange(alice, extraId, 0);

      const second = runBackup({ dbPath, dir, keep: 7, now });
      expect(second.file).toBe(first.file);
      expect(readdirSync(dir)).toEqual([first.file]);

      const copyDump = readAllTables(join(dir, second.file));
      expect(copyDump['records']?.some((row) => row.includes(extraId))).toBe(true);
    });

    it('fails at rename without leaving a temporary file when a folder collides with the target', async () => {
      const { dbPath } = await makeSampleDb();
      const dir = join(root, 'backups');
      const now = Date.UTC(2026, 11, 6, 12, 0, 0);
      const targetName = backupFileName(now);
      mkdirSync(join(dir, targetName), { recursive: true });

      let caught: unknown;
      try {
        runBackup({ dbPath, dir, keep: 7, now });
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(BackupFailedError);
      const err = caught as BackupFailedError;
      expect(err.message).toBe('Backup failed at stage rename');
      expect(err.failure.stage).toBe('rename');
      expect(JSON.stringify(err.failure)).not.toContain(dbPath);
      expect(JSON.stringify(err.failure)).not.toContain(dir);
      expect(readdirSync(dir)).toEqual([targetName]);
    });

    it('fails at open with ERR_SQLITE_ERROR and errcode 14 for a missing source without creating files', () => {
      const missingPath = join(root, 'does-not-exist.sqlite');
      const dir = join(root, 'backups');
      const now = Date.UTC(2026, 11, 6, 12, 0, 0);

      let caught: unknown;
      try {
        runBackup({ dbPath: missingPath, dir, keep: 7, now });
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(BackupFailedError);
      const err = caught as BackupFailedError;
      expect(err.message).toBe('Backup failed at stage open');
      expect(err.failure).toMatchObject({
        stage: 'open',
        code: 'ERR_SQLITE_ERROR',
        errcode: 14,
      });
      expect(JSON.stringify(err.failure)).not.toContain(missingPath);
      expect(JSON.stringify(err.failure)).not.toContain(dir);
      expect(readdirSync(root)).toEqual(['backups']);
      expect(readdirSync(dir)).toEqual([]);
    });

    it('fails at mkdir when BACKUP_DIR sits under an existing file', async () => {
      const { dbPath } = await makeSampleDb();
      const blocker = join(root, 'not-a-folder');
      writeFileSync(blocker, 'x');
      const dir = join(blocker, 'nested');

      let caught: unknown;
      try {
        runBackup({ dbPath, dir, keep: 7, now: Date.now() });
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(BackupFailedError);
      const err = caught as BackupFailedError;
      expect(err.failure.stage).toBe('mkdir');
      expect(JSON.stringify(err.failure)).not.toContain(dbPath);
      expect(JSON.stringify(err.failure)).not.toContain(dir);
    });

    it('prunes by date in name (never mtime), sweeps only stale temp files, and ignores decoys', async () => {
      const { dbPath } = await makeSampleDb();
      const dir = join(root, 'backups');
      mkdirSync(dir, { recursive: true });
      const now = Date.now();
      const todayFile = backupFileName(now);

      // Five older copies whose mtimes run opposite to the dates in their names.
      const older = [5, 4, 3, 2, 1].map((daysAgo) => backupFileName(now - daysAgo * DAY));
      older.forEach((name, index) => {
        const full = join(dir, name);
        writeFileSync(full, `older-${String(index)}`);
        // Oldest name gets newest mtime; newest name gets oldest mtime.
        const mtime = new Date(now - (index + 1) * 10 * 60_000);
        utimesSync(full, mtime, mtime);
      });

      const decoyFiles = ['castiron-manual.sqlite', 'castiron-2026120.sqlite', 'notes.txt'];
      for (const name of decoyFiles) writeFileSync(join(dir, name), 'decoy');
      const decoyFolder = 'castiron-20261101.sqlite';
      mkdirSync(join(dir, decoyFolder));

      const freshTmp = 'castiron-20261206-100-deadbeef.tmp';
      const freshJournal = 'castiron-20261206-100-deadbeef.tmp-journal';
      const staleTmp = 'castiron-20261205-100-cafebabe.tmp';
      const staleJournal = 'castiron-20261205-100-cafebabe.tmp-journal';
      for (const name of [freshTmp, freshJournal, staleTmp, staleJournal]) {
        expect(BACKUP_TEMP_PATTERN.test(name)).toBe(true);
      }
      writeFileSync(join(dir, freshTmp), 'in-progress');
      writeFileSync(join(dir, freshJournal), 'in-progress-journal');
      writeFileSync(join(dir, staleTmp), 'abandoned');
      writeFileSync(join(dir, staleJournal), 'abandoned-journal');
      const twoHoursAgo = new Date(now - 2 * HOUR);
      utimesSync(join(dir, staleTmp), twoHoursAgo, twoHoursAgo);
      utimesSync(join(dir, staleJournal), twoHoursAgo, twoHoursAgo);

      // Keep 3: leaves today's copy + 2 newest older copies by name; sweeps staleTmp and staleJournal only.
      const keep3 = runBackup({ dbPath, dir, keep: 3, now });
      expect(keep3.deleted).toBe(3);
      expect(readdirSync(dir).sort()).toEqual(
        [todayFile, ...older.slice(-2), ...decoyFiles, decoyFolder, freshTmp, freshJournal].sort(),
      );

      // Keep 1: leaves only today's copy among matching backups; decoys and fresh temp files survive.
      const keep1 = runBackup({ dbPath, dir, keep: 1, now });
      expect(keep1.deleted).toBe(2);
      expect(readdirSync(dir).sort()).toEqual(
        [todayFile, ...decoyFiles, decoyFolder, freshTmp, freshJournal].sort(),
      );
    });

    it('fails at stage verify on non-ok quick_check, removes .tmp, preserves older copies, and logs backup_failed', async () => {
      const { dbPath } = await makeSampleDb();
      const dir = join(root, 'backups');
      mkdirSync(dir, { recursive: true });
      const now = Date.UTC(2026, 11, 6, 12, 0, 0);
      const existingCopy = backupFileName(now - DAY);
      const existingContent = 'older-copy-must-stay-intact';
      writeFileSync(join(dir, existingCopy), existingContent);

      // Append an unreferenced zero page and bump the SQLite header page count so PRAGMA quick_check
      // returns a non-"ok" row without throwing, exercising the explicit quick_check guard.
      const appendUnusedPage = (tmpPath: string): void => {
        const buf = readFileSync(tmpPath);
        const pageSize = buf.readUInt16BE(16);
        const pages = buf.readUInt32BE(28);
        const extended = Buffer.concat([buf, Buffer.alloc(pageSize)]);
        extended.writeUInt32BE(pages + 1, 28);
        writeFileSync(tmpPath, extended);
      };

      let caught: unknown;
      try {
        runBackup({ dbPath, dir, keep: 7, now }, { beforeVerify: appendUnusedPage });
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(BackupFailedError);
      const err = caught as BackupFailedError;
      expect(err.message).toBe('Backup failed at stage verify');
      expect(err.failure).toEqual({
        stage: 'verify',
        name: 'Error',
        code: null,
        errcode: null,
        errstr: null,
      });
      expect(JSON.stringify(err.failure)).not.toContain(dbPath);
      expect(JSON.stringify(err.failure)).not.toContain(dir);
      expect(readdirSync(dir)).toEqual([existingCopy]);
      expect(readFileSync(join(dir, existingCopy), 'utf8')).toBe(existingContent);

      // Verify the schedule logs backup_failed with stage verify and no leaked paths.
      vi.useFakeTimers();
      const logs: LogEntry[] = [];
      const handle = startBackups({
        dbPath,
        dir,
        keep: 7,
        log: (entry) => logs.push(entry),
        now: () => now,
        run: (job) =>
          Promise.resolve().then(() => runBackup(job, { beforeVerify: appendUnusedPage })),
      });
      await vi.advanceTimersByTimeAsync(60_000);
      handle.stop();

      const failures = logs.filter((entry) => entry.event === 'backup_failed');
      expect(failures).toHaveLength(1);
      expect(failures[0]).toEqual({
        level: 'error',
        event: 'backup_failed',
        stage: 'verify',
        name: 'Error',
        code: null,
        errcode: null,
        errstr: null,
      });
      expectNoSecretsInLogs(failures, [dbPath, dir]);
      expect(readdirSync(dir)).toEqual([existingCopy]);
      expect(readFileSync(join(dir, existingCopy), 'utf8')).toBe(existingContent);
    });

    it('removes both .tmp and .tmp-journal when a backup fails', async () => {
      const { dbPath } = await makeSampleDb();
      const dir = join(root, 'backups');
      mkdirSync(dir, { recursive: true });
      const now = Date.UTC(2026, 11, 6, 12, 0, 0);
      const existingCopy = backupFileName(now - DAY);
      writeFileSync(join(dir, existingCopy), 'older-copy');

      let caught: unknown;
      try {
        runBackup(
          { dbPath, dir, keep: 7, now },
          {
            beforeVerify: (tmpPath) => {
              // Presence of a rollback journal causes read-only verify to fail; cleanup must remove both files.
              writeFileSync(`${tmpPath}-journal`, 'orphan-journal');
            },
          },
        );
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(BackupFailedError);
      expect((caught as BackupFailedError).failure.stage).toBe('verify');
      expect(readdirSync(dir)).toEqual([existingCopy]);
    });

    it('treats a future-dated copy as the newest during retention', async () => {
      const { dbPath } = await makeSampleDb();
      const dir = join(root, 'backups');
      mkdirSync(dir, { recursive: true });
      const now = Date.now();
      const todayFile = backupFileName(now);
      const pastOlder = backupFileName(now - 2 * DAY);
      const pastNewer = backupFileName(now - 1 * DAY);
      const future = backupFileName(now + 10 * DAY);

      for (const name of [pastOlder, pastNewer, future]) {
        writeFileSync(join(dir, name), name);
      }
      // Give the future copy the oldest mtime to prove ordering uses the name, not mtime.
      const ancient = new Date(now - 30 * DAY);
      utimesSync(join(dir, future), ancient, ancient);

      const res = runBackup({ dbPath, dir, keep: 3, now });
      expect(res.deleted).toBe(1);
      expect(readdirSync(dir).sort()).toEqual([todayFile, pastNewer, future].sort());
    });

    it.skipIf(process.platform === 'win32')(
      'sets 0700 on the backup folder and 0600 on the copy on POSIX',
      async () => {
        const { dbPath } = await makeSampleDb();
        const dir = join(root, 'private-backups');
        const res = runBackup({ dbPath, dir, keep: 7, now: Date.now() });
        expect(statSync(dir).mode & 0o777).toBe(0o700);
        expect(statSync(join(dir, res.file)).mode & 0o777).toBe(0o600);
      },
    );
  });

  describe('worker thread execution', () => {
    it('validates worker replies and ignores unrelated messages', () => {
      expect(parseBackupReply({ 'watch:import': [] })).toBeNull();
      expect(parseBackupReply(null)).toBeNull();
      expect(parseBackupReply('castiron-backup')).toBeNull();
      expect(parseBackupReply({ type: 'other', ok: true, result: {} })).toBeNull();
      expect(
        parseBackupReply({
          type: 'castiron-backup',
          ok: true,
          result: { file: 'castiron-20261206.sqlite', bytes: '10', ms: 1, deleted: 0 },
        }),
      ).toBeNull();
      expect(
        parseBackupReply({
          type: 'castiron-backup',
          ok: false,
          failure: { stage: 'bogus', name: 'Error', code: null, errcode: null, errstr: null },
        }),
      ).toBeNull();
      expect(
        parseBackupReply({
          type: 'castiron-backup',
          ok: true,
          result: { file: 'castiron-20261206.sqlite', bytes: 4096, ms: 5, deleted: 1 },
        }),
      ).toEqual({
        type: 'castiron-backup',
        ok: true,
        result: { file: 'castiron-20261206.sqlite', bytes: 4096, ms: 5, deleted: 1 },
      });
    });

    it('runs a real backup in a worker thread and rejects with stage open for a missing db', async () => {
      const { dbPath } = await makeSampleDb();
      const dir = join(root, 'worker-backups');
      const now = Date.UTC(2026, 11, 6, 12, 0, 0);

      const result = await runBackupInWorker({ dbPath, dir, keep: 7, now });
      expect(result.file).toBe('castiron-20261206.sqlite');
      expect(statSync(join(dir, result.file)).size).toBe(result.bytes);

      let caught: unknown;
      try {
        await runBackupInWorker({
          dbPath: join(root, 'missing.sqlite'),
          dir,
          keep: 7,
          now,
        });
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(BackupFailedError);
      expect((caught as BackupFailedError).failure).toMatchObject({
        stage: 'open',
        code: 'ERR_SQLITE_ERROR',
        errcode: 14,
      });
    });

    it('rejects cleanly when the worker throws or exits before replying', async () => {
      const job: BackupJob = {
        dbPath: join(root, 'unused.sqlite'),
        dir: join(root, 'backups'),
        keep: 7,
        now: Date.now(),
      };

      const throwingScript = join(root, 'throw-worker.mjs');
      writeFileSync(throwingScript, 'throw new Error("boom in worker");\n');
      let throwErr: unknown;
      try {
        await runBackupInWorker(job, pathToFileURL(throwingScript));
      } catch (error) {
        throwErr = error;
      }
      expect(throwErr).toBeInstanceOf(BackupFailedError);
      expect((throwErr as BackupFailedError).failure).toMatchObject({
        stage: 'worker',
        name: 'Error',
      });

      const exitingScript = join(root, 'exit-worker.mjs');
      writeFileSync(exitingScript, 'process.exit(3);\n');
      let exitErr: unknown;
      try {
        await runBackupInWorker(job, pathToFileURL(exitingScript));
      } catch (error) {
        exitErr = error;
      }
      expect(exitErr).toBeInstanceOf(BackupFailedError);
      expect((exitErr as BackupFailedError).failure).toEqual({
        stage: 'worker',
        name: 'WorkerExit',
        code: '3',
        errcode: null,
        errstr: null,
      });
    });

    it('keeps the main thread responsive while backing up a ~20 MB database', async () => {
      const dbPath = join(root, 'large.sqlite');
      const dir = join(root, 'large-backups');
      const sqlite = new DatabaseSync(dbPath);
      openDbs.push(sqlite);
      sqlite.exec('PRAGMA journal_mode = WAL');
      sqlite.exec('CREATE TABLE filler (id INTEGER PRIMARY KEY, data BLOB NOT NULL)');
      sqlite.exec(`
        WITH RECURSIVE cnt(x) AS (
          SELECT 1
          UNION ALL
          SELECT x + 1 FROM cnt WHERE x < 5000
        )
        INSERT INTO filler (data) SELECT randomblob(4096) FROM cnt
      `);
      sqlite.close();
      openDbs.pop();

      let ticks = 0;
      let active = true;
      const pump = (): void => {
        if (!active) return;
        ticks += 1;
        setImmediate(pump);
      };
      setImmediate(pump);

      try {
        const result = await runBackupInWorker({ dbPath, dir, keep: 7, now: Date.now() });
        expect(result.bytes).toBeGreaterThan(15 * 1024 * 1024);
      } finally {
        active = false;
      }

      expect(ticks).toBeGreaterThan(10);
    });
  });

  describe('startBackups schedule', () => {
    it('runs after 60 s and then every 24 h, unrefs both timers, and stops cleanly', async () => {
      vi.useFakeTimers();
      const timeoutSpy = vi.spyOn(globalThis, 'setTimeout');
      const intervalSpy = vi.spyOn(globalThis, 'setInterval');

      const dbPath = join(root, 'castiron.sqlite');
      const dir = join(root, 'backups');
      const logs: LogEntry[] = [];
      const calls: BackupJob[] = [];
      let clock = Date.UTC(2026, 11, 6, 0, 0, 0);

      const handle = startBackups({
        dbPath,
        dir,
        keep: 7,
        log: (entry) => logs.push(entry),
        now: () => clock,
        run: (job) => {
          calls.push(job);
          return Promise.resolve({
            file: backupFileName(job.now),
            bytes: 1024,
            ms: 12,
            deleted: 0,
          });
        },
      });

      expect(logs).toEqual([{ level: 'info', event: 'backups_scheduled', dir, keep: 7 }]);
      expect(timeoutSpy).toHaveBeenCalledTimes(1);
      expect((timeoutSpy.mock.results[0]?.value as NodeJS.Timeout).hasRef()).toBe(false);

      await vi.advanceTimersByTimeAsync(59_999);
      expect(calls).toHaveLength(0);

      await vi.advanceTimersByTimeAsync(1);
      expect(calls).toEqual([{ dbPath, dir, keep: 7, now: clock }]);
      expect(intervalSpy).toHaveBeenCalledTimes(1);
      expect((intervalSpy.mock.results[0]?.value as NodeJS.Timeout).hasRef()).toBe(false);
      expect(logs.at(-1)).toEqual({
        level: 'info',
        event: 'backup_done',
        file: 'castiron-20261206.sqlite',
        bytes: 1024,
        ms: 12,
        deleted: 0,
      });

      clock += DAY;
      await vi.advanceTimersByTimeAsync(DAY - 1);
      expect(calls).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(calls).toHaveLength(2);
      expect(calls[1]?.now).toBe(clock);

      handle.stop();
      await vi.advanceTimersByTimeAsync(DAY * 3);
      expect(calls).toHaveLength(2);
    });

    it('logs safe backup_failed keys on rejection and synchronous throw, then runs again', async () => {
      vi.useFakeTimers();
      const dbPath = join(root, 'secret-db-path', 'castiron.sqlite');
      const dir = join(root, 'secret-backup-dir');
      const logs: LogEntry[] = [];
      let attempt = 0;

      const handle = startBackups({
        dbPath,
        dir,
        keep: 7,
        log: (entry) => logs.push(entry),
        run: () => {
          attempt += 1;
          if (attempt === 1) {
            return Promise.reject(new Error(`cannot open ${dbPath} or ${dir}`));
          }
          if (attempt === 2) {
            throw new TypeError(`sync boom in ${dbPath} and ${dir}`);
          }
          return Promise.resolve({
            file: 'castiron-20261208.sqlite',
            bytes: 2048,
            ms: 5,
            deleted: 0,
          });
        },
      });

      await vi.advanceTimersByTimeAsync(60_000);
      await vi.advanceTimersByTimeAsync(DAY);
      await vi.advanceTimersByTimeAsync(DAY);
      handle.stop();

      const failures = logs.filter((entry) => entry.event === 'backup_failed');
      expect(failures).toHaveLength(2);
      for (const entry of failures) {
        expect(Object.keys(entry).sort()).toEqual(
          ['level', 'event', 'stage', 'name', 'code', 'errcode', 'errstr'].sort(),
        );
      }
      expectNoSecretsInLogs(failures, [dbPath, dir]);
      expect(logs.some((entry) => entry.event === 'backup_done')).toBe(true);
    });

    it('skips a tick while a previous run is still unsettled', async () => {
      vi.useFakeTimers();
      const logs: LogEntry[] = [];
      let resolveFirst: ((value: BackupResult) => void) | undefined;
      let calls = 0;

      const handle = startBackups({
        dbPath: join(root, 'castiron.sqlite'),
        dir: join(root, 'backups'),
        keep: 7,
        log: (entry) => logs.push(entry),
        run: () => {
          calls += 1;
          return new Promise<BackupResult>((resolvePromise) => {
            resolveFirst = resolvePromise;
          });
        },
      });

      await vi.advanceTimersByTimeAsync(60_000);
      expect(calls).toBe(1);

      await vi.advanceTimersByTimeAsync(DAY);
      expect(calls).toBe(1);
      expect(logs).toContainEqual({
        level: 'warn',
        event: 'backup_skipped',
        reason: 'running',
      });

      resolveFirst?.({ file: 'castiron-20261206.sqlite', bytes: 512, ms: 4, deleted: 0 });
      await Promise.resolve();
      await vi.advanceTimersByTimeAsync(DAY);
      expect(calls).toBe(2);
      handle.stop();
    });

    it('handles non-Error thrown values in failureFrom', () => {
      expect(failureFrom('unknown', 'plain string')).toEqual({
        stage: 'unknown',
        name: 'unknown',
        code: null,
        errcode: null,
        errstr: null,
      });
    });
  });
});
