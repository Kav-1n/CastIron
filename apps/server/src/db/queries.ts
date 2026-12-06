/**
 * SQL for users, sessions, account operations and the daily job (ARCHITECTURE §9.2–§9.7). Push and pull SQL
 * lives in `src/sync/` next to the code that interprets it.
 *
 * Parameters are numbered (`?1`, `?2`, …): D1 supports only `?` and `?NNN`, not the `:name` parameters
 * ARCHITECTURE uses for readability (see docs/notes/B3.md). Every query is scoped by a user id where it
 * touches user data.
 *
 * Account operations (B3 review F2/F4) authorize and mutate in one batch. Every statement carries the same
 * guard (the snapshot the request verified: a hash, a key generation, a token, and the acting session still
 * being valid), no statement changes a guarded value before the last one, and the row that proves success
 * (the users row or the token) is changed last. So a batch applies completely or not at all, and a loser of
 * a race leaves every row as it was.
 */
import type { Db, Statement } from './types.ts';

/**
 * A statement with exactly the parameters its SQL references: the first `max(?N)` of `params`. Lets one
 * batch share a single numbered parameter list; SQLite and D1 reject surplus bindings. Numbering must be
 * dense (fix round 2 X1): every index from `?1` to the highest one appears, so no bound value goes unused
 * and D1, which counts parameters by the highest index, binds exactly what the SQL reads.
 */
export function bound(sql: string, params: readonly unknown[]): Statement {
  const max = denseMax(sql);
  if (max > params.length) throw new Error(`bound: the SQL uses ?${String(max)}`);
  return { sql, params: params.slice(0, max) };
}

/**
 * The highest `?N` an SQL string uses, after checking the numbering is dense (`?1`..`?max`, each at least
 * once), that it uses no bare `?`, and that no number is `0` or written with a leading zero (`?0`, `?01`:
 * fix round 3 #4, so each parameter has one spelling and `?01` cannot pass as `?1`). Throws otherwise. The
 * test backends run every statement through it.
 */
export function denseMax(sql: string): number {
  if (/\?(?!\d)/.test(sql)) throw new Error('SQL uses an unnumbered parameter');
  if (/\?0/.test(sql)) throw new Error('SQL uses parameter ?0 or a leading zero');
  const used = paramIndexes(sql);
  const max = used.size === 0 ? 0 : Math.max(...used);
  if (used.size !== max) throw new Error('SQL skips a parameter number');
  return max;
}

/** The distinct `?N` parameter numbers an SQL string references. */
export function paramIndexes(sql: string): Set<number> {
  return new Set(Array.from(sql.matchAll(/\?(\d+)/g), (match) => Number(match[1])));
}

/**
 * The acting session `?2` of user `?1` is still valid at `?3`: the shared guard of the session-authorized
 * account operations, which all number their parameters `?1` user · `?2` session · `?3` now · `?4…`.
 */
const SESSION_VALID =
  'EXISTS (SELECT 1 FROM sessions WHERE id = ?2 AND user_id = ?1 AND expires_at > ?3 AND absolute_expires_at > ?3)';

export interface UserRow {
  id: string;
  username: string;
  salt: string;
  kdf: string;
  auth_hash: string;
  recovery_hash: string;
  wrapped_dek_pw: string;
  wrapped_dek_rec: string;
  dek_gen: number;
  seq: number;
  min_valid_seq: number;
  bytes_used: number;
  created_at: number;
}

const USER_COLUMNS =
  'id, username, salt, kdf, auth_hash, recovery_hash, wrapped_dek_pw, wrapped_dek_rec, dek_gen, seq, min_valid_seq, bytes_used, created_at';

export function userByUsername(db: Db, username: string): Promise<UserRow | null> {
  return db.first<UserRow>(`SELECT ${USER_COLUMNS} FROM users WHERE username = ?1`, [username]);
}

