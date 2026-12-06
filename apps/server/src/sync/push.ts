import {
  PushRequest,
  pushLimitError,
  type PushResult,
  type PushResponse,
} from '@castiron/core/sync';
import { ApiError } from '../errors.ts';
import { base64urlDecode, base64urlEncode, sha256, utf8 } from '../auth/crypto.ts';
import type { Db, Statement } from '../db/types.ts';

/**
 * The push algorithm of ARCHITECTURE §9.3. The SQL below is the §9.3 SQL as written, with numbered parameters
 * (D1 has no named parameters):
 *
 * S0  ?1 user · ?2 n · ?3 meta · ?4 now
 * Si  ?1 user · ?2 id · ?3 k · ?4 deleted · ?5 blob · ?6 size · ?7 now · ?8 base
 * Last ?1 user · ?2 batchId · ?3 hash · ?4 n · ?5 now
 */

export const S0_RESERVE = `UPDATE users SET
  seq = seq + ?2,
  bytes_used = bytes_used + COALESCE((
    SELECT SUM(json_extract(c.value, '$[2]') - COALESCE(r.size, 0))
    FROM json_each(?3) c
    LEFT JOIN records r ON r.user_id = ?1 AND r.id = json_extract(c.value, '$[0]')
    WHERE (json_extract(c.value, '$[1]') = 0 AND r.id IS NULL)
       OR (json_extract(c.value, '$[1]') > 0 AND r.seq = json_extract(c.value, '$[1]'))
  ), 0),
  updated_at = ?4
WHERE id = ?1
RETURNING seq`;

export const SI_UPSERT = `INSERT INTO records (user_id, id, seq, deleted, blob, size, updated_at)
SELECT ?1, ?2, (SELECT seq FROM users WHERE id = ?1) - ?3, ?4, ?5, ?6, ?7
WHERE ?8 = 0 OR EXISTS (SELECT 1 FROM records WHERE user_id = ?1 AND id = ?2 AND seq = ?8)
ON CONFLICT (user_id, id) DO UPDATE SET
  seq = excluded.seq, deleted = excluded.deleted, blob = excluded.blob,
  size = excluded.size, updated_at = excluded.updated_at
WHERE records.seq = ?8`;

export const LAST_RECORD_BATCH = `INSERT INTO push_batches (user_id, batch_id, request_hash, result, created_at)
SELECT ?1, ?2, ?3,
  json_object('hi', u.seq, 'n', ?4, 'applied',
    (SELECT json_group_array(json_array(r.id, r.seq)) FROM records r
     WHERE r.user_id = ?1 AND r.seq > u.seq - ?4 AND r.seq <= u.seq)),
  ?5
FROM users u WHERE u.id = ?1`;

/** The bytes the batch would add: the S0 subquery on its own, for the soft-quota check before the batch. */
export const QUOTA_DELTA = `SELECT COALESCE(SUM(json_extract(c.value, '$[2]') - COALESCE(r.size, 0)), 0) AS delta
FROM json_each(?2) c
LEFT JOIN records r ON r.user_id = ?1 AND r.id = json_extract(c.value, '$[0]')
WHERE (json_extract(c.value, '$[1]') = 0 AND r.id IS NULL)
   OR (json_extract(c.value, '$[1]') > 0 AND r.seq = json_extract(c.value, '$[1]'))`;

export const CURRENT_ROWS = `SELECT id, seq, deleted, blob FROM records
WHERE user_id = ?1 AND id IN (SELECT value FROM json_each(?2))`;

interface CurrentRow {
  id: string;
  seq: number;
  deleted: number;
  blob: string;
}

interface StoredResult {
  hi: number;
  n: number;
  applied: [string, number][];
}

/** SHA-256 of the canonical request (fixed key order, only the protocol fields) as base64url. */
export async function requestHash(body: PushRequest): Promise<string> {
  const canonical = JSON.stringify({
    batchId: body.batchId,
    dekGen: body.dekGen,
    changes: body.changes.map((c) => ({
      id: c.id,
      baseSeq: c.baseSeq,
      deleted: c.deleted,
      blob: c.blob,
    })),
  });
  return base64urlEncode(await sha256(utf8(canonical)));
}

/**
 * The key generation in a blob header (ADR-0005 §6: `0x01 ‖ dekGen uint32 BE ‖ …`), or `null` if the first
 * byte isn't format version 1.
 */
export function blobDekGen(blob: string): number | null {
  const head = base64urlDecode(blob.slice(0, 8));
  if (head === null || head.length < 5 || head[0] !== 0x01) return null;
  return new DataView(head.buffer, head.byteOffset, head.byteLength).getUint32(1);
}

/**
 * `applied` comes from `json_group_array` inside a subquery. SQLite only keeps the JSON subtype in some
 * versions, so it may arrive as an array or as JSON text; accept both.
 */
function parseStored(text: string): StoredResult {
  const raw = JSON.parse(text) as { hi: number; n: number; applied: unknown };
  const applied =
    typeof raw.applied === 'string' ? (JSON.parse(raw.applied) as unknown) : raw.applied;
  return { hi: raw.hi, n: raw.n, applied: applied as [string, number][] };
}

