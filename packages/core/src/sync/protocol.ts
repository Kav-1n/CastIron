/**
 * Sync and account wire protocol (ARCHITECTURE §8), shared by the server (`apps/server`) and the web client.
 *
 * Conventions (§8.1):
 * - Every `/api` request except `GET /api/health` sends `X-Castiron-Protocol: 1` and `X-Castiron-Client: <semver>`.
 * - Bodies are JSON. Binary values are base64url without padding. Times are epoch milliseconds.
 * - Errors are `{error: {code, message}}`; the client maps `code` to its own copy.
 *
 * Request schemas are strict objects (unknown keys are a `bad_request`), so a typo in a client never passes
 * silently. Response schemas are loose, so an older client keeps working when a newer server adds a field.
 *
 * Size limits that answer `413 payload_too_large` (change count, blob length) are deliberately *not* part of
 * the request schemas: a schema failure is a `400`, and the client reacts differently to the two (§7.4). The
 * server checks them with {@link pushLimitError} after the schema passes.
 */
import { Uuid } from '../schema/common.ts';
import { z } from '../schema/zod.ts';

// ----------------------------------------------------------------------------------------------------------
// Versions, headers and limits
// ----------------------------------------------------------------------------------------------------------

/** Sync wire-protocol version, sent in `X-Castiron-Protocol` and reported by `GET /api/health`. */
export const PROTOCOL_VERSION = 1;

/**
 * The oldest client the server accepts (§9.8). Raised only by breaking schema or protocol changes (§4.7),
 * never by an ordinary deploy. The server's `MIN_CLIENT_VERSION` variable can raise it, never lower it.
 */
export const MIN_CLIENT_VERSION = '0.1.0';

export const PROTOCOL_HEADER = 'X-Castiron-Protocol';
export const CLIENT_VERSION_HEADER = 'X-Castiron-Client';

/** Base64url characters needed for `bytes` bytes without padding. */
export function base64urlLength(bytes: number): number {
  return Math.ceil((bytes * 4) / 3);
}

export const LIMITS = {
  /** Changes per push. */
  maxChanges: 200,
  /** Request body bytes on every `/api` request. */
  maxBodyBytes: 1_048_576,
  /** Decoded bytes of one record blob (64 KiB). */
  maxBlobBytes: 65_536,
  /** The same limit in base64url characters: 87,382. */
  maxBlobChars: base64urlLength(65_536),
  /** Rows per pull page. */
  pullLimit: 500,
  /** Blob characters per pull page (2 MiB); a page always holds at least one row. */
  pullPageBytes: 2_097_152,
} as const;

/** The smallest valid blob: version byte, dekGen (4), IV (12) and the GCM tag (16), with empty plaintext. */
export const MIN_BLOB_BYTES = 1 + 4 + 12 + 16;
/** The record-encryption format version, the first byte of every blob (ADR-0005 §6). */
export const BLOB_FORMAT_VERSION = 0x01;

// ----------------------------------------------------------------------------------------------------------
// Errors
// ----------------------------------------------------------------------------------------------------------

/** Error codes and their HTTP status (§8.1). */
export const ERROR_STATUS = {
  bad_request: 400,
  unauthorized: 401,
  forbidden: 403,
  signup_closed: 403,
  not_found: 404,
  username_taken: 409,
  stale_key: 409,
  gone: 410,
  payload_too_large: 413,
  batch_id_reused: 422,
  update_required: 426,
  rate_limited: 429,
  quota_exceeded: 507,
  server_error: 500,
} as const;

export type ErrorCode = keyof typeof ERROR_STATUS;
export const ErrorCode = z.enum(Object.keys(ERROR_STATUS) as [ErrorCode, ...ErrorCode[]]);

/** Why a pull cursor is `gone` (410): it predates purged or reset data, or it is ahead of the account. */
export const GoneReason = z.enum(['purged', 'cursorAhead']);
export type GoneReason = z.infer<typeof GoneReason>;

/**
 * Every error response. `minClientVersion` accompanies `update_required` (426); `minValidSeq` and `reason`
 * accompany `gone` (410). A `rate_limited` response also carries the `Retry-After` header, in seconds. Use
 * {@link GoneErrorResponse} and {@link UpdateRequiredResponse} to read those two strictly.
 */
export const ErrorResponse = z.looseObject({
  error: z.looseObject({ code: ErrorCode, message: z.string() }),
  minClientVersion: z.string().optional(),
  minValidSeq: z.int().min(0).optional(),
  reason: GoneReason.optional(),
});
export type ErrorResponse = z.infer<typeof ErrorResponse>;

