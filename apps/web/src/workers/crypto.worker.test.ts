// @vitest-environment node
/// <reference types="node" />
/**
 * Crypto worker tests (ARCHITECTURE §10, ADR-0005). The API runs in-process (`createCryptoApi`) against a
 * fake-indexeddb database, and every format is cross-checked against an independent implementation: Node's
 * `crypto.argon2Sync`, `hkdfSync` and `aes-256-gcm`. Argon2id runs with the real v1 parameters (64 MiB, t = 3).
 */
import { argon2Sync, createCipheriv, createDecipheriv, createHash, hkdfSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { V1_KDF, WRAPPED_DEK_BYTES } from '@castiron/core/sync';
import {
  clearKeys,
  createKeysDb,
  fromBase64url,
  loadDek,
  normalizeRecoveryKey,
  storeDek,
  toBase64url,
  type CastironDb,
} from '../db/keys.ts';
import {
  HANDLE_TTL_MS,
  INFO,
  PASSPHRASE_MAX,
  PASSPHRASE_MIN,
  checkPassphraseRules,
  createCryptoApi,
  decryptRecord,
  encryptRecord,
  hkdfBytes,
  uniformIndexes,
  unwrapDek,
  wrapDek,
  type AccountKeys,
  type CryptoApi,
  type CryptoDeps,
  type KeyMaterialBody,
} from './crypto.worker.ts';

const SLOW = 180_000;

// --- Data lists served from the committed fixtures ------------------------------------------------------------

const fixture = (name: string): Buffer =>
  readFileSync(new URL(`../../../../tools/data/fixtures/${name}`, import.meta.url));
const WORDS_BYTES = fixture('words.json');
const BLOCKLIST_BYTES = fixture('blocklist.json');
const WORDS: string[] = (JSON.parse(WORDS_BYTES.toString('utf8')) as { words: string[] }).words;
const BLOCKLIST: string[] = (JSON.parse(BLOCKLIST_BYTES.toString('utf8')) as { entries: string[] })
  .entries;
const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

function manifest(wordsHash = sha256(WORDS_BYTES)) {
  const entry = (url: string, hash: string, count: number) => ({ url, sha256: hash, count });
  return {
    format: 1,
    source: 'fixtures',
    foods: entry('/data/foods.json', '0'.repeat(64), 0),
    exercises: entry('/data/exercises.json', '0'.repeat(64), 0),
    words: entry('/data/words.test.json', wordsHash, WORDS.length),
    blocklist: entry('/data/blocklist.test.json', sha256(BLOCKLIST_BYTES), BLOCKLIST.length),
    upc: { release: '2026-10-29', shardCount: 1000, baseUrl: '/data/upc/2026-10-29/' },
  };
}

type DataFetch = NonNullable<CryptoDeps['fetch']>;

function dataFetch(options: { wordsHash?: string } = {}): DataFetch {
  return (url: string): Promise<Response> => {
    if (url === '/data/manifest.json') {
      return Promise.resolve(Response.json(manifest(options.wordsHash)));
    }
    if (url === '/data/words.test.json')
      return Promise.resolve(new Response(new Uint8Array(WORDS_BYTES)));
    if (url === '/data/blocklist.test.json')
      return Promise.resolve(new Response(new Uint8Array(BLOCKLIST_BYTES)));
    return Promise.resolve(new Response('missing', { status: 404 }));
  };
}

// --- Independent reference implementation (Node crypto) -------------------------------------------------------

function nodeArgon2(passphrase: string, salt: Uint8Array): Buffer {
  return argon2Sync('argon2id', {
    message: Buffer.from(passphrase.normalize('NFKC'), 'utf8'),
    nonce: salt,
    parallelism: V1_KDF.p,
    tagLength: 32,
    memory: V1_KDF.m,
    passes: V1_KDF.t,
  });
}

function nodeHkdf(ikm: Uint8Array, info: string, length = 32): Buffer {
  return Buffer.from(hkdfSync('sha256', ikm, Buffer.alloc(0), info, length));
}

function nodeOpen(key: Uint8Array, iv: Uint8Array, sealed: Uint8Array, aad?: Uint8Array): Buffer {
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  if (aad !== undefined) decipher.setAAD(aad);
  decipher.setAuthTag(sealed.subarray(sealed.length - 16));
  return Buffer.concat([decipher.update(sealed.subarray(0, sealed.length - 16)), decipher.final()]);
}

function nodeSeal(key: Uint8Array, iv: Uint8Array, plain: Uint8Array, aad?: Uint8Array): Buffer {
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  if (aad !== undefined) cipher.setAAD(aad);
  return Buffer.concat([cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
}

/** Opens `iv12 ‖ AES-GCM(kek, rawDek)` with Node. */
function nodeUnwrap(kekRaw: Uint8Array, wrapped: string): Buffer {
  const bytes = fromBase64url(wrapped);
  expect(bytes.length).toBe(WRAPPED_DEK_BYTES);
  return nodeOpen(kekRaw, bytes.subarray(0, 12), bytes.subarray(12));
}

const aad = (userId: string, id: string, dekGen: number) =>
  Buffer.from(`castiron:rec:v1|${userId}|${id}|${String(dekGen)}`, 'utf8');

/** Builds a v1 blob with Node from a raw DEK. */
function nodeBlob(
  dekRaw: Uint8Array,
  userId: string,
  id: string,
  dekGen: number,
  plain: string | Buffer,
): string {
  const header = Buffer.alloc(5);
  header[0] = 1;
  header.writeUInt32BE(dekGen, 1);
  const iv = Buffer.alloc(12, 7);
  const bytes = typeof plain === 'string' ? Buffer.from(plain, 'utf8') : plain;
  const sealed = nodeSeal(dekRaw, iv, bytes, aad(userId, id, dekGen));
  return toBase64url(Buffer.concat([header, iv, sealed]));
}

// --- Shared signup --------------------------------------------------------------------------------------------

let dbCounter = 0;
const dbs: CastironDb[] = [];
function freshDb(): CastironDb {
  dbCounter += 1;
  const db = createKeysDb(`crypto-worker-test-${String(dbCounter)}`);
  dbs.push(db);
  return db;
}

afterAll(async () => {
  for (const db of dbs) {
    db.close();
    await db.delete();
  }
});

afterEach(() => {
  vi.useRealTimers();
});

const USER = 'user-1';
const USERNAME = 'Lifter_01';
const PASSPHRASE = 'granite orbit velvet lantern meadow';
const RECORD = { id: 'r1', table: 'workouts', record: { id: 'r1', v: 1, note: 'Squats ✓' } };

let db: CastironDb;
let api: CryptoApi;
let signup: { handle: string; body: KeyMaterialBody; recoveryKey: string };
let keys: AccountKeys;
/** The raw DEK, recovered independently with Node from the signup body. */
let dekRaw: Buffer;

beforeAll(async () => {
  db = freshDb();
  api = createCryptoApi({ getDb: () => db, fetch: dataFetch() });
  const result = await api.prepareSignup(USERNAME, PASSPHRASE);
  if (!result.ok) throw new Error(`signup failed: ${result.error}`);
  signup = result;
  keys = {
    salt: result.body.salt,
    kdf: result.body.kdf,
    wrappedDekPw: result.body.wrappedDekPw,
    dekGen: 1,
  };
  const commit = await api.commitSignup(result.handle, USER);
  expect(commit.ok).toBe(true);
  const ikm = nodeArgon2(PASSPHRASE, fromBase64url(result.body.salt));
  dekRaw = nodeUnwrap(nodeHkdf(ikm, INFO.kek), result.body.wrappedDekPw);
}, SLOW);

// --- Known answers --------------------------------------------------------------------------------------------

describe('primitives', () => {
  it('HKDF matches RFC 5869 test case 3 (empty salt and info)', async () => {
    const okm = await hkdfBytes(new Uint8Array(22).fill(0x0b), '', 42);
    expect(Buffer.from(okm).toString('hex')).toBe(
      '8da4e775a563c18f715f802a063c5a31b8a11f5c5ee1879ec3454e5f3c738d2d9d201395faa4b61a96c8',
    );
  });

  it('HKDF with every info string matches Node', async () => {
    const ikm = new Uint8Array(32).map((_, i) => i);
    for (const info of Object.values(INFO)) {
      const ours = await hkdfBytes(new Uint8Array(ikm), info);
      expect(Buffer.from(ours).equals(nodeHkdf(ikm, info))).toBe(true);
    }
  });

  it('unwraps a DEK wrapped by Node, and Node opens our wrap', async () => {
    const kekRaw = Buffer.alloc(32, 3);
    const raw = Buffer.alloc(32, 9);
    const iv = Buffer.alloc(12, 1);
    const kek = await crypto.subtle.importKey('raw', kekRaw, 'AES-GCM', false, [
      'wrapKey',
      'unwrapKey',
    ]);
    const wrapped = new Uint8Array(Buffer.concat([iv, nodeSeal(kekRaw, iv, raw)]));
    const dek = await unwrapDek(wrapped, kek, true);
    if (dek === null) throw new Error('unwrap failed');
    expect(Buffer.from(await crypto.subtle.exportKey('raw', dek)).equals(raw)).toBe(true);
    expect(nodeUnwrap(kekRaw, toBase64url(await wrapDek(dek, kek))).equals(raw)).toBe(true);
    expect(await unwrapDek(wrapped.slice(1), kek, true)).toBeNull();
    const tampered = wrapped.slice();
    tampered[20] = (tampered[20] ?? 0) ^ 1;
    expect(await unwrapDek(tampered, kek, true)).toBeNull();
  });

  it('record blobs have the v1 layout and AAD, verified with Node', async () => {
    const raw = Buffer.alloc(32, 5);
    const dek = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
    const blob = await encryptRecord(dek, 'u9', 7, RECORD);
    const bytes = Buffer.from(fromBase64url(blob));
    expect(bytes[0]).toBe(1);
    expect(bytes.readUInt32BE(1)).toBe(7);
    const plain = nodeOpen(raw, bytes.subarray(5, 17), bytes.subarray(17), aad('u9', 'r1', 7));
    expect(JSON.parse(plain.toString('utf8'))).toEqual({ t: RECORD.table, r: RECORD.record });
    const opened = await decryptRecord(dek, 7, 'u9', { id: 'r1', blob });
    expect(opened).toEqual({ id: 'r1', ok: true, table: 'workouts', record: RECORD.record });
  });

  it(
    'the signup body is ADR-0005 exactly: Node derives the same auth keys and opens both wraps',
    () => {
      expect(signup.body.kdf).toEqual(V1_KDF);
      expect(fromBase64url(signup.body.salt)).toHaveLength(16);
      const ikm = nodeArgon2(PASSPHRASE, fromBase64url(signup.body.salt));
      expect(signup.body.authKey).toBe(toBase64url(nodeHkdf(ikm, INFO.auth)));
      expect(dekRaw).toHaveLength(32);
      const canonical = normalizeRecoveryKey(signup.recoveryKey);
      if (canonical === null) throw new Error('bad recovery key');
      expect(signup.recoveryKey).toMatch(/^[0-9A-HJKMNP-TV-Z]{5}(?:-[0-9A-HJKMNP-TV-Z]{5}){5}$/u);
      const recIkm = Buffer.from(canonical, 'utf8');
      expect(signup.body.recoveryAuthKey).toBe(toBase64url(nodeHkdf(recIkm, INFO.recoveryAuth)));
      const recDek = nodeUnwrap(nodeHkdf(recIkm, INFO.recoveryKek), signup.body.wrappedDekRec);
      expect(recDek.equals(dekRaw)).toBe(true);
    },
    SLOW,
  );

  it('stores the DEK non-extractable, and Node opens what encryptBatch writes', async () => {
    const stored = await loadDek(db);
    expect(stored?.userId).toBe(USER);
    expect(stored?.dekGen).toBe(1);
    expect(stored?.key.extractable).toBe(false);
    if (stored === null) throw new Error('no key');
    await expect(crypto.subtle.exportKey('raw', stored.key)).rejects.toThrow();
    const result = await api.encryptBatch(USER, 1, [RECORD]);
    if (!result.ok) throw new Error(result.error);
    const bytes = Buffer.from(fromBase64url(result.items[0]?.blob ?? ''));
    const plain = nodeOpen(dekRaw, bytes.subarray(5, 17), bytes.subarray(17), aad(USER, 'r1', 1));
    expect(JSON.parse(plain.toString('utf8'))).toEqual({ t: RECORD.table, r: RECORD.record });
  });
});

// --- Passphrase rules and the data lists ----------------------------------------------------------------------

describe('passphrase rules', () => {
  const list = new Set(BLOCKLIST.map((entry) => entry.toLowerCase()));
  const check = (pass: string, username: string | null = null) =>
    checkPassphraseRules(pass, username, list);

  it('counts code points after NFKC, 15 to 128', () => {
    expect(check('abcdefghijklmn')).toEqual({ ok: false, reason: 'tooShort' });
    expect(check('abcdefghijklmno')).toEqual({ ok: true });
    expect(check('ab'.repeat(64))).toEqual({ ok: true });
    expect(check('ab'.repeat(64) + 'c')).toEqual({ ok: false, reason: 'tooLong' });
    expect(PASSPHRASE_MIN).toBe(15);
    expect(PASSPHRASE_MAX).toBe(128);
    // Emoji are one code point each (two UTF-16 units): 15 of them pass, 14 do not.
    expect(check('🏋️'.slice(0, 2).repeat(15))).toEqual({ ok: false, reason: 'repeated' });
    expect(check('🍎🍐'.repeat(7))).toEqual({ ok: false, reason: 'tooShort' });
    expect(check('🍎🍐'.repeat(7) + '🍎')).toEqual({ ok: true });
    // The ligature ﬀ is one character typed but two after NFKC.
    expect(check('ﬀa'.repeat(4))).toEqual({ ok: false, reason: 'tooShort' });
    expect(check('ﬀa'.repeat(5))).toEqual({ ok: true });
  });

  it('refuses one repeated character, the username and blocklisted entries in any case', () => {
    expect(check('a'.repeat(20))).toEqual({ ok: false, reason: 'repeated' });
    expect(check('my lifter_01 passphrase', USERNAME)).toEqual({
      ok: false,
      reason: 'containsUsername',
    });
    expect(check('MY LIFTER_01 PASSPHRASE', ' lifter_01 ')).toEqual({
      ok: false,
      reason: 'containsUsername',
    });
    const entry = BLOCKLIST.find((value) => value.length >= 15 && /[a-z]/u.test(value));
    if (entry === undefined) throw new Error('no usable blocklist entry');
    expect(check(entry)).toEqual({ ok: false, reason: 'common' });
    expect(check(entry.toUpperCase())).toEqual({ ok: false, reason: 'common' });
    expect(checkPassphraseRules('abcdefghijklmno', null, null)).toEqual({
      ok: false,
      reason: 'unavailable',
    });
  });

  it('checkPassphrase reports unavailable while the blocklist cannot load, then recovers', async () => {
    let up = false;
    const fetch = dataFetch();
    const local = createCryptoApi({
      getDb: freshDb,
      fetch: (url) => (up ? fetch(url) : Promise.reject(new TypeError('offline'))),
    });
    expect(await local.checkPassphrase('abcdefghijklmno', null)).toEqual({
      ok: false,
      reason: 'unavailable',
    });
    up = true;
    expect(await local.checkPassphrase('abcdefghijklmno', null)).toEqual({ ok: true });
    const signupWeak = await local.prepareSignup('someone', 'short');
    expect(signupWeak).toEqual({ ok: false, error: 'weakPassphrase', reason: 'tooShort' });
  });

  it('a word list whose hash does not match is refused', async () => {
    const local = createCryptoApi({
      getDb: freshDb,
      fetch: dataFetch({ wordsHash: 'a'.repeat(64) }),
    });
    await expect(local.generatePassphrase()).rejects.toThrow('data.hash');
  });

  it('generates six list words joined by single spaces that pass the rules', async () => {
    const words = new Set(WORDS);
    for (let i = 0; i < 20; i += 1) {
      const pass = await api.generatePassphrase();
      const parts = pass.split(' ');
      expect(parts).toHaveLength(6);
      for (const part of parts) expect(words.has(part)).toBe(true);
      expect(await api.checkPassphrase(pass, USERNAME)).toEqual({ ok: true });
    }
  });

  it('samples word indexes uniformly by rejecting values above the largest multiple', () => {
    // 65536 mod 7776 = 3328, so 16-bit values from 62208 up are rejected.
    const values = [62_208, 65_535, 7_776, 3, 62_207, 0, 0, 0, 0, 0, 0, 0];
    let call = 0;
    vi.spyOn(crypto, 'getRandomValues').mockImplementation((array) => {
      const target = array as Uint16Array;
      for (let i = 0; i < target.length; i += 1) target[i] = values[call * target.length + i] ?? 1;
      call += 1;
      return array;
    });
    expect(uniformIndexes(7776, 3)).toEqual([0, 3, 62_207 % 7776]);
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 9000 }), (n) => {
        vi.restoreAllMocks();
        const out = uniformIndexes(n, 6);
        return out.length === 6 && out.every((i) => Number.isInteger(i) && i >= 0 && i < n);
      }),
    );
  });
});

