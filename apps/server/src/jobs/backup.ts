import { randomBytes } from 'node:crypto';
import {
  chmodSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Worker } from 'node:worker_threads';
import type { BackupSettings } from '../config.ts';
import type { Logger } from '../log.ts';

/** Matches a completed nightly backup copy (`castiron-YYYYMMDD.sqlite`), capturing the UTC date. */
export const BACKUP_FILE_PATTERN = /^castiron-(\d{8})\.sqlite$/;

/** Matches a temporary backup file or its SQLite rollback journal written before verification and rename. */
export const BACKUP_TEMP_PATTERN = /^castiron-\d{8}-\d+-[0-9a-f]{8}\.tmp(-journal)?$/;

/** Outcome of resolving the Node backup configuration for a database path. */
export type BackupPlan =
  | { readonly kind: 'off'; readonly reason: 'no_file' | 'keep_0' }
  | { readonly kind: 'invalid'; readonly problem: string }
  | { readonly kind: 'on'; readonly dir: string; readonly keep: number };

/** Step at which a backup attempt can fail. */
export type BackupStage =
  'mkdir' | 'open' | 'copy' | 'verify' | 'rename' | 'prune' | 'worker' | 'unknown';

/** Parameters for a single backup run. */
export interface BackupJob {
  readonly dbPath: string;
  readonly dir: string;
  readonly keep: number;
  readonly now: number;
}

/** Metrics returned by a completed backup run. */
export interface BackupResult {
  readonly file: string;
  readonly bytes: number;
  readonly ms: number;
  readonly deleted: number;
}

/** Safe, path-free failure details suitable for structured logging and cross-thread transfer. */
export interface BackupFailure {
  readonly stage: BackupStage;
  readonly name: string;
  readonly code: string | null;
  readonly errcode: number | null;
  readonly errstr: string | null;
}

/** Message posted from the backup worker thread to its parent. */
export type BackupReply =
  | { readonly type: 'castiron-backup'; readonly ok: true; readonly result: BackupResult }
  | { readonly type: 'castiron-backup'; readonly ok: false; readonly failure: BackupFailure };

/** Options for {@link startBackups}. */
export interface BackupScheduleOptions {
  readonly dbPath: string;
  readonly dir: string;
  readonly keep: number;
  readonly log: Logger;
  readonly run?: (job: BackupJob) => Promise<BackupResult>;
  readonly now?: () => number;
  readonly firstDelayMs?: number;
  readonly intervalMs?: number;
}

/** Error thrown when a backup fails; its message never includes paths or original error text. */
export class BackupFailedError extends Error {
  readonly failure: BackupFailure;

  constructor(failure: BackupFailure) {
    super(`Backup failed at stage ${failure.stage}`);
    this.name = 'BackupFailedError';
    this.failure = failure;
  }
}

const SAME_DIR_PROBLEM =
  'BACKUP_DIR must not be the database\'s own folder; use a subfolder (the default is "backups")';
const STALE_TEMP_MS = 60 * 60 * 1000;
const FIRST_DELAY_MS = 60_000;
const INTERVAL_MS = 86_400_000;
const DEFAULT_WORKER_SCRIPT = new URL('./backup-worker.ts', import.meta.url);
const BACKUP_STAGES: ReadonlySet<string> = new Set<BackupStage>([
  'mkdir',
  'open',
  'copy',
  'verify',
  'rename',
  'prune',
  'worker',
  'unknown',
]);

/** Default SQLite path for the Node entry when `DB_PATH` is unset (`apps/server/data/castiron.sqlite`). */
export function nodeDbPath(env: Readonly<Record<string, string | undefined>>): string {
  return env['DB_PATH'] ?? resolve(import.meta.dirname, '../../data/castiron.sqlite');
}

function sameDir(a: string, b: string): boolean {
  if (process.platform === 'win32' || process.platform === 'darwin') {
    return a.toLowerCase() === b.toLowerCase();
  }
  return a === b;
}

/** Resolves whether backups are enabled, disabled, or misconfigured for `dbPath` and `settings`. */
export function planBackups(dbPath: string, settings: BackupSettings): BackupPlan {
  if (dbPath === ':memory:' || dbPath === '') {
    return { kind: 'off', reason: 'no_file' };
  }
  if (settings.keep <= 0) {
    return { kind: 'off', reason: 'keep_0' };
  }
  const dbDir = dirname(resolve(dbPath));
  const dir = settings.dir !== undefined ? resolve(settings.dir) : join(dbDir, 'backups');
  if (sameDir(dir, dbDir)) {
    return { kind: 'invalid', problem: SAME_DIR_PROBLEM };
  }
  return { kind: 'on', dir, keep: settings.keep };
}