/** `410 gone` from a pull: restart with `GET /api/sync/pull?since=0&mode=full` (§7.2). */
export const GoneErrorResponse = z.looseObject({
  error: z.looseObject({ code: z.literal('gone'), message: z.string() }),
  minValidSeq: z.int().min(0),
  reason: GoneReason,
});
export type GoneErrorResponse = z.infer<typeof GoneErrorResponse>;

/** `426 update_required`: the client is older than `minClientVersion` or speaks another protocol. */
export const UpdateRequiredResponse = z.looseObject({
  error: z.looseObject({ code: z.literal('update_required'), message: z.string() }),
  minClientVersion: z.string(),
});
export type UpdateRequiredResponse = z.infer<typeof UpdateRequiredResponse>;

// ----------------------------------------------------------------------------------------------------------
// Value schemas
// ----------------------------------------------------------------------------------------------------------

const BASE64URL_RE = /^[A-Za-z0-9_-]*$/;

/**
 * True if `value` is canonical unpadded base64url: only the URL-safe alphabet, a length that can encode whole
 * bytes (not 1 mod 4), and zero unused bits in the last character.
 */
export function isBase64url(value: string): boolean {
  if (!BASE64URL_RE.test(value) || value.length % 4 === 1) return false;
  const last = value.at(-1);
  if (last === undefined) return true;
  const sextet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'.indexOf(last);
  // 2 leftover chars carry 1 byte (4 unused bits); 3 leftover chars carry 2 bytes (2 unused bits).
  if (value.length % 4 === 2) return (sextet & 0b1111) === 0;
  if (value.length % 4 === 3) return (sextet & 0b11) === 0;
  return true;
}

/** Decoded byte count of a canonical base64url string. */
export function base64urlByteLength(value: string): number {
  return Math.floor((value.length * 3) / 4);
}

/** Any canonical unpadded base64url string. */
export const Base64url = z.string().refine(isBase64url, 'Expected unpadded base64url');

/** Canonical base64url of exactly `bytes` bytes. */
export function base64urlBytes(bytes: number) {
  return z
    .string()
    .length(base64urlLength(bytes), `Expected ${bytes} bytes of base64url`)
    .refine(isBase64url, 'Expected unpadded base64url');
}

/** Canonical base64url of `min`..`max` bytes. */
export function base64urlByteRange(min: number, max: number) {
  return z
    .string()
    .min(base64urlLength(min))
    .max(base64urlLength(max))
    .refine(isBase64url, 'Expected unpadded base64url')
    .refine((value) => {
      const n = base64urlByteLength(value);
      return n >= min && n <= max;
    }, `Expected ${min}–${max} bytes of base64url`);
}

/** The Argon2id salt: 16 random bytes. */
export const Salt = base64urlBytes(16);
/** `authKey` and `recoveryAuthKey`: 32-byte HKDF outputs (ADR-0005 §2). */
export const AuthKey = base64urlBytes(32);
/** A client-wrapped DEK: `iv12 ‖ AES-GCM(kek, DEK)`, exactly 60 bytes for a 256-bit DEK (ADR-0005 §2). */
export const WRAPPED_DEK_BYTES = 12 + 32 + 16;
export const WrappedDek = base64urlBytes(WRAPPED_DEK_BYTES);
/** Opaque 32-byte tokens (recovery tokens). */
export const Token = base64urlBytes(32);

/**
 * The only KDF parameters protocol v1 accepts (§8.1, ADR-0005 §2); `m` is memory in KiB. Every user has the
 * same parameters, so `prelogin` answers with this constant for known and unknown usernames alike and the
 * response reveals nothing. Raising them later is a protocol change.
 */
export const V1_KDF = { alg: 'argon2id', v: 19, m: 65_536, t: 3, p: 1 } as const;

/** KDF parameters on the wire: exactly {@link V1_KDF}; anything else is a `bad_request`. */
export const Kdf = z.strictObject({
  alg: z.literal(V1_KDF.alg),
  v: z.literal(V1_KDF.v),
  m: z.literal(V1_KDF.m),
  t: z.literal(V1_KDF.t),
  p: z.literal(V1_KDF.p),
});
export type Kdf = z.infer<typeof Kdf>;

/**
 * A username as typed. The server normalizes and validates it with `core/text/username.ts`; this schema only
 * bounds the input so normalization stays cheap.
 */
export const UsernameInput = z.string().min(1).max(128);

/** Most characters (Unicode code points) a device label may have once normalized. */
export const DEVICE_NAME_MAX = 100;

/**
 * A device label shown in the session list: NFC-normalized, then trimmed, then 1–100 characters (code
 * points, so an emoji or accented letter counts once), with no control characters.
 */
