import { installK96c } from '../zzK96cTrace.ts';
installK96c();
/**
 * The crypto worker (ARCHITECTURE §10, ADR-0005). Every key derivation, wrap, unwrap and record encryption runs here,
 * so raw key material (passphrase bytes, Argon2id output, HKDF outputs other than the auth keys the server needs, the
 * raw DEK) never reaches the main thread. The main thread sees request bodies, blobs, decrypted records and the
 * recovery key to display. Pending material sits behind an opaque `handle` that expires after 10 minutes.
 *
 * `createCryptoApi()` builds the API so tests can run it in-process; `Comlink.expose` runs only in a worker scope.
 */
import * as Comlink from 'comlink';
import { argon2id } from 'hash-wasm';
import {
  CatalogBlocklistFile,
  CatalogManifest,
  CatalogWordsFile,
  type CatalogManifest as CatalogManifestType,
} from '@castiron/core/schema';
import {
  BLOB_FORMAT_VERSION,
  MIN_BLOB_BYTES,
  V1_KDF,
  WRAPPED_DEK_BYTES,
  Kdf,
} from '@castiron/core/sync';
import { normalizeUsername } from '@castiron/core/text';
import {
  RECOVERY_ALPHABET,
  RECOVERY_KEY_LENGTH,
  createKeysDb,
  formatRecoveryKey,
  fromBase64url,
  loadDek,
  normalizeRecoveryKey,
  storeDek,
  toBase64url,
  type CastironDb,
} from '../db/keys.ts';
import { CRYPTO_READY_MESSAGE } from '../lib/cryptoProtocol.ts';

// --- Constants (ADR-0005) ---------------------------------------------------------------------------------------

/** HKDF info strings (ADR-0005 §2). */
export const INFO = {
  auth: 'castiron/auth/v1',
  kek: 'castiron/kek/v1',
  recoveryAuth: 'castiron/recovery-auth/v1',
  recoveryKek: 'castiron/recovery-kek/v1',
} as const;

/** Pending material behind a handle expires after 10 minutes (§10). */
export const HANDLE_TTL_MS = 10 * 60 * 1000;
/** Passphrase length bounds in characters (code points) after NFKC (§10). */
export const PASSPHRASE_MIN = 15;
export const PASSPHRASE_MAX = 128;
/** Words in a generated passphrase. */
export const PASSPHRASE_WORDS = 6;
/** The salt length in bytes (§8.1). */
export const SALT_BYTES = 16;
const IV_BYTES = 12;
const KEY_BYTES = 32;
const BLOB_HEADER_BYTES = 1 + 4 + IV_BYTES;
const MANIFEST_URL = '/data/manifest.json';

// --- Public types -----------------------------------------------------------------------------------------------

/** Why a passphrase is refused. `unavailable`: the blocklist could not be loaded, so the check could not run. */
export type PassphraseReason =
  'tooShort' | 'tooLong' | 'common' | 'containsUsername' | 'repeated' | 'unavailable';

export type PassphraseCheck =
  { readonly ok: true } | { readonly ok: false; readonly reason: PassphraseReason };

/** Failures a crypto operation reports as a value (never key material, never which secret was wrong). */
export type CryptoError =
  /** The handle is unknown, already used or older than 10 minutes. */
  | 'expired'
  /** The KDF parameters are not protocol v1's. */
  | 'invalidKdf'
  /** A wrapped DEK did not open with the derived key (wrong passphrase or recovery key, or corrupt data). */
  | 'unwrapFailed'
  /** The recovery key is not 30 Crockford symbols after normalization. */
  | 'invalidRecoveryKey'
  /** The new passphrase breaks a rule (`reason` says which). */
  | 'weakPassphrase'
  /** No DEK for this user and key generation is stored. */
  | 'noKey';

export type CryptoFailure =
  | { readonly ok: false; readonly error: Exclude<CryptoError, 'weakPassphrase'> }
  | { readonly ok: false; readonly error: 'weakPassphrase'; readonly reason: PassphraseReason };

export type CryptoResult<T extends object> = ({ readonly ok: true } & T) | CryptoFailure;