function utcDateStamp(now: number): string {
  const date = new Date(now);
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}${month}${day}`;
}

/** Backup file name (`castiron-YYYYMMDD.sqlite`) using the UTC date of `now`. */
export function backupFileName(now: number): string {
  return `castiron-${utcDateStamp(now)}.sqlite`;
}

/** Extracts a safe, path-free {@link BackupFailure} from any thrown value. */
export function failureFrom(stage: BackupStage, error: unknown): BackupFailure {
  if (error instanceof BackupFailedError) return error.failure;
  const name = error instanceof Error ? error.name : 'unknown';
  const record =
    typeof error === 'object' && error !== null
      ? (error as Readonly<Record<string, unknown>>)
      : null;
  const code = record !== null && typeof record['code'] === 'string' ? record['code'] : null;
  const errcodeRaw = record?.['errcode'];
  const errcode = typeof errcodeRaw === 'number' && Number.isFinite(errcodeRaw) ? errcodeRaw : null;
  const errstr = record !== null && typeof record['errstr'] === 'string' ? record['errstr'] : null;
  return { stage, name, code, errcode, errstr };
}

function sweepStaleTemps(dir: string, now: number): void {
  try {
    const cutoff = now - STALE_TEMP_MS;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isFile() || !BACKUP_TEMP_PATTERN.test(entry.name)) continue;
      const fullPath = join(dir, entry.name);
      try {
        if (statSync(fullPath).mtimeMs < cutoff) {
          rmSync(fullPath, { force: true });
        }
      } catch {
        // Ignore stat/removal races on stale temporary files.
      }
    }
  } catch {
    // Sweeping temporary files is best-effort and never fails the run.
  }
}

/** Internal test hooks for {@link runBackup}; omitted in production. */
export interface BackupHooks {
  /** Runs after `VACUUM INTO` and `chmodSync`, immediately before `PRAGMA quick_check`. */
  readonly beforeVerify?: (tmpPath: string) => void;
}

/**
 * Runs one synchronous SQLite backup: creates the directory, sweeps stale temporary files, copies with
 * `VACUUM INTO` into a private temporary file, verifies with `PRAGMA quick_check`, atomically renames into
 * place, and prunes older copies beyond `job.keep`.
 */
export function runBackup(job: BackupJob, hooks?: BackupHooks): BackupResult {
  const started = performance.now();

  try {
    mkdirSync(job.dir, { recursive: true, mode: 0o700 });
  } catch (error) {
    throw new BackupFailedError(failureFrom('mkdir', error));
  }

  sweepStaleTemps(job.dir, job.now);

  const stamp = utcDateStamp(job.now);
  const file = `castiron-${stamp}.sqlite`;
  const tmp = join(
    job.dir,
    `castiron-${stamp}-${String(process.pid)}-${randomBytes(4).toString('hex')}.tmp`,
  );
  const finalPath = join(job.dir, file);
  let bytes: number;

  let stage: BackupStage = 'open';
  try {
    const source = new DatabaseSync(job.dbPath, { readOnly: true, timeout: 5000 });
    try {
      stage = 'copy';
      writeFileSync(tmp, '', { mode: 0o600, flag: 'wx' });
      source.prepare('VACUUM INTO ?').run(tmp);
    } finally {
      source.close();
    }
    chmodSync(tmp, 0o600);

    stage = 'verify';
    hooks?.beforeVerify?.(tmp);
    const checkDb = new DatabaseSync(tmp, { readOnly: true });
    try {
      const rows = checkDb.prepare('PRAGMA quick_check').all() as Record<string, unknown>[];
      const firstRow = rows[0];
      const checkValue =
        rows.length === 1 && firstRow !== undefined ? firstRow['quick_check'] : null;
      if (checkValue !== 'ok') {
        throw new Error('quick_check failed');
      }
    } finally {
      checkDb.close();
    }
    bytes = statSync(tmp).size;

    stage = 'rename';
    renameSync(tmp, finalPath);
  } catch (error) {
    for (const fileToRemove of [tmp, `${tmp}-journal`]) {
      try {
        rmSync(fileToRemove, { force: true });
      } catch {
        // Ignore cleanup errors so the original stage failure is preserved.
      }
    }
    throw new BackupFailedError(failureFrom(stage, error));
  }

  let deleted = 0;
  try {
    const candidates = readdirSync(job.dir, { withFileTypes: true })
      .filter(
        (entry) => entry.isFile() && BACKUP_FILE_PATTERN.test(entry.name) && entry.name !== file,
      )
      .map((entry) => entry.name)
      .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));
    const toKeep = Math.max(0, job.keep - 1);
    for (const name of candidates.slice(toKeep)) {
      rmSync(join(job.dir, name), { force: true });
      deleted += 1;
    }
  } catch (error) {
    throw new BackupFailedError(failureFrom('prune', error));
  }

  return { file, bytes, ms: Math.max(0, Math.round(performance.now() - started)), deleted };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

/** Validates a worker message as a {@link BackupReply}, returning `null` for unrelated or malformed messages. */
export function parseBackupReply(message: unknown): BackupReply | null {
  if (!isRecord(message) || message['type'] !== 'castiron-backup') return null;
  if (message['ok'] === true) {
    const result = message['result'];
    if (!isRecord(result)) return null;
    const { file, bytes, ms, deleted } = result;
    if (
      typeof file !== 'string' ||
      file === '' ||
      !isNonNegativeInt(bytes) ||
      !isNonNegativeInt(ms) ||
      !isNonNegativeInt(deleted)
    ) {
      return null;
    }
    return { type: 'castiron-backup', ok: true, result: { file, bytes, ms, deleted } };
  }
  if (message['ok'] === false) {
    const failure = message['failure'];
    if (!isRecord(failure)) return null;
    const { stage, name, code, errcode, errstr } = failure;
    if (
      typeof stage !== 'string' ||
      !BACKUP_STAGES.has(stage) ||
      typeof name !== 'string' ||
      (code !== null && typeof code !== 'string') ||
      (errcode !== null && (typeof errcode !== 'number' || !Number.isFinite(errcode))) ||
      (errstr !== null && typeof errstr !== 'string')
    ) {
      return null;
    }
    return {
      type: 'castiron-backup',
      ok: false,
      failure: {
        stage: stage as BackupStage,
        name,
        code,
        errcode,
        errstr,
      },
    };
  }
  return null;
}

/** Runs {@link runBackup} on a dedicated `worker_threads` worker so the event loop stays responsive. */
export function runBackupInWorker(
  job: BackupJob,
  script: URL = DEFAULT_WORKER_SCRIPT,
): Promise<BackupResult> {
  return new Promise<BackupResult>((resolvePromise, rejectPromise) => {
    let settled = false;
    const finish = (
      outcome: { ok: true; result: BackupResult } | { ok: false; failure: BackupFailure },
    ) => {
      if (settled) return;
      settled = true;
      if (outcome.ok) resolvePromise(outcome.result);
      else rejectPromise(new BackupFailedError(outcome.failure));
    };

    let worker: Worker;
    try {
      worker = new Worker(script, { workerData: job });
    } catch (error) {
      finish({ ok: false, failure: failureFrom('worker', error) });
      return;
    }

    worker.on('message', (message: unknown) => {
      const reply = parseBackupReply(message);
      if (reply === null) return;
      if (reply.ok) finish({ ok: true, result: reply.result });
      else finish({ ok: false, failure: reply.failure });
    });

    worker.on('error', (error: unknown) => {
      finish({ ok: false, failure: failureFrom('worker', error) });
    });

    worker.on('exit', (code: number) => {
      finish({
        ok: false,
        failure: {
          stage: 'worker',
          name: 'WorkerExit',
          code: String(code),
          errcode: null,
          errstr: null,
        },
      });
    });
  });
}

/**
 * Schedules automatic backups: the first after `firstDelayMs` (default 60 s), then every `intervalMs`
 * (default 24 h). Both timers are `unref()`ed so backups never keep the process alive.
 */
export function startBackups(options: BackupScheduleOptions): { stop(): void } {
  const {
    dbPath,
    dir,
    keep,
    log,
    run = runBackupInWorker,
    now = Date.now,
    firstDelayMs = FIRST_DELAY_MS,
    intervalMs = INTERVAL_MS,
  } = options;

  let running = false;
  let stopped = false;
  let interval: ReturnType<typeof setInterval> | undefined;

  const logFailure = (error: unknown): void => {
    const failure = failureFrom('unknown', error);
    log({
      level: 'error',
      event: 'backup_failed',
      stage: failure.stage,
      name: failure.name,
      code: failure.code,
      errcode: failure.errcode,
      errstr: failure.errstr,
    });
  };

  const tick = (): void => {
    if (stopped) return;
    if (running) {
      log({ level: 'warn', event: 'backup_skipped', reason: 'running' });
      return;
    }
    running = true;
    let pending: Promise<BackupResult>;
    try {
      pending = run({ dbPath, dir, keep, now: now() });
    } catch (error) {
      running = false;
      logFailure(error);
      return;
    }
    pending.then(
      (result) => {
        running = false;
        log({
          level: 'info',
          event: 'backup_done',
          file: result.file,
          bytes: result.bytes,
          ms: result.ms,
          deleted: result.deleted,
        });
      },
      (error: unknown) => {
        running = false;
        logFailure(error);
      },
    );
  };

  log({ level: 'info', event: 'backups_scheduled', dir, keep });

  const first = setTimeout(() => {
    if (stopped) return;
    interval = setInterval(tick, intervalMs);
    interval.unref();
    tick();
  }, firstDelayMs);
  first.unref();

  return {
    stop(): void {
      stopped = true;
      clearTimeout(first);
      if (interval !== undefined) {
        clearInterval(interval);
        interval = undefined;
      }
    },
  };
}
