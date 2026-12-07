/**
 * The stored data-encryption key (ARCHITECTURE §10, ADR-0005 §4). Only the crypto worker writes it, and only the
 * crypto worker and the account logic read it, so the raw key never reaches the main thread.
 *
 * The DEK is stored as a **non-extractable** `CryptoKey` (IndexedDB structured-clones `CryptoKey` objects and keeps
 * the `extractable` flag), keyed by the fixed id `dek`. One DEK is stored at a time: a new sign-in, recovery or reset
 * replaces it.
 *
 * This module also holds the key *formats* that both the crypto worker and the sync layer need (the recovery-key
 * alphabet and normalization, base64url): it is the one module the worker layer and the sync layer may both import
 * (ARCHITECTURE §2.1), so the format has a single implementation.
 */
import { createDb, type CastironDb, type KeyRow } from './schema.ts';

export type { CastironDb };

/** A database handle for a worker that reads and writes only `keys` (the crypto worker). */
export function createKeysDb(name?: string): CastironDb {
  const db = name === undefined ? createDb() : createDb(name);
  // Another context is deleting or upgrading the database (sign out removing data, account deletion): close for good
  // so this worker never blocks the deletion or silently re-creates an empty database.
  db.on('versionchange', () => {
    db.close({ disableAutoOpen: true });
    return false;
  });
  return db;
}

/** The id of the one DEK row. */
export const DEK_ID = 'dek';

/** What `loadDek` returns. */
export interface StoredDek {
  readonly userId: string;
  readonly dekGen: number;
  readonly key: CryptoKey;
}

/**
 * Stores the DEK for `userId` and `dekGen`, replacing any earlier one. Refuses an extractable key, so a caller bug
 * can never persist raw key material.
 */
export async function storeDek(
  db: CastironDb,
  dek: StoredDek,
  now: number = Date.now(),
): Promise<void> {
  if (dek.key.extractable) throw new TypeError('The stored DEK must be non-extractable');
  if (dek.key.type !== 'secret' || dek.key.algorithm.name !== 'AES-GCM') {
    throw new TypeError('The stored DEK must be an AES-GCM secret key');
  }
  if (!Number.isInteger(dek.dekGen) || dek.dekGen < 1) throw new RangeError('dekGen must be >= 1');
  const row: KeyRow = {
    id: DEK_ID,
    userId: dek.userId,
    dekGen: dek.dekGen,
    key: dek.key,
    storedAt: now,
  };
  await db.keys.put(row);
}

/** The stored DEK, or `null` when there is none (signed out, or never signed in on this device). */
export async function loadDek(db: CastironDb): Promise<StoredDek | null> {
  const row = await db.keys.get(DEK_ID);
  if (row === undefined) return null;
  return { userId: row.userId, dekGen: row.dekGen, key: row.key };
}

/** True when a DEK for exactly this user and key generation is stored. */
export async function hasDek(db: CastironDb, userId: string, dekGen: number): Promise<boolean> {
  const row = await db.keys.get(DEK_ID);
  return row !== undefined && row.userId === userId && row.dekGen === dekGen;
}

/** Removes every stored key ("Sign out, keep data", §5.3). */
export async function clearKeys(db: CastironDb): Promise<void> {
  await db.keys.clear();
}

// --- Recovery-key format (ARCHITECTURE §10, ADR-0005 §2) -----------------------------------------------------

/** Crockford base32: digits and uppercase letters without I, L, O and U. */
export const RECOVERY_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
/** Symbols in a recovery key (150 bits). */
export const RECOVERY_KEY_LENGTH = 30;
/** Symbols per displayed group. */
export const RECOVERY_GROUP = 5;

/**
 * Normalizes a typed recovery key to its canonical 30 uppercase symbols, or returns `null` if it can't be one.
 * Uppercases; removes spaces (any whitespace) and hyphens; maps `I` and `L` to `1` and `O` to `0`. Anything else
 * outside the alphabet (including `U`, which Crockford excludes and which has no unambiguous mapping), or a length
 * other than 30 after cleaning, is invalid.
 */
export function normalizeRecoveryKey(input: string): string | null {
  const cleaned = input
    .toUpperCase()
    .replace(/[\s-]+/gu, '')
    .replace(/[IL]/gu, '1')
    .replace(/O/gu, '0');
  if (cleaned.length !== RECOVERY_KEY_LENGTH) return null;
  for (const symbol of cleaned) {
    if (!RECOVERY_ALPHABET.includes(symbol)) return null;
  }
  return cleaned;
}

/** Displays a canonical key as six groups of five: `XXXXX-XXXXX-XXXXX-XXXXX-XXXXX-XXXXX`. */
export function formatRecoveryKey(canonical: string): string {
  const groups: string[] = [];
  for (let i = 0; i < canonical.length; i += RECOVERY_GROUP) {
    groups.push(canonical.slice(i, i + RECOVERY_GROUP));
  }
  return groups.join('-');
}

// --- base64url without padding (ARCHITECTURE §8.1) -----------------------------------------------------------

const B64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const B64URL_INDEX: ReadonlyMap<string, number> = new Map(
  Array.from(B64URL, (char, index) => [char, index] as const),
);

/** Encodes bytes as unpadded base64url. */
export function toBase64url(bytes: Uint8Array): string {
  let out = '';
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = ((bytes[i] ?? 0) << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += B64URL.charAt(n >> 18) + B64URL.charAt((n >> 12) & 63) + B64URL.charAt((n >> 6) & 63);
    out += B64URL.charAt(n & 63);
  }
  const rest = bytes.length - i;
  if (rest === 1) {
    const n = (bytes[i] ?? 0) << 16;
    out += B64URL.charAt(n >> 18) + B64URL.charAt((n >> 12) & 63);
  } else if (rest === 2) {
    const n = ((bytes[i] ?? 0) << 16) | ((bytes[i + 1] ?? 0) << 8);
    out += B64URL.charAt(n >> 18) + B64URL.charAt((n >> 12) & 63) + B64URL.charAt((n >> 6) & 63);
  }
  return out;
}

/** Decodes unpadded base64url. Throws `TypeError` on a character outside the alphabet or an impossible length. */
export function fromBase64url(text: string): Uint8Array<ArrayBuffer> {
  if (text.length % 4 === 1) throw new TypeError('Invalid base64url length');
  const out = new Uint8Array(Math.floor((text.length * 3) / 4));
  let bits = 0;
  let value = 0;
  let o = 0;
  for (const char of text) {
    const sextet = B64URL_INDEX.get(char);
    if (sextet === undefined) throw new TypeError('Invalid base64url character');
    value = (value << 6) | sextet;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (value >> bits) & 0xff;
      value &= (1 << bits) - 1;
    }
  }
  // The unused low bits of the last symbol must be zero (RFC 4648 §3.5), so each byte string has one encoding.
  if (value !== 0) throw new TypeError('Non-canonical base64url');
  return out;
}