/** What `/api/account/keys` returns, and what passphrase change and kit rotation start from. */
export interface AccountKeys {
  readonly salt: string;
  readonly kdf: Kdf;
  readonly wrappedDekPw: string;
  readonly dekGen: number;
}

/** New passphrase material for register, recovery finish and reset. */
export interface PassphraseMaterial {
  readonly salt: string;
  readonly kdf: Kdf;
  readonly authKey: string;
  readonly wrappedDekPw: string;
}

/** New recovery-kit material. */
export interface KitMaterial {
  readonly recoveryAuthKey: string;
  readonly wrappedDekRec: string;
}

export type KeyMaterialBody = PassphraseMaterial & KitMaterial;

export interface EncryptItem {
  readonly id: string;
  readonly table: string;
  readonly record: unknown;
}

export interface EncryptedItem {
  readonly id: string;
  readonly blob: string;
}

export interface DecryptItem {
  readonly id: string;
  readonly blob: string;
  /** The table this client already holds or pushed the id in. A decrypted `t` that differs fails closed. */
  readonly expectedTable?: string | undefined;
}

/**
 * - `format`: not a v1 blob (version byte, length).
 * - `keyGen`: encrypted under another key generation than the stored DEK.
 * - `decrypt`: authentication failed, the plaintext is not `{t, r}`, or `t` is not the expected table. These are
 *   deliberately one code: a swapped blob looks exactly like a forged one.
 */
export type DecryptError = 'format' | 'keyGen' | 'decrypt';

export type DecryptedItem =
  | { readonly id: string; readonly ok: true; readonly table: string; readonly record: unknown }
  | { readonly id: string; readonly ok: false; readonly error: DecryptError };

export interface CryptoDeps {
  /** The database holding `keys`. Defaults to the app database. */
  readonly getDb?: () => CastironDb;
  /** Fetches `/data/*` (the word list and blocklist). */
  readonly fetch?: (url: string) => Promise<Response>;
  readonly now?: () => number;
  /** Monotonic milliseconds for `benchmarkKdf`. */
  readonly clock?: () => number;
}

// --- Primitives (exported for the known-answer tests) ------------------------------------------------------------

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

function concat(...parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

/** The parameters come from the server through the main thread; only protocol v1's exact values are accepted. */
function isV1Kdf(kdf: unknown): boolean {
  return Kdf.safeParse(kdf).success;
}

/** The KDF parameters every v1 account uses, as a fresh object (Comlink clones it anyway). */
function v1Kdf(): Kdf {
  return { ...V1_KDF };
}

/**
 * Argon2id over the NFKC-normalized passphrase with the v1 parameters (m = 64 MiB, t = 3, p = 1, 32 bytes). The
 * passphrase is otherwise used exactly as typed: no trimming, case folding or separator rewriting.
 */
export async function argon2Passphrase(
  passphrase: string,
  salt: Uint8Array,
): Promise<Uint8Array<ArrayBuffer>> {
  const password = encoder.encode(passphrase.normalize('NFKC'));
  try {
    const out = await argon2id({
      password,
      salt,
      parallelism: V1_KDF.p,
      iterations: V1_KDF.t,
      memorySize: V1_KDF.m,
      hashLength: KEY_BYTES,
      outputType: 'binary',
    });
    const copy = new Uint8Array(out);
    out.fill(0);
    return copy;
  } finally {
    password.fill(0);
  }
}

/** HKDF-SHA-256 with an empty salt: `length` bytes for `info`. */
export async function hkdfBytes(
  ikm: Uint8Array<ArrayBuffer>,
  info: string,
  length: number = KEY_BYTES,
): Promise<Uint8Array<ArrayBuffer>> {
  const base = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: encoder.encode(info) },
    base,
    length * 8,
  );
  return new Uint8Array(bits);
}

/** HKDF-SHA-256 with an empty salt into a non-extractable AES-GCM-256 key-encryption key. */
async function hkdfKek(ikm: Uint8Array<ArrayBuffer>, info: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: encoder.encode(info) },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['wrapKey', 'unwrapKey'],
  );
}

interface DerivedPair {
  /** base64url of the 32-byte auth key the server stores a hash of. */
  readonly authKey: string;
  readonly kek: CryptoKey;
}

