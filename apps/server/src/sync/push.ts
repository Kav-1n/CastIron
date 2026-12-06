import {
  LIMITS,
  PushRequest,
  pushLimitError,
  type PushResult,
  type PushResponse,
} from '@castiron/core/sync';
import { ApiError, unauthorized } from '../errors.ts';
import { parseWith } from '../http.ts';
import { base64urlDecode, base64urlEncode, sha256, utf8 } from '../auth/crypto.ts';
import type { BatchResult, Db, Statement } from '../db/types.ts';
import type { Hooks } from '../context.ts';

/**
 * The push algorithm of ARCHITECTURE §9.3, with the B3 review guards (F3, fix round 2 M1/M2): every statement
 * of every batch applies only while the key generation is still the one the client wrote for (`dekGen`) and
 * the pushing session is still valid at a time read immediately before that batch, so a reset or a revoke
 * that commits after the pre-checks wins and the push writes nothing. Every value of a response comes from a
 * guarded read in the same batch as the authorization. Numbered parameters (D1 has no named parameters):
 *
 * S0   ?1 user · ?2 n · ?3 meta · ?4 now · ?5 gen · ?6 session
 * Si   ?1 user · ?2 id · ?3 k · ?4 deleted · ?5 blob · ?6 size · ?7 now · ?8 base · ?9 gen · ?10 session
 * Last ?1 user · ?2 batchId · ?3 hash · ?4 n · ?5 now · ?6 gen · ?7 session
 */

/** `?S` valid at `?N`: the session row exists, belongs to `?1` and has not expired either way. */
export const sessionValid = (sid: string, now: string): string =>
  `EXISTS (SELECT 1 FROM sessions WHERE id = ${sid} AND user_id = ?1 AND expires_at > ${now} AND absolute_expires_at > ${now})`;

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
WHERE id = ?1 AND dek_gen = ?5 AND ${sessionValid('?6', '?4')}
RETURNING seq`;

export const SI_UPSERT = `INSERT INTO records (user_id, id, seq, deleted, blob, size, updated_at)
SELECT ?1, ?2, (SELECT seq FROM users WHERE id = ?1) - ?3, ?4, ?5, ?6, ?7
WHERE (?8 = 0 OR EXISTS (SELECT 1 FROM records WHERE user_id = ?1 AND id = ?2 AND seq = ?8))
  AND EXISTS (SELECT 1 FROM users WHERE id = ?1 AND dek_gen = ?9)
  AND ${sessionValid('?10', '?7')}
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
FROM users u WHERE u.id = ?1 AND u.dek_gen = ?6 AND ${sessionValid('?7', '?5')}`;

/** The bytes the batch would add: the S0 subquery on its own, for the soft-quota check before the batch. */
export const QUOTA_DELTA = `SELECT COALESCE(SUM(json_extract(c.value, '$[2]') - COALESCE(r.size, 0)), 0) AS delta
FROM json_each(?2) c
LEFT JOIN records r ON r.user_id = ?1 AND r.id = json_extract(c.value, '$[0]')
WHERE (json_extract(c.value, '$[1]') = 0 AND r.id IS NULL)
   OR (json_extract(c.value, '$[1]') > 0 AND r.seq = json_extract(c.value, '$[1]'))`;

/** One row while the key generation `?2` and the session `?3` (valid at `?4`) still hold, else none. */
export const GUARD_PROBE = `SELECT 1 AS ok FROM users WHERE id = ?1 AND dek_gen = ?2 AND ${sessionValid('?3', '?4')}`;

/**
 * The current rows of conflicting ids, in request order (B3 review F5), read only while `guard` holds. `?1`
 * user · `?2` JSON array of the request's ids, in request order; `conflict` keeps the ids that did not apply.
 * A running sum of sizes in request order decides which rows carry their blob: only those within
 * `pullPageBytes`. Later rows come back with `blob = NULL` and become `refetch: true`, so a conflict response
 * never holds more blob text than one pull page, and neither does the adapter. Ids without a row are absent:
 * they are `current: null` whatever the budget (fix round 2 X2), since they carry no blob.
 */
const conflictRows = (conflict: string, guard: string): string => `WITH req AS (
  SELECT CAST(key AS INTEGER) AS pos, value AS id FROM json_each(?2)
),
ranked AS (
  SELECT req.pos, r.id, r.seq, r.deleted,
    SUM(r.size) OVER (ORDER BY req.pos ROWS UNBOUNDED PRECEDING) AS running
  FROM req JOIN records r ON r.user_id = ?1 AND r.id = req.id
  WHERE ${conflict} AND ${guard}
)
SELECT k.id, k.seq, k.deleted,
  CASE WHEN k.running <= ${String(LIMITS.pullPageBytes)} THEN r.blob END AS blob