// --- Flows ----------------------------------------------------------------------------------------------------

describe('login', () => {
  it(
    'derives the signup auth key, stores the DEK, and a different separator is a different passphrase',
    async () => {
      const local = freshDb();
      const other = createCryptoApi({ getDb: () => local, fetch: dataFetch() });
      const login = await other.deriveLogin(PASSPHRASE, keys.salt, keys.kdf);
      if (!login.ok) throw new Error(login.error);
      expect(login.authKey).toBe(signup.body.authKey);
      expect(await other.completeLogin(login.handle, USER, keys.wrappedDekPw, 1)).toEqual({
        ok: true,
      });
      expect((await loadDek(local))?.userId).toBe(USER);
      expect(await other.pendingCount()).toBe(0);

      const hyphens = await other.deriveLogin(PASSPHRASE.replaceAll(' ', '-'), keys.salt, keys.kdf);
      if (!hyphens.ok) throw new Error(hyphens.error);
      expect(hyphens.authKey).not.toBe(signup.body.authKey);
      expect(await other.completeLogin(hyphens.handle, USER, keys.wrappedDekPw, 1)).toEqual({
        ok: false,
        error: 'unwrapFailed',
      });
      // The handle is spent either way.
      expect(await other.completeLogin(hyphens.handle, USER, keys.wrappedDekPw, 1)).toEqual({
        ok: false,
        error: 'expired',
      });
    },
    SLOW,
  );

  it('refuses other KDF parameters and bad salts before deriving anything', async () => {
    const bad = { ...keys.kdf, m: 1024 } as unknown as AccountKeys['kdf'];
    expect(await api.deriveLogin(PASSPHRASE, keys.salt, bad)).toEqual({
      ok: false,
      error: 'invalidKdf',
    });
    expect(await api.deriveLogin(PASSPHRASE, 'AAAA', keys.kdf)).toEqual({
      ok: false,
      error: 'invalidKdf',
    });
    expect(await api.deriveLogin(PASSPHRASE, '***', keys.kdf)).toEqual({
      ok: false,
      error: 'invalidKdf',
    });
  });
});