export const DeviceName = z
  .string()
  .max(DEVICE_NAME_MAX * 8)
  .transform((value) => value.normalize('NFC').trim())
  .pipe(
    z
      .string()
      .refine(
        (value) => {
          const length = Array.from(value).length;
          return length >= 1 && length <= DEVICE_NAME_MAX;
        },
        `1–${String(DEVICE_NAME_MAX)} characters`,
      )
      // eslint-disable-next-line no-control-regex -- the point is to reject C0/C1 control characters.
      .refine((value) => !/[\u0000-\u001f\u007f-\u009f]/.test(value), 'No control characters'),
  );

/** A sequence number: a non-negative safe integer. */
export const Seq = z.int().min(0);

/** A record blob on the wire. Length limits are enforced as 413 by the server, not here (see file comment). */
export const RecordBlob = Base64url.refine(
  (value) => value.length >= base64urlLength(MIN_BLOB_BYTES),
  {
    error: `A blob is at least ${MIN_BLOB_BYTES} bytes`,
  },
);

/** A key generation, as in the blob header (uint32). */
export const DekGen = z.int().min(1).max(0xffff_ffff);

/**
 * Canonical SemVer 2.0 `MAJOR.MINOR.PATCH[-pre][+build]`: no leading zeros in numeric fields or numeric
 * pre-release identifiers (the grammar of semver.org §9–§10).
 */
export const SEMVER_RE =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

const NUMERIC_RE = /^\d+$/;

interface ParsedSemver {
  core: [number, number, number];
  pre: string[] | undefined;
}

/**
 * Parses a canonical version, or `null`. Numeric fields and numeric pre-release identifiers above
 * `Number.MAX_SAFE_INTEGER` are rejected: they would compare wrongly as JavaScript numbers.
 */
function parseSemver(value: string): ParsedSemver | null {
  const match = SEMVER_RE.exec(value);
  if (match === null) return null;
  const core = [Number(match[1]), Number(match[2]), Number(match[3])] as [number, number, number];
  if (!core.every(Number.isSafeInteger)) return null;
  const pre = match[4]?.split('.');
  if (pre?.some((id) => NUMERIC_RE.test(id) && !Number.isSafeInteger(Number(id)))) return null;
  return { core, pre };
}

/**
 * Compares two semantic versions: negative if `a < b`, 0 if equal, positive if `a > b`. A pre-release sorts
 * before its release (`1.0.0-rc.1 < 1.0.0`); pre-release identifiers compare as in SemVer 2.0 §11. Returns
 * `null` if either is not a canonical version (see {@link SEMVER_RE}) or has a number above
 * `Number.MAX_SAFE_INTEGER`.
 */