FROM ranked k JOIN records r ON r.user_id = ?1 AND r.id = k.id
ORDER BY k.pos`;

/**
 * The conflicts of a fresh push, as the last statement of its write batch (M2): the ids whose row this batch
 * did not write. The batch reserved the seqs `(users.seq - n, users.seq]` and only its own upserts take them,
 * so a row at or below `users.seq - n` (or none) is a conflict. `?3` n · `?4` gen · `?5` session · `?6` now.
 */
export const FRESH_CONFLICTS = conflictRows(
  'r.seq <= (SELECT seq FROM users WHERE id = ?1) - ?3',
  `EXISTS (SELECT 1 FROM users WHERE id = ?1 AND dek_gen = ?4) AND ${sessionValid('?5', '?6')}`,
);

/**
 * The conflicts of a replay, in the snapshot batch (M2): the request ids missing from the stored batch's
 * `applied` list, with their rows as they are now. Read only if the stored batch has this request's hash and
 * the key generation and session hold. `?3` batchId · `?4` hash · `?5` gen · `?6` session · `?7` now. The
 * stored `applied` may be an array or JSON text (see {@link parseStored}); `json_each` reads both.
 */
export const REPLAY_CONFLICTS = conflictRows(
  `r.id NOT IN (SELECT json_extract(a.value, '$[0]')
    FROM push_batches b, json_each(json_extract(b.result, '$.applied')) a
    WHERE b.user_id = ?1 AND b.batch_id = ?3)`,
  `EXISTS (SELECT 1 FROM push_batches WHERE user_id = ?1 AND batch_id = ?3 AND request_hash = ?4)
    AND EXISTS (SELECT 1 FROM users WHERE id = ?1 AND dek_gen = ?5) AND ${sessionValid('?6', '?7')}`,
);

/** The replay and pre-check snapshot (F3): one batch, so its answers agree. */
const REPLAY_BATCH =
  'SELECT request_hash, result FROM push_batches WHERE user_id = ?1 AND batch_id = ?2';
const REPLAY_USER = 'SELECT dek_gen, bytes_used FROM users WHERE id = ?1';
const REPLAY_SESSION =
  'SELECT 1 AS ok FROM sessions WHERE id = ?2 AND user_id = ?1 AND expires_at > ?3 AND absolute_expires_at > ?3';

interface ConflictRow {
  id: string;
  seq: number;
  deleted: number;
  blob: string | null;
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

/**
 * Builds results in request order: `applied` ids are `ok`; the rest are conflicts carrying the current row
 * from `rows` while within the page budget, then `refetch: true`, or `current: null` without a row.
 */
function buildResults(
  body: PushRequest,
  applied: Map<string, number>,
  rows: ConflictRow[],
): PushResponse {
  const current = new Map(rows.map((row) => [row.id, row]));
  const results: PushResult[] = body.changes.map((change) => {
    const seq = applied.get(change.id);
    if (seq !== undefined) return { id: change.id, status: 'ok', seq };
    const row = current.get(change.id);
    if (row === undefined) return { id: change.id, status: 'conflict', current: null };
    if (row.blob === null) return { id: change.id, status: 'conflict', refetch: true };
    return {
      id: change.id,
      status: 'conflict',
      current: { seq: row.seq, deleted: row.deleted === 1, blob: row.blob },
    };
  });
  return { results };
}

const rowsOf = (result: BatchResult | undefined): ConflictRow[] =>
  (result?.rows ?? []) as ConflictRow[];

interface Snapshot {
  bytesUsed: number;
  /** The stored result if this batchId was seen before with the same request. */
  replay: PushResponse | null;
}

/**
 * Reads the stored batch, the user's key generation, the session's validity and (for a replay) the current
 * conflict rows in one batch, at a time read just before it, then decides in this order: invalid session →
 * `401`; the batchId used for a different request → `batch_id_reused`; another key generation →
 * `stale_key`; a known batch → its replay.
 *
 * A stored batch always carries the account's current key generation (a reset deletes every stored batch),
 * so the two middle checks only overlap when a replay changes `dekGen`; that is `batch_id_reused` like any
 * other changed field (B3 addendum A7). A replay after a reset finds no stored batch and is `stale_key` (F3).
 * A replay's conflicts carry the rows as they are at replay time, not as they were at the original push.
 */
async function snapshot(ctx: PushContext, body: PushRequest, hash: string): Promise<Snapshot> {
  const { db, userId, sessionId } = ctx;
  const ids = JSON.stringify(body.changes.map((c) => c.id));
  const now = ctx.now();
  const [batchResult, userResult, sessionResult, conflictResult] = await db.batch([
    { sql: REPLAY_BATCH, params: [userId, body.batchId] },
    { sql: REPLAY_USER, params: [userId] },
    { sql: REPLAY_SESSION, params: [userId, sessionId, now] },
    {
      sql: REPLAY_CONFLICTS,
      params: [userId, ids, body.batchId, hash, body.dekGen, sessionId, now],
    },
  ]);
  const user = userResult?.rows[0] as { dek_gen: number; bytes_used: number } | undefined;
  if (user === undefined || (sessionResult?.rows.length ?? 0) === 0) throw unauthorized();
  const known = batchResult?.rows[0] as { request_hash: string; result: string } | undefined;
  if (known !== undefined && known.request_hash !== hash) throw new ApiError('batch_id_reused');
  if (user.dek_gen !== body.dekGen) throw new ApiError('stale_key');
  const replay =
    known === undefined
      ? null
      : buildResults(body, new Map(parseStored(known.result).applied), rowsOf(conflictResult));
  return { bytesUsed: user.bytes_used, replay };
}

/**
 * After a guard failed, nothing was written; this says why, in the snapshot's precedence (fix round 3 #2):
 * the user and the session are reread in one batch at a fresh time, and a session that is no longer valid
 * (revoked, expired, or deleted by another device's reset) is `401`, before a key generation other than
 * `gen` (`409 stale_key`, a reset by this same session). Anything else is `401`.
 */
async function guardFailure(ctx: PushContext, gen: number): Promise<never> {
  const { db, userId, sessionId } = ctx;
  const now = ctx.now();
  const [userResult, sessionResult] = await db.batch([
    { sql: REPLAY_USER, params: [userId] },
    { sql: REPLAY_SESSION, params: [userId, sessionId, now] },
  ]);
  const user = userResult?.rows[0] as { dek_gen: number } | undefined;
  if (user === undefined || (sessionResult?.rows.length ?? 0) === 0) throw unauthorized();
  if (user.dek_gen !== gen) throw new ApiError('stale_key');
  throw unauthorized();
}

const isDuplicateBatch = (error: unknown): boolean =>
  error instanceof Error && error.message.includes('UNIQUE constraint failed: push_batches');

export interface PushContext {
  db: Db;
  userId: string;
  /** The pushing session; every statement of every batch requires it to still be valid. */
  sessionId: string;
  quotaBytes: number;
  /**
   * The clock (epoch ms). Read immediately before each guarded batch, never across an await (M1), so the
   * session-validity guard judges expiry at the time the batch is sent.
   */
  now: () => number;
  hooks: Hooks;
}

/**
 * Validates and applies one push. `raw` is the parsed JSON body. Request errors come in the precedence of
 * B3 review item 5, addendum A4/A6 and fix round 2 m8: the schema (`400`: no changes, duplicate ids, a blob
 * that isn't canonical base64url or is under 33 bytes), then each blob's header (`400`: format version other
 * than 1, or a header key generation other than `body.dekGen`), then the protocol limits (`413`: over 200
 * changes, a blob over 65,536 bytes); all before any read. Then authorization (`401`), the stored batch
 * (`422 batch_id_reused`), the key generation (`409 stale_key`), the quota (`507`) and finally conflicts.
 */
export async function push(ctx: PushContext, raw: unknown): Promise<PushResponse> {
  const body = parseWith(PushRequest, raw);
  body.changes.forEach((change, i) => {
    if (blobDekGen(change.blob) !== body.dekGen) {
      throw new ApiError('bad_request', { field: `changes.${String(i)}.blob` });
    }
  });
  if (pushLimitError(body) !== null) throw new ApiError('payload_too_large');

  const { db, userId, sessionId } = ctx;
  const gen = body.dekGen;
  const hash = await requestHash(body);
  await ctx.hooks.pause('pushHash');

  // 1. Snapshot: session, key generation, idempotent replay.
  const snap = await snapshot(ctx, body, hash);
  if (snap.replay !== null) return snap.replay;

  // 2. The soft quota: over it, a batch may still apply if it adds no bytes on net (A5), so shrinking edits
  // and deletes always go through. The delta is read under the same guards as the snapshot.
  const n = body.changes.length;
  const meta = JSON.stringify(body.changes.map((c) => [c.id, c.baseSeq, c.blob.length]));
  if (snap.bytesUsed > ctx.quotaBytes) {
    const now = ctx.now();
    const [probe, delta] = await db.batch([
      { sql: GUARD_PROBE, params: [userId, gen, sessionId, now] },
      { sql: QUOTA_DELTA, params: [userId, meta] },
    ]);
    if ((probe?.rows.length ?? 0) === 0) return guardFailure(ctx, gen);
    if (((delta?.rows[0] as { delta: number } | undefined)?.delta ?? 0) > 0) {
      throw new ApiError('quota_exceeded');
    }
  }

  await ctx.hooks.pause('push');

  // 3. One atomic, guarded batch that also reads its own conflicts.
  const ids = JSON.stringify(body.changes.map((c) => c.id));
  const now = ctx.now();
  const statements: Statement[] = [
    { sql: S0_RESERVE, params: [userId, n, meta, now, gen, sessionId] },
    ...body.changes.map((c, i) => ({
      sql: SI_UPSERT,
      params: [
        userId,
        c.id,
        n - 1 - i,
        c.deleted ? 1 : 0,
        c.blob,
        c.blob.length,
        now,
        c.baseSeq,
        gen,
        sessionId,
      ],
    })),
    { sql: LAST_RECORD_BATCH, params: [userId, body.batchId, hash, n, now, gen, sessionId] },
    { sql: FRESH_CONFLICTS, params: [userId, ids, n, gen, sessionId, now] },
  ];
  let results;
  try {
    results = await db.batch(statements);
  } catch (error) {
    // The same batch arrived twice at once: this copy rolled back; answer as a replay of the other.
    if (isDuplicateBatch(error)) {
      const again = await snapshot(ctx, body, hash);
      if (again.replay !== null) return again.replay;
    }
    throw error;
  }

  const hi = (results[0]?.rows[0] as { seq: number } | undefined)?.seq;
  // A guard failed, so nothing was written: a reset (new key generation) or the session ended.
  if (hi === undefined) return guardFailure(ctx, gen);
  const applied = new Map<string, number>();
  body.changes.forEach((c, i) => {
    if ((results[i + 1]?.changes ?? 0) > 0) applied.set(c.id, hi - (n - 1 - i));
  });
  return buildResults(body, applied, rowsOf(results[n + 2]));
}