describe('handles', () => {
  it('expire after 10 minutes, are typed, and forget drops them all', async () => {
    let now = 1_000_000;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const local = createCryptoApi({ getDb: freshDb, fetch: dataFetch(), now: () => now });
    const first = await local.prepareRecovery(signup.recoveryKey);
    if (!first.ok) throw new Error(first.error);
    now += HANDLE_TTL_MS;
    expect(await local.checkRecoveryKit(first.handle, signup.body.wrappedDekRec)).toEqual({
      ok: false,
      error: 'expired',
    });
    const second = await local.prepareRecovery(signup.recoveryKey);
    if (!second.ok) throw new Error(second.error);
    expect(await local.pendingCount()).toBe(1);
    vi.advanceTimersByTime(HANDLE_TTL_MS);
    expect(await local.pendingCount()).toBe(0);

    const third = await local.prepareRecovery(signup.recoveryKey);
    if (!third.ok) throw new Error(third.error);
    // A recovery handle is not a signup, login or reset handle.
    expect(await local.commitSignup(third.handle, USER)).toEqual({ ok: false, error: 'expired' });
    expect(await local.completeLogin(third.handle, USER, keys.wrappedDekPw, 1)).toEqual({
      ok: false,
      error: 'expired',
    });
    expect(await local.commitReset(third.handle, 2)).toEqual({ ok: false, error: 'expired' });
    // A recovery handle without a completed recovery cannot be committed.
    expect(await local.commitRecovery(third.handle, USER, 1)).toEqual({
      ok: false,
      error: 'expired',
    });
    await local.release(third.handle);
    await local.release('unknown');
    expect(await local.pendingCount()).toBe(0);
    await local.prepareRecovery(signup.recoveryKey);
    await local.prepareRecovery(signup.recoveryKey);
    expect(await local.pendingCount()).toBe(2);
    await local.forget();
    expect(await local.pendingCount()).toBe(0);
  });
});

