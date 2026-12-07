import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DEK_ID,
  RECOVERY_ALPHABET,
  clearKeys,
  createKeysDb,
  formatRecoveryKey,
  fromBase64url,
  hasDek,
  loadDek,
  normalizeRecoveryKey,
  storeDek,
  toBase64url,
  type CastironDb,
} from './keys.ts';

let db: CastironDb;
let counter = 0;

beforeEach(async () => {
  counter += 1;
  db = createKeysDb(`keys-test-${String(counter)}`);
  await db.open();
});

afterEach(async () => {
  db.close();
  await db.delete();
});

async function aesKey(extractable: boolean): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, extractable, [
    'encrypt',
    'decrypt',
  ]);
}

describe('stored DEK', () => {
  it('stores, loads and clears one non-extractable key', async () => {
    expect(await loadDek(db)).toBeNull();
    const key = await aesKey(false);
    await storeDek(db, { userId: 'u1', dekGen: 2, key }, 1234);
    const loaded = await loadDek(db);
    expect(loaded?.userId).toBe('u1');
    expect(loaded?.dekGen).toBe(2);
    expect(loaded?.key.extractable).toBe(false);
    const row = await db.keys.get(DEK_ID);
    expect(row?.storedAt).toBe(1234);
    expect(await hasDek(db, 'u1', 2)).toBe(true);
    expect(await hasDek(db, 'u1', 1)).toBe(false);
    expect(await hasDek(db, 'u2', 2)).toBe(false);
    await clearKeys(db);
    expect(await loadDek(db)).toBeNull();
    expect(await hasDek(db, 'u1', 2)).toBe(false);
  });

  it('the loaded key still encrypts and cannot be exported', async () => {
    const key = await aesKey(false);
    await storeDek(db, { userId: 'u1', dekGen: 1, key });
    const loaded = await loadDek(db);
    if (loaded === null) throw new Error('missing key');
    const iv = new Uint8Array(12);
    const sealed = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      loaded.key,
      new Uint8Array(4),
    );
    expect(sealed.byteLength).toBe(20);
    await expect(crypto.subtle.exportKey('raw', loaded.key)).rejects.toThrow();
  });

  it('a second store replaces the first', async () => {
    await storeDek(db, { userId: 'u1', dekGen: 1, key: await aesKey(false) });
    await storeDek(db, { userId: 'u2', dekGen: 3, key: await aesKey(false) });
    expect(await db.keys.count()).toBe(1);
    expect((await loadDek(db))?.userId).toBe('u2');
  });

  it('refuses an extractable key, a non-AES-GCM key and a bad dekGen', async () => {
    await expect(
      storeDek(db, { userId: 'u1', dekGen: 1, key: await aesKey(true) }),
    ).rejects.toThrow(TypeError);
    const hmac = await crypto.subtle.generateKey({ name: 'HMAC', hash: 'SHA-256' }, false, [
      'sign',
    ]);
    await expect(storeDek(db, { userId: 'u1', dekGen: 1, key: hmac })).rejects.toThrow(TypeError);
    const key = await aesKey(false);
    await expect(storeDek(db, { userId: 'u1', dekGen: 0, key })).rejects.toThrow(RangeError);
    await expect(storeDek(db, { userId: 'u1', dekGen: 1.5, key })).rejects.toThrow(RangeError);
    expect(await loadDek(db)).toBeNull();
  });
});