/** Derives the auth key and the KEK from one secret, then zeroes the secret. */
async function derivePair(
  ikm: Uint8Array<ArrayBuffer>,
  authInfo: string,
  kekInfo: string,
): Promise<DerivedPair> {
  try {
    const authBytes = await hkdfBytes(ikm, authInfo);
    const authKey = toBase64url(authBytes);
    authBytes.fill(0);
    return { authKey, kek: await hkdfKek(ikm, kekInfo) };
  } finally {
    ikm.fill(0);
  }
}

/** Passphrase → `{authKey, kek}` (ADR-0005 §2). */
async function derivePassphrase(passphrase: string, salt: Uint8Array): Promise<DerivedPair> {
  return derivePair(await argon2Passphrase(passphrase, salt), INFO.auth, INFO.kek);
}

/** Canonical recovery key → `{authKey, kek}` (ADR-0005 §2); the IKM is the UTF-8 of the canonical string. */
async function deriveRecovery(canonical: string): Promise<DerivedPair> {
  return derivePair(encoder.encode(canonical), INFO.recoveryAuth, INFO.recoveryKek);
}

/** A new 256-bit DEK, extractable only so it can be wrapped. */
async function generateDek(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
}

/** `iv12 ‖ AES-GCM(kek, rawDek)`: 60 bytes. */
export async function wrapDek(dek: CryptoKey, kek: CryptoKey): Promise<Uint8Array<ArrayBuffer>> {
  const iv = randomBytes(IV_BYTES);
  const sealed = new Uint8Array(
    await crypto.subtle.wrapKey('raw', dek, kek, { name: 'AES-GCM', iv }),
  );
  return concat(iv, sealed);
}

/** Opens a wrapped DEK, or returns `null` when it does not authenticate under `kek`. */
export async function unwrapDek(
  wrapped: Uint8Array<ArrayBuffer>,
  kek: CryptoKey,
  extractable: boolean,
): Promise<CryptoKey | null> {
  if (wrapped.length !== WRAPPED_DEK_BYTES) return null;
  try {
    return await crypto.subtle.unwrapKey(
      'raw',
      wrapped.slice(IV_BYTES),
      kek,
      { name: 'AES-GCM', iv: wrapped.slice(0, IV_BYTES) },
      { name: 'AES-GCM', length: 256 },
      extractable,
      ['encrypt', 'decrypt'],
    );
  } catch {
    return null;
  }
}

function decodeWrapped(value: string): Uint8Array<ArrayBuffer> | null {
  try {
    return fromBase64url(value);
  } catch {
    return null;
  }
}

/** A new recovery key: 30 uniform Crockford symbols (each byte's low 5 bits; 256 is a multiple of 32). */
function generateRecoveryCanonical(): string {
  const bytes = randomBytes(RECOVERY_KEY_LENGTH);
  let key = '';
  for (const byte of bytes) key += RECOVERY_ALPHABET.charAt(byte & 31);
  bytes.fill(0);
  return key;
}

/** New kit material wrapping `dek` (extractable). Returns the material and the key to display. */
async function newKit(dek: CryptoKey): Promise<{ kit: KitMaterial; recoveryKey: string }> {
  const canonical = generateRecoveryCanonical();
  const { authKey, kek } = await deriveRecovery(canonical);
  const wrapped = await wrapDek(dek, kek);
  return {
    kit: { recoveryAuthKey: authKey, wrappedDekRec: toBase64url(wrapped) },
    recoveryKey: formatRecoveryKey(canonical),
  };
}

/** New passphrase material (fresh salt) wrapping `dek` (extractable). */
async function newPassphraseMaterial(
  passphrase: string,
  dek: CryptoKey,
): Promise<{ material: PassphraseMaterial; kek: CryptoKey }> {
  const salt = randomBytes(SALT_BYTES);
  const { authKey, kek } = await derivePassphrase(passphrase, salt);
  const wrapped = await wrapDek(dek, kek);
  return {
    material: {
      salt: toBase64url(salt),
      kdf: v1Kdf(),
      authKey,
      wrappedDekPw: toBase64url(wrapped),
    },
    kek,
  };
}