describe('recovery', () => {
  it(
    'checks the kit, recovers with a new passphrase and keeps the same DEK',
    async () => {
      expect(await api.prepareRecovery('not a key')).toEqual({
        ok: false,
        error: 'invalidRecoveryKey',
      });
      const wrongKey = await api.prepareRecovery('0'.repeat(30));
      if (!wrongKey.ok) throw new Error(wrongKey.error);
      expect(await api.checkRecoveryKit(wrongKey.handle, signup.body.wrappedDekRec)).toEqual({
        ok: false,
        error: 'unwrapFailed',
      });

      const typed = signup.recoveryKey.toLowerCase().replaceAll('-', ' ');
      const kit = await api.prepareRecovery(typed);
      if (!kit.ok) throw new Error(kit.error);
      expect(kit.recoveryAuthKey).toBe(signup.body.recoveryAuthKey);
      expect(await api.checkRecoveryKit(kit.handle, signup.body.wrappedDekRec)).toEqual({
        ok: true,
      });
      expect(await api.pendingCount()).toBe(0);

      const local = freshDb();
      const other = createCryptoApi({ getDb: () => local, fetch: dataFetch() });
      const rec = await other.prepareRecovery(signup.recoveryKey);
      if (!rec.ok) throw new Error(rec.error);
      expect(
        await other.completeRecovery(rec.handle, signup.body.wrappedDekRec, 'tiny', USERNAME),
      ).toEqual({
        ok: false,
        error: 'weakPassphrase',
        reason: 'tooShort',
      });
      expect(
        await other.completeRecovery(
          rec.handle,
          signup.body.wrappedDekRec,
          'my lifter_01 secret phrase',
          USERNAME,
        ),
      ).toEqual({ ok: false, error: 'weakPassphrase', reason: 'containsUsername' });
      const newPass = 'copper willow anthem quiet harbor';
      const done = await other.completeRecovery(
        rec.handle,
        signup.body.wrappedDekRec,
        newPass,
        USERNAME,
      );
      if (!done.ok) throw new Error(done.error);
      expect(done.recoveryKey).not.toBe(signup.recoveryKey);
      expect(await other.commitRecovery(rec.handle, USER, 1)).toEqual({ ok: true });
      expect(await other.commitRecovery(rec.handle, USER, 1)).toEqual({
        ok: false,
        error: 'expired',
      });

      const ikm = nodeArgon2(newPass, fromBase64url(done.body.salt));
      expect(done.body.authKey).toBe(toBase64url(nodeHkdf(ikm, INFO.auth)));
      expect(nodeUnwrap(nodeHkdf(ikm, INFO.kek), done.body.wrappedDekPw).equals(dekRaw)).toBe(true);
      const newCanonical = normalizeRecoveryKey(done.recoveryKey) ?? '';
      const recIkm = Buffer.from(newCanonical, 'utf8');
      expect(
        nodeUnwrap(nodeHkdf(recIkm, INFO.recoveryKek), done.body.wrappedDekRec).equals(dekRaw),
      ).toBe(true);
      // The recovered device opens records written before.
      const sealed = await api.encryptBatch(USER, 1, [RECORD]);
      if (!sealed.ok) throw new Error(sealed.error);
      const opened = await other.decryptBatch(USER, sealed.items);
      expect(opened).toEqual({
        ok: true,
        items: [{ id: 'r1', ok: true, table: 'workouts', record: RECORD.record }],
      });

      const wrongWrap = await other.prepareRecovery(signup.recoveryKey);
      if (!wrongWrap.ok) throw new Error(wrongWrap.error);
      expect(
        await other.completeRecovery(wrongWrap.handle, keys.wrappedDekPw, newPass, USERNAME),
      ).toEqual({
        ok: false,
        error: 'unwrapFailed',
      });
    },
    SLOW,
  );
});

