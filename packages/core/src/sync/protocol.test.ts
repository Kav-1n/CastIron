import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  AccountKeysResponse,
  AccountResponse,
  BLOB_FORMAT_VERSION,
  Base64url,
  DEFAULT_KDF,
  DeleteAccountRequest,
  DeviceName,
  ERROR_STATUS,
  ErrorCode,
  ErrorResponse,
  HealthResponse,
  Kdf,
  LIMITS,
  LoginRequest,
  LoginResponse,
  MIN_BLOB_BYTES,
  MIN_CLIENT_VERSION,
  OkResponse,
  PROTOCOL_VERSION,
  PassphraseChangeRequest,
  PreloginRequest,
  PreloginResponse,
  PullQuery,
  PullResponse,
  PushRequest,
  PushResponse,
  PushResult,
  RecoverFinishRequest,
  RecoverFinishResponse,
  RecoverStartRequest,
  RecoverStartResponse,
  RecoveryKitRequest,
  RegisterRequest,
  RegisterResponse,
  ResetRequest,
  ResetResponse,
  Salt,
  SessionResponse,
  SessionsResponse,
  WrappedDek,
  base64urlByteLength,
  base64urlByteRange,
  base64urlBytes,
  base64urlLength,
  compareSemver,
  isBase64url,
  pushLimitError,
  resetConfirmation,
} from './index.ts';

// Reference encoder (bit-buffer algorithm), independent of the code under test.
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
function b64(bytes: Uint8Array): string {
  let out = '';
  let buffer = 0;
  let bits = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 6) {
      bits -= 6;
      out += ALPHABET.charAt((buffer >> bits) & 63);
    }
    buffer &= (1 << bits) - 1;
  }
  if (bits > 0) out += ALPHABET.charAt((buffer << (6 - bits)) & 63);
  return out;
}
const bytesOf = (n: number, fill = 7): string => b64(new Uint8Array(n).fill(fill));

const UUID = '3b241101-e2bb-4255-8caf-4136c566a962';
const UUID2 = '00000000-0000-4000-8000-000000000001';
const SALT = bytesOf(16);
const KEY = bytesOf(32);
const WRAPPED = bytesOf(60);
const BLOB = bytesOf(MIN_BLOB_BYTES + 10);

describe('versions and limits', () => {
  it('pins the protocol and minimum client version', () => {
    expect(PROTOCOL_VERSION).toBe(1);
    expect(MIN_CLIENT_VERSION).toBe('1.0.0');
    expect(BLOB_FORMAT_VERSION).toBe(1);
  });

  it('matches the §8 limits', () => {
    expect(LIMITS).toEqual({
      maxChanges: 200,
      maxBodyBytes: 1_048_576,
      maxBlobBytes: 65_536,
      maxBlobChars: 87_382,
      pullLimit: 500,
      pullPageBytes: 2_097_152,
    });
  });

  it('base64urlLength agrees with a real encoder', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 300 }), (n) => {
        expect(base64urlLength(n)).toBe(b64(new Uint8Array(n)).length);
      }),
    );
  });
});

describe('errors', () => {
  it('maps every code to its HTTP status', () => {
    expect(ERROR_STATUS.update_required).toBe(426);
    expect(ERROR_STATUS.quota_exceeded).toBe(507);
    expect(ErrorCode.options).toHaveLength(14);
  });

  it('parses the envelope and its extras', () => {
    expect(
      ErrorResponse.parse({
        error: { code: 'update_required', message: 'x' },
        minClientVersion: '1.0.0',
      }).minClientVersion,
    ).toBe('1.0.0');
    expect(
      ErrorResponse.parse({ error: { code: 'gone', message: '' }, minValidSeq: 4 }).minValidSeq,
    ).toBe(4);
    expect(ErrorResponse.safeParse({ error: { code: 'nope', message: '' } }).success).toBe(false);
  });
});