/** The non-extractable DEK, by unwrapping a fresh wrap of it: the raw key never becomes a JS value. */
async function toNonExtractable(wrappedDekPw: string, kek: CryptoKey): Promise<CryptoKey> {
  const wrapped = decodeWrapped(wrappedDekPw);
  const key = wrapped === null ? null : await unwrapDek(wrapped, kek, false);
  if (key === null) throw new Error('crypto.rewrapFailed');
  return key;
}

// --- Record encryption (ADR-0005 §6) ----------------------------------------------------------------------------

function recordAad(userId: string, recordId: string, dekGen: number): Uint8Array<ArrayBuffer> {
  return encoder.encode(`castiron:rec:v1|${userId}|${recordId}|${String(dekGen)}`);
}

/** `0x01 ‖ dekGen (u32 BE) ‖ iv12 ‖ AES-GCM(DEK, {"t": table, "r": record}, AAD)`, as base64url. */
export async function encryptRecord(
  dek: CryptoKey,
  userId: string,
  dekGen: number,
  item: EncryptItem,
): Promise<string> {
  const header = new Uint8Array(5);
  header[0] = BLOB_FORMAT_VERSION;
  new DataView(header.buffer).setUint32(1, dekGen, false);
  const iv = randomBytes(IV_BYTES);
  const plaintext = encoder.encode(JSON.stringify({ t: item.table, r: item.record }));
  try {
    const sealed = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: recordAad(userId, item.id, dekGen) },
      dek,
      plaintext,
    );
    return toBase64url(concat(header, iv, new Uint8Array(sealed)));
  } finally {
    plaintext.fill(0);
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Opens one blob. Every way a blob can be wrong for this record fails closed with a code, never a throw. */
export async function decryptRecord(
  dek: CryptoKey,
  dekGen: number,
  userId: string,
  item: DecryptItem,
): Promise<DecryptedItem> {
  const fail = (error: DecryptError): DecryptedItem => ({ id: item.id, ok: false, error });
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = fromBase64url(item.blob);
  } catch {
    return fail('format');
  }
  if (bytes.length < MIN_BLOB_BYTES || bytes[0] !== BLOB_FORMAT_VERSION) return fail('format');
  const blobGen = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(
    1,
    false,
  );
  if (blobGen !== dekGen) return fail('keyGen');
  let plaintext: Uint8Array<ArrayBuffer>;
  try {
    plaintext = new Uint8Array(
      await crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: bytes.slice(5, BLOB_HEADER_BYTES),
          additionalData: recordAad(userId, item.id, blobGen),
        },
        dek,
        bytes.slice(BLOB_HEADER_BYTES),
      ),
    );
  } catch {
    return fail('decrypt');
  }
  try {
    const parsed: unknown = JSON.parse(decoder.decode(plaintext));
    if (!isPlainObject(parsed) || Object.keys(parsed).length !== 2) return fail('decrypt');
    const { t, r } = parsed;
    if (typeof t !== 'string' || !isPlainObject(r)) return fail('decrypt');
    // A blob moved to another record of another table must look exactly like a forged one.
    if (item.expectedTable !== undefined && t !== item.expectedTable) return fail('decrypt');
    return { id: item.id, ok: true, table: t, record: r };
  } catch {
    return fail('decrypt');
  } finally {
    plaintext.fill(0);
  }
}

// --- Passphrase rules and the data lists ------------------------------------------------------------------------

/**
 * The passphrase rules (§10), in order: 15–128 characters (code points) after NFKC, not one repeated character, not
 * containing the normalized username, not in the blocklist (compared case-insensitively). `blocklist` is `null`
 * when the list could not be loaded: then the check reports `unavailable` rather than passing silently.
 */
