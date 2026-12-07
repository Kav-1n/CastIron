import { pathToFileURL } from 'node:url';
import { ConfigError, loadBackupSettings, type BackupSettings } from '../src/config.ts';
import { failureFrom, nodeDbPath, planBackups, runBackup } from '../src/jobs/backup.ts';
import { consoleLogger, type Logger } from '../src/log.ts';

/** Usage line printed to stderr when `scripts/backup.ts` is invoked with arguments. */
export const BACKUP_USAGE =
  'Usage: npm run backup -w @castiron/server (settings come from DB_PATH, BACKUP_DIR and BACKUP_KEEP)';

/**
 * Runs an on-demand SQLite backup using only `DB_PATH`, `BACKUP_DIR` and `BACKUP_KEEP`.
 * Returns the process exit code: `0` on success, `1` when backups are off, misconfigured or fail,
 * and `2` when any CLI argument is passed.
 */
export function runBackupCli(
  env: Readonly<Record<string, string | undefined>>,
  log: Logger,
  argv: readonly string[] = [],
): number {
  if (argv.length > 0) {
    console.error(BACKUP_USAGE);
    return 2;
  }

  let settings: BackupSettings;
  try {
    settings = loadBackupSettings(env);
  } catch (error) {
    if (error instanceof ConfigError) {
      log({ level: 'error', event: 'backup_config_invalid', problems: error.problems.join('; ') });
      return 1;
    }
    throw error;
  }

  const dbPath = nodeDbPath(env);
  const plan = planBackups(dbPath, settings);
  if (plan.kind === 'off') {
    log({ level: 'warn', event: 'backups_off', reason: plan.reason });
    return 1;
  }
  if (plan.kind === 'invalid') {
    log({ level: 'error', event: 'backup_config_invalid', problems: plan.problem });
    return 1;
  }

  try {
    const result = runBackup({ dbPath, dir: plan.dir, keep: plan.keep, now: Date.now() });
    log({
      level: 'info',
      event: 'backup_done',
      file: result.file,
      bytes: result.bytes,
      ms: result.ms,
      deleted: result.deleted,
    });
    return 0;
  } catch (error) {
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
    return 1;
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = runBackupCli(process.env, consoleLogger, process.argv.slice(2));
}