describe('base64url', () => {
  it('accepts every canonical encoding and round-trips the byte length', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 100 }), (bytes) => {
        const text = b64(bytes);
        expect(isBase64url(text)).toBe(true);
        expect(base64urlByteLength(text)).toBe(bytes.length);
      }),
    );
  });

  it('rejects padding, the standard alphabet, impossible lengths and stray bits', () => {
    expect(isBase64url('')).toBe(true);
    expect(isBase64url('AA==')).toBe(false);
    expect(isBase64url('a+b/')).toBe(false);
    expect(isBase64url('AAAAA')).toBe(false);
    expect(isBase64url('AB')).toBe(false); // the 4 unused bits must be zero
    expect(isBase64url('AQ')).toBe(true);
    expect(isBase64url('AAB')).toBe(false); // the 2 unused bits must be zero
    expect(isBase64url('AAE')).toBe(true);
    expect(Base64url.safeParse('AA=').success).toBe(false);
  });

  it('checks exact sizes and ranges', () => {
    expect(base64urlBytes(16).safeParse(SALT).success).toBe(true);
    expect(base64urlBytes(16).safeParse(bytesOf(15)).success).toBe(false);
    expect(Salt.safeParse(SALT.slice(0, -1) + '+').success).toBe(false);
    const range = base64urlByteRange(2, 4);
    expect(range.safeParse(bytesOf(1)).success).toBe(false);
    expect(range.safeParse(bytesOf(2)).success).toBe(true);
    expect(range.safeParse(bytesOf(4)).success).toBe(true);
    expect(range.safeParse(bytesOf(5)).success).toBe(false);
    expect(WrappedDek.safeParse(WRAPPED).success).toBe(true);
    expect(WrappedDek.safeParse(bytesOf(43)).success).toBe(false);
  });
});

describe('Kdf', () => {
  it('accepts the default and rejects weak or unknown parameters', () => {
    expect(Kdf.parse(DEFAULT_KDF)).toEqual({ alg: 'argon2id', v: 19, m: 65_536, t: 3, p: 1 });
    expect(Kdf.safeParse({ ...DEFAULT_KDF, m: 1024 }).success).toBe(false);
    expect(Kdf.safeParse({ ...DEFAULT_KDF, alg: 'scrypt' }).success).toBe(false);
    expect(Kdf.safeParse({ ...DEFAULT_KDF, t: 0 }).success).toBe(false);
    expect(Kdf.safeParse({ ...DEFAULT_KDF, extra: 1 }).success).toBe(false);
  });
});

describe('DeviceName', () => {
  it('trims and bounds the label', () => {
    expect(DeviceName.parse('  iPhone  ')).toBe('iPhone');
    expect(DeviceName.safeParse('   ').success).toBe(false);
    expect(DeviceName.safeParse('x'.repeat(65)).success).toBe(false);
    expect(DeviceName.safeParse('a\u0007b').success).toBe(false);
    expect(DeviceName.safeParse('a\u0085b').success).toBe(false);
  });
});

describe('compareSemver', () => {
  it('orders releases and pre-releases as SemVer 2.0 §11', () => {
    const ordered = [
      '0.9.9',
      '1.0.0-alpha',
      '1.0.0-alpha.1',
      '1.0.0-alpha.beta',
      '1.0.0-beta',
      '1.0.0-beta.2',
      '1.0.0-beta.11',
      '1.0.0-rc.1',
      '1.0.0',
      '1.0.1',
      '1.2.0',
      '2.0.0',
    ];
    ordered.forEach((a, i) => {
      ordered.forEach((b, j) => {
        expect(compareSemver(a, b)).toBe(Math.sign(i - j));
      });
    });
  });

  it('ignores build metadata and rejects invalid versions', () => {
    expect(compareSemver('1.0.0+build.5', '1.0.0')).toBe(0);
    expect(compareSemver('1.0', '1.0.0')).toBeNull();
    expect(compareSemver('1.0.0', '01.0.0')).toBeNull();
    expect(compareSemver('1.0.0-alpha.1', '1.0.0-alpha.1')).toBe(0);
  });
});

