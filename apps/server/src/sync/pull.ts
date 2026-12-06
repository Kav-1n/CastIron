import { LIMITS, PullQuery, type PullResponse, type ServerChange } from '@castiron/core/sync';
import { ApiError } from '../errors.ts';
import type { Db } from '../db/types.ts';

/** §9.4 as written: `LIMIT 501` is `LIMITS.pullLimit + 1`, one extra row that tells whether more exist. */
export const PULL_ROWS = `SELECT id, seq, deleted, blob FROM records
WHERE user_id = ?1 AND seq > ?2 ORDER BY seq LIMIT 501`;

interface Row {
  id: string;
  seq: number;
  deleted: number;
  blob: string;
}

/**
 * One pull page (ARCHITECTURE §9.4): at most 500 rows and 2 MiB of blob text, but always at least one row if
 * any exist. `nextSeq` is the last returned seq, or `since` when the page is empty.
 */
export async function pull(db: Db, userId: string, query: unknown): Promise<PullResponse> {
  const parsed = PullQuery.safeParse(query);
  if (!parsed.success) {
    throw new ApiError('bad_request', parsed.error.issues[0]?.message ?? 'Invalid pull query');
  }
  const { since } = parsed.data;

  const user = await db.first<{ min_valid_seq: number }>(
    'SELECT min_valid_seq FROM users WHERE id = ?1',
    [userId],
  );
  if (user === null) throw new ApiError('unauthorized', 'Unknown user');
  if (since > 0 && since < user.min_valid_seq) {
    throw new ApiError('gone', 'The cursor predates purged or reset data; resync from 0', {
      extra: { minValidSeq: user.min_valid_seq },
    });
  }

  const rows = await db.all<Row>(PULL_ROWS, [userId, since]);
  const changes: ServerChange[] = [];
  let bytes = 0;
  for (const row of rows) {
    if (changes.length === LIMITS.pullLimit) break;
    if (changes.length > 0 && bytes + row.blob.length > LIMITS.pullPageBytes) break;
    bytes += row.blob.length;
    changes.push({ id: row.id, seq: row.seq, deleted: row.deleted === 1, blob: row.blob });
  }
  return {
    changes,
    nextSeq: changes.at(-1)?.seq ?? since,
    hasMore: changes.length < rows.length,
  };
}
