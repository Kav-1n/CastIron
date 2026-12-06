import { LIMITS, PullQuery, type PullResponse, type ServerChange } from '@castiron/core/sync';
import { ApiError, unauthorized } from '../errors.ts';
import { parseWith } from '../http.ts';
import type { Db } from '../db/types.ts';
import { sessionValid } from './push.ts';

/**
 * The account values a page is read against, from the same snapshot as the page, while the pulling session
 * `?2` is valid at `?3` (fix round 2 M1): no row means `401`.
 */
export const PULL_USER = `SELECT seq, min_valid_seq, dek_gen FROM users WHERE id = ?1 AND ${sessionValid('?2', '?3')}`;

/**
 * One pull page (§9.4, B3 review F1/F5). `?1` user · `?2` since · `?3` 1 for `mode=full`, else 0 ·
 * `?4` session · `?5` now: the page is read only while the session is valid, like {@link PULL_USER}.
 *
 * - `head` reads at most `pullLimit + 1` rows' ids, seqs and sizes; no blobs. It returns nothing when the
 *   request will be a `410` (cursor ahead of the account, or purged without full mode), so a doomed request
 *   never loads a page.
 * - `ranked` numbers them and sums their sizes in seq order.
 * - Only rows inside the page (always the first; then up to `pullLimit` rows within `pullPageBytes`) are joined
 *   back to `records` for their blobs, so the adapter never holds more than one page of blob text.
 * - `total` is the number of `head` rows; `hasMore` is `total > rows returned`.
 */
export const PULL_ROWS = `WITH head AS (
  SELECT id, seq, size FROM records
  WHERE user_id = ?1 AND seq > ?2
    AND ?2 <= (SELECT seq FROM users WHERE id = ?1)
    AND (?3 = 1 OR ?2 = 0 OR ?2 >= (SELECT min_valid_seq FROM users WHERE id = ?1))
    AND ${sessionValid('?4', '?5')}
  ORDER BY seq LIMIT ${String(LIMITS.pullLimit + 1)}
),
ranked AS (
  SELECT id, seq,
    ROW_NUMBER() OVER (ORDER BY seq) AS rn,
    SUM(size) OVER (ORDER BY seq ROWS UNBOUNDED PRECEDING) AS running
  FROM head
)
SELECT k.id, k.seq, r.deleted, r.blob, (SELECT COUNT(*) FROM ranked) AS total
FROM ranked k JOIN records r ON r.user_id = ?1 AND r.id = k.id
WHERE k.rn = 1 OR (k.rn <= ${String(LIMITS.pullLimit)} AND k.running <= ${String(LIMITS.pullPageBytes)})
ORDER BY k.seq`;

interface UserRow {
  seq: number;
  min_valid_seq: number;
  dek_gen: number;
}

interface Row {
  id: string;
  seq: number;
  deleted: number;
  blob: string;
  total: number;
}

/**
 * `GET /api/sync/pull?since=<seq>[&mode=full]` (ARCHITECTURE §9.4 with the B3 review amendments).
 *
 * - `since > users.seq` is `410 {reason: 'cursorAhead'}` in both modes: the cursor came from another account
 *   state (e.g. a restored backup), and nothing the server has can continue it.
 * - Without `mode=full`, `0 < since < min_valid_seq` is `410 {reason: 'purged'}`. Every page of a full resync
 *   sends `mode=full`, so a purge or reset committed between its pages does not break it.
 * - `nextSeq` is the last returned seq while `hasMore`; on the last page it is the account's high-water mark
 *   `max(last seq or since, users.seq)`, so the next incremental pull starts past anything purged.
 */
export interface PullContext {
  db: Db;
  userId: string;
  /** The pulling session; the batch reads nothing unless it is still valid. */
  sessionId: string;
  /** The clock (epoch ms), read immediately before the batch (M1). */
  now: () => number;
}

export async function pull(ctx: PullContext, query: unknown): Promise<PullResponse> {
  const { db, userId, sessionId } = ctx;
  const { since, mode } = parseWith(PullQuery, query);
  const full = mode === 'full';
  const now = ctx.now();
  const [userResult, pageResult] = await db.batch([
    { sql: PULL_USER, params: [userId, sessionId, now] },
    { sql: PULL_ROWS, params: [userId, since, full ? 1 : 0, sessionId, now] },
  ]);
  const user = userResult?.rows[0] as UserRow | undefined;
  if (user === undefined) throw unauthorized();
  if (since > user.seq) {
    throw new ApiError('gone', {
      extra: { minValidSeq: user.min_valid_seq, reason: 'cursorAhead' },
    });
  }
  if (!full && since > 0 && since < user.min_valid_seq) {
    throw new ApiError('gone', { extra: { minValidSeq: user.min_valid_seq, reason: 'purged' } });
  }

  const rows = (pageResult?.rows ?? []) as Row[];
  const changes: ServerChange[] = rows.map((row) => ({
    id: row.id,
    seq: row.seq,
    deleted: row.deleted === 1,
    blob: row.blob,
  }));
  const hasMore = (rows[0]?.total ?? 0) > rows.length;
  const last = changes.at(-1)?.seq ?? since;
  return {
    changes,
    nextSeq: hasMore ? last : Math.max(last, user.seq),
    hasMore,
    dekGen: user.dek_gen,
    minValidSeq: user.min_valid_seq,
  };
}