describe('normalizeRecoveryKey', () => {
  const canonical = 'ABCDE0123456789FGHJKMNPQRSTVWX';

  it.each([
    ['canonical', canonical, canonical],
    ['grouped', 'ABCDE-01234-56789-FGHJK-MNPQR-STVWX', canonical],
    ['spaces and tabs', ' abcde 01234\t56789 fghjk mnpqr stvwx ', canonical],
    ['lowercase', canonical.toLowerCase(), canonical],
    ['I and L as 1, O as 0', 'ABCDEO123456789FGHJKMNPQRSTVWX'.replace('1', 'I'), canonical],
    ['l and o', 'abcdeo' + 'l23456789fghjkmnpqrstvwx', canonical],
    ['mixed separators', 'ABCDE--0123 4-56789FGHJK MNPQR-STVWX', canonical],
  ])('accepts %s', (_name, input, expected) => {
    expect(normalizeRecoveryKey(input)).toBe(expected);
  });

  it.each([
    ['U (excluded by Crockford)', 'U' + canonical.slice(1)],
    ['29 symbols', canonical.slice(1)],
    ['31 symbols', canonical + 'A'],
    ['an empty string', ''],
    ['punctuation', canonical.slice(1) + '.'],
    ['an underscore separator', 'ABCDE_0123456789FGHJKMNPQRSTVWX'],
    ['a non-ASCII digit', canonical.slice(1) + '٣'],
  ])('rejects %s', (_name, input) => {
    expect(normalizeRecoveryKey(input)).toBeNull();
  });

  it('formats as six groups of five and round-trips', () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom(...Array.from(RECOVERY_ALPHABET)), {
          minLength: 30,
          maxLength: 30,
        }),
        (symbols) => {
          const key = symbols.join('');
          const shown = formatRecoveryKey(key);
          expect(shown).toMatch(/^[0-9A-Z]{5}(?:-[0-9A-Z]{5}){5}$/u);
          expect(normalizeRecoveryKey(shown)).toBe(key);
          expect(normalizeRecoveryKey(shown.toLowerCase())).toBe(key);
        },
      ),
    );
  });
});

describe('base64url', () => {
  it('matches known vectors (RFC 4648 §10, unpadded and URL-safe)', () => {
    const vectors: [string, string][] = [
      ['', ''],
      ['f', 'Zg'],
      ['fo', 'Zm8'],
      ['foo', 'Zm9v'],
      ['foob', 'Zm9vYg'],
      ['fooba', 'Zm9vYmE'],
      ['foobar', 'Zm9vYmFy'],
    ];
    for (const [plain, encoded] of vectors) {
      expect(toBase64url(new TextEncoder().encode(plain))).toBe(encoded);
      expect(new TextDecoder().decode(fromBase64url(encoded))).toBe(plain);
    }
    expect(toBase64url(new Uint8Array([0xfb, 0xff, 0xbf]))).toBe('-_-_');
  });

  it('round-trips any bytes and agrees with Node', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 200 }), (bytes) => {
        const text = toBase64url(bytes);
        expect(text).toBe(Buffer.from(bytes).toString('base64url'));
        expect([...fromBase64url(text)]).toEqual([...bytes]);
      }),
    );
  });

  it('rejects characters outside the alphabet and impossible lengths', () => {
    expect(() => fromBase64url('Zm9v=')).toThrow(TypeError);
    expect(() => fromBase64url('Zm+v')).toThrow(TypeError);
    expect(() => fromBase64url('Zm/v')).toThrow(TypeError);
    expect(() => fromBase64url('Z')).toThrow(TypeError);
    expect(() => fromBase64url('Zm9vY')).toThrow(TypeError);
  });

  it('rejects non-canonical trailing bits, so each byte string has exactly one encoding', () => {
    expect([...fromBase64url('Zg')]).toEqual([102]);
    expect(() => fromBase64url('Zh')).toThrow('Non-canonical base64url');
    expect([...fromBase64url('Zm8')]).toEqual([102, 111]);
    expect(() => fromBase64url('Zm9')).toThrow('Non-canonical base64url');
    fc.assert(
      fc.property(fc.uint8Array({ minLength: 1, maxLength: 40 }), fc.nat(15), (bytes, flip) => {
        const text = toBase64url(bytes);
        const spare = text.length % 4 === 2 ? 4 : text.length % 4 === 3 ? 2 : 0;
        fc.pre(spare > 0 && flip % (1 << spare) !== 0);
        const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
        const last = B64.indexOf(text.charAt(text.length - 1));
        const altered = text.slice(0, -1) + B64.charAt(last | (flip % (1 << spare)));
        expect(() => fromBase64url(altered)).toThrow(TypeError);
      }),
    );
  });
});

describe('createKeysDb', () => {
  it('closes for good when another connection deletes the database', async () => {
    const name = `keys-vc-${String(counter)}`;
    const worker = createKeysDb(name);
    await worker.open();
    const other = createKeysDb(name);
    await other.delete();
    expect(worker.isOpen()).toBe(false);
    // Auto-open is off: a late read fails instead of re-creating an empty database.
    await expect(worker.keys.get(DEK_ID)).rejects.toThrow();
  });
});
