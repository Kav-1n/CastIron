import type { Config } from '../config.ts';
import {
  aesGcmOpen,
  aesGcmSeal,
  base64urlDecode,
  base64urlEncode,
  hmacSha256,
  importAesKey,
  importHmacKey,
  utf8,
} from './crypto.ts';

/** Which client-wrapped DEK a server wrap protects; part of the AES-GCM AAD (ADR-0005 §3). */
export type WrapKind = 'pw' | 'rec';

/**
 * Everything the server computes with `PEPPER` and `WRAP_KEY`. Keys are imported once, lazily, as
 * non-extractable WebCrypto keys.
 */
export interface Secrets {
  /** `HMAC-SHA256(PEPPER, key)` of a base64url `authKey` or `recoveryAuthKey`, as base64url. */
  authHash(key: string): Promise<string>;
  /**
   * A stored-format hash that matches no real key. Login against an unknown user compares with it, so the
   * work and timing match a known user (ADR-0005 §3).
   */
  dummyHash(): Promise<string>;
  /** `HMAC(PEPPER, "salt|" + username)[0..16]`: the deterministic prelogin salt for unknown users. */
  fakeSalt(username: string): Promise<string>;
  /** A pseudonymous rate-limit key `prefix:HMAC(PEPPER, prefix|value)`; never stores the raw value. */
  rateKey(prefix: 'ip' | 'user' | 'lock', value: string): Promise<string>;
  /** Adds the server-side `WRAP_KEY` layer to a client-wrapped DEK. AAD = `userId|kind`. */
  wrap(userId: string, kind: WrapKind, clientWrapped: string): Promise<string>;
  /** Removes the `WRAP_KEY` layer; throws if the value was moved to another user or kind. */
  unwrap(userId: string, kind: WrapKind, stored: string): Promise<string>;
}

function decode(value: string): Uint8Array<ArrayBuffer> {
  const bytes = base64urlDecode(value);
  if (bytes === null) throw new Error('invalid base64url');
  return bytes;
}

export function createSecrets(config: Pick<Config, 'pepper' | 'wrapKey'>): Secrets {
  let hmacKey: Promise<CryptoKey> | undefined;
  let aesKey: Promise<CryptoKey> | undefined;
  let dummy: Promise<string> | undefined;
  const pepper = (): Promise<CryptoKey> => (hmacKey ??= importHmacKey(config.pepper));
  const wrapKey = (): Promise<CryptoKey> => (aesKey ??= importAesKey(config.wrapKey));
  const mac = async (data: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> =>
    hmacSha256(await pepper(), data);

  const secrets: Secrets = {
    async authHash(key) {
      return base64urlEncode(await mac(decode(key)));
    },
    dummyHash() {
      // HMAC of a 33-byte input: no valid 32-byte authKey can equal it, so it never matches a real login.
      dummy ??= secrets.authHash(base64urlEncode(utf8('castiron dummy auth key, no user!')));
      return dummy;
    },
    async fakeSalt(username) {
      return base64urlEncode((await mac(utf8(`salt|${username}`))).slice(0, 16));
    },
    async rateKey(prefix, value) {
      return `${prefix}:${base64urlEncode(await mac(utf8(`${prefix}|${value}`)))}`;
    },
    async wrap(userId, kind, clientWrapped) {
      const sealed = await aesGcmSeal(
        await wrapKey(),
        decode(clientWrapped),
        utf8(`${userId}|${kind}`),
      );
      return base64urlEncode(sealed);
    },
    async unwrap(userId, kind, stored) {
      const opened = await aesGcmOpen(await wrapKey(), decode(stored), utf8(`${userId}|${kind}`));
      return base64urlEncode(opened);
    },
  };
  return secrets;
}