describe('passphrase change and kit rotation', () => {
  it(
    'rewraps the same DEK under the new passphrase and proves the old one',
    async () => {
      const newPass = 'saffron pebble tundra violin cobalt';
      expect(
        await api.preparePassphraseChange(PASSPHRASE, 'aaaaaaaaaaaaaaaaaaaa', keys, USERNAME),
      ).toEqual({
        ok: false,
        error: 'weakPassphrase',
        reason: 'repeated',
      });
      expect(
        await api.preparePassphraseChange(PASSPHRASE, 'my LIFTER_01 secret phrase', keys, USERNAME),
      ).toEqual({ ok: false, error: 'weakPassphrase', reason: 'containsUsername' });
      const bad = { ...keys, kdf: { ...keys.kdf, t: 2 } } as unknown as AccountKeys;
      expect(await api.preparePassphraseChange(PASSPHRASE, newPass, bad, USERNAME)).toEqual({
        ok: false,
        error: 'invalidKdf',
      });
      const change = await api.preparePassphraseChange(PASSPHRASE, newPass, keys, USERNAME);
      if (!change.ok) throw new Error(change.error);
      expect(change.body.oldAuthKey).toBe(signup.body.authKey);
      expect(change.body.salt).not.toBe(keys.salt);
      const ikm = nodeArgon2(newPass, fromBase64url(change.body.salt));
      expect(change.body.authKey).toBe(toBase64url(nodeHkdf(ikm, INFO.auth)));
      expect(nodeUnwrap(nodeHkdf(ikm, INFO.kek), change.body.wrappedDekPw).equals(dekRaw)).toBe(
        true,
      );
      expect(
        await api.preparePassphraseChange('wrong passphrase entirely', newPass, keys, USERNAME),
      ).toEqual(
        {
          ok: false,
          error: 'unwrapFailed',
        },
      );
    },
    SLOW,
  );

  it(
    'rotates the kit with a fresh key that opens the same DEK',
    async () => {
      const bad = { ...keys, kdf: { ...keys.kdf, p: 4 } } as unknown as AccountKeys;
      expect(await api.prepareKitRotation(PASSPHRASE, bad)).toEqual({
        ok: false,
        error: 'invalidKdf',
      });
      const rotation = await api.prepareKitRotation(PASSPHRASE, keys);
      if (!rotation.ok) throw new Error(rotation.error);
      expect(rotation.body.authKey).toBe(signup.body.authKey);
      expect(rotation.recoveryKey).not.toBe(signup.recoveryKey);
      const canonical = normalizeRecoveryKey(rotation.recoveryKey) ?? '';
      const recIkm = Buffer.from(canonical, 'utf8');
      expect(rotation.body.recoveryAuthKey).toBe(toBase64url(nodeHkdf(recIkm, INFO.recoveryAuth)));
      expect(
        nodeUnwrap(nodeHkdf(recIkm, INFO.recoveryKek), rotation.body.wrappedDekRec).equals(dekRaw),
      ).toBe(true);
      const corrupt = { ...keys, wrappedDekPw: 'AAAA' };
      expect(await api.prepareKitRotation(PASSPHRASE, corrupt)).toEqual({
        ok: false,
        error: 'unwrapFailed',
      });
    },
    SLOW,
  );
});

