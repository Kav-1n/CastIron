import type { Db, Statement } from '../db/types.ts';
import type { Logger } from '../log.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Tombstones older than this are purged (§9.7). */
export const TOMBSTONE_TTL_MS = 90 * DAY_MS;
/** Push batches are kept this long for idempotent replays. */
export const PUSH_BATCH_TTL_MS = 7 * DAY_MS;
export const RATE_LIMIT_TTL_MS = DAY_MS;
/** Per-run ceilings that keep one run inside the platform limits. */
export const MAX_TOMBSTONES_PER_RUN = 20_000;
export const RECHECK_USERS_PER_RUN = 20;
/** Ids per purge statement, and statements per `db.batch()` (one D1 query each). */
const PURGE_CHUNK = 500;
const STATEMENTS_PER_BATCH = 100;

export interface DailyJobResult {
  tombstonesPurged: number;
  usersTouched: number;
  usersRechecked: number;
}

/**
 * The daily maintenance job (ARCHITECTURE §9.7). Workers run it from a Cron Trigger; Node 60 s after start and
 * then every 24 h. Safe to run at any time and more than once.
 */
export async function runDailyJob(db: Db, now: number, log?: Logger): Promise<DailyJobResult> {
  // 1. Purge old tombstones, raising min_valid_seq to the highest purged seq and subtracting their bytes.
  const cutoff = now - TOMBSTONE_TTL_MS;
  const tombstones = await db.all<{ user_id: string; id: string }>(
    `SELECT user_id, id FROM records WHERE deleted = 1 AND updated_at < ?1
     ORDER BY user_id, seq LIMIT ?2`,
    [cutoff, MAX_TOMBSTONES_PER_RUN],
  );
  const byUser = new Map<string, string[]>();
  for (const row of tombstones) {
    const ids = byUser.get(row.user_id) ?? [];
    ids.push(row.id);
    byUser.set(row.user_id, ids);
  }
  const purge: Statement[] = [];
  for (const [userId, ids] of byUser) {
    for (let i = 0; i < ids.length; i += PURGE_CHUNK) {
      const chunk = JSON.stringify(ids.slice(i, i + PURGE_CHUNK));
      // The same row filter in both statements; the UPDATE reads the rows before the DELETE removes them,
      // inside one transaction, so a tombstone revived in between is neither counted nor deleted.
      const match = `FROM records WHERE user_id = ?1 AND deleted = 1 AND updated_at < ?2
        AND id IN (SELECT value FROM json_each(?3))`;
      purge.push(
        {
          sql: `UPDATE users SET
                  min_valid_seq = MAX(min_valid_seq, COALESCE((SELECT MAX(seq) ${match}), 0)),
                  bytes_used = MAX(0, bytes_used - COALESCE((SELECT SUM(size) ${match}), 0))
                WHERE id = ?1`,
          params: [userId, cutoff, chunk],
        },
        { sql: `DELETE ${match}`, params: [userId, cutoff, chunk] },
      );
    }
  }
  let purged = 0;
  for (let i = 0; i < purge.length; i += STATEMENTS_PER_BATCH) {
    const results = await db.batch(purge.slice(i, i + STATEMENTS_PER_BATCH));
    results.forEach((result, j) => {
      if (j % 2 === 1) purged += result.changes;
    });
  }

  // 2. Expired rows.
  await db.batch([
    { sql: 'DELETE FROM push_batches WHERE created_at < ?1', params: [now - PUSH_BATCH_TTL_MS] },
    {
      sql: 'DELETE FROM sessions WHERE expires_at <= ?1 OR absolute_expires_at <= ?1',
      params: [now],
    },
    { sql: 'DELETE FROM recovery_tokens WHERE expires_at <= ?1', params: [now] },
    { sql: 'DELETE FROM rate_limits WHERE window_start < ?1', params: [now - RATE_LIMIT_TTL_MS] },
  ]);

  // 3. Recompute bytes_used exactly for the least recently checked users, to correct drift.
  const rechecked = await db.run(
    `UPDATE users SET
       bytes_used = (SELECT COALESCE(SUM(size), 0) FROM records r WHERE r.user_id = users.id),
       bytes_checked_at = ?1
     WHERE id IN (SELECT id FROM users ORDER BY bytes_checked_at, id LIMIT ?2)`,
    [now, RECHECK_USERS_PER_RUN],
  );

  const result: DailyJobResult = {
    tombstonesPurged: purged,
    usersTouched: byUser.size,
    usersRechecked: rechecked.changes,
  };
  log?.({ level: 'info', event: 'daily_job', ...result });
  return result;
}
