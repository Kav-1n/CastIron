import { V1_KDF } from '@castiron/core/sync';
import blocklistRaw from '../../../../tools/data/fixtures/blocklist.json?raw';
import wordsRaw from '../../../../tools/data/fixtures/words.json?raw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  RECOVERY_ALPHABET,
  RECOVERY_KEY_LENGTH,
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
  argon2Passphrase,
  checkPassphraseRules,
  createCryptoApi,
  decryptRecord,
  encryptRecord,
  hkdfBytes,
} from './crypto.worker.ts';

vi.setConfig({ testTimeout: 120_000 });

const encoder = new TextEncoder();
const WORDS_BYTES = encoder.encode(wordsRaw);
const BLOCKLIST_BYTES = encoder.encode(blocklistRaw);
const WORD_COUNT = (JSON.parse(wordsRaw) as { words: unknown[] }).words.length;
const BLOCKLIST_ENTRIES = (JSON.parse(blocklistRaw) as { entries: string[] }).entries;

async function sha256Hex(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
}

function fixtureFetch(): (url: string) => Promise<Response> {
  return async (url: string) => {
    if (url === '/data/manifest.json') {
      const entry = (path: string, hash: string, count: number) => ({
        url: path,
        sha256: hash,
        count,
      });
      return Response.json({
        format: 1,
        source: 'fixtures',
        foods: entry('/data/foods.json', '0'.repeat(64), 0),
        exercises: entry('/data/exercises.json', '0'.repeat(64), 0),
        words: entry('/data/words.test.json', await sha256Hex(WORDS_BYTES), WORD_COUNT),
        blocklist: entry(
          '/data/blocklist.test.json',
          await sha256Hex(BLOCKLIST_BYTES),
          BLOCKLIST_ENTRIES.length,
        ),
        upc: { release: '2026-10-29', shardCount: 1000, baseUrl: '/data/upc/2026-10-29/' },
      });
    }
    if (url === '/data/words.test.json') return new Response(WORDS_BYTES.slice());
    if (url === '/data/blocklist.test.json') return new Response(BLOCKLIST_BYTES.slice());
    return new Response('missing', { status: 404 });
  };
}

const dbs: CastironDb[] = [];
function openTestKeysDb(tag: string): CastironDb {
  const db = createKeysDb(`castiron-crypto-sec-${tag}-${crypto.randomUUID()}`);
  dbs.push(db);
  return db;
}

afterEach(async () => {
  for (const db of dbs.splice(0)) {
    db.close();
    await db.delete();
  }
});