describe('reset', () => {
  it(
    'needs a stored key, then replaces it with a new DEK at the new generation',
    async () => {
      const local = freshDb();
      const other = createCryptoApi({ getDb: () => local, fetch: dataFetch() });
      const newPass = 'marble falcon ripple sequoia ember';
      expect(await other.prepareReset(newPass, USERNAME)).toEqual({ ok: false, error: 'noKey' });
      expect(await other.prepareReset('x', USERNAME)).toEqual({
        ok: false,
        error: 'weakPassphrase',
        reason: 'tooShort',
      });
      expect(await other.prepareReset('my lifter_01 secret phrase', USERNAME)).toEqual({
        ok: false,
        error: 'weakPassphrase',
        reason: 'containsUsername',
      });

      const before = await loadDek(db);
      if (before === null) throw new Error('no key');
      await storeDek(local, before);
      const oldBlob = await other.encryptBatch(USER, 1, [RECORD]);
      if (!oldBlob.ok) throw new Error(oldBlob.error);

      const reset = await other.prepareReset(newPass, USERNAME);
      if (!reset.ok) throw new Error(reset.error);
      const ikm = nodeArgon2(newPass, fromBase64url(reset.body.salt));
      const newRaw = nodeUnwrap(nodeHkdf(ikm, INFO.kek), reset.body.wrappedDekPw);
      expect(newRaw.equals(dekRaw)).toBe(false);
      expect(await other.commitReset(reset.handle, 2)).toEqual({ ok: true });
      const after = await loadDek(local);
      expect(after?.dekGen).toBe(2);
      expect(after?.userId).toBe(USER);
      expect(after?.key.extractable).toBe(false);
      expect(await other.decryptBatch(USER, oldBlob.items)).toEqual({
        ok: true,
        items: [{ id: 'r1', ok: false, error: 'keyGen' }],
      });
      expect(await other.encryptBatch(USER, 1, [RECORD])).toEqual({ ok: false, error: 'noKey' });
      const fresh = await other.encryptBatch(USER, 2, [RECORD]);
      if (!fresh.ok) throw new Error(fresh.error);
      const bytes = Buffer.from(fromBase64url(fresh.items[0]?.blob ?? ''));
      expect(bytes.readUInt32BE(1)).toBe(2);
      expect(
        nodeOpen(newRaw, bytes.subarray(5, 17), bytes.subarray(17), aad(USER, 'r1', 2)).length,
      ).toBeGreaterThan(0);
    },
    SLOW,
  );
});