export function checkPassphraseRules(
  passphrase: string,
  username: string | null,
  blocklist: ReadonlySet<string> | null,
): PassphraseCheck {
  const normalized = passphrase.normalize('NFKC');
  const chars = Array.from(normalized);
  if (chars.length < PASSPHRASE_MIN) return { ok: false, reason: 'tooShort' };
  if (chars.length > PASSPHRASE_MAX) return { ok: false, reason: 'tooLong' };
  if (chars.every((char) => char === chars[0])) return { ok: false, reason: 'repeated' };
  const lower = normalized.toLowerCase();
  if (username !== null) {
    const name = normalizeUsername(username);
    if (name.length > 0 && lower.includes(name)) return { ok: false, reason: 'containsUsername' };
  }
  if (blocklist === null) return { ok: false, reason: 'unavailable' };
  if (blocklist.has(lower)) return { ok: false, reason: 'common' };
  return { ok: true };
}

async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  let hex = '';
  for (const byte of digest) hex += byte.toString(16).padStart(2, '0');
  return hex;
}

type DataFetch = (url: string) => Promise<Response>;

async function fetchJson(fetchFn: DataFetch, url: string, sha256: string | null): Promise<unknown> {
  const response = await fetchFn(url);
  if (!response.ok) throw new Error(`data.fetch.${String(response.status)}`);
  const bytes = await response.arrayBuffer();
  if (sha256 !== null && (await sha256Hex(bytes)) !== sha256) throw new Error('data.hash');
  return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
}

/** Loads the EFF word list and the blocklist through the data manifest, once, with SHA-256 checks. */
class DataLists {
  private manifest: Promise<CatalogManifestType> | null = null;
  private words: Promise<readonly string[]> | null = null;
  private blocklist: Promise<ReadonlySet<string>> | null = null;

  private readonly fetchFn: DataFetch;

  constructor(fetchFn: DataFetch) {
    this.fetchFn = fetchFn;
  }

  private getManifest(): Promise<CatalogManifestType> {
    this.manifest ??= fetchJson(this.fetchFn, MANIFEST_URL, null).then((json) =>
      CatalogManifest.parse(json),
    );
    this.manifest.catch(() => {
      this.manifest = null;
    });
    return this.manifest;
  }

  getWords(): Promise<readonly string[]> {
    this.words ??= this.getManifest().then(async (manifest) => {
      const json = await fetchJson(this.fetchFn, manifest.words.url, manifest.words.sha256);
      return CatalogWordsFile.parse(json).words;
    });
    this.words.catch(() => {
      this.words = null;
    });
    return this.words;
  }

  getBlocklist(): Promise<ReadonlySet<string>> {
    this.blocklist ??= this.getManifest().then(async (manifest) => {
      const json = await fetchJson(this.fetchFn, manifest.blocklist.url, manifest.blocklist.sha256);
      return new Set(CatalogBlocklistFile.parse(json).entries.map((entry) => entry.toLowerCase()));
    });
    this.blocklist.catch(() => {
      this.blocklist = null;
    });
    return this.blocklist;
  }
}

/** `count` uniform indexes below `n` by rejection sampling over 16-bit values. */
export function uniformIndexes(n: number, count: number): number[] {
  const limit = 65_536 - (65_536 % n);
  const out: number[] = [];
  const buffer = new Uint16Array(count * 2);
  while (out.length < count) {
    crypto.getRandomValues(buffer);
    for (const value of buffer) {
      if (value < limit && out.length < count) out.push(value % n);
    }
  }
  buffer.fill(0);
  return out;
}

// --- The API ----------------------------------------------------------------------------------------------------

type Pending =
  | { readonly kind: 'signup'; readonly dek: CryptoKey }
  | { readonly kind: 'login'; readonly kek: CryptoKey }
  | { readonly kind: 'recovery'; readonly kek: CryptoKey; readonly dek: CryptoKey | null }
  | { readonly kind: 'reset'; readonly dek: CryptoKey; readonly userId: string };

type PendingKind = Pending['kind'];

interface PendingEntry {
  pending: Pending;
  readonly expiresAt: number;
  readonly timer: ReturnType<typeof setTimeout>;
}

const fail = <E extends Exclude<CryptoError, 'weakPassphrase'>>(error: E) =>
  ({ ok: false, error }) as const;
const weak = (reason: PassphraseReason) =>
  ({ ok: false, error: 'weakPassphrase', reason }) as const;