async function readCurrent(
  db: Db,
  userId: string,
  ids: string[],
): Promise<Map<string, CurrentRow>> {
  if (ids.length === 0) return new Map();
  const rows = await db.all<CurrentRow>(CURRENT_ROWS, [userId, JSON.stringify(ids)]);
  return new Map(rows.map((row) => [row.id, row]));
}

/** Builds results in request order: `applied` ids are `ok`, the rest are conflicts with the current row. */
async function buildResults(
  db: Db,
  userId: string,
  body: PushRequest,
  applied: Map<string, number>,
): Promise<PushResponse> {
  const conflicts = body.changes.filter((c) => !applied.has(c.id)).map((c) => c.id);
  const current = await readCurrent(db, userId, conflicts);
  const results: PushResult[] = body.changes.map((change) => {
    const seq = applied.get(change.id);
    if (seq !== undefined) return { id: change.id, status: 'ok', seq };
    const row = current.get(change.id);
    return {
      id: change.id,
      status: 'conflict',
      current: row ? { seq: row.seq, deleted: row.deleted === 1, blob: row.blob } : null,
    };
  });
  return { results };
}

async function replay(
  db: Db,
  userId: string,
  body: PushRequest,
  hash: string,
): Promise<PushResponse | null> {
  const known = await db.first<{ request_hash: string; result: string }>(
    'SELECT request_hash, result FROM push_batches WHERE user_id = ?1 AND batch_id = ?2',
    [userId, body.batchId],
  );
  if (known === null) return null;
  if (known.request_hash !== hash) {
    throw new ApiError('batch_id_reused', 'This batchId was used for a different request');
  }
  const stored = parseStored(known.result);
  return buildResults(db, userId, body, new Map(stored.applied));
}

const isDuplicateBatch = (error: unknown): boolean =>
  error instanceof Error && error.message.includes('UNIQUE constraint failed: push_batches');

export interface PushContext {
  db: Db;
  userId: string;
  quotaBytes: number;
  now: number;
}

/** Validates and applies one push. `raw` is the parsed JSON body. */
export async function push(ctx: PushContext, raw: unknown): Promise<PushResponse> {
  const parsed = PushRequest.safeParse(raw);
  if (!parsed.success) {
    throw new ApiError('bad_request', parsed.error.issues[0]?.message ?? 'Invalid push');
  }
  const body = parsed.data;
  const tooLarge = pushLimitError(body);
  if (tooLarge !== null) throw new ApiError('payload_too_large', tooLarge);

  const { db, userId, now } = ctx;
  const hash = await requestHash(body);

  // 1. Idempotent replay.
  const replayed = await replay(db, userId, body, hash);
  if (replayed !== null) return replayed;

  // 2. Key generation and soft quota.
  const user = await db.first<{ dek_gen: number; bytes_used: number }>(
    'SELECT dek_gen, bytes_used FROM users WHERE id = ?1',
    [userId],
  );
  if (user === null) throw new ApiError('unauthorized', 'Unknown user');
  if (
    body.dekGen !== user.dek_gen ||
    body.changes.some((c) => blobDekGen(c.blob) !== user.dek_gen)
  ) {
    throw new ApiError('stale_key', 'The account key generation has changed');
  }
  const n = body.changes.length;
  const meta = JSON.stringify(body.changes.map((c) => [c.id, c.baseSeq, c.blob.length]));
  if (user.bytes_used > ctx.quotaBytes) {
    const delta = await db.first<{ delta: number }>(QUOTA_DELTA, [userId, meta]);
    if ((delta?.delta ?? 0) > 0) {
      throw new ApiError('quota_exceeded', 'Sync storage is full');
    }
  }

  // 3. One atomic batch.
  const statements: Statement[] = [
    { sql: S0_RESERVE, params: [userId, n, meta, now] },
    ...body.changes.map((c, i) => ({
      sql: SI_UPSERT,
      params: [userId, c.id, n - 1 - i, c.deleted ? 1 : 0, c.blob, c.blob.length, now, c.baseSeq],
    })),
    { sql: LAST_RECORD_BATCH, params: [userId, body.batchId, hash, n, now] },
  ];
  let results;
  try {
    results = await db.batch(statements);
  } catch (error) {
    // The same batch arrived twice at once: this copy rolled back; answer as a replay of the other.
    if (isDuplicateBatch(error)) {
      const again = await replay(db, userId, body, hash);
      if (again !== null) return again;
    }
    throw error;
  }

  const hi = (results[0]?.rows[0] as { seq: number } | undefined)?.seq;
  if (hi === undefined) throw new Error('push: S0 returned no row');
  const applied = new Map<string, number>();
  body.changes.forEach((c, i) => {
    if ((results[i + 1]?.changes ?? 0) > 0) applied.set(c.id, hi - (n - 1 - i));
  });
  return buildResults(db, userId, body, applied);
}