export function userById(db: Db, userId: string): Promise<UserRow | null> {
  return db.first<UserRow>(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?1`, [userId]);
}

/** Prelogin reads only the salt (F8): the KDF parameters are the protocol constant for every user. */
export function saltByUsername(db: Db, username: string): Promise<{ salt: string } | null> {
  return db.first<{ salt: string }>('SELECT salt FROM users WHERE username = ?1', [username]);
}

export function userCount(db: Db): Promise<{ n: number } | null> {
  return db.first<{ n: number }>('SELECT COUNT(*) AS n FROM users');
}

export interface NewUser {
  id: string;
  username: string;
  salt: string;
  kdf: string;
  authHash: string;
  recoveryHash: string;
  wrappedDekPw: string;
  wrappedDekRec: string;
  now: number;
}

/** Inserts the user only while the user count is below `maxUsers`, so the cap holds under concurrency. */
export function insertUserIfRoom(user: NewUser, maxUsers: number): Statement {
  return {
    sql: `INSERT INTO users (id, username, salt, kdf, auth_hash, recovery_hash, wrapped_dek_pw, wrapped_dek_rec,
            dek_gen, seq, min_valid_seq, bytes_used, bytes_checked_at, created_at, updated_at)
          SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 1, 0, 0, 0, ?9, ?9, ?9
          WHERE (SELECT COUNT(*) FROM users) < ?10`,
    params: [
      user.id,
      user.username,
      user.salt,
      user.kdf,
      user.authHash,
      user.recoveryHash,
      user.wrappedDekPw,
      user.wrappedDekRec,
      user.now,
      maxUsers,
    ],
  };
}

/**
 * Removes a username's failure counters and lockouts (F6) once the user `userId` exists: register runs it
 * after its insert, so a reused username starts clean and a failed registration touches nothing.
 */
export function clearUsernameLimits(userId: string, userKey: string, lockKey: string): Statement {
  return {
    sql: `DELETE FROM rate_limits WHERE key IN (?2, ?3)
          AND EXISTS (SELECT 1 FROM users WHERE id = ?1)`,
    params: [userId, userKey, lockKey],
  };
}

/** The users-row guard of a credential snapshot: the hash the request verified and the key generation. */
export interface CredentialSnapshot {
  userId: string;
  hash: string;
  dekGen: number;
}

/**
 * The `onlyIf` of a login's session insert (F2): parameters `?9`..`?11` follow the insert's eight.
 */
export function loginCondition(snap: CredentialSnapshot): { sql: string; params: unknown[] } {
  return {
    sql: 'EXISTS (SELECT 1 FROM users WHERE id = ?9 AND auth_hash = ?10 AND dek_gen = ?11)',
    params: [snap.userId, snap.hash, snap.dekGen],
  };
}

/** Login's read of the wrapped DEK, under the same guard as its session insert (F2). */
export function loginKeys(snap: CredentialSnapshot): Statement {
  return {
    sql: 'SELECT wrapped_dek_pw, dek_gen FROM users WHERE id = ?1 AND auth_hash = ?2 AND dek_gen = ?3',
    params: [snap.userId, snap.hash, snap.dekGen],
  };
}

/**
 * Recovery start (F2), one batch: issue the token and read the recovery-wrapped DEK only while the recovery
 * hash and key generation are the ones the request verified.
 */
export function recoverStartBatch(
  snap: CredentialSnapshot,
  tokenHash: string,
  expiresAt: number,
): Statement[] {
  const guard =
    'EXISTS (SELECT 1 FROM users WHERE id = ?1 AND recovery_hash = ?2 AND dek_gen = ?3)';
  const params = [snap.userId, snap.hash, snap.dekGen, tokenHash, expiresAt];
  return [
    bound(
      `INSERT INTO recovery_tokens (token_hash, user_id, expires_at) SELECT ?4, ?1, ?5 WHERE ${guard}`,
      params,
    ),
    bound(
      'SELECT wrapped_dek_rec, dek_gen FROM users WHERE id = ?1 AND recovery_hash = ?2 AND dek_gen = ?3',
      params,
    ),
  ];
}

export function recoveryTokenUser(
  db: Db,
  tokenHash: string,
  now: number,
): Promise<{ user_id: string } | null> {
  return db.first<{ user_id: string }>(
    'SELECT user_id FROM recovery_tokens WHERE token_hash = ?1 AND expires_at > ?2',
    [tokenHash, now],
  );
}

export interface NewKeyMaterial {
  salt: string;
  kdf: string;
  authHash: string;
  wrappedDekPw: string;
}

export interface NewRecoveryMaterial {
  recoveryHash: string;
  wrappedDekRec: string;
}

/**
 * Recovery finish (§9.5, F4), one batch. Every statement is conditional on the token still being valid at
 * `now` (taken after the crypto work), and the token is deleted last: success is that final delete changing
 * one row. Revokes every session, inserts `session` (built with {@link recoveryTokenCondition}), sets the new
 * material (returning `dek_gen`) and drops the user's other tokens.
 */
export function recoverFinishBatch(
  userId: string,
  tokenHash: string,
  now: number,
  material: NewKeyMaterial & NewRecoveryMaterial,
  session: Statement,
): Statement[] {
  const valid =
    'EXISTS (SELECT 1 FROM recovery_tokens WHERE token_hash = ?2 AND user_id = ?1 AND expires_at > ?3)';
  const params = [
    userId,
    tokenHash,
    now,
    material.salt,
    material.kdf,
    material.authHash,
    material.wrappedDekPw,
    material.recoveryHash,
    material.wrappedDekRec,
  ];
  return [
    bound(`DELETE FROM sessions WHERE user_id = ?1 AND ${valid}`, params),
    session,
    bound(
      `UPDATE users SET salt = ?4, kdf = ?5, auth_hash = ?6, wrapped_dek_pw = ?7, recovery_hash = ?8,
         wrapped_dek_rec = ?9, updated_at = ?3
       WHERE id = ?1 AND ${valid}
       RETURNING dek_gen`,
      params,
    ),
    bound(
      `DELETE FROM recovery_tokens WHERE user_id = ?1 AND token_hash <> ?2 AND ${valid}`,
      params,
    ),
    bound(
      'DELETE FROM recovery_tokens WHERE token_hash = ?2 AND user_id = ?1 AND expires_at > ?3',
      params,
    ),
  ];
}

/** The SQL condition {@link recoverFinishBatch} expects on its session insert (parameters `?9`..`?11`). */
export function recoveryTokenCondition(
  userId: string,
  tokenHash: string,
  now: number,
): { sql: string; params: unknown[] } {
  return {
    sql: 'EXISTS (SELECT 1 FROM recovery_tokens WHERE token_hash = ?10 AND user_id = ?9 AND expires_at > ?11)',
    params: [userId, tokenHash, now],
  };
}

/** The acting session: the user, the session and the time every guard is evaluated at. */
export interface Actor {
  userId: string;
  sessionId: string;
  now: number;
}

/**
 * Passphrase change (§9.5, F4), one batch: revoke every other session, then swap the material, both only if
 * the old hash is still current and the acting session is still valid. Success is the `UPDATE` changing a row.
 */
export function passphraseChangeBatch(
  actor: Actor,
  oldAuthHash: string,
  material: NewKeyMaterial,
): Statement[] {
  const params = [
    actor.userId,
    actor.sessionId,
    actor.now,
    oldAuthHash,
    material.salt,
    material.kdf,
    material.authHash,
    material.wrappedDekPw,
  ];
  return [
    bound(
      `DELETE FROM sessions WHERE user_id = ?1 AND id <> ?2
         AND EXISTS (SELECT 1 FROM users WHERE id = ?1 AND auth_hash = ?4) AND ${SESSION_VALID}`,
      params,
    ),
    bound(
      `UPDATE users SET salt = ?5, kdf = ?6, auth_hash = ?7, wrapped_dek_pw = ?8, updated_at = ?3
       WHERE id = ?1 AND auth_hash = ?4 AND ${SESSION_VALID}`,
      params,
    ),
  ];
}

/**
 * Recovery-kit rotation (F4), one batch: drop outstanding recovery tokens, then swap the recovery material,
 * both only if the passphrase hash still matches and the acting session is valid.
 */
export function recoveryKitBatch(
  actor: Actor,
  authHash: string,
  material: NewRecoveryMaterial,
): Statement[] {
  const params = [
    actor.userId,
    actor.sessionId,
    actor.now,
    authHash,
    material.recoveryHash,
    material.wrappedDekRec,
  ];
  return [
    bound(
      `DELETE FROM recovery_tokens WHERE user_id = ?1
         AND EXISTS (SELECT 1 FROM users WHERE id = ?1 AND auth_hash = ?4) AND ${SESSION_VALID}`,
      params,
    ),
    bound(
      `UPDATE users SET recovery_hash = ?5, wrapped_dek_rec = ?6, updated_at = ?3
       WHERE id = ?1 AND auth_hash = ?4 AND ${SESSION_VALID}`,
      params,
    ),
  ];
}

/**
 * Account reset (§9.5, F4), one batch, guarded by the key generation `dekGen` read at the start of the request
 * and the acting session: wipe records, push batches, recovery tokens and every other session; then set the
 * new material, `dek_gen + 1`, `seq + 1`, `min_valid_seq` = the new `seq` and `bytes_used = 0`, returning
 * the new `dek_gen` (the 5th result). SQLite evaluates every right-hand side against the old row, so
 * `min_valid_seq = seq + 1` equals the new `seq`, and every earlier cursor becomes `gone`.
 */
export function resetBatch(
  actor: Actor,
  dekGen: number,
  material: NewKeyMaterial & NewRecoveryMaterial,
): Statement[] {
  const guard = `EXISTS (SELECT 1 FROM users WHERE id = ?1 AND dek_gen = ?4) AND ${SESSION_VALID}`;
  const params = [
    actor.userId,
    actor.sessionId,
    actor.now,
    dekGen,
    material.salt,
    material.kdf,
    material.authHash,
    material.wrappedDekPw,
    material.recoveryHash,
    material.wrappedDekRec,
  ];
  return [
    bound(`DELETE FROM records WHERE user_id = ?1 AND ${guard}`, params),
    bound(`DELETE FROM push_batches WHERE user_id = ?1 AND ${guard}`, params),
    bound(`DELETE FROM recovery_tokens WHERE user_id = ?1 AND ${guard}`, params),
    bound(`DELETE FROM sessions WHERE user_id = ?1 AND id <> ?2 AND ${guard}`, params),
    bound(
      `UPDATE users SET salt = ?5, kdf = ?6, auth_hash = ?7, wrapped_dek_pw = ?8, recovery_hash = ?9,
         wrapped_dek_rec = ?10, dek_gen = dek_gen + 1, seq = seq + 1, min_valid_seq = seq + 1,
         bytes_used = 0, bytes_checked_at = ?3, updated_at = ?3
       WHERE id = ?1 AND dek_gen = ?4 AND ${SESSION_VALID}
       RETURNING dek_gen`,
      params,
    ),
  ];
}

/**
 * Account deletion (F4/F6), one batch: drop the username's failure counters and lockouts, then the user
 * (cascading to every other table), both only if the passphrase hash still matches and the acting session
 * is valid. Success is the users delete returning its row: D1's `changes` also counts the cascaded deletes.
 */
export function deleteAccountBatch(
  actor: Actor,
  authHash: string,
  userKey: string,
  lockKey: string,
): Statement[] {
  const params = [actor.userId, actor.sessionId, actor.now, authHash, userKey, lockKey];
  return [
    bound(
      `DELETE FROM rate_limits WHERE key IN (?5, ?6)
         AND EXISTS (SELECT 1 FROM users WHERE id = ?1 AND auth_hash = ?4) AND ${SESSION_VALID}`,
      params,
    ),
    bound(
      `DELETE FROM users WHERE id = ?1 AND auth_hash = ?4 AND ${SESSION_VALID} RETURNING id`,
      params,
    ),
  ];
}

export interface AccountRow {
  username: string;
  created_at: number;
  bytes_used: number;
  record_count: number;
}

export function accountSummary(db: Db, userId: string): Promise<AccountRow | null> {
  return db.first<AccountRow>(
    `SELECT username, created_at, bytes_used,
       (SELECT COUNT(*) FROM records WHERE user_id = ?1) AS record_count
     FROM users WHERE id = ?1`,
    [userId],
  );
}

export interface SessionListRow {
  id: string;
  device_name: string;
  created_at: number;
  last_used_at: number;
}

export function listSessions(db: Db, userId: string, now: number): Promise<SessionListRow[]> {
  return db.all<SessionListRow>(
    `SELECT id, device_name, created_at, last_used_at FROM sessions
     WHERE user_id = ?1 AND expires_at > ?2 AND absolute_expires_at > ?2
     ORDER BY last_used_at DESC, id`,
    [userId, now],
  );
}

/**
 * Session revocation (fix round 2 M1), one batch: a probe that the acting session (`actor`) is still valid at
 * `actor.now`, then the delete of the user's session `targetId` under the same guard. An empty probe is
 * `401`; a delete returning no row is `404`. Revoking the acting session itself works: the guard is
 * evaluated before the row goes.
 */
export function revokeSessionBatch(actor: Actor, targetId: string): Statement[] {
  const params = [actor.userId, actor.sessionId, actor.now, targetId];
  return [
    bound(`SELECT 1 AS ok WHERE ${SESSION_VALID}`, params),
    bound(
      `DELETE FROM sessions WHERE id = ?4 AND user_id = ?1 AND ${SESSION_VALID} RETURNING id`,
      params,
    ),
  ];
}