/** Builds the crypto API. The worker exposes one instance; tests build their own with injected dependencies. */
export function createCryptoApi(deps: CryptoDeps = {}) {
  let ownDb: CastironDb | null = null;
  const getDb = deps.getDb ?? (() => (ownDb ??= createKeysDb()));
  const now = deps.now ?? Date.now;
  const clock = deps.clock ?? (() => performance.now());
  const lists = new DataLists(deps.fetch ?? ((url: string) => fetch(url)));
  const pending = new Map<string, PendingEntry>();

  function hold(value: Pending): string {
    const handle = crypto.randomUUID();
    const timer = setTimeout(() => {
      pending.delete(handle);
    }, HANDLE_TTL_MS);
    pending.set(handle, { pending: value, expiresAt: now() + HANDLE_TTL_MS, timer });
    return handle;
  }

  function release(handle: string): void {
    const entry = pending.get(handle);
    if (entry === undefined) return;
    clearTimeout(entry.timer);
    pending.delete(handle);
  }

  function peek<K extends PendingKind>(
    handle: string,
    kind: K,
  ): { entry: PendingEntry; value: Extract<Pending, { kind: K }> } | null {
    const entry = pending.get(handle);
    if (entry?.pending.kind !== kind) return null;
    if (now() >= entry.expiresAt) {
      release(handle);
      return null;
    }
    return { entry, value: entry.pending as Extract<Pending, { kind: K }> };
  }

  async function blocklistOrNull(): Promise<ReadonlySet<string> | null> {
    try {
      return await lists.getBlocklist();
    } catch {
      return null;
    }
  }

  async function checkPassphrase(
    passphrase: string,
    username: string | null,
  ): Promise<PassphraseCheck> {
    return checkPassphraseRules(passphrase, username, await blocklistOrNull());
  }

  /** The stored DEK when it belongs to `userId` (and `dekGen`, when given). */
  async function storedDek(userId: string, dekGen?: number) {
    const stored = await loadDek(getDb());
    if (stored?.userId !== userId) return null;
    if (dekGen !== undefined && stored.dekGen !== dekGen) return null;
    return stored;
  }

  /** Opens a wrapped DEK with a passphrase, for operations that prove the current passphrase. */
  async function openWithPassphrase(passphrase: string, keys: AccountKeys, extractable: boolean) {
    if (!isV1Kdf(keys.kdf)) return null;
    const salt = decodeWrapped(keys.salt);
    const wrapped = decodeWrapped(keys.wrappedDekPw);
    if (salt?.length !== SALT_BYTES || wrapped === null) return null;
    const { authKey, kek } = await derivePassphrase(passphrase, salt);
    const dek = await unwrapDek(wrapped, kek, extractable);
    return dek === null ? null : { authKey, dek };
  }

  return {
    /** Six EFF words, uniform by rejection sampling, joined with single spaces (U+0020). */
    async generatePassphrase(): Promise<string> {
      const words = await lists.getWords();
      return uniformIndexes(words.length, PASSPHRASE_WORDS)
        .map((index) => words[index] ?? '')
        .join(' ');
    },

    checkPassphrase,

    async prepareSignup(
      username: string,
      passphrase: string,
    ): Promise<CryptoResult<{ handle: string; body: KeyMaterialBody; recoveryKey: string }>> {
      const check = await checkPassphrase(passphrase, username);
      if (!check.ok) return weak(check.reason);
      const dek = await generateDek();
      const { material, kek } = await newPassphraseMaterial(passphrase, dek);
      const { kit, recoveryKey } = await newKit(dek);
      const stored = await toNonExtractable(material.wrappedDekPw, kek);
      const handle = hold({ kind: 'signup', dek: stored });
      return { ok: true, handle, body: { ...material, ...kit }, recoveryKey };
    },

    async commitSignup(handle: string, userId: string): Promise<CryptoResult<object>> {
      const found = peek(handle, 'signup');
      if (found === null) return fail('expired');
      await storeDek(getDb(), { userId, dekGen: 1, key: found.value.dek }, now());
      release(handle);
      return { ok: true };
    },

    async deriveLogin(
      passphrase: string,
      salt: string,
      kdf: Kdf,
    ): Promise<CryptoResult<{ handle: string; authKey: string }>> {
      const saltBytes = decodeWrapped(salt);
      if (!isV1Kdf(kdf) || saltBytes?.length !== SALT_BYTES) return fail('invalidKdf');
      const { authKey, kek } = await derivePassphrase(passphrase, saltBytes);
      return { ok: true, handle: hold({ kind: 'login', kek }), authKey };
    },

    async completeLogin(
      handle: string,
      userId: string,
      wrappedDekPw: string,
      dekGen: number,
    ): Promise<CryptoResult<object>> {
      const found = peek(handle, 'login');
      if (found === null) return fail('expired');
      release(handle);
      const wrapped = decodeWrapped(wrappedDekPw);
      const dek = wrapped === null ? null : await unwrapDek(wrapped, found.value.kek, false);
      if (dek === null) return fail('unwrapFailed');
      await storeDek(getDb(), { userId, dekGen, key: dek }, now());
      return { ok: true };
    },

    async prepareRecovery(
      recoveryKeyInput: string,
    ): Promise<CryptoResult<{ handle: string; recoveryAuthKey: string }>> {
      const canonical = normalizeRecoveryKey(recoveryKeyInput);
      if (canonical === null) return fail('invalidRecoveryKey');
      const { authKey, kek } = await deriveRecovery(canonical);
      return {
        ok: true,
        handle: hold({ kind: 'recovery', kek, dek: null }),
        recoveryAuthKey: authKey,
      };
    },

    /** The kit check: does `wrappedDekRec` open with this handle's recovery key? Always discards the handle. */
    async checkRecoveryKit(handle: string, wrappedDekRec: string): Promise<CryptoResult<object>> {
      const found = peek(handle, 'recovery');
      if (found === null) return fail('expired');
      release(handle);
      const wrapped = decodeWrapped(wrappedDekRec);
      const dek = wrapped === null ? null : await unwrapDek(wrapped, found.value.kek, false);
      return dek === null ? fail('unwrapFailed') : { ok: true };
    },

    async completeRecovery(
      handle: string,
      wrappedDekRec: string,
      newPassphrase: string,
      username: string,
    ): Promise<CryptoResult<{ body: KeyMaterialBody; recoveryKey: string }>> {
      const found = peek(handle, 'recovery');
      if (found === null) return fail('expired');
      const check = checkPassphraseRules(newPassphrase, username, await blocklistOrNull());
      if (!check.ok) return weak(check.reason);
      const wrapped = decodeWrapped(wrappedDekRec);
      const dek = wrapped === null ? null : await unwrapDek(wrapped, found.value.kek, true);
      if (dek === null) {
        release(handle);
        return fail('unwrapFailed');
      }
      const { material, kek } = await newPassphraseMaterial(newPassphrase, dek);
      const { kit, recoveryKey } = await newKit(dek);
      const stored = await toNonExtractable(material.wrappedDekPw, kek);
      found.entry.pending = { kind: 'recovery', kek: found.value.kek, dek: stored };
      return { ok: true, body: { ...material, ...kit }, recoveryKey };
    },

    async commitRecovery(
      handle: string,
      userId: string,
      dekGen: number,
    ): Promise<CryptoResult<object>> {
      const found = peek(handle, 'recovery');
      if (found?.value.dek == null) return fail('expired');
      await storeDek(getDb(), { userId, dekGen, key: found.value.dek }, now());
      release(handle);
      return { ok: true };
    },

    async preparePassphraseChange(
      oldPassphrase: string,
      newPassphrase: string,
      keys: AccountKeys,
      username: string,
    ): Promise<CryptoResult<{ body: PassphraseMaterial & { oldAuthKey: string } }>> {
      if (!isV1Kdf(keys.kdf)) return fail('invalidKdf');
      const check = checkPassphraseRules(newPassphrase, username, await blocklistOrNull());
      if (!check.ok) return weak(check.reason);
      const opened = await openWithPassphrase(oldPassphrase, keys, true);
      if (opened === null) return fail('unwrapFailed');
      const { material } = await newPassphraseMaterial(newPassphrase, opened.dek);
      return { ok: true, body: { oldAuthKey: opened.authKey, ...material } };
    },

    async prepareKitRotation(
      passphrase: string,
      keys: AccountKeys,
    ): Promise<CryptoResult<{ body: KitMaterial & { authKey: string }; recoveryKey: string }>> {
      if (!isV1Kdf(keys.kdf)) return fail('invalidKdf');
      const opened = await openWithPassphrase(passphrase, keys, true);
      if (opened === null) return fail('unwrapFailed');
      const { kit, recoveryKey } = await newKit(opened.dek);
      return { ok: true, body: { authKey: opened.authKey, ...kit }, recoveryKey };
    },

    async prepareReset(
      newPassphrase: string,
      username: string,
    ): Promise<CryptoResult<{ handle: string; body: KeyMaterialBody; recoveryKey: string }>> {
      const check = checkPassphraseRules(newPassphrase, username, await blocklistOrNull());
      if (!check.ok) return weak(check.reason);
      const current = await loadDek(getDb());
      if (current === null) return fail('noKey');
      const dek = await generateDek();
      const { material, kek } = await newPassphraseMaterial(newPassphrase, dek);
      const { kit, recoveryKey } = await newKit(dek);
      const stored = await toNonExtractable(material.wrappedDekPw, kek);
      const handle = hold({ kind: 'reset', dek: stored, userId: current.userId });
      return { ok: true, handle, body: { ...material, ...kit }, recoveryKey };
    },

    async commitReset(handle: string, dekGen: number): Promise<CryptoResult<object>> {
      const found = peek(handle, 'reset');
      if (found === null) return fail('expired');
      await storeDek(getDb(), { userId: found.value.userId, dekGen, key: found.value.dek }, now());
      release(handle);
      return { ok: true };
    },

    async encryptBatch(
      userId: string,
      dekGen: number,
      items: readonly EncryptItem[],
    ): Promise<CryptoResult<{ items: EncryptedItem[] }>> {
      const stored = await storedDek(userId, dekGen);
      if (stored === null) return fail('noKey');
      const out: EncryptedItem[] = [];
      for (const item of items) {
        out.push({ id: item.id, blob: await encryptRecord(stored.key, userId, dekGen, item) });
      }
      return { ok: true, items: out };
    },

    async decryptBatch(
      userId: string,
      items: readonly DecryptItem[],
    ): Promise<CryptoResult<{ items: DecryptedItem[] }>> {
      const stored = await storedDek(userId);
      if (stored === null) return fail('noKey');
      const out: DecryptedItem[] = [];
      for (const item of items)
        out.push(await decryptRecord(stored.key, stored.dekGen, userId, item));
      return { ok: true, items: out };
    },

    /** Drops one handle's pending material (for example after deriving an `authKey` only). */
    async release(handle: string): Promise<void> {
      release(handle);
      return Promise.resolve();
    },

    /** Drops every pending handle. The stored DEK is cleared separately (`db/keys.ts` `clearKeys`). */
    async forget(): Promise<void> {
      for (const handle of [...pending.keys()]) release(handle);
      return Promise.resolve();
    },

    /** Runs the real Argon2id once (v1 parameters, random input) and returns the milliseconds it took (§19 #3). */
    async benchmarkKdf(): Promise<number> {
      const input = toBase64url(randomBytes(24));
      const started = clock();
      const out = await argon2Passphrase(input, randomBytes(SALT_BYTES));
      const elapsed = clock() - started;
      out.fill(0);
      return Math.round(elapsed);
    },

    /** Pending handle count, for tests and Diagnostics; never the material. */
    async pendingCount(): Promise<number> {
      return Promise.resolve(pending.size);
    },
  };
}

export type CryptoApi = ReturnType<typeof createCryptoApi>;

// Expose only inside a dedicated worker; importing this module elsewhere (tests) has no side effects.
const workerScope = (globalThis as { WorkerGlobalScope?: abstract new () => unknown })
  .WorkerGlobalScope;
if (workerScope !== undefined && globalThis instanceof workerScope) {
  Comlink.expose(createCryptoApi());
  // The client drops a worker that never says it is ready (crypto-client.ts, K34).
  (globalThis as unknown as { postMessage(message: unknown): void }).postMessage({
    type: CRYPTO_READY_MESSAGE,
  });
}