export function compareSemver(a: string, b: string): number | null {
  const va = parseSemver(a);
  const vb = parseSemver(b);
  if (va === null || vb === null) return null;
  const coreDiff = [va.core[0] - vb.core[0], va.core[1] - vb.core[1], va.core[2] - vb.core[2]].find(
    (diff) => diff !== 0,
  );
  if (coreDiff !== undefined) return Math.sign(coreDiff);
  const ia = va.pre;
  const ib = vb.pre;
  if (ia === undefined || ib === undefined) {
    if (ia === ib) return 0;
    return ia === undefined ? 1 : -1;
  }
  for (let i = 0; i < Math.max(ia.length, ib.length); i++) {
    const x = ia[i];
    const y = ib[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    const xn = NUMERIC_RE.test(x);
    const yn = NUMERIC_RE.test(y);
    if (xn && yn) {
      const diff = Number(x) - Number(y);
      if (diff !== 0) return Math.sign(diff);
    } else if (xn !== yn) {
      return xn ? -1 : 1;
    } else if (x !== y) {
      return x < y ? -1 : 1;
    }
  }
  return 0;
}

// ----------------------------------------------------------------------------------------------------------
// Endpoints (§8.2)
// ----------------------------------------------------------------------------------------------------------

/** `GET /api/health` */
export const HealthResponse = z.looseObject({
  ok: z.literal(true),
  version: z.string(),
  protocol: z.int(),
  minClientVersion: z.string(),
  limits: z.looseObject({
    maxChanges: z.int(),
    maxBodyBytes: z.int(),
    maxBlobBytes: z.int(),
    pullLimit: z.int(),
  }),
});
export type HealthResponse = z.infer<typeof HealthResponse>;

/** `{ok: true}`, the response of several account endpoints. */
export const OkResponse = z.looseObject({ ok: z.literal(true) });
export type OkResponse = z.infer<typeof OkResponse>;

/** `POST /api/auth/prelogin` */
export const PreloginRequest = z.strictObject({ username: UsernameInput });
export type PreloginRequest = z.infer<typeof PreloginRequest>;
export const PreloginResponse = z.looseObject({ salt: Salt, kdf: Kdf });
export type PreloginResponse = z.infer<typeof PreloginResponse>;

/** `POST /api/auth/register` */
export const RegisterRequest = z.strictObject({
  username: UsernameInput,
  salt: Salt,
  kdf: Kdf,
  authKey: AuthKey,
  recoveryAuthKey: AuthKey,
  wrappedDekPw: WrappedDek,
  wrappedDekRec: WrappedDek,
  deviceName: DeviceName,
});
export type RegisterRequest = z.infer<typeof RegisterRequest>;
export const RegisterResponse = z.looseObject({ userId: Uuid, dekGen: z.literal(1) });
export type RegisterResponse = z.infer<typeof RegisterResponse>;

/** `POST /api/auth/login` */
export const LoginRequest = z.strictObject({
  username: UsernameInput,
  authKey: AuthKey,
  deviceName: DeviceName,
});
export type LoginRequest = z.infer<typeof LoginRequest>;
export const LoginResponse = z.looseObject({
  userId: Uuid,
  wrappedDekPw: WrappedDek,
  dekGen: DekGen,
});
export type LoginResponse = z.infer<typeof LoginResponse>;

/** `GET /api/auth/session` */
export const SessionResponse = z.looseObject({
  userId: Uuid,
  username: z.string(),
  dekGen: DekGen,
  sessionId: Uuid,
});
export type SessionResponse = z.infer<typeof SessionResponse>;

/** `POST /api/auth/recover/start` */
export const RecoverStartRequest = z.strictObject({
  username: UsernameInput,
  recoveryAuthKey: AuthKey,
});
export type RecoverStartRequest = z.infer<typeof RecoverStartRequest>;
export const RecoverStartResponse = z.looseObject({
  userId: Uuid,
  wrappedDekRec: WrappedDek,
  dekGen: DekGen,
  token: Token,
});
export type RecoverStartResponse = z.infer<typeof RecoverStartResponse>;

/** `POST /api/auth/recover/finish` */
export const RecoverFinishRequest = z.strictObject({
  token: Token,
  salt: Salt,
  kdf: Kdf,
  authKey: AuthKey,
  wrappedDekPw: WrappedDek,
  recoveryAuthKey: AuthKey,
  wrappedDekRec: WrappedDek,
  deviceName: DeviceName,
});
export type RecoverFinishRequest = z.infer<typeof RecoverFinishRequest>;
export const RecoverFinishResponse = z.looseObject({ userId: Uuid, dekGen: DekGen });
export type RecoverFinishResponse = z.infer<typeof RecoverFinishResponse>;

/** `GET /api/account` */
export const AccountResponse = z.looseObject({
  username: z.string(),
  createdAt: z.int().min(0),
  bytesUsed: z.int().min(0),
  quotaBytes: z.int().min(0),
  recordCount: z.int().min(0),
});
export type AccountResponse = z.infer<typeof AccountResponse>;

/** `GET /api/account/keys` */
export const AccountKeysResponse = z.looseObject({
  salt: Salt,
  kdf: Kdf,
  wrappedDekPw: WrappedDek,
  dekGen: DekGen,
});
export type AccountKeysResponse = z.infer<typeof AccountKeysResponse>;

/** `POST /api/account/passphrase` */
export const PassphraseChangeRequest = z.strictObject({
  oldAuthKey: AuthKey,
  salt: Salt,
  kdf: Kdf,
  authKey: AuthKey,
  wrappedDekPw: WrappedDek,
});
export type PassphraseChangeRequest = z.infer<typeof PassphraseChangeRequest>;

/** `POST /api/account/recovery-kit` */
export const RecoveryKitRequest = z.strictObject({
  authKey: AuthKey,
  recoveryAuthKey: AuthKey,
  wrappedDekRec: WrappedDek,
});
export type RecoveryKitRequest = z.infer<typeof RecoveryKitRequest>;

/** The confirmation text a reset needs: `RESET <normalized username>`. */
export function resetConfirmation(username: string): string {
  return `RESET ${username}`;
}

/** `POST /api/account/reset` (all new key material). */
export const ResetRequest = z.strictObject({
  confirm: z.string().max(200),
  salt: Salt,
  kdf: Kdf,
  authKey: AuthKey,
  wrappedDekPw: WrappedDek,
  recoveryAuthKey: AuthKey,
  wrappedDekRec: WrappedDek,
});
export type ResetRequest = z.infer<typeof ResetRequest>;
export const ResetResponse = z.looseObject({ dekGen: DekGen });
export type ResetResponse = z.infer<typeof ResetResponse>;

/** `DELETE /api/account` */
export const DeleteAccountRequest = z.strictObject({ authKey: AuthKey });
export type DeleteAccountRequest = z.infer<typeof DeleteAccountRequest>;

/** `GET /api/account/sessions` */
export const SessionInfo = z.looseObject({
  id: Uuid,
  deviceName: z.string(),
  createdAt: z.int().min(0),
  lastUsedAt: z.int().min(0),
  current: z.boolean(),
});
export type SessionInfo = z.infer<typeof SessionInfo>;
export const SessionsResponse = z.looseObject({ sessions: z.array(SessionInfo) });
export type SessionsResponse = z.infer<typeof SessionsResponse>;

/**
 * `GET /api/sync/pull?since=<seq>[&mode=full]`: the query string. `mode=full` marks every page of a full resync
 * (§7.2), including the first at `since=0`; it lets a resync continue past cursors that later purges or a
 * reset made `gone`. `full` is the only legal mode.
 */
export const PullQuery = z.strictObject({
  since: z
    .string()
    .regex(/^(0|[1-9]\d{0,15})$/, 'Expected a non-negative integer')
    .transform(Number)
    .pipe(Seq),
  mode: z.literal('full').optional(),
});
export type PullQuery = z.output<typeof PullQuery>;

/** A change as the server stores and serves it. */
export const ServerChange = z.looseObject({
  id: Uuid,
  seq: Seq,
  deleted: z.boolean(),
  blob: RecordBlob,
});
export type ServerChange = z.infer<typeof ServerChange>;

/**
 * One pull page. `nextSeq` is the last returned seq while `hasMore`; on the last page it is the account's
 * high-water mark (at least the last returned seq), so a later incremental pull starts past anything purged.
 * `dekGen` and `minValidSeq` are the account's values in the same snapshot as the page.
 */
export const PullResponse = z.looseObject({
  changes: z.array(ServerChange),
  nextSeq: Seq,
  hasMore: z.boolean(),
  dekGen: DekGen,
  minValidSeq: Seq,
});
export type PullResponse = z.infer<typeof PullResponse>;

/** One change in a push. `baseSeq` is the seq this change was made against, or 0 for a new record. */
export const PushChange = z.strictObject({
  id: Uuid,
  baseSeq: Seq,
  deleted: z.boolean(),
  blob: RecordBlob,
});
export type PushChange = z.infer<typeof PushChange>;

/** `POST /api/sync/push`. Ids must be unique within a batch (else `bad_request`). */
export const PushRequest = z
  .strictObject({
    batchId: Uuid,
    dekGen: DekGen,
    changes: z.array(PushChange).min(1),
  })
  .refine((body) => new Set(body.changes.map((change) => change.id)).size === body.changes.length, {
    error: 'Duplicate change ids in one push',
    path: ['changes'],
  });
export type PushRequest = z.infer<typeof PushRequest>;

/**
 * One push result. A conflict carries the server's `current` row (or `null` if the record doesn't exist)
 * while the response stays within the 2 MiB pull-page budget; later conflicts say `refetch: true` and the
 * client pulls those rows instead.
 */
export const PushResult = z.union([
  z.looseObject({ id: Uuid, status: z.literal('ok'), seq: Seq }),
  z.looseObject({
    id: Uuid,
    status: z.literal('conflict'),
    current: z.looseObject({ seq: Seq, deleted: z.boolean(), blob: RecordBlob }).nullable(),
  }),
  z.looseObject({ id: Uuid, status: z.literal('conflict'), refetch: z.literal(true) }),
]);
export type PushResult = z.infer<typeof PushResult>;

/** Results in request order. */
export const PushResponse = z.looseObject({ results: z.array(PushResult) });
export type PushResponse = z.infer<typeof PushResponse>;

/**
 * The 413 check for a schema-valid push (§8.2 push rules): too many changes or a blob over the limit.
 * Returns a diagnostic message, or `null` if the push is within the limits. The 1 MiB body limit is enforced
 * separately, before parsing.
 */
export function pushLimitError(body: PushRequest): string | null {
  if (body.changes.length > LIMITS.maxChanges) {
    return `A push holds at most ${LIMITS.maxChanges} changes`;
  }
  if (body.changes.some((change) => change.blob.length > LIMITS.maxBlobChars)) {
    return `A blob is at most ${LIMITS.maxBlobChars} base64url characters`;
  }
  return null;
}