describe('auth schemas', () => {
  const register = {
    username: 'Alice',
    salt: SALT,
    kdf: DEFAULT_KDF,
    authKey: KEY,
    recoveryAuthKey: KEY,
    wrappedDekPw: WRAPPED,
    wrappedDekRec: WRAPPED,
    deviceName: 'Laptop',
  };

  it('parses valid requests', () => {
    expect(PreloginRequest.parse({ username: 'a' })).toEqual({ username: 'a' });
    expect(RegisterRequest.parse(register).deviceName).toBe('Laptop');
    expect(LoginRequest.parse({ username: 'a', authKey: KEY, deviceName: 'd' }).authKey).toBe(KEY);
    expect(RecoverStartRequest.parse({ username: 'a', recoveryAuthKey: KEY }).username).toBe('a');
    expect(
      RecoverFinishRequest.parse({
        token: KEY,
        salt: SALT,
        kdf: DEFAULT_KDF,
        authKey: KEY,
        wrappedDekPw: WRAPPED,
        recoveryAuthKey: KEY,
        wrappedDekRec: WRAPPED,
        deviceName: 'd',
      }).token,
    ).toBe(KEY);
  });

  it('rejects unknown keys, bad sizes and empty usernames', () => {
    expect(RegisterRequest.safeParse({ ...register, admin: true }).success).toBe(false);
    expect(RegisterRequest.safeParse({ ...register, authKey: bytesOf(31) }).success).toBe(false);
    expect(PreloginRequest.safeParse({ username: '' }).success).toBe(false);
    expect(PreloginRequest.safeParse({ username: 'x'.repeat(129) }).success).toBe(false);
  });

  it('parses responses loosely', () => {
    expect(PreloginResponse.parse({ salt: SALT, kdf: DEFAULT_KDF, later: 1 }).salt).toBe(SALT);
    expect(RegisterResponse.parse({ userId: UUID, dekGen: 1 }).dekGen).toBe(1);
    expect(RegisterResponse.safeParse({ userId: UUID, dekGen: 2 }).success).toBe(false);
    expect(LoginResponse.parse({ userId: UUID, wrappedDekPw: WRAPPED, dekGen: 3 }).dekGen).toBe(3);
    expect(
      SessionResponse.parse({ userId: UUID, username: 'a', dekGen: 1, sessionId: UUID2 }).username,
    ).toBe('a');
    expect(
      RecoverStartResponse.parse({ userId: UUID, wrappedDekRec: WRAPPED, dekGen: 1, token: KEY })
        .token,
    ).toBe(KEY);
    expect(RecoverFinishResponse.parse({ userId: UUID, dekGen: 2 }).dekGen).toBe(2);
    expect(OkResponse.parse({ ok: true }).ok).toBe(true);
    expect(
      HealthResponse.parse({
        ok: true,
        version: '1.0.0',
        protocol: 1,
        minClientVersion: '1.0.0',
        limits: { maxChanges: 200, maxBodyBytes: 1, maxBlobBytes: 1, pullLimit: 500 },
      }).protocol,
    ).toBe(1);
  });
});

describe('account schemas', () => {
  it('parses requests and responses', () => {
    expect(
      AccountResponse.parse({
        username: 'a',
        createdAt: 1,
        bytesUsed: 0,
        quotaBytes: 5,
        recordCount: 0,
      }).quotaBytes,
    ).toBe(5);
    expect(
      AccountKeysResponse.parse({ salt: SALT, kdf: DEFAULT_KDF, wrappedDekPw: WRAPPED, dekGen: 1 })
        .salt,
    ).toBe(SALT);
    expect(
      PassphraseChangeRequest.parse({
        oldAuthKey: KEY,
        salt: SALT,
        kdf: DEFAULT_KDF,
        authKey: KEY,
        wrappedDekPw: WRAPPED,
      }).oldAuthKey,
    ).toBe(KEY);
    expect(
      RecoveryKitRequest.parse({ authKey: KEY, recoveryAuthKey: KEY, wrappedDekRec: WRAPPED })
        .authKey,
    ).toBe(KEY);
    expect(resetConfirmation('alice')).toBe('RESET alice');
    expect(
      ResetRequest.parse({
        confirm: 'RESET alice',
        salt: SALT,
        kdf: DEFAULT_KDF,
        authKey: KEY,
        wrappedDekPw: WRAPPED,
        recoveryAuthKey: KEY,
        wrappedDekRec: WRAPPED,
      }).confirm,
    ).toBe('RESET alice');
    expect(ResetResponse.parse({ dekGen: 2 }).dekGen).toBe(2);
    expect(DeleteAccountRequest.safeParse({}).success).toBe(false);
    expect(
      SessionsResponse.parse({
        sessions: [{ id: UUID, deviceName: 'd', createdAt: 1, lastUsedAt: 2, current: true }],
      }).sessions,
    ).toHaveLength(1);
  });
});