// --- Record encryption ----------------------------------------------------------------------------------------

describe('record encryption', () => {
  async function sealOne(id = 'r1', record: unknown = RECORD.record, table = 'workouts') {
    const result = await api.encryptBatch(USER, 1, [{ id, table, record }]);
    if (!result.ok) throw new Error(result.error);
    return result.items[0]?.blob ?? '';
  }
  async function open(item: { id: string; blob: string; expectedTable?: string }) {
    const result = await api.decryptBatch(USER, [item]);
    if (!result.ok) throw new Error(result.error);
    return result.items[0];
  }

  it('round-trips any JSON object', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.dictionary(fc.string(), fc.jsonValue(), { maxKeys: 6 }),
        fc.uuid(),
        async (record, id) => {
          const expected: unknown = JSON.parse(JSON.stringify(record));
          const blob = await sealOne(id, record);
          expect(await open({ id, blob, expectedTable: 'workouts' })).toEqual({
            id,
            ok: true,
            table: 'workouts',
            record: expected,
          });
        },
      ),
      { numRuns: 40 },
    );
  });

  it('fails closed with format, keyGen or decrypt, never a throw', async () => {
    const blob = await sealOne();
    const bytes = fromBase64url(blob);
    const flip = (index: number) => {
      const copy = bytes.slice();
      copy[index] = (copy[index] ?? 0) ^ 1;
      return toBase64url(copy);
    };
    expect(await open({ id: 'r1', blob: flip(bytes.length - 1) })).toEqual({
      id: 'r1',
      ok: false,
      error: 'decrypt',
    });
    expect(await open({ id: 'r1', blob: flip(10) })).toEqual({
      id: 'r1',
      ok: false,
      error: 'decrypt',
    });
    // Moved to another record id (AAD), or the same id under the wrong table: indistinguishable from forgery.
    expect(await open({ id: 'r2', blob })).toEqual({ id: 'r2', ok: false, error: 'decrypt' });
    expect(await open({ id: 'r1', blob, expectedTable: 'meals' })).toEqual({
      id: 'r1',
      ok: false,
      error: 'decrypt',
    });
    expect(await open({ id: 'r1', blob: flip(0) })).toEqual({
      id: 'r1',
      ok: false,
      error: 'format',
    });
    expect(await open({ id: 'r1', blob: blob.slice(0, 40) })).toEqual({
      id: 'r1',
      ok: false,
      error: 'format',
    });
    expect(await open({ id: 'r1', blob: '!!!!' })).toEqual({
      id: 'r1',
      ok: false,
      error: 'format',
    });
    expect(await open({ id: 'r1', blob: flip(4) })).toEqual({
      id: 'r1',
      ok: false,
      error: 'keyGen',
    });
  });

  it('rejects well-encrypted plaintexts that are not {t, r}', async () => {
    const bad = [
      '[1,2]',
      '{"t":"workouts"}',
      '{"t":1,"r":{}}',
      '{"t":"workouts","r":[]}',
      '{"t":"a","r":{},"x":1}',
      'not json',
    ];
    for (const plain of bad) {
      const blob = nodeBlob(dekRaw, USER, 'r1', 1, plain);
      expect(await open({ id: 'r1', blob })).toEqual({ id: 'r1', ok: false, error: 'decrypt' });
    }
    for (const plain of [Buffer.alloc(0), Buffer.from([0x7b, 0xff, 0xfe, 0x7d])]) {
      const blob = nodeBlob(dekRaw, USER, 'r1', 1, plain);
      expect(await open({ id: 'r1', blob })).toEqual({ id: 'r1', ok: false, error: 'decrypt' });
    }
    const good = nodeBlob(dekRaw, USER, 'r1', 1, '{"t":"meals","r":{"a":1}}');
    expect(await open({ id: 'r1', blob: good })).toEqual({
      id: 'r1',
      ok: true,
      table: 'meals',
      record: { a: 1 },
    });
  });

  it('refuses another user and a missing key', async () => {
    expect(await api.encryptBatch('someone-else', 1, [RECORD])).toEqual({
      ok: false,
      error: 'noKey',
    });
    expect(await api.decryptBatch('someone-else', [])).toEqual({ ok: false, error: 'noKey' });
    const local = freshDb();
    const other = createCryptoApi({ getDb: () => local, fetch: dataFetch() });
    expect(await other.decryptBatch(USER, [])).toEqual({ ok: false, error: 'noKey' });
    const stored = await loadDek(db);
    if (stored === null) throw new Error('no key');
    await storeDek(local, stored);
    expect((await other.decryptBatch(USER, [])).ok).toBe(true);
    await clearKeys(local);
    expect(await other.decryptBatch(USER, [])).toEqual({ ok: false, error: 'noKey' });
  });
});

describe('benchmarkKdf', () => {
  it(
    'times one real Argon2id run with the monotonic clock',
    async () => {
      const ticks = [100, 1334.6];
      const local = createCryptoApi({
        getDb: freshDb,
        fetch: dataFetch(),
        clock: () => ticks.shift() ?? 0,
      });
      expect(await local.benchmarkKdf()).toBe(1235);
    },
    SLOW,
  );
});
