/**
 * Crypto primitives on WebCrypto (`globalThis.crypto`), which both Workers and Node provide. No Node APIs here,
 * so the same code runs on both runtimes. No custom primitives (ADR-0005 §7): HMAC-SHA256, SHA-256 and
 * AES-256-GCM only.
 */

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const LOOKUP = new Map(
  Array.from({ length: ALPHABET.length }, (_, index) => [ALPHABET.charAt(index), index]),
);
const encoder = new TextEncoder();

/** Unpadded base64url. */
export function base64urlEncode(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i] ?? 0;
    const b1 = bytes[i + 1] ?? 0;
    const b2 = bytes[i + 2] ?? 0;
    const triple = (b0 << 16) | (b1 << 8) | b2;
    const chars = Math.min(4, Math.ceil(((bytes.length - i) * 4) / 3));
    for (let j = 0; j < chars; j++) out += ALPHABET.charAt((triple >> (18 - 6 * j)) & 63);
  }
  return out;
}

/** Decodes canonical unpadded base64url; `null` for anything else (padding, wrong alphabet, stray bits). */
export function base64urlDecode(text: string): Uint8Array<ArrayBuffer> | null {
  if (text.length % 4 === 1) return null;
  const out = new Uint8Array(Math.floor((text.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < text.length; i += 4) {
    let acc = 0;
    const chunk = text.slice(i, i + 4);
    for (let j = 0; j < 4; j++) {
      const char = chunk[j];
      const v = char === undefined ? 0 : LOOKUP.get(char);
      if (v === undefined) return null;
      acc = (acc << 6) | v;
    }
    const bytes = chunk.length - 1;
    for (let j = 0; j < bytes; j++) out[o++] = (acc >> (16 - 8 * j)) & 0xff;
    // Canonical form: the unused low bits of the last character must be zero.
    if (bytes < 3 && (acc & ((1 << (8 * (3 - bytes))) - 1)) !== 0) return null;
  }
  return out;
}

export function utf8(text: string): Uint8Array<ArrayBuffer> {
  // Copied into a fresh ArrayBuffer: Workers types declare encode() as returning an ArrayBufferLike view.
  return new Uint8Array(encoder.encode(text));
}

export function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(length));
}

export async function sha256(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', data));
}

export function importHmacKey(raw: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
}

export async function hmacSha256(
  key: CryptoKey,
  data: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, data));
}

export function importAesKey(raw: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

/** `iv12 ‖ AES-256-GCM(key, plaintext, aad)` including the 16-byte tag. */
export async function aesGcmSeal(
  key: CryptoKey,
  plaintext: Uint8Array<ArrayBuffer>,
  aad: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  const iv = randomBytes(12);
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, plaintext),
  );
  const out = new Uint8Array(12 + sealed.length);
  out.set(iv);
  out.set(sealed, 12);
  return out;
}

/** Opens {@link aesGcmSeal} output; throws if the key, AAD or data do not match. */
export async function aesGcmOpen(
  key: CryptoKey,
  sealed: Uint8Array<ArrayBuffer>,
  aad: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  if (sealed.length < 12 + 16) throw new Error('sealed value too short');
  const iv = sealed.slice(0, 12);
  return new Uint8Array(
    await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: aad },
      key,
      sealed.slice(12),
    ),
  );
}

/**
 * Constant-time equality for two strings of public length (our hashes are fixed-length base64url). The loop
 * always runs over the longer input and never exits early.
 */
export function timingSafeEqual(a: string, b: string): boolean {
  const length = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < length; i++) diff |= (a.charCodeAt(i) | 0) ^ (b.charCodeAt(i) | 0);
  return diff === 0;
}