describe('client cryptographic controls (ARCHITECTURE §10, ADR-0005)', () => {
  it('[SEC-7] [SEC-29] pins Argon2id (m=65536, t=3, p=1, 32 bytes) and the four domain-separated HKDF info strings', async () => {
    expect(V1_KDF).toEqual({
      alg: 'argon2id',
      v: 19,
      m: 65_536,
      t: 3,
      p: 1,
    });
    expect(INFO).toEqual({
      auth: 'castiron/auth/v1',
      kek: 'castiron/kek/v1',
      recoveryAuth: 'castiron/recovery-auth/v1',
      recoveryKek: 'castiron/recovery-kek/v1',
    });

    const salt = new Uint8Array(16).fill(0x42);
    // Compatibility-equivalent NFKC forms (fullwidth vs ASCII) derive identical 32-byte Argon2id output.
    const outAscii = await argon2Passphrase('copper lantern marrow orbit', salt);
    const outFullwidth = await argon2Passphrase('\uFF43opper lantern marrow orbit', salt);
    expect(outAscii.byteLength).toBe(32);
    expect(toBase64url(outAscii)).toBe(toBase64url(outFullwidth));

    // All four HKDF info strings derive mutually distinct 32-byte keys from the same IKM.
    const ikm = new Uint8Array(32).fill(0x7a);
    const derived = await Promise.all([
      hkdfBytes(ikm, INFO.auth),
      hkdfBytes(ikm, INFO.kek),
      hkdfBytes(ikm, INFO.recoveryAuth),
      hkdfBytes(ikm, INFO.recoveryKek),
    ]);
    const uniqueHex = new Set(derived.map((buf) => toBase64url(buf)));
    expect(uniqueHex.size).toBe(4);
    for (const buf of derived) expect(buf.byteLength).toBe(32);
  });

  it('[SEC-29] generates 10,000 unique 12-byte random IVs with zero collisions during record encryption', async () => {
    const dek = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ]);
    const userId = '11111111-1111-4111-8111-111111111111';
    const recordId = '22222222-2222-4222-8222-222222222222';
    const ivSet = new Set<string>();

    for (let i = 0; i < 10_000; i += 1) {
      const blob = await encryptRecord(dek, userId, 1, {
        id: recordId,
        table: 'waterLogs',
        record: { id: recordId, v: i },
      });
      const bytes = fromBase64url(blob);
      // Format v1: byte 0 = 0x01, bytes 1..4 = dekGen BE, bytes 5..16 = 12-byte IV.
      expect(bytes[0]).toBe(0x01);
      const ivSlice = bytes.subarray(5, 17);
      expect(ivSlice.byteLength).toBe(12);
      ivSet.add(toBase64url(ivSlice));
    }

    expect(ivSet.size).toBe(10_000);
  });

  it('[SEC-8] binds userId, recordId, dekGen, and table inside AAD/ciphertext so swapped blobs fail closed', async () => {
    const dek = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ]);
    const userA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const userB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const rec1 = '11111111-1111-4111-8111-111111111111';
    const rec2 = '22222222-2222-4222-8222-222222222222';

    const blob = await encryptRecord(dek, userA, 1, {
      id: rec1,
      table: 'waterLogs',
      record: { id: rec1, amountMl: 500 },
    });

    // Valid decrypt succeeds.
    const valid = await decryptRecord(dek, 1, userA, {
      id: rec1,
      blob,
      expectedTable: 'waterLogs',
    });
    expect(valid).toEqual({
      id: rec1,
      ok: true,
      table: 'waterLogs',
      record: { id: rec1, amountMl: 500 },
    });

    // Swapped userId fails AAD.
    expect(await decryptRecord(dek, 1, userB, { id: rec1, blob })).toEqual({
      id: rec1,
      ok: false,
      error: 'decrypt',
    });

    // Swapped recordId fails AAD.
    expect(await decryptRecord(dek, 1, userA, { id: rec2, blob })).toEqual({
      id: rec2,
      ok: false,
      error: 'decrypt',
    });

    // Swapped dekGen in header fails keyGen if stored dekGen is 1, and fails AAD if stored dekGen is 2 with same key!
    const tamperedBytes = fromBase64url(blob);
    new DataView(
      tamperedBytes.buffer,
      tamperedBytes.byteOffset,
      tamperedBytes.byteLength,
    ).setUint32(1, 2, false);
    const tamperedGenBlob = toBase64url(tamperedBytes);
    expect(await decryptRecord(dek, 1, userA, { id: rec1, blob: tamperedGenBlob })).toEqual({
      id: rec1,
      ok: false,
      error: 'keyGen',
    });
    expect(await decryptRecord(dek, 2, userA, { id: rec1, blob: tamperedGenBlob })).toEqual({
      id: rec1,
      ok: false,
      error: 'decrypt',
    });

    // Swapped expectedTable fails closed with the exact same 'decrypt' error code as AEAD forgery.
    expect(
      await decryptRecord(dek, 1, userA, {
        id: rec1,
        blob,
        expectedTable: 'workouts',
      }),
    ).toEqual({
      id: rec1,
      ok: false,
      error: 'decrypt',
    });
  });

  it('[SEC-15] stores the DEK as a non-extractable CryptoKey in IndexedDB, rejects exportKey, and expires/forgets handles', async () => {
    const db = openTestKeysDb('nonextractable');
    let clockNow = 1_700_000_000_000;
    const api = createCryptoApi({
      getDb: () => db,
      fetch: fixtureFetch(),
      now: () => clockNow,
    });

    // Extractable CryptoKey is refused by storeDek().
    const extractableKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, [
      'encrypt',
      'decrypt',
    ]);
    await expect(
      storeDek(db, { userId: 'u1', dekGen: 1, key: extractableKey }, clockNow),
    ).rejects.toThrow(TypeError);

    // Real signup stores a non-extractable CryptoKey; exportKey('raw') and exportKey('jwk') both reject!
    const prepared = await api.prepareSignup('sec15user', 'velvet lantern copper marrow');
    expect(prepared.ok).toBe(true);
    if (!prepared.ok) throw new Error('signup failed');

    expect(await api.commitSignup(prepared.handle, '11111111-1111-4111-8111-111111111111')).toEqual(
      {
        ok: true,
      },
    );
    // Single-use handle: second commit fails with 'expired'.
    expect(await api.commitSignup(prepared.handle, '11111111-1111-4111-8111-111111111111')).toEqual(
      {
        ok: false,
        error: 'expired',
      },
    );

    const loaded = await loadDek(db);
    expect(loaded).not.toBeNull();
    if (loaded === null) throw new Error('expected stored DEK');
    expect(loaded.key.extractable).toBe(false);
    await expect(crypto.subtle.exportKey('raw', loaded.key)).rejects.toThrow();
    await expect(crypto.subtle.exportKey('jwk', loaded.key)).rejects.toThrow();

    // Handle TTL expiry (10 minutes): advancing clock by HANDLE_TTL_MS invalidates pending handle.
    expect(HANDLE_TTL_MS).toBe(10 * 60 * 1000);
    const prep2 = await api.prepareSignup('sec15user2', 'velvet lantern copper marrow');
    if (!prep2.ok) throw new Error('prep2 failed');
    clockNow += HANDLE_TTL_MS;
    expect(await api.commitSignup(prep2.handle, '22222222-2222-4222-8222-222222222222')).toEqual({
      ok: false,
      error: 'expired',
    });

    // forget() immediately clears all pending handles.
    const prep3 = await api.prepareSignup('sec15user3', 'velvet lantern copper marrow');
    if (!prep3.ok) throw new Error('prep3 failed');
    expect(await api.pendingCount()).toBe(1);
    await api.forget();
    expect(await api.pendingCount()).toBe(0);
    expect(await api.commitSignup(prep3.handle, '33333333-3333-4333-8333-333333333333')).toEqual({
      ok: false,
      error: 'expired',
    });
  });

  it('[SEC-16] enforces NFKC 15–128 char passphrase rules, blocklist, username ban, and Crockford recovery-key normalization', async () => {
    const blocklist = new Set(BLOCKLIST_ENTRIES.map((e) => e.toLowerCase()));
    blocklist.add('correcthorsebatterystaple');

    expect(PASSPHRASE_MIN).toBe(15);
    expect(PASSPHRASE_MAX).toBe(128);

    // 14 chars -> tooShort; 15 chars -> ok; 128 chars -> ok; 129 chars -> tooLong.
    expect(checkPassphraseRules('a'.repeat(13) + 'b', 'alice', blocklist)).toEqual({
      ok: false,
      reason: 'tooShort',
    });
    expect(checkPassphraseRules('a'.repeat(14) + 'b', 'alice', blocklist)).toEqual({ ok: true });
    expect(checkPassphraseRules('ab'.repeat(64), 'alice', blocklist)).toEqual({ ok: true });
    expect(checkPassphraseRules('ab'.repeat(64) + 'c', 'alice', blocklist)).toEqual({
      ok: false,
      reason: 'tooLong',
    });

    // NFKC collapses ligature 'ﬁ' (1 code point -> 2 chars 'fi'), and fullwidth ASCII normalizes before username check.
    expect(checkPassphraseRules('my secret \uFF41lice phrase', 'ALICE', blocklist)).toEqual({
      ok: false,
      reason: 'containsUsername',
    });
    expect(checkPassphraseRules('z'.repeat(20), 'alice', blocklist)).toEqual({
      ok: false,
      reason: 'repeated',
    });
    expect(checkPassphraseRules('CorrectHorseBatteryStaple', 'alice', blocklist)).toEqual({
      ok: false,
      reason: 'common',
    });
    // Missing blocklist fails closed ('unavailable'), never silently passes!
    expect(checkPassphraseRules('amber canyon velvet ribbon', 'alice', null)).toEqual({
      ok: false,
      reason: 'unavailable',
    });

    // Generated 6-word EFF passphrase joins words with single spaces and passes all rules.
    const api = createCryptoApi({ fetch: fixtureFetch() });
    const generated = await api.generatePassphrase();
    expect(generated.split(' ')).toHaveLength(6);
    expect(await api.checkPassphrase(generated, 'alice')).toEqual({ ok: true });

    // Recovery key normalization: 30 Crockford symbols, strips hyphens/spaces, maps i/I/l/L->1 and o/O->0, rejects U.
    expect(RECOVERY_KEY_LENGTH).toBe(30);
    expect(RECOVERY_ALPHABET).not.toContain('I');
    expect(RECOVERY_ALPHABET).not.toContain('L');
    expect(RECOVERY_ALPHABET).not.toContain('O');
    expect(RECOVERY_ALPHABET).not.toContain('U');

    const rawTyped = 'iLo0a-bcdef-ghjkm-npqrs-tvwxy-z2345 ';
    expect(normalizeRecoveryKey(rawTyped)).toBe('1100ABCDEFGHJKMNPQRSTVWXYZ2345');
    expect(normalizeRecoveryKey('UUUUU-UUUUU-UUUUU-UUUUU-UUUUU-UUUUU')).toBeNull();
    expect(normalizeRecoveryKey('12345-12345')).toBeNull();
  });

  it('[SEC-30] zeroes buffers holding passphrase bytes, Argon2id output, recovery key bytes, and record plaintext before returning', async () => {
    const zeroedLengths: number[] = [];
    const secretPassphrase = 'canary-zeroed-passphrase-value';
    const secretBytes = encoder.encode(secretPassphrase);
    let sawSecretPassphraseZeroed = false;
    let sawPlaintextZeroed = false;

    const recordFill = function (this: Uint8Array, value: number) {
      if (value === 0) {
        zeroedLengths.push(this.byteLength);
        if (
          this.byteLength === secretBytes.byteLength &&
          this.every((b, idx) => b === secretBytes[idx])
        ) {
          sawSecretPassphraseZeroed = true;
        }
        const decoded = new TextDecoder().decode(this);
        if (decoded.includes('CANARY_RECORD_PLAINTEXT_SECRET')) {
          sawPlaintextZeroed = true;
        }
      }
    };

    // In jsdom, TextEncoder.encode() returns a Uint8Array from Node's intrinsic realm, whose
    // prototype differs from window.Uint8Array.prototype; spy on both prototypes if distinct.
    const applyFill = (
      target: Uint8Array,
      value: number,
      start?: number,
      end?: number,
    ): Uint8Array => {
      const len = target.length;
      const from = start === undefined ? 0 : Math.max(0, start);
      const to = end === undefined ? len : Math.min(len, end);
      for (let idx = from; idx < to; idx += 1) {
        target[idx] = value & 0xff;
      }
      return target;
    };
    const encoderProto = Object.getPrototypeOf(secretBytes) as typeof Uint8Array.prototype;
    const fillSpyGlobal = vi.spyOn(Uint8Array.prototype, 'fill').mockImplementation(function (
      this: Uint8Array,
      value: number,
      start?: number,
      end?: number,
    ) {
      recordFill.call(this, value);
      return applyFill(this, value, start, end);
    });
    const fillSpyEncoder =
      encoderProto !== Uint8Array.prototype
        ? vi.spyOn(encoderProto, 'fill').mockImplementation(function (
            this: Uint8Array,
            value: number,
            start?: number,
            end?: number,
          ) {
            recordFill.call(this, value);
            return applyFill(this, value, start, end);
          })
        : null;

    try {
      const db = openTestKeysDb('zeroing');
      const api = createCryptoApi({ getDb: () => db, fetch: fixtureFetch() });
      const prep = await api.prepareSignup('zeroinguser', secretPassphrase);
      expect(prep.ok).toBe(true);
      if (!prep.ok) throw new Error('signup failed');

      const recPrep = await api.prepareRecovery(prep.recoveryKey);
      expect(recPrep.ok).toBe(true);

      const dek = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
        'encrypt',
        'decrypt',
      ]);
      const uid = '11111111-1111-4111-8111-111111111111';
      const rid = '22222222-2222-4222-8222-222222222222';
      const blob = await encryptRecord(dek, uid, 1, {
        id: rid,
        table: 'waterLogs',
        record: { id: rid, note: 'CANARY_RECORD_PLAINTEXT_SECRET' },
      });
      await decryptRecord(dek, 1, uid, { id: rid, blob });

      expect(sawSecretPassphraseZeroed).toBe(true);
      expect(sawPlaintextZeroed).toBe(true);
      // 32-byte Argon2id/HKDF buffers and 30-byte recovery-key buffer were also zeroed.
      expect(zeroedLengths).toContain(32);
      expect(zeroedLengths).toContain(30);
    } finally {
      fillSpyGlobal.mockRestore();
      fillSpyEncoder?.mockRestore();
    }
  });
});
