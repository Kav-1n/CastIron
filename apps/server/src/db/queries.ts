/**
 * SQL for users, sessions, account operations and the daily job (ARCHITECTURE §9.2–§9.7). Push and pull SQL
 * lives in `src/sync/` next to the code that interprets it.
 *
 * Parameters are numbered (`?1`, `?2`, …): D1 supports only `?` and `?NNN`, not the `:name` parameters
 * ARCHITECTURE uses for readability (see docs/notes/B3.md). Every query is scoped by a user id where it
 * touches user data.
 */
import type { Db, Statement } from './types.ts';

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

export function insertRecoveryToken(
  db: Db,
  tokenHash: string,
  userId: string,
  expiresAt: number,
): Promise<{ changes: number }> {
  return db.run(
    'INSERT INTO recovery_tokens (token_hash, user_id, expires_at) VALUES (?1, ?2, ?3)',
    [tokenHash, userId, expiresAt],
  );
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
 * Recovery finish (§9.5), one batch. Every statement is conditional on the token still being valid, and the
 * token is deleted last, so a token works exactly once even under concurrent use. Revokes every session and
 * inserts `session` (built with the same condition).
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
  return [
    {
      sql: `UPDATE users SET salt = ?4, kdf = ?5, auth_hash = ?6, wrapped_dek_pw = ?7, recovery_hash = ?8,
              wrapped_dek_rec = ?9, updated_at = ?3
            WHERE id = ?1 AND ${valid}`,
      params: [
        userId,
        tokenHash,
        now,
        material.salt,
        material.kdf,
        material.authHash,
        material.wrappedDekPw,
        material.recoveryHash,
        material.wrappedDekRec,
      ],
    },
    {
      sql: `DELETE FROM sessions WHERE user_id = ?1 AND ${valid}`,
      params: [userId, tokenHash, now],
    },
    session,
    { sql: 'DELETE FROM recovery_tokens WHERE user_id = ?1', params: [userId] },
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

/**
 * Passphrase change (§9.5), one batch: swap the material only if the old hash is still current (so two
 * concurrent changes can't both win), then revoke every other session if the swap happened.
 */
export function passphraseChangeBatch(
  userId: string,
  sessionId: string,
  oldAuthHash: string,
  now: number,
  material: NewKeyMaterial,
): Statement[] {
  return [
    {
      sql: `UPDATE users SET salt = ?3, kdf = ?4, auth_hash = ?5, wrapped_dek_pw = ?6, updated_at = ?7
            WHERE id = ?1 AND auth_hash = ?2`,
      params: [
        userId,
        oldAuthHash,
        material.salt,
        material.kdf,
        material.authHash,
        material.wrappedDekPw,
        now,
      ],
    },
    {
      sql: `DELETE FROM sessions WHERE user_id = ?1 AND id <> ?2
            AND EXISTS (SELECT 1 FROM users WHERE id = ?1 AND auth_hash = ?3)`,
      params: [userId, sessionId, material.authHash],
    },
  ];
}

/** Recovery-kit rotation: swap the recovery material if the passphrase hash still matches; drop old tokens. */
export function recoveryKitBatch(
  userId: string,
  authHash: string,
  now: number,
  material: NewRecoveryMaterial,
): Statement[] {
  return [
    {
      sql: `UPDATE users SET recovery_hash = ?3, wrapped_dek_rec = ?4, updated_at = ?5
            WHERE id = ?1 AND auth_hash = ?2`,
      params: [userId, authHash, material.recoveryHash, material.wrappedDekRec, now],
    },
    { sql: 'DELETE FROM recovery_tokens WHERE user_id = ?1', params: [userId] },
  ];
}

/**
 * Account reset (§9.5), one batch: wipe records, push batches and recovery tokens; set new key material,
 * `dek_gen + 1`, `min_valid_seq = seq + 1` and `bytes_used = 0`; revoke every other session. The `UPDATE`
 * returns the new `dek_gen`.
 */
export function resetBatch(
  userId: string,
  sessionId: string,
  now: number,
  material: NewKeyMaterial & NewRecoveryMaterial,
): Statement[] {
  return [
    { sql: 'DELETE FROM records WHERE user_id = ?1', params: [userId] },
    { sql: 'DELETE FROM push_batches WHERE user_id = ?1', params: [userId] },
    { sql: 'DELETE FROM recovery_tokens WHERE user_id = ?1', params: [userId] },
    {
      sql: `UPDATE users SET salt = ?2, kdf = ?3, auth_hash = ?4, wrapped_dek_pw = ?5, recovery_hash = ?6,
              wrapped_dek_rec = ?7, dek_gen = dek_gen + 1, min_valid_seq = seq + 1, bytes_used = 0,
              bytes_checked_at = ?8, updated_at = ?8
            WHERE id = ?1
            RETURNING dek_gen`,
      params: [
        userId,
        material.salt,
        material.kdf,
        material.authHash,
        material.wrappedDekPw,
        material.recoveryHash,
        material.wrappedDekRec,
        now,
      ],
    },
    { sql: 'DELETE FROM sessions WHERE user_id = ?1 AND id <> ?2', params: [userId, sessionId] },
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

export function deleteSession(
  db: Db,
  userId: string,
  sessionId: string,
): Promise<{ changes: number }> {
  return db.run('DELETE FROM sessions WHERE id = ?1 AND user_id = ?2', [sessionId, userId]);
}

export function deleteUser(db: Db, userId: string): Promise<{ changes: number }> {
  return db.run('DELETE FROM users WHERE id = ?1', [userId]);
}