describe('sync schemas', () => {
  it('parses the pull query', () => {
    expect(PullQuery.parse({ since: '0' }).since).toBe(0);
    expect(PullQuery.parse({ since: '42' }).since).toBe(42);
    expect(PullQuery.safeParse({ since: '-1' }).success).toBe(false);
    expect(PullQuery.safeParse({ since: '01' }).success).toBe(false);
    expect(PullQuery.safeParse({ since: '1.5' }).success).toBe(false);
    expect(PullQuery.safeParse({ since: '99999999999999999' }).success).toBe(false);
    expect(PullQuery.safeParse({}).success).toBe(false);
  });

  it('parses pull and push responses', () => {
    expect(
      PullResponse.parse({
        changes: [{ id: UUID, seq: 1, deleted: false, blob: BLOB }],
        nextSeq: 1,
        hasMore: false,
      }).changes,
    ).toHaveLength(1);
    expect(PushResult.parse({ id: UUID, status: 'ok', seq: 3 }).status).toBe('ok');
    expect(PushResult.parse({ id: UUID, status: 'conflict', current: null }).status).toBe(
      'conflict',
    );
    expect(
      PushResponse.parse({
        results: [{ id: UUID, status: 'conflict', current: { seq: 2, deleted: true, blob: BLOB } }],
      }).results,
    ).toHaveLength(1);
    expect(PushResult.safeParse({ id: UUID, status: 'maybe' }).success).toBe(false);
  });

  const push = (changes: { id: string; blob?: string }[]) => ({
    batchId: UUID,
    dekGen: 1,
    changes: changes.map((c) => ({ id: c.id, baseSeq: 0, deleted: false, blob: c.blob ?? BLOB })),
  });

  it('validates pushes and rejects duplicate ids', () => {
    expect(PushRequest.parse(push([{ id: UUID }, { id: UUID2 }])).changes).toHaveLength(2);
    expect(PushRequest.safeParse(push([{ id: UUID }, { id: UUID }])).success).toBe(false);
    expect(PushRequest.safeParse(push([])).success).toBe(false);
    expect(PushRequest.safeParse(push([{ id: UUID.toUpperCase() }])).success).toBe(false);
    expect(
      PushRequest.safeParse(push([{ id: UUID, blob: bytesOf(MIN_BLOB_BYTES - 1) }])).success,
    ).toBe(false);
    expect(PushRequest.safeParse({ ...push([{ id: UUID }]), dekGen: 0 }).success).toBe(false);
  });

  it('pushLimitError flags the 413 cases only', () => {
    expect(pushLimitError(PushRequest.parse(push([{ id: UUID }])))).toBeNull();
    const many = Array.from({ length: 201 }, (_, i) => ({
      id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
    }));
    expect(pushLimitError(PushRequest.parse(push(many)))).toMatch(/200 changes/);
    const atLimit = 'A'.repeat(LIMITS.maxBlobChars);
    expect(pushLimitError(PushRequest.parse(push([{ id: UUID, blob: atLimit }])))).toBeNull();
    const big = bytesOf(LIMITS.maxBlobBytes + 1);
    expect(pushLimitError(PushRequest.parse(push([{ id: UUID, blob: big }])))).toMatch(/87382/);
  });
});
