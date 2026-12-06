import { describe, expect, it } from 'vitest';
import { Buffer } from 'node:buffer';
import { randomBytes as nodeRandomBytes } from 'node:crypto';
import {
  aesGcmOpen,
  aesGcmSeal,
  base64urlDecode,
  base64urlEncode,
  importAesKey,
  sha256,
  timingSafeEqual,
  utf8,
} from './crypto.ts';
import { createSecrets } from './secrets.ts';
import { hashToken, newToken } from './session.ts';

describe('base64url', () => {
  it('round-trips every length and matches Node', () => {
    for (let length = 0; length < 40; length++) {
      const bytes = new Uint8Array(nodeRandomBytes(length));
      const text = base64urlEncode(bytes);
      expect(text).toBe(Buffer.from(bytes).toString('base64url'));
      expect(base64urlDecode(text)).toEqual(bytes);
    }
  });

  it.each([
    ['padding', 'AAA='],
    ['the standard alphabet', 'A+/A'],
    ['an impossible length', 'AAAAA'],
    ['non-zero trailing bits', 'AB'],
  ])('rejects %s', (_name, text) => {
    expect(base64urlDecode(text)).toBeNull();
  });
});

describe('timingSafeEqual', () => {
  it('compares whole strings', () => {
    expect(timingSafeEqual('abc', 'abc')).toBe(true);
    expect(timingSafeEqual('abc', 'abd')).toBe(false);
    expect(timingSafeEqual('abc', 'abcd')).toBe(false);
    expect(timingSafeEqual('', '')).toBe(true);
  });
});

describe('AES-256-GCM', () => {
  it('opens only with the same AAD and untampered data', async () => {
    const key = await importAesKey(new Uint8Array(32).fill(7));
    const sealed = await aesGcmSeal(key, utf8('hello'), utf8('aad'));
    expect(new TextDecoder().decode(await aesGcmOpen(key, sealed, utf8('aad')))).toBe('hello');
    await expect(aesGcmOpen(key, sealed, utf8('other'))).rejects.toThrow();
    const tampered = sealed.slice();
    tampered[20] = (tampered[20] ?? 0) ^ 1;
    await expect(aesGcmOpen(key, tampered, utf8('aad'))).rejects.toThrow();
    await expect(aesGcmOpen(key, sealed.slice(0, 20), utf8('aad'))).rejects.toThrow(/too short/);
  });
});

describe('tokens', () => {
  it('are 32 random bytes, stored only as SHA-256', async () => {
    const token = newToken();
    expect(base64urlDecode(token)).toHaveLength(32);
    expect(newToken()).not.toBe(token);
    expect(await hashToken(token)).toBe(base64urlEncode(await sha256(utf8(token))));
    expect(await hashToken(token)).not.toContain(token);
  });
});

describe('server secrets (PEPPER, WRAP_KEY)', () => {
  const secrets = createSecrets({
    pepper: new Uint8Array(32).fill(1),
    wrapKey: new Uint8Array(32).fill(2),
  });
  const other = createSecrets({
    pepper: new Uint8Array(32).fill(3),
    wrapKey: new Uint8Array(32).fill(4),
  });
  const key = base64urlEncode(new Uint8Array(32).fill(9));

  it('hashes auth keys with HMAC-SHA256(PEPPER)', async () => {
    const hash = await secrets.authHash(key);
    expect(base64urlDecode(hash)).toHaveLength(32);
    expect(await secrets.authHash(key)).toBe(hash);
    expect(await other.authHash(key)).not.toBe(hash);
    await expect(secrets.authHash('not base64url!')).rejects.toThrow(/base64url/);
  });

  it('has a dummy hash that is stable and matches no key', async () => {
    expect(await secrets.dummyHash()).toBe(await secrets.dummyHash());
    expect(await secrets.dummyHash()).not.toBe(await secrets.authHash(key));
  });

  it('derives a 16-byte fake salt per username and pepper', async () => {
    const salt = await secrets.fakeSalt('ghost');
    expect(base64urlDecode(salt)).toHaveLength(16);
    expect(await secrets.fakeSalt('ghost')).toBe(salt);
    expect(await secrets.fakeSalt('ghost2')).not.toBe(salt);
    expect(await other.fakeSalt('ghost')).not.toBe(salt);
  });

  it('derives pseudonymous rate-limit keys', async () => {
    const ipKey = await secrets.rateKey('ip', '203.0.113.9');
    expect(ipKey).toMatch(/^ip:[A-Za-z0-9_-]{43}$/);
    expect(ipKey).not.toContain('203.0.113.9');
    expect(await secrets.rateKey('user', '203.0.113.9')).not.toBe(ipKey.replace('ip:', 'user:'));
  });

  it('binds the wrap layer to the user and the kind (AAD userId|kind)', async () => {
    const clientWrapped = base64urlEncode(new Uint8Array(60).fill(5));
    const stored = await secrets.wrap('user-1', 'pw', clientWrapped);
    expect(stored).not.toContain(clientWrapped);
    expect(await secrets.wrap('user-1', 'pw', clientWrapped)).not.toBe(stored);
    expect(await secrets.unwrap('user-1', 'pw', stored)).toBe(clientWrapped);
    await expect(secrets.unwrap('user-2', 'pw', stored)).rejects.toThrow();
    await expect(secrets.unwrap('user-1', 'rec', stored)).rejects.toThrow();
    await expect(other.unwrap('user-1', 'pw', stored)).rejects.toThrow();
  });
});
